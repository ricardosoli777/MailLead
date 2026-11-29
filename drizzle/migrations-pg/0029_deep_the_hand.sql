CREATE TABLE "booking_payments" (
	"booking_id" text PRIMARY KEY NOT NULL,
	"provider" text NOT NULL,
	"provider_id" text,
	"amount" bigint NOT NULL,
	"currency" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"expires_at" bigint NOT NULL,
	"confirmation_token" text NOT NULL,
	"approval" boolean DEFAULT false NOT NULL,
	"error" text DEFAULT '' NOT NULL,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "booking_payments" ADD CONSTRAINT "booking_payments_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "booking_payments_provider_id_idx" ON "booking_payments" USING btree ("provider","provider_id");--> statement-breakpoint
CREATE INDEX "booking_payments_status_expires_idx" ON "booking_payments" USING btree ("status","expires_at");