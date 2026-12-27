import SiteNav from '@/components/SiteNav';
import SiteFooter from '@/components/SiteFooter';
import { LegalDoc } from '@/components/marketing';
import type { LegalSection } from '@/components/marketing';

/* Payment, cancellation and dispute wording must match the payments spec
 * (hold at booking → full charge after confirmed completion). Do not add
 * promises (satisfaction pledges, cover schemes, vetting we don't perform,
 * refund windows) that no product mechanism backs. */
const SECTIONS: LegalSection[] = [
  {
    id: 'acceptance',
    title: '1. Acceptance of Terms',
    blocks: [
      { type: 'p', text: 'By accessing or using the Aladdin platform ("Aladdin", "we", "our", "us"), including our website and mobile applications, you agree to be bound by these Terms of Service. If you do not agree to these terms, please do not use the platform.' },
      { type: 'p', text: 'These terms apply to all users of the platform, including customers who book services and professionals who provide services ("Providers").' },
    ],
  },
  {
    id: 'services',
    title: '2. Platform Services',
    blocks: [
      { type: 'p', text: 'Aladdin is a marketplace that connects customers with independent service providers. We do not ourselves provide home services. Providers are independent contractors and not employees, agents, or representatives of Aladdin.' },
      { type: 'p', text: 'Aladdin acts as an intermediary: the Provider, not Aladdin, provides the service and is responsible for its quality, safety and legality, and for the accuracy of their listing. We facilitate bookings and payments and review disputes between customers and Providers.' },
    ],
  },
  {
    id: 'accounts',
    title: '3. User Accounts',
    blocks: [
      { type: 'p', text: 'To use certain features of the platform, you must create an account. You agree to:' },
      {
        type: 'ul',
        items: [
          'Provide accurate and complete registration information',
          'Keep your login credentials confidential and not share them with others',
          'Notify us immediately at support@aladdin.lt of any unauthorised access to your account',
          'Take responsibility for all activity that occurs under your account',
        ],
      },
      { type: 'p', text: 'You must be at least 18 years old to create an account. We reserve the right to suspend or terminate accounts that violate these terms.' },
    ],
  },
  {
    id: 'bookings',
    title: '4. Bookings & Payments',
    blocks: [
      { type: 'p', text: 'When you book a service through Aladdin, you enter into a contract directly with the Provider. Aladdin facilitates the booking and payment process.' },
      { type: 'p', text: 'Prices: each quote shows the Provider\'s price. Aladdin charges the customer a service fee of 15% of that price, shown before you book. Providers keep 100% of their price. All prices displayed include VAT where applicable.' },
      { type: 'p', text: 'Payments are processed by Stripe, a licensed payment provider. Aladdin does not hold customer funds.' },
      {
        type: 'ul',
        items: [
          'At booking: we place a temporary hold of 15% of the price on your card to secure the booking, and your card is saved for the final charge. Nothing is charged at this point.',
          'Completion: when the Provider marks the job as done, you can confirm it or report a problem. If you do neither, the job is confirmed automatically within 3 days of the Provider marking it done.',
          'Final charge: once the job is confirmed complete, you are charged the full amount (price + 15% service fee) and the hold is released.',
          'Price changes: the price only changes if the Provider proposes a new price and you approve it before the job is marked done. The final charge always uses the approved price.',
          'If the final charge fails, we will ask you to complete payment through a secure Stripe payment page.',
        ],
      },
    ],
  },
  {
    id: 'cancellations',
    title: '5. Cancellations, No-Shows & Disputes',
    blocks: [
      {
        type: 'ul',
        items: [
          'If you cancel 24 hours or more before the scheduled time, the hold is released and you pay nothing.',
          'If you cancel less than 24 hours before the scheduled time, or you are not there when the Provider arrives, the hold amount (15% of the price) is paid to the Provider as compensation.',
          'If the Provider cancels or does not show up, the hold is released in full.',
          'Once a job is in progress it cannot be cancelled; report a problem instead.',
        ],
      },
      { type: 'p', text: 'If something is wrong with a job, report a problem before confirming completion. You are not charged while our team reviews the dispute with you and the Provider. Depending on the outcome, the booking is charged in full, charged at a reduced amount, or released or refunded in full. Refunds are returned to your original payment method through Stripe.' },
    ],
  },
  {
    id: 'providers',
    title: '6. Provider Terms',
    blocks: [
      { type: 'p', text: 'Providers who join Aladdin agree to:' },
      {
        type: 'ul',
        items: [
          'Provide accurate information about their qualifications, services, and pricing',
          'Complete identity verification (ID document and selfie, reviewed by Aladdin) before appearing in search or sending quotes',
          'Hold any licences required for their trade',
          'Deliver services professionally and to the standard described in their profile',
          'Honour bookings they accept and provide adequate notice if unable to fulfil',
        ],
      },
      { type: 'p', text: 'Providers keep 100% of their agreed price; Aladdin\'s 15% service fee is paid by the customer. Payments are processed by Stripe, a licensed payment provider, and paid out to the Provider\'s connected bank account on their Stripe payout schedule. Providers must connect a Stripe account to receive payments.' },
      { type: 'p', text: 'Aladdin may suspend or remove Providers for customer complaints upheld after review, or for violation of these terms.' },
    ],
  },
  {
    id: 'prohibited',
    title: '7. Prohibited Conduct',
    blocks: [
      { type: 'p', text: 'You agree not to:' },
      {
        type: 'ul',
        items: [
          'Use the platform for any unlawful purpose or in violation of any applicable law',
          'Circumvent the platform by arranging payment directly with Providers outside of Aladdin for bookings initiated through the platform',
          'Post false, misleading, or fraudulent reviews or information',
          'Harass, threaten, or intimidate other users or Providers',
          'Attempt to gain unauthorised access to any part of the platform',
          'Use automated tools to scrape, crawl, or extract data from the platform',
        ],
      },
    ],
  },
  {
    id: 'liability',
    title: '8. Limitation of Liability',
    blocks: [
      { type: 'p', text: 'To the maximum extent permitted by applicable law, Aladdin shall not be liable for any indirect, incidental, special, consequential, or punitive damages arising from your use of the platform.' },
      { type: 'p', text: 'Our total liability to you for any claim arising out of or relating to these terms or the platform shall not exceed the amount you paid for the booking giving rise to the claim.' },
      { type: 'p', text: 'Nothing in these terms excludes or limits liability for death or personal injury caused by negligence, fraud, or any other liability that cannot be excluded by law.' },
    ],
  },
  {
    id: 'changes',
    title: '9. Changes to These Terms',
    blocks: [
      { type: 'p', text: 'We may update these Terms of Service from time to time. When we make material changes, we will notify you by email or by posting a notice on the platform. Your continued use of the platform after such notice constitutes your acceptance of the updated terms.' },
      { type: 'p', text: 'The date these terms were last updated is shown at the bottom of this page.' },
    ],
  },
  {
    id: 'contact',
    title: '10. Contact',
    blocks: [
      { type: 'p', text: 'If you have questions about these Terms of Service, please contact us at:' },
      { type: 'address', lines: ['Aladdin Marketplace', 'Vilnius, Lithuania', 'support@aladdin.lt'] },
    ],
  },
];

export default function TermsPage() {
  return (
    <div className="min-h-screen bg-card">

      <SiteNav />

      {/* Header */}
      <section className="pt-16 sm:pt-20 pb-10 sm:pb-14 bg-canvas border-b border-border-dim">
        <div className="max-w-5xl mx-auto px-4 sm:px-6">
          <div className="max-w-2xl">
            <p className="text-2xs font-bold text-brand uppercase tracking-[0.15em] mb-4">Legal</p>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-ink mb-4">
              Terms of Service
            </h1>
            <p className="text-ink-sub text-base leading-relaxed">
              Please read these terms carefully before using Aladdin. By using the platform you agree to be bound by them.
            </p>
            <p className="text-xs text-ink-dim mt-4">Last updated: 27 December 2026</p>
          </div>
        </div>
      </section>

      <LegalDoc sections={SECTIONS} />

      <SiteFooter />

    </div>
  );
}
