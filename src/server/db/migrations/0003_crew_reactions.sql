CREATE TABLE "reactions" (
	"crew_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"line_id" uuid NOT NULL,
	"reaction" text NOT NULL,
	CONSTRAINT "reactions_crew_id_user_id_line_id_pk" PRIMARY KEY("crew_id","user_id","line_id"),
	CONSTRAINT "reaction_id" CHECK ("reactions"."reaction" in ('receipts', 'bold', 'ink', 'replay', 'weather', 'minute', 'aged', 'plot', 'silence', 'math', 'cinema', 'guess', 'quote', 'ruler', 'rerun', 'science', 'record', 'chalk', 'close', 'chef'))
);
--> statement-breakpoint
ALTER TABLE "reactions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "reactions" ADD CONSTRAINT "reactions_line_id_lines_id_fk" FOREIGN KEY ("line_id") REFERENCES "public"."lines"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reactions" ADD CONSTRAINT "reaction_member_fk" FOREIGN KEY ("crew_id","user_id") REFERENCES "public"."memberships"("crew_id","user_id") ON DELETE cascade ON UPDATE no action;