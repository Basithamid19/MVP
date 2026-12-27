import { redirect } from 'next/navigation';
import prisma from '@/lib/prisma';
import { auth } from '@/lib/auth';
import { withPublicImages } from '@/lib/safe-image';
import { isColumnError } from '@/lib/prisma-errors';
import AccountClient from './AccountClient';

export const dynamic = 'force-dynamic';

const SAFE_USER = { select: { id: true, name: true, image: true } } as const;
const ACCOUNT_BASE = {
  id: true, status: true, scheduledAt: true, totalAmount: true, createdAt: true,
  provider: { select: { id: true, user: SAFE_USER } },
  review: { select: { id: true, rating: true } },
  quote: { select: { id: true, request: { select: { category: { select: { name: true } } } } } },
} as const;
const ACCOUNT_FULL = {
  ...ACCOUNT_BASE,
  payment: { select: { status: true, amount: true, platformFee: true, depositAmount: true, refundedAmount: true } },
} as const;
// Pre-20261227 DB: no refundedAmount column.
const ACCOUNT_FALLBACK = {
  ...ACCOUNT_BASE,
  payment: { select: { status: true, amount: true, platformFee: true, depositAmount: true } },
} as const;

function isMissingColumn(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return isColumnError(err) || msg.includes('column') || msg.includes('P2022');
}

async function getInitialBookings(userId: string) {
  try {
    // Nested relation filter avoids a separate customerProfile.findUnique —
    // Postgres joins on the relation directly in one query.
    // Explicit select with the CLAUDE.md P2022 fallback. The invoices need the
    // payment row (what was actually charged / refunded) and the category name.
    const where = { customer: { userId } };
    const orderBy = { scheduledAt: 'desc' } as const;
    const bookings: any[] = await prisma.booking
      .findMany({ where, select: ACCOUNT_FULL, orderBy })
      .catch((err: unknown) => {
        if (!isMissingColumn(err)) throw err;
        console.warn('[account] lifecycle columns missing — retrying with the pre-20261227 select');
        return prisma.booking.findMany({ where, select: ACCOUNT_FALLBACK, orderBy });
      });
    // Legacy base64 data-URL avatars are dropped before the payload is
    // inlined into the streamed HTML (lib/safe-image.ts).
    return JSON.parse(JSON.stringify(withPublicImages(bookings)));
  } catch (err) {
    console.warn('[account] initial bookings fetch failed — client will retry:', err);
    return [];
  }
}

export default async function Page() {
  const session = await auth();
  if (!session?.user) redirect('/login');
  // Customer-only surface. middleware.ts redirects first, but this is the
  // defense-in-depth gate for any request that bypasses it.
  const role = (session.user as any).role;
  if (role === 'PROVIDER') redirect('/provider/dashboard');
  if (role === 'ADMIN') redirect('/admin/dashboard');

  const initialBookings = await getInitialBookings((session.user as any).id);
  return <AccountClient initialBookings={initialBookings} />;
}
