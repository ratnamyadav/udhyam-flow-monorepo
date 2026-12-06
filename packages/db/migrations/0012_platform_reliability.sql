-- Platform reliability: notification outbox, missing indexes, and the SQL
-- twin of normalizePhoneForMatch (packages/api/src/whatsapp/inbound.ts) used
-- by the WhatsApp inbound phone index. Keep the function in sync with
-- src/constraints.ts (FUNCTIONS_SQL) and the TypeScript original.
CREATE OR REPLACE FUNCTION normalize_phone_for_match(raw text) RETURNS text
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
$$;
--> statement-breakpoint
CREATE TABLE "notification_outbox" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"booking_id" text,
	"kind" text NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"result" jsonb,
	"next_attempt_at" timestamp DEFAULT now() NOT NULL,
	"claimed_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"sent_at" timestamp,
	CONSTRAINT "notification_outbox_status_check" CHECK ("notification_outbox"."status" IN ('pending', 'sent', 'failed', 'skipped'))
);
--> statement-breakpoint
ALTER TABLE "notification_outbox" ADD CONSTRAINT "notification_outbox_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "notification_outbox_kind_booking_uniq" ON "notification_outbox" USING btree ("kind","booking_id") WHERE booking_id IS NOT NULL;--> statement-breakpoint
CREATE INDEX "notification_outbox_due_idx" ON "notification_outbox" USING btree ("next_attempt_at") WHERE status = 'pending';--> statement-breakpoint
CREATE INDEX "account_user_id_idx" ON "account" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "session_user_id_idx" ON "session" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "verification_identifier_idx" ON "verification" USING btree ("identifier");--> statement-breakpoint
CREATE INDEX "booking_hold_expiry_idx" ON "booking" USING btree ("hold_expires_at") WHERE status = 'pending_payment';--> statement-breakpoint
CREATE INDEX "booking_reminder_due_idx" ON "booking" USING btree ("slot_start") WHERE status = 'confirmed' AND reminder_sent_at IS NULL;--> statement-breakpoint
CREATE INDEX "booking_phone_match_idx" ON "booking" USING btree (normalize_phone_for_match("customer_phone"),"slot_start") WHERE status = 'confirmed';--> statement-breakpoint
CREATE INDEX "invoice_org_created_idx" ON "invoice" USING btree ("organization_id","created_at");--> statement-breakpoint
CREATE INDEX "invoice_provider_external_idx" ON "invoice" USING btree ("provider","external_id");--> statement-breakpoint
CREATE INDEX "membership_payment_org_paid_idx" ON "membership_payment" USING btree ("organization_id","paid_at");