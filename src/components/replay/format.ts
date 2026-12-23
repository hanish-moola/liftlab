import type { ReplayCard } from "../../core/replay/replay";
import type { Instant, Unit } from "../../core/types";
import { announceRound, type RoundInput } from "../announcer/announcer";

export function formatDate(start: Instant, timeZone: string, short = false): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone, month: "short", day: "numeric", year: short ? undefined : "numeric",
  }).format(start);
}

const numbers = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const booth = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });

export function formatNumber(value: number): string {
  return numbers.format(value);
}

export function formatWeight(value: number, unit: Unit): string {
  return `${formatNumber(value)} ${unit}`;
}

export function formatSet(weight: number, reps: number, unit: Unit): string {
  return `${formatWeight(weight, unit)} × ${formatNumber(reps)}`;
}

export function valueUnit(card: ReplayCard, value: number): string {
  if (card.market === "session") return card.unit;
  return value === 1 ? "rep" : "reps";
}

export function formatValue(card: ReplayCard, value: number): string {
  return `${formatNumber(value)} ${valueUnit(card, value)}`;
}

export function resultDigits(card: ReplayCard, result: number): string {
  const digits = formatNumber(result);
  if (result !== card.line && digits === formatNumber(card.line)) {
    return (result > card.line ? ">" : "<") + digits;
  }
  return digits;
}

export function formatResult(card: ReplayCard, result: number): string {
  return `${resultDigits(card, result)} ${valueUnit(card, result)}`;
}

// A shorter readout would drop the leftmost flaps before they could fold.
export function flipFace(line: string, digits: string): string {
  const left = Math.floor((line.length - digits.length) / 2);
  return digits.padStart(digits.length + left).padEnd(line.length);
}

export function roundComment(input: RoundInput): string {
  // The booth rounds to tenths. Its sixth close calls are number-free,
  // including the Under verdict when the volume lands exactly on the line.
  const collision = input.market === "session" && booth.format(input.line) === booth.format(input.result);
  return announceRound(collision ? { ...input, index: 5 } : input);
}

export function roundTitle(card: ReplayCard): string {
  return card.market === "lift"
    ? `${card.exerciseTitle} at ${formatWeight(card.calledWeight, card.unit)}`
    : "Session volume";
}
