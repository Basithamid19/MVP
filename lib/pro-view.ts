// What the editorial pages show about a pro, derived only from stored data.
// A rating needs visible reviews behind it and a rate needs a priced offering;
// both are null otherwise, and the UI says so rather than filling the gap.
import type { Dictionary } from '@/lib/i18n';
import { eur } from '@/lib/home-example';

const CATEGORY_KEYS: Record<string, keyof Dictionary['categories']> = {
  plumber: 'plumber',
  electrician: 'electrician',
  cleaning: 'cleaning',
  handyman: 'handyman',
  'moving-help': 'movingHelp',
  'furniture-assembly': 'furnitureAssembly',
};

export interface ProView {
  id: string;
  name: string;
  image: string | null;
  verified: boolean;
  trade: string;
  area: string;
  bio: string | null;
  /** What they offer, from their own service names. */
  specialty: string | null;
  /** The pro's own estimate; nothing measures it. */
  response: string | null;
  rating: string | null;
  reviewCount: number;
  jobs: string;
  rate: string | null;
  quote: { text: string; name: string; area?: string } | null;
  profileHref: string;
  requestHref: string;
}

export function toProView(p: any, t: Dictionary): ProView {
  const rawName = (p.user?.name ?? '').trim() || t.providerProfile.professionalFallback;
  const cat = p.categories?.[0];
  const key = CATEGORY_KEYS[cat?.slug ?? ''];
  const reviewCount = p._count?.reviews ?? 0;
  const jobs = p.completedJobs ?? 0;
  const priced = ((p.offerings ?? []) as any[]).filter(o => Number(o?.price) > 0);
  const cheapest = priced.length ? priced.reduce((a, b) => (Number(b.price) < Number(a.price) ? b : a)) : null;
  const slugs = ((p.categories ?? []) as any[]).map(c => c.slug).join(',');

  const services = ((p.offerings ?? []) as any[]).map(o => (o?.name ?? '').trim()).filter(Boolean);
  const response = String(p.responseTime ?? '').match(/(\d+)\s*(h|min)/i);

  return {
    id: p.id,
    name: rawName.charAt(0).toUpperCase() + rawName.slice(1),
    image: p.user?.image ?? null,
    verified: !!p.isVerified,
    trade: (p.isSample && cat?.slug === 'plumber' && t.serviceCards.plumbing.title) || (key && t.categories[key]) || cat?.name || t.providerProfile.professionalFallback,
    area: (p.serviceArea ?? '').split(',')[0].trim() || 'Vilnius',
    bio: (p.bio ?? '').trim() || null,
    specialty: services.length ? services.slice(0, 2).join(' & ') : null,
    response: response
      ? (response[2].toLowerCase() === 'h' ? t.topPros.respondsHours : t.topPros.respondsMinutes).replace('{n}', response[1])
      : null,
    rating: reviewCount > 0 && typeof p.ratingAvg === 'number' ? p.ratingAvg.toFixed(1) : null,
    reviewCount,
    jobs: (jobs === 1 ? t.topPros.jobsOne : t.topPros.jobsMany).replace('{n}', String(jobs)),
    rate: cheapest
      ? cheapest.priceType === 'HOURLY'
        ? `${eur(Number(cheapest.price))}${t.topPros.perHour}`
        : `${t.services.priceFrom} ${eur(Number(cheapest.price))}`
      : null,
    quote: p.quote ?? null,
    // Sample pros (lib/sample-pros.ts) have no profile to open.
    profileHref: p.isSample ? '/browse' : `/providers/${p.id}`,
    requestHref: p.isSample ? `/requests/new?category=${slugs}` : `/requests/new?providerId=${p.id}${slugs ? `&providerCategories=${slugs}` : ''}`,
  };
}
