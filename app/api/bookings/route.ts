import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { auth } from '@/lib/auth';
import { isColumnError } from '@/lib/prisma-errors';
import { feeBreakdown } from '@/lib/fees';
import { withPublicImages } from '@/lib/safe-image';
import { CONFIRMED_PAYMENT_STATUSES } from '@/lib/payment-status';
import {
  approveChange,
  bookingSummary,
  cancelBooking,
  confirmCompletion,
  declineChange,
  isLegacyDepositPayment,
  messageFields,
  markInProgress,
  proposeChange,
  reportNoShow,
  reportProblem,
  requestCompletion,
  sanitizeUrls,
  type Actor,
  type LifecycleResult,
} from '@/lib/booking-lifecycle';

export const dynamic = 'force-dynamic';

// ---------------------------------------------------------------------------
// GET /api/bookings            → caller's bookings (customer or provider list)
// GET /api/bookings?id=<id>    → one booking (customer, provider or admin)
//
// Every booking row carries (20261227 payments lifecycle):
//   canceledAt, canceledBy, completionRequestedAt, completionPhotos[],
//   completedAt, autoConfirmed, proposedAmount, proposedReason,
//   payment { status, amount (customer total owed), platformFee, depositAmount
//             (= card hold), refundedAmount, failureReason, legacyDeposit
//             (true = secured under the old automatic-capture 20% deposit
//             flow; lib/booking-lifecycle.ts isLegacyDepositPayment), … } | null,
//   openDispute { id, openedByRole, reason, status, createdAt } | null,
//   pricing { price, fee, customerTotal, holdAmount, providerNet, platformRevenue }
//             computed from totalAmount via lib/fees (display only — the amount
//             actually owed is payment.amount; legacy rows paid under the old
//             deposit flow keep their original terms).
// On a DB that hasn't run 20261227 the explicit select falls back rung by rung
// (CLAUDE.md migration-safety pattern) and the new fields read as null / [].
//
// PATCH /api/bookings — every booking transition, via lib/booking-lifecycle.ts.
// Body: { bookingId, action, ...params }
//   start               provider/admin   SCHEDULED → IN_PROGRESS (requires DEPOSIT_HELD)
//   request_completion  provider/admin   { photos?: string[] } http(s), max 10
//   confirm_completion  customer/admin   → COMPLETED + full charge
//   report_problem      customer         { reason, description, evidenceUrls? }
//   report_no_show      customer|provider
//   propose_change      provider         { amount, reason }
//   approve_change      customer         { expectedAmount? }
//   decline_change      customer (decline) | provider (withdraw)
//   cancel              customer|provider|admin
// Legacy body { bookingId, status } still works:
//   IN_PROGRESS → start, CANCELED → cancel,
//   COMPLETED   → provider: request_completion; customer/admin: confirm_completion.
// Response 200: { ...booking summary (id, status, totalAmount, … new fields),
//                 payment: {…} | null, openDispute, message, messageCode,
//                 messageParams?, warning?, warningCode?, paymentStatus }
//           4xx/5xx: { error, code }
//
// Privacy: the provider sees the customer's phone and profile address only once
// the booking is secured (payment in CONFIRMED_PAYMENT_STATUSES); the customer
// never receives the provider's Stripe account id or VAT number.
// ---------------------------------------------------------------------------

const SAFE_USER = { select: { id: true, name: true, image: true } } as const;
// Never ship CustomerProfile.stripeCustomerId to the counterparty. phone /
// address are selected for gating and stripped by redactForViewer until the
// booking is secured.
const CUSTOMER_PUBLIC = { select: { id: true, userId: true, address: true, phone: true, user: SAFE_USER } } as const;
// Customer-facing provider fields. Never the whole row (stripeAccountId,
// vatNumber, scheduling internals). stripeOnboarded is a harmless boolean the
// provider's own job page needs.
const PROVIDER_PUBLIC_FIELDS = {
  id: true, userId: true, bio: true, serviceArea: true, languages: true,
  ratingAvg: true, completedJobs: true, isVerified: true,
  verificationTier: true, responseTime: true, companyName: true,
} as const;
const OPEN_DISPUTE = {
  where: { status: 'OPEN' },
  select: { id: true, openedByRole: true, reason: true, status: true, createdAt: true },
  take: 1,
} as const;

