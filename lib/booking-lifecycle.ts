// Booking & payment lifecycle — the ONLY module that changes Booking.status,
// Payment.status, completion/change-order/cancellation fields, or Dispute rows.
// Routes authenticate, parse input, and call one function here; nothing else
// writes these states (so no route can bypass a rule). Server-only.
//
// ── Founder decisions (Dec 2026) ───────────────────────────────────────────
//   • Aladdin's 15% fee is paid by the CUSTOMER on top of the provider price;
//     provider commission 0%. All numbers come from lib/fees.ts.
//   • At booking: card authorisation (hold) for holdAmount(price), card saved.
//     Nothing captured.
//   • At confirmed completion: the full customer total is charged off-session
//     and the hold is released.
//   • Provider marks done (optional photos) → customer confirms or reports a
//     problem; otherwise the daily cron auto-confirms after 48h (copy says
//     "within 3 days" because the cron is daily).
//
// ── Invariants ─────────────────────────────────────────────────────────────
//   1. No Payment state is written that Stripe hasn't confirmed. A Stripe
//      failure writes ACTION_REQUIRED (+ AdminTicket mentioning the booking id)
//      or PAYMENT_FAILED (card refused → customer pays on a hosted page) and
//      the caller gets an honest result.
//   2. Every state change is a conditional updateMany with a status
//      precondition ("claim"); only the caller whose claim matched performs
//      the side effects (Stripe call, completedJobs increment, notifications).
//      Concurrent confirm + cron, double clicks, and webhook replays therefore
//      cannot double-charge or double-count.
//   3. Every Stripe mutation carries an idempotency key (lib/stripe-payments).
//   4. PAID / PARTIAL_REFUND / REFUNDED are never overwritten by a pre-charge
//      status.
//
// ── Legacy data (bookings paid under the pre-20261227 deposit flow) ────────
//   Old rows have Payment.status DEPOSIT_HELD but stripeIntentId points at an
//   AUTOMATIC-capture 20% deposit (money already captured, 10% application fee
//   already taken), Payment.amount = the price (no customer fee), and no saved
//   card. Decision: honour the terms the customer agreed to. At completion the
//   customer owes Payment.amount minus what the deposit captured; the
//   application fee owed is Payment.platformFee minus the fee already taken.
//   Legacy checkouts never saved a card, so the off-session charge is skipped
//   and the payment goes to PAYMENT_FAILED with an explicit reason — the
//   customer gets a "pay the remaining balance" link (Stripe-hosted). Cancels
//   on legacy rows refund the captured deposit (reverse transfer) instead of
//   "releasing" it. A legacy PENDING row (never paid) is moved to the new
//   terms when the customer starts checkout.

import type { BookingStatus, Prisma } from '@prisma/client';
import prisma from '@/lib/prisma';
import { createNotification } from '@/lib/notifications';
import { isColumnError } from '@/lib/prisma-errors';
import { redactPII } from '@/lib/pii-filter';
import { findThreadForRequest, writeStructuredMessage } from '@/lib/chat-access';
import {
  CUSTOMER_FEE_RATE,
  applicationFeeCents,
  customerTotal,
  fromCents,
  holdAmount,
  platformRevenue,
  providerNet,
  splitCustomerTotalCents,
  toCents,
} from '@/lib/fees';
import {
  CANCELED_BY,
  CAPTURED_PAYMENT_STATUSES,
  COMPLETION_WINDOW_HOURS,
  CONFIRMED_PAYMENT_STATUSES,
  DISPUTE_RESOLUTION,
  DISPUTE_STATUS,
  FREE_CANCEL_HOURS,
  PAYMENT_STATUS as PS,
  PROVIDER_NO_SHOW_GRACE_MINUTES,
  SETTLED_PAYMENT_STATUSES,
  type DisputeResolution,
} from '@/lib/payment-status';
import * as sp from '@/lib/stripe-payments';

// ───────────────────────────────────────────────────────────────────────────
// Types
// ───────────────────────────────────────────────────────────────────────────

export type ActorRole = 'CUSTOMER' | 'PROVIDER' | 'ADMIN' | 'SYSTEM';
export type Actor = { userId: string; role: ActorRole | string };

export const SYSTEM_ACTOR: Actor = { userId: 'system', role: 'SYSTEM' };

export type LifecycleOk = {
  ok: true;
  bookingId: string;
  /** English text (kept for backward compatibility). */
  message: string;
  /** Stable, localisable code for `message` (list: scratchpad message-codes.md / MESSAGE CODES below). */
  messageCode: string;
  /** Values the localised string interpolates (amounts in EUR, hours). */
  messageParams?: Record<string, string | number>;
  /** Set when the booking transition succeeded but money needs attention. */
  warning?: string;
  /** Stable, localisable code for `warning`. */
  warningCode?: string;
  paymentStatus?: string | null;
  data?: Record<string, unknown>;
};
export type LifecycleFail = { ok: false; status: number; code: string; error: string };
export type LifecycleResult = LifecycleOk | LifecycleFail;

/**
 * The message part of an API response: English text (backward compatible)
 * plus the stable codes the UI localises. Every route that returns a
 * lifecycle result spreads this.
 */
export function messageFields(r: LifecycleOk) {
  return {
    message: r.message,
    messageCode: r.messageCode,
    ...(r.messageParams ? { messageParams: r.messageParams } : {}),
    ...(r.warning ? { warning: r.warning, warningCode: r.warningCode ?? 'WARNING' } : {}),
  };
}

type Side = 'customer' | 'provider' | 'admin' | 'system';

const ACTIVE: BookingStatus[] = ['SCHEDULED', 'IN_PROGRESS'];
const HOUR = 3600_000;

const PCT = `${Math.round(CUSTOMER_FEE_RATE * 100)}%`;

/**
 * Outcomes that are final for the money: flagActionRequired must never
 * overwrite them (a late Stripe failure on a side step — e.g. releasing a hold
 * after the final charge — must not hide that the customer paid / was refunded).
 */
const TERMINAL_PAYMENT_STATUSES: string[] = [
  ...SETTLED_PAYMENT_STATUSES, PS.CANCELLATION_FEE, PS.RELEASED,
];

/** Pre-charge statuses from which the final payment may be recorded. */
const PAYABLE_FROM: string[] = [PS.DEPOSIT_HELD, PS.ACTION_REQUIRED, PS.PAYMENT_FAILED];

const IN_PROGRESS_MSG = 'This payment is already being processed. Refresh in a moment to see the result.';

function fail(status: number, code: string, error: string): LifecycleFail {
  return { ok: false, status, code, error };
}

const inProgressFail = () => fail(409, 'IN_PROGRESS', IN_PROGRESS_MSG);

function eur(n: number | null | undefined): string {
  return `€${(Number(n) || 0).toFixed(2)}`;
}

const customerHref = (id: string) => `/bookings/${id}`;
const providerHref = (id: string) => `/provider/jobs/${id}`;
const payHref = (id: string) => `/bookings/${id}?pay=final`;

// ───────────────────────────────────────────────────────────────────────────
// Loading
// ───────────────────────────────────────────────────────────────────────────

const PAYMENT_SELECT = {
  id: true, bookingId: true, amount: true, depositAmount: true, platformFee: true,
  status: true, stripeSessionId: true, stripeIntentId: true, stripeChargeId: true,
  createdAt: true, stripePaymentMethodId: true, holdAuthorizedAt: true,
  holdExpiredAt: true, refundedAmount: true, failureReason: true,
} as const;

const LC_SELECT = {
  id: true, status: true, scheduledAt: true, totalAmount: true, depositAmount: true,
  canceledAt: true, canceledBy: true, completionRequestedAt: true, completionPhotos: true,
  completedAt: true, proposedAmount: true, proposedReason: true, autoConfirmed: true,
  quoteId: true, createdAt: true,
  customer: {
    select: {
      id: true, userId: true, stripeCustomerId: true,
      user: { select: { id: true, name: true, email: true } },
    },
  },
  provider: {
    select: {
      id: true, userId: true, isVerified: true, stripeAccountId: true, stripeOnboarded: true,
      user: { select: { id: true, name: true } },
    },
  },
  quote: { select: { requestId: true, request: { select: { category: { select: { name: true } } } } } },
  payment: { select: PAYMENT_SELECT },
  disputes: {
    where: { status: DISPUTE_STATUS.OPEN },
    select: { id: true, openedByRole: true, reason: true, createdAt: true },
  },
} satisfies Prisma.BookingSelect;

export type LifecycleBooking = Prisma.BookingGetPayload<{ select: typeof LC_SELECT }>;
type PaymentRow = NonNullable<LifecycleBooking['payment']>;

const MIGRATION_PENDING = fail(
  503,
  'MIGRATION_PENDING',
  'Payments are being upgraded — please try again in a few minutes.',
);

async function loadBooking(bookingId: string): Promise<{ ok: true; b: LifecycleBooking } | LifecycleFail> {
  if (!bookingId || typeof bookingId !== 'string') return fail(400, 'BAD_REQUEST', 'bookingId required');
  try {
    const b = await prisma.booking.findUnique({ where: { id: bookingId }, select: LC_SELECT });
    if (!b) return fail(404, 'NOT_FOUND', 'Booking not found');
    return { ok: true, b };
  } catch (err) {
    if (isColumnError(err)) {
      console.error('[lifecycle] payments-lifecycle migration not applied:', err);
      return MIGRATION_PENDING;
    }
    throw err;
  }
}

function sideOf(b: LifecycleBooking, actor: Actor): Side | null {
  if (actor.role === 'SYSTEM') return 'system';
  if (actor.role === 'ADMIN') return 'admin';
  if (actor.userId && b.customer?.userId === actor.userId) return 'customer';
  if (actor.userId && b.provider?.userId === actor.userId) return 'provider';
  return null;
}

function serviceName(b: LifecycleBooking): string {
  return b.quote?.request?.category?.name ?? 'Service';
}

function holdCentsOf(b: LifecycleBooking): number {
  const p = b.payment;
  return toCents(p?.depositAmount ?? b.depositAmount ?? holdAmount(b.totalAmount));
}

function hasOpenDispute(b: LifecycleBooking): boolean {
  return (b.disputes?.length ?? 0) > 0;
}

// ───────────────────────────────────────────────────────────────────────────
// Side-effect helpers (never throw)
// ───────────────────────────────────────────────────────────────────────────

async function notify(userId: string | null | undefined, type: string, title: string, body: string, href: string) {
  if (!userId) return;
  await createNotification({ userId, type, title, body, href });
}

async function adminIds(): Promise<string[]> {
  const admins = await prisma.user
    .findMany({ where: { role: 'ADMIN' }, select: { id: true } })
    .catch(() => [] as { id: string }[]);
  return admins.map(a => a.id);
}

/** AdminTicket + admin notifications. Description always names the booking. */
async function openTicket(params: { bookingId: string; subject: string; detail: string; reporterId?: string }) {
  try {
    await prisma.adminTicket.create({
      data: {
        reporterId: params.reporterId || 'system',
        subject: `[Payments] ${params.subject}`.slice(0, 200),
        description: `Booking: ${params.bookingId}\n\n${params.detail}`.slice(0, 5000),
        status: 'OPEN',
      },
      select: { id: true },
    });
  } catch (err) {
    console.error('[lifecycle] could not create admin ticket:', err);
  }
  for (const id of await adminIds()) {
    await notify(id, 'payment', 'Payment needs attention', params.subject, '/admin/dashboard');
  }
}

/**
 * A Stripe operation failed: mark the payment ACTION_REQUIRED (unless it is
 * already settled — PAID is never downgraded), store the reason, open a ticket.
 */
async function flagActionRequired(
  b: LifecycleBooking,
  subject: string,
  reason: string,
  actor: Actor,
  opts: { setStatus?: boolean } = {},
): Promise<void> {
  const setStatus = opts.setStatus !== false;
  if (b.payment) {
    // Status precondition: terminal outcomes (PAID, CANCELLATION_FEE,
    // RELEASED, PARTIAL_REFUND, REFUNDED) are never overwritten; on those rows
    // only the reason is recorded and the ticket carries the detail.
    await prisma.payment
      .updateMany({
        where: { bookingId: b.id, status: { notIn: TERMINAL_PAYMENT_STATUSES } },
        data: {
          ...(setStatus ? { status: PS.ACTION_REQUIRED } : {}),
          failureReason: reason.slice(0, 500),
        },
      })
      .catch(err => console.error('[lifecycle] flagActionRequired update failed:', err));
  }
  console.error(`[lifecycle] ACTION_REQUIRED booking=${b.id}: ${subject} — ${reason}`);
  await openTicket({ bookingId: b.id, subject, detail: reason, reporterId: actor.userId });
}

async function setPayment(
  bookingId: string,
  from: string[],
  data: Prisma.PaymentUpdateManyMutationInput,
): Promise<number> {
  const r = await prisma.payment.updateMany({ where: { bookingId, status: { in: from } }, data });
  return r.count;
}

async function readPayment(bookingId: string) {
  return prisma.payment.findUnique({
    where: { bookingId },
    select: { status: true, stripeIntentId: true, stripeChargeId: true, stripeSessionId: true },
  });
}

/**
 * Status-conditioned write whose row count gates what the caller reports.
 * count 1 → done. count 0 → re-read: if the row already shows an acceptable
 * status (a concurrent request/webhook wrote the same outcome) it is still a
 * success; otherwise the caller gets the real status and must re-decide or
 * fail honestly — never report the write as done.
 */
async function writePayment(
  bookingId: string,
  from: string[],
  data: Prisma.PaymentUpdateManyMutationInput,
  accept: string[] = typeof data.status === 'string' ? [data.status] : [],
): Promise<{ ok: true; status: string | null } | { ok: false; status: string | null }> {
  const n = await setPayment(bookingId, from, data);
  if (n > 0) return { ok: true, status: typeof data.status === 'string' ? data.status : null };
  const now = await readPayment(bookingId).catch(() => null);
  const status = now?.status ?? null;
  if (status && accept.includes(status)) return { ok: true, status };
  return { ok: false, status };
}

/** Best-effort write of 20261227010000 columns (never breaks the caller on an older DB). */
async function bestEffortPayment(bookingId: string, where: Prisma.PaymentWhereInput, data: Prisma.PaymentUpdateManyMutationInput) {
  await prisma.payment.updateMany({ where: { bookingId, ...where }, data }).catch(err => {
    if (!isColumnError(err)) console.error('[lifecycle] follow-up column write failed:', err);
  });
}

async function saveCustomerId(customerProfileId: string, stripeCustomerId: string | null) {
  if (!stripeCustomerId) return;
  await prisma.customerProfile
    .updateMany({ where: { id: customerProfileId, stripeCustomerId: null }, data: { stripeCustomerId } })
    .catch(err => console.error('[lifecycle] could not store stripeCustomerId:', err));
}

// ───────────────────────────────────────────────────────────────────────────
// Booking creation support (used by app/api/quotes accept)
// ───────────────────────────────────────────────────────────────────────────

export type ReadinessResult =
  | { ok: true }
  | { ok: false; code: 'PROVIDER_NOT_VERIFIED' | 'PROVIDER_PAYOUTS_NOT_READY' | 'PROVIDER_NOT_FOUND'; reason: string };

/** A provider can take bookings only when verified AND Stripe-onboarded. */
export async function providerPaymentReadiness(providerProfileId: string): Promise<ReadinessResult> {
  const p = await prisma.providerProfile
    .findUnique({
      where: { id: providerProfileId },
      select: { isVerified: true, stripeAccountId: true, stripeOnboarded: true },
    })
    .catch((err: unknown) => {
      if (isColumnError(err)) return { isVerified: false, stripeAccountId: null, stripeOnboarded: false };
      throw err;
    });
  if (!p) return { ok: false, code: 'PROVIDER_NOT_FOUND', reason: 'Provider not found.' };
  if (!p.isVerified) {
    return { ok: false, code: 'PROVIDER_NOT_VERIFIED', reason: 'This pro has not completed verification yet.' };
  }
  if (!p.stripeOnboarded || !p.stripeAccountId) {
    return { ok: false, code: 'PROVIDER_PAYOUTS_NOT_READY', reason: 'This pro has not finished setting up payouts yet.' };
  }
  return { ok: true };
}

/**
 * Create the PENDING Payment row for a freshly accepted booking, on the new
 * terms: amount = customerTotal, platformFee = Aladdin's revenue (= the 15% fee
 * at 0% commission), depositAmount = holdAmount. Never throws: a DB behind on
 * migrations falls back to the init-era columns.
 */
/** The PENDING Payment row's money fields for a new booking at `price` (lib/fees). */
export function pendingPaymentTerms(price: number) {
  return {
    amount: customerTotal(price),
    depositAmount: holdAmount(price),
    platformFee: platformRevenue(price),
    status: PS.PENDING,
  };
}

export async function createPendingPayment(bookingId: string, price: number): Promise<void> {
  const data = { bookingId, ...pendingPaymentTerms(price) };
  await prisma.payment.create({ data, select: { id: true } }).catch(async (err: unknown) => {
    const msg = err instanceof Error ? err.message : String(err);
    if ((err as any)?.code === 'P2002') return; // already exists — idempotent
    if (isColumnError(err) || msg.includes('column') || msg.includes('depositAmount') || msg.includes('platformFee')) {
      await prisma.payment
        .create({ data: { bookingId, amount: data.amount, status: PS.PENDING }, select: { id: true } })
        .catch(e2 => console.error('[lifecycle] createPendingPayment fallback failed:', e2));
      return;
    }
    console.error('[lifecycle] createPendingPayment failed:', err);
  });
}

// ───────────────────────────────────────────────────────────────────────────
// Money building blocks
// ───────────────────────────────────────────────────────────────────────────

type MoneyOutcome =
  | { ok: true; paymentStatus: string | null; inProgress?: false }
  /** inProgress: a concurrent request holds the Stripe idempotency key — not a failure; nothing flagged. */
  | { ok: false; paymentStatus: string | null; reason: string; inProgress?: boolean };

/**
 * Run a Stripe step; if a concurrent request holds the same idempotency key /
 * object lock, wait briefly and try once more (the other request has usually
 * finished by then and the retry returns its result).
 */
async function retryIfInProgress<T extends { ok: boolean; kind?: string }>(fn: () => Promise<T>): Promise<T> {
  const first = await fn();
  if (!sp.isInProgress(first)) return first;
  await new Promise(r => setTimeout(r, 1500));
  return fn();
}

function inProgressOutcome(status: string | null | undefined): MoneyOutcome {
  return { ok: false, paymentStatus: status ?? null, reason: IN_PROGRESS_MSG, inProgress: true };
}

/** A money write lost its row-count check and the re-read shows another state: ticket + honest failure. */
async function writeConflict(b: LifecycleBooking, what: string, status: string | null, actor: Actor): Promise<MoneyOutcome> {
  const reason = `${what}, but the payment record is ${status ?? 'missing'} so it was not updated.`;
  console.error(`[lifecycle] write conflict booking=${b.id}: ${reason}`);
  await openTicket({ bookingId: b.id, subject: 'Payment state conflict', detail: `${reason} Reconcile with Stripe.`, reporterId: actor.userId });
  return { ok: false, paymentStatus: status, reason };
}

/**
 * Expire the open hold checkout of a PENDING payment. If the customer paid it
 * in the meantime, release the hold that payment produced.
 */
async function expirePendingCheckout(b: LifecycleBooking, actor: Actor): Promise<MoneyOutcome> {
  const p = b.payment;
  if (!p?.stripeSessionId) return { ok: true, paymentStatus: p?.status ?? null };
  const r = await sp.expireCheckout(p.stripeSessionId);
  if (r.ok === false) {
    if (sp.isInProgress(r)) return inProgressOutcome(p.status);
    // An unexpirable session (e.g. created under another key) can't be paid
    // for a canceled booking anyway: the webhook releases any late hold.
    console.warn(`[lifecycle] could not expire checkout for booking ${b.id}:`, r.reason);
    return { ok: true, paymentStatus: p.status };
  }
  if (r.outcome !== 'complete' || !r.paymentIntentId) return { ok: true, paymentStatus: p.status };
  return releaseIntentOrRefund(b, r.paymentIntentId, [PS.PENDING, PS.DEPOSIT_HELD], actor);
}

