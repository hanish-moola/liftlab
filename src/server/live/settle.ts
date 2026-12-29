import { createHmac } from "node:crypto";
import { eq } from "drizzle-orm";
import { goalFor } from "../../core/live";
import { ringPayouts } from "../../core/rust/bank";
import { goalBonusEntries, ringEntries, type BalanceAccount } from "../../core/settle/ledger";
import { balanceChecks, settleGoalBonus, settleLine, type WorkoutEvent } from "../../core/settle/settle";
import { weekBounds, type Bounds } from "../../core/time";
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

function weeklyEntry(account: BalanceAccount, templateId: string | null, start: number, timeZone: string) {
  return templateId === null
    ? goalBonusEntries(account, account.userId, start, start, timeZone)[0]!
    : ringEntries(account, templateId, start, 0, start, timeZone)[0]!;
}

function receipt(hevyUserId: string, templateId: string | null, at: number, timeZone: string) {
  const key = process.env.HEVY_TOKEN_KEY;
  if (!key) throw new Error("Missing token key");
  // Use the ledger's local calendar week identity even if the reconnect
  // changed time zone or generated a new internal user ID.
  const entry = weeklyEntry({ userId: hevyUserId, crewId: null }, templateId, at, timeZone);
  return createHmac("sha256", key).update(entry.idempotencyKey).digest("hex");
}

export async function checkWeeklyReceipt(tx: Tx, state: State, hevyUserId: string, templateId: string | null) {
  const { timeZone, now, solo } = state;
  const { start } = weekBounds(now, timeZone);
  const digest = receipt(hevyUserId, templateId, start, timeZone);
  const [paid] = await tx.select().from(ringReceipts).where(eq(ringReceipts.digest, digest));
  // Record a zero-value marker now, even if the first qualifying workout
  // arrives after the external receipt expires and gets cleaned up.
  if (paid) await append(tx, state, [{ ...weeklyEntry(solo, templateId, start, timeZone), amount: 0, createdAt: now }]);
}

async function claim(tx: Tx, state: State, hevyUserId: string, templateId: string | null, week: Bounds) {
  if (week.end <= state.now) return true;
  const digest = receipt(hevyUserId, templateId, week.start, state.timeZone);
  const claimed = await tx.insert(ringReceipts).values({ digest, expiresAt: new Date(week.end) })
    .onConflictDoNothing().returning();
  return claimed.length > 0;
}

export async function awards(tx: Tx, state: State, hevyUserId: string, at = state.now) {
  const { now, timeZone, solo, history, recipients } = state;
  const goal = goalFor(state.goals, at, timeZone);
  // The solo entry fixes the recipients at first award. Deletions do not
  // revoke a goal bonus, and a later join or retry cannot pay it again.
  const key = goal && weeklyEntry(solo, null, goal.weekStart, timeZone).idempotencyKey;
  if (goal && !state.ledger.some(e => e.idempotencyKey === key)) {
    const bonus = settleGoalBonus({ ...state, goal, workouts: history, recipients });
    if (bonus.length && await claim(tx, state, hevyUserId, null, weekBounds(at, timeZone))) {
      await append(tx, state, bonus);
    }
  }
  const shared = recipients.filter(m => m.userId === solo.userId && m.ring);
  for (const award of ringPayouts(state, state.lifts, now)) {
    const week = weekBounds(award.startTime, timeZone);
    const entries = ringEntries(solo, award.templateId, week.start, award.points, now, timeZone);
    if (state.ledger.some(e => e.idempotencyKey === entries[0]!.idempotencyKey)) continue;
    if (await claim(tx, state, hevyUserId, award.templateId, week)) {
      await append(tx, state, [
        ...balanceChecks(state, shared, timeZone), ...entries,
        ...shared.flatMap(account => ringEntries(account, award.templateId, week.start, award.points, now, timeZone)),
      ]);
    }
  }
}
