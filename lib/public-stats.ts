import prisma from '@/lib/prisma';
import { LISTED_PROVIDER_WHERE } from '@/lib/public-providers';

// Real marketplace numbers for marketing pages (/about, /for-pros). These
// replace hard-coded "100+ Verified Pros / 2,400+ Jobs / 4.9★ / <1 hr" stats
// that no data backed. Every field is null when it can't be computed or is
// too thin to quote, and callers simply omit that stat.
export interface PublicStats {
  verifiedPros:  number | null;
  completedJobs: number | null;
  avgRating:     number | null;
  reviewCount:   number;
}

const MIN_REVIEWS_FOR_RATING = 3;

export async function getPublicStats(): Promise<PublicStats> {
  try {
    const [verifiedPros, completedJobs, ratingAgg] = await Promise.all([
      prisma.providerProfile.count({ where: LISTED_PROVIDER_WHERE }),
      prisma.booking.count({ where: { status: 'COMPLETED' } }),
      prisma.review.aggregate({
        where: { isHidden: false },
        _avg: { rating: true },
        _count: { _all: true },
      }),
    ]);
    const reviewCount = ratingAgg._count._all;
    return {
      verifiedPros: verifiedPros > 0 ? verifiedPros : null,
      completedJobs: completedJobs > 0 ? completedJobs : null,
      avgRating: reviewCount >= MIN_REVIEWS_FOR_RATING ? ratingAgg._avg.rating : null,
      reviewCount,
    };
  } catch (err) {
    console.warn('[public-stats] query failed — stats hidden:', err);
    return { verifiedPros: null, completedJobs: null, avgRating: null, reviewCount: 0 };
  }
}

// StatsBand rows for the stats that exist. Empty array → caller skips the band.
export function statsBandRows(stats: PublicStats): { value: string; label: string }[] {
  const rows: { value: string; label: string }[] = [];
  if (stats.verifiedPros != null) rows.push({ value: stats.verifiedPros.toLocaleString('en-GB'), label: 'Verified pros' });
  if (stats.completedJobs != null) rows.push({ value: stats.completedJobs.toLocaleString('en-GB'), label: 'Jobs completed' });
  if (stats.avgRating != null) rows.push({ value: `${stats.avgRating.toFixed(1)}★`, label: `Average rating (${stats.reviewCount} reviews)` });
  return rows;
}
