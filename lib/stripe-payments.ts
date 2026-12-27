// Stripe operations for the booking payment lifecycle. Server-only.
//
// Every function returns a typed result — { ok: true, … } | StripeFailure —
// and NEVER throws for an expected Stripe error (card decline, unexpected
// intent state, missing config, network). Callers in lib/booking-lifecycle.ts
// decide what each failure means for DB state; nothing here touches Prisma.
//
// Money model (see lib/fees.ts and the spec in the lifecycle module):
//   • Destination charges: on_behalf_of + transfer_data.destination = the
//     provider's Express account. Stripe (a licensed processor) holds funds;
//     Aladdin never does.
//   • Hold   = manual-capture PaymentIntent for the fee amount, card saved
//              (setup_future_usage: off_session), no application fee.
//   • Final  = automatic-capture PaymentIntent for the full customer total,
//              application_fee_amount = fee + commission.
//   • Refund = always reverse_transfer + refund_application_fee, so the
//              provider's share and Aladdin's fee are returned proportionally
//              and the platform never silently absorbs a refund.
//
// An application fee of 0 is expressed by OMITTING application_fee_amount
// (identical outcome — no fee — without depending on Stripe accepting a
// literal 0).
//
// Idempotency: every mutating call takes or derives a Stripe idempotency key,
// so a retried request (double click, concurrent cron + user, webhook replay)
// returns the original object instead of creating a second charge.

import { stripe } from '@/lib/stripe';
import { HOLD_RATE } from '@/lib/fees';

type PaymentIntentT = Awaited<ReturnType<typeof stripe.paymentIntents.retrieve>>;
type CheckoutSessionT = Awaited<ReturnType<typeof stripe.checkout.sessions.retrieve>>;

export type StripeFailure = {
  ok: false;
  /** Human-readable reason, safe to store in Payment.failureReason / tickets. */
  reason: string;
  /** Stripe error code when there is one (card_declined, authentication_required, …). */
  code: string | null;
  /**
   * card    — the customer's card refused (decline, SCA required off-session…):
   *           the customer can fix it by paying on a Stripe-hosted page.
   * request — Stripe rejected the request (bad state, missing account, …).
   * unknown — network / API / config failure: outcome may be unknown; retry
   *           with the SAME idempotency key is safe.
   * in_progress — another request with the same idempotency key (or on the
   *           same object) is running right now (idempotency_key_in_use /
   *           lock_timeout). Not a failure of the operation: the caller must
   *           NOT flag ACTION_REQUIRED; it answers "already processing" (409)
   *           and the other request finishes the job.
   */
  kind: 'card' | 'request' | 'unknown' | 'in_progress';
  /** PaymentIntent created (and left unpaid) by a failed confirm, if any. */
  intentId?: string | null;
};

export type StripeResult<T> = ({ ok: true } & T) | StripeFailure;

const HOLD_PERCENT_LABEL = `${Math.round(HOLD_RATE * 100)}%`;

function classify(err: unknown, fallback = 'Stripe request failed'): StripeFailure {
  const e = err as any;
  const type: string = e?.type ?? '';
  const rawType: string = e?.rawType ?? e?.raw?.type ?? '';
  const code: string | null = e?.code ?? e?.raw?.code ?? null;
  const intentId: string | null =
    e?.payment_intent?.id ?? e?.raw?.payment_intent?.id ?? null;
  const reason = String(e?.message ?? fallback).slice(0, 500);

  if (code === 'idempotency_key_in_use' || code === 'lock_timeout') {
    return { ok: false, reason, code, kind: 'in_progress', intentId };
  }
  if (type === 'StripeCardError' || rawType === 'card_error') {
    return { ok: false, reason, code, kind: 'card', intentId };
  }
  if (type === 'StripeInvalidRequestError' || rawType === 'invalid_request_error') {
    return { ok: false, reason, code, kind: 'request', intentId };
  }
  return { ok: false, reason, code, kind: 'unknown', intentId };
}

/** A concurrent request holds the same idempotency key / object lock. */
export function isInProgress(r: { ok: boolean; kind?: string }): boolean {
  return r.ok === false && r.kind === 'in_progress';
}

