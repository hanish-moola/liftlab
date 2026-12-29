import { and, eq, inArray, isNull } from "drizzle-orm";
import { crewEnabled } from "../../config/crew";
import { openingEntries } from "../../core/settle/ledger";
import { balanceChecks } from "../../core/settle/settle";
import type { Workout, WorkoutSet } from "../../core/types";
import { connections, exercises, goals, memberships, pauses, ringLifts, sets, shares, workouts } from "../db/schema";
import { append, lockAccounts, type Tx } from "./accounts";

export async function lockConnection(tx: Tx, userId: string) {
  const [row] = await tx.select().from(connections).where(eq(connections.userId, userId)).for("update");
  return row;
}

export async function loadState(tx: Tx, lifterId: string) {
  // Snapshot the roster and ring opt-ins together. Lock all possible award
  // recipients with callers in one order, including friends without Hevy.
  const mine = tx.select({ crewId: memberships.crewId }).from(memberships).where(eq(memberships.userId, lifterId));
  const roster = crewEnabled() ? await tx.select({
    userId: memberships.userId, crewId: memberships.crewId, ring: shares.enabledAt,
  }).from(memberships).leftJoin(shares, and(
    eq(shares.lifterId, lifterId), eq(shares.crewId, memberships.crewId),
    eq(shares.market, "ring"), isNull(shares.disabledAt),
  )).where(inArray(memberships.crewId, mine)) : [];
  const accounts = await lockAccounts(tx, lifterId, roster.map(m => m.userId));
  const recipients = roster.filter(m => accounts.accountTimeZones[m.userId]);
  const { timeZone, unit } = accounts.lifter;
  const now = Date.now();
  const rows = await tx.select().from(workouts).where(eq(workouts.lifterId, lifterId))
    .orderBy(workouts.startTime, workouts.id);
  const templates = await tx.select().from(exercises).where(eq(exercises.lifterId, lifterId));
  const byId = new Map(templates.map(e => [e.templateId, e]));
  const byWorkout = new Map<string, WorkoutSet[]>();
  for (const row of await tx.select().from(sets).where(eq(sets.lifterId, lifterId)).orderBy(sets.id)) {
    const list = byWorkout.get(row.workoutId) ?? [];
    list.push({ id: row.id, exercise: byId.get(row.templateId)!, type: row.type, weightKg: row.weightKg, reps: row.reps });
    byWorkout.set(row.workoutId, list);
  }
  const history: Workout[] = rows.map(w => ({
    id: w.id, lifterId, startTime: +w.startTime, createdAt: +(w.createdAt ?? w.updatedAt),
    updatedAt: +w.updatedAt, sets: byWorkout.get(w.id) ?? [],
  }));
  const rest = await tx.select().from(pauses).where(eq(pauses.lifterId, lifterId));
  const picks = await tx.select().from(ringLifts).where(eq(ringLifts.lifterId, lifterId));
  const targets = await tx.select().from(goals).where(eq(goals.lifterId, lifterId));
  await append(tx, accounts, openingEntries(accounts.solo, now));
  await append(tx, accounts, balanceChecks({ ...accounts, now }, [accounts.solo], timeZone));
  return {
    ...accounts, lifterId, unit, timeZone, now, history, exercises: templates, recipients,
    pauses: rest.map(p => ({ ...p, start: +p.start, end: p.end?.getTime() ?? null })),
    lifts: picks.map(p => ({ ...p, addedAt: +p.addedAt, removedAt: p.removedAt?.getTime() ?? null })),
    goals: targets.map(g => ({ ...g, weekStart: +g.weekStart })),
  };
}

export type State = Awaited<ReturnType<typeof loadState>>;
