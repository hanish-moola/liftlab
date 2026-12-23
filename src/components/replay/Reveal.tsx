import type { ReplayReveal, ReplayRound } from "../../core/replay/replay";
import type { Side } from "../../core/types";
import { formatNumber, formatWeight, roundComment } from "./format";
import styles from "./Replay.module.css";

export function Announcer({ children }: { children: string }) {
  return (
    <p className={styles.booth}>
      <svg aria-hidden="true" width="28" height="36" viewBox="0 0 28 36" fill="none"
        stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
        <rect x="7" y="2" width="14" height="20" rx="7" />
        <path d="M2 15a12 12 0 0 0 24 0M14 27v6m-6 0h12M8 9h4m4 0h4M8 14h4m4 0h4" />
      </svg>
      <span><span className={styles.hidden}>Announcer. </span>{children}</span>
    </p>
  );
}

// Keep every set in log order while fitting repeated loads on one row.
function groupSets(sets: ReplayReveal["sets"]) {
  const groups: { title: string; weight: number; reps: number[] }[] = [];
  for (const { exerciseTitle, weight, reps } of sets) {
    const last = groups.at(-1);
    if (last?.title === exerciseTitle && last.weight === weight) {
      last.reps.push(reps);
    } else {
      groups.push({ title: exerciseTitle, weight, reps: [reps] });
    }
  }
  return groups;
}

export function Reveal({ round, side, index }: { round: ReplayRound; side: Side; index: number }) {
  const { card, reveal } = round;
  const comment = roundComment({
    market: card.market, side, winner: reveal.winner, line: card.line, result: reveal.resultValue, index,
  });

  return (
    <div className={styles.reveal}>
      <Announcer>{comment}</Announcer>
      <section className={styles.sets}>
        <h2>{card.market === "lift"
          ? `Working sets at ${formatWeight(card.calledWeight, card.unit)} or heavier`
          : "Working sets · weight × reps"}</h2>
        {groupSets(reveal.sets).map(({ title, weight, reps }, i) => (
          <p key={i}>
            <span>{title}</span>
            <strong>{formatWeight(weight, card.unit)} × {reps.map(formatNumber).join(", ")}</strong>
          </p>
        ))}
      </section>
    </div>
  );
}
