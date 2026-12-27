// Marketplace money math — the ONLY place fee/hold/commission numbers live.
// Client-safe (no server imports) so UI surfaces can show the same figures the
// payment code charges.
//
// Founder decisions (Dec 2026):
//   • Aladdin's fee is 15%, paid by the CUSTOMER on top of the provider's price.
//   • Provider commission is 0% at launch ("you keep 100% of your price").
//   • At booking a card authorisation (hold) for the fee amount is placed; the
//     full customer total is charged only once the job is confirmed complete.
//
// Vocabulary:
//   price          Booking.totalAmount — the provider's agreed price.
//   fee            customerFee(price)  = price × CUSTOMER_FEE_RATE.
//   customerTotal  price + fee — what the customer is charged at completion.
//   holdAmount     price × HOLD_RATE — authorised at booking; captured only as a
//                  late-cancel / customer no-show fee.
//   providerNet    price − provider commission (= price at 0%).
//   Stripe application_fee_amount on the final charge = fee + commission.
//
// Every helper rounds to whole cents, and totals are assembled FROM cents, so
// customerTotal(p) === price + fee exactly and application fee + provider net
// always add up to the amount charged — no 1-cent drift between what the UI
// shows and what Stripe charges.

export const CUSTOMER_FEE_RATE = 0.15;
export const PROVIDER_COMMISSION_RATE = 0;
export const HOLD_RATE = CUSTOMER_FEE_RATE;

/** EUR → integer cents. The only sanctioned conversion for Stripe amounts. */
export function toCents(eur: number): number {
  return Math.round((Number(eur) || 0) * 100);
}

/** Integer cents → EUR. */
export function fromCents(cents: number): number {
  return Math.round(Number(cents) || 0) / 100;
}

function roundEur(eur: number): number {
  return fromCents(toCents(eur));
}

/** Aladdin's service fee, paid by the customer on top of the price. */
export function customerFee(price: number): number {
  return roundEur(price * CUSTOMER_FEE_RATE);
}

/** What the customer pays in total: price + service fee. */
export function customerTotal(price: number): number {
  return fromCents(toCents(price) + toCents(customerFee(price)));
}

/** The card authorisation placed at booking. */
export function holdAmount(price: number): number {
  return roundEur(price * HOLD_RATE);
}

/** Commission taken from the provider's price (0 at launch). */
export function providerCommission(price: number): number {
  return roundEur(price * PROVIDER_COMMISSION_RATE);
}

/** What the provider receives for a job at this price. */
export function providerNet(price: number): number {
  return fromCents(toCents(price) - toCents(providerCommission(price)));
}

/** Aladdin's revenue on a completed job: customer fee + provider commission. */
export function platformRevenue(price: number): number {
  return fromCents(toCents(customerFee(price)) + toCents(providerCommission(price)));
}

/** Stripe application_fee_amount (cents) for the final charge at this price. */
export function applicationFeeCents(price: number): number {
  return toCents(customerFee(price)) + toCents(providerCommission(price));
}

export type FeeBreakdown = {
  price: number;
  fee: number;
  customerTotal: number;
  holdAmount: number;
  providerNet: number;
  platformRevenue: number;
};

/** Every figure for one price, for display. */
export function feeBreakdown(price: number): FeeBreakdown {
  return {
    price: roundEur(price),
    fee: customerFee(price),
    customerTotal: customerTotal(price),
    holdAmount: holdAmount(price),
    providerNet: providerNet(price),
    platformRevenue: platformRevenue(price),
  };
}

export type CentsSplit = {
  totalCents: number;
  priceCents: number;
  feeCents: number;
  commissionCents: number;
  applicationFeeCents: number;
};

/**
 * Inverse of customerTotal, in cents: split a customer-facing total into the
 * provider price and Aladdin's fee so that priceCents + feeCents === totalCents
 * exactly. Used when an admin resolves a dispute with a partial refund before
 * the final charge: the customer pays (customerTotal − refund) and the fee is
 * recomputed on the reduced price rather than kept at the original figure.
 */
export function splitCustomerTotalCents(totalCents: number): CentsSplit {
  const total = Math.max(0, Math.round(totalCents));
  const priceCents = Math.round(total / (1 + CUSTOMER_FEE_RATE));
  const feeCents = total - priceCents;
  const commissionCents = toCents(fromCents(priceCents) * PROVIDER_COMMISSION_RATE);
  return {
    totalCents: total,
    priceCents,
    feeCents,
    commissionCents,
    applicationFeeCents: feeCents + commissionCents,
  };
}
