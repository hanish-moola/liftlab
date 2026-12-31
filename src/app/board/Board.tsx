"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AppShell } from "../../components/AppShell";
import { useEffect, useMemo, useRef, useState } from "react";
import { announceRound } from "../../components/announcer/announcer";
import { Scorecard } from "../../components/replay/Scorecard";
import { formatNumber as number, sampleLabel } from "../../components/replay/format";
import { APP_NAME } from "../../config/app";
import { APP_TAGLINE, sides as labels } from "../../components/copy";
import { Beaten } from "../../components/Beaten";
import { useDialogReturn } from "../../components/useDialogReturn";
import { Today, type Circle } from "./Today";
import type { Week } from "./week";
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

function Arrow({ back = false }: { back?: boolean }) {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20" fill="none">
      <path d={back ? "M9 3 2 10l7 7M2 10h16" : "m7 4 6 6-6 6"} stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}

// The record is from the friend's perspective.
function record(friend: Friend, calls: Calls) {
  const settled = friend.lines.map(line => calls[line.id]).filter(call => call !== undefined);
  const losses = settled.filter(call => friend.self ? call.change < 0 : call.change > 0).length;
  return {
    score: `${settled.length - losses}W – ${losses}L`,
    opponent: friend.self ? "mark-maker" : "you",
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
          if (call) {
            // Clear the pick in this click. Native focus returns before the queued close event.
            closeSheet(event.currentTarget);
            return dismiss();
          }
          lock(stake);
        }}>
        {call ? (complete ? "See scorecard" : "Back to board") : "Lock it in"}
      </button>
      <p className={s.sample}>{label}</p>
    </Sheet>
  );
}

function Lines({ initial, hint, personal, friend, calls, balance, settle, back }: {
  friend: Friend;
  hint?: string;
  initial?: Pick;
  personal: boolean;
  calls: Calls;
  balance: number;
  settle: (call: Settled) => void;
  back: () => void;
}) {
  const [filter, setFilter] = useState("All");
  const label = personal ? "Your Hevy history · Practice points" : sampleLabel;
  const filters = personal ? ["All", ...new Set(friend.lines.map(line => line.category).filter(c => c !== "All"))] : categories;
  const [pick, setPick] = useState<Pick | null>(initial ?? null);
  useDialogReturn(pick && pick.side + "-" + pick.line.id);
  const [beaten, setBeaten] = useState(false);
  const [complete, setComplete] = useState(false);
  const { score, open, opponent } = record(friend, calls);
  const history = Object.values(calls);
  const visible = friend.lines.filter(line => filter === "All" || line.category === filter);

  function lock(stake: Stake) {
    if (!pick || calls[pick.line.id] || stake > balance) return;
    const { line, side } = pick;
    const { winner } = line;
    setBeaten(friend.self && side === "over" && winner === "over");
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
        <h1>{friend.name}</h1>
        <p>{score} vs {opponent} · {open} open {open === 1 ? "mark" : "marks"}</p>
      </div>
      {hint && <p className={s.legend}>{hint} Try a sample friend while you build history.</p>}
      <div className={s.filters} role="group" aria-label="Filter marks">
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
          // Keep the chosen button mounted as the receipt for native dialog focus.
          const choices: Side[] = call ? [call.side] : ["over", "under"];
          const outcome = call && `${call.change > 0 ? "Won" : "Lost"} ${Math.abs(call.change)} points`;
          return (
            <article className={s.card} key={line.id}>
              <div className={s.row}>
                <h2>{line.title}</h2>
                <span className={s.note}>{line.date}</span>
              </div>
              <div className={s.tiles}>
                <div><span className={s.label}>Mark</span><strong>{value}</strong></div>
                {!call && <p className={s.note + " " + s.span}>{number(Math.ceil(line.line))} {line.unit} beats it. More pays the same.</p>}
                {choices.map(side => call ? (
                  <button key={side} id={side + "-" + line.id} className={s.settled} onClick={() => setPick(call)} aria-haspopup="dialog"
                    aria-label={`Settled · ${labels[call.side]} ${value}, ${outcome}, ${context}`}>
                    <span>Settled · {labels[call.side]}</span>
                    <b className={call.change > 0 ? s.win : s.loss}>
                      {outcome}
                    </b>
                    <Arrow />
                  </button>
                ) : (
                  <button key={side} id={side + "-" + line.id} disabled={!balance} aria-haspopup="dialog"
                    aria-label={`${labels[side]} ${value}, ${context}, ${ODDS.even}×`}
                    onClick={() => setPick({ line, side })}>
                    <span>{labels[side]}</span>
                    <b>{ODDS.even}×</b>
                  </button>
                ))}
              </div>
            </article>
          );
        })}
      </div>
      {pick && !beaten && (
        <Slip label={label} friend={friend} pick={pick} call={calls[pick.line.id]} balance={balance} lock={lock} complete={complete}
          dismiss={() => setPick(null)} />
      )}
      {beaten && pick && <Beaten practice={personal ? "Practice" : "Sample practice"}
        win={{ id: pick.line.id, title: pick.line.title, result: pick.line.actual, unit: pick.line.unit,
          mark: number(pick.line.line), points: calls[pick.line.id]!.change }}
        dismiss={() => setBeaten(false)} />}
      {!pick && complete && (
        <Scorecard label={scoreLabel} calls={rounds} index={history.length / REPLAY.roundCount - 1}
          dismiss={() => setComplete(false)} />
      )}
    </>
  );
}

