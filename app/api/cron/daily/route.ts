import { NextResponse } from 'next/server';
import {
  autoConfirmDue,
  reauthorizeDueHolds,
  reconcileLegacyPayments,
  remindFailedPayments,
  sweepCanceledBookings,
} from '@/lib/booking-lifecycle';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// GET /api/cron/daily — Vercel Cron (vercel.json "crons", 06:00 UTC daily).
// Auth: `Authorization: Bearer ${CRON_SECRET}` (Vercel sends this header
// automatically when CRON_SECRET is set). 401 otherwise — and 401 when
// CRON_SECRET is unset, so the endpoint is never open.
//
// Time-budgeted runner: the function may run 60s; no task STARTS a new item
// after BUDGET_MS (45s), so one slow task can't starve the others or get the
// whole run killed mid-item. Every task is batch-limited and idempotent; what
// is left over is reported (`remaining: true` / `skipped`) and picked up by
// the next run. Order = most time-critical first:
//   1. reauthorizeDueHolds     — renew holds for jobs in the next 48h (an
//                                authorisation lapses after ~7 days).
//   2. autoConfirmDue          — completion requested AND job scheduled ≥ 48h
//                                ago, no OPEN dispute → confirm + charge (lands
//                                48–72h after the request; copy says "within
//                                3 days"); re-runs interrupted charges.
//   3. sweepCanceledBookings   — CANCELED bookings still holding money get the
//                                release / fee their cancellation implies.
//   4. remindFailedPayments    — PAYMENT_FAILED: daily reminder up to 7 days,
//                                then one AdminTicket + provider notice.
//   5. reconcileLegacyPayments — legacy PAID / PROCESSING rows checked against
//                                Stripe; uncollected balances → PAYMENT_FAILED.
// Response: { ok, ranAt, elapsedMs, reauthorize, autoConfirm, sweepCanceled,
//             paymentReminders, reconcileLegacy, skipped: string[] }
const BUDGET_MS = 45_000;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const header = request.headers.get('authorization') ?? '';
  if (!secret || header !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const started = Date.now();
  const deadline = started + BUDGET_MS;
  const now = new Date(started);
  const out: Record<string, unknown> = { ok: true, ranAt: now.toISOString() };
  const skipped: string[] = [];

  const tasks: [string, () => Promise<unknown>][] = [
    ['reauthorize', () => reauthorizeDueHolds(now, 25, deadline)],
    ['autoConfirm', () => autoConfirmDue(now, 25, deadline)],
    ['sweepCanceled', () => sweepCanceledBookings(now, 25, deadline)],
    ['paymentReminders', () => remindFailedPayments(now, 50, deadline)],
    ['reconcileLegacy', () => reconcileLegacyPayments(now, 25, deadline)],
  ];
  for (const [name, run] of tasks) {
    if (Date.now() > deadline) { skipped.push(name); continue; }
    try {
      out[name] = await run();
    } catch (err) {
      console.error(`[cron/daily] ${name} failed:`, err);
      out.ok = false;
      out[name] = { error: err instanceof Error ? err.message : String(err) };
    }
  }
  out.skipped = skipped;
  out.elapsedMs = Date.now() - started;
  return NextResponse.json(out, { status: out.ok ? 200 : 500 });
}
