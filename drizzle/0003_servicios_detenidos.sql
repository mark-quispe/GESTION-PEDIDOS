ALTER TABLE "service_items" ADD COLUMN "paused_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "service_items" ADD COLUMN "pause_reason" text;--> statement-breakpoint
ALTER TABLE "service_items" ADD COLUMN "paused_until" text;