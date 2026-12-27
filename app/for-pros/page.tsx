import Link from 'next/link';
import {
  ArrowRight, CheckCircle2, BadgeCheck, Zap, ShieldCheck,
  Users, Star, DollarSign, Clock,
} from 'lucide-react';
import { buttonVariants } from '@/components/ui';
import SiteNav from '@/components/SiteNav';
import SiteFooter from '@/components/SiteFooter';
import { StatsBand, ValueCard, CtaCard, MarketingSectionHeader } from '@/components/marketing';
import { getPublicStats, statsBandRows } from '@/lib/public-stats';

// Stats are real counts (lib/public-stats.ts); refresh every 5 minutes.
export const revalidate = 300;

const BENEFITS = [
  {
    icon: Users,
    title: 'Local leads',
    desc: 'Get notified when a customer posts a job in your categories. No cold calling — customers come to you.',
  },
  {
    icon: ShieldCheck,
    title: 'Verified badge',
    desc: 'Upload your ID and a selfie for our team to review. Only verified pros appear in search and can send quotes.',
  },
  {
    icon: DollarSign,
    title: 'Keep 100% of your price',
    desc: "Aladdin's 15% service fee is paid by the customer. Payments are processed by Stripe, a licensed payment provider, and paid out to your bank account.",
  },
  {
    icon: Star,
    title: 'Build your reputation',
    desc: 'Collect reviews from customers whose jobs you completed. Your rating and reviews are visible on your public profile.',
  },
  {
    icon: Clock,
    title: 'Flexible schedule',
    desc: 'Set your own availability and service area. Accept only the jobs that work for you.',
  },
  {
    icon: BadgeCheck,
    title: 'Your own profile page',
    desc: 'Show your services, prices, availability, and reviews. Customers can find you and send you a request directly.',
  },
];

const STEPS = [
  { step: '1', title: 'Create your account', desc: 'Sign up in under 2 minutes with your email.' },
  { step: '2', title: 'Complete verification', desc: 'Upload your ID and a selfie. Once our team approves them, you can send quotes.' },
  { step: '3', title: 'Set up your profile', desc: 'Add your services, pricing, bio, and availability.' },
  { step: '4', title: 'Start getting jobs', desc: 'Receive leads, send quotes, and grow your business.' },
];

const PILLS = [
  { icon: CheckCircle2, label: 'Local leads' },
  { icon: BadgeCheck,   label: 'Verified badge' },
  { icon: Zap,          label: 'Keep 100% of your price' },
];

export default async function ForProsPage() {
  // Same real numbers as /about; a stat with no data is omitted.
  const stats = statsBandRows(await getPublicStats());

  return (
    <div className="min-h-screen bg-card">

      <SiteNav ctaLabel="Join as a Pro" />

      {/* Hero */}
      <section className="pt-16 sm:pt-24 pb-16 sm:pb-20 bg-canvas">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 text-center">
          <p className="text-2xs font-bold text-brand uppercase tracking-[0.15em] mb-5">
            For professionals
          </p>
          <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-ink leading-[1.08] mb-5">
            Get more local jobs<br className="hidden sm:block" /> in Vilnius
          </h1>
          <p className="text-ink-sub text-base sm:text-lg leading-relaxed mb-8 max-w-lg mx-auto">
            Grow your business with Aladdin. Receive leads from customers in Vilnius,
            build trust with reviews, and get paid through Stripe.
          </p>

          {/* Benefit pills */}
          <div className="flex flex-wrap items-center justify-center gap-2.5 mb-10">
            {PILLS.map(({ icon: PillIcon, label }) => (
              <div key={label} className="inline-flex items-center gap-2 border border-border-dim bg-card rounded-full px-4 py-2 shadow-card">
                <PillIcon className="w-3.5 h-3.5 text-brand shrink-0" strokeWidth={2} />
                <span className="text-sm font-medium text-ink">{label}</span>
              </div>
            ))}
          </div>

          <Link href="/register" className={buttonVariants({ variant: 'primary', size: 'xl' })}>
            Join as a Pro <ArrowRight className="w-5 h-5" />
          </Link>
          <p className="text-xs text-ink-dim mt-4">Free to join · No monthly fees · You keep 100% of your price</p>
        </div>
      </section>

      <StatsBand stats={stats} />

      {/* Benefits grid */}
      <section className="py-16 sm:py-24 bg-card">
        <div className="max-w-4xl mx-auto px-4 sm:px-6">
          <MarketingSectionHeader eyebrow="Why Aladdin" title="Everything you need to grow" />
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {BENEFITS.map(b => (
              <ValueCard key={b.title} icon={b.icon} title={b.title} desc={b.desc} surface="canvas" />
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="scroll-mt-24 py-16 sm:py-24 bg-canvas">
        <div className="max-w-2xl mx-auto px-4 sm:px-6">
          <MarketingSectionHeader eyebrow="How it works" title="Start in 4 simple steps" />
          <div className="space-y-4">
            {STEPS.map(({ step, title, desc }) => (
              <div key={step} className="flex items-start gap-4 bg-card rounded-card border border-border-dim p-5">
                <div className="w-9 h-9 bg-brand rounded-input flex items-center justify-center shrink-0 text-white font-bold text-sm">
                  {step}
                </div>
                <div className="min-w-0">
                  <p className="font-bold text-base text-ink mb-0.5">{title}</p>
                  <p className="text-sm text-ink-sub leading-relaxed">{desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <CtaCard
        title="Ready to grow your business?"
        desc="Join Aladdin today and start receiving leads from customers in Vilnius."
        cta="Join as a Pro"
        href="/register"
        note="Free to join · No monthly fees · Cancel anytime"
      />

      <SiteFooter />

    </div>
  );
}
