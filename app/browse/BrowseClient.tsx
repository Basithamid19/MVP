'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowUpRight, ChevronDown, Search, Star } from 'lucide-react';
import EditorialShell from '@/components/EditorialShell';
import SampleNotice from '@/components/SampleNotice';
import Streets from '@/components/Streets';
import { ProPortrait, SerifHeading, VerifiedMark } from '@/components/editorial';
import { useTranslation } from '@/lib/i18n';
import type { Dictionary } from '@/lib/i18n';
import { fetchJsonOr } from '@/lib/fetch-retry';
import { toProView, type ProView } from '@/lib/pro-view';
import { searchProviders } from '@/lib/provider-search';
import { cn } from '@/lib/utils';

/** Category filters — values are the real seeded slugs. */
function categoryOptions(t: Dictionary) {
  return [
    { label: t.browse.all,                     value: '' },
    { label: t.categories.electrician,         value: 'electrician' },
    { label: t.categories.plumber,             value: 'plumber' },
    { label: t.categories.cleaning,            value: 'cleaning' },
    { label: t.categories.handyman,            value: 'handyman' },
    { label: t.categories.movingHelp,          value: 'moving-help' },
    { label: t.categories.furnitureAssembly,   value: 'furniture-assembly' },
  ];
}

const reviewCount = (p: any): number => p?._count?.reviews ?? 0;
// A rating only counts once there are visible reviews behind it.
const effectiveRating = (p: any): number => (reviewCount(p) > 0 ? (p.ratingAvg ?? 0) : 0);

function ProCard({ pro }: { pro: ProView }) {
  const p = useTranslation().topPros;
  return (
    <Link href={pro.profileHref} className="group min-w-0 flex flex-col p-6 rounded-panel bg-card border border-border hover:border-brand/40 transition-colors duration-150">
      <div className="flex items-center gap-4">
        <ProPortrait name={pro.name} src={pro.image} />
        <div className="min-w-0">
          <h2 className="flex items-center gap-1.5 text-lg font-medium leading-snug text-ink">
            <span className="truncate">{pro.name}</span>
            {pro.verified && <VerifiedMark />}
          </h2>
          <p className="mt-0.5 truncate text-base text-ink-sub">{pro.trade} · {pro.area}</p>
        </div>
      </div>
      <p className="mt-5 mb-6 line-clamp-1 text-base text-ink-sub">{pro.bio}</p>
      <div className="mt-auto flex items-center justify-between gap-3">
        <p className="flex flex-wrap items-center gap-x-2 text-base tabular-nums text-ink">
          {pro.rating
            ? <span className="flex items-center gap-1.5 font-medium"><Star className="w-4 h-4 text-brand fill-brand" />{pro.rating}</span>
            : <span className="text-ink-sub">{pro.jobs}</span>}
          <span aria-hidden="true" className="text-ink-dim">·</span>
          <span>{pro.rate ?? p.byQuote}</span>
        </p>
        <ArrowUpRight aria-hidden="true" className="w-5 h-5 shrink-0 text-ink-sub group-hover:text-brand transition-colors duration-150" strokeWidth={1.75} />
      </div>
    </Link>
  );
}

