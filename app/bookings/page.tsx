import { redirect } from 'next/navigation';
import prisma from '@/lib/prisma';
import { auth } from '@/lib/auth';
import { withPublicImages } from '@/lib/safe-image';
import { isColumnError } from '@/lib/prisma-errors';
import BookingsClient from './BookingsClient';

// Logged-in, per-user page — can't edge-cache. Server-render the initial
// bookings so the HTML streams with content in place, skipping the client-side
// useEffect fetch on first paint. Matches the dashboard/account RSC shape.
export const dynamic = 'force-dynamic';

// Explicit selects (CLAUDE.md migration-safety pattern): an implicit full-row
// read would also ask for the 20261227 lifecycle columns and fail on a DB that
// hasn't run that migration. The fallback drops exactly those columns.
const SAFE_USER = { select: { id: true, name: true, image: true } } as const;
const LIST_BASE = {
  id: true, status: true, scheduledAt: true, totalAmount: true, createdAt: true,
  provider: { select: { id: true, user: SAFE_USER } },
  review: { select: { id: true, rating: true } },
  quote: { select: { id: true, request: { select: { category: { select: { name: true } } } } } },
} as const;
const LIST_FULL = {
  ...LIST_BASE,
  completionRequestedAt: true,
  canceledBy: true,
  payment: { select: { status: true, amount: true } },
} as const;
const LIST_FALLBACK = { ...LIST_BASE, payment: { select: { status: true, amount: true } } } as const;

function isMissingColumn(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return isColumnError(err) || msg.includes('column') || msg.includes('P2022');
}

async function getInitialData(userId: string) {
  try {
    const where = { customer: { userId } };
    const orderBy = { scheduledAt: 'desc' } as const;
    const bookings: any[] = await prisma.booking
      .findMany({ where, select: LIST_FULL, orderBy })
      .catch((err: unknown) => {
        if (!isMissingColumn(err)) throw err;
        console.warn('[bookings] lifecycle columns missing — retrying with the pre-20261227 select');
        return prisma.booking.findMany({ where, select: LIST_FALLBACK, orderBy });
      });
    // Legacy base64 data-URL avatars are dropped before the payload is
    // inlined into the streamed HTML (lib/safe-image.ts).
    return { initialBookings: JSON.parse(JSON.stringify(withPublicImages(bookings))) };
  } catch (err) {
    console.warn('[bookings] initial data fetch failed — client will retry:', err);
    return { initialBookings: [] };
  }
}

export default async function Page() {
  const session = await auth();
  if (!session?.user) redirect('/login');
  // Customer-only surface: providers and admins each bounce to their own home.
  const role = (session.user as any).role;
  if (role === 'PROVIDER') redirect('/provider/dashboard');
  if (role === 'ADMIN') redirect('/admin/dashboard');

  const data = await getInitialData((session.user as any).id);
  return <BookingsClient {...data} />;
}
