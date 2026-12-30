// Shared rules for PUBLIC provider discovery surfaces: /api/providers (list),
// the /browse RSC, the homepage Top-Rated rail and the customer dashboard rail.
// Kept in one module so the three server render paths cannot drift apart.
//
// Columns here exist in the init migration (isVerified, ratingAvg,
// completedJobs, Review.isHidden), so no P2022 fallback is needed for them.

// Only providers whose identity documents an admin has approved are listed.
// A single profile page (/providers/[id]) may still render an unverified pro
// reached by direct link — it just never shows a verified badge.
export const LISTED_PROVIDER_WHERE = { isVerified: true } as const;

// Count of reviews the public can actually see — the "N reviews" label and the
// "Most reviewed" sort both use this, never completedJobs and never hidden
// (admin-blocked) reviews.
export const VISIBLE_REVIEW_COUNT = {
  _count: { select: { reviews: { where: { isHidden: false } } } },
} as const;

export const PUBLIC_PROVIDER_SELECT = {
  id: true,
  userId: true,
  bio: true,
  serviceArea: true,
  languages: true,
  ratingAvg: true,
  completedJobs: true,
  isVerified: true,
  verificationTier: true,
  responseTime: true,
  user: { select: { id: true, name: true, image: true } },
  categories: { select: { id: true, name: true, slug: true } },
  offerings: { select: { name: true, price: true, priceType: true } },
  ...VISIBLE_REVIEW_COUNT,
} as const;

type Rankable = { ratingAvg?: number | null; completedJobs?: number | null; _count?: { reviews?: number } };

// Homepage / dashboard "top rated" ordering. A rating only counts once real
// customers have left visible reviews; ties break on review count, then on
// completed jobs. (The old score — ratingAvg × completedJobs — ranked a pro
// with a seeded 4.9 and zero reviews above one with genuine feedback.)
export function compareTopRated(a: Rankable, b: Rankable): number {
  const ra = a._count?.reviews ?? 0;
  const rb = b._count?.reviews ?? 0;
  const avgA = ra > 0 ? (a.ratingAvg ?? 0) : 0;
  const avgB = rb > 0 ? (b.ratingAvg ?? 0) : 0;
  if (avgB !== avgA) return avgB - avgA;
  if (rb !== ra) return rb - ra;
  return (b.completedJobs ?? 0) - (a.completedJobs ?? 0);
}