function BrowseContent({ initialProviders, sample }: { initialProviders: any[]; sample: boolean }) {
  const searchParams = useSearchParams();
  const t = useTranslation();
  const initialCategory = searchParams.get('category') || '';

  const [providers, setProviders] = useState<any[]>(initialProviders);
  const [category, setCategory] = useState(initialCategory);
  // Prefilled from the homepage search (/browse?q=…).
  const [search, setSearch] = useState(searchParams.get('q') ?? '');
  const [sortBy, setSortBy] = useState<'top_rated' | 'most_jobs'>('top_rated');
  // The server rendered `initialCategory`; any switch triggers a refetch.
  const [loadedCategory, setLoadedCategory] = useState(initialCategory);
  // Sample pros aren't in the API, so previews filter them here instead.
  const loading = !sample && category !== loadedCategory;

  useEffect(() => {
    if (sample || category === loadedCategory) return;
    let cancelled = false;
    const params = new URLSearchParams();
    if (category) params.append('category', category);
    // Uses CDN-cached /api/providers, retried on cold-start / 5xx.
    fetchJsonOr<any[]>(`/api/providers?${params.toString()}`, [])
      .then(data => {
        if (cancelled) return;
        setProviders(Array.isArray(data) ? data : []);
        setLoadedCategory(category);
      });
    return () => { cancelled = true; };
  }, [category, loadedCategory, sample]);

  const inCategory = sample && category ? providers.filter(p => p.categories?.some((c: any) => c.slug === category)) : providers;
  const jobs = (p: any): number => p.completedJobs ?? 0;
  const pros = [...searchProviders(inCategory, search)]
    .sort((a, b) => (sortBy === 'most_jobs'
      ? jobs(b) - jobs(a)
      : effectiveRating(b) - effectiveRating(a) || reviewCount(b) - reviewCount(a) || jobs(b) - jobs(a)))
    .map(p => toProView(p, t));

  return (
    <EditorialShell>
      <section className="relative isolate overflow-hidden">
        <Streets />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 md:pt-20 pb-8 md:pb-14">
          <SerifHeading as="h1" title={t.browse.title} accent={t.browse.accent} className="text-[2.75rem] lg:text-[4rem]" />
          <p className="mt-3 md:mt-4 text-base md:text-lg text-ink-sub">{t.browse.subtitle}</p>

          <label className="flex items-center gap-3 max-w-[37rem] mt-7 md:mt-9 h-14 md:h-16 px-6 rounded-full bg-card border border-border focus-within:border-brand transition-colors duration-150">
            <Search className="w-5 h-5 shrink-0 text-ink-sub" strokeWidth={1.75} />
            <input
              type="search"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder={t.browse.searchPlaceholder}
              aria-label={t.browse.searchPlaceholder}
              className="flex-1 min-w-0 bg-transparent outline-none text-base md:text-lg text-ink placeholder:text-ink-sub"
            />
          </label>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-20 lg:pb-28">
        <div className="flex flex-col-reverse lg:flex-row lg:items-end justify-between gap-x-8 lg:border-b border-border">
          <div role="group" aria-label={t.browse.categoriesLabel} className="flex gap-6 lg:gap-7 overflow-x-auto scrollbar-none border-b lg:border-b-0 border-border -mx-4 px-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0">
            {categoryOptions(t).map(({ label, value }) => (
              <button
                key={value}
                type="button"
                aria-pressed={category === value}
                onClick={() => setCategory(value)}
                className={cn('shrink-0 -mb-px py-3.5 border-b-2 text-base transition-colors duration-150', category === value ? 'border-brand text-brand font-medium' : 'border-transparent text-ink-sub hover:text-ink')}
              >
                {label}
              </button>
            ))}
          </div>
          <span className="relative self-end shrink-0 flex items-center text-base text-ink-sub">
            <select
              value={sortBy}
              onChange={e => setSortBy(e.target.value as typeof sortBy)}
              aria-label={t.browse.sortByLabel}
              className="appearance-none bg-transparent py-3.5 pl-2 pr-7 cursor-pointer hover:text-ink"
            >
              <option value="top_rated">{t.browse.topRated}</option>
              <option value="most_jobs">{t.browse.mostJobs}</option>
            </select>
            <ChevronDown aria-hidden="true" className="absolute right-0 w-4 h-4 pointer-events-none" />
          </span>
        </div>

        <div className="mt-6 lg:mt-10">{sample && <div className="-mx-4 sm:-mx-6 lg:-mx-8"><SampleNotice /></div>}</div>

        {loading ? (
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5 lg:gap-6">
            {Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-[12.5rem] rounded-panel bg-surface-alt animate-pulse" />)}
          </div>
        ) : pros.length > 0 ? (
          <div className="grid grid-cols-[minmax(0,1fr)] md:grid-cols-2 lg:grid-cols-3 gap-5 lg:gap-6">
            {pros.map(pro => <ProCard key={pro.id} pro={pro} />)}
          </div>
        ) : (
          <div className="py-16 text-center">
            <p className="text-xl font-medium text-ink">{t.browse.noProvidersFound}</p>
            <p className="mt-2 text-base text-ink-sub">{t.browse.tryDifferent}</p>
            <button
              type="button"
              onClick={() => { setCategory(''); setSearch(''); setSortBy('top_rated'); }}
              className="mt-6 h-12 px-6 rounded-full bg-brand hover:bg-brand-dark text-white text-base font-medium transition-colors duration-150"
            >
              {t.browse.clearFilters}
            </button>
          </div>
        )}
      </div>
    </EditorialShell>
  );
}

export default function BrowseClient({ initialProviders = [], sample = false }: { initialProviders?: any[]; sample?: boolean }) {
  return (
    <Suspense fallback={<div className="editorial min-h-screen bg-canvas" />}>
      <BrowseContent initialProviders={initialProviders} sample={sample} />
    </Suspense>
  );
}
