"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { announceRound } from "../../components/announcer/announcer";
import { Scorecard } from "../../components/replay/Scorecard";
import { formatNumber as number, sampleLabel } from "../../components/replay/format";
import { APP_NAME } from "../../config/app";
import { ODDS, POINTS, REPLAY } from "../../core/config";
import type { Side, Stake } from "../../core/types";
import { fromKg } from "../../core/units";
import type { BoardMode } from "../../server/live/mode";
import { useLive } from "./useLive";
import { closeSheet, Sheet, Stakes } from "./Sheet";
import { replayHint } from "./liveLines";
import { MyLines } from "./MyLines";
import { Settings } from "./Settings";
import { categories, replayLines, type BoardLine, type Friend } from "./data";
import s from "./board.module.css";

type Pick = { line: BoardLine; side: Side };
type Settled = Pick & { personal: boolean; name: string; change: number; announcement: string };
type Calls = Record<string, Settled>;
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
  const losses = settled.filter(call => friend.self ? call.change < 0 : call.change > 0).length;
  return {
    score: `${friend.wins + settled.length - losses}W – ${friend.losses + losses}L`,
    opponent: friend.self ? "line-maker" : "you",
    open: friend.lines.length - settled.length,
  };
}

function Result({ call }: { call: Settled }) {
  const { line, change, announcement } = call;
  const groups = new Map<string, string[]>();
  for (const set of line.sets) {
    const title = set.exercise.title;
    const entry = `${number(fromKg(set.weightKg, line.weightUnit))} × ${set.reps}`;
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
      <p className={s.note}>{line.unit === "reps" ? "Best set at the called weight or heavier" : `Weight (${line.weightUnit}) × reps, added across sets`}</p>
      {Array.from(groups, ([exercise, sets]) => (
        <div className={s.sets} key={exercise}>
          <strong>{exercise}</strong>
          <span>{sets.join("  ·  ")}</span>
        </div>
      ))}
    </>
  );
}

function Slip({ label, friend, pick, call, balance, lock, dismiss, complete }: {
  friend: Friend;
  label: string;
  pick: Pick;
  call?: Settled;
  balance: number;
  lock: (stake: Stake) => void;
  dismiss: () => void;
  complete: boolean;
}) {
  const [stake, setStake] = useState<Stake>(POINTS.stakes[0]);
  const { line, side } = pick;
  const title = call ? (call.change > 0 ? "You won" : "You lost") : "Call slip";

  return (
    <Sheet title={title} dismiss={dismiss}>
      <div className={s.selection}>
        <Avatar friend={friend} />
        <div>
          <p className={s.note}>{friend.name} · {line.date}</p>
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
          <Stakes stake={stake} setStake={setStake} balance={balance} odds={ODDS.even} />
        </>
      )}
      <button className={s.primary} disabled={!call && stake > balance}
        onClick={event => {
          if (call) return closeSheet(event.currentTarget);
          lock(stake);
        }}>
        {call ? (complete ? "See scorecard" : "Back to board") : "Lock it in"}
      </button>
      <p className={s.sample}>{label}</p>
    </Sheet>
  );
}

