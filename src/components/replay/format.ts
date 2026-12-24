import type { ReplayScore } from "../../core/replay/replay";
import type { Side } from "../../core/types";

export const sampleLabel = "Sample data · Made-up friends, workouts and records";
export const formatNumber = new Intl.NumberFormat("en-US").format;

export interface ScoredCall {
  name: string;
  side: Side;
  line: { title: string; date: string; unit: string; line: number; actual: number; winner: Side };
}

// Each correct call scores one, regardless of the points chosen on the slip.
export function scoreCalls(calls: readonly ScoredCall[]) {
  const results = calls.map(({ line, side }) => line.winner === side);
  const player = results.filter(Boolean).length;
  const lineMaker = results.length - player;
  const score: ReplayScore = {
    player, lineMaker, verdict: player > lineMaker ? "won" : player < lineMaker ? "lost" : "draw",
  };
  return { results, score };
}