function intentIdOf(x: unknown): string | null {
  if (!x) return null;
  if (typeof x === 'string') return x;
  return (x as any).id ?? null;
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

/** PaymentIntent with latest_charge expanded (refund math needs the charge). */
export async function retrieveIntent(
  intentId: string,
): Promise<StripeResult<{ intent: PaymentIntentT }>> {
  try {
    const intent = await stripe.paymentIntents.retrieve(intentId, { expand: ['latest_charge'] });
    return { ok: true, intent };
  } catch (err) {
    return classify(err, 'Could not read the payment from Stripe');
  }
}

export async function retrieveCheckoutSession(
  sessionId: string,
): Promise<StripeResult<{ session: CheckoutSessionT }>> {
  try {
    const session = await stripe.checkout.sessions.retrieve(sessionId);
    return { ok: true, session };
  } catch (err) {
    return classify(err, 'Could not read the checkout session from Stripe');
  }
}

export type IntentSnapshot = {
  id: string;
  status: string;
  amount: number;
  amountReceived: number;
  /** Captured on the latest charge, minus what has been refunded from it. */
  refundableCents: number;
  refundedCents: number;
  capturedCents: number;
  applicationFeeCents: number;
  customerId: string | null;
  paymentMethodId: string | null;
  kind: string | null;
};

export function snapshotIntent(intent: PaymentIntentT): IntentSnapshot {
  const charge: any = typeof intent.latest_charge === 'object' ? intent.latest_charge : null;
  const captured = charge ? Number(charge.amount_captured ?? 0) : Number(intent.amount_received ?? 0);
  const refunded = charge ? Number(charge.amount_refunded ?? 0) : 0;
  return {
    id: intent.id,
    status: intent.status,
    amount: intent.amount,
    amountReceived: Number(intent.amount_received ?? 0),
    capturedCents: captured,
    refundedCents: refunded,
    refundableCents: Math.max(0, captured - refunded),
    applicationFeeCents: Number(intent.application_fee_amount ?? 0),
    customerId: intentIdOf(intent.customer),
    paymentMethodId: intentIdOf(intent.payment_method),
    kind: (intent.metadata as any)?.kind ?? null,
  };
}

// ---------------------------------------------------------------------------
// Customer
// ---------------------------------------------------------------------------

/**
 * Reuse the stored Stripe Customer or create one. The create is keyed on the
 * CustomerProfile id, so two concurrent first checkouts converge on one
 * Customer instead of orphaning a second.
 */
export async function ensureCustomer(params: {
  customerProfileId: string;
  existingId?: string | null;
  email?: string | null;
  name?: string | null;
}): Promise<StripeResult<{ customerId: string; created: boolean }>> {
  if (params.existingId) return { ok: true, customerId: params.existingId, created: false };
  try {
    const customer = await stripe.customers.create(
      {
        email: params.email ?? undefined,
        name: params.name ?? undefined,
        metadata: { customerProfileId: params.customerProfileId },
      },
      { idempotencyKey: `customer-${params.customerProfileId}` },
    );
    return { ok: true, customerId: customer.id, created: true };
  } catch (err) {
    return classify(err, 'Could not create the Stripe customer');
  }
}

// ---------------------------------------------------------------------------
// Checkout sessions (hold at booking, final payment after a failed charge)
// ---------------------------------------------------------------------------

export async function createHoldCheckout(params: {
  bookingId: string;
  customerId: string;
  providerAccountId: string;
  holdCents: number;
  serviceName: string;
  successUrl: string;
  cancelUrl: string;
  idempotencyKey: string;
}): Promise<StripeResult<{ sessionId: string; url: string }>> {
  if (!(params.holdCents > 0)) {
    return { ok: false, reason: 'Hold amount must be positive', code: 'invalid_amount', kind: 'request' };
  }
  try {
    const session = await stripe.checkout.sessions.create(
      {
        mode: 'payment',
        customer: params.customerId,
        payment_method_types: ['card'],
        line_items: [
          {
            price_data: {
              currency: 'eur',
              unit_amount: params.holdCents,
              product_data: {
                name: `Card authorisation hold (not a charge) — ${params.serviceName}`,
                description:
                  `A temporary hold of ${HOLD_PERCENT_LABEL} of the price secures your booking. ` +
                  'You are charged the full amount (price + service fee) only after the job is confirmed complete. ' +
                  'Payments are processed by Stripe, a licensed payment provider.',
              },
            },
            quantity: 1,
          },
        ],
        payment_intent_data: {
          capture_method: 'manual',
          setup_future_usage: 'off_session',
          on_behalf_of: params.providerAccountId,
          transfer_data: { destination: params.providerAccountId },
          metadata: { bookingId: params.bookingId, kind: 'hold' },
        },
        metadata: { bookingId: params.bookingId, kind: 'hold' },
        success_url: params.successUrl,
        cancel_url: params.cancelUrl,
      },
      { idempotencyKey: params.idempotencyKey },
    );
    if (!session.url) {
      return { ok: false, reason: 'Stripe returned no checkout URL', code: null, kind: 'unknown' };
    }
    return { ok: true, sessionId: session.id, url: session.url };
  } catch (err) {
    return classify(err, 'Could not start the card authorisation');
  }
}

export async function createFinalCheckout(params: {
  bookingId: string;
  customerId: string | null;
  providerAccountId: string;
  amountCents: number;
  applicationFeeCents: number;
  serviceName: string;
  successUrl: string;
  cancelUrl: string;
  idempotencyKey: string;
}): Promise<StripeResult<{ sessionId: string; url: string }>> {
  if (!(params.amountCents > 0)) {
    return { ok: false, reason: 'Amount due must be positive', code: 'invalid_amount', kind: 'request' };
  }
  const appFee = Math.min(Math.max(0, Math.round(params.applicationFeeCents)), params.amountCents);
  try {
    const session = await stripe.checkout.sessions.create(
      {
        mode: 'payment',
        ...(params.customerId ? { customer: params.customerId } : {}),
        payment_method_types: ['card'],
        line_items: [
          {
            price_data: {
              currency: 'eur',
              unit_amount: params.amountCents,
              product_data: {
                name: `Payment for completed job — ${params.serviceName}`,
                description: 'Price + service fee. Payments are processed by Stripe, a licensed payment provider.',
              },
            },
            quantity: 1,
          },
        ],
        payment_intent_data: {
          on_behalf_of: params.providerAccountId,
          transfer_data: { destination: params.providerAccountId },
          ...(appFee > 0 ? { application_fee_amount: appFee } : {}),
          metadata: { bookingId: params.bookingId, kind: 'final' },
        },
        metadata: { bookingId: params.bookingId, kind: 'final' },
        success_url: params.successUrl,
        cancel_url: params.cancelUrl,
      },
      { idempotencyKey: params.idempotencyKey },
    );
    if (!session.url) {
      return { ok: false, reason: 'Stripe returned no checkout URL', code: null, kind: 'unknown' };
    }
    return { ok: true, sessionId: session.id, url: session.url };
  } catch (err) {
    return classify(err, 'Could not start the payment page');
  }
}

/**
 * Expire an open Checkout Session so it can no longer be paid. If it already
 * completed, returns the PaymentIntent it produced so the caller can release
 * it (the customer paid between our read and the cancel).
 */
export async function expireCheckout(
  sessionId: string,
): Promise<StripeResult<{ outcome: 'expired' | 'already_expired' | 'complete'; paymentIntentId: string | null }>> {
  try {
    await stripe.checkout.sessions.expire(sessionId);
    return { ok: true, outcome: 'expired', paymentIntentId: null };
  } catch (err) {
    const read = await retrieveCheckoutSession(sessionId);
    if (read.ok === true) {
      if (read.session.status === 'expired') return { ok: true, outcome: 'already_expired', paymentIntentId: null };
      if (read.session.status === 'complete') {
        return { ok: true, outcome: 'complete', paymentIntentId: intentIdOf(read.session.payment_intent) };
      }
    }
    return classify(err, 'Could not expire the checkout session');
  }
}

// ---------------------------------------------------------------------------
// Off-session charges with the saved card
// ---------------------------------------------------------------------------

export async function chargeSavedCard(params: {
  bookingId: string;
  kind: 'final' | 'hold' | 'fee';
  customerId: string;
  paymentMethodId: string;
  providerAccountId: string;
  amountCents: number;
  applicationFeeCents: number;
  captureMethod: 'automatic' | 'manual';
  idempotencyKey: string;
}): Promise<StripeResult<{ intentId: string; status: string }>> {
  if (!(params.amountCents > 0)) {
    return { ok: false, reason: 'Amount must be positive', code: 'invalid_amount', kind: 'request' };
  }
  const appFee = Math.min(Math.max(0, Math.round(params.applicationFeeCents)), params.amountCents);
  try {
    const intent = await stripe.paymentIntents.create(
      {
        amount: params.amountCents,
        currency: 'eur',
        customer: params.customerId,
        payment_method: params.paymentMethodId,
        off_session: true,
        confirm: true,
        capture_method: params.captureMethod,
        on_behalf_of: params.providerAccountId,
        transfer_data: { destination: params.providerAccountId },
        ...(appFee > 0 ? { application_fee_amount: appFee } : {}),
        metadata: { bookingId: params.bookingId, kind: params.kind },
      },
      { idempotencyKey: params.idempotencyKey },
    );
    const expected = params.captureMethod === 'manual' ? 'requires_capture' : 'succeeded';
    if (intent.status !== expected) {
      // e.g. requires_action (SCA) or requires_payment_method on a replayed
      // idempotent request. The customer has to act on a hosted page.
      return {
        ok: false,
        reason: `Payment needs the customer's attention (status: ${intent.status})`,
        code: intent.status,
        kind: intent.status === 'processing' ? 'unknown' : 'card',
        intentId: intent.id,
      };
    }
    return { ok: true, intentId: intent.id, status: intent.status };
  } catch (err) {
    return classify(err, 'The card could not be charged');
  }
}

/** Charge the full customer total at completion (spec: final charge). */
export async function chargeFinal(params: {
  bookingId: string;
  customerId: string;
  paymentMethodId: string;
  providerAccountId: string;
  amountCents: number;
  applicationFeeCents: number;
}): Promise<StripeResult<{ intentId: string; status: string }>> {
  return chargeSavedCard({
    ...params,
    kind: 'final',
    captureMethod: 'automatic',
    idempotencyKey: `final-${params.bookingId}-${params.amountCents}`,
  });
}

/**
 * Place a fresh hold with the saved card (authorisations expire after ~7
 * days). Does NOT touch the old hold: the caller swaps Payment.stripeIntentId
 * with a conditional update first and only then releases the old hold (or, if
 * the swap lost a race with a cancel/complete, releases the NEW one) — so a
 * concurrent cancel always acts on the hold that is actually recorded.
 */
export async function reauthorizeHold(params: {
  bookingId: string;
  customerId: string;
  paymentMethodId: string;
  providerAccountId: string;
  holdCents: number;
  dayKey: string;
}): Promise<StripeResult<{ intentId: string }>> {
  const created = await chargeSavedCard({
    bookingId: params.bookingId,
    kind: 'hold',
    customerId: params.customerId,
    paymentMethodId: params.paymentMethodId,
    providerAccountId: params.providerAccountId,
    amountCents: params.holdCents,
    applicationFeeCents: 0,
    captureMethod: 'manual',
    idempotencyKey: `reauth-${params.bookingId}-${params.dayKey}`,
  });
  if (created.ok === false) return created;
  return { ok: true, intentId: created.intentId };
}

// ---------------------------------------------------------------------------
// Hold release / capture
// ---------------------------------------------------------------------------

/**
 * Cancel an uncaptured hold. Already canceled (or expired) counts as success.
 * If the intent was CAPTURED (a legacy automatic-capture deposit, or a hold
 * already taken as a fee) it cannot be released — outcome 'captured' tells the
 * caller to refund instead.
 */
export async function releaseHold(
  intentId: string,
): Promise<StripeResult<{ outcome: 'canceled' | 'already_canceled' | 'captured'; capturedCents: number }>> {
  const read = await retrieveIntent(intentId);
  if (read.ok === false) return read;
  const snap = snapshotIntent(read.intent);
  if (snap.status === 'canceled') return { ok: true, outcome: 'already_canceled', capturedCents: 0 };
  if (snap.status === 'succeeded') return { ok: true, outcome: 'captured', capturedCents: snap.capturedCents };
  try {
    await stripe.paymentIntents.cancel(intentId, {}, { idempotencyKey: `release-${intentId}` });
    return { ok: true, outcome: 'canceled', capturedCents: 0 };
  } catch (err) {
    const f = classify(err, 'Could not release the card hold');
    if (f.code === 'payment_intent_unexpected_state') {
      const again = await retrieveIntent(intentId);
      if (again.ok === true) {
        if (again.intent.status === 'canceled') return { ok: true, outcome: 'already_canceled', capturedCents: 0 };
        if (again.intent.status === 'succeeded') {
          return { ok: true, outcome: 'captured', capturedCents: snapshotIntent(again.intent).capturedCents };
        }
      }
    }
    return f;
  }
}

/**
 * Capture a hold in full as a cancellation / no-show fee. No application fee:
 * the provider receives all of it. Fails with code 'hold_expired' when the
 * authorisation has lapsed (the caller may then charge the saved card).
 */
export async function captureHoldAsFee(
  intentId: string,
): Promise<StripeResult<{ outcome: 'captured' | 'already_captured'; capturedCents: number }>> {
  const read = await retrieveIntent(intentId);
  if (read.ok === false) return read;
  const snap = snapshotIntent(read.intent);
  if (snap.status === 'succeeded') return { ok: true, outcome: 'already_captured', capturedCents: snap.capturedCents };
  if (snap.status === 'canceled') {
    return { ok: false, reason: 'The card authorisation has expired', code: 'hold_expired', kind: 'request', intentId };
  }
  if (snap.status !== 'requires_capture') {
    return {
      ok: false,
      reason: `The card hold is not capturable (status: ${snap.status})`,
      code: 'hold_not_capturable',
      kind: 'request',
      intentId,
    };
  }
  try {
    const captured = await stripe.paymentIntents.capture(intentId, {}, { idempotencyKey: `capture-${intentId}` });
    return { ok: true, outcome: 'captured', capturedCents: Number(captured.amount_received ?? snap.amount) };
  } catch (err) {
    const f = classify(err, 'Could not capture the card hold');
    if (f.code === 'payment_intent_unexpected_state') {
      const again = await retrieveIntent(intentId);
      if (again.ok === true && again.intent.status === 'succeeded') {
        return { ok: true, outcome: 'already_captured', capturedCents: snapshotIntent(again.intent).capturedCents };
      }
      if (again.ok === true && again.intent.status === 'canceled') {
        return { ok: false, reason: 'The card authorisation has expired', code: 'hold_expired', kind: 'request', intentId };
      }
    }
    return f;
  }
}

// ---------------------------------------------------------------------------
// Refunds
// ---------------------------------------------------------------------------

/**
 * Refund (part of) a captured PaymentIntent. Always reverses the transfer and
 * refunds the application fee proportionally. Omit amountCents for "all that
 * remains refundable".
 */
export async function refund(params: {
  intentId: string;
  amountCents?: number | null;
  idempotencyKey: string;
  bookingId: string;
  /**
   * Operation id stamped into the refund's metadata (`op`). Lets a retried
   * operation see what it already refunded (listRefunds) instead of trusting
   * its own earlier responses.
   */
  op?: string;
}): Promise<StripeResult<{ refundId: string; amountCents: number; status: string }>> {
  try {
    const r = await stripe.refunds.create(
      {
        payment_intent: params.intentId,
        ...(params.amountCents != null ? { amount: Math.round(params.amountCents) } : {}),
        reverse_transfer: true,
        refund_application_fee: true,
        metadata: { bookingId: params.bookingId, ...(params.op ? { op: params.op } : {}) },
      },
      { idempotencyKey: params.idempotencyKey },
    );
    if (r.status === 'failed' || r.status === 'canceled') {
      return { ok: false, reason: `Refund ${r.status}`, code: `refund_${r.status}`, kind: 'request' };
    }
    return { ok: true, refundId: r.id, amountCents: r.amount, status: r.status ?? 'pending' };
  } catch (err) {
    return classify(err, 'The refund could not be issued');
  }
}

export type RefundSnapshot = { id: string; amountCents: number; status: string; op: string | null };

/** Refunds on a PaymentIntent (newest first, up to 100 — far above any real booking). */
export async function listRefunds(intentId: string): Promise<StripeResult<{ refunds: RefundSnapshot[] }>> {
  try {
    const list = await stripe.refunds.list({ payment_intent: intentId, limit: 100 });
    return {
      ok: true,
      refunds: list.data.map(r => ({
        id: r.id,
        amountCents: Number(r.amount ?? 0),
        status: String(r.status ?? 'pending'),
        op: (r.metadata as any)?.op ?? null,
      })),
    };
  } catch (err) {
    return classify(err, 'Could not read refunds from Stripe');
  }
}

/**
 * Succeeded FINAL PaymentIntents for a booking (metadata.bookingId + kind
 * 'final'), whether or not our DB recorded them. Uses the Search API; when
 * search is unavailable, falls back to listing the customer's intents.
 * Search results can lag a few seconds behind writes — callers use this as an
 * extra safety net, never as the only record.
 */
export async function findSucceededFinalIntents(
  bookingId: string,
  customerId: string | null,
): Promise<StripeResult<{ intentIds: string[] }>> {
  const safe = bookingId.replace(/[^A-Za-z0-9_-]/g, '');
  try {
    const res = await stripe.paymentIntents.search({
      query: `metadata['bookingId']:'${safe}' AND metadata['kind']:'final' AND status:'succeeded'`,
      limit: 20,
    });
    return { ok: true, intentIds: res.data.map(pi => pi.id) };
  } catch (err) {
    if (!customerId) return classify(err, 'Could not search payments in Stripe');
  }
  try {
    const list = await stripe.paymentIntents.list({ customer: customerId!, limit: 100 });
    return {
      ok: true,
      intentIds: list.data
        .filter(pi => pi.status === 'succeeded' && (pi.metadata as any)?.bookingId === bookingId && (pi.metadata as any)?.kind === 'final')
        .map(pi => pi.id),
    };
  } catch (err) {
    return classify(err, 'Could not list payments in Stripe');
  }
}
