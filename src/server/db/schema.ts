import { sql } from "drizzle-orm";
import { reactions as vocabulary, type ReactionId } from "../../components/crew/reactions";
import {
  check, doublePrecision, foreignKey, index, integer, jsonb, pgTable, primaryKey, text,
  timestamp, unique, uniqueIndex, uuid,
} from "drizzle-orm/pg-core";
import type {
  CallVoidReason, Evidence, ExerciseType, LedgerReason, Line, Market, Odds,
  SetType, Side, Stake, Unit, VoidReason,
} from "../../core/types";

const instant = (name: string) => timestamp(name, { withTimezone: true });
const id = () => uuid("id").defaultRandom().primaryKey();

// Server access only. No policies for public API roles.
export const users = pgTable("users", {
  id: id(),
  displayName: text("display_name").notNull(),
  timeZone: text("time_zone").notNull(),
  unit: text("unit").$type<Unit>().notNull(),
}).enableRLS();

const userId = (name = "user_id") => uuid(name).notNull().references(() => users.id, { onDelete: "cascade" });

export const connections = pgTable("connections", {
  userId: userId().primaryKey(),
  hevyUserId: text("hevy_user_id").notNull().unique(),
  accessTokenEncrypted: text("access_token_encrypted").notNull(),
  refreshTokenEncrypted: text("refresh_token_encrypted").notNull(),
  expiresAt: instant("expires_at").notNull(),
  refreshFailedAt: instant("refresh_failed_at"),
  refreshRetryAt: instant("refresh_retry_at"),
  refreshFailures: integer("refresh_failures").default(0).notNull(),
  syncPage: integer("sync_page").default(1),
  eventsSince: instant("events_since"),
}).enableRLS();

export const sessions = pgTable("sessions", {
  tokenHash: text("token_hash").primaryKey(),
  userId: userId(),
  expiresAt: instant("expires_at").notNull(),
}).enableRLS();

// Hevy IDs (including custom templates) are scoped to the importing lifter.
export const exercises = pgTable("exercises", {
  lifterId: userId("lifter_id"),
  templateId: text("template_id").notNull(),
  title: text("title").notNull(),
  type: text("type").$type<ExerciseType>().notNull(),
  primaryMuscle: text("primary_muscle"),
}, t => [primaryKey({ columns: [t.lifterId, t.templateId] })]).enableRLS();

export const workouts = pgTable("workouts", {
  lifterId: userId("lifter_id"),
  id: text("id").notNull(),
  startTime: instant("start_time").notNull(),
  createdAt: instant("created_at"),
  updatedAt: instant("updated_at").notNull(),
}, t => [
  primaryKey({ columns: [t.lifterId, t.id] }),
  index("workouts_history").on(t.lifterId, t.startTime),
]).enableRLS();

export const sets = pgTable("sets", {
  lifterId: uuid("lifter_id").notNull(),
  workoutId: text("workout_id").notNull(),
  // Derive from the exercise and set indices within this workout.
  id: text("id").notNull(),
  templateId: text("template_id").notNull(),
  type: text("type").$type<SetType>().notNull(),
  weightKg: doublePrecision("weight_kg"),
  reps: integer("reps"),
}, t => [
  primaryKey({ columns: [t.lifterId, t.workoutId, t.id] }),
  foreignKey({
    name: "sets_workout_fk", columns: [t.lifterId, t.workoutId],
    foreignColumns: [workouts.lifterId, workouts.id],
  }).onDelete("cascade"),
  foreignKey({
    name: "sets_exercise_fk", columns: [t.lifterId, t.templateId],
    foreignColumns: [exercises.lifterId, exercises.templateId],
  }).onDelete("cascade"),
]).enableRLS();