export function Board({ mode, friends, circle, sampleWeek }: {
  mode: BoardMode; friends: Friend[]; circle: Circle; sampleWeek: Week;
}) {
  const { live, loading, error, clearError } = useLive(mode);
  const data = live?.data;
  const roster = useMemo(() => !data ? friends : [
    { ...friends[0]!, lines: replayLines(data.workouts, data.unit, data.timeZone, data.now) },
    ...friends.slice(1),
  ], [friends, data]);
  const you = useSearchParams().get("tab") === "you";
  const [todayScreen, setTodayScreen] = useState("home");
  const [initial, setInitial] = useState<Pick>();
  const [selected, setSelected] = useState<string>();
  useEffect(() => { document.title = (you ? "You" : "Today") + " · " + APP_NAME; }, [you]);
  const screen = you ? "you" : todayScreen;
  const friend = roster.find(item => item.id === screen);
  const practice = !!friend || !data;
  const hint = data && !roster[0]?.lines.length ? replayHint(data.workouts, data.now) : undefined;
  const [calls, setCalls] = useState<Calls>({});
  const history = Object.values(calls);
  const balance = history.reduce<number>((total, call) => total + call.change, POINTS.start);
  const previous = useRef<string | null>(null);
  const main = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!previous.current) return;
    if (screen !== "home" || !document.getElementById(previous.current)) {
      window.scrollTo(0, 0);
      main.current?.focus({ preventScroll: true });
    } else {
      document.getElementById(previous.current)?.focus();
    }
  }, [screen]);

  function navigate(to: string, from?: string) {
    setInitial(undefined);
    setSelected(undefined);
    previous.current = from ?? previous.current ?? "main";
    if (!loading) clearError();
    // Keep practice results and the current live snapshot mounted across tabs.
    if (to !== "you") setTodayScreen(to);
    if (to === "you" && !you) window.history.pushState(null, "", "/?tab=you");
    if (to !== "you" && you) window.history.pushState(null, "", "/");
  }

  const home = !loading && screen === "home";
  const sample = roster[0]?.lines.find(line => line.unit === "reps" && !calls[line.id]);
  const badge = loading ? null : you ? (data ? "Hevy" : "Sample data") : (
    <span aria-live="polite">
      {data ? (practice ? "Practice " : "Solo ") : home && "Sample · "}{number(practice ? balance : data.balance)} points
    </span>
  );

  return (
    <AppShell active={you ? "You" : "Today"} mainRef={main} cover={home ? "today" : undefined} badge={badge}
      onBoardTab={tab => navigate(tab === "You" ? "you" : "home", "main")}>
      {you ? (
        <Settings mode={mode} live={live} loading={loading} loadError={error}
          practice={{
            balance,
            wins: history.filter(call => call.change > 0).length,
            losses: history.filter(call => call.change < 0).length,
          }}
          openLines={() => navigate("lines")} />
      ) : loading ? <p role="status">{error || "Loading your Hevy workouts…"}</p>
        : live && screen === "lines" ? (
          <>
            <div className={s.row}>
              <button className={s.back} onClick={() => navigate("home")}><Arrow back /> Today</button>
              <button className={s.back} onClick={() => navigate("you")}>You <Arrow /></button>
            </div>
            <MyLines initial={selected} live={live} />
          </>
        ) : friend ? (
          <Lines initial={initial} hint={friend.self ? hint : undefined} personal={!!data && friend.self} friend={friend} calls={calls} balance={balance} back={() => navigate("home")}
            settle={call => setCalls({ ...calls, [call.line.id]: call })} />
        ) : (
          <>
            <Today data={data} circle={circle} sampleWeek={sampleWeek} sample={sample}
              disabled={live ? live.pending : !balance}
              open={id => { navigate("lines", id ? "beat" : "lines"); setSelected(id); }}
              play={line => { navigate(roster[0]!.id, "beat"); setInitial({ line, side: "over" }); }} />
            {error && <p role="alert">{error}</p>}
            <div className={s.practice}>
              <h2>Practice rounds</h2>
              <p>{APP_TAGLINE}</p>
              <p className={s.sample}>{data ? "You · Hevy history. Friends · Made-up workouts." : sampleLabel}</p>
              {hint && <p className={s.legend}>{hint}</p>}
            </div>
            <div className={s.list} role="group" aria-label="Practice rounds">
              <div className={`${s.columns} ${s.label}`}>
                <span>Friend</span><span>Record</span><span>Open marks</span>
              </div>
              {roster.map(item => {
                const { open, score, opponent } = record(item, calls);
                return (
                  <button key={item.id} className={s.columns} id={item.id}
                    aria-label={`${item.name}, ${score} vs ${opponent}, ${open} open ${open === 1 ? "mark" : "marks"}`}
                    onClick={event => { navigate(item.id, event.currentTarget.id); }}>
                    <span>{item.name}</span>
                    <span>{score}</span>
                    <strong>{open}</strong>
                    <Arrow />
                  </button>
                );
              })}
            </div>
            <div className={s.footer}>
              <p>Practice calls and points reset on reload or when you leave Today and You for another page, including Journal or Circle.</p>
              <Link className={s.link} href="/privacy">Privacy</Link>
              {!live && (mode === "sample" ? <button disabled>Connect Hevy · Unavailable</button> :
                <a className={s.link} href="/connect">Connect Hevy <Arrow /></a>)}
            </div>
          </>
        )}
    </AppShell>
  );
}
