import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { auth } from '@/lib/auth';
import { publicImage } from '@/lib/safe-image';
import { PUBLIC_REVIEW_SELECT, recomputeProviderRating } from '@/lib/reviews';

export const dynamic = 'force-dynamic';

// GET /api/reviews?providerId=… — public list of a provider's VISIBLE reviews.
// Reviews an admin has hidden (isHidden) are never returned to the public;
// an ADMIN caller may pass ?includeHidden=1 to see them too (flagged with
// isHidden so the UI can mark them).
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const providerId = searchParams.get('providerId');
  if (!providerId) return NextResponse.json([]);

  let includeHidden = false;
  if (searchParams.get('includeHidden') === '1') {
    const session = await auth();
    includeHidden = (session?.user as any)?.role === 'ADMIN';
  }

  const reviews = await prisma.review.findMany({
    where: includeHidden ? { providerId } : { providerId, isHidden: false },
    orderBy: { createdAt: 'desc' },
    select: includeHidden ? { ...PUBLIC_REVIEW_SELECT, isHidden: true } : PUBLIC_REVIEW_SELECT,
  });

  // Legacy base64 avatars never leave the server (lib/safe-image.ts).
  const safe = reviews.map((r: any) => ({
    ...r,
    customer: r.customer?.user
      ? { user: { name: r.customer.user.name, image: publicImage(r.customer.user.image) } }
      : null,
  }));
  return NextResponse.json(safe);
}

export async function POST(request: Request) {
  const session = await auth();
  if (!session || !session.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await request.json().catch(() => ({}));
  const { bookingId, comment } = body ?? {};
  const rating = Number.parseInt(String(body?.rating), 10);

  if (typeof bookingId !== 'string' || !bookingId) {
    return NextResponse.json({ error: 'bookingId is required' }, { status: 400 });
  }
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return NextResponse.json({ error: 'Rating must be a whole number from 1 to 5' }, { status: 400 });
  }
  const cleanComment = typeof comment === 'string' && comment.trim() ? comment.trim() : null;

  // Explicit select — booking has newer columns guarded elsewhere; this read
  // only needs what it checks.
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: {
      id: true,
      status: true,
      customerId: true,
      providerId: true,
      customer: { select: { userId: true } },
    },
  });

  if (!booking || booking.status !== 'COMPLETED') {
    return NextResponse.json({ error: 'Only completed bookings can be reviewed' }, { status: 400 });
  }

  // Ownership: only the customer who owns the booking may review it. Without
  // this, any authenticated user who knew a completed bookingId could submit
  // a review on the customer's behalf (review fraud).
  const callerId = (session.user as any).id;
  if (booking.customer?.userId !== callerId) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  let review;
  try {
    review = await prisma.review.create({
      data: {
        bookingId,
        customerId: booking.customerId,
        providerId: booking.providerId,
        rating,
        comment: cleanComment,
      },
    });
  } catch (err: any) {
    // Review.bookingId is @unique — one review per booking. A second submit
    // (double click, second tab, retry) is a client conflict, not a 500.
    if (err?.code === 'P2002') {
      return NextResponse.json(
        { error: 'You have already reviewed this booking.' },
        { status: 409 },
      );
    }
    throw err;
  }

  // Rating = mean of VISIBLE reviews (hidden ones excluded) — same helper the
  // admin hide/unhide actions must call.
  await recomputeProviderRating(booking.providerId);

  return NextResponse.json(review);
}
