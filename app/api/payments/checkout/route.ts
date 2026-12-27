import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { startCheckout } from '@/lib/booking-lifecycle';

export const dynamic = 'force-dynamic';

// POST /api/payments/checkout — customer only, ownership checked in the
// lifecycle module.
//
// Body:     { bookingId: string }
// Response: 200 { url: string, kind: 'hold' | 'final', sessionId: string }
//           4xx/5xx { error: string, code: string }
//
// kind 'hold'  — Payment PENDING: Stripe Checkout that AUTHORISES (does not
//                charge) holdAmount(price) = 15% of the price and saves the
//                card. Confirmed by the webhook → Payment DEPOSIT_HELD.
// kind 'final' — Payment PAYMENT_FAILED (the off-session completion charge was
//                declined, or a legacy booking has no saved card): Stripe
//                Checkout for the amount still due. Webhook → Payment PAID.
// An open session for the same amount is reused, so double clicks never
// create two holds.
export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if ((session.user as any).role !== 'CUSTOMER') {
    return NextResponse.json({ error: 'Only the customer can pay for a booking.' }, { status: 403 });
  }

  const body = await request.json().catch(() => ({} as any));
  const bookingId = typeof body?.bookingId === 'string' ? body.bookingId : '';
  if (!bookingId) return NextResponse.json({ error: 'bookingId required', code: 'BAD_REQUEST' }, { status: 400 });

  const origin = request.headers.get('origin') ?? process.env.NEXTAUTH_URL ?? new URL(request.url).origin;

  try {
    const r = await startCheckout(bookingId, { userId: (session.user as any).id, role: 'CUSTOMER' }, origin);
    if (r.ok === false) return NextResponse.json({ error: r.error, code: r.code }, { status: r.status });
    return NextResponse.json({ url: r.url, kind: r.kind, sessionId: r.sessionId });
  } catch (err) {
    console.error('[payments/checkout] unhandled:', err);
    return NextResponse.json({ error: 'Something went wrong on our side. Please try again.', code: 'INTERNAL' }, { status: 500 });
  }
}
