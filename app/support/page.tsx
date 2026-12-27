import {
  CalendarCheck, CreditCard, UserCircle, Wrench, MessageCircle, ShieldCheck,
  ChevronRight, ChevronDown,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { buttonVariants } from '@/components/ui';
import SiteNav from '@/components/SiteNav';
import SiteFooter from '@/components/SiteFooter';

/* Topic cards and FAQ sections were two parallel lists that had to be kept in
 * sync by hand (and the cards pointed at ids that had no scroll offset under a
 * sticky nav). One list now drives both: each topic IS the section. */

interface Topic {
  id:    string;
  icon:  LucideIcon;
  title: string;
  desc:  string;
  faqs:  { q: string; a: string }[];
}

const TOPICS: Topic[] = [
  {
    id: 'bookings',
    icon: CalendarCheck,
    title: 'Bookings & scheduling',
    desc: 'How to book, reschedule, or cancel a service.',
    faqs: [
      {
        q: 'How do I book a professional?',
        a: 'Browse verified professionals, view their profiles and reviews, then send a request to the pro you like — or post a request and let pros send you quotes. When you accept a quote, we place a temporary hold of 15% of the price on your card to secure the booking.',
      },
      {
        q: 'Can I cancel a booking?',
        a: 'Yes, until the job starts: open the booking and select "Cancel". If you cancel 24 hours or more before the scheduled time, the hold is released and you pay nothing. If you cancel later, the hold amount is paid to the pro as compensation. Rescheduling isn\'t available in the app yet — to move a booking, cancel it (free 24 hours or more before) and book a new time.',
      },
      {
        q: 'What happens if the pro doesn\'t show up?',
        a: 'If the pro hasn\'t arrived 30 minutes after the scheduled time, you can report a no-show from the booking page. The hold on your card is released in full and you are not charged. You can then book another pro.',
      },
    ],
  },
  {
    id: 'payments',
    icon: CreditCard,
    title: 'Payments & refunds',
    desc: 'When you are charged, cancellations, and refunds.',
    faqs: [
      {
        q: 'When am I charged?',
        a: 'At booking we place a temporary hold of 15% of the price on your card to secure the booking — nothing is charged yet. When the pro marks the job done, you confirm it (or it is confirmed automatically within 3 days if you don\'t respond). You\'re then charged the full amount (price + 15% service fee) and the hold is released. Payments are processed by Stripe, a licensed payment provider.',
      },
      {
        q: 'What is the 15% service fee?',
        a: 'It is Aladdin\'s fee for running the marketplace, paid by the customer on top of the pro\'s price and shown before you book. Pros keep 100% of their price.',
      },
      {
        q: 'Something went wrong with my job. What can I do?',
        a: 'Report a problem from the booking page before you confirm the job is complete. You are not charged while our team reviews it with you and the pro. Depending on the outcome, you are charged in full, charged a reduced amount, or the hold is released or the payment refunded. Refunds go back to your original payment method through Stripe.',
      },
    ],
  },
  {
    id: 'account',
    icon: UserCircle,
    title: 'My account',
    desc: 'Managing your profile, email, and notification settings.',
    faqs: [
      {
        q: 'How do I change my email or password?',
        a: 'Go to Account Settings from your dashboard. You can update your email, password, and notification preferences there.',
      },
      {
        q: 'How do I delete my account?',
        a: 'Contact support@aladdin.lt with a deletion request. We\'ll process it within 30 days in accordance with GDPR. Completed booking records are retained for legal and tax purposes.',
      },
    ],
  },
  {
    id: 'pros',
    icon: Wrench,
    title: 'For professionals',
    desc: 'Verification, leads, payouts, and your Pro dashboard.',
    faqs: [
      {
        q: 'How do I join as a professional?',
        a: 'Visit our For Professionals page and create an account. Upload your ID and a selfie for our team to review — only verified pros appear in search and can send quotes. To get paid, connect a Stripe account from your Earnings page.',
      },
      {
        q: 'When and how do I get paid?',
        a: 'When a job is confirmed complete, the customer is charged and your price is paid to your connected Stripe account. Stripe pays it out to your bank account on your Stripe payout schedule. You can track earnings in your Pro Dashboard.',
      },
      {
        q: 'What is the platform fee?',
        a: 'You keep 100% of your price. Aladdin\'s 15% service fee is paid by the customer. There are no monthly fees, no lead purchase fees, and no setup costs.',
      },
    ],
  },
  {
    id: 'safety',
    icon: ShieldCheck,
    title: 'Trust & safety',
    desc: 'How we verify pros and what to do if something goes wrong.',
    faqs: [
      {
        q: 'How are professionals verified?',
        a: 'Every pro uploads an ID document and a selfie, which our team reviews. Only verified pros appear in search and can send quotes, and they display a verified badge on their profile. We also review every report from customers.',
      },
      {
        q: 'What should I do if I feel unsafe?',
        a: 'If you ever feel unsafe during a service, leave the situation and call emergency services if needed. Then contact us at support@aladdin.lt — we treat all safety reports as urgent and investigate immediately.',
      },
    ],
  },
];

/* The contact card has no FAQ body — it targets the contact section below. */
const CONTACT_CARD = {
  id: 'contact',
  icon: MessageCircle,
  title: 'Contact us',
  desc: 'Reach our support team directly by email.',
};

const CARDS = [
  ...TOPICS.map(({ id, icon, title, desc }) => ({ id, icon, title, desc })),
  CONTACT_CARD,
];

export default function SupportPage() {
  return (
    <div className="min-h-screen bg-card">

      <SiteNav />

      {/* Hero */}
      <section className="pt-16 sm:pt-24 pb-16 sm:pb-20 bg-canvas">
        <div className="max-w-2xl mx-auto px-4 sm:px-6 text-center">
          <p className="text-2xs font-bold text-brand uppercase tracking-[0.15em] mb-5">Help centre</p>
          <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-ink leading-[1.08] mb-5">
            How can we help?
          </h1>
          <p className="text-ink-sub text-base sm:text-lg leading-relaxed max-w-md mx-auto">
            Find answers to common questions below, or get in touch with our support team directly.
          </p>
        </div>
      </section>

      {/* Topic index — one row per topic on mobile, a card grid from sm up */}
      <section className="py-10 sm:py-14 bg-card border-y border-border-dim">
        <div className="max-w-4xl mx-auto px-4 sm:px-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
            {CARDS.map(({ id, icon: Icon, title, desc }) => (
              <a
                key={id}
                href={`#${id}`}
                className="group flex items-center gap-4 sm:block bg-canvas rounded-card border border-border-dim p-4 sm:p-5 hover:border-brand/30 hover:shadow-elevated transition-all duration-150"
              >
                <div className="w-10 h-10 bg-brand-muted rounded-input flex items-center justify-center shrink-0 sm:mb-3">
                  <Icon className="w-5 h-5 text-brand" strokeWidth={1.5} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-sm text-ink mb-1 group-hover:text-brand transition-colors">{title}</p>
                  <p className="text-xs text-ink-sub leading-relaxed">{desc}</p>
                </div>
                <ChevronRight className="w-4 h-4 text-ink-dim shrink-0 sm:hidden" strokeWidth={2} />
              </a>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ sections — each topic card lands on one of these */}
      <section className="py-16 sm:py-24 bg-canvas">
        <div className="max-w-2xl mx-auto px-4 sm:px-6 space-y-12 sm:space-y-14">
          {TOPICS.map(({ id, icon: Icon, title, faqs }) => (
            <section key={id} id={id} className="scroll-mt-24">
              <div className="flex items-center gap-3 mb-4">
                <div className="w-8 h-8 bg-brand-muted rounded-input flex items-center justify-center shrink-0">
                  <Icon className="w-4 h-4 text-brand" strokeWidth={1.75} />
                </div>
                <h2 className="font-bold text-lg tracking-tight text-ink">{title}</h2>
              </div>

              <div className="space-y-2">
                {faqs.map(({ q, a }) => (
                  <details
                    key={q}
                    className="group bg-card rounded-card border border-border-dim px-5 py-4 sm:px-6"
                  >
                    <summary className="flex items-start justify-between gap-3 text-sm font-bold text-ink cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                      <span className="min-w-0">{q}</span>
                      <ChevronDown
                        className="w-4 h-4 text-ink-dim shrink-0 mt-0.5 transition-transform duration-150 group-open:rotate-180"
                        strokeWidth={2}
                      />
                    </summary>
                    <p className="text-sm text-ink-sub leading-relaxed pt-2">{a}</p>
                  </details>
                ))}
              </div>
            </section>
          ))}
        </div>
      </section>

      {/* Contact */}
      <section id="contact" className="scroll-mt-24 py-16 sm:py-24 bg-card">
        <div className="max-w-xl mx-auto px-4 sm:px-6">
          <div className="bg-canvas rounded-card border border-border-dim shadow-elevated px-6 py-10 sm:px-10 sm:py-12 text-center">
            <div className="w-12 h-12 bg-brand-muted rounded-card flex items-center justify-center mx-auto mb-5">
              <MessageCircle className="w-6 h-6 text-brand" strokeWidth={1.5} />
            </div>
            <h2 className="text-2xl font-bold tracking-tight text-ink mb-2">Still need help?</h2>
            <p className="text-ink-sub text-sm leading-relaxed mb-6 max-w-xs mx-auto">
              Email our support team and we&apos;ll get back to you as soon as we can.
            </p>
            <a
              href="mailto:support@aladdin.lt"
              className={buttonVariants({ variant: 'primary', size: 'lg' })}
            >
              <MessageCircle className="w-4 h-4" />
              Email support@aladdin.lt
            </a>
          </div>
        </div>
      </section>

      <SiteFooter />

    </div>
  );
}
