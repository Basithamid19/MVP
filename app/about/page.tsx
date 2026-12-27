import { ShieldCheck, Star, Users, Zap, Heart, BadgeCheck } from 'lucide-react';
import SiteNav from '@/components/SiteNav';
import SiteFooter from '@/components/SiteFooter';
import { StatsBand, ValueCard, CtaCard, MarketingSectionHeader } from '@/components/marketing';
import { getPublicStats, statsBandRows } from '@/lib/public-stats';

// Stats are real counts (lib/public-stats.ts); refresh every 5 minutes.
export const revalidate = 300;

const VALUES = [
  {
    icon: ShieldCheck,
    title: 'Trust first',
    desc: 'Every professional uploads an ID document and a selfie, which our team reviews before they appear in search or can send quotes.',
  },
  {
    icon: Star,
    title: 'Honest reviews',
    desc: 'Only the customer of a completed booking can review it — one review per booking. Ratings are calculated from visible reviews only.',
  },
  {
    icon: Zap,
    title: 'Speed matters',
    desc: 'Getting help shouldn\'t take days. We\'ve built the platform so you can find and book a pro in minutes.',
  },
  {
    icon: Heart,
    title: 'Fair to everyone',
    desc: "Customers see the pro's price and our 15% service fee before they book. Pros keep 100% of their price.",
  },
  {
    icon: BadgeCheck,
    title: 'Local expertise',
    desc: 'We focus exclusively on Vilnius, so every pro you find on Aladdin works in the city.',
  },
  {
    icon: Users,
    title: 'Built for community',
    desc: 'Aladdin is about strengthening the local economy — connecting neighbours with skilled local people who take pride in their craft.',
  },
];

export default async function AboutPage() {
  // Same real numbers as /for-pros; a stat with no data is omitted.
  const stats = statsBandRows(await getPublicStats());

  return (
    <div className="min-h-screen bg-card">

      <SiteNav />

      {/* Hero */}
      <section className="pt-16 sm:pt-24 pb-16 sm:pb-20 bg-canvas">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 text-center">
          <p className="text-2xs font-bold text-brand uppercase tracking-[0.15em] mb-5">
            About us
          </p>
          <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-ink leading-[1.08] mb-5">
            Building trust in<br className="hidden sm:block" /> local services
          </h1>
          <p className="text-ink-sub text-base sm:text-lg leading-relaxed max-w-xl mx-auto">
            Aladdin is Vilnius&apos;s marketplace for trusted home services. We connect residents
            with verified local professionals — quickly and transparently, and you&apos;re charged
            only after the job is confirmed complete.
          </p>
        </div>
      </section>

      <StatsBand stats={stats} />

      {/* Story */}
      <section className="py-16 sm:py-24 bg-card">
        <div className="max-w-2xl mx-auto px-4 sm:px-6">
          <p className="text-2xs font-bold text-brand uppercase tracking-[0.15em] mb-4">Our story</p>
          <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-ink mb-6">
            Why we built Aladdin
          </h2>
          <div className="space-y-4 text-ink-sub text-base leading-relaxed">
            <p>
              Finding a reliable plumber, electrician, or cleaner in Vilnius used to mean asking
              friends for referrals, sifting through unverified listings, and hoping for the best.
              Too often, people were let down — no-shows, inconsistent quality, unclear pricing.
            </p>
            <p>
              We built Aladdin to fix that. Every pro&apos;s identity is checked by our team, every
              quote shows the full price up front, and your card is only charged once the job
              is confirmed complete — so trust is built into every booking, not bolted on after
              the fact. Payments are processed by Stripe, a licensed payment provider.
            </p>
            <p>
              We&apos;re starting in Vilnius, connecting residents with local professionals who take
              pride in their work. We&apos;re just getting started.
            </p>
          </div>
        </div>
      </section>

      {/* Values */}
      <section className="py-16 sm:py-24 bg-canvas">
        <div className="max-w-4xl mx-auto px-4 sm:px-6">
          <MarketingSectionHeader eyebrow="What we stand for" title="Our values" />
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {VALUES.map(v => (
              <ValueCard key={v.title} icon={v.icon} title={v.title} desc={v.desc} surface="card" />
            ))}
          </div>
        </div>
      </section>

      <CtaCard
        title="Ready to get started?"
        desc="Find a trusted professional in Vilnius today, or join our growing network of local pros."
        cta="Find a Pro"
        href="/browse"
        secondaryCta="Join as a Pro"
        secondaryHref="/for-pros"
      />

      <SiteFooter />

    </div>
  );
}
