import { HALF_LINE } from "../../core/config";
import type { Side } from "../../core/types";
import { roundLines, scorecardLines } from "./lines";

// Core config doesn't yet expose the full Replay batch size.
const FULL_BATCH_SIZE = 10;
const numberFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });

export interface RoundInput {
  market: "lift" | "session";
  side: Side;
  winner: Side;
  line: number;
  result: number;
  /** Consecutive round index, optionally offset by a fixed game seed. */
  index: number;
}

export interface ScorecardInput {
  /** Player's verdict against the line-maker. */
  verdict: "won" | "lost" | "draw";
  correct: number;
  total: number;
  /** Consecutive game index. */
  index: number;
}

function pick(lines: readonly string[], index: number): string {
  if (!Number.isSafeInteger(index) || index < 0) {
    throw new RangeError("Expected a nonnegative integer index");
  }
  return lines[index % lines.length]!;
}

export function announceRound({ market, side, winner, line, result, index }: RoundInput): string {
  const outcome = side === winner ? "right" : "wrong";
  const closeMargin = market === "lift" ? HALF_LINE : line * 0.01;
  const margin = Math.abs(result - line) <= closeMargin ? "close" : "blowout";
  return pick(roundLines[side][outcome][margin], index)
    .replaceAll("{line}", numberFormat.format(line))
    .replaceAll("{result}", numberFormat.format(result));
}

export function announceScorecard({ verdict, correct, total, index }: ScorecardInput): string {
  if (total === FULL_BATCH_SIZE) {
    if (correct === total) return pick(scorecardLines.perfect, index);
    if (correct === 0) return pick(scorecardLines.zero, index);
  }
  return pick(scorecardLines[verdict], index);
}
