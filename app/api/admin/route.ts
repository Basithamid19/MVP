import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { auth } from '@/lib/auth';
import { createNotification } from '@/lib/notifications';
import { withPublicImages } from '@/lib/safe-image';
import { isColumnError } from '@/lib/prisma-errors';
import { recomputeProviderRating } from '@/lib/reviews';
import {
  adminCaptureHoldFee,
  adminRefund,
  confirmCompletion,
  reconcileLegacyPayments,
  settleFinalCharge,
  messageFields,
  type LifecycleResult,
} from '@/lib/booking-lifecycle';

export const dynamic = 'force-dynamic';

async function requireAdmin() {
  const session = await auth();
  if (!session || !session.user || (session.user as any).role !== 'ADMIN') return null;
  return session;
}

// Admin may see emails, but the password hash must never leave the DB layer —
// use this instead of `user: true` anywhere a User relation is serialized.
// Every section response is passed through withPublicImages before it ships:
// admin lists are unpaginated, so legacy base64 data-URL avatars added tens of
// KB per row (lib/safe-image.ts). The UI falls back to avatarUrl(name).
const ADMIN_USER_SELECT = {
  select: { id: true, name: true, email: true, image: true, role: true, createdAt: true },
} as const;

// Explicit CustomerProfile / Booking / Payment selects: implicit full-row reads
// would also ask for the 20261227 columns and 500 on a DB behind on migrations.
const ADMIN_CUSTOMER_SELECT = {
  select: { id: true, userId: true, address: true, phone: true, user: ADMIN_USER_SELECT },
} as const;
const BOOKING_BASE = {
  id: true, customerId: true, providerId: true, quoteId: true, status: true,
  scheduledAt: true, totalAmount: true, depositAmount: true, canceledAt: true, createdAt: true,
} as const;

// Map a lifecycle result onto the admin PATCH response.
function lifecycleResponse(r: LifecycleResult) {
  if (r.ok === false) return NextResponse.json({ error: r.error, code: r.code }, { status: r.status });
  return NextResponse.json({
    id: r.bookingId,
    bookingId: r.bookingId,
    ...messageFields(r),
    paymentStatus: r.paymentStatus ?? null,
    ...(typeof r.data?.requestId === 'string' ? { requestId: r.data.requestId } : {}),
  });
}

