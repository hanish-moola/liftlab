import { WEEK } from "./config";
import { openLiftLine } from "./lines/lift";
import { openSessionLine } from "./lines/session";
import { openStepUpLine } from "./lines/step-up";
import { openExerciseVolumeLine } from "./lines/volume";
import { openWeekLine } from "./lines/week";
import { pausedSince, type RustContext } from "./rust/value";
import { canOpenLine } from "./settle/calls";
import { resolveLine } from "./settle/resolve";
import { weekBounds } from "./time";
import type { Exercise, Goal, Instant, Line, NoLine, Unit } from "./types";

export type Opening =
  | { market: "session" | "week" }
  | { market: "lift"; templateId: string; calledKg: number }
  | { market: "step_up" | "exercise_volume"; templateId: string };

// A goal continues until changed. A raise can be scheduled for next Monday.
export function goalFor(goals: readonly Goal[], now: Instant, timeZone: string): Goal | null {
  const weekStart = weekBounds(now, timeZone).start;
  const latest = goals.filter(g => g.weekStart <= weekStart).sort((a, b) => b.weekStart - a.weekStart)[0];
  return latest ? { ...latest, weekStart } : null;
}

export function setGoal(context: RustContext, goals: readonly Goal[], targetWorkouts: number,
  now: Instant, nextWeek = false): Goal {
  if (!Number.isInteger(targetWorkouts) || targetWorkouts < WEEK.minGoal || targetWorkouts > WEEK.maxGoal) {
    throw new RangeError("Invalid weekly goal");
  }
  const { start, end } = weekBounds(now, context.timeZone);
  const current = goalFor(goals, now, context.timeZone);
  if (current && !nextWeek && now > start && targetWorkouts > current.targetWorkouts) {
    throw new RangeError("Cannot raise a goal mid-week");
  }
  return { lifterId: context.lifterId, weekStart: nextWeek ? end : start, targetWorkouts };
}

interface LiveContext extends RustContext {
  unit: Unit;
  exercises: readonly Exercise[];
  lines: readonly Line[];
  goals: readonly Goal[];
}

export function openLiveLine(context: LiveContext, request: Opening, id: string, now: Instant): Line | NoLine {
  const { lifterId, history, timeZone, unit, lines, pauses } = context;
  const { market } = request;
  const opening = { lifterId, id, timeZone, unit, openedAt: now };
  if (pausedSince(context, now) !== null) return { kind: "no_line", market, reason: "paused" };

  let line: Line | NoLine;
  if (request.market === "session") line = openSessionLine(history, opening);
  else if (request.market === "week") {
    const goal = goalFor(context.goals, now, timeZone)?.targetWorkouts;
    line = openWeekLine(history, { ...opening, goal });
  } else {
    const exercise = context.exercises.find(e => "templateId" in request && e.templateId === request.templateId);
    if (!exercise) return { kind: "no_line", market, reason: "ineligible_exercise" };
    if (request.market === "lift") {
      line = openLiftLine({ ...opening, history, exercise, calledKg: request.calledKg });
    } else if (request.market === "exercise_volume") {
      line = openExerciseVolumeLine(history, { ...opening, exercise });
    } else line = openStepUpLine({ ...opening, history, exercise, now });
  }
  if (line.kind === "no_line") return line;
  if (!canOpenLine(line, lines)) return { kind: "no_line", market, reason: "already_open" };
  // A deferred Week opening must already respect the first start and any pause.
  if (line.market !== "week") return line;
  const resolved = resolveLine(line, history, pauses, now);
  return resolved.status === "open" ? resolved : { kind: "no_line", market, reason: "paused" };
}