/** Release a hold; if it was captured (legacy deposit) refund it instead. */
async function releaseIntentOrRefund(
  b: LifecycleBooking,
  intentId: string,
  from: string[],
  actor: Actor,
): Promise<MoneyOutcome> {
  const rel = await retryIfInProgress(() => sp.releaseHold(intentId));
  if (rel.ok === false) {
    if (sp.isInProgress(rel)) return inProgressOutcome(b.payment?.status);
    await flagActionRequired(b, 'Card hold could not be released', `${rel.reason} (intent ${intentId})`, actor);
    return { ok: false, paymentStatus: PS.ACTION_REQUIRED, reason: rel.reason };
  }
  if (rel.outcome !== 'captured') {
    const w = await writePayment(b.id, from, { status: PS.RELEASED, failureReason: null });
    if (w.ok === false) return writeConflict(b, `Hold ${intentId} was released in Stripe`, w.status, actor);
    return { ok: true, paymentStatus: PS.RELEASED };
  }
  // Captured (legacy automatic-capture deposit): give it back in full. One
  // return per intent, so the key is per intent (a replay returns the same refund).
  const ref = await retryIfInProgress(() => sp.refund({ intentId, idempotencyKey: `return-${b.id}-${intentId}`, bookingId: b.id, op: `return-${intentId}` }));
  if (ref.ok === false) {
    if (sp.isInProgress(ref)) return inProgressOutcome(b.payment?.status);
    await flagActionRequired(b, 'Deposit refund failed', `${ref.reason} (intent ${intentId})`, actor);
    return { ok: false, paymentStatus: PS.ACTION_REQUIRED, reason: ref.reason };
  }
  // Status + refundedAmount come from what Stripe reports, never from summing responses.
  return syncRefundState(b, from, actor, { extraIntentId: intentId });
}

/** Give the customer their money back: release the hold (or refund a legacy deposit). */
async function returnHoldMoney(b: LifecycleBooking, actor: Actor): Promise<MoneyOutcome> {
  const p = b.payment;
  if (!p) return { ok: true, paymentStatus: null };
  if (p.status === PS.PENDING) return expirePendingCheckout(b, actor);
  if (!p.stripeIntentId) {
    const reason = 'No card hold on record for this booking — check Stripe manually.';
    await flagActionRequired(b, 'Hold release impossible (no intent)', reason, actor);
    return { ok: false, paymentStatus: PS.ACTION_REQUIRED, reason };
  }
  return releaseIntentOrRefund(b, p.stripeIntentId, [PS.DEPOSIT_HELD, PS.ACTION_REQUIRED, PS.PAYMENT_FAILED], actor);
}

/**
 * Keep the hold as a late-cancel / no-show fee: capture it (application fee 0
 * — 100% to the provider). If the authorisation has expired, charge the saved
 * card for the same amount. Anything else → ACTION_REQUIRED.
 */
async function keepHoldAsFee(b: LifecycleBooking, actor: Actor): Promise<MoneyOutcome> {
  const p = b.payment;
  const from = [PS.DEPOSIT_HELD, PS.ACTION_REQUIRED];
  if (!p?.stripeIntentId) {
    const reason = 'No card hold on record — the cancellation fee could not be collected.';
    await flagActionRequired(b, 'Cancellation fee not collected', reason, actor);
    return { ok: false, paymentStatus: PS.ACTION_REQUIRED, reason };
  }
  const holdId = p.stripeIntentId;
  const cap = await retryIfInProgress(() => sp.captureHoldAsFee(holdId));
  if (cap.ok === true) {
    const w = await writePayment(b.id, from, { status: PS.CANCELLATION_FEE, failureReason: null });
    if (w.ok === false) return writeConflict(b, `Hold ${p.stripeIntentId} was captured as a cancellation fee`, w.status, actor);
    return { ok: true, paymentStatus: PS.CANCELLATION_FEE };
  }
  if (sp.isInProgress(cap)) return inProgressOutcome(p.status);
  if (cap.code === 'hold_expired') {
    const customerId = b.customer?.stripeCustomerId;
    const pm = p.stripePaymentMethodId;
    const acct = b.provider?.stripeAccountId;
    const cents = holdCentsOf(b);
    if (customerId && pm && acct && cents > 0) {
      const ch = await sp.chargeSavedCard({
        bookingId: b.id, kind: 'fee', customerId, paymentMethodId: pm, providerAccountId: acct,
        amountCents: cents, applicationFeeCents: 0, captureMethod: 'automatic',
        idempotencyKey: `fee-${b.id}-${cents}`,
      });
      if (ch.ok === true) {
        const w = await writePayment(b.id, from, { status: PS.CANCELLATION_FEE, stripeChargeId: ch.intentId, failureReason: null });
        if (w.ok === false) return writeConflict(b, `Cancellation fee ${ch.intentId} was charged`, w.status, actor);
        return { ok: true, paymentStatus: PS.CANCELLATION_FEE };
      }
      if (sp.isInProgress(ch)) return inProgressOutcome(p.status);
      await flagActionRequired(b, 'Cancellation fee charge failed', `Hold expired; saved-card charge failed: ${ch.reason}`, actor);
      return { ok: false, paymentStatus: PS.ACTION_REQUIRED, reason: ch.reason };
    }
    const reason = 'Hold expired and no saved card is available to collect the cancellation fee.';
    await flagActionRequired(b, 'Cancellation fee not collected', reason, actor);
    return { ok: false, paymentStatus: PS.ACTION_REQUIRED, reason };
  }
  await flagActionRequired(b, 'Cancellation fee capture failed', cap.reason, actor);
  return { ok: false, paymentStatus: PS.ACTION_REQUIRED, reason: cap.reason };
}

type CapturedState = { snaps: sp.IntentSnapshot[]; capturedCents: number; refundedCents: number; refundableCents: number };

/** What Stripe says has been captured/refunded across this payment's intents. */
async function capturedState(p: { stripeChargeId: string | null; stripeIntentId: string | null; extra?: string | null }): Promise<{ ok: true; s: CapturedState } | { ok: false; reason: string; inProgress?: boolean }> {
  const ids = Array.from(new Set([p.stripeChargeId, p.stripeIntentId, p.extra].filter(Boolean))) as string[];
  const snaps: sp.IntentSnapshot[] = [];
  for (const id of ids) {
    const r = await sp.retrieveIntent(id);
    if (r.ok === false) return { ok: false, reason: r.reason, inProgress: sp.isInProgress(r) };
    snaps.push(sp.snapshotIntent(r.intent));
  }
  const captured = snaps.filter(s => s.capturedCents > 0);
  return {
    ok: true,
    s: {
      snaps,
      capturedCents: captured.reduce((n, s) => n + s.capturedCents, 0),
      refundedCents: captured.reduce((n, s) => n + s.refundedCents, 0),
      refundableCents: captured.reduce((n, s) => n + s.refundableCents, 0),
    },
  };
}

const REFUND_SYNC_FROM: string[] = [
  PS.PAID, PS.CANCELLATION_FEE, PS.PARTIAL_REFUND, PS.REFUNDED, PS.ACTION_REQUIRED,
  PS.DEPOSIT_HELD, PS.PAYMENT_FAILED, PS.PENDING,
];

/**
 * Re-read the payment's intents from Stripe and write refundedAmount + status
 * from what Stripe reports (never from summing our own refund responses, so a
 * replayed idempotent refund can't inflate refundedAmount or flip the status).
 * `released`: an uncaptured hold was released in this action.
 */
async function syncRefundState(
  b: LifecycleBooking,
  from: string[],
  actor: Actor,
  opts: { released?: boolean; extraIntentId?: string } = {},
): Promise<MoneyOutcome> {
  const fresh = await readPayment(b.id).catch(() => null);
  const ids = {
    stripeChargeId: fresh?.stripeChargeId ?? b.payment?.stripeChargeId ?? null,
    stripeIntentId: fresh?.stripeIntentId ?? b.payment?.stripeIntentId ?? null,
    extra: opts.extraIntentId ?? null,
  };
  const st = await capturedState(ids);
  if (st.ok === false) {
    // Money moved but we can't read the result: the charge.refunded webhook
    // re-syncs; tell the admin and don't pretend a status.
    await openTicket({ bookingId: b.id, subject: 'Refund issued, status not synced', detail: `Stripe read failed after the refund: ${st.reason}. The charge.refunded webhook will re-sync; verify in Stripe.`, reporterId: actor.userId });
    return { ok: false, paymentStatus: fresh?.status ?? b.payment?.status ?? null, reason: `Refund issued but its status could not be confirmed: ${st.reason}` };
  }
  const { capturedCents, refundedCents } = st.s;
  let status: string | null = null;
  if (capturedCents > 0 && refundedCents > 0) status = refundedCents >= capturedCents ? PS.REFUNDED : PS.PARTIAL_REFUND;
  else if (capturedCents === 0 && opts.released) status = PS.RELEASED;
  if (!status) return { ok: true, paymentStatus: fresh?.status ?? b.payment?.status ?? null };
  const w = await writePayment(b.id, from, { status, refundedAmount: fromCents(refundedCents), failureReason: null });
  if (w.ok === false) return writeConflict(b, `Stripe shows ${eur(fromCents(refundedCents))} refunded of ${eur(fromCents(capturedCents))}`, w.status, actor);
  return { ok: true, paymentStatus: w.status };
}

/**
 * Refund captured money (amountCents, or everything refundable when null),
 * final charge first, then any captured hold/legacy deposit. Optionally also
 * release a still-uncaptured hold.
 *
 * Idempotency is per OPERATION (`op`): a dispute id, or an admin request id.
 * Every refund carries metadata.op; before refunding, the refunds already made
 * by this op are read back from Stripe and subtracted, so retrying the same
 * operation (crash, timeout, double submit) never refunds twice — while two
 * distinct operations of the same amount are two refunds, as intended. The
 * resulting status/refundedAmount are re-read from Stripe (syncRefundState).
 */
async function refundCaptured(
  b: LifecycleBooking,
  amountCents: number | null,
  op: string,
  actor: Actor,
  opts: { releaseUncapturedHold?: boolean } = {},
): Promise<MoneyOutcome & { refundedNowCents?: number }> {
  const p = b.payment;
  if (!p) return { ok: false, paymentStatus: 'NONE', reason: 'No payment record' };
  const st = await capturedState(p);
  if (st.ok === false) {
    if (st.inProgress) return inProgressOutcome(p.status);
    await flagActionRequired(b, 'Refund failed (Stripe read)', st.reason, actor, { setStatus: false });
    return { ok: false, paymentStatus: p.status, reason: st.reason };
  }
  const { snaps } = st.s;
  const captured = snaps.filter(s => s.capturedCents > 0);

  // What this operation already refunded (earlier attempt that crashed / timed out).
  let doneByOp = 0;
  const doneOnIntent = new Map<string, number>();
  for (const s of captured) {
    const l = await sp.listRefunds(s.id);
    if (l.ok === false) {
      if (sp.isInProgress(l)) return inProgressOutcome(p.status);
      await flagActionRequired(b, 'Refund failed (Stripe read)', l.reason, actor, { setStatus: false });
      return { ok: false, paymentStatus: p.status, reason: l.reason };
    }
    const mine = l.refunds
      .filter(r => r.op === op && r.status !== 'failed' && r.status !== 'canceled')
      .reduce((n, r) => n + r.amountCents, 0);
    doneOnIntent.set(s.id, mine);
    doneByOp += mine;
  }

  const want = amountCents == null ? st.s.refundableCents : Math.max(0, Math.round(amountCents) - doneByOp);
  if (want > st.s.refundableCents) {
    return {
      ok: false,
      paymentStatus: p.status,
      reason: `Only ${eur(fromCents(st.s.refundableCents))} is refundable on this booking.`,
    };
  }

  let remaining = want;
  let refundedNow = 0;
  let failure: string | null = null;
  let inProgress = false;
  const ordered = [...captured].sort((a, c) => (a.id === p.stripeChargeId ? -1 : c.id === p.stripeChargeId ? 1 : 0));
  for (const s of ordered) {
    if (remaining <= 0) break;
    const take = Math.min(remaining, s.refundableCents);
    if (take <= 0) continue;
    // Key = op + intent + what this op had already refunded on the intent:
    // deterministic for a retry of the same step, distinct for the next step.
    const r = await sp.refund({
      intentId: s.id, amountCents: take, bookingId: b.id, op,
      idempotencyKey: `refund-${op}-${s.id}-${doneOnIntent.get(s.id) ?? 0}-${take}`,
    });
    if (r.ok === false) { failure = r.reason; inProgress = sp.isInProgress(r); break; }
    refundedNow += r.amountCents;
    remaining -= r.amountCents;
  }

  let released = false;
  if (!failure && opts.releaseUncapturedHold) {
    const hold = snaps.find(s => s.id === p.stripeIntentId && s.status === 'requires_capture');
    if (hold) {
      const rel = await sp.releaseHold(hold.id);
      if (rel.ok === false) { failure = `Refund done but hold release failed: ${rel.reason}`; inProgress = sp.isInProgress(rel); }
      else released = true;
    }
  }

  const synced = (refundedNow > 0 || released || doneByOp > 0)
    ? await syncRefundState(b, REFUND_SYNC_FROM, actor, { released })
    : { ok: true as const, paymentStatus: p.status };
  const status = synced.paymentStatus;

  if (failure) {
    if (inProgress) return { ...inProgressOutcome(status), refundedNowCents: refundedNow };
    await openTicket({
      bookingId: b.id,
      subject: 'Refund incomplete',
      detail: `${failure}. Refunded so far in this action: ${eur(fromCents(refundedNow))} of ${eur(fromCents(want))} (operation ${op}).`,
      reporterId: actor.userId,
    });
    return { ok: false, paymentStatus: status, reason: failure, refundedNowCents: refundedNow };
  }
  if (synced.ok === false) return { ...synced, refundedNowCents: refundedNow };
  return { ok: true, paymentStatus: status, refundedNowCents: refundedNow };
}

type AmountDue =
  | {
      ok: true;
      amountCents: number;
      applicationFeeCents: number;
      legacyCapturedCents: number;
      /** Net (captured − refunded) of the recorded final PaymentIntent, if it succeeded. */
      finalCapturedCents: number;
      /** The recorded final PaymentIntent when it has succeeded, else null. */
      succeededFinalId: string | null;
      /** Captured beyond the current total (e.g. a legacy deposit larger than a reduced price). */
      overpaidCents: number;
      customerId: string | null;
      paymentMethodId: string | null;
      holdIntentId: string | null;
      holdStatus: string | null;
    }
  /** transient: Stripe could not be read right now (network / concurrent request) — retry later. */
  | { ok: false; reason: string; transient?: boolean };

/**
 * What the customer still owes at completion, from Payment.amount /
 * platformFee (the lifecycle keeps those current through change orders and
 * dispute adjustments) minus everything Stripe says is already captured and
 * not refunded: a legacy deposit on the hold intent AND the recorded final
 * PaymentIntent (stripeChargeId). Never trusts our own status for that.
 * opts.excludeFinalId: leave this final intent out (the one being applied).
 */
async function computeAmountDue(
  b: LifecycleBooking,
  opts: { holdIntentOverride?: string | null; excludeFinalId?: string | null } = {},
): Promise<AmountDue> {
  const p = b.payment;
  if (!p) return { ok: false, reason: 'No payment record' };
  const totalCents = toCents(p.amount);
  const feeCents = p.platformFee != null ? toCents(p.platformFee) : applicationFeeCents(b.totalAmount);
  let legacy = 0;
  let feeTaken = 0;
  let holdStatus: string | null = null;
  let customerId = b.customer?.stripeCustomerId ?? null;
  let paymentMethodId = p.stripePaymentMethodId ?? null;
  const holdIntentId = opts.holdIntentOverride !== undefined ? opts.holdIntentOverride : p.stripeIntentId ?? null;
  const transient = (k: string) => k === 'unknown' || k === 'in_progress';

  if (holdIntentId) {
    const r = await sp.retrieveIntent(holdIntentId);
    if (r.ok === false) {
      return { ok: false, reason: `Could not read the hold from Stripe: ${r.reason}`, transient: transient(r.kind) };
    }
    const s = sp.snapshotIntent(r.intent);
    holdStatus = s.status;
    if (s.status === 'succeeded') {
      // Legacy automatic-capture deposit: already captured, fee already taken.
      legacy = s.refundableCents;
      feeTaken += s.capturedCents > 0 ? Math.round(s.applicationFeeCents * (s.refundableCents / s.capturedCents)) : 0;
    }
    customerId = customerId ?? s.customerId;
    paymentMethodId = paymentMethodId ?? s.paymentMethodId;
  } else if (p.status === PS.DEPOSIT_HELD) {
    return { ok: false, reason: 'Booking is marked secured but has no Stripe hold on record.' };
  }

  let finalNet = 0;
  let succeededFinalId: string | null = null;
  const finalId = p.stripeChargeId && p.stripeChargeId !== holdIntentId && p.stripeChargeId !== opts.excludeFinalId ? p.stripeChargeId : null;
  if (finalId) {
    const r = await sp.retrieveIntent(finalId);
    if (r.ok === false) {
      return { ok: false, reason: `Could not read the recorded final payment from Stripe: ${r.reason}`, transient: transient(r.kind) };
    }
    const s = sp.snapshotIntent(r.intent);
    if (s.status === 'succeeded') {
      succeededFinalId = s.id;
      finalNet = s.refundableCents;
      feeTaken += s.capturedCents > 0 ? Math.round(s.applicationFeeCents * (s.refundableCents / s.capturedCents)) : 0;
    }
  }

  const captured = legacy + finalNet;
  const amountCents = Math.max(0, totalCents - captured);
  const appFee = Math.min(Math.max(0, feeCents - feeTaken), amountCents);
  return {
    ok: true, amountCents, applicationFeeCents: appFee, legacyCapturedCents: legacy,
    finalCapturedCents: finalNet, succeededFinalId, overpaidCents: Math.max(0, captured - totalCents),
    customerId, paymentMethodId, holdIntentId, holdStatus,
  };
}

/**
 * PAID transition (idempotent). Notifies only when this call made the change.
 * Never replaces a recorded final PaymentIntent with a different one: the
 * write requires stripeChargeId to be empty or already this intent.
 *   updated  — this call wrote PAID
 *   already  — the row is already settled with this final intent (webhook won the race)
 *   conflict — the row is in another state; the caller must not report PAID
 */
async function markPaid(
  b: LifecycleBooking,
  finalIntentId: string | null,
  chargedCents: number,
  appFeeCents: number,
): Promise<{ result: 'updated' | 'already' | 'conflict'; status: string | null }> {
  const r = await prisma.payment.updateMany({
    where: {
      bookingId: b.id,
      status: { in: PAYABLE_FROM },
      ...(finalIntentId ? { OR: [{ stripeChargeId: null }, { stripeChargeId: finalIntentId }] } : {}),
    },
    data: {
      status: PS.PAID,
      ...(finalIntentId ? { stripeChargeId: finalIntentId } : {}),
      failureReason: null,
    },
  });
  const count = r.count;
  if (count === 1) {
    // New-flow PAID rows are verified by construction: mark them so the legacy
    // reconciliation never needs to re-read them from Stripe.
    await bestEffortPayment(b.id, { status: PS.PAID }, { reconciledAt: new Date() });
    await notify(b.customer?.userId, 'payment', 'Payment complete',
      `You were charged ${eur(fromCents(chargedCents))} for your completed job (price + ${PCT} service fee). The card hold has been released.`,
      customerHref(b.id));
    await notify(b.provider?.userId, 'payment', 'Payment received',
      `${eur(fromCents(chargedCents - appFeeCents))} is on its way to your Stripe account for this job.`,
      providerHref(b.id));
    return { result: 'updated', status: PS.PAID };
  }
  const now = await readPayment(b.id).catch(() => null);
  const status = now?.status ?? null;
  if (status && SETTLED_PAYMENT_STATUSES.includes(status) && (!finalIntentId || now?.stripeChargeId === finalIntentId)) {
    return { result: 'already', status };
  }
  return { result: 'conflict', status };
}

/** PAYMENT_FAILED transition (idempotent) + pay-link notification. */
async function markPaymentFailed(b: LifecycleBooking, reason: string, amountCents: number): Promise<boolean> {
  // stripeChargeId: null — a row that records a (succeeded) final charge is
  // never sent back to "please pay"; it needs reconciliation, not a pay link.
  const { count } = await prisma.payment.updateMany({
    where: { bookingId: b.id, status: { in: [PS.DEPOSIT_HELD, PS.ACTION_REQUIRED] }, stripeChargeId: null },
    data: { status: PS.PAYMENT_FAILED, failureReason: reason.slice(0, 500) },
  });
  if (count === 1) {
    // Start the reminder clock (remindFailedPayments). The failure notice
    // below counts as day 0's reminder.
    await bestEffortPayment(b.id, { status: PS.PAYMENT_FAILED }, {
      paymentFailedAt: new Date(), paymentRemindersSent: 0, lastPaymentReminderAt: new Date(), paymentEscalatedAt: null,
    });
    await notify(b.customer?.userId, 'payment', 'Action needed: complete your payment',
      `We couldn't charge your saved card for the completed job (${eur(fromCents(amountCents))}). Please pay securely via Stripe.`,
      payHref(b.id));
    await notify(b.provider?.userId, 'payment', 'Customer payment pending',
      "The customer's card couldn't be charged automatically. We've asked them to pay; you'll be notified when it goes through.",
      providerHref(b.id));
  }
  return count === 1;
}

