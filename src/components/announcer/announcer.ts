import { HALF_LINE } from "../../core/config";
import type { Side } from "../../core/types";
import { roundLines, scorecardLines } from "./lines";

export interface RoundInput {
  side: Side;
  winner: Side;
  line: number;
  result: number;
  /** Consecutive round index, optionally offset by a fixed game seed. */
  index: number;
}

export interface ScorecardInput {
  /** Player's verdict against the line-maker. */
  verdict: "win" | "tie" | "loss";
  correct: number;
  /** Consecutive game index. */
  index: number;
}

function pick(lines: readonly string[], index: number): string {
  if (!Number.isSafeInteger(index) || index < 0) {
    throw new RangeError("Expected a nonnegative integer index");
  }
  return lines[index % lines.length]!;
}

export function announceRound({ side, winner, line, result, index }: RoundInput): string {
  const outcome = side === winner ? "right" : "wrong";
  // Allow the nearest integer on either side of a half line, and scale for larger totals.
  const closeMargin = Math.max(HALF_LINE, line * 0.1);
  const margin = Math.abs(result - line) <= closeMargin ? "close" : "blowout";
  return pick(roundLines[side][outcome][margin], index)
    .replaceAll("{line}", String(line))
    .replaceAll("{result}", String(result));
}

export function announceScorecard({ verdict, correct, index }: ScorecardInput): string {
  const category = correct === 10 ? "perfect" : correct === 0 ? "zero" : verdict;
  return pick(scorecardLines[category], index);
}
