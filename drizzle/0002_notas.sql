ALTER TABLE "job_notes" ADD COLUMN "kind" text DEFAULT 'apunte' NOT NULL;--> statement-breakpoint
ALTER TABLE "job_notes" ADD COLUMN "pinned" boolean DEFAULT false NOT NULL;