async function releaseHoldAfterPayment(b: LifecycleBooking, holdIntentId: string | null, actor: Actor) {
  if (!holdIntentId) return;
  const rel = await sp.releaseHold(holdIntentId);
  if (rel.ok === false && !sp.isInProgress(rel)) {
    await openTicket({
      bookingId: b.id,
      subject: 'Hold not released after final payment',
      detail: `Final payment succeeded but the hold ${holdIntentId} could not be canceled: ${rel.reason}. It will lapse on its own within ~7 days; cancel it in Stripe to free the customer's funds sooner.`,
      reporterId: actor.userId,
    });
  }
}

/** Is there an OPEN dispute right now (fresh read, not the loaded snapshot)? */
async function openDisputeExists(bookingId: string): Promise<boolean> {
  const n = await prisma.dispute
    .count({ where: { bookingId, status: DISPUTE_STATUS.OPEN } })
    .catch((err: unknown) => { if (isColumnError(err)) return 0; throw err; });
  return n > 0;
}

function tooEarlyFail(b: LifecycleBooking): LifecycleFail {
  return fail(409, 'COMPLETION_TOO_EARLY', `The job is scheduled for ${b.scheduledAt.toISOString()}. It can be completed and charged only once the scheduled time has passed.`);
}

/**
 * Nothing further is owed (everything was captured already). If more was
 * captured than the current total (e.g. a legacy deposit larger than a price
 * reduced by a dispute), refund the excess from that capture first, then PAID
 * (or PARTIAL_REFUND, as Stripe reports it).
 */
async function settleNothingDue(b: LifecycleBooking, due: Extract<AmountDue, { ok: true }>, actor: Actor): Promise<LifecycleResult> {
  const bookingId = b.id;
  let refunded = false;
  if (due.overpaidCents > 0 && due.holdStatus === 'succeeded' && due.holdIntentId) {
    const ref = await retryIfInProgress(() => sp.refund({
      intentId: due.holdIntentId!, amountCents: due.overpaidCents, bookingId, op: `excess-${due.holdIntentId}`,
      idempotencyKey: `excess-${bookingId}-${due.holdIntentId}-${due.overpaidCents}`,
    }));
    if (ref.ok === false) {
      if (sp.isInProgress(ref)) return inProgressFail();
      await flagActionRequired(b, 'Excess deposit refund failed', `${eur(fromCents(due.overpaidCents))} captured beyond the amount due could not be refunded: ${ref.reason}`, actor);
      return { ok: true, bookingId, message: 'Job confirmed.', messageCode: 'JOB_CONFIRMED', paymentStatus: PS.ACTION_REQUIRED, warning: 'The excess could not be refunded automatically; our team has been notified.', warningCode: 'ACTION_REQUIRED_TICKET' };
    }
    refunded = true;
  }
  const m = await markPaid(b, null, due.legacyCapturedCents - due.overpaidCents, 0);
  if (m.result === 'conflict') {
    const c = await writeConflict(b, 'Nothing further was due', m.status, actor);
    return fail(409, 'CONFLICT', c.ok === false ? c.reason : 'Payment changed meanwhile.');
  }
  let status = m.status ?? PS.PAID;
  if (refunded) {
    const synced = await syncRefundState(b, REFUND_SYNC_FROM, actor);
    status = synced.paymentStatus ?? status;
    await notify(b.customer?.userId, 'payment', 'Refund issued',
      `${eur(fromCents(due.overpaidCents))} you paid beyond the final amount is being refunded to your card.`, customerHref(bookingId));
  }
  return {
    ok: true, bookingId, paymentStatus: status,
    message: refunded ? `Job confirmed. Nothing further to charge; ${eur(fromCents(due.overpaidCents))} refunded.` : 'Job confirmed. Nothing further to charge.',
    messageCode: refunded ? 'JOB_CONFIRMED_EXCESS_REFUNDED' : 'JOB_CONFIRMED_NOTHING_DUE',
    ...(refunded ? { messageParams: { amount: fromCents(due.overpaidCents) } } : {}),
  };
}

/**
 * Charge what the customer owes for a COMPLETED booking. Idempotent: PAID is a
 * no-op, the Stripe key is `final-<booking>-<cents>`, and state transitions are
 * conditional. Safe to call again after a crash between claim and charge.
 * Refuses while an OPEN dispute exists, unless called by the dispute
 * resolution itself (opts.viaDispute).
 */
export async function settleFinalCharge(
  bookingId: string,
  actor: Actor = SYSTEM_ACTOR,
  opts: { viaDispute?: boolean } = {},
): Promise<LifecycleResult> {
  const loaded = await loadBooking(bookingId);
  if (loaded.ok === false) return loaded;
  const b = loaded.b;
  const p = b.payment;
  if (b.status !== 'COMPLETED') return fail(409, 'NOT_COMPLETED', 'The job has not been confirmed complete yet.');
  if (!p) {
    await openTicket({ bookingId, subject: 'Completed booking has no payment record', detail: 'Collect manually.', reporterId: actor.userId });
    return fail(409, 'NO_PAYMENT', 'This booking has no payment record. Our team has been notified.');
  }
  if (SETTLED_PAYMENT_STATUSES.includes(p.status)) {
    return { ok: true, bookingId, message: 'Already paid.', messageCode: 'ALREADY_PAID', paymentStatus: p.status };
  }
  if (!PAYABLE_FROM.includes(p.status)) {
    return fail(409, 'NOT_CHARGEABLE', `Payment is ${p.status}; nothing to charge.`);
  }
  // No charge-on-completion before the job's scheduled time (admins included;
  // they can cancel or refund instead).
  if (Date.now() < b.scheduledAt.getTime()) return tooEarlyFail(b);
  if (!opts.viaDispute && p.status !== PS.PAYMENT_FAILED && (hasOpenDispute(b) || (await openDisputeExists(bookingId)))) {
    return fail(409, 'DISPUTE_OPEN', 'A problem report is open on this booking; it is charged once the dispute is resolved.');
  }

  // A final charge already recorded on this booking is reconciled, never
  // charged again (retry_charge on an ACTION_REQUIRED row used to bill twice).
  if (p.stripeChargeId) {
    const r = await sp.retrieveIntent(p.stripeChargeId);
    if (r.ok === false) {
      if (r.kind === 'unknown' || r.kind === 'in_progress') return fail(503, 'STRIPE_UNAVAILABLE', 'Payments are temporarily unavailable. Try again shortly.');
      return fail(502, 'STRIPE_ERROR', `The recorded final payment could not be read: ${r.reason}`);
    }
    if (r.intent.status === 'succeeded') {
      try {
        await onFinalPaymentSucceeded(bookingId, p.stripeChargeId);
      } catch (err) {
        return fail(503, 'STRIPE_UNAVAILABLE', `Could not reconcile the recorded payment: ${err instanceof Error ? err.message : String(err)}`);
      }
      const now = await readPayment(bookingId).catch(() => null);
      if (now && SETTLED_PAYMENT_STATUSES.includes(now.status)) {
        return { ok: true, bookingId, message: 'Already paid.', messageCode: 'ALREADY_PAID', paymentStatus: now.status };
      }
      return {
        ok: true, bookingId, paymentStatus: now?.status ?? p.status,
        message: 'A payment is already recorded for this booking; nothing was charged again.',
        messageCode: 'ALREADY_CHARGED',
        warning: 'The recorded payment does not match the amount due; our team has been notified.',
        warningCode: 'ACTION_REQUIRED_TICKET',
      };
    }
    // Recorded but never collected (stale): forget it so the real charge can be recorded.
    await prisma.payment.updateMany({ where: { bookingId, stripeChargeId: p.stripeChargeId, status: { in: PAYABLE_FROM } }, data: { stripeChargeId: null } });
    p.stripeChargeId = null;
  }

  const acct = b.provider?.stripeAccountId;
  const due = await computeAmountDue(b);
  if (due.ok === false) {
    if (due.transient) return fail(503, 'STRIPE_UNAVAILABLE', 'Payments are temporarily unavailable. The charge will be retried automatically.');
    if (p.status === PS.PAYMENT_FAILED) return fail(502, 'STRIPE_ERROR', due.reason);
    await flagActionRequired(b, 'Final charge: amount due unknown', due.reason, actor);
    return { ok: true, bookingId, message: 'Job confirmed.', messageCode: 'JOB_CONFIRMED', paymentStatus: PS.ACTION_REQUIRED, warning: 'Payment could not be processed automatically; our team has been notified.', warningCode: 'ACTION_REQUIRED_TICKET' };
  }

  if (due.amountCents === 0) return settleNothingDue(b, due, actor);

  if (p.status === PS.PAYMENT_FAILED) {
    return { ok: true, bookingId, message: 'Waiting for the customer to complete payment.', messageCode: 'AWAITING_CUSTOMER_PAYMENT', paymentStatus: p.status, warning: p.failureReason ?? undefined, warningCode: p.failureReason ? 'PAYMENT_FAILED_PAY_LINK' : undefined };
  }
  if (!acct) {
    await flagActionRequired(b, 'Final charge impossible: provider has no Stripe account', 'Provider payouts not set up.', actor);
    return { ok: true, bookingId, message: 'Job confirmed.', messageCode: 'JOB_CONFIRMED', paymentStatus: PS.ACTION_REQUIRED, warning: 'Payment could not be processed automatically; our team has been notified.', warningCode: 'ACTION_REQUIRED_TICKET' };
  }

  if (!due.customerId || !due.paymentMethodId) {
    const reason = due.legacyCapturedCents > 0
      ? 'No saved card: this booking was secured under the previous deposit flow. The remaining balance must be paid on the Stripe payment page.'
      : 'No saved card on file for this booking.';
    await markPaymentFailed(b, reason, due.amountCents);
    return { ok: true, bookingId, message: 'Job confirmed.', messageCode: 'JOB_CONFIRMED', paymentStatus: PS.PAYMENT_FAILED, warning: 'The customer has been asked to complete payment.', warningCode: 'PAYMENT_FAILED_PAY_LINK' };
  }

  const ch = await sp.chargeFinal({
    bookingId, customerId: due.customerId, paymentMethodId: due.paymentMethodId, providerAccountId: acct,
    amountCents: due.amountCents, applicationFeeCents: due.applicationFeeCents,
  });
  if (ch.ok === true) {
    const m = await markPaid(b, ch.intentId, due.amountCents, due.applicationFeeCents);
    if (m.result === 'conflict') {
      // Charged in Stripe but the row moved to another state meanwhile: never
      // claim PAID; record the charge for the admin.
      const c = await writeConflict(b, `Final charge ${ch.intentId} (${eur(fromCents(due.amountCents))}) succeeded`, m.status, actor);
      return { ok: true, bookingId, message: 'Job confirmed.', messageCode: 'JOB_CONFIRMED', paymentStatus: m.status, warning: c.ok === false ? c.reason : undefined, warningCode: c.ok === false ? 'PAYMENT_STATE_CONFLICT' : undefined };
    }
    if (due.holdStatus === 'requires_capture') await releaseHoldAfterPayment(b, due.holdIntentId, actor);
    return { ok: true, bookingId, message: `Job confirmed. ${eur(fromCents(due.amountCents))} charged.`, messageCode: 'JOB_CONFIRMED_CHARGED', messageParams: { amount: fromCents(due.amountCents) }, paymentStatus: m.status ?? PS.PAID };
  }
  if (sp.isInProgress(ch)) return inProgressFail();
  if (ch.kind === 'card') {
    await markPaymentFailed(b, ch.reason, due.amountCents);
    return { ok: true, bookingId, message: 'Job confirmed.', messageCode: 'JOB_CONFIRMED', paymentStatus: PS.PAYMENT_FAILED, warning: 'The saved card was declined; the customer has been asked to pay on the Stripe page.', warningCode: 'CARD_DECLINED_PAY_LINK' };
  }
  await flagActionRequired(b, 'Final charge failed', `${ch.reason}${ch.code ? ` (${ch.code})` : ''}`, actor);
  return { ok: true, bookingId, message: 'Job confirmed.', messageCode: 'JOB_CONFIRMED', paymentStatus: PS.ACTION_REQUIRED, warning: 'Payment could not be processed automatically; our team has been notified.', warningCode: 'ACTION_REQUIRED_TICKET' };
}

/**
 * Close the hosted final-payment page of a PAYMENT_FAILED booking before its
 * amount changes or money is returned. If the customer already paid on it
 * (outcome 'complete'), the payment is applied first (PAID at the amount
 * Stripe captured) so the caller takes the captured-money branch.
 */
async function closeFinalCheckout(b: LifecycleBooking): Promise<{ ok: true; paid: boolean } | { ok: false; reason: string; inProgress?: boolean }> {
  const sessionId = b.payment?.stripeSessionId;
  if (!sessionId) return { ok: true, paid: false };
  const r = await sp.expireCheckout(sessionId);
  if (r.ok === false) return { ok: false, reason: r.reason, inProgress: sp.isInProgress(r) };
  if (r.outcome !== 'complete') return { ok: true, paid: false };
  if (!r.paymentIntentId) return { ok: false, reason: `Checkout ${sessionId} completed but has no payment intent` };
  // A completed HOLD checkout (stale session id) is not a final payment.
  const read = await sp.retrieveIntent(r.paymentIntentId);
  if (read.ok === false) return { ok: false, reason: read.reason, inProgress: sp.isInProgress(read) };
  if ((read.intent.metadata as any)?.kind !== 'final') return { ok: true, paid: false };
  await onFinalPaymentSucceeded(b.id, r.paymentIntentId);
  return { ok: true, paid: true };
}

// ───────────────────────────────────────────────────────────────────────────
// Checkout (customer pays hold, or pays the final amount after a failed charge)
// ───────────────────────────────────────────────────────────────────────────

export type CheckoutResult =
  | { ok: true; url: string; kind: 'hold' | 'final'; sessionId: string }
  | LifecycleFail;

export async function startCheckout(bookingId: string, actor: Actor, origin: string): Promise<CheckoutResult> {
  const loaded = await loadBooking(bookingId);
  if (loaded.ok === false) return loaded;
  let b = loaded.b;
  if (sideOf(b, actor) !== 'customer') return fail(403, 'FORBIDDEN', 'Forbidden');

  if (!b.payment) {
    await createPendingPayment(b.id, b.totalAmount);
    const re = await loadBooking(bookingId);
    if (re.ok === false) return re;
    b = re.b;
  }
  const p = b.payment;
  if (!p) return fail(500, 'NO_PAYMENT', 'Could not prepare the payment. Please try again.');

  const acct = b.provider?.stripeAccountId;
  if (!acct || !b.provider?.stripeOnboarded) {
    return fail(409, 'PROVIDER_PAYOUTS_NOT_READY', 'This pro has not finished setting up payouts yet, so the booking cannot be secured. Please contact support.');
  }

  const base = origin.replace(/\/$/, '');
  const success = (kind: string) => `${base}/bookings/${b.id}?payment=success&kind=${kind}`;
  const cancel = (kind: string) => `${base}/bookings/${b.id}?payment=canceled&kind=${kind}`;

  // ── Final payment after a failed off-session charge ─────────────────────
  if (p.status === PS.PAYMENT_FAILED) {
    if (b.status !== 'COMPLETED') return fail(409, 'BAD_STATE', 'This booking is not awaiting payment.');
    const due = await computeAmountDue(b);
    if (due.ok === false) return fail(502, 'STRIPE_ERROR', 'We could not read this payment from Stripe. Please try again shortly.');
    if (due.amountCents <= 0) {
      // Already covered (e.g. a dispute reduced the amount below what was
      // captured): settle it now instead of leaving it PAYMENT_FAILED.
      await settleFinalCharge(b.id, SYSTEM_ACTOR, { viaDispute: true }).catch(err => console.error('[lifecycle] nothing-due settle failed:', err));
      return fail(409, 'NOTHING_DUE', 'Nothing is due on this booking.');
    }
    if (p.stripeSessionId) {
      const prev = await sp.retrieveCheckoutSession(p.stripeSessionId);
      if (prev.ok === true && prev.session.status === 'open' && prev.session.metadata?.kind === 'final'
          && prev.session.amount_total === due.amountCents && prev.session.url) {
        return { ok: true, url: prev.session.url, kind: 'final', sessionId: prev.session.id };
      }
      if (prev.ok === true && prev.session.status === 'complete' && prev.session.metadata?.kind === 'final') {
        // Paid but the webhook hasn't landed (yet): apply it now — idempotent.
        await onCheckoutCompleted(prev.session).catch(err => console.error('[lifecycle] inline final sync failed:', err));
        return fail(409, 'PAYMENT_PROCESSING', 'Your payment went through. Refresh to see the update.');
      }
      if (prev.ok === true && prev.session.status === 'open') {
        // Stale page (old amount): expire it BEFORE opening a new one, so the
        // customer can't pay both. If it got paid in the meantime, apply that
        // payment instead (onFinalPaymentSucceeded refunds any excess).
        const ex = await sp.expireCheckout(prev.session.id);
        if (ex.ok === false) {
          if (sp.isInProgress(ex)) return inProgressFail();
          return fail(502, 'STRIPE_ERROR', 'We could not refresh the payment page. Please try again.');
        }
        if (ex.outcome === 'complete') {
          const done = await sp.retrieveCheckoutSession(prev.session.id);
          if (done.ok === true) await onCheckoutCompleted(done.session).catch(err => console.error('[lifecycle] inline final sync failed:', err));
          return fail(409, 'PAYMENT_PROCESSING', 'Your payment went through. Refresh to see the update.');
        }
      }
    }
    const r = await sp.createFinalCheckout({
      bookingId: b.id, customerId: due.customerId, providerAccountId: acct,
      amountCents: due.amountCents, applicationFeeCents: due.applicationFeeCents,
      serviceName: serviceName(b), successUrl: success('final'), cancelUrl: cancel('final'),
      idempotencyKey: `final-checkout-${b.id}-${due.amountCents}-${p.stripeSessionId ?? 'first'}`,
    });
    if (r.ok === false) {
      if (sp.isInProgress(r)) return inProgressFail();
      console.error(`[lifecycle] final checkout failed booking=${b.id}:`, r.reason);
      return fail(502, 'STRIPE_ERROR', 'We could not open the payment page. Please try again.');
    }
    const n = await prisma.payment.updateMany({
      where: { bookingId: b.id, status: PS.PAYMENT_FAILED, stripeSessionId: p.stripeSessionId ?? null },
      data: { stripeSessionId: r.sessionId },
    });
    if (n.count === 0) {
      // Same idempotent session already recorded by a concurrent tab → fine.
      const now = await readPayment(b.id).catch(() => null);
      if (now?.status === PS.PAYMENT_FAILED && now.stripeSessionId === r.sessionId) {
        return { ok: true, url: r.url, kind: 'final', sessionId: r.sessionId };
      }
      // The payment moved (paid / refunded): this new page must not stay payable.
      await sp.expireCheckout(r.sessionId);
      return fail(409, 'CONFLICT', 'This payment changed meanwhile. Refresh and try again.');
    }
    return { ok: true, url: r.url, kind: 'final', sessionId: r.sessionId };
  }

  // ── Hold at booking ──────────────────────────────────────────────────────
  if (p.status !== PS.PENDING) {
    return fail(409, 'ALREADY_SECURED', p.status === PS.DEPOSIT_HELD ? 'This booking is already secured.' : `Payment is ${p.status}.`);
  }
  if (b.status !== 'SCHEDULED') return fail(409, 'BAD_STATE', 'This booking can no longer be secured.');

  // Normalise the PENDING row to the current terms (legacy rows were written
  // with the old 20% deposit math). Nothing has been paid, so this is safe.
  const price = b.totalAmount;
  const terms = { amount: customerTotal(price), platformFee: platformRevenue(price), depositAmount: holdAmount(price) };
  if (toCents(p.amount) !== toCents(terms.amount) || toCents(p.platformFee ?? -1) !== toCents(terms.platformFee)
      || toCents(p.depositAmount ?? -1) !== toCents(terms.depositAmount)) {
    const n = await setPayment(b.id, [PS.PENDING], terms);
    if (n === 0) return fail(409, 'CONFLICT', 'This booking changed meanwhile. Refresh and try again.');
    await prisma.booking.update({ where: { id: b.id }, data: { depositAmount: terms.depositAmount }, select: { id: true } }).catch(() => {});
  }
  const holdCents = toCents(terms.depositAmount);

  if (p.stripeSessionId) {
    const prev = await sp.retrieveCheckoutSession(p.stripeSessionId);
    if (prev.ok === true) {
      const s = prev.session;
      if (s.status === 'open' && s.metadata?.kind === 'hold' && s.amount_total === holdCents && s.url) {
        return { ok: true, url: s.url, kind: 'hold', sessionId: s.id };
      }
      if (s.status === 'complete') {
        // Authorised but the webhook hasn't landed (yet): apply it now — idempotent.
        await onCheckoutCompleted(s).catch(err => console.error('[lifecycle] inline hold sync failed:', err));
        return fail(409, 'PAYMENT_PROCESSING', 'Your booking is already secured. Refresh to see the update.');
      }
      if (s.status === 'open') {
        // Stale session (old amount / legacy deposit checkout): expire it so it
        // can't produce a second hold alongside the new one.
        const ex = await sp.expireCheckout(s.id);
        if (ex.ok === true && ex.outcome === 'complete') {
          const done = await sp.retrieveCheckoutSession(s.id);
          if (done.ok === true) await onCheckoutCompleted(done.session).catch(err => console.error('[lifecycle] inline hold sync failed:', err));
          return fail(409, 'PAYMENT_PROCESSING', 'Your booking is already secured. Refresh to see the update.');
        }
      }
    }
  }

  const cust = await sp.ensureCustomer({
    customerProfileId: b.customer.id,
    existingId: b.customer.stripeCustomerId,
    email: b.customer.user?.email,
    name: b.customer.user?.name,
  });
  if (cust.ok === false) {
    console.error(`[lifecycle] ensureCustomer failed booking=${b.id}:`, cust.reason);
    return fail(502, 'STRIPE_ERROR', 'We could not start the card authorisation. Please try again.');
  }
  if (cust.created) await saveCustomerId(b.customer.id, cust.customerId);

  const r = await sp.createHoldCheckout({
    bookingId: b.id, customerId: cust.customerId, providerAccountId: acct, holdCents,
    serviceName: serviceName(b), successUrl: success('hold'), cancelUrl: cancel('hold'),
    idempotencyKey: `hold-checkout-${b.id}-${holdCents}-${p.stripeSessionId ?? 'first'}`,
  });
  if (r.ok === false) {
    if (sp.isInProgress(r)) return inProgressFail();
    console.error(`[lifecycle] hold checkout failed booking=${b.id}:`, r.reason);
    return fail(502, 'STRIPE_ERROR', 'We could not start the card authorisation. Please try again.');
  }
  const n = await prisma.payment.updateMany({
    where: { bookingId: b.id, status: PS.PENDING, stripeSessionId: p.stripeSessionId ?? null },
    data: { stripeSessionId: r.sessionId },
  });
  if (n.count === 0) {
    // Same idempotent session already recorded by a concurrent tab → fine.
    const now = await readPayment(b.id).catch(() => null);
    if (now?.status === PS.PENDING && now.stripeSessionId === r.sessionId) {
      return { ok: true, url: r.url, kind: 'hold', sessionId: r.sessionId };
    }
    // Secured / canceled / another tab started a different checkout meanwhile:
    // don't leave a second payable hold page behind.
    await sp.expireCheckout(r.sessionId);
    return fail(409, 'CONFLICT', 'This booking changed meanwhile. Refresh and try again.');
  }
  return { ok: true, url: r.url, kind: 'hold', sessionId: r.sessionId };
}

