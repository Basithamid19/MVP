// The worked example told across the homepage (How it works → trust panel).
// Amounts come from lib/fees.ts, so both sections always agree with each other
// and with what the payment code would charge.
import { feeBreakdown } from '@/lib/fees';

export const EXAMPLE = feeBreakdown(80);
export const eur = (n: number) => `€${Number.isInteger(n) ? n : n.toFixed(2)}`;
