import prisma from '@/lib/prisma';
import { publicImage } from '@/lib/safe-image';
import { LISTED_PROVIDER_WHERE, PUBLIC_PROVIDER_SELECT, compareTopRated } from '@/lib/public-providers';
import { SAMPLE_PROS, SAMPLE_DATA_ON } from '@/lib/sample-pros';
import BrowseClient from './BrowseClient';

// This route reads the URL's `?category=…` and per-request is user-agnostic —
// but the client component still reruns fetches when the customer toggles
// filters, so `dynamic` is left on to keep RSC data behind session/CDN rules.
export const dynamic = 'force-dynamic';

async function getInitialProviders(category: string | undefined) {
  if (SAMPLE_DATA_ON) return SAMPLE_PROS;
  try {
    // Same visibility rule + select as /api/providers (lib/public-providers.ts):
    // verified providers only, with a visible-review count.
    const where: Record<string, unknown> = { ...LISTED_PROVIDER_WHERE };
    if (category) where.categories = { some: { slug: category } };

    const providers = await prisma.providerProfile.findMany({
      where,
      select: PUBLIC_PROVIDER_SELECT,
      orderBy: { ratingAvg: 'desc' },
      // Same bound as /api/providers — this RSC payload is inlined into the
      // HTML, so an unbounded list is paid twice (flight data + client refetch).
      take: 60,
    });
    // Drop rows without a user relation — same defensive filter the API uses.
    // Legacy base64 data-URL avatars are nulled out before they reach the
    // client (lib/safe-image.ts); the UI falls back to avatarUrl(name).
    const withUser = providers
      .filter(p => p.user != null)
      .sort(compareTopRated)
      .map(p => ({ ...p, user: { ...p.user, image: publicImage(p.user.image) } }));
    return JSON.parse(JSON.stringify(withUser));
  } catch (err) {
    console.warn('[browse] initial data fetch failed — client will refetch:', err);
    return [];
  }
}

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ category?: string }> | { category?: string };
}) {
  // Next 15 gives searchParams as a Promise; also handle the sync shape.
  const params = 'then' in (searchParams as any)
    ? await (searchParams as Promise<{ category?: string }>)
    : (searchParams as { category?: string });
  const initialProviders = await getInitialProviders(params?.category);
  return <BrowseClient initialProviders={initialProviders} sample={SAMPLE_DATA_ON} />;
}
