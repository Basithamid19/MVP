import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { cancelBooking, messageFields } from '@/lib/booking-lifecycle';

export const dynamic = 'force-dynamic';

// POST /api/payments/cancel — customer, provider (own booking) or admin.
// Thin wrapper over lib/booking-lifecycle.ts cancelBooking (the same logic
// PATCH /api/bookings uses for { action: 'cancel' } / { status: 'CANCELED' }).
//
// Body:     { bookingId: string }
// Response: 200 { canceled: true, refundStatus: <Payment.status>, isWithin24h,
//                 canceledBy, message, messageCode, messageParams?, warning?, warningCode? }
//           4xx/5xx { error, code }
//
// Rules (SCHEDULED only — an IN_PROGRESS job must go through a dispute):
//   customer ≥ 24h before → hold released (RELEASED)
//   customer  < 24h before → hold captured as compensation for the pro (CANCELLATION_FEE)
//   provider / admin, any time → hold released (RELEASED)
//   no hold yet (PENDING) → booking canceled, open checkout expired
// A Stripe failure still cancels the booking; the payment becomes
// ACTION_REQUIRED, an AdminTicket is created, and `warning` says so.
export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json().catch(() => ({} as any));
  const bookingId = typeof body?.bookingId === 'string' ? body.bookingId : '';
  if (!bookingId) return NextResponse.json({ error: 'bookingId required', code: 'BAD_REQUEST' }, { status: 400 });

  try {
    const r = await cancelBooking(bookingId, { userId: (session.user as any).id, role: (session.user as any).role });
    if (r.ok === false) return NextResponse.json({ error: r.error, code: r.code }, { status: r.status });
    return NextResponse.json({
      canceled: true,
      refundStatus: r.paymentStatus ?? null,
      isWithin24h: (r.data as any)?.isWithin24h ?? false,
      canceledBy: (r.data as any)?.canceledBy ?? null,
      ...messageFields(r),
    });
  } catch (err) {
    console.error('[payments/cancel] unhandled:', err);
    return NextResponse.json({ error: 'Something went wrong on our side. Please try again.', code: 'INTERNAL' }, { status: 500 });
  }
}