const LIFECYCLE_FIELDS = {
  depositAmount: true, canceledAt: true, canceledBy: true, completionRequestedAt: true,
  completionPhotos: true, completedAt: true, proposedAmount: true, proposedReason: true,
  autoConfirmed: true,
} as const;
// stripeIntentId is read only to derive legacyDeposit; normalize() drops it.
const PAYMENT_FULL = {
  select: {
    id: true, bookingId: true, amount: true, depositAmount: true, platformFee: true, status: true,
    refundedAmount: true, failureReason: true, holdAuthorizedAt: true, createdAt: true,
    stripeIntentId: true,
  },
} as const;
const PAYMENT_20260417 = {
  select: { id: true, bookingId: true, amount: true, depositAmount: true, platformFee: true, status: true, createdAt: true },
} as const;
const PAYMENT_INIT = { select: { id: true, bookingId: true, amount: true, status: true, createdAt: true } } as const;
const BASE = {
  id: true, customerId: true, providerId: true, quoteId: true,
  status: true, scheduledAt: true, totalAmount: true, createdAt: true,
} as const;

function looksLikeColumnError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return isColumnError(err) || msg.includes('column') || msg.includes('P2022');
}

/** Try each select in order, falling through only on missing-column errors. */
async function ladder<T>(attempts: (() => Promise<T>)[], fallback: T, tag: string): Promise<T> {
  for (let i = 0; i < attempts.length; i++) {
    try {
      return await attempts[i]();
    } catch (err) {
      if (!looksLikeColumnError(err) || i === attempts.length - 1) {
        console.error(`[bookings GET ${tag}] query failed:`, err);
        return fallback;
      }
      console.warn(`[bookings GET ${tag}] column error, retrying with an older select`);
    }
  }
  return fallback;
}

type Viewer = { userId: string; role: string };

/**
 * Strip what the viewer must not see. A provider (non-admin) gets the
 * customer's phone and profile address only once the booking is secured.
 */
function redactForViewer(b: any, viewer: Viewer) {
  if (!b?.customer || viewer.role === 'ADMIN') return b;
  const isCustomer = b.customer.userId === viewer.userId;
  if (isCustomer) return b;
  const secured = CONFIRMED_PAYMENT_STATUSES.includes(b.payment?.status ?? '');
  if (secured) return b;
  return { ...b, customer: { ...b.customer, phone: null, address: null } };
}

function normalize(b: any, viewer: Viewer) {
  if (!b) return b;
  const { disputes, ...raw } = b;
  const rest = redactForViewer(raw, viewer);
  const hasLifecycleColumns = b.payment ? 'holdAuthorizedAt' in b.payment : true;
  let payment: any = b.payment ?? null;
  if (payment) {
    const { stripeIntentId: _intent, ...pub } = payment;
    payment = {
      ...pub,
      depositAmount: payment.depositAmount ?? null,
      platformFee: payment.platformFee ?? null,
      refundedAmount: payment.refundedAmount ?? null,
      failureReason: payment.failureReason ?? null,
      legacyDeposit: isLegacyDepositPayment(payment, hasLifecycleColumns),
    };
  }
  return {
    ...rest,
    canceledAt: b.canceledAt ?? null,
    canceledBy: b.canceledBy ?? null,
    completionRequestedAt: b.completionRequestedAt ?? null,
    completionPhotos: Array.isArray(b.completionPhotos) ? b.completionPhotos : [],
    completedAt: b.completedAt ?? null,
    autoConfirmed: !!b.autoConfirmed,
    proposedAmount: b.proposedAmount ?? null,
    proposedReason: b.proposedReason ?? null,
    payment,
    openDispute: Array.isArray(disputes) && disputes.length ? disputes[0] : null,
    pricing: typeof b.totalAmount === 'number' ? feeBreakdown(b.totalAmount) : null,
  };
}

