import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { auth } from '@/lib/auth';
import { isColumnError } from '@/lib/prisma-errors';
import { messageFields, openDispute, resolveDispute } from '@/lib/booking-lifecycle';

export const dynamic = 'force-dynamic';

// Disputes on a booking (20261227). Money effects live in
// lib/booking-lifecycle.ts — this route only authenticates and parses.
//
// POST  (customer or provider of the booking)
//   Body: { bookingId, reason, description, evidenceUrls?: string[] }  (http(s) only, max 10)
//   200 { disputeId, message, messageCode }  — an OPEN dispute pauses auto-confirmation.
//   409 DISPUTE_ALREADY_OPEN when a dispute is already open (also enforced by a
//   partial unique index), NOT_DISPUTABLE when nothing was paid, TOO_LATE after 14 days.
//
// GET   admin: every dispute (newest first); participant: disputes on own bookings.
//   Query: ?bookingId=<id> (optional), ?status=OPEN|RESOLVED (optional)
//   200 Dispute[] with booking { id, status, totalAmount, scheduledAt,
//       customer { user { id, name } }, provider { user { id, name } },
//       payment { status, amount } }
//
// PATCH (admin only)
//   Body: { disputeId, resolution: 'CHARGE_FULL' | 'PARTIAL_REFUND' | 'FULL_REFUND' | 'CLOSE_NO_ACTION',
//           refundAmount?: number (EUR, PARTIAL_REFUND only), note?: string }
//   CLOSE_NO_ACTION closes the dispute with a note (required, else 400
//   NOTE_REQUIRED) and moves no money; allowed in any payment state, so a
//   dispute can always be closed. FULL_REFUND on money already returned
//   closes as ALREADY_SETTLED; FULL_REFUND / CHARGE_FULL on ACTION_REQUIRED
//   reconcile against Stripe instead of refusing.
//   200 { disputeId, message, messageCode, messageParams?, paymentStatus, warning?, warningCode? }

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const body = await request.json().catch(() => ({} as any));
  const bookingId = typeof body?.bookingId === 'string' ? body.bookingId : '';
  if (!bookingId) return NextResponse.json({ error: 'bookingId required', code: 'BAD_REQUEST' }, { status: 400 });

  try {
    const r = await openDispute(
      bookingId,
      { userId: (session.user as any).id, role: (session.user as any).role },
      { reason: body.reason, description: body.description, evidenceUrls: body.evidenceUrls },
    );
    if (r.ok === false) return NextResponse.json({ error: r.error, code: r.code }, { status: r.status });
    return NextResponse.json({ disputeId: (r.data as any)?.disputeId ?? null, ...messageFields(r) });
  } catch (err) {
    console.error('[disputes POST] unhandled:', err);
    return NextResponse.json({ error: 'Something went wrong on our side. Please try again.', code: 'INTERNAL' }, { status: 500 });
  }
}

export async function GET(request: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const role = (session.user as any).role;
  const userId = (session.user as any).id;
  const { searchParams } = new URL(request.url);
  const bookingId = searchParams.get('bookingId');
  const status = searchParams.get('status');

  const where: any = {
    ...(bookingId ? { bookingId } : {}),
    ...(status === 'OPEN' || status === 'RESOLVED' ? { status } : {}),
  };
  if (role !== 'ADMIN') {
    where.booking = { OR: [{ customer: { userId } }, { provider: { userId } }] };
  }

  try {
    const disputes = await prisma.dispute.findMany({
      where,
      select: {
        id: true, bookingId: true, openedByUserId: true, openedByRole: true, reason: true,
        description: true, evidenceUrls: true, status: true, resolution: true, refundAmount: true,
        resolutionNote: true, resolvedAt: true, createdAt: true,
        booking: {
          select: {
            id: true, status: true, totalAmount: true, scheduledAt: true,
            customer: { select: { user: { select: { id: true, name: true } } } },
            provider: { select: { user: { select: { id: true, name: true } } } },
            payment: { select: { status: true, amount: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    return NextResponse.json(disputes);
  } catch (err) {
    if (isColumnError(err)) return NextResponse.json([]); // table not migrated yet
    console.error('[disputes GET] failed:', err);
    return NextResponse.json({ error: 'Could not load disputes' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const session = await auth();
  if (!session?.user || (session.user as any).role !== 'ADMIN') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  const body = await request.json().catch(() => ({} as any));
  const disputeId = typeof body?.disputeId === 'string' ? body.disputeId : '';
  if (!disputeId) return NextResponse.json({ error: 'disputeId required', code: 'BAD_REQUEST' }, { status: 400 });

  try {
    const r = await resolveDispute(
      disputeId,
      { userId: (session.user as any).id, role: 'ADMIN' },
      { resolution: body.resolution, refundAmount: body.refundAmount, note: body.note },
    );
    if (r.ok === false) return NextResponse.json({ error: r.error, code: r.code }, { status: r.status });
    return NextResponse.json({
      disputeId,
      ...messageFields(r),
      paymentStatus: r.paymentStatus ?? null,
    });
  } catch (err) {
    console.error('[disputes PATCH] unhandled:', err);
    return NextResponse.json({ error: 'Something went wrong on our side. Please try again.', code: 'INTERNAL' }, { status: 500 });
  }
}
