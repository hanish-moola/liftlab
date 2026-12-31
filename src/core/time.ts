import { DAY_MS, DAYS_PER_WEEK, WEEK } from "./config";
import type { Instant } from "./types";

/** Half-open interval [start, end). */
export interface Bounds {
  start: Instant;
  end: Instant;
}

function dateFormatter(timeZone: string): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat("en-US", {
    timeZone, year: "numeric", month: "numeric", day: "numeric",
  });
}

// Represent a calendar date as UTC midnight for date arithmetic only.
// Elapsed time between actual local midnights need not be a whole day.
function localDate(format: Intl.DateTimeFormat, instant: Instant): number {
  const parts = format.formatToParts(instant);
  const read = (type: "year" | "month" | "day") =>
    Number(parts.find(part => part.type === type)?.value);
  return Date.UTC(read("year"), read("month") - 1, read("day"));
}

/** Guardrails and rust count days away by the signed difference in local calendar dates. */
export function daysBetween(from: Instant, to: Instant, timeZone: string): number {
  const format = dateFormatter(timeZone);
  return (localDate(format, to) - localDate(format, from)) / DAY_MS;
}

// Search by date, so skipped or repeated midnights use the first real
// instant of the new date. All zone offsets are within a day of UTC.
function startOfDate(format: Intl.DateTimeFormat, date: number): Instant {
  let low = date - DAY_MS;
  let high = date + DAY_MS;
  while (low < high) {
    const mid = low + Math.floor((high - low) / 2);
    if (localDate(format, mid) < date) low = mid + 1;
    else high = mid;
  }
  return low;
}

function bounds(now: Instant, timeZone: string, offset: number, period: "day" | "week"): Bounds {
  if (!Number.isInteger(offset)) throw new RangeError("Expected a whole calendar offset");
  const format = dateFormatter(timeZone);
  const today = localDate(format, now);
  const weekday = new Date(today).getUTCDay() || DAYS_PER_WEEK;
  const days = period === "week" ? DAYS_PER_WEEK : 1;
  const elapsed = period === "week" ? (weekday - WEEK.openingDay + DAYS_PER_WEEK) % DAYS_PER_WEEK : 0;
  const first = today + (offset * days - elapsed) * DAY_MS;
  return {
    start: startOfDate(format, first),
    end: startOfDate(format, first + days * DAY_MS),
  };
}

export function dayBounds(now: Instant, timeZone: string, offset = 0): Bounds {
  return bounds(now, timeZone, offset, "day");
}

/** Monday through Sunday in the lifter's zone. Offset -1 gives the last full week. */
export function weekBounds(now: Instant, timeZone: string, offset = 0): Bounds {
  return bounds(now, timeZone, offset, "week");
}
