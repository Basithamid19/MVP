import { redirect } from 'next/navigation';
import prisma from '@/lib/prisma';
import { auth } from '@/lib/auth';
import { withPublicImages } from '@/lib/safe-image';
import { isColumnError } from '@/lib/prisma-errors';
import DashboardClient from './DashboardClient';

// Logged-in, per-user page — can't edge-cache. But we can still server-render
// the initial data so the HTML streams with the dashboard content in place,
// skipping the client-side useEffect fetch on first paint.
export const dynamic = 'force-dynamic';

const SAFE_USER = { select: { id: true, name: true, image: true } } as const;
const BOOKING_BASE = {
  id: true, status: true, scheduledAt: true, totalAmount: true, createdAt: true,
  provider: { select: { id: true, user: SAFE_USER } },
  review: { select: { id: true, rating: true } },
  payment: { select: { status: true, amount: true } },
} as const;
const BOOKING_FULL = { ...BOOKING_BASE, completionRequestedAt: true } as const;

function isMissingColumn(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return isColumnError(err) || msg.includes('column') || msg.includes('P2022');
}

async function getInitialData(userId: string) {
  try {
    // Nested relation filter skips the customerProfile.findUnique round-trip —
    // Postgres does the join in a single query instead of us resolving the
    // profile id client-side first.
    const [requests, bookings] = await Promise.all([
      prisma.serviceRequest.findMany({
        where: { customer: { userId } },
        include: { category: true, quotes: true },
        orderBy: { createdAt: 'desc' },
      }),
      // Explicit select with the CLAUDE.md P2022 fallback — an implicit
      // full-row read would also ask for the 20261227 lifecycle columns.
      prisma.booking
        .findMany({ where: { customer: { userId } }, select: BOOKING_FULL, orderBy: { scheduledAt: 'desc' } })
        .catch((err: unknown) => {
          if (!isMissingColumn(err)) throw err;
          console.warn('[dashboard] lifecycle columns missing — retrying with the pre-20261227 select');
          return prisma.booking.findMany({ where: { customer: { userId } }, select: BOOKING_BASE, orderBy: { scheduledAt: 'desc' } });
        }),
    ]);

    return {
      initialRequests: JSON.parse(JSON.stringify(requests)),
      // Legacy base64 data-URL avatars are dropped before the payload is
      // inlined into the streamed HTML (lib/safe-image.ts).
      initialBookings: JSON.parse(JSON.stringify(withPublicImages(bookings))),
    };
  } catch (err) {
    console.warn('[dashboard] initial data fetch failed — client will retry:', err);
    return { initialRequests: [], initialBookings: [] };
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

  const data = await getInitialData((session.user as any).id);
  return <DashboardClient {...data} />;
}
