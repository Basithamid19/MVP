import type { Prisma } from '@prisma/client';
import HomePageClient from './HomePageClient';
import type { HomeRatingStat } from './HomePageClient';
import prisma from '@/lib/prisma';
import { publicImage } from '@/lib/safe-image';
import { LISTED_PROVIDER_WHERE, PUBLIC_PROVIDER_SELECT, compareTopRated } from '@/lib/public-providers';
import { firstName } from '@/lib/reviews';
import { SAMPLE_PROS, SAMPLE_DATA_ON } from '@/lib/sample-pros';

// Server-rendered wrapper. Fetches the top pros and the platform rating so the
// HTML streams already populated; the inner component is client-side.
//
// revalidate=60 pairs with the Cache-Control on /api/providers so the two
// render paths stay in sync: users get a minute-fresh view either way.
export const revalidate = 60;

// The hero rating only renders once there is at least this much genuine feedback — never placeholder quotes.
const MIN_REVIEWS_FOR_SOCIAL_PROOF = 3;

// One recent positive review per pro, for the spotlight quote.
const TOP_PRO_SELECT = {
  ...PUBLIC_PROVIDER_SELECT,
  reviews: {
    where: { isHidden: false, rating: { gte: 4 }, AND: [{ comment: { not: null } }, { comment: { not: '' } }] },
    orderBy: { createdAt: 'desc' },
    take: 1,
    select: { comment: true, customer: { select: { user: { select: { name: true } } } } },
  },
} satisfies Prisma.ProviderProfileSelect;

async function getTopPros() {
  if (SAMPLE_DATA_ON) return { pros: SAMPLE_PROS.slice(0, 5), total: SAMPLE_PROS.length };
  try {
    const [providers, total] = await Promise.all([
      prisma.providerProfile.findMany({ where: LISTED_PROVIDER_WHERE, select: TOP_PRO_SELECT, orderBy: { ratingAvg: 'desc' }, take: 60 }),
      prisma.providerProfile.count({ where: LISTED_PROVIDER_WHERE }),
    ]);
    const pros = providers
      .filter(p => p.user != null)
      .sort(compareTopRated)
      .slice(0, 5)
      // Reviewers are public by first name only. Legacy base64 avatars are
      // dropped: this payload is inlined into cached HTML (lib/safe-image.ts).
      .map(({ reviews, ...p }) => {
        const text = reviews[0]?.comment?.trim();
        const name = firstName(reviews[0]?.customer?.user?.name);
        return { ...p, user: { ...p.user, image: publicImage(p.user.image) }, quote: text && name ? { text, name } : null };
      });
    return { pros, total };
  } catch (err) {
    console.warn('[homepage] top pros fetch failed — client will retry:', err);
    return { pros: [], total: null };
  }
}

// Mean of every visible review on the platform. No data → null → the badge is
// not rendered (there is no hard-coded fallback rating).
async function getRatingStat(): Promise<HomeRatingStat | null> {
  try {
    const agg = await prisma.review.aggregate({
      where: { isHidden: false },
      _avg: { rating: true },
      _count: { _all: true },
    });
    const count = agg._count._all;
    if (count < MIN_REVIEWS_FOR_SOCIAL_PROOF || agg._avg.rating == null) return null;
    return { avg: agg._avg.rating, count };
  } catch (err) {
    console.warn('[homepage] rating aggregate failed — badge hidden:', err);
    return null;
  }
}

export default async function Page() {
  const [top, ratingStat] = await Promise.all([getTopPros(), getRatingStat()]);
  return <HomePageClient initialTopPros={top.pros} totalPros={top.total} ratingStat={ratingStat} sample={SAMPLE_DATA_ON} />;
}
