// Payment.status vocabulary — single source of truth. Client-safe (no server
// imports) so pages and components can gate on the same sets the API uses.
//
// The column is a plain string; these are the only values the lifecycle module
// (lib/booking-lifecycle.ts) writes.

export const PAYMENT_STATUS = {
  /** Booking created, hold not yet placed. */
  PENDING: 'PENDING',
  /**
   * Booking secured: the fee hold is authorised and the card is saved. Name
   * kept from the old deposit flow (existing rows + chat gating depend on it).
   * Legacy rows written before 20261227 hold a CAPTURED 20% deposit under this
   * status — see settleFinalCharge in lib/booking-lifecycle.ts.
   */
  DEPOSIT_HELD: 'DEPOSIT_HELD',
  /** Full customer total captured. */
  PAID: 'PAID',
  /** Completion charge failed; customer must pay via a Stripe-hosted page. */
  PAYMENT_FAILED: 'PAYMENT_FAILED',
  /** Hold released, nothing charged. */
  RELEASED: 'RELEASED',
  /** Hold captured as late-cancel / customer no-show fee (100% to provider). */
  CANCELLATION_FEE: 'CANCELLATION_FEE',
  /** Part of a captured amount refunded. */
  PARTIAL_REFUND: 'PARTIAL_REFUND',
  /** Captured amount fully refunded. */
  REFUNDED: 'REFUNDED',
  /** A Stripe operation failed; an AdminTicket was created. */
  ACTION_REQUIRED: 'ACTION_REQUIRED',
  /**
   * LEGACY — written by the pre-20261227 completion code ("payment processing").
   * Never written any more; read-only for old rows (those bookings are
   * COMPLETED, so they count as confirmed).
   */
  PROCESSING: 'PROCESSING',
} as const;

export type PaymentStatus = (typeof PAYMENT_STATUS)[keyof typeof PAYMENT_STATUS];

/**
 * Booking secured — gates chat unlock, job start, and "confirmed" UI. A failed
 * completion charge still counts (the job happened). PROCESSING is the legacy
 * equivalent of PAID for rows written by the old completion code.
 */
export const CONFIRMED_PAYMENT_STATUSES: string[] = [
  PAYMENT_STATUS.DEPOSIT_HELD,
  PAYMENT_STATUS.PAID,
  PAYMENT_STATUS.PAYMENT_FAILED,
  PAYMENT_STATUS.PROCESSING,
];

/** Money has been captured (fully or partly) and may be refunded. */
export const CAPTURED_PAYMENT_STATUSES: string[] = [
  PAYMENT_STATUS.PAID,
  PAYMENT_STATUS.CANCELLATION_FEE,
  PAYMENT_STATUS.PARTIAL_REFUND,
];

/** Terminal: the final charge is done — never overwrite with a pre-charge status. */
export const SETTLED_PAYMENT_STATUSES: string[] = [
  PAYMENT_STATUS.PAID,
  PAYMENT_STATUS.PARTIAL_REFUND,
  PAYMENT_STATUS.REFUNDED,
];

export function isConfirmedPaymentStatus(status: string | null | undefined): boolean {
  return !!status && CONFIRMED_PAYMENT_STATUSES.includes(status);
}

export const CANCELED_BY = {
  CUSTOMER: 'CUSTOMER',
  PROVIDER: 'PROVIDER',
  ADMIN: 'ADMIN',
  CUSTOMER_NO_SHOW: 'CUSTOMER_NO_SHOW',
  PROVIDER_NO_SHOW: 'PROVIDER_NO_SHOW',
} as const;

export const DISPUTE_STATUS = { OPEN: 'OPEN', RESOLVED: 'RESOLVED' } as const;

export const DISPUTE_RESOLUTION = {
  CHARGE_FULL: 'CHARGE_FULL',
  PARTIAL_REFUND: 'PARTIAL_REFUND',
  FULL_REFUND: 'FULL_REFUND',
  /** Admin closes the dispute with a note; no money moves. Allowed in any payment state. */
  CLOSE_NO_ACTION: 'CLOSE_NO_ACTION',
} as const;

export type DisputeResolution = (typeof DISPUTE_RESOLUTION)[keyof typeof DISPUTE_RESOLUTION];

/** Customer confirm/report window after the provider marks the job done. */
export const COMPLETION_WINDOW_HOURS = 48;
/** A customer may report a provider no-show this long after the scheduled time. */
export const PROVIDER_NO_SHOW_GRACE_MINUTES = 30;
/** Free cancellation up to this many hours before the job. */
export const FREE_CANCEL_HOURS = 24;