// ───────────────────────────────────────────────────────────────────────────
// Job progress
// ───────────────────────────────────────────────────────────────────────────

export async function markInProgress(bookingId: string, actor: Actor): Promise<LifecycleResult> {
  const loaded = await loadBooking(bookingId);
  if (loaded.ok === false) return loaded;
  const b = loaded.b;
  const side = sideOf(b, actor);
  if (side !== 'provider' && side !== 'admin') return fail(403, 'FORBIDDEN', 'Only the pro can start the job.');
  if (b.status === 'IN_PROGRESS') return { ok: true, bookingId, message: 'Job already in progress.', messageCode: 'JOB_ALREADY_STARTED', paymentStatus: b.payment?.status ?? null };
  if (b.status !== 'SCHEDULED') return fail(409, 'BAD_STATE', `A ${b.status.toLowerCase()} booking cannot be started.`);
  if (b.payment?.status !== PS.DEPOSIT_HELD) {
    return fail(409, 'NOT_SECURED', 'The customer has not secured the booking yet. The job can start once the card hold is in place.');
  }
  const r = await prisma.booking.updateMany({ where: { id: bookingId, status: 'SCHEDULED' }, data: { status: 'IN_PROGRESS' } });
  if (r.count === 1) {
    await notify(b.customer?.userId, 'booking', 'Job started',
      `${b.provider?.user?.name ?? 'Your pro'} has started working on your job.`, customerHref(bookingId));
  }
  return { ok: true, bookingId, message: 'Job started.', messageCode: 'JOB_STARTED', paymentStatus: b.payment?.status ?? null };
}

/** http(s) URLs only, de-duplicated, max 10, max 2 KB each. */
export function sanitizeUrls(input: unknown, max = 10): string[] | null {
  if (input == null) return [];
  if (!Array.isArray(input)) return null;
  const out: string[] = [];
  for (const raw of input) {
    if (typeof raw !== 'string') return null;
    const s = raw.trim();
    if (!s) continue;
    if (s.length > 2048) return null;
    let u: URL;
    try { u = new URL(s); } catch { return null; }
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    if (!out.includes(u.toString())) out.push(u.toString());
  }
  if (out.length > max) return null;
  return out;
}

export async function requestCompletion(bookingId: string, actor: Actor, photos: string[] = []): Promise<LifecycleResult> {
  const loaded = await loadBooking(bookingId);
  if (loaded.ok === false) return loaded;
  const b = loaded.b;
  const side = sideOf(b, actor);
  if (side !== 'provider' && side !== 'admin') return fail(403, 'FORBIDDEN', 'Only the pro can mark the job as done.');
  if (!ACTIVE.includes(b.status)) return fail(409, 'BAD_STATE', `A ${b.status.toLowerCase()} booking cannot be marked done.`);
  if (b.completionRequestedAt) {
    return { ok: true, bookingId, message: 'Already marked as done — waiting for the customer.', messageCode: 'COMPLETION_ALREADY_REQUESTED', paymentStatus: b.payment?.status ?? null };
  }
  if (b.payment?.status !== PS.DEPOSIT_HELD) {
    return fail(409, 'NOT_SECURED', 'This booking is not secured (no card hold), so it cannot be completed through Aladdin.');
  }
  // A job can't be done before it is scheduled: marking it done early would
  // start the confirmation window (and the auto-charge) before the work.
  if (Date.now() < b.scheduledAt.getTime()) {
    return fail(409, 'COMPLETION_TOO_EARLY', `The job is scheduled for ${b.scheduledAt.toISOString()}. You can mark it as done once the scheduled time has passed.`);
  }
  if (b.proposedAmount != null) {
    return fail(409, 'CHANGE_PENDING', 'A price change is waiting for the customer. Wait for their answer or withdraw it first.');
  }
  const clean = sanitizeUrls(photos);
  if (clean === null) return fail(400, 'BAD_PHOTOS', 'Photos must be up to 10 http(s) links.');

  const now = new Date();
  const r = await prisma.booking.updateMany({
    where: { id: bookingId, status: { in: ACTIVE }, completionRequestedAt: null, proposedAmount: null, scheduledAt: { lte: now } },
    data: { completionRequestedAt: now, completionPhotos: clean },
  });
  if (r.count === 1) {
    const total = b.payment?.amount ?? customerTotal(b.totalAmount);
    await notify(b.customer?.userId, 'status', 'Job marked as done — please confirm',
      `${b.provider?.user?.name ?? 'Your pro'} marked the job as done. Confirm, or report a problem within ${COMPLETION_WINDOW_HOURS} hours. If we don't hear from you, it is confirmed automatically within 3 days and your card is charged ${eur(total)} (price + ${PCT} service fee).`,
      customerHref(bookingId));
  }
  return { ok: true, bookingId, message: 'Marked as done. The customer has been asked to confirm.', messageCode: 'COMPLETION_REQUESTED', paymentStatus: b.payment?.status ?? null };
}

/**
 * Confirm completion → booking COMPLETED (exactly once), completedJobs +1
 * (exactly once, by the claim winner), then the final charge.
 */
export async function confirmCompletion(
  bookingId: string,
  actor: Actor,
  opts: { auto?: boolean; viaDispute?: boolean } = {},
): Promise<LifecycleResult> {
  const loaded = await loadBooking(bookingId);
  if (loaded.ok === false) return loaded;
  const b = loaded.b;
  const side = sideOf(b, actor);
  if (side !== 'customer' && side !== 'admin' && side !== 'system') {
    return fail(403, 'FORBIDDEN', 'Only the customer can confirm the job.');
  }

  if (b.status === 'COMPLETED') {
    // Idempotent; also recovers a booking whose charge was interrupted.
    if (b.payment?.status === PS.DEPOSIT_HELD || (side !== 'customer' && b.payment?.status === PS.ACTION_REQUIRED)) {
      return settleFinalCharge(bookingId, actor, { viaDispute: opts.viaDispute });
    }
    return { ok: true, bookingId, message: 'Job already confirmed.', messageCode: 'JOB_ALREADY_CONFIRMED', paymentStatus: b.payment?.status ?? null };
  }
  if (!ACTIVE.includes(b.status)) return fail(409, 'BAD_STATE', `A ${b.status.toLowerCase()} booking cannot be confirmed.`);
  // Confirming charges the card: never before the job's scheduled time —
  // admins and dispute resolutions included (they can cancel or refund instead).
  if (Date.now() < b.scheduledAt.getTime()) return tooEarlyFail(b);
  if (side === 'customer' && !b.completionRequestedAt) {
    return fail(409, 'NOT_REQUESTED', "The pro hasn't marked the job as done yet.");
  }
  const autoCutoff = new Date(Date.now() - COMPLETION_WINDOW_HOURS * HOUR);
  if (side === 'system' && !opts.viaDispute) {
    // Auto-confirm needs BOTH the request and the scheduled job time to be at
    // least the confirmation window in the past.
    if (!b.completionRequestedAt || b.completionRequestedAt > autoCutoff || b.scheduledAt > autoCutoff) {
      return fail(409, 'NOT_DUE', 'Completion window still open.');
    }
  }
  if (hasOpenDispute(b) && !opts.viaDispute) {
    return fail(409, 'DISPUTE_OPEN', side === 'admin'
      ? 'This booking has an open dispute — resolve it instead.'
      : 'A problem report is open on this booking; our team will resolve it.');
  }
  if (b.payment?.status !== PS.DEPOSIT_HELD) {
    return fail(409, 'NOT_SECURED', `Payment is ${b.payment?.status ?? 'missing'}; the job cannot be confirmed through Aladdin.`);
  }

  const now = new Date();
  // The claim re-checks, in the same statement, everything the decision above
  // relied on — notably that no dispute was opened in between (a problem
  // report filed a millisecond before auto-confirm must win).
  const claimWhere: Prisma.BookingWhereInput = { id: bookingId, status: { in: ACTIVE }, scheduledAt: { lte: now } };
  if (!opts.viaDispute) claimWhere.disputes = { none: { status: DISPUTE_STATUS.OPEN } };
  if (side === 'customer') claimWhere.completionRequestedAt = { not: null };
  if (side === 'system' && !opts.viaDispute) {
    claimWhere.completionRequestedAt = { lte: autoCutoff };
    claimWhere.scheduledAt = { lte: autoCutoff };
  }
  const claim = await prisma.booking.updateMany({
    where: claimWhere,
    data: {
      status: 'COMPLETED', completedAt: now, autoConfirmed: !!opts.auto,
      proposedAmount: null, proposedReason: null,
      ...(b.completionRequestedAt ? {} : { completionRequestedAt: now }),
    },
  });
  if (claim.count === 0) {
    // Someone else (cron / other tab / admin) got there first — or a dispute
    // was opened meanwhile. Re-read to answer honestly.
    const re = await loadBooking(bookingId);
    if (re.ok === true && hasOpenDispute(re.b) && re.b.status !== 'COMPLETED') {
      return fail(409, 'DISPUTE_OPEN', 'A problem report is open on this booking; our team will resolve it.');
    }
    if (re.ok === true && re.b.status === 'COMPLETED') {
      return { ok: true, bookingId, message: 'Job already confirmed.', messageCode: 'JOB_ALREADY_CONFIRMED', paymentStatus: re.b.payment?.status ?? null };
    }
    return fail(409, 'CONFLICT', 'This booking changed meanwhile. Refresh and try again.');
  }

  await prisma.providerProfile
    .update({ where: { id: b.provider.id }, data: { completedJobs: { increment: 1 } }, select: { id: true } })
    .catch(err => console.error('[lifecycle] completedJobs increment failed:', err));

  const who = opts.auto ? 'automatically (no response within the confirmation window)'
    : side === 'admin' || side === 'system' ? 'by Aladdin support' : 'by the customer';
  await notify(b.provider?.userId, 'status', 'Job confirmed', `The job was confirmed ${who}. Payment is being collected.`, providerHref(bookingId));
  if (side !== 'customer') {
    await notify(b.customer?.userId, 'status', 'Job confirmed', `Your job was confirmed ${who}.`, customerHref(bookingId));
  }

  const settled = await settleFinalCharge(bookingId, actor, { viaDispute: opts.viaDispute });
  if (settled.ok === false) {
    return { ok: true, bookingId, message: 'Job confirmed.', messageCode: 'JOB_CONFIRMED', paymentStatus: b.payment?.status ?? null, warning: settled.error, warningCode: settled.code };
  }
  return { ...settled, message: settled.message };
}

// ───────────────────────────────────────────────────────────────────────────
// Disputes
// ───────────────────────────────────────────────────────────────────────────

const DISPUTABLE_PAYMENT = [PS.DEPOSIT_HELD, PS.PAID, PS.PAYMENT_FAILED, PS.CANCELLATION_FEE, PS.PARTIAL_REFUND];
const DISPUTE_AFTER_DAYS = 14;

export type DisputeInput = { reason: string; description: string; evidenceUrls?: unknown };

function cleanDisputeInput(input: DisputeInput): { ok: true; reason: string; description: string; evidenceUrls: string[] } | LifecycleFail {
  const reason = typeof input?.reason === 'string' ? input.reason.trim().slice(0, 120) : '';
  const description = typeof input?.description === 'string' ? input.description.trim().slice(0, 5000) : '';
  if (!reason || !description) return fail(400, 'BAD_REQUEST', 'A reason and a description are required.');
  const evidenceUrls = sanitizeUrls(input.evidenceUrls);
  if (evidenceUrls === null) return fail(400, 'BAD_EVIDENCE', 'Evidence must be up to 10 http(s) links.');
  return { ok: true, reason: redactPII(reason), description: redactPII(description), evidenceUrls };
}

/** Any participant opens a dispute. Blocks auto-confirm until resolved. */
export async function openDispute(bookingId: string, actor: Actor, input: DisputeInput): Promise<LifecycleResult> {
  const loaded = await loadBooking(bookingId);
  if (loaded.ok === false) return loaded;
  const b = loaded.b;
  const side = sideOf(b, actor);
  if (side !== 'customer' && side !== 'provider') return fail(403, 'FORBIDDEN', 'Only the customer or the pro can open a dispute.');
  const clean = cleanDisputeInput(input);
  if (clean.ok === false) return clean;
  if (hasOpenDispute(b)) {
    return fail(409, 'DISPUTE_ALREADY_OPEN', 'There is already an open dispute on this booking.');
  }
  const ps = b.payment?.status ?? '';
  if (!DISPUTABLE_PAYMENT.includes(ps as any)) {
    return fail(409, 'NOT_DISPUTABLE', 'There is no payment on this booking to dispute. Contact support instead.');
  }
  const limit = DISPUTE_AFTER_DAYS * 24 * HOUR;
  if (b.status === 'COMPLETED' && b.completedAt && Date.now() - b.completedAt.getTime() > limit) {
    return fail(409, 'TOO_LATE', `Disputes can be opened up to ${DISPUTE_AFTER_DAYS} days after completion. Contact support.`);
  }
  if (b.status === 'CANCELED') {
    if (ps !== PS.CANCELLATION_FEE && ps !== PS.PARTIAL_REFUND) return fail(409, 'NOT_DISPUTABLE', 'Nothing was charged on this canceled booking.');
    if (b.canceledAt && Date.now() - b.canceledAt.getTime() > limit) {
      return fail(409, 'TOO_LATE', `Disputes can be opened up to ${DISPUTE_AFTER_DAYS} days after cancellation. Contact support.`);
    }
  }

  // The partial unique index "Dispute_one_open_per_booking" (migration
  // 20261227020000) makes "one OPEN dispute per booking" a DB guarantee; a
  // concurrent second report loses with P2002.
  let dispute: { id: string };
  try {
    dispute = await prisma.dispute.create({
      data: {
        bookingId,
        openedByUserId: actor.userId,
        openedByRole: side === 'customer' ? 'CUSTOMER' : 'PROVIDER',
        reason: clean.reason,
        description: clean.description,
        evidenceUrls: clean.evidenceUrls,
        status: DISPUTE_STATUS.OPEN,
      },
      select: { id: true },
    });
  } catch (err: unknown) {
    if ((err as any)?.code === 'P2002') return fail(409, 'DISPUTE_ALREADY_OPEN', 'There is already an open dispute on this booking.');
    throw err;
  }

  const counterpart = side === 'customer' ? b.provider?.userId : b.customer?.userId;
  await notify(counterpart, 'status', 'Problem reported',
    `A problem was reported on this booking: "${clean.reason}". Aladdin support will review it${b.status !== 'COMPLETED' && b.status !== 'CANCELED' ? '; automatic confirmation is paused' : ''}.`,
    side === 'customer' ? providerHref(bookingId) : customerHref(bookingId));
  await notify(actor.userId, 'status', 'Problem report received',
    'Thanks — Aladdin support will review it and get back to you.',
    side === 'customer' ? customerHref(bookingId) : providerHref(bookingId));
  for (const id of await adminIds()) {
    await notify(id, 'status', 'New dispute', `${clean.reason} (booking ${bookingId.slice(0, 8)})`, '/admin/dashboard');
  }
  return { ok: true, bookingId, message: 'Problem reported. Our team will review it.', messageCode: 'DISPUTE_OPENED', paymentStatus: ps, data: { disputeId: dispute.id } };
}

/** Customer "report a problem" — only while completion is pending or within 48h of the request. */
export async function reportProblem(bookingId: string, actor: Actor, input: DisputeInput): Promise<LifecycleResult> {
  const loaded = await loadBooking(bookingId);
  if (loaded.ok === false) return loaded;
  const b = loaded.b;
  if (sideOf(b, actor) !== 'customer') return fail(403, 'FORBIDDEN', 'Only the customer can report a problem with the job.');
  const pending = ACTIVE.includes(b.status) && !!b.completionRequestedAt;
  const recent = b.status === 'COMPLETED' && !!b.completionRequestedAt
    && Date.now() - b.completionRequestedAt.getTime() <= COMPLETION_WINDOW_HOURS * HOUR;
  if (!pending && !recent) {
    return fail(409, 'OUTSIDE_WINDOW', b.status === 'COMPLETED'
      ? 'The confirmation window has passed. Open a dispute from your booking or contact support.'
      : "You can report a problem once the pro marks the job as done. If something's wrong now, open a dispute.");
  }
  return openDispute(bookingId, actor, input);
}

export type ResolveInput = { resolution: DisputeResolution | string; refundAmount?: number | string | null; note?: string | null };

/** A resolution lock older than this is considered abandoned (crashed request) and may be taken over. */
const RESOLUTION_LOCK_MS = 10 * 60_000;

type DisputeCtx = { id: string; refundAmount: number | null; lockedAt: Date };

