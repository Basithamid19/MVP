import prisma from '@/lib/prisma';

// Single source of truth for a provider's public rating. Every code path that
// creates, hides or restores a review must call this so ProviderProfile.ratingAvg
// always equals the mean of the reviews the public can actually see. Before
// this helper the average was recomputed inline in the reviews route and
// included hidden (admin-blocked) reviews; admin hide/unhide never recomputed.
//
// Returns the new average (0 when the provider has no visible reviews — the UI
// renders "No reviews yet" rather than a 0.0 star rating in that case).
export async function recomputeProviderRating(providerId: string): Promise<number> {
  const agg = await prisma.review.aggregate({
    where: { providerId, isHidden: false },
    _avg: { rating: true },
  });
  const avg = agg._avg.rating ?? 0;
  await prisma.providerProfile.update({
    where: { id: providerId },
    data: { ratingAvg: avg },
  });
  return avg;
}

// Public review shape. Explicit select: the old `include: { customer: { include:
// { user } } }` serialised the reviewer's CustomerProfile — including their
// home address and phone number — on a public, unauthenticated endpoint.
export const PUBLIC_REVIEW_SELECT = {
  id: true,
  rating: true,
  comment: true,
  createdAt: true,
  customer: { select: { user: { select: { name: true, image: true } } } },
} as const;

// "Jonas Jonaitis" → "Jonas". Public surfaces that quote a review (homepage)
// show the reviewer's first name only.
export function firstName(name: string | null | undefined): string | null {
  const first = (name ?? '').trim().split(/\s+/)[0];
  return first ? first : null;
}
