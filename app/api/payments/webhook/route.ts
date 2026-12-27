import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import prisma from '@/lib/prisma';
import { stripe } from '@/lib/stripe';
import { isColumnError } from '@/lib/prisma-errors';
import {
  onChargeDisputeCreated,
  onChargeRefunded,
  onCheckoutCompleted,
  onFinalPaymentSucceeded,
  onPaymentIntentCanceled,
  onPaymentIntentFailed,
} from '@/lib/booking-lifecycle';

export const dynamic = 'force-dynamic';

// POST /api/payments/webhook — Stripe events (signature-verified).
//
// Idempotency (StripeEvent, one row per Stripe event id):
//   1. INSERT the row with processedAt = NULL (the claim).
//   2. Run the handler; on success stamp processedAt.
//   3. On a handler exception delete the unprocessed row and return 500 so
//      Stripe retries.
//   A redelivery that hits an existing row (P2002):
//     • processedAt set                      → 200 duplicate, no-op.
//     • unprocessed, claimed < 5 min ago     → 409: another delivery is (or
//       was just) processing it; Stripe retries later.
//     • unprocessed, claimed ≥ 5 min ago     → the earlier attempt crashed or
//       timed out (the catch never ran): re-claim (createdAt = now, optimistic
//       on the old value) and reprocess. Every handler in
//       lib/booking-lifecycle.ts is idempotent (conditional updates, PAID never
//       downgraded, deterministic Stripe keys), so reprocessing is safe.
//   Migration window: a DB without the StripeEvent table processes without
//   dedupe. A DB without processedAt (20261227010000 pending) keeps
//   delete-on-failure semantics, and a redelivery that finds an existing row
//   is REPROCESSED rather than skipped (we can't tell processed from crashed,
//   and losing an event is worse than an idempotent replay). No success path
//   depends on the processedAt column.
//
// Handled:
//   checkout.session.completed     kind hold  → DEPOSIT_HELD (card saved, chat unlocked)
//                                  kind final → PAID, hold released
//   payment_intent.succeeded       kind final → PAID, hold released
//   payment_intent.payment_failed  kind final → PAYMENT_FAILED + pay link; kind hold → notify
//   payment_intent.canceled        kind hold, reason automatic → holdExpiredAt
//   charge.refunded                sync refundedAmount / PARTIAL_REFUND / REFUNDED
//   charge.dispute.created         AdminTicket + admin notification
const STALE_CLAIM_MS = 5 * 60_000;

type Claim = 'new' | 'reclaimed' | 'duplicate' | 'in_flight' | 'untracked';

async function claimEvent(id: string, type: string, attempt = 0): Promise<Claim> {
  try {
    await prisma.stripeEvent.create({ data: { id, type }, select: { id: true } });
    return 'new';
  } catch (err: any) {
    if (err?.code !== 'P2002') {
      if (isColumnError(err)) {
        console.warn('[webhook] StripeEvent table missing — processing without event dedupe');
        return 'untracked';
      }
      throw err;
    }
  }
  // Already seen. Processed, in flight, or abandoned?
  let row: { processedAt: Date | null; createdAt: Date } | null;
  try {
    row = await prisma.stripeEvent.findUnique({ where: { id }, select: { processedAt: true, createdAt: true } });
  } catch (err) {
    // processedAt column pending (20261227010000 not applied): we can't tell a
    // processed event from one whose earlier attempt crashed, so never skip it
    // — reprocess (handlers are idempotent) without touching the row.
    if (isColumnError(err)) return 'untracked';
    throw err;
  }
  if (!row) return attempt === 0 ? claimEvent(id, type, 1) : 'in_flight'; // deleted by a failed attempt in between: claim afresh
  if (row.processedAt) return 'duplicate';
  if (Date.now() - row.createdAt.getTime() < STALE_CLAIM_MS) return 'in_flight';
  const taken = await prisma.stripeEvent.updateMany({
    where: { id, processedAt: null, createdAt: row.createdAt },
    data: { createdAt: new Date() },
  });
  return taken.count === 1 ? 'reclaimed' : 'in_flight';
}

export async function POST(request: Request) {
  const body = await request.text();
  const sig = (await headers()).get('stripe-signature');
  if (!sig) return NextResponse.json({ error: 'No signature' }, { status: 400 });

  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) {
    console.error('[webhook] STRIPE_WEBHOOK_SECRET is not set');
    return NextResponse.json({ error: 'Webhook not configured' }, { status: 500 });
  }

  let event: any;
  try {
    event = stripe.webhooks.constructEvent(body, sig, secret);
  } catch (err: any) {
    console.error('[webhook] signature verification failed:', err?.message);
    return NextResponse.json({ error: `Webhook error: ${err?.message}` }, { status: 400 });
  }

  // Claim the event.
  let claim: Claim;
  try {
    claim = await claimEvent(event.id, event.type);
  } catch (err) {
    console.error('[webhook] could not record event:', err);
    return NextResponse.json({ error: 'Could not record event' }, { status: 500 });
  }
  if (claim === 'duplicate') return NextResponse.json({ received: true, duplicate: true });
  if (claim === 'in_flight') {
    return NextResponse.json({ error: 'Event is being processed; retry later' }, { status: 409 });
  }
  const recorded = claim === 'new' || claim === 'reclaimed';

  try {
    const obj = event.data?.object ?? {};
    switch (event.type) {
      case 'checkout.session.completed':
        await onCheckoutCompleted(obj);
        break;
      case 'payment_intent.succeeded':
        if (obj?.metadata?.kind === 'final' && obj?.metadata?.bookingId) {
          await onFinalPaymentSucceeded(obj.metadata.bookingId, obj.id);
        }
        break;
      case 'payment_intent.payment_failed':
        await onPaymentIntentFailed(obj);
        break;
      case 'payment_intent.canceled':
        await onPaymentIntentCanceled(obj);
        break;
      case 'charge.refunded':
        await onChargeRefunded(obj);
        break;
      case 'charge.dispute.created':
        await onChargeDisputeCreated(obj);
        break;
      default:
        break;
    }
  } catch (err) {
    console.error(`[webhook] processing ${event.type} ${event.id} failed:`, err);
    if (recorded) {
      // Release the claim so Stripe's retry processes it immediately.
      await prisma.stripeEvent
        .deleteMany({ where: { id: event.id, processedAt: null } })
        .catch(() => prisma.stripeEvent.deleteMany({ where: { id: event.id } }).catch(() => {}));
    }
    return NextResponse.json({ error: 'Processing failed' }, { status: 500 });
  }

  if (recorded) {
    await prisma.stripeEvent
      .updateMany({ where: { id: event.id }, data: { processedAt: new Date() } })
      .catch((err: unknown) => {
        // Column pending (20261227010000): the row's existence already marks it seen.
        if (!isColumnError(err)) console.error('[webhook] could not mark event processed:', err);
      });
  }
  return NextResponse.json({ received: true });
}
