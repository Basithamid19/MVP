-- Payments hardening, round 2.
--
-- At most one OPEN dispute per booking, enforced by the database. Prisma
-- can't express a partial unique index, so it lives here only (documented on
-- model Dispute in schema.prisma); the app maps the resulting P2002 to
-- 409 DISPUTE_ALREADY_OPEN.
--
-- Idempotent:
--   1. Any pre-existing duplicate OPEN disputes (possible under the old
--      check-then-create code) are closed first — the oldest OPEN dispute per
--      booking stays open, the later ones are closed as CLOSE_NO_ACTION with a
--      note pointing at the survivor. Re-running finds no duplicates.
--   2. CREATE UNIQUE INDEX IF NOT EXISTS.

WITH ranked AS (
  SELECT "id", "bookingId",
         FIRST_VALUE("id") OVER (PARTITION BY "bookingId" ORDER BY "createdAt" ASC, "id" ASC) AS keep_id,
         ROW_NUMBER()      OVER (PARTITION BY "bookingId" ORDER BY "createdAt" ASC, "id" ASC) AS rn
    FROM "Dispute"
   WHERE "status" = 'OPEN'
)
UPDATE "Dispute" d
   SET "status" = 'RESOLVED',
       "resolution" = 'CLOSE_NO_ACTION',
       "resolutionNote" = 'Closed automatically: duplicate of open dispute ' || ranked.keep_id,
       "resolvedAt" = CURRENT_TIMESTAMP,
       "resolvingAt" = NULL
  FROM ranked
 WHERE d."id" = ranked."id" AND ranked.rn > 1;

CREATE UNIQUE INDEX IF NOT EXISTS "Dispute_one_open_per_booking"
    ON "Dispute"("bookingId") WHERE "status" = 'OPEN';