export const lines = pgTable("lines", {
  id: id(),
  lifterId: userId("lifter_id"),
  market: text("market").$type<Market>().notNull(),
  templateId: text("template_id"),
  calledKg: doublePrecision("called_kg"),
  line: doublePrecision("line"),
  winningNumber: integer("winning_number"),
  estimate: doublePrecision("estimate"),
  goal: integer("goal"),
  recentBestKg: doublePrecision("recent_best_kg"),
  maxAllowedKg: doublePrecision("max_allowed_kg"),
  odds: jsonb("odds").$type<Odds>().notNull(),
  p: doublePrecision("p"),
  ruleVersion: text("rule_version").notNull(),
  unit: text("unit").$type<Unit>().notNull(),
  timeZone: text("time_zone").notNull(),
  openedAt: instant("opened_at").notNull(),
  locksAt: instant("locks_at"),
  expiresAt: instant("expires_at").notNull(),
  status: text("status").$type<Line["status"]>().notNull().default("open"),
  settledAt: instant("settled_at"),
  winner: text("winner").$type<Side>(),
  resultValue: doublePrecision("result_value"),
  voidReason: text("void_reason").$type<VoidReason>(),
  // A deletion can void a result while its evidence still identifies the workout.
  workoutId: text("workout_id"),
  evidence: jsonb("evidence").$type<readonly Evidence[]>(),
}, t => [
  check("exercise_requires_template", sql`${t.market} not in ('lift', 'exercise_volume', 'step_up') or ${t.templateId} is not null`),
  uniqueIndex("open_line_per_exercise").on(t.lifterId, t.market, t.templateId)
    .where(sql`${t.status} = 'open' and ${t.market} in ('lift', 'exercise_volume')`),
  uniqueIndex("open_line_per_market").on(t.lifterId, t.market)
    .where(sql`${t.status} = 'open' and ${t.market} not in ('lift', 'exercise_volume')`),
]).enableRLS();

export const ringLifts = pgTable("ring_lifts", {
  lifterId: userId("lifter_id"),
  templateId: text("template_id").notNull(),
  addedAt: instant("added_at").notNull(),
  removedAt: instant("removed_at"),
}, t => [primaryKey({ columns: [t.lifterId, t.templateId, t.addedAt] })]).enableRLS();

// Survives disconnect only until the end of the paid week. No user, exercise,
// workout or points data, just a keyed digest to suppress duplicate awards.
export const ringReceipts = pgTable("ring_receipts", {
  digest: text("digest").primaryKey(),
  expiresAt: instant("expires_at").notNull(),
}).enableRLS();

export const pauses = pgTable("pauses", {
  lifterId: userId("lifter_id"),
  start: instant("start").notNull(),
  end: instant("end"),
}, t => [primaryKey({ columns: [t.lifterId, t.start] })]).enableRLS();

export const goals = pgTable("goals", {
  lifterId: userId("lifter_id"),
  weekStart: instant("week_start").notNull(),
  targetWorkouts: integer("target_workouts").notNull(),
}, t => [primaryKey({ columns: [t.lifterId, t.weekStart] })]).enableRLS();

export const badges = pgTable("badges", {
  lifterId: userId("lifter_id"),
  type: text("type").notNull(),
  earnedAt: instant("earned_at").notNull(),
}, t => [primaryKey({ columns: [t.lifterId, t.type, t.earnedAt] })]).enableRLS();

export const crews = pgTable("crews", {
  id: id(),
  inviteToken: text("invite_token").notNull(),
}, t => [
  // A partial index preserves uniqueness without making the token a foreign
  // key target. Rotation can coexist with KEY SHARE from ledger and call inserts.
  uniqueIndex("crews_invite_token_idx").on(t.inviteToken).where(sql`${t.inviteToken} is not null`),
]).enableRLS();

export const memberships = pgTable("memberships", {
  crewId: uuid("crew_id").notNull().references(() => crews.id),
  userId: userId(),
  role: text("role").notNull(),
}, t => [primaryKey({ columns: [t.crewId, t.userId] })]).enableRLS();