export async function GET(request: Request) {
  const session = await requireAdmin();
  if (!session) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const { searchParams } = new URL(request.url);
  const section = searchParams.get('section') || 'overview';

  try {

  if (section === 'overview') {
    const [
      pendingVerifications,
      totalRequests,
      totalBookings,
      completedBookings,
      canceledBookings,
      totalProviders,
      totalUsers,
      totalReviews,
      gmvResult,
    ] = await Promise.all([
      prisma.providerVerification.findMany({
        where: { status: 'PENDING' },
        select: {
          id: true,
          providerProfileId: true,
          docType: true,
          docUrl: true,
          status: true,
          createdAt: true,
          provider: { include: { user: ADMIN_USER_SELECT } },
        },
      }),
      prisma.serviceRequest.count(),
      prisma.booking.count(),
      prisma.booking.count({ where: { status: 'COMPLETED' } }),
      prisma.booking.count({ where: { status: 'CANCELED' } }),
      prisma.providerProfile.count(),
      prisma.user.count(),
      prisma.review.count(),
      prisma.booking.aggregate({ where: { status: 'COMPLETED' }, _sum: { totalAmount: true } }),
    ]);

    // Weekly activity — real counts for the last 7 days (was hardcoded mock in
    // the dashboard). Window and bucket keys are computed in UTC end-to-end:
    // mixing server-local midnight with toISOString() keys shifted every
    // bucket a day back on non-UTC servers and silently dropped today's rows.
    const windowStart = new Date();
    windowStart.setUTCHours(0, 0, 0, 0);
    windowStart.setUTCDate(windowStart.getUTCDate() - 6);

    const [recentRequests, recentBookings] = await Promise.all([
      prisma.serviceRequest.findMany({ where: { createdAt: { gte: windowStart } }, select: { createdAt: true } }),
      prisma.booking.findMany({ where: { createdAt: { gte: windowStart } }, select: { createdAt: true } }),
    ]);

    const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const dayKey = (d: Date) => new Date(d).toISOString().slice(0, 10);
    const buckets = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(windowStart);
      d.setUTCDate(windowStart.getUTCDate() + i);
      return { key: dayKey(d), name: DAY_LABELS[d.getUTCDay()], requests: 0, bookings: 0 };
    });
    for (const r of recentRequests) {
      const b = buckets.find((x) => x.key === dayKey(r.createdAt));
      if (b) b.requests++;
    }
    for (const bk of recentBookings) {
      const b = buckets.find((x) => x.key === dayKey(bk.createdAt));
      if (b) b.bookings++;
    }
    const weeklyActivity = buckets.map(({ name, requests, bookings }) => ({ name, requests, bookings }));

    return NextResponse.json({
      pendingVerifications: withPublicImages(pendingVerifications),
      weeklyActivity,
      stats: {
        totalRequests,
        totalBookings,
        completedBookings,
        canceledBookings,
        totalProviders,
        totalUsers,
        totalReviews,
        gmv: gmvResult._sum.totalAmount ?? 0,
        quoteRate: totalRequests > 0 ? Math.round((totalBookings / totalRequests) * 100) : 0,
        conversionRate: totalRequests > 0 ? Math.round((completedBookings / totalRequests) * 100) : 0,
        cancellationRate: totalBookings > 0 ? Math.round((canceledBookings / totalBookings) * 100) : 0,
      },
    });
  }

  if (section === 'providers') {
    const providers = await prisma.providerProfile.findMany({
      include: {
        user: ADMIN_USER_SELECT,
        categories: true,
        // Use select to avoid the missing rejectionReason column
        verifications: {
          select: { id: true, providerProfileId: true, docType: true, docUrl: true, status: true, createdAt: true },
          orderBy: { createdAt: 'desc' },
          take: 3,
        },
        _count: { select: { bookings: true, reviews: true } },
      },
      orderBy: { ratingAvg: 'desc' },
    });
    return NextResponse.json(withPublicImages(providers));
  }

  if (section === 'bookings') {
    const REST = {
      customer: ADMIN_CUSTOMER_SELECT,
      provider: { include: { user: ADMIN_USER_SELECT, categories: true } },
      quote: { include: { request: { include: { category: true } } } },
    } as const;
    const bookings: any[] = await prisma.booking.findMany({
      select: {
        ...BOOKING_BASE, ...REST,
        canceledBy: true, completionRequestedAt: true, completionPhotos: true, completedAt: true,
        proposedAmount: true, proposedReason: true, autoConfirmed: true,
        payment: {
          select: {
            id: true, bookingId: true, amount: true, depositAmount: true, platformFee: true, status: true,
            stripeSessionId: true, stripeIntentId: true, stripeChargeId: true, createdAt: true,
            stripePaymentMethodId: true, holdAuthorizedAt: true, holdExpiredAt: true,
            refundedAmount: true, failureReason: true,
          },
        },
        disputes: {
          where: { status: 'OPEN' },
          select: { id: true, openedByRole: true, reason: true, status: true, createdAt: true },
          take: 1,
        },
      },
      orderBy: { createdAt: 'desc' },
    }).catch(async (err: unknown) => {
      if (!isColumnError(err)) throw err;
      // Pre-20261227 DB: same rows without the lifecycle columns.
      return prisma.booking.findMany({
        select: {
          ...BOOKING_BASE, ...REST,
          payment: {
            select: {
              id: true, bookingId: true, amount: true, depositAmount: true, platformFee: true, status: true,
              stripeSessionId: true, stripeIntentId: true, stripeChargeId: true, createdAt: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      });
    });
    const shaped = bookings.map(({ disputes, ...b }: any) => ({
      ...b,
      openDispute: Array.isArray(disputes) && disputes.length ? disputes[0] : null,
    }));
    return NextResponse.json(withPublicImages(shaped));
  }

  if (section === 'reviews') {
    const reviews = await prisma.review.findMany({
      include: {
        customer: ADMIN_CUSTOMER_SELECT,
        provider: { include: { user: ADMIN_USER_SELECT } },
        booking: { select: BOOKING_BASE },
      },
      orderBy: { createdAt: 'desc' },
    });
    return NextResponse.json(withPublicImages(reviews));
  }

  if (section === 'users') {
    const users = await prisma.user.findMany({
      select: {
        id: true, name: true, email: true, image: true, role: true, createdAt: true,
        customerProfile: { select: { id: true, userId: true, address: true, phone: true } },
        providerProfile: { select: { ratingAvg: true, completedJobs: true, isVerified: true, verificationTier: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    return NextResponse.json(withPublicImages(users));
  }

  if (section === 'categories') {
    const categories = await prisma.serviceCategory.findMany({
      include: { _count: { select: { providers: true, requests: true } } },
      orderBy: { name: 'asc' },
    });
    return NextResponse.json(categories);
  }

  if (section === 'verifications') {
    const verifications = await prisma.providerVerification.findMany({
      select: {
        id: true,
        providerProfileId: true,
        docType: true,
        docUrl: true,
        status: true,
        createdAt: true,
        provider: {
          select: {
            id: true,
            user: { select: { name: true, email: true, image: true } },
            categories: { select: { name: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    // Group by provider
    const grouped = new Map<string, any>();
    for (const doc of verifications) {
      const key = doc.providerProfileId;
      if (!grouped.has(key)) {
        grouped.set(key, {
          providerId: key,
          provider: doc.provider,
          documents: [],
          submittedAt: doc.createdAt,
        });
      }
      grouped.get(key)!.documents.push({
        id: doc.id,
        docType: doc.docType,
        docUrl: doc.docUrl,
        status: doc.status,
        rejectionReason: (doc as any).rejectionReason ?? null,
        createdAt: doc.createdAt,
      });
      // Track earliest submission
      if (new Date(doc.createdAt) < new Date(grouped.get(key)!.submittedAt)) {
        grouped.get(key)!.submittedAt = doc.createdAt;
      }
    }

    return NextResponse.json(withPublicImages(Array.from(grouped.values())));
  }

  if (section === 'tickets') {
    const tickets = await prisma.adminTicket.findMany({
      orderBy: { createdAt: 'desc' },
    });
    return NextResponse.json(tickets);
  }

    return NextResponse.json({ error: 'Unknown section' }, { status: 400 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('[admin GET] error:', message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const session = await requireAdmin();
  if (!session) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const body = await request.json();
  const { action } = body;

  try {

  // Verify provider document
  if (!action || action === 'verify') {
    const { verificationId, status, tier, rejectionReason } = body;
    // Attempt to write rejectionReason; silently skip if the column doesn't
    // exist yet (migration pending). The column is added by migration
    // 20260404000000_add_verification_rejection_reason.
    let verification;
    try {
      verification = await prisma.providerVerification.update({
        where: { id: verificationId },
        data: { status, ...(rejectionReason !== undefined && { rejectionReason }) },
      });
    } catch {
      verification = await prisma.providerVerification.update({
        where: { id: verificationId },
        data: { status },
      });
    }

    const provider = await prisma.providerProfile.findUnique({
      where: { id: verification.providerProfileId },
      select: { userId: true },
    });

    if (status === 'APPROVED') {
      await prisma.providerProfile.update({
        where: { id: verification.providerProfileId },
        data: { isVerified: true, verificationTier: tier || 'TIER1_ID_VERIFIED' },
      });
      if (provider) {
        createNotification({
          userId: provider.userId,
          type: 'status',
          title: 'Verification approved!',
          body: 'Your document has been approved. You now have a verified badge on your profile.',
          href: '/provider/verification',
        });
      }
    } else if (status === 'REJECTED' && provider) {
      createNotification({
        userId: provider.userId,
        type: 'status',
        title: 'Verification update',
        body: rejectionReason
          ? `A document was rejected: ${rejectionReason}`
          : 'A submitted document was not approved. Please resubmit with a clearer image.',
        href: '/provider/verification',
      });
    }

    return NextResponse.json(verification);
  }

  if (action === 'update_provider') {
    const { providerId, isVerified, verificationTier } = body;
    const provider = await prisma.providerProfile.update({
      where: { id: providerId },
      data: { isVerified, ...(verificationTier && { verificationTier }) },
    });
    return NextResponse.json(provider);
  }

  if (action === 'block_review') {
    const review = await prisma.review.update({
      where: { id: body.reviewId },
      data: { isHidden: true },
    });
    // Hidden reviews don't count toward the public rating (lib/reviews.ts).
    await recomputeProviderRating(review.providerId);
    return NextResponse.json(review);
  }

  if (action === 'unblock_review') {
    const review = await prisma.review.update({
      where: { id: body.reviewId },
      data: { isHidden: false },
    });
    await recomputeProviderRating(review.providerId);
    return NextResponse.json(review);
  }

  // ── Money actions — all via lib/booking-lifecycle.ts (real Stripe calls,
  // honest status; nothing is written that Stripe did not confirm).
  //   refund              { bookingId, amount?: EUR }  no amount: release an
  //                        uncaptured hold (canceling an active booking) or refund
  //                        everything captured (reverse transfer + app fee);
  //                        amount: partial refund of captured money.
  //   confirm_completion  { bookingId }  confirm the job (blocked while a dispute
  //                        is open — resolve it via PATCH /api/disputes).
  //   retry_charge        { bookingId }  re-run the final charge for a COMPLETED
  //                        booking whose payment is DEPOSIT_HELD / ACTION_REQUIRED.
  //   capture_hold_fee    { bookingId }  take the hold as a cancellation fee on a
  //                        CANCELED booking (e.g. after a failed automatic capture).
  //   refund requestId: an operation id generated once per refund dialog
  //   (1–100 chars). REQUIRED when `amount` is sent (400 REQUEST_ID_REQUIRED),
  //   so a double submit refunds once; optional for a full refund (which only
  //   ever refunds what is still captured). The response echoes it.
  // Response: { id, bookingId, message, messageCode, messageParams?, paymentStatus, warning?, warningCode?, requestId? } | { error, code }
  //   reconcile_legacy    { limit?: 1–200 }  check legacy PAID / PROCESSING rows
  //                        against Stripe now (same job as the daily cron).
  //                        Response: the job summary.
  if (action === 'reconcile_legacy') {
    const limit = Number.isFinite(Number(body.limit)) ? Math.max(1, Math.min(200, Math.floor(Number(body.limit)))) : 50;
    return NextResponse.json(await reconcileLegacyPayments(new Date(), limit));
  }
  if (action === 'refund' || action === 'confirm_completion' || action === 'retry_charge' || action === 'capture_hold_fee') {
    const bookingId = typeof body.bookingId === 'string' ? body.bookingId : '';
    if (!bookingId) return NextResponse.json({ error: 'bookingId required' }, { status: 400 });
    const actor = { userId: (session.user as any).id, role: 'ADMIN' };
    if (action === 'refund') {
      const amount = body.amount == null || body.amount === '' ? null : Number(body.amount);
      if (amount !== null && !Number.isFinite(amount)) {
        return NextResponse.json({ error: 'amount must be a number' }, { status: 400 });
      }
      const requestId = typeof body.requestId === 'string' ? body.requestId : null;
      return lifecycleResponse(await adminRefund(bookingId, actor, amount, { requestId }));
    }
    if (action === 'confirm_completion') return lifecycleResponse(await confirmCompletion(bookingId, actor));
    if (action === 'retry_charge') return lifecycleResponse(await settleFinalCharge(bookingId, actor));
    return lifecycleResponse(await adminCaptureHoldFee(bookingId, actor));
  }

  if (action === 'create_ticket') {
    const { subject, description, reporterId } = body;
    const ticket = await prisma.adminTicket.create({
      data: { subject, description, reporterId, status: 'OPEN' },
    });
    return NextResponse.json(ticket);
  }

  if (action === 'update_ticket') {
    const ticket = await prisma.adminTicket.update({
      where: { id: body.ticketId },
      data: { status: body.status },
    });
    return NextResponse.json(ticket);
  }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('[admin PATCH] error:', message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