export async function GET(request: Request) {
  const session = await auth();
  if (!session || !session.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');
  const role = (session.user as any).role;
  const userId = (session.user as any).id;

  if (id) {
    const QUOTE = { include: { request: { include: { category: true } } } } as const;
    // The full provider include pulls stripeOnboarded (needed by the provider
    // job page); the last rung retries with pre-20260412 provider columns only.
    const PROVIDER_FULL = { select: { ...PROVIDER_PUBLIC_FIELDS, stripeOnboarded: true, user: SAFE_USER, categories: true } } as const;
    const PROVIDER_SAFE = { select: { ...PROVIDER_PUBLIC_FIELDS, user: SAFE_USER, categories: true } } as const;

    const booking: any = await ladder<any>([
      () => prisma.booking.findUnique({
        where: { id },
        select: {
          ...BASE, ...LIFECYCLE_FIELDS,
          customer: CUSTOMER_PUBLIC, provider: PROVIDER_FULL, payment: PAYMENT_FULL,
          disputes: OPEN_DISPUTE, review: true, quote: QUOTE,
        },
      }),
      () => prisma.booking.findUnique({
        where: { id },
        select: { ...BASE, customer: CUSTOMER_PUBLIC, provider: PROVIDER_FULL, payment: PAYMENT_20260417, review: true, quote: QUOTE },
      }),
      () => prisma.booking.findUnique({
        where: { id },
        select: { ...BASE, customer: CUSTOMER_PUBLIC, provider: PROVIDER_SAFE, payment: PAYMENT_INIT, review: true, quote: QUOTE },
      }),
    ], null, 'detail');

    if (!booking) return NextResponse.json(null);

    // Ownership: only the booking's customer, its provider, or an admin may
    // read it. Prevents horizontal enumeration of other users' bookings.
    const isParticipant =
      booking.customer?.userId === userId || booking.provider?.userId === userId;
    if (role !== 'ADMIN' && !isParticipant) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    // Resolve the chat thread for this booking's request + customer + provider
    let chatThread = null;
    if (booking.quote?.requestId && booking.customer?.userId && booking.provider?.userId) {
      try {
        chatThread = await prisma.chatThread.findFirst({
          where: {
            requestId: booking.quote.requestId,
            customerId: booking.customer.userId,
            providerId: booking.provider.userId,
          },
          select: { id: true },
        });
      } catch {
        // Fallback: old participants-based lookup
        chatThread = await prisma.chatThread.findFirst({
          where: {
            requestId: booking.quote.requestId,
            AND: [
              { participants: { some: { id: booking.customer.userId } } },
              { participants: { some: { id: booking.provider.userId } } },
            ],
          },
          select: { id: true },
        }).catch(() => null);
      }
    }

    // Nulls any legacy base64 data-URL avatar on the nested customer.user /
    // provider.user rows before the payload ships (lib/safe-image.ts).
    return NextResponse.json(withPublicImages({ ...normalize(booking, { userId, role }), chatThread }));
  }

  if (role === 'CUSTOMER') {
    const customer = await prisma.customerProfile.findUnique({ where: { userId }, select: { id: true } });
    if (!customer) return NextResponse.json([]);
    const PROVIDER = { select: { ...PROVIDER_PUBLIC_FIELDS, user: SAFE_USER } } as const;
    const bookings = await ladder<any[]>([
      () => prisma.booking.findMany({
        where: { customerId: customer.id },
        select: { ...BASE, ...LIFECYCLE_FIELDS, provider: PROVIDER, review: true, payment: PAYMENT_FULL, disputes: OPEN_DISPUTE },
        orderBy: { scheduledAt: 'desc' },
      }),
      () => prisma.booking.findMany({
        where: { customerId: customer.id },
        select: { ...BASE, provider: PROVIDER, review: true, payment: PAYMENT_INIT },
        orderBy: { scheduledAt: 'desc' },
      }),
      () => prisma.booking.findMany({
        where: { customerId: customer.id },
        select: {
          ...BASE,
          provider: { select: { id: true, userId: true, ratingAvg: true, completedJobs: true, isVerified: true, user: SAFE_USER } },
          review: true, payment: PAYMENT_INIT,
        },
        orderBy: { scheduledAt: 'desc' },
      }),
    ], [], 'customer');
    // One provider avatar per booking row — see lib/safe-image.ts.
    return NextResponse.json(withPublicImages(bookings.map(b => normalize(b, { userId, role }))));
  }

  if (role === 'PROVIDER') {
    const provider = await prisma.providerProfile.findUnique({ where: { userId }, select: { id: true } });
    if (!provider) return NextResponse.json([]);
    const QUOTE = { include: { request: { include: { category: true } } } } as const;
    const bookings = await ladder<any[]>([
      () => prisma.booking.findMany({
        where: { providerId: provider.id },
        select: { ...BASE, ...LIFECYCLE_FIELDS, customer: CUSTOMER_PUBLIC, quote: QUOTE, payment: PAYMENT_FULL, review: true, disputes: OPEN_DISPUTE },
        orderBy: { scheduledAt: 'desc' },
      }),
      // Keep payment.status even on the fallback path — the job pages gate on it.
      () => prisma.booking.findMany({
        where: { providerId: provider.id },
        select: { ...BASE, customer: CUSTOMER_PUBLIC, quote: QUOTE, payment: PAYMENT_INIT, review: true },
        orderBy: { scheduledAt: 'desc' },
      }),
    ], [], 'provider');
    // One customer avatar per booking row — see lib/safe-image.ts.
    return NextResponse.json(withPublicImages(bookings.map(b => normalize(b, { userId, role }))));
  }

  return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
}

const ACTIONS = new Set([
  'start', 'request_completion', 'confirm_completion', 'report_problem', 'report_no_show',
  'propose_change', 'approve_change', 'decline_change', 'cancel',
]);

export async function PATCH(request: Request) {
  const session = await auth();
  if (!session || !session.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const role = (session.user as any).role;
  const actor: Actor = { userId: (session.user as any).id, role };

  const body = await request.json().catch(() => ({} as any));
  const bookingId = typeof body?.bookingId === 'string' ? body.bookingId : '';
  if (!bookingId) return NextResponse.json({ error: 'bookingId required', code: 'BAD_REQUEST' }, { status: 400 });

  let action: string | null = typeof body?.action === 'string' ? body.action : null;
  if (!action && typeof body?.status === 'string') {
    action = body.status === 'IN_PROGRESS' ? 'start'
      : body.status === 'CANCELED' ? 'cancel'
      : body.status === 'COMPLETED' ? (role === 'PROVIDER' ? 'request_completion' : 'confirm_completion')
      : null;
  }
  if (!action || !ACTIONS.has(action)) {
    return NextResponse.json({ error: 'Invalid action', code: 'BAD_REQUEST' }, { status: 400 });
  }

  let result: LifecycleResult;
  try {
    switch (action) {
      case 'start':
        result = await markInProgress(bookingId, actor);
        break;
      case 'request_completion': {
        const photos = sanitizeUrls(body.photos);
        if (photos === null) {
          return NextResponse.json({ error: 'Photos must be up to 10 http(s) links.', code: 'BAD_PHOTOS' }, { status: 400 });
        }
        result = await requestCompletion(bookingId, actor, photos);
        break;
      }
      case 'confirm_completion':
        result = await confirmCompletion(bookingId, actor);
        break;
      case 'report_problem':
        result = await reportProblem(bookingId, actor, {
          reason: body.reason, description: body.description, evidenceUrls: body.evidenceUrls,
        });
        break;
      case 'report_no_show':
        result = await reportNoShow(bookingId, actor);
        break;
      case 'propose_change':
        result = await proposeChange(bookingId, actor, { amount: body.amount, reason: body.reason });
        break;
      case 'approve_change':
        result = await approveChange(bookingId, actor, { expectedAmount: body.expectedAmount });
        break;
      case 'decline_change':
        result = await declineChange(bookingId, actor);
        break;
      case 'cancel':
      default:
        result = await cancelBooking(bookingId, actor);
        break;
    }
  } catch (err) {
    console.error(`[bookings PATCH ${action}] unhandled:`, err);
    return NextResponse.json({ error: 'Something went wrong on our side. Please try again.', code: 'INTERNAL' }, { status: 500 });
  }

  if (result.ok === false) {
    return NextResponse.json({ error: result.error, code: result.code }, { status: result.status });
  }
  const summary = await bookingSummary(bookingId);
  return NextResponse.json({
    ...(summary ?? { id: bookingId }),
    ...messageFields(result),
    paymentStatus: result.paymentStatus ?? summary?.payment?.status ?? null,
    ...(result.data ? { result: result.data } : {}),
  });
}
