import { ODDS } from "./config";
import type { Market, Odds } from "./types";

/** Market-specific prior and payout bounds, with the original probability for backtests. */
export function calculateOdds(
  hits: number, tries: number, market: Extract<Market, "week" | "step_up">,
): { p: number; odds: Odds } {
  if (!Number.isSafeInteger(hits) || !Number.isSafeInteger(tries) || hits < 0 || hits > tries) {
    throw new RangeError("Expected whole counts with 0 <= hits <= tries");
  }

  const priorHits = market === "step_up" ? ODDS.stepUpPriorHits : ODDS.weekPriorHits;
  const maximum = market === "step_up" ? ODDS.stepUpMax : ODDS.weekMax;
  const adjustedTries = tries + ODDS.priorTries;
  const overHits = hits + priorHits;
  const underHits = tries - hits + (ODDS.priorTries - priorHits);
  const p = overHits / adjustedTries;
  const scale = 1 / ODDS.increment;
  const multiplier = (outcomeHits: number) => {
    // Use the counts directly to avoid losing exact rounding ties through 1 - p.
    const rounded = Math.round(scale * adjustedTries / outcomeHits) / scale;
    return Math.min(maximum, Math.max(ODDS.min, rounded));
  };

  return { p, odds: { over: multiplier(overHits), under: multiplier(underHits) } };
}