export const shares = pgTable("shares", {
  lifterId: userId("lifter_id"),
  crewId: uuid("crew_id").notNull().references(() => crews.id),
  market: text("market").$type<Market | "ring">().notNull(),
  enabledAt: instant("enabled_at").notNull(),
  disabledAt: instant("disabled_at"),
}, t => [primaryKey({ columns: [t.lifterId, t.crewId, t.market, t.enabledAt] })]).enableRLS();

export const reactions = pgTable("reactions", {
  crewId: uuid("crew_id").notNull(),
  userId: uuid("user_id").notNull(),
  lineId: uuid("line_id").notNull().references(() => lines.id, { onDelete: "cascade" }),
  reaction: text("reaction").$type<ReactionId>().notNull(),
}, t => [
  primaryKey({ columns: [t.crewId, t.userId, t.lineId] }),
  foreignKey({
    name: "reaction_member_fk", columns: [t.crewId, t.userId],
    foreignColumns: [memberships.crewId, memberships.userId],
  }).onDelete("cascade"),
  check("reaction_id", sql`${t.reaction} in (${sql.join(
    Object.keys(vocabulary).map(id => sql.raw(`'${id.replaceAll("'", "''")}'`)), sql`, `,
  )})`),
]).enableRLS();

export const calls = pgTable("calls", {
  id: id(),
  lineId: uuid("line_id").notNull().references(() => lines.id, { onDelete: "cascade" }),
  callerId: userId("caller_id"),
  crewId: uuid("crew_id").references(() => crews.id),
  side: text("side").$type<Side>().notNull(),
  stake: integer("stake").$type<Stake>().notNull(),
  placedAt: instant("placed_at").notNull(),
  result: text("result").$type<"win" | "loss" | "void">(),
  voidReason: text("void_reason").$type<CallVoidReason>(),
}, t => [
  unique().on(t.lineId, t.callerId),
  check("calls_stake", sql`${t.stake} in (10, 50, 100)`),
  check("calls_side", sql`${t.side} in ('over', 'under')`),
  check("calls_result", sql`${t.result} in ('win', 'loss', 'void')`),
]).enableRLS();

export const ledger = pgTable("ledger", {
  idempotencyKey: text("idempotency_key").primaryKey(),
  userId: userId(),
  crewId: uuid("crew_id").references(() => crews.id),
  amount: integer("amount").notNull(),
  reason: text("reason").$type<LedgerReason>().notNull(),
  // Compact linked entries into carried_forward before deleting calls.
  callId: uuid("call_id").references(() => calls.id),
  createdAt: instant("created_at").notNull(),
}, t => [
  index("ledger_balance").on(t.userId, t.crewId),
  check("ledger_reason", sql`${t.reason} in (
    'opening_balance', 'stake', 'payout', 'refund', 'reversal',
    'top_up', 'season_reset', 'goal_bonus', 'ring', 'carried_forward'
  )`),
]).enableRLS();

export const jobs = pgTable("jobs", {
  id: id(),
  type: text("type").notNull(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
  workoutId: text("workout_id"),
  runAt: instant("run_at").defaultNow().notNull(),
  attempts: integer("attempts").default(0).notNull(),
  lockedAt: instant("locked_at"),
}, t => [index("jobs_due").on(t.runAt)]).enableRLS();

export const webhookEvents = pgTable("webhook_events", {
  userId: userId(),
  type: text("type").notNull(),
  workoutId: text("workout_id").notNull(),
  receivedAt: instant("received_at").defaultNow().notNull(),
}, t => [primaryKey({ columns: [t.userId, t.type, t.workoutId] })]).enableRLS();

export const rateWindows = pgTable("rate_windows", {
  key: text("key").primaryKey(),
  startedAt: instant("started_at").notNull(),
  requests: integer("requests").notNull(),
  blockedUntil: instant("blocked_until"),
}).enableRLS();