/** Admin resolves an OPEN dispute (money per spec §10). */
export async function resolveDispute(disputeId: string, actor: Actor, input: ResolveInput): Promise<LifecycleResult> {
  if (actor.role !== 'ADMIN') return fail(403, 'FORBIDDEN', 'Admins only.');
  const resolution = String(input?.resolution ?? '') as DisputeResolution;
  if (!Object.values(DISPUTE_RESOLUTION).includes(resolution)) {
    return fail(400, 'BAD_RESOLUTION', 'resolution must be CHARGE_FULL, PARTIAL_REFUND, FULL_REFUND or CLOSE_NO_ACTION.');
  }
  const note = typeof input?.note === 'string' ? input.note.trim().slice(0, 2000) : null;
  if (resolution === DISPUTE_RESOLUTION.CLOSE_NO_ACTION && !note) {
    return fail(400, 'NOTE_REQUIRED', 'Closing a dispute without payment changes requires a note.');
  }
  let refundCents = 0;
  if (resolution === DISPUTE_RESOLUTION.PARTIAL_REFUND) {
    const amt = Number(input?.refundAmount);
    if (!Number.isFinite(amt) || amt <= 0) return fail(400, 'BAD_AMOUNT', 'A positive refundAmount is required for a partial refund.');
    refundCents = toCents(amt);
  }

  const dispute = await prisma.dispute
    .findUnique({ where: { id: disputeId }, select: { id: true, bookingId: true, status: true, refundAmount: true, resolvingAt: true } })
    .catch((err: unknown) => { if (isColumnError(err)) return 'MIGRATION' as const; throw err; });
  if (dispute === 'MIGRATION') return MIGRATION_PENDING;
  if (!dispute) return fail(404, 'NOT_FOUND', 'Dispute not found');
  if (dispute.status !== DISPUTE_STATUS.OPEN) return fail(409, 'ALREADY_RESOLVED', 'This dispute is already resolved.');

  // Dedicated, expiring lock (resolvingAt) so two admins can't run the money
  // operation at once, and a crashed request can't block the dispute (and
  // with it auto-confirm) forever: after RESOLUTION_LOCK_MS anyone may take
  // over. Every money step below is idempotent per dispute, so a takeover
  // that repeats a step moves no money twice. resolvedAt is written only on
  // completion.
  const lockedAt = new Date();
  const lock = await prisma.dispute.updateMany({
    where: {
      id: disputeId,
      status: DISPUTE_STATUS.OPEN,
      OR: [{ resolvingAt: null }, { resolvingAt: { lt: new Date(lockedAt.getTime() - RESOLUTION_LOCK_MS) } }],
    },
    data: { resolvingAt: lockedAt, resolvedByUserId: actor.userId },
  }).catch((err: unknown) => { if (isColumnError(err)) return 'MIGRATION' as const; throw err; });
  if (lock === 'MIGRATION') return MIGRATION_PENDING;
  if (lock.count === 0) return fail(409, 'IN_PROGRESS', 'This dispute is being resolved by someone else. Try again in a few minutes.');
  const unlock = () => prisma.dispute
    .updateMany({ where: { id: disputeId, status: DISPUTE_STATUS.OPEN, resolvingAt: lockedAt }, data: { resolvingAt: null, resolvedByUserId: null } })
    .catch(() => {});

  try {
    const loaded = await loadBooking(dispute.bookingId);
    if (loaded.ok === false) { await unlock(); return loaded; }
    const b = loaded.b;
    const ctx: DisputeCtx = { id: disputeId, refundAmount: dispute.refundAmount ?? null, lockedAt };
    const out = await applyResolution(b, resolution, refundCents, actor, ctx);
    if (out.ok === false) { await unlock(); return out; }

    const done = await prisma.dispute.updateMany({
      where: { id: disputeId, status: DISPUTE_STATUS.OPEN },
      data: {
        status: DISPUTE_STATUS.RESOLVED,
        resolution,
        // CLOSE_NO_ACTION keeps a reduction an earlier attempt applied (it stays in effect).
        refundAmount: resolution === DISPUTE_RESOLUTION.PARTIAL_REFUND ? fromCents(refundCents)
          : resolution === DISPUTE_RESOLUTION.CLOSE_NO_ACTION ? ctx.refundAmount : null,
        resolutionNote: note,
        resolvedAt: new Date(),
        resolvedByUserId: actor.userId,
        resolvingAt: null,
      },
    });
    if (done.count === 0) {
      // A takeover finished first; the money is idempotent, so just report.
      return { ...out, message: 'Dispute already resolved.', messageCode: 'DISPUTE_ALREADY_RESOLVED', data: { disputeId } };
    }

    const label = resolution === DISPUTE_RESOLUTION.CHARGE_FULL ? 'charged in full'
      : resolution === DISPUTE_RESOLUTION.PARTIAL_REFUND ? `partially refunded (${eur(fromCents(refundCents))})`
      : resolution === DISPUTE_RESOLUTION.CLOSE_NO_ACTION ? 'closed without payment changes'
      : 'fully refunded';
    const body = `Aladdin support resolved the dispute: ${label}.${note ? ` Note: ${note}` : ''}${out.warning ? ` ${out.warning}` : ''}`;
    await notify(b.customer?.userId, 'status', 'Dispute resolved', body, customerHref(b.id));
    await notify(b.provider?.userId, 'status', 'Dispute resolved', body, providerHref(b.id));
    return {
      ...out,
      message: `Dispute resolved: ${label}.`,
      messageCode: resolution === DISPUTE_RESOLUTION.CHARGE_FULL ? 'DISPUTE_RESOLVED_CHARGE_FULL'
        : resolution === DISPUTE_RESOLUTION.PARTIAL_REFUND ? 'DISPUTE_RESOLVED_PARTIAL_REFUND'
        : resolution === DISPUTE_RESOLUTION.CLOSE_NO_ACTION ? 'DISPUTE_CLOSED_NO_ACTION' : 'DISPUTE_RESOLVED_FULL_REFUND',
      messageParams: resolution === DISPUTE_RESOLUTION.PARTIAL_REFUND ? { amount: fromCents(refundCents) } : undefined,
      data: { disputeId },
    };
  } catch (err) {
    await unlock();
    throw err;
  }
}

/** After reducing a PAYMENT_FAILED amount: settle if nothing is owed any more (refunding any excess), else report the reduction. */
async function settleReducedPaymentFailed(b: LifecycleBooking, actor: Actor): Promise<LifecycleResult> {
  const r = await settleFinalCharge(b.id, actor, { viaDispute: true });
  if (r.ok === true && r.messageCode !== 'AWAITING_CUSTOMER_PAYMENT') return r;
  return { ok: true, bookingId: b.id, message: 'Amount due reduced.', messageCode: 'AMOUNT_DUE_REDUCED', paymentStatus: PS.PAYMENT_FAILED };
}

function moneyFail(m: { reason: string; inProgress?: boolean }, code: string, prefix: string): LifecycleFail {
  if (m.inProgress) return inProgressFail();
  return fail(502, code, `${prefix}: ${m.reason}`);
}

async function applyResolution(
  bIn: LifecycleBooking,
  resolution: DisputeResolution,
  refundCents: number,
  actor: Actor,
  dispute: DisputeCtx,
): Promise<LifecycleResult> {
  let b = bIn;
  // Every refund of this dispute is one operation keyed by the dispute id.
  const op = `dispute-${dispute.id}`;
  if (resolution === DISPUTE_RESOLUTION.CLOSE_NO_ACTION) {
    // Always possible, whatever the payment state: no money moves.
    return { ok: true, bookingId: b.id, message: 'Dispute closed without payment changes.', messageCode: 'DISPUTE_CLOSED_NO_ACTION', paymentStatus: b.payment?.status ?? null };
  }
  if (dispute.refundAmount != null && resolution !== DISPUTE_RESOLUTION.PARTIAL_REFUND) {
    return fail(409, 'AMOUNT_MISMATCH', `A reduction of ${eur(dispute.refundAmount)} was already applied to this booking by an earlier attempt; resolve it as a partial refund of that amount.`);
  }

  // A PAYMENT_FAILED booking may have an open hosted payment page. Close it
  // BEFORE changing amounts or returning money; if the customer already paid
  // on it, apply that payment and continue on the captured-money branch.
  if (b.payment?.status === PS.PAYMENT_FAILED && resolution !== DISPUTE_RESOLUTION.CHARGE_FULL) {
    const closed = await closeFinalCheckout(b);
    if (closed.ok === false) {
      if (closed.inProgress) return inProgressFail();
      return fail(502, 'STRIPE_ERROR', `Could not close the customer's open payment page: ${closed.reason}. Try again.`);
    }
    if (closed.paid) {
      const re = await loadBooking(b.id);
      if (re.ok === false) return re;
      b = re.b;
    }
  }

  // Before reducing an amount or returning money on a not-yet-settled
  // booking, make sure no final payment succeeded without being recorded
  // (crash between the charge and the DB write, webhook not yet delivered).
  // Any found is applied first, so we continue on the captured-money branch.
  if (resolution !== DISPUTE_RESOLUTION.CHARGE_FULL && b.payment && PAYABLE_FROM.includes(b.payment.status)) {
    const found = await sp.findSucceededFinalIntents(b.id, b.customer?.stripeCustomerId ?? null);
    if (found.ok === false) {
      return fail(503, 'STRIPE_UNAVAILABLE', `Could not check Stripe for payments on this booking (${found.reason}). Try again shortly.`);
    }
    const unrecorded = found.intentIds.filter(id => id !== b.payment?.stripeChargeId);
    if (unrecorded.length) {
      for (const id of unrecorded) await onFinalPaymentSucceeded(b.id, id);
      const re = await loadBooking(b.id);
      if (re.ok === false) return re;
      b = re.b;
    }
  }

  const p = b.payment;
  const st = p?.status ?? '';
  const captured = CAPTURED_PAYMENT_STATUSES.includes(st);
  const notCharged = st === PS.DEPOSIT_HELD;

  const settle = () => (ACTIVE.includes(b.status)
    ? confirmCompletion(b.id, actor, { viaDispute: true })
    : settleFinalCharge(b.id, actor, { viaDispute: true }));

  if (resolution === DISPUTE_RESOLUTION.CHARGE_FULL) {
    // ACTION_REQUIRED: settleFinalCharge reconciles against Stripe (a recorded
    // charge is reconciled, never charged twice) instead of refusing.
    if ((notCharged || st === PS.ACTION_REQUIRED) && (ACTIVE.includes(b.status) || b.status === 'COMPLETED')) return settle();
    if (captured || st === PS.PAYMENT_FAILED) {
      return { ok: true, bookingId: b.id, message: 'No payment change needed.', messageCode: 'NO_PAYMENT_CHANGE', paymentStatus: st };
    }
    return fail(409, 'BAD_STATE', `Payment is ${st || 'missing'}; fix it in Stripe first.`);
  }

  if (resolution === DISPUTE_RESOLUTION.PARTIAL_REFUND) {
    if (!p) return fail(409, 'NO_PAYMENT', 'No payment on this booking.');

    // refundAmount on a still-OPEN dispute = an earlier (interrupted) attempt
    // already reduced the amount due before any charge. Never reduce twice,
    // and never refund on top of a reduction.
    if (dispute.refundAmount != null) {
      if (toCents(dispute.refundAmount) !== refundCents) {
        return fail(409, 'AMOUNT_MISMATCH', `A reduction of ${eur(dispute.refundAmount)} was already applied to this booking; resolve with that amount.`);
      }
      if (notCharged) return settle();
      if (st === PS.PAYMENT_FAILED) return settleReducedPaymentFailed(b, actor);
      return { ok: true, bookingId: b.id, message: 'Amount due already reduced.', messageCode: 'AMOUNT_DUE_REDUCED', paymentStatus: st };
    }

    if (notCharged || st === PS.PAYMENT_FAILED) {
      const totalCents = toCents(p.amount);
      if (refundCents >= totalCents) return fail(400, 'BAD_AMOUNT', 'That is the whole amount — use FULL_REFUND.');
      const newTotal = totalCents - refundCents;
      // New-terms rows: recompute price + fee from the reduced customer total.
      // Legacy rows (amount = price): scale price and fee proportionally.
      const newTerms = toCents(p.amount) === toCents(customerTotal(b.totalAmount));
      let priceCents: number;
      let feeCents: number;
      if (newTerms) {
        const split = splitCustomerTotalCents(newTotal);
        priceCents = split.priceCents;
        feeCents = split.applicationFeeCents;
      } else {
        const ratio = newTotal / totalCents;
        priceCents = Math.round(toCents(b.totalAmount) * ratio);
        feeCents = Math.round(toCents(p.platformFee ?? 0) * ratio);
      }
      // One transaction: the payment amount, the booking price and the
      // dispute's "reduction applied" marker change together or not at all.
      const CONFLICT = 'RESOLUTION_CONFLICT';
      try {
        await prisma.$transaction(async tx => {
          const pay = await tx.payment.updateMany({
            where: { bookingId: b.id, status: st, amount: p.amount },
            data: { amount: fromCents(newTotal), platformFee: fromCents(feeCents) },
          });
          if (pay.count !== 1) throw new Error(CONFLICT);
          const bk = await tx.booking.updateMany({
            where: { id: b.id, totalAmount: b.totalAmount },
            data: { totalAmount: fromCents(priceCents) },
          });
          if (bk.count !== 1) throw new Error(CONFLICT);
          const d = await tx.dispute.updateMany({
            where: { id: dispute.id, status: DISPUTE_STATUS.OPEN, refundAmount: null, resolvingAt: dispute.lockedAt },
            data: { refundAmount: fromCents(refundCents) },
          });
          if (d.count !== 1) throw new Error(CONFLICT);
        });
      } catch (err) {
        if (err instanceof Error && err.message === CONFLICT) {
          return fail(409, 'CONFLICT', 'The payment changed meanwhile — reload and try again.');
        }
        throw err;
      }
      if (notCharged) return settle();
      // PAYMENT_FAILED: the hosted page was closed above; the next one charges
      // the reduced amount — unless what was already captured (a legacy
      // deposit) now covers it, in which case it settles and refunds the excess.
      return settleReducedPaymentFailed(b, actor);
    }
    if (captured) {
      const r = await refundCaptured(b, refundCents, op, actor);
      if (r.ok === false) return moneyFail(r, 'REFUND_FAILED', 'Refund failed');
      return { ok: true, bookingId: b.id, message: 'Partial refund issued.', messageCode: 'PARTIAL_REFUND_ISSUED', paymentStatus: r.paymentStatus };
    }
    return fail(409, 'BAD_STATE', `Payment is ${st || 'missing'}; fix it in Stripe first.`);
  }

  // FULL_REFUND
  if (st === PS.RELEASED || st === PS.REFUNDED) {
    return { ok: true, bookingId: b.id, message: 'Nothing left to refund; the money was already returned.', messageCode: 'ALREADY_SETTLED', paymentStatus: st };
  }
  if (!p || st === PS.PENDING || notCharged || st === PS.PAYMENT_FAILED) {
    if (ACTIVE.includes(b.status)) {
      await prisma.booking.updateMany({
        where: { id: b.id, status: { in: ACTIVE } },
        data: { status: 'CANCELED', canceledAt: new Date(), canceledBy: CANCELED_BY.ADMIN },
      });
    }
    const m = await returnHoldMoney(b, actor);
    if (m.ok === false) return moneyFail(m, 'STRIPE_ERROR', 'Hold release failed (our team has been notified)');
    return m.paymentStatus === PS.REFUNDED
      ? { ok: true, bookingId: b.id, message: 'Nothing further charged; the deposit was refunded.', messageCode: 'LEGACY_DEPOSIT_REFUNDED', paymentStatus: m.paymentStatus }
      : { ok: true, bookingId: b.id, message: 'Nothing charged; hold released.', messageCode: 'HOLD_RELEASED', paymentStatus: m.paymentStatus };
  }
  if (captured || st === PS.ACTION_REQUIRED) {
    // ACTION_REQUIRED: reconcile against Stripe (as adminRefund does) — refund
    // whatever is captured, release any live hold.
    const r = await refundCaptured(b, null, op, actor, { releaseUncapturedHold: true });
    if (r.ok === false) return moneyFail(r, 'REFUND_FAILED', 'Refund failed');
    if (ACTIVE.includes(b.status)) {
      await prisma.booking.updateMany({
        where: { id: b.id, status: { in: ACTIVE } },
        data: { status: 'CANCELED', canceledAt: new Date(), canceledBy: CANCELED_BY.ADMIN },
      });
    }
    const nothingMoved = (r.refundedNowCents ?? 0) === 0 && r.paymentStatus === st;
    return {
      ok: true, bookingId: b.id, paymentStatus: r.paymentStatus,
      message: nothingMoved ? 'Nothing was captured or held in Stripe; no refund needed.' : 'Full refund issued.',
      messageCode: nothingMoved ? 'ALREADY_SETTLED' : 'FULL_REFUND_ISSUED',
      ...(nothingMoved && st === PS.ACTION_REQUIRED
        ? { warning: 'The payment record still needs manual review.', warningCode: 'ACTION_REQUIRED_TICKET' }
        : {}),
    };
  }
  return fail(409, 'BAD_STATE', `Payment is ${st || 'missing'}; close the dispute with CLOSE_NO_ACTION and handle the payment in Stripe.`);
}

// ───────────────────────────────────────────────────────────────────────────
// Cancellation & no-show
// ───────────────────────────────────────────────────────────────────────────

/**
 * After a claim that ended a booking, re-read the payment: the daily hold
 * re-authorisation may have swapped Payment.stripeIntentId between our load
 * and our claim. The money step must act on the hold that is recorded NOW.
 */
async function reloadAfterClaim(b: LifecycleBooking): Promise<LifecycleBooking> {
  const re = await loadBooking(b.id).catch(() => null);
  return re && re.ok === true ? re.b : b;
}

/**
 * Post-check for the reauth race: if the recorded hold changed while we were
 * releasing/capturing `handledIntentId`, the newer hold is surplus on a
 * booking that has ended — release it so it doesn't sit on the card.
 */
async function releaseSupersededHold(b: LifecycleBooking, handledIntentId: string | null | undefined, actor: Actor) {
  if (!handledIntentId) return;
  const now = await readPayment(b.id).catch(() => null);
  const current = now?.stripeIntentId;
  if (!current || current === handledIntentId) return;
  const rel = await sp.releaseHold(current);
  if (rel.ok === false || rel.outcome === 'captured') {
    await openTicket({
      bookingId: b.id,
      subject: 'Surplus card hold after cancellation',
      detail: `The hold was renewed (${current}) while the booking ended; it ${rel.ok === false ? `could not be released: ${rel.reason}` : 'was captured — refund it in Stripe'}.`,
      reporterId: actor.userId,
    });
  }
}

/**
 * What a cancellation does with the hold, derived only from what is stored on
 * the booking (so the cron sweep re-derives exactly what cancelBooking did):
 * the customer canceling < FREE_CANCEL_HOURS before the job, or a customer
 * no-show → the hold is kept as a fee; everything else → released.
 */
function cancellationMoneyAction(canceledBy: string | null, scheduledAt: Date, canceledAt: Date | null): 'fee' | 'release' {
  if (canceledBy === CANCELED_BY.CUSTOMER_NO_SHOW) return 'fee';
  if (canceledBy === CANCELED_BY.CUSTOMER && canceledAt
      && (scheduledAt.getTime() - canceledAt.getTime()) / HOUR < FREE_CANCEL_HOURS) return 'fee';
  return 'release';
}

/**
 * Close a PENDING payment on an ended booking: expire its checkout (releasing
 * a hold that got placed meanwhile) and mark it RELEASED (nothing charged), so
 * it isn't left PENDING forever.
 */
async function closePendingPayment(b: LifecycleBooking, actor: Actor): Promise<MoneyOutcome> {
  const m = await expirePendingCheckout(b, actor);
  if (m.ok === false || m.paymentStatus !== PS.PENDING) return m;
  const w = await writePayment(b.id, [PS.PENDING], { status: PS.RELEASED, failureReason: null }, [PS.RELEASED]);
  return { ok: true, paymentStatus: w.status };
}

