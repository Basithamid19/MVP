import type { Prisma } from '@prisma/client';
import HomePageClient from './HomePageClient';
import type { HomeReview, HomeRatingStat } from './HomePageClient';
import prisma from '@/lib/prisma';
import { publicImage } from '@/lib/safe-image';
import { isColumnError } from '@/lib/prisma-errors';
import { LISTED_PROVIDER_WHERE, PUBLIC_PROVIDER_SELECT, compareTopRated } from '@/lib/public-providers';
import { firstName } from '@/lib/reviews';
import { SAMPLE_PROS } from '@/lib/sample-pros';

// Server-rendered wrapper. Fetches the top providers, recent real reviews and
// the real average rating on the server so the HTML streams with every
// section already populated — no client-side fetch, no flash of skeletons.
// The inner component is still a client component for interactivity (search,
// trust slideshow, session-aware UI).
//
// revalidate=60 pairs with the Cache-Control on /api/providers so the two
// render paths stay in sync: users get a minute-fresh view either way.
export const revalidate = 60;

// The testimonials section and the hero rating badge only render once there
// is at least this much genuine feedback — never placeholder quotes.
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

// Real pros take over from the example profiles once this many of the five shown
// have customer reviews; before that the section would be mostly blanks.
const MIN_REVIEWED_PROS = 5;
const EXAMPLES = SAMPLE_PROS.slice(0, 5);

async function getTopPros(): Promise<{ pros: any[]; total: number | null; examples: boolean }> {
  try {
    const [providers, total] = await Promise.all([
      prisma.providerProfile.findMany({ where: LISTED_PROVIDER_WHERE, select: TOP_PRO_SELECT, orderBy: { ratingAvg: 'desc' }, take: 60 }),
      prisma.providerProfile.count({ where: LISTED_PROVIDER_WHERE }),
    ]);
    const top = providers.filter(p => p.user != null).sort(compareTopRated).slice(0, 5);
    if (top.filter(p => p._count.reviews > 0).length < MIN_REVIEWED_PROS) return { pros: EXAMPLES, total, examples: true };
    // Reviewers are public by first name only. Legacy base64 avatars are
    // dropped: this payload is inlined into cached HTML (lib/safe-image.ts).
    const pros = top.map(({ reviews, ...p }) => {
      const text = reviews[0]?.comment?.trim();
      const name = firstName(reviews[0]?.customer?.user?.name);
      return { ...p, user: { ...p.user, image: publicImage(p.user.image) }, quote: text && name ? { text, name } : null };
    });
    return { pros, total, examples: false };
  } catch (err) {
    console.warn('[homepage] top pros fetch failed — showing examples:', err);
    return { pros: EXAMPLES, total: null, examples: true };
  }
}

// Visible (not admin-hidden), positive (≥ 4★) reviews that actually say
// something. Reviewer is shown by first name only; the category comes from the
// booked request, falling back to the provider's primary category (bookings
// created without a quote have no request).
const HOME_REVIEW_WHERE: Prisma.ReviewWhereInput = {
  isHidden: false,
  rating: { gte: 4 },
  AND: [{ comment: { not: null } }, { comment: { not: '' } }],
};

const HOME_REVIEW_SELECT = {
  id: true,
  rating: true,
  comment: true,
  customer: { select: { user: { select: { name: true } } } },
  provider: { select: { categories: { select: { name: true }, take: 1 } } },
  booking: {
    select: { quote: { select: { request: { select: { category: { select: { name: true } } } } } } },
  },
} as const;

// Fallback without the booking → quote → request hop, for a DB where any
// column on that path is behind the schema (CLAUDE.md migration pattern).
const HOME_REVIEW_SELECT_SAFE = {
  id: true,
  rating: true,
  comment: true,
  customer: { select: { user: { select: { name: true } } } },
  provider: { select: { categories: { select: { name: true }, take: 1 } } },
} as const;

async function getHomeReviews(): Promise<HomeReview[]> {
  try {
    const rows: any[] = await prisma.review
      .findMany({ where: HOME_REVIEW_WHERE, select: HOME_REVIEW_SELECT, orderBy: { createdAt: 'desc' }, take: 12 })
      .catch((err: unknown) => {
        if (!isColumnError(err)) throw err;
        console.warn('[homepage] review select hit a missing column — retrying without booking relation');
        return prisma.review.findMany({
          where: HOME_REVIEW_WHERE,
          select: HOME_REVIEW_SELECT_SAFE,
          orderBy: { createdAt: 'desc' },
          take: 12,
        });
      });

    const reviews: HomeReview[] = [];
    for (const r of rows) {
      const quote = typeof r.comment === 'string' ? r.comment.trim() : '';
      const name = firstName(r.customer?.user?.name);
      if (!quote || !name) continue;
      reviews.push({
        id: r.id,
        quote,
        name,
        rating: r.rating,
        category: r.booking?.quote?.request?.category?.name ?? r.provider?.categories?.[0]?.name ?? null,
      });
      if (reviews.length === 6) break;
    }
    return reviews.length >= MIN_REVIEWS_FOR_SOCIAL_PROOF ? reviews : [];
  } catch (err) {
    console.warn('[homepage] reviews fetch failed — section hidden:', err);
    return [];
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
  const [top, reviews, ratingStat] = await Promise.all([
    getTopPros(),
    getHomeReviews(),
    getRatingStat(),
  ]);
  return (
    <HomePageClient
      initialTopPros={top.pros}
      totalPros={top.total}
      reviews={reviews}
      ratingStat={ratingStat}
      examplePros={top.examples}
    />
  );
}