function Lines({ hint, personal, friend, calls, balance, settle, back }: {
  friend: Friend;
  hint?: string;
  personal: boolean;
  calls: Calls;
  balance: number;
  settle: (call: Settled) => void;
  back: () => void;
}) {
  const [filter, setFilter] = useState("All");
  const label = personal ? "Your Hevy history · Practice points" : sampleLabel;
  const filters = personal ? ["All", ...new Set(friend.lines.map(line => line.category).filter(c => c !== "All"))] : categories;
  const [pick, setPick] = useState<Pick | null>(null);
  const [complete, setComplete] = useState(false);
  const { score, open, opponent } = record(friend, calls);
  const history = Object.values(calls);
  const visible = friend.lines.filter(line => filter === "All" || line.category === filter);

  function lock(stake: Stake) {
    if (!pick || calls[pick.line.id] || stake > balance) return;
    const { line, side } = pick;
    const { winner } = line;
    setComplete((history.length + 1) % REPLAY.roundCount === 0);
    settle({
      ...pick, personal, name: friend.name,
      change: (winner === side ? ODDS.even * stake : 0) - stake,
      announcement: announceRound({
        market: line.unit === "reps" ? "lift" : "session", side, winner,
        line: line.line, result: line.actual, index: history.length,
      }),
    });
  }

  const rounds = history.slice(-REPLAY.roundCount);
  const scoreLabel = rounds.every(call => call.personal) ? "Your Hevy history · Practice points"
    : rounds.some(call => call.personal) ? "Your history + sample friends · Practice points" : sampleLabel;
  return (
    <>
      <div className={s.row}>
        <button className={s.back} onClick={back}><Arrow back /> Friends</button>
        <p className={s.sample}>{label}</p>
      </div>
      <div className={s.profile}>
        <Avatar friend={friend} />
        <div>
          <h1>{friend.name}</h1>
          <p>{score} vs {opponent} · {open} open {open === 1 ? "line" : "lines"}</p>
        </div>
      </div>
      {hint && <p className={s.legend}>{hint} Try a sample friend while you build history.</p>}
      <div className={s.filters} role="group" aria-label="Filter lines">
        {filters.map(category => (
          <button key={category} aria-pressed={filter === category}
            onClick={() => setFilter(category)}>{category}</button>
        ))}
      </div>
      {!balance && <p>Out of points. Refresh to restart the {personal ? "practice" : "sample"} board.</p>}
      <div className={s.cards}>
        {visible.map(card => {
          const call = calls[card.id];
          const line = call?.line ?? card;
          const value = `${number(line.line)} ${line.unit}`;
          const context = `${line.title}, ${line.date}`;
          const outcome = call && `${call.change > 0 ? "Won" : "Lost"} ${Math.abs(call.change)} points`;
          return (
            <article className={s.card} key={line.id}>
              <div className={s.row}>
                <h2>{line.title}</h2>
                <span className={s.note}>{line.date}</span>
              </div>
              <div className={s.tiles}>
                <div><span className={s.label}>Line</span><strong>{value}</strong></div>
                {call ? (
                  <button id={line.id} className={s.settled} onClick={() => setPick(call)} aria-haspopup="dialog"
                    aria-label={`Settled · ${labels[call.side]} ${value}, ${outcome}, ${context}`}>
                    <span>Settled · {labels[call.side]}</span>
                    <b className={call.change > 0 ? s.win : s.loss}>
                      {outcome}
                    </b>
                    <Arrow />
                  </button>
                ) : (["over", "under"] as const).map(side => (
                  <button key={side} className={s.tile} disabled={!balance} aria-haspopup="dialog"
                    aria-label={`${labels[side]} ${value}, ${context}, ${ODDS.even}×`}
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
        <Slip label={label} friend={friend} pick={pick} call={calls[pick.line.id]} balance={balance} lock={lock} complete={complete}
          dismiss={() => {
            setPick(null);
            if (document.activeElement === document.body) {
              document.getElementById(pick.line.id)?.focus({ preventScroll: true });
            }
          }} />
      )}
      {!pick && complete && (
        <Scorecard label={scoreLabel} calls={rounds} index={history.length / REPLAY.roundCount - 1}
          dismiss={() => setComplete(false)} />
      )}
    </>
  );
}

export function Board({ mode, friends, children }: { mode: BoardMode; friends: Friend[]; children: ReactNode }) {
  const { live, loading, error, clearError } = useLive(mode);
  const data = live?.data;
  const roster = useMemo(() => !data ? friends : [
    { ...friends[0]!, lines: replayLines(data.workouts, data.unit, data.timeZone, data.now) },
    ...friends.slice(1),
  ], [friends, data]);
  const [screen, setScreen] = useState("home");
  const friend = roster.find(item => item.id === screen);
  const practice = !!friend || !data;
  const hint = data && !roster[0]?.lines.length ? replayHint(data.workouts, data.now) : undefined;
  const [calls, setCalls] = useState<Calls>({});
  const balance = Object.values(calls).reduce<number>((total, call) => total + call.change, POINTS.start);
  const previous = useRef<string | null>(null);
  const main = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!previous.current) return;
    if (screen !== "home") {
      window.scrollTo(0, 0);
      main.current?.focus({ preventScroll: true });
    } else {
      document.getElementById(previous.current)?.focus();
    }
  }, [screen]);

  function navigate(to: string, from?: string) {
    if (from) previous.current = from;
    clearError();
    setScreen(to);
  }

  if (loading) return <main className={s.board}><div className={s.main} role="status">
    {error || "Loading your Hevy workouts…"}
  </div></main>;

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
            {data && (practice ? "Practice" : "Solo")} <strong>{number(practice ? balance : data.balance)}</strong> points
          </span>
        </div>
      </header>
      <main className={s.main} ref={main} tabIndex={-1}>
        {live && (screen === "settings" || screen === "lines") ? (
          <>
            <div className={s.row}>
              <button className={s.back} onClick={() => navigate("home")}><Arrow back /> Friends</button>
              <button className={s.back} onClick={() => navigate(screen === "lines" ? "settings" : "lines")}>
                {screen === "lines" ? "Settings" : "My lines"} <Arrow />
              </button>
            </div>
            {screen === "lines" ? <MyLines live={live} /> : <Settings live={live} />}
          </>
        ) : friend ? (
          <Lines hint={friend.self ? hint : undefined} personal={!!data && friend.self} friend={friend} calls={calls} balance={balance} back={() => navigate("home")}
            settle={call => setCalls({ ...calls, [call.line.id]: call })} />
        ) : (
          <>
            {error && <p role="alert">{error}</p>}
            <div className={s.hero}>
              {children}
              <h1>Friends</h1>
              <p>Call over or under on past workouts to win points.</p>
            </div>
            <div className={s.row + " " + s.shortcuts}>
              {live ? <>
                <button id="lines" className={s.back} onClick={() => navigate("lines", "lines")}>My lines <Arrow /></button>
                <button id="settings" className={s.back} onClick={() => navigate("settings", "settings")}>Settings</button>
              </> : <p className={s.sample}>{sampleLabel}</p>}
              <Link className={s.ring} href="/crew">Crew <Arrow /></Link>
              <Link className={s.ring} href="/ring">Rust Ring <Arrow /></Link>
            </div>
            {data && <>
              {data.reconnect && <a className={s.ring} href="/api/auth/connect">Reconnect Hevy to open lines</a>}
              {data.importing && <p role="status">Import pending. Reload in a moment.</p>}
              {hint && <p className={s.legend}>{hint}</p>}
              <p className={s.legend}>You · Hevy Replay{data.paused && " · Live paused"}<br />
                Friends · Sample data with made-up workouts and records</p>
            </>}
            <div className={s.list}>
              <div className={`${s.columns} ${s.label}`}>
                <span>Friend</span><span>Record</span><span>Open lines</span>
              </div>
              {roster.map(item => {
                const { open, score, opponent } = record(item, calls);
                return (
                  <button key={item.id} className={s.columns} id={item.id}
                    aria-label={`${item.name}, ${score} vs ${opponent}, ${open} open ${open === 1 ? "line" : "lines"}`}
                    onClick={event => { navigate(item.id, event.currentTarget.id); }}>
                    <span><Avatar friend={item} />{item.name}</span>
                    <span>{score}</span>
                    <strong>{open}</strong>
                    <Arrow />
                  </button>
                );
              })}
            </div>
            <div className={s.footer}>
              <p>Practice points reset on reload.</p>
              <Link className={s.ring} href="/privacy">Privacy</Link>
              {!live && (mode === "sample" ? <button disabled>Connect Hevy · Unavailable</button> :
                <a className={s.ring} href="/api/auth/connect">Connect Hevy <Arrow /></a>)}
            </div>
          </>
        )}
      </main>
    </div>
  );
}
