-- Payments lifecycle (Dec 2026 founder decisions — see lib/booking-lifecycle.ts).
--
--   • Customer pays Aladdin's 15% fee on top of the provider's price; provider
--     commission is 0%. At booking a card AUTHORISATION (hold) for the fee
--     amount is placed and the card is saved; nothing is captured.
--   • When the job is confirmed complete the full customer total is charged
--     off-session and the hold is released.
--   • Provider marks done → customer confirms or reports a problem; a daily
--     cron auto-confirms after 48h with no open dispute.
--
-- Idempotent per this folder's convention: ADD COLUMN IF NOT EXISTS, CREATE
-- TABLE/INDEX IF NOT EXISTS, FK inside a duplicate_object-guarded DO block.
-- Every read site of these columns keeps a P2022 fallback, so a DB that is
-- behind on this migration degrades instead of erroring.

-- ─── CustomerProfile ─────────────────────────────────────────────────────
ALTER TABLE "CustomerProfile" ADD COLUMN IF NOT EXISTS "stripeCustomerId" TEXT;

-- ─── Booking ─────────────────────────────────────────────────────────────
ALTER TABLE "Booking" ADD COLUMN IF NOT EXISTS "canceledBy" TEXT;
ALTER TABLE "Booking" ADD COLUMN IF NOT EXISTS "completionRequestedAt" TIMESTAMP(3);
ALTER TABLE "Booking" ADD COLUMN IF NOT EXISTS "completionPhotos" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Booking" ADD COLUMN IF NOT EXISTS "completedAt" TIMESTAMP(3);
ALTER TABLE "Booking" ADD COLUMN IF NOT EXISTS "proposedAmount" DOUBLE PRECISION;
ALTER TABLE "Booking" ADD COLUMN IF NOT EXISTS "proposedReason" TEXT;
ALTER TABLE "Booking" ADD COLUMN IF NOT EXISTS "autoConfirmed" BOOLEAN NOT NULL DEFAULT false;

-- ─── Payment ─────────────────────────────────────────────────────────────
ALTER TABLE "Payment" ADD COLUMN IF NOT EXISTS "stripePaymentMethodId" TEXT;
ALTER TABLE "Payment" ADD COLUMN IF NOT EXISTS "holdAuthorizedAt" TIMESTAMP(3);
ALTER TABLE "Payment" ADD COLUMN IF NOT EXISTS "holdExpiredAt" TIMESTAMP(3);
ALTER TABLE "Payment" ADD COLUMN IF NOT EXISTS "refundedAmount" DOUBLE PRECISION;
ALTER TABLE "Payment" ADD COLUMN IF NOT EXISTS "failureReason" TEXT;

-- ─── Dispute ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "Dispute" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "openedByUserId" TEXT NOT NULL,
    "openedByRole" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "evidenceUrls" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "resolution" TEXT,
    "refundAmount" DOUBLE PRECISION,
    "resolutionNote" TEXT,
    "resolvedByUserId" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Dispute_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "Dispute_bookingId_idx" ON "Dispute"("bookingId");

DO $$ BEGIN
  ALTER TABLE "Dispute"
    ADD CONSTRAINT "Dispute_bookingId_fkey"
    FOREIGN KEY ("bookingId") REFERENCES "Booking"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ─── StripeEvent (webhook idempotency) ───────────────────────────────────
CREATE TABLE IF NOT EXISTS "StripeEvent" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StripeEvent_pkey" PRIMARY KEY ("id")
);
