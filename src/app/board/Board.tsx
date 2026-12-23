"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { announceRound } from "../../components/announcer/announcer";
import { APP_NAME } from "../../config/app";
import { ODDS, POINTS } from "../../core/config";
import type { Side, Stake } from "../../core/types";
import { fromKg } from "../../core/units";
import { categories, type BoardLine, type Friend } from "./data";
import s from "./board.module.css";

type Pick = { line: BoardLine; side: Side };
type Settled = Pick & { change: number; announcement: string };
type Calls = Record<string, Settled>;
const number = new Intl.NumberFormat("en-US").format;
const labels = { over: "Over", under: "Under" };

function Arrow({ back = false }: { back?: boolean }) {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20" fill="none">
      <path d={back ? "M9 3 2 10l7 7M2 10h16" : "m7 4 6 6-6 6"} stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}

function Avatar({ friend }: { friend: Friend }) {
  return (
    <span className={s.avatar} style={{ backgroundColor: friend.color }} aria-hidden="true">
      {friend.name.split(" ").map(part => part[0]).join("")}
    </span>
  );
}

// The record is from the friend's perspective.
function record(friend: Friend, calls: Calls) {
  const settled = friend.lines.map(line => calls[line.id]).filter(call => call !== undefined);
  const losses = settled.filter(call => call.change > 0).length;
  return {
    score: `${friend.wins + settled.length - losses}W – ${friend.losses + losses}L`,
    open: friend.lines.length - settled.length,
  };
}

function Result({ call }: { call: Settled }) {
  const { line, change, announcement } = call;
  const groups = new Map<string, string[]>();
  for (const set of line.sets) {
    const title = set.exercise.title;
    const entry = `${Math.round(fromKg(set.weightKg, "lb"))} × ${set.reps}`;
    groups.set(title, [...(groups.get(title) ?? []), entry]);
  }
  return (
    <>
      <div className={s.reveal}>
        <span className={s.label}>Actual</span>
        <strong>{number(line.actual)} <small>{line.unit}</small></strong>
        <b className={change > 0 ? s.win : s.loss}>{change > 0 ? "+" : ""}{change} points</b>
        <p>{announcement}</p>
      </div>
      <h3>Working sets</h3>
      <p className={s.note}>{line.unit === "reps" ? "Best set at the called weight or heavier" : "Weight (lb) × reps, added across sets"}</p>
      {Array.from(groups, ([exercise, sets]) => (
        <div className={s.sets} key={exercise}>
          <strong>{exercise}</strong>
          <span>{sets.join("  ·  ")}</span>
        </div>
      ))}
    </>
  );
}

function Slip({ friend, pick, call, balance, lock, dismiss }: {
  friend: Friend;
  pick: Pick;
  call?: Settled;
  balance: number;
  lock: (stake: Stake) => void;
  dismiss: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [stake, setStake] = useState<Stake>(POINTS.stakes[0]);
  const { line, side } = pick;
  const title = call ? (call.change > 0 ? "You won" : "You lost") : "Call slip";

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
    heading.current?.focus();
  }, [call]);

  return (
    <dialog ref={dialog} className={s.sheet} aria-labelledby="slip-title" onClose={dismiss}
      onClick={event => { if (event.target === dialog.current) dialog.current.close(); }}>
      <div>
        <div className={s.row}>
          <h2 id="slip-title" ref={heading} tabIndex={-1}>{title}</h2>
          <button className={s.close} aria-label="Dismiss" onClick={() => dialog.current?.close()}>×</button>
        </div>
        <div className={s.selection}>
          <Avatar friend={friend} />
          <div>
            <p className={s.note}>{friend.name} · {line.date}{line.trial && " · Trial line"}</p>
            <h3>{line.title}</h3>
            <strong>{labels[side]} {number(line.line)} {line.unit}</strong>
          </div>
        </div>
        {call ? <Result call={call} /> : (
          <>
            <p className={s.note}>
              {number(side === "over" ? Math.ceil(line.line) : Math.floor(line.line))} {line.unit}
              {side === "over" ? " or more" : line.unit === "reps" ? " or fewer" : " or less"} wins.
              {" "}Every win returns {ODDS.even}×.
            </p>
            <div className={s.row}>
              <h3>Stake</h3>
              <span className={s.note}>{number(balance)} points available</span>
            </div>
            <div className={s.chips}>
              {POINTS.stakes.map(value => (
                <button key={value} disabled={value > balance} aria-pressed={stake === value}
                  onClick={() => setStake(value)}>{stake === value && "✓ "}{value} points</button>
              ))}
            </div>
            <div className={s.row}>
              <span>Return if you win ({ODDS.even}×)</span>
              <strong aria-live="polite">{stake * ODDS.even} points</strong>
            </div>
          </>
        )}
        <button className={s.primary} disabled={!call && stake > balance}
          onClick={() => call ? dialog.current?.close() : lock(stake)}>
          {call ? "Back to board" : "Lock it in"}
        </button>
        <p className={s.sample}>Sample data · Made-up friends</p>
      </div>
    </dialog>
  );
}

