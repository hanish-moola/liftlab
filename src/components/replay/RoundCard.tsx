import type { CSSProperties } from "react";
import type { ReplayCard, ReplayRound } from "../../core/replay/replay";
import type { Side } from "../../core/types";
import { FlipNumber } from "../FlipNumber";
import {
  flipFace, formatDate, formatNumber, formatSet, formatValue, formatWeight, resultDigits, roundTitle, valueUnit,
} from "./format";
import { Reveal } from "./Reveal";
import styles from "./Replay.module.css";

function RecentForm({ card }: { card: ReplayCard }) {
  return (
    <section className={styles.form}>
      <h2>Recent form · {card.market === "lift" ? "top sets" : "session totals"}</h2>
      <ol>
        {card.recentForm.map(entry => (
          <li key={entry.startTime}>
            <span>{formatDate(entry.startTime, card.timeZone, true)}</span>
            <strong>{"volume" in entry
              ? formatWeight(entry.volume, card.unit)
              : formatSet(entry.weight, entry.reps, card.unit)}</strong>
          </li>
        ))}
      </ol>
    </section>
  );
}

interface RoundCardProps {
  round: ReplayRound;
  side: Side | undefined;
  first: boolean;
  index: number;
}

export function RoundCard({ round, side, first, index }: RoundCardProps) {
  const { card, reveal } = round;
  const line = formatNumber(card.line);
  const digits = side ? resultDigits(card, reveal.resultValue) : line;
  const unit = valueUnit(card, side ? reveal.resultValue : card.line);
  const lift = card.market === "lift";
  return (
    <article className={styles.round}>
      <div className={styles.board}>
        <p className={styles.date}>Replay · {formatDate(card.startTime, card.timeZone)}</p>
        <h1>{roundTitle(card)}</h1>
        <p className={styles.rule}>{lift
          ? "Most reps at this weight or heavier"
          : "Sum of weight × reps, no warm-ups"}</p>
        <div className={styles.face}>
          <p className={styles.label}>{side ? "Result" : "The line"} · {unit}</p>
          {/* Keep one face mounted for the fold. Replay announces the complete result. */}
          <div
            aria-hidden="true"
            className={styles.digits}
            style={{ "--width": Math.max(digits.length, lift ? 4 : 8) } as CSSProperties}
          >
            <FlipNumber value={flipFace(line, digits)} />
          </div>
          <span className={styles.hidden}>{digits} {unit}</span>
        </div>
        {side ? (
          <div className={styles.decision}>
            <strong className={styles.stamp}>{side === reveal.winner ? "Right" : "Wrong"}</strong>
            <div>
              <b>{reveal.winner} · Line {formatValue(card, card.line)}</b>
              <p>You called {side}</p>
            </div>
          </div>
        ) : (
          <p className={styles.target}>
            <strong>{formatValue(card, card.winningNumber)}</strong> wins Over. No bonus for more.
          </p>
        )}
      </div>
      {side ? (
        <Reveal round={round} side={side} index={index} />
      ) : (
        <>
          <RecentForm card={card} />
          {first && (
            <p className={styles.intro}>
              Guess whether each past result went over or under the line.
              Each miss scores for the line-maker.
            </p>
          )}
        </>
      )}
    </article>
  );
}
