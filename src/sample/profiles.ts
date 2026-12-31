import { DAYS_PER_WEEK, GUARDRAILS, WEEK } from "../core/config";
import type { Unit } from "../core/types";

interface SampleProfile {
  readonly displayName: string;
  readonly unit: Unit;
  readonly timeZone: string;
  readonly weeklyGoal: number;
  /** Fictional workout dates, as calendar offsets before the requested date. */
  readonly daysAgo: readonly number[];
}

function regularDays(weeks: number, offsetDays = 0): number[] {
  return Array.from({ length: weeks }, (_, week) => {
    const offset = offsetDays + week * DAYS_PER_WEEK;
    return [offset + 1, offset + 4];
  }).flat();
}

function irregularDays(): number[] {
  // Some weeks are busy, some are empty. The pattern is invented for testing.
  const pattern = [[1, 2, 4, 5], [], [], [2], [1, 3, 5], [2, 5]];
  return Array.from({ length: 48 }, (_, week) =>
    pattern[week % pattern.length]!.map(day => week * DAYS_PER_WEEK + day),
  ).flat();
}

export const SAMPLE_PROFILES = {
  steady: {
    displayName: "Sample steady lifter",
    unit: "lb",
    timeZone: "America/New_York",
    weeklyGoal: WEEK.minGoal,
    // Leave room for more than a calendar year of historical rounds.
    daysAgo: regularDays(54),
  },
  irregular: {
    displayName: "Sample irregular lifter",
    unit: "kg",
    timeZone: "Europe/London",
    weeklyGoal: 3,
    daysAgo: irregularDays(),
  },
  returning: {
    displayName: "Sample returning lifter",
    unit: "kg",
    timeZone: "Europe/London",
    weeklyGoal: WEEK.minGoal,
    daysAgo: [
      ...regularDays(2),
      ...regularDays(25, GUARDRAILS.restartThroughDays + 4 * DAYS_PER_WEEK),
    ],
  },
  new: {
    displayName: "Sample new lifter",
    unit: "lb",
    timeZone: "America/New_York",
    weeklyGoal: WEEK.minGoal,
    daysAgo: regularDays(1),
  },
} as const satisfies Record<string, SampleProfile>;

export type SampleProfileId = keyof typeof SAMPLE_PROFILES;
