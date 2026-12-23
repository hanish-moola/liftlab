CREATE TABLE "badges" (
	"lifter_id" uuid NOT NULL,
	"type" text NOT NULL,
	"earned_at" timestamp with time zone NOT NULL,
	CONSTRAINT "badges_lifter_id_type_earned_at_pk" PRIMARY KEY("lifter_id","type","earned_at")
);
--> statement-breakpoint
ALTER TABLE "badges" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "calls" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"line_id" uuid NOT NULL,
	"caller_id" uuid NOT NULL,
	"crew_id" uuid,
	"side" text NOT NULL,
	"stake" integer NOT NULL,
	"placed_at" timestamp with time zone NOT NULL,
	"result" text,
	"void_reason" text,
	CONSTRAINT "calls_line_id_caller_id_unique" UNIQUE("line_id","caller_id"),
	CONSTRAINT "calls_stake" CHECK ("calls"."stake" in (10, 50, 100)),
	CONSTRAINT "calls_side" CHECK ("calls"."side" in ('over', 'under')),
	CONSTRAINT "calls_result" CHECK ("calls"."result" in ('win', 'loss', 'void'))
);
--> statement-breakpoint
ALTER TABLE "calls" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "connections" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"hevy_user_id" text NOT NULL,
	"access_token_encrypted" text NOT NULL,
	"refresh_token_encrypted" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"refresh_failed_at" timestamp with time zone,
	"sync_page" integer DEFAULT 1,
	"events_since" timestamp with time zone,
	CONSTRAINT "connections_hevy_user_id_unique" UNIQUE("hevy_user_id")
);
--> statement-breakpoint
ALTER TABLE "connections" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "crews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"invite_token" text NOT NULL,
	CONSTRAINT "crews_invite_token_unique" UNIQUE("invite_token")
);
--> statement-breakpoint
ALTER TABLE "crews" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "exercises" (
	"lifter_id" uuid NOT NULL,
	"template_id" text NOT NULL,
	"title" text NOT NULL,
	"type" text NOT NULL,
	"primary_muscle" text,
	CONSTRAINT "exercises_lifter_id_template_id_pk" PRIMARY KEY("lifter_id","template_id")
);
--> statement-breakpoint
ALTER TABLE "exercises" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "goals" (
	"lifter_id" uuid NOT NULL,
	"week_start" timestamp with time zone NOT NULL,
	"target_workouts" integer NOT NULL,
	CONSTRAINT "goals_lifter_id_week_start_pk" PRIMARY KEY("lifter_id","week_start")
);
--> statement-breakpoint
ALTER TABLE "goals" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"type" text NOT NULL,
	"user_id" uuid,
	"workout_id" text,
	"run_at" timestamp with time zone DEFAULT now() NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"locked_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "jobs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "ledger" (
	"idempotency_key" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"crew_id" uuid,
	"amount" integer NOT NULL,
	"reason" text NOT NULL,
	"call_id" uuid,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "ledger_reason" CHECK ("ledger"."reason" in (
    'opening_balance', 'stake', 'payout', 'refund', 'reversal',
    'top_up', 'season_reset', 'goal_bonus', 'ring', 'carried_forward'
  ))
);
--> statement-breakpoint
ALTER TABLE "ledger" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"lifter_id" uuid NOT NULL,
	"market" text NOT NULL,
	"template_id" text,
	"called_kg" double precision,
	"line" double precision,
	"winning_number" integer,
	"estimate" double precision,
	"goal" integer,
	"recent_best_kg" double precision,
	"max_allowed_kg" double precision,
	"odds" jsonb NOT NULL,
	"p" double precision,
	"rule_version" text NOT NULL,
	"unit" text NOT NULL,
	"time_zone" text NOT NULL,
	"opened_at" timestamp with time zone NOT NULL,
	"locks_at" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"settled_at" timestamp with time zone,
	"winner" text,
	"result_value" double precision,
	"void_reason" text,
	"workout_id" text,
	"evidence" jsonb,
	CONSTRAINT "exercise_requires_template" CHECK ("lines"."market" not in ('lift', 'exercise_volume', 'step_up') or "lines"."template_id" is not null)
);
--> statement-breakpoint
ALTER TABLE "lines" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "memberships" (
	"crew_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" text NOT NULL,
	CONSTRAINT "memberships_crew_id_user_id_pk" PRIMARY KEY("crew_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "memberships" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "pauses" (
	"lifter_id" uuid NOT NULL,
	"start" timestamp with time zone NOT NULL,
	"end" timestamp with time zone,
	CONSTRAINT "pauses_lifter_id_start_pk" PRIMARY KEY("lifter_id","start")
);
--> statement-breakpoint
ALTER TABLE "pauses" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "rate_windows" (
	"key" text PRIMARY KEY NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"requests" integer NOT NULL,
	"blocked_until" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "rate_windows" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "ring_lifts" (
	"lifter_id" uuid NOT NULL,
	"template_id" text NOT NULL,
	"added_at" timestamp with time zone NOT NULL,
	"removed_at" timestamp with time zone,
	CONSTRAINT "ring_lifts_lifter_id_template_id_added_at_pk" PRIMARY KEY("lifter_id","template_id","added_at")
);
--> statement-breakpoint
ALTER TABLE "ring_lifts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "sessions" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "sessions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "sets" (
	"lifter_id" uuid NOT NULL,
	"workout_id" text NOT NULL,
	"id" text NOT NULL,
	"template_id" text NOT NULL,
	"type" text NOT NULL,
	"weight_kg" double precision,
	"reps" integer,
	CONSTRAINT "sets_lifter_id_workout_id_id_pk" PRIMARY KEY("lifter_id","workout_id","id")
);
--> statement-breakpoint
ALTER TABLE "sets" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "shares" (
	"lifter_id" uuid NOT NULL,
	"crew_id" uuid NOT NULL,
	"market" text NOT NULL,
	"enabled_at" timestamp with time zone NOT NULL,
	"disabled_at" timestamp with time zone,
	CONSTRAINT "shares_lifter_id_crew_id_market_enabled_at_pk" PRIMARY KEY("lifter_id","crew_id","market","enabled_at")
);
--> statement-breakpoint
ALTER TABLE "shares" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"display_name" text NOT NULL,
	"time_zone" text NOT NULL,
	"unit" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "webhook_events" (
	"user_id" uuid NOT NULL,
	"type" text NOT NULL,
	"workout_id" text NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "webhook_events_user_id_type_workout_id_pk" PRIMARY KEY("user_id","type","workout_id")
);
--> statement-breakpoint
ALTER TABLE "webhook_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "workouts" (
	"lifter_id" uuid NOT NULL,
	"id" text NOT NULL,
	"start_time" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "workouts_lifter_id_id_pk" PRIMARY KEY("lifter_id","id")
);
--> statement-breakpoint
ALTER TABLE "workouts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "badges" ADD CONSTRAINT "badges_lifter_id_users_id_fk" FOREIGN KEY ("lifter_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calls" ADD CONSTRAINT "calls_line_id_lines_id_fk" FOREIGN KEY ("line_id") REFERENCES "public"."lines"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calls" ADD CONSTRAINT "calls_caller_id_users_id_fk" FOREIGN KEY ("caller_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calls" ADD CONSTRAINT "calls_crew_id_crews_id_fk" FOREIGN KEY ("crew_id") REFERENCES "public"."crews"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "connections" ADD CONSTRAINT "connections_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exercises" ADD CONSTRAINT "exercises_lifter_id_users_id_fk" FOREIGN KEY ("lifter_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goals" ADD CONSTRAINT "goals_lifter_id_users_id_fk" FOREIGN KEY ("lifter_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger" ADD CONSTRAINT "ledger_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger" ADD CONSTRAINT "ledger_crew_id_crews_id_fk" FOREIGN KEY ("crew_id") REFERENCES "public"."crews"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger" ADD CONSTRAINT "ledger_call_id_calls_id_fk" FOREIGN KEY ("call_id") REFERENCES "public"."calls"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lines" ADD CONSTRAINT "lines_lifter_id_users_id_fk" FOREIGN KEY ("lifter_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_crew_id_crews_id_fk" FOREIGN KEY ("crew_id") REFERENCES "public"."crews"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pauses" ADD CONSTRAINT "pauses_lifter_id_users_id_fk" FOREIGN KEY ("lifter_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ring_lifts" ADD CONSTRAINT "ring_lifts_lifter_id_users_id_fk" FOREIGN KEY ("lifter_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sets" ADD CONSTRAINT "sets_workout_fk" FOREIGN KEY ("lifter_id","workout_id") REFERENCES "public"."workouts"("lifter_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sets" ADD CONSTRAINT "sets_exercise_fk" FOREIGN KEY ("lifter_id","template_id") REFERENCES "public"."exercises"("lifter_id","template_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shares" ADD CONSTRAINT "shares_lifter_id_users_id_fk" FOREIGN KEY ("lifter_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shares" ADD CONSTRAINT "shares_crew_id_crews_id_fk" FOREIGN KEY ("crew_id") REFERENCES "public"."crews"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webhook_events" ADD CONSTRAINT "webhook_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workouts" ADD CONSTRAINT "workouts_lifter_id_users_id_fk" FOREIGN KEY ("lifter_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "jobs_due" ON "jobs" USING btree ("run_at");--> statement-breakpoint
CREATE INDEX "ledger_balance" ON "ledger" USING btree ("user_id","crew_id");--> statement-breakpoint
CREATE UNIQUE INDEX "open_line_per_exercise" ON "lines" USING btree ("lifter_id","market","template_id") WHERE "lines"."status" = 'open' and "lines"."market" in ('lift', 'exercise_volume');--> statement-breakpoint
CREATE UNIQUE INDEX "open_line_per_market" ON "lines" USING btree ("lifter_id","market") WHERE "lines"."status" = 'open' and "lines"."market" not in ('lift', 'exercise_volume');--> statement-breakpoint
CREATE INDEX "workouts_history" ON "workouts" USING btree ("lifter_id","start_time");