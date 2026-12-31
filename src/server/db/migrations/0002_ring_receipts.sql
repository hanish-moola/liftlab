CREATE TABLE "ring_receipts" (
	"digest" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ring_receipts" ENABLE ROW LEVEL SECURITY;