import { DAYS_PER_WEEK, GUARDRAILS, RUST } from "../core/config";
import { daysBetween } from "../core/time";
import { generateHistory } from "./generate";

// Drop recent sets from one invented account, keeping the generator's dates and loads.
const gaps = new Map([
  ["sample-squat", RUST.graceDays + (RUST.fresh - RUST.floor) * RUST.daysPerPoint],
  ["sample-assisted-pull-up", GUARDRAILS.absenceDays + DAYS_PER_WEEK],
  ["sample-raise", RUST.graceDays + RUST.daysPerPoint],
  ["sample-push-up", DAYS_PER_WEEK],
  ["sample-bench", 0],
]);

export function sampleRing() {
  const { workouts, lifterId, timeZone, unit, asOf: now } = generateHistory("steady");
  const history = workouts.map(workout => {
    const days = daysBetween(workout.startTime, now, timeZone);
    const sets = workout.sets.filter(({ exercise }) =>
      days >= (gaps.get(exercise.templateId) ?? Infinity)
    );
    return { ...workout, sets };
  });
  const lifts = Array.from(gaps.keys(), templateId => ({
    lifterId, templateId, addedAt: history[0]!.startTime, removedAt: null,
  }));
  return { context: { lifterId, timeZone, history, pauses: [] }, lifts, unit, now };
}
