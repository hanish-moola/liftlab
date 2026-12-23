import { randomUUID } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { goalFor, openLiveLine, setGoal, type Opening } from "../../core/live";
import { projectRing } from "../../core/rust/projection";
import { pausedSince, selectRingLift } from "../../core/rust/value";
import { validateCall } from "../../core/settle/calls";
import { balance, stakeEntries } from "../../core/settle/ledger";
import type { Call, Side, Stake } from "../../core/types";
import type { Database } from "../db";
import { calls, goals, lines, pauses, ringLifts } from "../db/schema";
import { append } from "./accounts";
import { awards, checkWeeklyReceipt, settle } from "./settle";
import { loadState, lockConnection } from "./state";

export type Action =
  | { action: "read" | "pause" | "resume" }
  | { action: "goal"; targetWorkouts: number; nextWeek?: boolean }
  | { action: "ring"; templateId: string; replaceTemplateId?: string }
  | ({ action: "open" } & Opening)
  | { action: "call"; lineId: string; side: Side; stake: Stake };

export class Refused extends Error {}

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
      if (!request.nextWeek) await checkWeeklyReceipt(tx, state, connection.hevyUserId, null);
    }
    await awards(tx, state, connection.hevyUserId);
    switch (request.action) {
      case "read":
        return {
          balance: balance(state.ledger, solo), paused, unit: state.unit, timeZone,
          goal: goalFor(state.goals, now, timeZone), ring: projectRing(state, state.lifts, now),
          lines: state.lines, calls: state.calls.filter(c => c.callerId === lifterId),
          workouts: state.history, exercises: state.exercises,
        };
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
        await tx.insert(lines).values({
          ...line, openedAt: new Date(line.openedAt), expiresAt: new Date(line.expiresAt),
          locksAt: line.locksAt === null ? null : new Date(line.locksAt), settledAt: null,
        });
        return line;
      }
      case "call": {
        const line = state.lines.find(l => l.id === request.lineId);
        if (!line) throw new Refused("Unknown line");
        const call: Call = {
          id: randomUUID(), lineId: line.id, callerId: lifterId, crewId: null,
          placedAt: now, stake: request.stake, side: request.side,
        };
        try { validateCall(line, call, state.calls); }
        catch (error) { throw new Refused((error as Error).message); }
        const entries = stakeEntries(state.ledger, call);
        await tx.insert(calls).values({ ...call, placedAt: new Date(now) });
        await append(tx, state, entries);
        return call;
      }
      default: return { ok: true };
    }
  });
}
