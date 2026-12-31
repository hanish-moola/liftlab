import { weekBounds } from "../../core/time";
import type { Workout } from "../../core/types";

export type Week = { count: number; goal?: number };

export function weeklyProgress(workouts: readonly Workout[], now: number, zone: string, goal?: number): Week {
  const { start } = weekBounds(now, zone);
  const count = workouts.filter(w => w.startTime >= start && w.startTime < now).length;
  return { count, goal };
}
