import { createHmac } from "node:crypto";
import { eq } from "drizzle-orm";
import { goalFor } from "../../core/live";
import { ringPayouts } from "../../core/rust/bank";
import { ringEntries } from "../../core/settle/ledger";
import { settleGoalBonus, settleLine, type WorkoutEvent } from "../../core/settle/settle";
import { weekBounds } from "../../core/time";
import { calls, lines, ringReceipts } from "../db/schema";
import { append, type Tx } from "./accounts";
import type { State } from "./state";

export async function settle(tx: Tx, state: State, event?: WorkoutEvent) {
  for (const [index, line] of state.lines.entries()) {
    if (!event && line.status !== "open") continue;
    const plan = settleLine({ ...state, workouts: state.history, line, event });
    const next = plan.line;
    if (next === line) continue;
    const locksAt = next.locksAt === null ? null : new Date(next.locksAt);
    if (next.status === "open") {
      if (next.locksAt !== line.locksAt) await tx.update(lines).set({ locksAt }).where(eq(lines.id, line.id));
    } else {
      const { status, winner, resultValue, voidReason, workoutId, evidence } = next;
      await tx.update(lines).set({
        locksAt, status, winner, resultValue, voidReason, workoutId, evidence, settledAt: new Date(next.settledAt),
      }).where(eq(lines.id, line.id));
      for (const { callId, ...values } of plan.calls) {
        await tx.update(calls).set(values).where(eq(calls.id, callId));
        Object.assign(state.calls.find(c => c.id === callId)!, values);
      }
      state.openCalls = state.openCalls.filter(c => c.lineId !== line.id);
      await append(tx, state, plan.entries);
    }
    state.lines[index] = next;
  }
}

function receipt(hevyUserId: string, templateId: string, at: number, timeZone: string) {
  const key = process.env.HEVY_TOKEN_KEY;
  if (!key) throw new Error("Missing token key");
  // Use the ledger's local calendar week identity even if the reconnect
  // changed time zone or generated a new internal user ID.
  const [entry] = ringEntries({ userId: hevyUserId, crewId: null }, templateId, at, 0, at, timeZone);
  return createHmac("sha256", key).update(entry!.idempotencyKey).digest("hex");
}

export async function checkRingPick(tx: Tx, state: State, hevyUserId: string, templateId: string) {
  const { timeZone, now, solo } = state;
  const { start } = weekBounds(now, timeZone);
  const digest = receipt(hevyUserId, templateId, start, timeZone);
  const [paid] = await tx.select().from(ringReceipts).where(eq(ringReceipts.digest, digest));
  // Record a zero-value marker now, even if the first qualifying workout
  // arrives after the external receipt expires and gets cleaned up.
  if (paid) await append(tx, state, ringEntries(solo, templateId, start, 0, now, timeZone));
}

export async function awards(tx: Tx, state: State, hevyUserId: string, at = state.now) {
  const { now, timeZone, solo, history } = state;
  const goal = goalFor(state.goals, at, timeZone);
  if (goal) {
    await append(tx, state, settleGoalBonus({ ...state, goal, workouts: history, recipients: [] }));
  }
  for (const award of ringPayouts(state, state.lifts, now)) {
    const week = weekBounds(award.startTime, timeZone);
    const entries = ringEntries(solo, award.templateId, week.start, award.points, now, timeZone);
    if (state.ledger.some(e => e.idempotencyKey === entries[0]!.idempotencyKey)) continue;
    if (week.end > now) {
      const digest = receipt(hevyUserId, award.templateId, week.start, timeZone);
      const claimed = await tx.insert(ringReceipts).values({ digest, expiresAt: new Date(week.end) })
        .onConflictDoNothing().returning();
      if (!claimed.length) continue;
    }
    await append(tx, state, entries);
  }
}