export async function cancelBooking(bookingId: string, actor: Actor): Promise<LifecycleResult> {
  const loaded = await loadBooking(bookingId);
  if (loaded.ok === false) return loaded;
  const b = loaded.b;
  const side = sideOf(b, actor);
  if (side !== 'customer' && side !== 'provider' && side !== 'admin') return fail(403, 'FORBIDDEN', 'Forbidden');
  if (b.status === 'IN_PROGRESS') {
    return fail(409, 'IN_PROGRESS', 'The job has already started, so it cannot be canceled. Report a problem instead and our team will help.');
  }
  if (b.status !== 'SCHEDULED') return fail(409, 'BAD_STATE', `A ${b.status.toLowerCase()} booking cannot be canceled.`);
  if (b.completionRequestedAt) {
    return fail(409, 'COMPLETION_PENDING', 'The pro marked this job as done. Confirm it or report a problem instead.');
  }

  const canceledBy = side === 'customer' ? CANCELED_BY.CUSTOMER : side === 'provider' ? CANCELED_BY.PROVIDER : CANCELED_BY.ADMIN;
  let canceledAt = new Date();

  const claim = await prisma.booking.updateMany({
    where: { id: bookingId, status: 'SCHEDULED', completionRequestedAt: null },
    data: { status: 'CANCELED', canceledAt, canceledBy },
  });
  // Act on the state recorded now (a concurrent re-authorisation may have
  // swapped the hold).
  const bNow = await reloadAfterClaim(b);
  const claimedNow = claim.count === 1;
  if (!claimedNow) {
    // 0 rows can also mean OUR update committed but its response was lost and
    // the connection-retry wrapper (lib/prisma.ts) re-ran it. If the row is
    // canceled by this same kind of actor and its money step hasn't happened
    // yet, carry on with the money step instead of stranding the hold.
    const mine = bNow.status === 'CANCELED' && bNow.canceledBy === canceledBy
      && (bNow.payment?.status === PS.DEPOSIT_HELD || bNow.payment?.status === PS.PENDING);
    if (!mine) return fail(409, 'CONFLICT', 'This booking changed meanwhile. Refresh and try again.');
    canceledAt = bNow.canceledAt ?? canceledAt;
  }

  const isWithin24h = (b.scheduledAt.getTime() - canceledAt.getTime()) / HOUR < FREE_CANCEL_HOURS;
  const st = bNow.payment?.status ?? null;
  const lateCustomer = st === PS.DEPOSIT_HELD && cancellationMoneyAction(canceledBy, b.scheduledAt, canceledAt) === 'fee';
  const handled = bNow.payment?.stripeIntentId ?? null;
  let money: MoneyOutcome = { ok: true, paymentStatus: st };
  if (st === PS.DEPOSIT_HELD) {
    money = lateCustomer ? await keepHoldAsFee(bNow, actor) : await returnHoldMoney(bNow, actor);
    await releaseSupersededHold(bNow, handled, actor);
  } else if (st === PS.PENDING) money = await closePendingPayment(bNow, actor);
  else if (st === PS.ACTION_REQUIRED) {
    await openTicket({ bookingId, subject: 'Booking canceled while payment needs attention', detail: `Canceled by ${canceledBy}; settle the hold manually.`, reporterId: actor.userId });
    money = { ok: false, paymentStatus: st, reason: 'Payment needs manual review.' };
  }

  const holdEur = fromCents(holdCentsOf(b));
  const who = side === 'customer' ? (b.customer?.user?.name ?? 'The customer')
    : side === 'provider' ? (b.provider?.user?.name ?? 'The pro') : 'Aladdin support';
  if (claimedNow && side !== 'provider') await notify(b.provider?.userId, 'booking', 'Booking canceled', `${who} canceled the booking.`, providerHref(bookingId));
  if (claimedNow && side !== 'customer') await notify(b.customer?.userId, 'booking', 'Booking canceled', `${who} canceled the booking.`, customerHref(bookingId));

  let message = 'Booking canceled.';
  let messageCode = 'BOOKING_CANCELED';
  let messageParams: Record<string, string | number> | undefined;
  let warning: string | undefined;
  let warningCode: string | undefined;
  if (money.ok === false) {
    warning = money.inProgress
      ? 'The booking is canceled. The card hold is still being processed — refresh in a moment.'
      : 'The booking is canceled, but the payment step failed. Our team has been notified and will sort it out.';
    warningCode = money.inProgress ? 'PAYMENT_IN_PROGRESS' : 'ACTION_REQUIRED_TICKET';
  } else if (money.paymentStatus === PS.CANCELLATION_FEE) {
    message = `Booking canceled less than ${FREE_CANCEL_HOURS} hours before the job: the ${eur(holdEur)} hold was paid to the pro as compensation.`;
    messageCode = 'CANCELLATION_FEE_CAPTURED';
    messageParams = { amount: holdEur, hours: FREE_CANCEL_HOURS };
    await notify(b.customer?.userId, 'payment', 'Late cancellation fee', message, customerHref(bookingId));
    await notify(b.provider?.userId, 'payment', 'Cancellation compensation', `You'll receive ${eur(holdEur)} for the late cancellation.`, providerHref(bookingId));
  } else if (money.paymentStatus === PS.RELEASED && st !== PS.PENDING) {
    message = 'Booking canceled. The card hold was released — you were not charged.';
    messageCode = 'HOLD_RELEASED';
    await notify(b.customer?.userId, 'payment', 'Card hold released', `The ${eur(holdEur)} hold on your card was released. You were not charged.`, customerHref(bookingId));
  } else if (money.paymentStatus === PS.REFUNDED) {
    message = 'Booking canceled. Your deposit is being refunded.';
    messageCode = 'LEGACY_DEPOSIT_REFUNDED';
    await notify(b.customer?.userId, 'payment', 'Refund on its way', 'Your deposit is being refunded to your card (usually 5–10 business days).', customerHref(bookingId));
  }

  return {
    ok: true, bookingId, message, messageCode, messageParams, warning, warningCode, paymentStatus: money.paymentStatus,
    data: { isWithin24h, canceledBy },
  };
}

export async function reportNoShow(bookingId: string, actor: Actor): Promise<LifecycleResult> {
  const loaded = await loadBooking(bookingId);
  if (loaded.ok === false) return loaded;
  const b = loaded.b;
  const side = sideOf(b, actor);
  const now = Date.now();
  const st = b.payment?.status ?? null;

  if (side === 'provider') {
    if (!ACTIVE.includes(b.status) || b.completionRequestedAt) return fail(409, 'BAD_STATE', 'A no-show can only be reported for an upcoming job.');
    if (now < b.scheduledAt.getTime()) return fail(409, 'TOO_EARLY', 'You can report a no-show once the scheduled time has passed.');
    if (st !== PS.DEPOSIT_HELD) return fail(409, 'NOT_SECURED', 'This booking has no card hold.');
    const claim = await prisma.booking.updateMany({
      where: { id: bookingId, status: { in: ACTIVE }, completionRequestedAt: null },
      data: { status: 'CANCELED', canceledAt: new Date(), canceledBy: CANCELED_BY.CUSTOMER_NO_SHOW },
    });
    if (claim.count === 0) return fail(409, 'CONFLICT', 'This booking changed meanwhile. Refresh and try again.');
    const bNow = await reloadAfterClaim(b);
    const money = await keepHoldAsFee(bNow, actor);
    await releaseSupersededHold(bNow, bNow.payment?.stripeIntentId, actor);
    const holdEur = fromCents(holdCentsOf(b));
    await notify(b.customer?.userId, 'booking', 'Missed appointment',
      `${b.provider?.user?.name ?? 'Your pro'} reported that nobody was there for the job. ${money.ok ? `The ${eur(holdEur)} hold was paid to the pro as compensation.` : ''} If this is wrong, open a dispute from your booking within ${DISPUTE_AFTER_DAYS} days.`,
      customerHref(bookingId));
    return {
      ok: true, bookingId, message: money.ok ? `No-show recorded. You'll receive ${eur(holdEur)} as compensation.` : 'No-show recorded.',
      messageCode: money.ok ? 'NO_SHOW_FEE_CAPTURED' : 'NO_SHOW_RECORDED',
      messageParams: money.ok ? { amount: holdEur } : undefined,
      warning: money.ok ? undefined : money.inProgress ? IN_PROGRESS_MSG : 'The compensation could not be collected automatically; our team has been notified.',
      warningCode: money.ok ? undefined : money.inProgress ? 'PAYMENT_IN_PROGRESS' : 'ACTION_REQUIRED_TICKET',
      paymentStatus: money.paymentStatus,
    };
  }

  if (side === 'customer') {
    if (b.status !== 'SCHEDULED' || b.completionRequestedAt) return fail(409, 'BAD_STATE', 'A no-show can only be reported for a job that has not started.');
    if (now < b.scheduledAt.getTime() + PROVIDER_NO_SHOW_GRACE_MINUTES * 60_000) {
      return fail(409, 'TOO_EARLY', `You can report a no-show ${PROVIDER_NO_SHOW_GRACE_MINUTES} minutes after the scheduled time.`);
    }
    const claim = await prisma.booking.updateMany({
      where: { id: bookingId, status: 'SCHEDULED', completionRequestedAt: null },
      data: { status: 'CANCELED', canceledAt: new Date(), canceledBy: CANCELED_BY.PROVIDER_NO_SHOW },
    });
    if (claim.count === 0) return fail(409, 'CONFLICT', 'This booking changed meanwhile. Refresh and try again.');
    const bNow = await reloadAfterClaim(b);
    let money: MoneyOutcome = { ok: true, paymentStatus: st };
    if (st === PS.DEPOSIT_HELD) {
      money = await returnHoldMoney(bNow, actor);
      await releaseSupersededHold(bNow, bNow.payment?.stripeIntentId, actor);
    } else if (st === PS.PENDING) money = await closePendingPayment(bNow, actor);
    await notify(b.provider?.userId, 'booking', 'No-show reported',
      'The customer reported that you did not arrive for the job. The booking was canceled. Contact support if this is wrong.',
      providerHref(bookingId));
    return {
      ok: true, bookingId,
      message: !money.ok ? 'No-show recorded.'
        : money.paymentStatus === PS.RELEASED && st !== PS.PENDING ? 'No-show recorded. The card hold was released — you were not charged.'
        : money.paymentStatus === PS.REFUNDED ? 'No-show recorded. Your deposit is being refunded.'
        : 'No-show recorded. You were not charged.',
      messageCode: !money.ok ? 'NO_SHOW_RECORDED'
        : money.paymentStatus === PS.RELEASED && st !== PS.PENDING ? 'NO_SHOW_HOLD_RELEASED'
        : money.paymentStatus === PS.REFUNDED ? 'LEGACY_DEPOSIT_REFUNDED' : 'NO_SHOW_RECORDED',
      warning: money.ok ? undefined : money.inProgress ? IN_PROGRESS_MSG : 'The hold could not be released automatically; our team has been notified.',
      warningCode: money.ok ? undefined : money.inProgress ? 'PAYMENT_IN_PROGRESS' : 'ACTION_REQUIRED_TICKET',
      paymentStatus: money.paymentStatus,
    };
  }

  return fail(403, 'FORBIDDEN', 'Only the customer or the pro can report a no-show.');
}

// ───────────────────────────────────────────────────────────────────────────
// Change orders
// ───────────────────────────────────────────────────────────────────────────

/**
 * Price changes are frozen while a dispute is open, and after a dispute
 * reduced the amount due (refundAmount on a dispute of an active booking):
 * approving a change would silently overwrite that reduction.
 */
const NO_DISPUTE_FREEZE: Prisma.BookingWhereInput = {
  disputes: { none: { OR: [{ status: DISPUTE_STATUS.OPEN }, { refundAmount: { not: null } }] } },
};

async function changeFrozen(bookingId: string): Promise<boolean> {
  const n = await prisma.dispute
    .count({ where: { bookingId, OR: [{ status: DISPUTE_STATUS.OPEN }, { refundAmount: { not: null } }] } })
    .catch((err: unknown) => { if (isColumnError(err)) return 0; throw err; });
  return n > 0;
}

const DISPUTE_FREEZE_FAIL = () => fail(409, 'DISPUTE_OPEN', 'The price can’t change while a dispute is open or after a dispute adjusted the amount.');

export async function proposeChange(bookingId: string, actor: Actor, input: { amount: unknown; reason: unknown }): Promise<LifecycleResult> {
  const loaded = await loadBooking(bookingId);
  if (loaded.ok === false) return loaded;
  const b = loaded.b;
  if (sideOf(b, actor) !== 'provider') return fail(403, 'FORBIDDEN', 'Only the pro can propose a price change.');
  const amount = Math.round(Number(input?.amount) * 100) / 100;
  const reason = typeof input?.reason === 'string' ? redactPII(input.reason.trim()).slice(0, 500) : '';
  if (!Number.isFinite(amount) || amount <= 0 || amount > 100000) return fail(400, 'BAD_AMOUNT', 'Enter a valid new price.');
  if (!reason) return fail(400, 'BAD_REQUEST', 'Explain why the price changes.');
  if (toCents(amount) === toCents(b.totalAmount)) return fail(400, 'SAME_PRICE', 'That is the current price.');
  if (!ACTIVE.includes(b.status) || b.completionRequestedAt) return fail(409, 'BAD_STATE', 'The price can only change before the job is marked done.');
  if (b.payment?.status !== PS.DEPOSIT_HELD) return fail(409, 'NOT_SECURED', 'The booking is not secured yet.');
  if (await changeFrozen(bookingId)) return DISPUTE_FREEZE_FAIL();

  const r = await prisma.booking.updateMany({
    where: { id: bookingId, status: { in: ACTIVE }, completionRequestedAt: null, ...NO_DISPUTE_FREEZE },
    data: { proposedAmount: amount, proposedReason: reason },
  });
  if (r.count === 0) return fail(409, 'CONFLICT', 'This booking changed meanwhile. Refresh and try again.');
  await notify(b.customer?.userId, 'booking', 'Price change proposed',
    `${b.provider?.user?.name ?? 'Your pro'} proposes changing the price from ${eur(b.totalAmount)} to ${eur(amount)}: "${reason}". New total incl. ${PCT} service fee: ${eur(customerTotal(amount))}. Approve or decline it on your booking.`,
    customerHref(bookingId));
  return { ok: true, bookingId, message: 'Price change sent to the customer.', messageCode: 'CHANGE_PROPOSED', paymentStatus: b.payment?.status ?? null };
}

export async function approveChange(bookingId: string, actor: Actor, input: { expectedAmount?: unknown } = {}): Promise<LifecycleResult> {
  const loaded = await loadBooking(bookingId);
  if (loaded.ok === false) return loaded;
  const b = loaded.b;
  if (sideOf(b, actor) !== 'customer') return fail(403, 'FORBIDDEN', 'Only the customer can approve a price change.');
  const proposed = b.proposedAmount;
  if (proposed == null) return fail(409, 'NO_CHANGE', 'There is no price change to approve.');
  if (input?.expectedAmount != null && toCents(Number(input.expectedAmount)) !== toCents(proposed)) {
    return fail(409, 'CHANGED', 'The proposed price was updated. Review the new amount.');
  }
  if (!ACTIVE.includes(b.status)) return fail(409, 'BAD_STATE', 'This booking can no longer change.');
  if (SETTLED_PAYMENT_STATUSES.includes(b.payment?.status ?? '')) return fail(409, 'BAD_STATE', 'This booking is already paid.');
  if (await changeFrozen(bookingId)) return DISPUTE_FREEZE_FAIL();

  const r = await prisma.booking.updateMany({
    where: { id: bookingId, status: { in: ACTIVE }, proposedAmount: proposed, ...NO_DISPUTE_FREEZE },
    data: { totalAmount: proposed, proposedAmount: null, proposedReason: null },
  });
  if (r.count === 0) {
    if (await changeFrozen(bookingId)) return DISPUTE_FREEZE_FAIL();
    return fail(409, 'CONFLICT', 'The proposal changed meanwhile. Refresh and try again.');
  }
  // The hold stays as authorised (it only secures the booking); what is
  // charged at completion follows the approved price.
  await prisma.payment.updateMany({
    where: { bookingId, status: { notIn: SETTLED_PAYMENT_STATUSES } },
    data: { amount: customerTotal(proposed), platformFee: platformRevenue(proposed) },
  });
  await notify(b.provider?.userId, 'booking', 'Price change approved',
    `The customer approved the new price of ${eur(proposed)}. You'll receive ${eur(providerNet(proposed))}.`, providerHref(bookingId));
  return { ok: true, bookingId, message: `New price approved: ${eur(proposed)} (total ${eur(customerTotal(proposed))} incl. service fee).`, messageCode: 'CHANGE_APPROVED', messageParams: { price: proposed, total: customerTotal(proposed) }, paymentStatus: b.payment?.status ?? null };
}

/** Customer declines, or provider withdraws, a pending price change. */
export async function declineChange(bookingId: string, actor: Actor): Promise<LifecycleResult> {
  const loaded = await loadBooking(bookingId);
  if (loaded.ok === false) return loaded;
  const b = loaded.b;
  const side = sideOf(b, actor);
  if (side !== 'customer' && side !== 'provider') return fail(403, 'FORBIDDEN', 'Forbidden');
  if (b.proposedAmount == null) return { ok: true, bookingId, message: 'No price change pending.', messageCode: 'NO_CHANGE_PENDING', paymentStatus: b.payment?.status ?? null };
  const r = await prisma.booking.updateMany({
    where: { id: bookingId, proposedAmount: b.proposedAmount },
    data: { proposedAmount: null, proposedReason: null },
  });
  if (r.count === 1) {
    if (side === 'customer') {
      await notify(b.provider?.userId, 'booking', 'Price change declined',
        `The customer declined the proposed price of ${eur(b.proposedAmount)}. The agreed price of ${eur(b.totalAmount)} stands.`, providerHref(bookingId));
    } else {
      await notify(b.customer?.userId, 'booking', 'Price change withdrawn',
        `The pro withdrew the proposed price change. The agreed price of ${eur(b.totalAmount)} stands.`, customerHref(bookingId));
    }
  }
  return { ok: true, bookingId, message: side === 'customer' ? 'Price change declined.' : 'Price change withdrawn.', messageCode: side === 'customer' ? 'CHANGE_DECLINED' : 'CHANGE_WITHDRAWN', paymentStatus: b.payment?.status ?? null };
}

// ───────────────────────────────────────────────────────────────────────────
// Admin money tools
// ───────────────────────────────────────────────────────────────────────────

/**
 * Admin refund: release an uncaptured hold (canceling an active booking), or
 * refund captured money with reverse transfer. amount (EUR) refunds part of
 * the captured money only.
 *
 * opts.requestId: client-supplied operation id, generated once per refund
 * dialog. REQUIRED for an amount refund (400 REQUEST_ID_REQUIRED otherwise):
 * a double submit / retry with the same id refunds once, while a second
 * deliberate refund (new dialog → new id) is a second refund. A full refund
 * (no amount) is idempotent by nature — it refunds only what is still
 * captured — so its operation id defaults to a fixed per-booking value.
 */
export async function adminRefund(
  bookingId: string,
  actor: Actor,
  amount?: number | null,
  opts: { requestId?: string | null } = {},
): Promise<LifecycleResult> {
  if (actor.role !== 'ADMIN') return fail(403, 'FORBIDDEN', 'Admins only.');
  const rawId = typeof opts.requestId === 'string' ? opts.requestId.trim() : '';
  if (amount != null && (!rawId || rawId.length > 100)) {
    return fail(400, 'REQUEST_ID_REQUIRED', 'A requestId (1–100 characters, generated once per refund) is required for an amount refund.');
  }
  if (rawId.length > 100) return fail(400, 'BAD_REQUEST', 'requestId must be at most 100 characters.');
  const loaded = await loadBooking(bookingId);
  if (loaded.ok === false) return loaded;
  let b = loaded.b;
  // Stripe idempotency keys / metadata: keep the id to safe characters (a
  // deterministic mapping, so the same requestId always yields the same op).
  const rid = rawId ? rawId.replace(/[^A-Za-z0-9_.:-]/g, '_') : 'full';
  const op = `admin-${bookingId}-${rid}`;
  const cancelIfActive = async () => {
    if (ACTIVE.includes(b.status)) {
      await prisma.booking.updateMany({
        where: { id: bookingId, status: { in: ACTIVE } },
        data: { status: 'CANCELED', canceledAt: new Date(), canceledBy: CANCELED_BY.ADMIN },
      });
    }
  };

  // Close an open hosted final-payment page first; if it was paid meanwhile,
  // apply that payment and continue on the captured-money branch.
  if (b.payment?.status === PS.PAYMENT_FAILED) {
    const closed = await closeFinalCheckout(b);
    if (closed.ok === false) {
      if (closed.inProgress) return inProgressFail();
      return fail(502, 'STRIPE_ERROR', `Could not close the customer's open payment page: ${closed.reason}. Try again.`);
    }
    if (closed.paid) {
      const re = await loadBooking(bookingId);
      if (re.ok === false) return re;
      b = re.b;
    }
  }
  const st = b.payment?.status ?? null;

  if (amount != null) {
    const cents = toCents(amount);
    if (!(cents > 0)) return fail(400, 'BAD_AMOUNT', 'Refund amount must be positive.');
    if (!CAPTURED_PAYMENT_STATUSES.includes(st ?? '') && st !== PS.ACTION_REQUIRED) {
      return fail(409, 'NOTHING_CAPTURED', 'Nothing has been captured on this booking, so there is nothing to partially refund.');
    }
    const r = await refundCaptured(b, cents, op, actor);
    if (r.ok === false) return moneyFail(r, 'REFUND_FAILED', 'Refund failed');
    if ((r.refundedNowCents ?? 0) > 0) {
      await notify(b.customer?.userId, 'payment', 'Refund issued', `${eur(fromCents(r.refundedNowCents ?? 0))} is being refunded to your card.`, customerHref(bookingId));
    }
    return {
      ok: true, bookingId, paymentStatus: r.paymentStatus,
      message: (r.refundedNowCents ?? 0) > 0 ? `${eur(fromCents(r.refundedNowCents ?? 0))} refunded.` : 'This refund was already issued.',
      messageCode: (r.refundedNowCents ?? 0) > 0 ? 'PARTIAL_REFUND_ISSUED' : 'REFUND_ALREADY_ISSUED',
      messageParams: { amount: fromCents(r.refundedNowCents ?? 0) },
      data: { requestId: rid },
    };
  }

  if (st === PS.RELEASED || st === PS.REFUNDED) return fail(409, 'NOTHING_LEFT', 'Nothing left to refund on this booking.');

  if (!b.payment || st === PS.PENDING || st === PS.DEPOSIT_HELD || st === PS.PAYMENT_FAILED) {
    await cancelIfActive();
    const bNow = await reloadAfterClaim(b);
    const m = await returnHoldMoney(bNow, actor);
    await releaseSupersededHold(bNow, bNow.payment?.stripeIntentId, actor);
    if (m.ok === false) return moneyFail(m, 'STRIPE_ERROR', 'Release failed (a ticket was created)');
    if (m.paymentStatus === PS.RELEASED || m.paymentStatus === PS.REFUNDED) {
      await notify(b.customer?.userId, 'payment', m.paymentStatus === PS.RELEASED ? 'Card hold released' : 'Refund issued',
        m.paymentStatus === PS.RELEASED ? 'The hold on your card was released. You were not charged.' : 'Your payment is being refunded to your card.',
        customerHref(bookingId));
    }
    return {
      ok: true, bookingId, paymentStatus: m.paymentStatus,
      message: m.paymentStatus === PS.RELEASED ? 'Hold released.' : m.paymentStatus === PS.REFUNDED ? 'Deposit refunded.' : 'Done.',
      messageCode: m.paymentStatus === PS.RELEASED ? 'HOLD_RELEASED' : m.paymentStatus === PS.REFUNDED ? 'LEGACY_DEPOSIT_REFUNDED' : 'NO_PAYMENT_CHANGE',
    };
  }

  // Captured, or ACTION_REQUIRED: reconcile against Stripe and return everything.
  const r = await refundCaptured(b, null, op, actor, { releaseUncapturedHold: true });
  if (r.ok === false) return moneyFail(r, 'REFUND_FAILED', 'Refund failed');
  await cancelIfActive();
  await notify(b.customer?.userId, 'payment', 'Refund issued', 'Your payment is being refunded to your card.', customerHref(bookingId));
  return {
    ok: true, bookingId, paymentStatus: r.paymentStatus, data: { requestId: rid },
    message: r.paymentStatus === PS.RELEASED ? 'Hold released.' : 'Refund issued.',
    messageCode: r.paymentStatus === PS.RELEASED ? 'HOLD_RELEASED' : 'FULL_REFUND_ISSUED',
  };
}

