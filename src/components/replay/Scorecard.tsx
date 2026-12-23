import type { ReplayRound, ReplayScore } from "../../core/replay/replay";
import type { Side } from "../../core/types";
import { announceScorecard } from "../announcer/announcer";
import { formatDate, formatResult, formatValue, roundTitle } from "./format";
import { Announcer } from "./Reveal";
import styles from "./Replay.module.css";

export const verdictText = { won: "You won", lost: "You lost", draw: "Draw" };

interface ScorecardProps {
  rounds: readonly ReplayRound[];
  calls: readonly Side[];
  score: ReplayScore;
  index: number;
  exhausted: boolean;
}

export function Scorecard({ rounds, calls, score, index, exhausted }: ScorecardProps) {
  return (
    <article className={styles.summary}>
      <div className={styles.board}>
        <h1 className={styles.date}>Replay scorecard</h1>
        <h2>{verdictText[score.verdict]}</h2>
        <p className={styles.finalScore}>{score.player} – {score.lineMaker}</p>
      </div>
      <Announcer>{announceScorecard({
        verdict: score.verdict, correct: score.player, total: rounds.length, index,
      })}</Announcer>
      {exhausted && <p>You’ve played every available sample workout.</p>}
      <ol className={styles.results}>
        {rounds.map(({ card, reveal, id }, i) => (
          <li key={id}>
            <div>
              <strong>{i + 1}. {roundTitle(card)}</strong>
              <b>{calls[i] === reveal.winner ? "Right" : "Wrong"}</b>
            </div>
            <p>{formatDate(card.startTime, card.timeZone)} · You called {calls[i]}</p>
            <p>Line {formatValue(card, card.line)} · {reveal.winner} at {formatResult(card, reveal.resultValue)}</p>
          </li>
        ))}
      </ol>
    </article>
  );
}
