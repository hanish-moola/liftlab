import { randomUUID } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { habitBadges } from "../../core/badges";
import { goalFor, openLiveLine, setGoal, type Opening } from "../../core/live";
import { projectRing } from "../../core/rust/projection";
import { pausedSince, selectRingLift } from "../../core/rust/value";
import { validateCall } from "../../core/settle/calls";
import { balance, stakeEntries, type BalanceAccount } from "../../core/settle/ledger";
import { dayBounds, weekBounds } from "../../core/time";
import type { Call, Line, Side, Stake, Unit } from "../../core/types";
import type { Database } from "../db";
import { calls, goals, lines, pauses, ringLifts, users } from "../db/schema";
import { append, type Accounts, type Tx } from "./accounts";
import { awards, checkWeeklyReceipt, settle } from "./settle";
import { loadState, lockConnection } from "./state";

export type Action =
  | { action: "read" | "pause" | "resume" }
  | { action: "unit"; unit: Unit }
  | { action: "goal"; targetWorkouts: number; nextWeek?: boolean }
  | { action: "ring"; templateId: string; replaceTemplateId?: string }
  | ({ action: "open" } & Opening)
  | { action: "call"; lineId: string; side: Side; stake: Stake };

export class Refused extends Error {}

// Both entry points hold the line and account locks and have applied any
// outstanding balance checks. Only side and stake come from the request.
export async function placeCall(
  tx: Tx, state: Pick<Accounts, "ledger" | "calls">, line: Line, account: BalanceAccount,
  request: Pick<Call, "side" | "stake">, now: number,
) {
  const call: Call = {
    id: randomUUID(), lineId: line.id, callerId: account.userId, crewId: account.crewId,
    placedAt: now, stake: request.stake, side: request.side,
  };
  try { validateCall(line, call, state.calls); }
  catch (error) { throw new Refused((error as Error).message); }
  const entries = stakeEntries(state.ledger, call);
  await tx.insert(calls).values({ ...call, placedAt: new Date(now) });
  await append(tx, state, entries);
  return call;
}

// Only the authenticated session supplies lifterId. No client clock, terms,
// odds, balance, caller or account identifiers enter the core.
export function live(db: Database, lifterId: string, request: Action = { action: "read" }) {
  return db.transaction(async tx => {
    const connection = await lockConnection(tx, lifterId);
    if (!connection) throw new Refused("Disconnected");
    const state = await loadState(tx, lifterId);
    const { now, timeZone, solo } = state;
    const paused = pausedSince(state, now) !== null;
    if (request.action === "pause" && !paused) {
      await tx.insert(pauses).values({ lifterId, start: new Date(now) });
      state.pauses.push({ lifterId, start: now, end: null });
    }
    await settle(tx, state);
    if (request.action === "resume" && paused) {
      await tx.update(pauses).set({ end: new Date(now) })
        .where(and(eq(pauses.lifterId, lifterId), isNull(pauses.end)));
    }
    if (request.action === "goal") {
      const goal = setGoal(state, state.goals, request.targetWorkouts, now, request.nextWeek);
      await tx.insert(goals).values({ ...goal, weekStart: new Date(goal.weekStart) }).onConflictDoUpdate({
        target: [goals.lifterId, goals.weekStart], set: { targetWorkouts: goal.targetWorkouts },
      });
      state.goals = [...state.goals.filter(g => g.weekStart !== goal.weekStart), goal];
      if (!request.nextWeek) {
        // Saving a continuing target replaces any raise scheduled for Monday.
        const monday = weekBounds(now, timeZone).end;
        await tx.delete(goals).where(and(eq(goals.lifterId, lifterId), eq(goals.weekStart, new Date(monday))));
        state.goals = state.goals.filter(g => g.weekStart !== monday);
        await checkWeeklyReceipt(tx, state, connection.hevyUserId, null);
      }
    }
    await awards(tx, state, connection.hevyUserId);
    switch (request.action) {
      case "unit":
        await tx.update(users).set({ unit: request.unit }).where(eq(users.id, lifterId));
        return { ok: true };
      case "read": {
        const { start, end: monday } = weekBounds(now, timeZone);
        const weekLocked = now >= dayBounds(start, timeZone).end ||
          state.history.some(w => w.startTime >= start && w.startTime < now);
        // Put recently trained lifts first, then the rest of the Hevy catalog.
        const recent = new Map(state.history.flatMap(w => w.sets.map(s => [s.exercise.templateId, w.startTime] as const)));
        state.exercises.sort((a, b) => (recent.get(b.templateId) ?? 0) - (recent.get(a.templateId) ?? 0)
          || a.title.localeCompare(b.title));
        return {
          now, lifterId, reconnect: !!connection.refreshFailedAt, importing: connection.syncPage !== null,
          weekLocked, nextGoal: state.goals.find(g => g.weekStart === monday)?.targetWorkouts,
          pauses: state.pauses, lifts: state.lifts, badges: habitBadges(state),
          balance: balance(state.ledger, solo), paused, unit: state.unit, timeZone,
          goal: goalFor(state.goals, now, timeZone), ring: projectRing(state, state.lifts, now),
          lines: state.lines, calls: state.calls.filter(c => c.callerId === lifterId),
          workouts: state.history, exercises: state.exercises,
        };
      }
      case "ring": {
        const exercise = state.exercises.find(e => e.templateId === request.templateId);
        if (!exercise) throw new Refused("Unknown exercise");
        const result = selectRingLift(state, state.lifts, exercise, now, request.replaceTemplateId);
        if (!result.ok) return result;
        if (request.replaceTemplateId !== undefined) {
          await tx.update(ringLifts).set({ removedAt: new Date(now) }).where(and(
            eq(ringLifts.lifterId, lifterId), eq(ringLifts.templateId, request.replaceTemplateId),
            isNull(ringLifts.removedAt),
          ));
        }
        await tx.insert(ringLifts).values({ lifterId, templateId: exercise.templateId, addedAt: new Date(now) });
        await checkWeeklyReceipt(tx, state, connection.hevyUserId, exercise.templateId);
        return { ok: true };
      }
      case "open": {
        if (connection.refreshFailedAt) throw new Refused("Reconnect Hevy to open new lines.");
        if (connection.syncPage !== null) throw new Refused("History import pending");
        const line = openLiveLine(state, request, randomUUID(), now);
        if (line.kind === "no_line") return line;
        if (line.market === "week" && line.locksAt !== null && now > line.locksAt) {
          throw new Refused("Week calls are locked until next Monday.");
        }
        await tx.insert(lines).values({
          ...line, openedAt: new Date(line.openedAt), expiresAt: new Date(line.expiresAt),
          locksAt: line.locksAt === null ? null : new Date(line.locksAt), settledAt: null,
        });
        return line;
      }
      case "call": {
        const line = state.lines.find(l => l.id === request.lineId);
        if (!line) throw new Refused("Unknown line");
        return placeCall(tx, state, line, solo, request, now);
      }
      default: return { ok: true };
    }
  });
}

export type Snapshot = Extract<Awaited<ReturnType<typeof live>>, { balance: number }>;