/** Admin: take the hold as a cancellation fee on a canceled booking. */
export async function adminCaptureHoldFee(bookingId: string, actor: Actor): Promise<LifecycleResult> {
  if (actor.role !== 'ADMIN') return fail(403, 'FORBIDDEN', 'Admins only.');
  const loaded = await loadBooking(bookingId);
  if (loaded.ok === false) return loaded;
  const b = loaded.b;
  if (b.status !== 'CANCELED') return fail(409, 'BAD_STATE', 'Cancel the booking first.');
  const st = b.payment?.status;
  if (st !== PS.DEPOSIT_HELD && st !== PS.ACTION_REQUIRED) return fail(409, 'BAD_STATE', `Payment is ${st ?? 'missing'}; there is no hold to capture.`);
  const m = await keepHoldAsFee(b, actor);
  if (m.ok === false) return moneyFail(m, 'STRIPE_ERROR', 'Capture failed');
  await notify(b.customer?.userId, 'payment', 'Cancellation fee', `The ${eur(fromCents(holdCentsOf(b)))} hold was paid to the pro as a cancellation fee.`, customerHref(bookingId));
  return { ok: true, bookingId, message: 'Cancellation fee captured.', messageCode: 'CANCELLATION_FEE_CAPTURED', messageParams: { amount: fromCents(holdCentsOf(b)) }, paymentStatus: m.paymentStatus };
}

// ───────────────────────────────────────────────────────────────────────────
// Scheduled jobs (GET /api/cron/daily)
// ───────────────────────────────────────────────────────────────────────────

/**
 * Cron jobs take `deadline` (epoch ms): they stop STARTING new items once it
 * has passed and report `remaining: true`; the next run picks up the rest.
 */
const outOfTime = (deadline: number) => Date.now() > deadline;

