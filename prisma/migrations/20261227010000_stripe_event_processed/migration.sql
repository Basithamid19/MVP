-- Payments hardening (follow-up to 20261227000000_payments_lifecycle).
--
--   • StripeEvent.processedAt — the webhook inserts the event row unprocessed
--     and stamps processedAt only after the handler succeeded. A redelivered
--     event whose row is still unprocessed and older than 5 minutes (crash /
--     timeout mid-processing) is reprocessed instead of being skipped forever.
--     Existing rows are deliberately NOT backfilled: a row left behind by a
--     crash under the old code must stay eligible for reprocessing (handlers
--     are idempotent, so reprocessing a completed event is harmless).
--   • Dispute.resolvingAt — dedicated, expiring (10 min) lock for an admin
--     resolution in flight. resolvedAt is now written only on completion; OPEN
--     disputes left with resolvedAt set by a crashed resolution under the old
--     code are unlocked here.
--   • Payment follow-up columns — PAYMENT_FAILED reminders/escalation and the
--     legacy PAID reconciliation marker.
--
-- Idempotent: ADD COLUMN IF NOT EXISTS; the UPDATE only touches rows that are
-- still in the stale state, so re-running it is a no-op. Every read site keeps
-- a P2022 fallback (lib/prisma-errors.ts lists these column names).

-- ─── StripeEvent ─────────────────────────────────────────────────────────
ALTER TABLE "StripeEvent" ADD COLUMN IF NOT EXISTS "processedAt" TIMESTAMP(3);

-- ─── Dispute ─────────────────────────────────────────────────────────────
ALTER TABLE "Dispute" ADD COLUMN IF NOT EXISTS "resolvingAt" TIMESTAMP(3);

UPDATE "Dispute"
   SET "resolvedAt" = NULL, "resolvedByUserId" = NULL
 WHERE "status" = 'OPEN' AND "resolvedAt" IS NOT NULL;

-- ─── Payment ─────────────────────────────────────────────────────────────
ALTER TABLE "Payment" ADD COLUMN IF NOT EXISTS "paymentFailedAt" TIMESTAMP(3);
ALTER TABLE "Payment" ADD COLUMN IF NOT EXISTS "paymentRemindersSent" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Payment" ADD COLUMN IF NOT EXISTS "lastPaymentReminderAt" TIMESTAMP(3);
ALTER TABLE "Payment" ADD COLUMN IF NOT EXISTS "paymentEscalatedAt" TIMESTAMP(3);
ALTER TABLE "Payment" ADD COLUMN IF NOT EXISTS "reconciledAt" TIMESTAMP(3);