function Lines({ friend, calls, balance, settle, back }: {
  friend: Friend;
  calls: Calls;
  balance: number;
  settle: (call: Settled) => void;
  back: () => void;
}) {
  const [filter, setFilter] = useState<typeof categories[number]>("All");
  const [pick, setPick] = useState<Pick | null>(null);
  const { score, open } = record(friend, calls);
  const visible = friend.lines.filter(line => filter === "All" || line.category === filter);

  function lock(stake: Stake) {
    if (!pick || calls[pick.line.id] || stake > balance) return;
    const { line, side } = pick;
    const winner = line.actual > line.line ? "over" : "under";
    settle({
      ...pick,
      change: (winner === side ? ODDS.even * stake : 0) - stake,
      announcement: announceRound({
        market: line.unit === "reps" ? "lift" : "session", side, winner,
        line: line.line, result: line.actual, index: Object.keys(calls).length,
      }),
    });
  }

  return (
    <>
      <div className={s.row}>
        <button className={s.back} onClick={back}><Arrow back /> Friends</button>
        <p className={s.sample}>Sample data · Made-up friends</p>
      </div>
      <div className={s.profile}>
        <Avatar friend={friend} />
        <div>
          <h1>{friend.name}</h1>
          <p>{score} vs you · {open} open {open === 1 ? "line" : "lines"}</p>
        </div>
      </div>
      <div className={s.filters} role="group" aria-label="Filter lines">
        {categories.map(category => (
          <button key={category} aria-pressed={filter === category}
            onClick={() => setFilter(category)}>{category}</button>
        ))}
      </div>
      {!balance && <p>Out of points. Refresh to restart the sample board.</p>}
      <div className={s.cards}>
        {visible.map(line => {
          const call = calls[line.id];
          const value = `${number(line.line)} ${line.unit}`;
          return (
            <article className={s.card} key={line.id}>
              <div className={s.row}>
                <h2>{line.title} {line.trial && <span className={s.trial}>Trial line</span>}</h2>
                <span className={s.note}>{line.date}</span>
              </div>
              <div className={s.tiles}>
                <div><span className={s.label}>Line</span><strong>{value}</strong></div>
                {call ? (
                  <button id={line.id} className={s.settled} onClick={() => setPick(call)}>
                    <span>Settled · {labels[call.side]}</span>
                    <b className={call.change > 0 ? s.win : s.loss}>
                      {call.change > 0 ? "Won" : "Lost"} {Math.abs(call.change)} points
                    </b>
                    <Arrow />
                  </button>
                ) : (["over", "under"] as const).map(side => (
                  <button key={side} className={s.tile} disabled={!balance} aria-haspopup="dialog"
                    aria-label={`${labels[side]} ${value}, ${line.title}, ${ODDS.even}×`}
                    onClick={() => setPick({ line, side })}>
                    <span><span aria-hidden="true">{side === "over" ? "↑" : "↓"}</span> {labels[side]}</span>
                    <b>{ODDS.even}×</b>
                  </button>
                ))}
              </div>
            </article>
          );
        })}
      </div>
      {pick && (
        <Slip friend={friend} pick={pick} call={calls[pick.line.id]} balance={balance} lock={lock}
          dismiss={() => {
            setPick(null);
            document.getElementById(pick.line.id)?.focus({ preventScroll: true });
          }} />
      )}
    </>
  );
}

export function Board({ friends, children }: { friends: Friend[]; children: ReactNode }) {
  const [friend, setFriend] = useState<Friend | null>(null);
  const [calls, setCalls] = useState<Calls>({});
  const balance = Object.values(calls).reduce<number>((total, call) => total + call.change, POINTS.start);
  const previous = useRef<string | null>(null);
  const main = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!previous.current) return;
    if (friend) {
      window.scrollTo(0, 0);
      main.current?.focus({ preventScroll: true });
    } else {
      document.getElementById(previous.current)?.focus();
    }
  }, [friend]);

  return (
    <div className={s.board}>
      <header className={s.header}>
        <div className={s.row}>
          <span className={s.brand}>
            <svg width="34" height="26" viewBox="0 0 34 26" fill="currentColor" aria-hidden="true">
              <path d="M11 1h5L9 25H4zm14 0h5l-7 24h-5zM5 6h3L4 20H1zM30 6h3l-4 14h-3zM12 10h11l-2 6H10z" />
            </svg>
            {APP_NAME}
          </span>
          <span className={s.balance} aria-live="polite">
            <svg width="16" height="18" viewBox="0 0 16 18" fill="currentColor" aria-hidden="true">
              <path d="M7 0h7l-4 7h6L4 18l2-8H0z" />
            </svg>
            <strong>{number(balance)}</strong> points
          </span>
        </div>
      </header>
      <main className={s.main} ref={main} tabIndex={-1}>
        {friend ? (
          <Lines friend={friend} calls={calls} balance={balance} back={() => setFriend(null)}
            settle={call => setCalls({ ...calls, [call.line.id]: call })} />
        ) : (
          <>
            <div className={s.hero}>
              {children}
              <h1>Friends</h1>
              <p>Call over or under on a friend’s past workout.</p>
            </div>
            <div className={s.list}>
              <div className={`${s.columns} ${s.label}`}>
                <span>Friend</span><span>Vs you</span><span>Open lines</span>
              </div>
              {friends.map(item => {
                const { open, score } = record(item, calls);
                return (
                  <button key={item.id} className={s.columns} id={item.id}
                    aria-label={`${item.name}, ${score} vs you, ${open} open ${open === 1 ? "line" : "lines"}`}
                    onClick={event => { previous.current = event.currentTarget.id; setFriend(item); }}>
                    <span><Avatar friend={item} />{item.name}</span>
                    <span>{score}</span>
                    <strong>{open}</strong>
                    <Arrow />
                  </button>
                );
              })}
            </div>
            <p className={s.sample}>Sample data · Made-up friends</p>
          </>
        )}
      </main>
    </div>
  );
}
