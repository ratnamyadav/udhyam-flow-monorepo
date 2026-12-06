// Constraints drizzle-kit can't express. Applied by the custom migration in
// migrations/ (for `db:migrate`) and by `db:constraints` after `db:push`.
// Every statement is idempotent.

// SQL twin of normalizePhoneForMatch (packages/api/src/whatsapp/inbound.ts),
// used by the `booking_phone_match_idx` expression index. Must exist before
// drizzle-kit creates that index, so `db:push` applies FUNCTIONS_SQL first.
// Keep in sync with migrations/0012_platform_reliability.sql.
export const FUNCTIONS_SQL = [
  `CREATE OR REPLACE FUNCTION normalize_phone_for_match(raw text) RETURNS text
LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE AS $$
DECLARE
  d text;
BEGIN
  IF raw IS NULL THEN RETURN NULL; END IF;
  d := regexp_replace(raw, '[^0-9]', '', 'g');
  IF left(d, 2) = '00' THEN d := substr(d, 3); END IF;
  IF length(d) = 11 AND left(d, 1) = '0' THEN d := substr(d, 2); END IF;
  IF length(d) = 10 THEN d := '91' || d; END IF;
  IF length(d) >= 8 THEN RETURN d; END IF;
  RETURN NULL;
END
$$`,
];

// No two slot-occupying bookings for the same resource may overlap in time.
// This is the real double-booking guard: the application-level check in
// booking.create can race, this can't. Requires btree_gist for the `=`
// operator on text inside a GiST index.
export const CONSTRAINTS_SQL = [
  ...FUNCTIONS_SQL,
  'CREATE EXTENSION IF NOT EXISTS btree_gist',
  `DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'booking_no_overlap') THEN
    ALTER TABLE "booking" ADD CONSTRAINT "booking_no_overlap"
      EXCLUDE USING gist (
        "resource_id" WITH =,
        tsrange("slot_start", "slot_end", '[)') WITH &&
      )
      WHERE ("status" IN ('pending_payment', 'confirmed', 'completed', 'no_show'));
  END IF;
END $$`,
];