export async function autoConfirmDue(now = new Date(), limit = 25, deadline = Infinity) {
  const cutoff = new Date(now.getTime() - COMPLETION_WINDOW_HOURS * HOUR);
  const summary = { due: 0, confirmed: 0, failed: 0, settledStuck: 0, remaining: false, errors: [] as string[] };

  // Both the completion request AND the scheduled job time must be at least
  // the confirmation window old (a job marked done early must not auto-charge
  // before the work could have happened).
  const due = await prisma.booking.findMany({
    where: {
      status: { in: ACTIVE },
      completionRequestedAt: { lte: cutoff },
      scheduledAt: { lte: cutoff },
      payment: { status: PS.DEPOSIT_HELD },
      disputes: { none: { status: DISPUTE_STATUS.OPEN } },
    },
    select: { id: true },
    orderBy: { completionRequestedAt: 'asc' },
    take: limit,
  });
  summary.due = due.length;
  for (const { id } of due) {
    if (outOfTime(deadline)) { summary.remaining = true; break; }
    try {
      const r = await confirmCompletion(id, SYSTEM_ACTOR, { auto: true });
      if (r.ok === false) { summary.failed++; summary.errors.push(`${id}: ${r.error}`); } else summary.confirmed++;
    } catch (err) {
      summary.failed++;
      summary.errors.push(`${id}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // Recovery: completed but never charged (crash between claim and charge).
  // Never while a dispute is open — the resolution decides what is charged.
  const stuck = await prisma.booking.findMany({
    where: {
      status: 'COMPLETED',
      completedAt: { lte: new Date(now.getTime() - 15 * 60_000) },
      payment: { status: PS.DEPOSIT_HELD },
      disputes: { none: { status: DISPUTE_STATUS.OPEN } },
    },
    select: { id: true },
    take: limit,
  });
  for (const { id } of stuck) {
    if (outOfTime(deadline)) { summary.remaining = true; break; }
    try {
      const r = await settleFinalCharge(id, SYSTEM_ACTOR);
      if (r.ok === false) summary.errors.push(`${id}: ${r.error}`); else summary.settledStuck++;
    } catch (err) {
      summary.errors.push(`${id}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return summary;
}

export async function reauthorizeDueHolds(now = new Date(), limit = 25, deadline = Infinity) {
  const summary = { due: 0, renewed: 0, failed: 0, remaining: false, errors: [] as string[] };
  const staleBefore = new Date(now.getTime() - 5 * 24 * HOUR);
  const rows = await prisma.booking.findMany({
    where: {
      status: 'SCHEDULED',
      completionRequestedAt: null,
      scheduledAt: { gte: new Date(now.getTime() - 24 * HOUR), lte: new Date(now.getTime() + 48 * HOUR) },
      payment: {
        status: PS.DEPOSIT_HELD,
        stripePaymentMethodId: { not: null },
        OR: [{ holdAuthorizedAt: { lte: staleBefore } }, { holdExpiredAt: { not: null } }],
      },
    },
    select: { id: true },
    take: limit,
  });
  summary.due = rows.length;
  const dayKey = now.toISOString().slice(0, 10);

  for (const { id } of rows) {
    if (outOfTime(deadline)) { summary.remaining = true; break; }
    const loaded = await loadBooking(id);
    if (loaded.ok === false) { summary.errors.push(`${id}: ${loaded.error}`); continue; }
    const b = loaded.b;
    const p = b.payment!;
    const customerId = b.customer?.stripeCustomerId;
    const acct = b.provider?.stripeAccountId;
    if (!customerId || !acct || !p.stripePaymentMethodId) { summary.errors.push(`${id}: missing customer/account/card`); continue; }

    // 1. New hold.  2. Swap it in — only while the booking is still SCHEDULED
    // and secured with the old hold.  3. Only then release the old hold. A
    // cancel that wins the race acts on the old (still recorded) hold, our
    // swap fails, and we release the new one; a cancel that comes after the
    // swap re-reads and releases the new one (cancelBooking → reloadAfterClaim).
    const r = await sp.reauthorizeHold({
      bookingId: id, customerId, paymentMethodId: p.stripePaymentMethodId, providerAccountId: acct,
      holdCents: holdCentsOf(b), dayKey,
    });
    if (r.ok === true) {
      if (r.intentId === p.stripeIntentId) { summary.renewed++; continue; } // replay of today's renewal
      const upd = await prisma.payment.updateMany({
        where: {
          bookingId: id,
          status: PS.DEPOSIT_HELD,
          stripeIntentId: p.stripeIntentId,
          booking: { is: { status: 'SCHEDULED', completionRequestedAt: null } },
        },
        data: { stripeIntentId: r.intentId, holdAuthorizedAt: now, holdExpiredAt: null, failureReason: null },
      });
      if (upd.count === 0) {
        // State moved under us (cancel/complete): don't leave a dangling hold.
        const rel = await sp.releaseHold(r.intentId);
        if (rel.ok === false || rel.outcome === 'captured') {
          await openTicket({
            bookingId: id,
            subject: 'Surplus card hold after renewal race',
            detail: `Renewed hold ${r.intentId} was not recorded (booking changed meanwhile) and ${rel.ok === false ? `could not be released: ${rel.reason}` : 'was captured — refund it in Stripe'}.`,
          });
        }
        summary.errors.push(`${id}: state changed during re-authorisation`);
        continue;
      }
      if (p.stripeIntentId) {
        const old = await sp.releaseHold(p.stripeIntentId);
        if (old.ok === false && !sp.isInProgress(old)) {
          console.warn(`[lifecycle] old hold ${p.stripeIntentId} not released for ${id}: ${old.reason} (it lapses on its own)`);
        }
      }
      summary.renewed++;
    } else {
      if (sp.isInProgress(r)) { summary.errors.push(`${id}: renewal already in progress`); continue; }
      summary.failed++;
      summary.errors.push(`${id}: ${r.reason}`);
      await prisma.payment.updateMany({ where: { bookingId: id, status: PS.DEPOSIT_HELD }, data: { failureReason: `Hold renewal failed: ${r.reason}`.slice(0, 500) } });
      await notify(b.customer?.userId, 'payment', 'Card hold could not be renewed',
        "We couldn't renew the temporary hold on your card for your upcoming booking. Your booking still stands; you'll be charged after the job as usual.",
        customerHref(id));
      await notify(b.provider?.userId, 'payment', "Customer's card hold lapsed",
        "The customer's card hold for an upcoming job could not be renewed. The booking stands, but a late-cancellation or no-show fee may not be collectable.",
        providerHref(id));
    }
  }
  return summary;
}

// ── Canceled bookings left with live money ─────────────────────────────────
// A crash between the cancel claim and its money step (or a lost response on
// a committed claim) can leave a CANCELED booking with a live hold or an open
// checkout. Re-derive the money action from what is stored (canceledBy,
// canceledAt vs scheduledAt — the same rule cancelBooking uses) and apply it;
// every step is idempotent (deterministic Stripe keys, conditional writes).
// Only rows written by the current lifecycle are touched: canceledBy set and,
// for holds, holdAuthorizedAt set. Legacy rows (captured deposits under the
// old policy) need a human decision and are only counted.

export async function sweepCanceledBookings(now = new Date(), limit = 25, deadline = Infinity) {
  const summary = { due: 0, released: 0, feesCaptured: 0, closedPending: 0, legacySkipped: 0, failed: 0, remaining: false, errors: [] as string[] };
  const rows = await prisma.booking.findMany({
    where: {
      status: 'CANCELED',
      canceledAt: { lte: new Date(now.getTime() - 15 * 60_000) },
      payment: { status: { in: [PS.DEPOSIT_HELD, PS.PENDING] } },
    },
    select: { id: true },
    orderBy: { canceledAt: 'asc' },
    take: limit,
  });
  summary.due = rows.length;
  for (const { id } of rows) {
    if (outOfTime(deadline)) { summary.remaining = true; break; }
    try {
      const loaded = await loadBooking(id);
      if (loaded.ok === false) { summary.errors.push(`${id}: ${loaded.error}`); continue; }
      const b = loaded.b;
      const p = b.payment;
      if (!p || b.status !== 'CANCELED') continue;
      if (!b.canceledBy || (p.status === PS.DEPOSIT_HELD && isLegacyDepositPayment(p))) { summary.legacySkipped++; continue; }
      let m: MoneyOutcome;
      if (p.status === PS.PENDING) {
        m = await closePendingPayment(b, SYSTEM_ACTOR);
        if (m.ok === true) summary.closedPending++;
      } else if (cancellationMoneyAction(b.canceledBy, b.scheduledAt, b.canceledAt) === 'fee') {
        m = await keepHoldAsFee(b, SYSTEM_ACTOR);
        if (m.ok === true) summary.feesCaptured++;
      } else {
        m = await returnHoldMoney(b, SYSTEM_ACTOR);
        if (m.ok === true) summary.released++;
      }
      if (p.status === PS.DEPOSIT_HELD) await releaseSupersededHold(b, p.stripeIntentId, SYSTEM_ACTOR);
      if (m.ok === false) { summary.failed++; summary.errors.push(`${id}: ${m.reason}`); }
    } catch (err) {
      summary.failed++;
      summary.errors.push(`${id}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return summary;
}

// ── Legacy reconciliation ──────────────────────────────────────────────────
// The pre-20261227 completion code wrote PAID right after CREATING (not
// confirming) a PaymentIntent for the remaining ~80%, and PROCESSING when that
// failed. Neither means the money was collected. This job checks those rows
// against Stripe, batch-limited and idempotent (conditional updates; verified
// PAID rows are stamped reconciledAt so they are never re-read):
//   • final PI succeeded               → stays / becomes PAID
//   • PI not succeeded, or none        → PAYMENT_FAILED + pay link (amount due
//                                        recomputed by computeAmountDue under
//                                        the legacy rules at pay time)
//   • amounts / state undeterminable   → ACTION_REQUIRED + AdminTicket
// PROCESSING stays in CONFIRMED_PAYMENT_STATUSES (lib/payment-status.ts) on
// purpose: removing it would re-lock chats on completed legacy jobs until this
// job reaches them. It is not (and never was) in SETTLED, so nothing treats it
// as paid; this job moves every PROCESSING row out of that state.

export async function reconcileLegacyPayments(now = new Date(), limit = 25, deadline = Infinity) {
  const summary = { checked: 0, verifiedPaid: 0, toPaymentFailed: 0, actionRequired: 0, skipped: 0, migrationPending: false, remaining: false, errors: [] as string[] };
  let rows: { bookingId: string; status: string }[];
  try {
    rows = await prisma.payment.findMany({
      where: {
        OR: [
          { status: PS.PROCESSING },
          { status: PS.PAID, reconciledAt: null },
        ],
      },
      select: { bookingId: true, status: true },
      orderBy: { createdAt: 'asc' },
      take: Math.max(1, Math.min(limit, 200)),
    });
  } catch (err) {
    if (isColumnError(err)) { summary.migrationPending = true; return summary; }
    throw err;
  }

  for (const row of rows) {
    if (outOfTime(deadline)) { summary.remaining = true; break; }
    summary.checked++;
    try {
      const loaded = await loadBooking(row.bookingId);
      if (loaded.ok === false) { summary.errors.push(`${row.bookingId}: ${loaded.error}`); continue; }
      const out = await reconcileOne(loaded.b, now);
      summary[out]++;
    } catch (err) {
      summary.errors.push(`${row.bookingId}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return summary;
}

async function reconcileOne(b: LifecycleBooking, now: Date): Promise<'verifiedPaid' | 'toPaymentFailed' | 'actionRequired' | 'skipped'> {
  const p = b.payment!;
  const from = p.status; // PAID or PROCESSING — every write below is conditioned on it
  const stamp = () => bestEffortPayment(b.id, { status: PS.PAID }, { reconciledAt: now });

  // 1. Did the recorded final PaymentIntent actually collect the money?
  if (p.stripeChargeId) {
    const r = await sp.retrieveIntent(p.stripeChargeId);
    if (r.ok === false) {
      if (r.kind === 'unknown' || r.kind === 'in_progress') return 'skipped'; // transient — retry tomorrow
      return toActionRequired(b, from, `Final PaymentIntent ${p.stripeChargeId} could not be read: ${r.reason}`);
    }
    const s = sp.snapshotIntent(r.intent);
    if (s.status === 'succeeded') {
      if (from === PS.PROCESSING) {
        const n = await setPayment(b.id, [PS.PROCESSING], { status: PS.PAID, failureReason: null });
        if (n === 0) return 'skipped';
      }
      await stamp();
      return 'verifiedPaid';
    }
    if (s.status === 'processing' || s.status === 'requires_capture') {
      return toActionRequired(b, from, `Legacy final PaymentIntent ${s.id} is ${s.status}; settle it in Stripe.`);
    }
    // requires_payment_method / requires_confirmation / requires_action /
    // canceled: never collected. Cancel the dangling intent (best-effort) so it
    // can't be confirmed later alongside the new payment page.
    if (s.status !== 'canceled') {
      const c = await sp.releaseHold(s.id);
      if (c.ok === true && c.outcome === 'captured') {
        await stamp();
        return 'verifiedPaid';
      }
    }
  }

  // 2. Not collected. What is still owed? computeAmountDue applies the legacy
  // rules (Payment.amount minus what the captured deposit already took). The
  // deposit intent must be known, or we'd overcharge by the deposit.
  let holdId = p.stripeIntentId ?? null;
  if (!holdId && p.stripeSessionId) {
    const sess = await sp.retrieveCheckoutSession(p.stripeSessionId);
    if (sess.ok === false) {
      if (sess.kind === 'unknown' || sess.kind === 'in_progress') return 'skipped';
    } else {
      const pi = sess.session.payment_intent;
      holdId = typeof pi === 'string' ? pi : (pi as any)?.id ?? null;
      if (holdId) {
        await prisma.payment.updateMany({ where: { bookingId: b.id, status: from, stripeIntentId: null }, data: { stripeIntentId: holdId } });
      }
    }
  }
  if (!holdId) {
    return toActionRequired(b, from, 'Legacy payment marked paid, but no deposit or final payment is on record in Stripe; the amount owed cannot be determined.');
  }
  const due = await computeAmountDue(b, { holdIntentOverride: holdId });
  if (due.ok === false) {
    if (due.transient) return 'skipped';
    return toActionRequired(b, from, `Amount owed could not be determined: ${due.reason}`);
  }
  if (due.amountCents === 0) {
    if (from === PS.PROCESSING) {
      const n = await setPayment(b.id, [PS.PROCESSING], { status: PS.PAID, failureReason: null });
      if (n === 0) return 'skipped';
    }
    await stamp();
    return 'verifiedPaid';
  }
  if (b.status !== 'COMPLETED') {
    return toActionRequired(b, from, `Legacy payment is ${from} but the booking is ${b.status}; ${eur(fromCents(due.amountCents))} appears unpaid.`);
  }

  const reason = `The remaining balance (${eur(fromCents(due.amountCents))}) for this completed job was never collected (legacy payment flow). Please pay it on the Stripe payment page.`;
  const n = await setPayment(b.id, [from], {
    status: PS.PAYMENT_FAILED, stripeChargeId: null, stripeSessionId: null, failureReason: reason.slice(0, 500),
  });
  if (n === 0) return 'skipped'; // changed meanwhile — next run re-evaluates
  await bestEffortPayment(b.id, { status: PS.PAYMENT_FAILED }, {
    paymentFailedAt: now, paymentRemindersSent: 0, lastPaymentReminderAt: now, paymentEscalatedAt: null,
  });
  await notify(b.customer?.userId, 'payment', 'Action needed: complete your payment',
    `The remaining balance of ${eur(fromCents(due.amountCents))} for your completed job was never collected. Please pay securely via Stripe.`,
    payHref(b.id));
  return 'toPaymentFailed';
}

async function toActionRequired(b: LifecycleBooking, from: string, reason: string): Promise<'actionRequired' | 'skipped'> {
  const n = await setPayment(b.id, [from], { status: PS.ACTION_REQUIRED, failureReason: reason.slice(0, 500) });
  if (n === 0) return 'skipped';
  await openTicket({ bookingId: b.id, subject: 'Legacy payment needs review', detail: reason });
  return 'actionRequired';
}

// ── PAYMENT_FAILED follow-up ───────────────────────────────────────────────
// The failure notice is day 0. The daily cron then reminds the customer at
// most once per day (20h spacing absorbs cron jitter) for up to 7 days; after
// 7 days unpaid it opens ONE AdminTicket and tells the provider the team is
// following up. Every step is claimed with a conditional update first.

const REMINDER_DAYS = 7;
const REMINDER_SPACING_MS = 20 * HOUR;

export async function remindFailedPayments(now = new Date(), limit = 50, deadline = Infinity) {
  const summary = { due: 0, reminded: 0, escalated: 0, migrationPending: false, remaining: false, errors: [] as string[] };
  type Row = {
    bookingId: string; amount: number; paymentFailedAt: Date | null; paymentRemindersSent: number;
    lastPaymentReminderAt: Date | null; paymentEscalatedAt: Date | null;
    booking: { status: BookingStatus; customer: { userId: string }; provider: { userId: string } };
  };
  let rows: Row[];
  try {
    rows = await prisma.payment.findMany({
      where: { status: PS.PAYMENT_FAILED, paymentEscalatedAt: null, booking: { is: { status: 'COMPLETED' } } },
      select: {
        bookingId: true, amount: true, paymentFailedAt: true, paymentRemindersSent: true,
        lastPaymentReminderAt: true, paymentEscalatedAt: true,
        booking: { select: { status: true, customer: { select: { userId: true } }, provider: { select: { userId: true } } } },
      },
      orderBy: { createdAt: 'asc' },
      take: limit,
    });
  } catch (err) {
    if (isColumnError(err)) { summary.migrationPending = true; return summary; }
    throw err;
  }
  summary.due = rows.length;
  const spacedBefore = new Date(now.getTime() - REMINDER_SPACING_MS);

  for (const r of rows) {
    if (outOfTime(deadline)) { summary.remaining = true; break; }
    try {
      // Rows that failed before this job existed: start their clock today.
      if (!r.paymentFailedAt) {
        const n = await prisma.payment.updateMany({
          where: { bookingId: r.bookingId, status: PS.PAYMENT_FAILED, paymentFailedAt: null },
          data: { paymentFailedAt: now },
        });
        if (n.count === 0) continue;
        r.paymentFailedAt = now;
      }
      const ageMs = now.getTime() - r.paymentFailedAt.getTime();

      if (ageMs >= REMINDER_DAYS * 24 * HOUR) {
        const n = await prisma.payment.updateMany({
          where: { bookingId: r.bookingId, status: PS.PAYMENT_FAILED, paymentEscalatedAt: null },
          data: { paymentEscalatedAt: now },
        });
        if (n.count === 0) continue;
        await openTicket({
          bookingId: r.bookingId,
          subject: 'Customer has not paid for 7 days',
          detail: `Completed job; payment failed on ${r.paymentFailedAt.toISOString()} and is still unpaid after ${r.paymentRemindersSent} reminder(s). Follow up with the customer.`,
        });
        await notify(r.booking.provider.userId, 'payment', 'We are following up on your payment',
          "The customer hasn't completed payment for this job yet. Aladdin's team is following up with them; you'll be notified when it goes through.",
          providerHref(r.bookingId));
        summary.escalated++;
        continue;
      }

      if (r.paymentRemindersSent >= REMINDER_DAYS) continue;
      if (r.lastPaymentReminderAt && r.lastPaymentReminderAt > spacedBefore) continue;
      const n = await prisma.payment.updateMany({
        where: {
          bookingId: r.bookingId,
          status: PS.PAYMENT_FAILED,
          paymentRemindersSent: r.paymentRemindersSent,
          OR: [{ lastPaymentReminderAt: null }, { lastPaymentReminderAt: { lte: spacedBefore } }],
        },
        data: { paymentRemindersSent: { increment: 1 }, lastPaymentReminderAt: now },
      });
      if (n.count === 0) continue;
      await notify(r.booking.customer.userId, 'payment', 'Reminder: payment due for your completed job',
        `Your payment for a completed job is still outstanding. Please pay securely via Stripe.`,
        payHref(r.bookingId));
      summary.reminded++;
    } catch (err) {
      summary.errors.push(`${r.bookingId}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return summary;
}

// ───────────────────────────────────────────────────────────────────────────
// Webhook handlers (app/api/payments/webhook) — all idempotent
// ───────────────────────────────────────────────────────────────────────────

async function bookingIdForIntent(intentId: string): Promise<string | null> {
  const r = await sp.retrieveIntent(intentId);
  if (r.ok === false) return null;
  return (r.intent.metadata as any)?.bookingId ?? null;
}

/** checkout.session.completed */
export async function onCheckoutCompleted(session: any): Promise<void> {
  const bookingId: string | undefined = session?.metadata?.bookingId;
  if (!bookingId) return;
  // Sessions created before 20261227 carry no kind: they are legacy deposit
  // checkouts and are treated as holds (settlement detects the capture).
  const kind: string = session?.metadata?.kind ?? 'hold';
  const intentId: string | null = typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id ?? null;
  if (!intentId) return;

  if (kind === 'final') {
    if (session.payment_status === 'paid') await onFinalPaymentSucceeded(bookingId, intentId);
    return;
  }

  const read = await sp.retrieveIntent(intentId);
  if (read.ok === false) throw new Error(`could not read hold intent ${intentId}: ${read.reason}`); // → 500, Stripe retries
  const snap = sp.snapshotIntent(read.intent);
  if (snap.status !== 'requires_capture' && snap.status !== 'succeeded') {
    console.warn(`[lifecycle] hold checkout for ${bookingId} completed with intent status ${snap.status}; ignoring`);
    return;
  }

  const loaded = await loadBooking(bookingId);
  if (loaded.ok === false) {
    if (loaded.status === 404) return;
    throw new Error(loaded.error);
  }
  const b = loaded.b;
  const p = b.payment;
  if (p?.stripeIntentId === intentId && p.status !== PS.PENDING) return; // replay

  if (b.status === 'CANCELED' || !p || p.status !== PS.PENDING) {
    // Stray hold: booking canceled meanwhile, or a second session got paid.
    const rel = await sp.releaseHold(intentId);
    if (rel.ok === false || rel.outcome === 'captured') {
      await openTicket({
        bookingId,
        subject: 'Stray card hold/payment needs refund',
        detail: `Checkout ${session.id} completed (intent ${intentId}) but the booking is ${b.status} / payment ${p?.status ?? 'missing'}. ${rel.ok === false ? `Release failed: ${rel.reason}` : 'Intent was captured — refund it in Stripe.'}`,
      });
    }
    return;
  }

  const customerId = (typeof session.customer === 'string' ? session.customer : session.customer?.id) ?? snap.customerId;
  const count = await setPayment(bookingId, [PS.PENDING], {
    status: PS.DEPOSIT_HELD,
    stripeIntentId: intentId,
    stripeSessionId: session.id,
    stripePaymentMethodId: snap.paymentMethodId,
    holdAuthorizedAt: new Date(),
    holdExpiredAt: null,
    failureReason: null,
  });
  if (count === 0) return; // concurrent delivery won
  await saveCustomerId(b.customer.id, customerId);

  // Unlock chat + milestone chip (existing behaviour). Best-effort.
  const requestId = b.quote?.requestId;
  if (requestId) {
    await prisma.chatThread.updateMany({ where: { requestId }, data: { isLocked: false } }).catch(() => {});
    const threadId = await findThreadForRequest(requestId, b.customer?.userId, b.provider?.userId);
    await writeStructuredMessage(threadId, b.customer?.userId, 'system', { event: 'deposit_paid', bookingId }, {
      structured: '[system] deposit_paid',
      plain: 'Booking secured — messaging unlocked',
    });
  }
  const holdEur = fromCents(snap.amount);
  await notify(b.provider?.userId, 'payment', 'Booking confirmed!',
    `${b.customer?.user?.name ?? 'The customer'} secured the booking with a card hold. Your job is confirmed.`, providerHref(bookingId));
  await notify(b.customer?.userId, 'payment', 'Booking secured',
    `We placed a temporary hold of ${eur(holdEur)} on your card. You're charged the full amount (price + ${PCT} service fee) only after the job is confirmed complete. You can now message your pro.`,
    customerHref(bookingId));
}

/**
 * Final payment succeeded (off-session PI or hosted checkout).
 * The captured amount (net of refunds) is compared with what is due
 * (computeAmountDue, which already subtracts any OTHER recorded charge):
 *   equal    → PAID, hold released.
 *   more     → the excess is refunded automatically (reverse transfer +
 *              application fee, deterministic key), the row records what
 *              Stripe shows (PARTIAL_REFUND, refundedAmount = excess), ticket.
 *   less     → ACTION_REQUIRED (charge recorded) + ticket; never PAID.
 * A final payment that isn't owed at all — the booking is already settled /
 * canceled / refunded, or a DIFFERENT final payment already covered it — is a
 * duplicate: refunded in full (deterministic key) + ticket. The recorded
 * stripeChargeId is never replaced by another succeeded intent.
 * Throws on a transient Stripe read failure so the webhook returns 500 and
 * Stripe retries.
 */
export async function onFinalPaymentSucceeded(bookingId: string, intentId: string): Promise<void> {
  const loaded = await loadBooking(bookingId);
  if (loaded.ok === false) {
    if (loaded.status === 404) return;
    throw new Error(loaded.error);
  }
  const b = loaded.b;
  const p = b.payment;
  if (!p) return;
  if (p.stripeChargeId === intentId && SETTLED_PAYMENT_STATUSES.includes(p.status)) return; // replay
  const read = await sp.retrieveIntent(intentId);
  if (read.ok === false) throw new Error(`could not read final intent ${intentId}: ${read.reason}`);
  const snap = sp.snapshotIntent(read.intent);
  if (snap.status !== 'succeeded') {
    console.warn(`[lifecycle] final intent ${intentId} for ${bookingId} is ${snap.status}; not recording a payment`);
    return;
  }
  const paidCents = snap.refundableCents; // net of anything already refunded on it (makes retries idempotent)

  // Is a DIFFERENT final payment already recorded and collected?
  let otherCollected = false;
  if (p.stripeChargeId && p.stripeChargeId !== intentId && p.status !== PS.CANCELLATION_FEE) {
    const other = await sp.retrieveIntent(p.stripeChargeId);
    if (other.ok === false) throw new Error(`could not read recorded final intent ${p.stripeChargeId}: ${other.reason}`);
    if (other.intent.status === 'succeeded') otherCollected = true;
    else {
      await prisma.payment.updateMany({ where: { bookingId, stripeChargeId: p.stripeChargeId, status: { in: PAYABLE_FROM } }, data: { stripeChargeId: null } });
      p.stripeChargeId = null;
    }
  }

  if (!PAYABLE_FROM.includes(p.status) || otherCollected) {
    let owedNothing = !PAYABLE_FROM.includes(p.status);
    if (!owedNothing) {
      const dueNow = await computeAmountDue(b, { excludeFinalId: intentId });
      if (dueNow.ok === false) {
        if (dueNow.transient) throw new Error(dueNow.reason);
      } else owedNothing = dueNow.amountCents === 0;
    }
    if (owedNothing && paidCents > 0) {
      const ref = await retryIfInProgress(() => sp.refund({
        intentId, amountCents: paidCents, bookingId, op: `duplicate-${intentId}`,
        idempotencyKey: `duplicate-${intentId}-${paidCents}`,
      }));
      if (ref.ok === false && sp.isInProgress(ref)) throw new Error(IN_PROGRESS_MSG);
      await openTicket({
        bookingId,
        subject: ref.ok === true ? 'Duplicate final payment refunded' : 'Duplicate final payment — refund failed',
        detail: `Final payment ${intentId} (${eur(fromCents(paidCents))}) succeeded while the payment is ${p.status} (recorded final: ${p.stripeChargeId ?? 'none'}). ${ref.ok === true ? `Refunded automatically (refund ${ref.refundId}).` : `Automatic refund failed: ${ref.reason}. Refund it in Stripe.`}`,
      });
      if (ref.ok) {
        await notify(b.customer?.userId, 'payment', 'Duplicate payment refunded',
          `You were charged twice for this job; the extra ${eur(fromCents(paidCents))} is being refunded to your card.`, customerHref(bookingId));
      }
      return;
    }
    if (paidCents > 0) {
      await openTicket({
        bookingId,
        subject: 'Second final payment needs review',
        detail: `Final payment ${intentId} (${eur(fromCents(paidCents))}) succeeded while another final payment (${p.stripeChargeId}) is already recorded but does not cover the amount due. Reconcile in Stripe.`,
      });
    }
    return;
  }

  const due = await computeAmountDue(b, { excludeFinalId: intentId });
  const recordCharge = (status: string, reason: string) => prisma.payment.updateMany({
    where: { bookingId, status: { in: PAYABLE_FROM }, OR: [{ stripeChargeId: null }, { stripeChargeId: intentId }] },
    data: { status, stripeChargeId: intentId, failureReason: reason.slice(0, 500) },
  }).then(r => r.count);

  if (due.ok === false) {
    if (due.transient) throw new Error(due.reason);
    const reason = `Final payment ${intentId} received (${eur(fromCents(paidCents))}) but the amount due is unknown: ${due.reason}`;
    if (await recordCharge(PS.ACTION_REQUIRED, reason) > 0) {
      await openTicket({ bookingId, subject: 'Final payment received but amount due unknown', detail: reason });
    }
    return;
  }
  const holdToRelease = p.stripeIntentId && p.stripeIntentId !== intentId && due.holdStatus === 'requires_capture' ? p.stripeIntentId : null;

  if (paidCents < due.amountCents) {
    const reason = `Final payment ${intentId} captured ${eur(fromCents(paidCents))} but ${eur(fromCents(due.amountCents))} is due (short ${eur(fromCents(due.amountCents - paidCents))}). Collect the difference or adjust the booking.`;
    if (await recordCharge(PS.ACTION_REQUIRED, reason) > 0) {
      await openTicket({ bookingId, subject: 'Final payment short of the amount due', detail: reason });
    }
    return;
  }

  if (paidCents > due.amountCents) {
    const excess = paidCents - due.amountCents;
    const ref = await retryIfInProgress(() => sp.refund({
      intentId, amountCents: excess, bookingId, op: `overpay-${intentId}`,
      idempotencyKey: `overpay-${intentId}-${excess}`,
    }));
    if (ref.ok === false) {
      if (sp.isInProgress(ref)) throw new Error(IN_PROGRESS_MSG); // webhook retries
      const reason = `Final payment ${intentId} captured ${eur(fromCents(paidCents))} but only ${eur(fromCents(due.amountCents))} was due; refunding the ${eur(fromCents(excess))} excess failed: ${ref.reason}. Refund it in Stripe.`;
      if (await recordCharge(PS.ACTION_REQUIRED, reason) > 0) await openTicket({ bookingId, subject: 'Overpayment refund failed', detail: reason });
      return;
    }
    const m = await markPaid(b, intentId, due.amountCents, due.applicationFeeCents);
    if (m.result === 'conflict') {
      await writeConflict(b, `Final payment ${intentId} succeeded (excess ${eur(fromCents(excess))} refunded)`, m.status, SYSTEM_ACTOR);
      return;
    }
    // Record what Stripe now shows (PARTIAL_REFUND, refundedAmount = excess).
    await syncRefundState(b, REFUND_SYNC_FROM, SYSTEM_ACTOR);
    await openTicket({
      bookingId,
      subject: 'Overpayment refunded automatically',
      detail: `Final payment ${intentId} captured ${eur(fromCents(paidCents))}; ${eur(fromCents(due.amountCents))} was due. The ${eur(fromCents(excess))} excess was refunded (refund ${ref.refundId}). Check why the payment page charged a stale amount.`,
    });
    if (holdToRelease) await releaseHoldAfterPayment(b, holdToRelease, SYSTEM_ACTOR);
    return;
  }

  const m = await markPaid(b, intentId, paidCents, snap.applicationFeeCents);
  if (m.result === 'conflict') {
    await writeConflict(b, `Final payment ${intentId} succeeded`, m.status, SYSTEM_ACTOR);
    return;
  }
  if (holdToRelease) await releaseHoldAfterPayment(b, holdToRelease, SYSTEM_ACTOR);
}

/** payment_intent.payment_failed */
export async function onPaymentIntentFailed(intent: any): Promise<void> {
  const bookingId: string | undefined = intent?.metadata?.bookingId;
  if (!bookingId) return;
  const kind: string = intent?.metadata?.kind ?? 'hold';
  const loaded = await loadBooking(bookingId);
  if (loaded.ok === false) {
    if (loaded.status === 404) return;
    throw new Error(loaded.error);
  }
  const b = loaded.b;
  const reason = String(intent?.last_payment_error?.message ?? 'The card was declined.');
  if (kind === 'final') {
    if (b.status !== 'COMPLETED') return;
    const p = b.payment;
    // A late failure event must not undo a collected payment: ignore it when
    // it is about the recorded charge, or when any recorded charge succeeded
    // (markPaymentFailed additionally requires stripeChargeId to be empty).
    if (!p || p.stripeChargeId === intent?.id) return;
    if (p.stripeChargeId) {
      const rec = await sp.retrieveIntent(p.stripeChargeId);
      if (rec.ok === false) throw new Error(`could not read recorded final intent ${p.stripeChargeId}: ${rec.reason}`);
      if (rec.intent.status === 'succeeded') return;
    }
    await markPaymentFailed(b, reason, Number(intent?.amount ?? toCents(p.amount ?? 0)));
    return;
  }
  if (kind === 'hold' && b.payment?.status === PS.PENDING) {
    await notify(b.customer?.userId, 'payment', 'Card authorisation failed',
      `We couldn't place the hold on your card (${reason}). Please try again to secure your booking.`, customerHref(bookingId));
  }
}

/** payment_intent.canceled — record lapsed authorisations. */
export async function onPaymentIntentCanceled(intent: any): Promise<void> {
  if ((intent?.metadata?.kind ?? 'hold') !== 'hold') return;
  if (intent?.cancellation_reason !== 'automatic') return;
  await prisma.payment.updateMany({
    where: { stripeIntentId: intent.id, holdExpiredAt: null },
    data: { holdExpiredAt: new Date() },
  });
}

/** charge.refunded — sync refundedAmount/status with Stripe (also dashboard refunds). */
export async function onChargeRefunded(charge: any): Promise<void> {
  const intentId: string | null = typeof charge?.payment_intent === 'string' ? charge.payment_intent : charge?.payment_intent?.id ?? null;
  if (!intentId) return;
  const row = await prisma.payment.findFirst({
    where: { OR: [{ stripeChargeId: intentId }, { stripeIntentId: intentId }] },
    select: { bookingId: true },
  });
  const bookingId = row?.bookingId ?? (await bookingIdForIntent(intentId));
  if (!bookingId) return;
  const loaded = await loadBooking(bookingId);
  if (loaded.ok === false) { if (loaded.status === 404) return; throw new Error(loaded.error); }
  const p = loaded.b.payment;
  if (!p) return;
  const st = await capturedState(p);
  if (st.ok === false) throw new Error(st.reason);
  if (st.s.capturedCents <= 0 || st.s.refundedCents <= 0) return;
  const status = st.s.refundedCents >= st.s.capturedCents ? PS.REFUNDED : PS.PARTIAL_REFUND;
  await setPayment(bookingId, [PS.PAID, PS.CANCELLATION_FEE, PS.PARTIAL_REFUND, PS.REFUNDED, PS.ACTION_REQUIRED], {
    status,
    refundedAmount: fromCents(st.s.refundedCents),
  });
}

/** charge.dispute.created — card chargeback: tell admins. */
export async function onChargeDisputeCreated(dispute: any): Promise<void> {
  const intentId: string | null = typeof dispute?.payment_intent === 'string' ? dispute.payment_intent : dispute?.payment_intent?.id ?? null;
  const bookingId = intentId ? await bookingIdForIntent(intentId) : null;
  await openTicket({
    bookingId: bookingId ?? 'unknown',
    subject: 'Card chargeback opened',
    detail: `Stripe dispute ${dispute?.id} on intent ${intentId ?? '?'}: ${eur(fromCents(Number(dispute?.amount ?? 0)))}, reason "${dispute?.reason ?? 'unknown'}". Respond in the Stripe dashboard before the evidence deadline.`,
  });
}

// ───────────────────────────────────────────────────────────────────────────
// Read model for API responses
// ───────────────────────────────────────────────────────────────────────────

/**
 * Was this payment secured under the pre-20261227 flow (an AUTOMATIC-capture
 * 20% deposit, money already taken)? computeAmountDue decides this from Stripe
 * (the recorded intent is 'succeeded' before completion); read models can't
 * call Stripe per row, so they use the DB marker that separates the two flows
 * one-to-one: a new-flow hold is only ever recorded by the webhook / re-auth,
 * which always stamp holdAuthorizedAt, while legacy deposits were recorded
 * without it. A row that never got past PENDING has no intent and is not legacy
 * (a legacy PENDING row is moved to the new terms at checkout).
 * `hasLifecycleColumns: false` = DB without 20261227 → every secured row is legacy.
 */
export function isLegacyDepositPayment(
  p: { status?: string | null; stripeIntentId?: string | null; holdAuthorizedAt?: Date | string | null } | null | undefined,
  hasLifecycleColumns = true,
): boolean {
  if (!p || !p.status || p.status === PS.PENDING) return false;
  if (!hasLifecycleColumns) return true; // only the old flow could have secured it
  return !!p.stripeIntentId && !p.holdAuthorizedAt;
}

/** Compact booking + payment summary returned by PATCH /api/bookings. */
export async function bookingSummary(bookingId: string) {
  const loaded = await loadBooking(bookingId).catch(() => null);
  if (!loaded || loaded.ok === false) return null;
  const b = loaded.b;
  const p = b.payment;
  return {
    id: b.id,
    status: b.status,
    providerId: b.provider?.id,
    customerId: b.customer?.id,
    totalAmount: b.totalAmount,
    depositAmount: b.depositAmount,
    scheduledAt: b.scheduledAt,
    quoteId: b.quoteId,
    createdAt: b.createdAt,
    canceledAt: b.canceledAt,
    canceledBy: b.canceledBy,
    completionRequestedAt: b.completionRequestedAt,
    completionPhotos: b.completionPhotos ?? [],
    completedAt: b.completedAt,
    autoConfirmed: b.autoConfirmed,
    proposedAmount: b.proposedAmount,
    proposedReason: b.proposedReason,
    openDispute: b.disputes?.[0] ?? null,
    payment: p
      ? {
          status: p.status,
          amount: p.amount,
          platformFee: p.platformFee,
          depositAmount: p.depositAmount,
          refundedAmount: p.refundedAmount,
          failureReason: p.failureReason,
          legacyDeposit: isLegacyDepositPayment(p),
        }
      : null,
  };
}
