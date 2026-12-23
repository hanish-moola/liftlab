"use client";

import { useEffect, useRef, useState, type MouseEvent } from "react";
import { scoreReplay, selectReplay, type ReplayCard, type ReplayPool } from "../../core/replay/replay";
import type { Side } from "../../core/types";
import { AppShell } from "../AppShell";
import { Button } from "../Button";
import { SampleBadge } from "../SampleBadge";
import { formatResult, formatValue, roundTitle } from "./format";
import { RoundCard } from "./RoundCard";
import { Scorecard, verdictText } from "./Scorecard";
import styles from "./Replay.module.css";

const tapGuardMs = 400;

function CallButtons({ card, call }: { card: ReplayCard; call: (side: Side) => void }) {
  const lift = card.market === "lift";
  const line = formatValue(card, card.line);
  return (
    <>
      <Button onClick={() => call("over")}>
        <span><span aria-hidden="true">↑ </span>Over</span>
        <small>{lift ? `${formatValue(card, card.winningNumber)} or more` : `Above ${line}`}</small>
      </Button>
      <Button onClick={() => call("under")}>
        <span><span aria-hidden="true">↓ </span>Under</span>
        <small>{lift ? `${formatValue(card, card.winningNumber - 1)} or fewer` : `Up to ${line}`}</small>
      </Button>
    </>
  );
}

export function Replay({ pool }: { pool: ReplayPool }) {
  // A fixed opening draw keeps the static page and hydration identical.
  const [game, setGame] = useState(() => ({
    batch: selectReplay(pool, 0), seen: [] as string[], number: 0,
  }));
  const [index, setIndex] = useState(0);
  const [calls, setCalls] = useState<Side[]>([]);
  const [flipping, setFlipping] = useState(false);
  const digits = useRef<HTMLDivElement>(null);
  const { batch: { rounds, count }, seen, number } = game;
  const posted = flipping ? calls.slice(0, index) : calls;
  const score = scoreReplay(rounds, posted);
  const round = rounds[index];
  const side = calls[index];
  const finished = index === count;
  const allSeen = [...seen, ...rounds.map(r => r.id)];
  const next = finished && count ? selectReplay(pool, number + 1, allSeen) : null;

  const controls = useRef<HTMLDivElement>(null);
  const lastTap = useRef(-Infinity);

  function protectStep(event: MouseEvent) {
    // Keyboard and assistive activations have detail 0 and need no pointer delay.
    if (!event.detail) return;
    const now = performance.now();
    if (now - lastTap.current < tapGuardMs) {
      event.preventDefault();
      event.stopPropagation();
    }
    lastTap.current = now;
  }

  useEffect(() => {
    if (!number && !index && !side) return;
    window.scrollTo(0, 0);
    controls.current?.querySelector<HTMLElement>("button, a")?.focus({ preventScroll: true });
  }, [index, side, number]);

  function call(choice: Side) {
    setFlipping(window.matchMedia("(prefers-reduced-motion: no-preference)").matches);
    setCalls([...calls, choice]);
  }

  useEffect(() => {
    if (!flipping) return;
    // Follow the actual flaps, including cancellation if the motion preference changes.
    const folds = digits.current?.getAnimations({ subtree: true }) ?? [];
    let current = true;
    Promise.allSettled(folds.map(fold => fold.finished)).then(() => {
      if (current) setFlipping(false);
    });
    return () => { current = false; };
  }, [flipping, index]);

  function advance() {
    setFlipping(false);
    setIndex(index + 1);
  }

  function another() {
    if (!next?.count) return;
    setGame({ batch: next, seen: allSeen, number: number + 1 });
    setIndex(0);
    setCalls([]);
  }

  if (!count) {
    return (
      <AppShell badge={<SampleBadge />} actions={<Button href="/ring">See Rust Ring</Button>}>
        <h1>No rounds available</h1>
        <p>There aren’t enough past workouts to set a line yet.</p>
      </AppShell>
    );
  }

  const scoreboard = (
    <>
      <SampleBadge />
      <div className={styles.score}>
        <span>You <strong>{score.player}</strong></span>
        <div>
          Round {Math.min(index + 1, count)} of {count}
          <div className={styles.track} aria-hidden="true">
            {rounds.map((item, i) => {
              const choice = posted[i];
              const mark = choice && (choice === item.reveal.winner ? styles.hit : styles.miss);
              return <i key={item.id} className={mark} />;
            })}
          </div>
        </div>
        <span>Line-maker <strong>{score.lineMaker}</strong></span>
      </div>
    </>
  );

  const actions = (
    <div
      ref={controls}
      className={styles.actions}
      onClickCapture={protectStep}
      onKeyDownCapture={event => {
        if (event.repeat && (event.key === "Enter" || event.key === " ")) event.preventDefault();
      }}
    >
      {round && !side ? (
        <CallButtons card={round.card} call={call} />
      ) : round ? (
        <Button onClick={advance}>
          {index + 1 === count ? "See scorecard" : "Next round"} <span aria-hidden="true">→</span>
        </Button>
      ) : (
        <>
          {!!next?.count && <Button onClick={another}>Another {next.count}</Button>}
          <Button variant={next?.count ? "secondary" : "primary"} href="/ring" prefetch={false}>See Rust Ring</Button>
        </>
      )}
    </div>
  );

  const tally = `You ${score.player}, line-maker ${score.lineMaker}.`;
  let announcement = `Scorecard. ${verdictText[score.verdict]}. ${tally}`;
  if (round) {
    const { card, reveal } = round;
    announcement = side && !flipping
      ? `${side === reveal.winner ? "Right" : "Wrong"}. ${formatResult(card, reveal.resultValue)}, ${reveal.winner}. ${tally}`
      : `Round ${index + 1} of ${count}. ${roundTitle(card)}. Line ${formatValue(card, card.line)}.`;
  }
  return (
    <div className={styles.game} data-flipping={flipping}>
      <AppShell badge={scoreboard} actions={actions}>
        <div role="status" aria-atomic="true" className={styles.hidden}>{announcement}</div>
        {round ? (
          <RoundCard
            key={round.id}
            digitsRef={digits}
            round={round}
            side={side}
            first={!index && !number}
            index={seen.length + index}
          />
        ) : (
          <Scorecard rounds={rounds} calls={calls} score={score} index={number} exhausted={!next?.count} />
        )}
      </AppShell>
    </div>
  );
}
