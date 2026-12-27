import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { auth } from '@/lib/auth';
import { isColumnError } from '@/lib/prisma-errors';

export const dynamic = 'force-dynamic';

/**
 * GET /api/provider/bookings
 * Returns the authenticated provider's completed bookings for invoice display.
 */
export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const profile = await prisma.providerProfile.findUnique({
    where: { userId: (session.user as any).id },
    select: { id: true },
  });

  if (!profile) return NextResponse.json([]);

  // Explicit selects (CLAUDE.md migration safety): the old `payment: true` /
  // customer include also read the 20261227 columns. Fallback rung drops them.
  const BASE = {
    id: true, customerId: true, providerId: true, quoteId: true, status: true,
    scheduledAt: true, totalAmount: true, depositAmount: true, canceledAt: true, createdAt: true,
    customer: { select: { id: true, userId: true, user: { select: { name: true } } } },
    quote: { include: { request: { include: { category: { select: { name: true } } } } } },
  } as const;
  const PAYMENT_OLD = {
    id: true, bookingId: true, amount: true, depositAmount: true, platformFee: true,
    status: true, createdAt: true,
  } as const;
  const where = { providerId: profile.id, status: 'COMPLETED' as const };

  const bookings = await prisma.booking.findMany({
    where,
    select: {
      ...BASE, completedAt: true,
      payment: { select: { ...PAYMENT_OLD, refundedAmount: true, failureReason: true } },
    },
    orderBy: { scheduledAt: 'desc' },
    take: 50,
  }).catch(async (err: unknown) => {
    if (!isColumnError(err)) throw err;
    return prisma.booking.findMany({
      where,
      select: { ...BASE, payment: { select: PAYMENT_OLD } },
      orderBy: { scheduledAt: 'desc' },
      take: 50,
    });
  });

  return NextResponse.json(bookings);
}
