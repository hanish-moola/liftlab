import { useEffect, useState } from "react";
import { Appearance } from "../../components/Appearance";
import { formatNumber } from "../../components/replay/format";
import { Goal } from "./MyLines";
import type { BoardMode } from "../../server/live/mode";
import { SAFETY_NOTICE } from "../../components/copy";
import type { BacktestResult } from "../../core/lines/backtest";
import { calledMarks, marketKeys, markets } from "./liveLines";
import { closeSheet, Sheet } from "./Sheet";
import type { Live } from "./useLive";
import s from "./board.module.css";

function rate(overs: number, count: number, predicted: number | null) {
  return count ? `${overs}/${count} · ${Math.round(100 * overs / count)}%` +
    (predicted === null ? "" : ` (expected ${Math.round(100 * predicted)}%)`) : "0 settled";
}

function RecordTable({ data }: Pick<Live, "data">) {
  const [record, setRecord] = useState<{ markets: BacktestResult["markets"]; size: number } | null>();
  useEffect(() => {
    const abort = new AbortController();
    fetch("/api/live?record", { signal: abort.signal, cache: "no-store" })
      .then(response => response.ok ? response.json() : null).then(setRecord)
      .catch(() => { if (!abort.signal.aborted) setRecord(null); });
    return () => abort.abort();
  }, []);
  const live = calledMarks(data);
  return <>
    <h3>Mark-maker’s record</h3>
    <p className={s.note}>More wins / settled marks. Live counts only your solo and Circle calls. Voids excluded.
      {record && ` Backtest uses your latest ${record.size} workouts and current goal.`}</p>
    {!record && <p role="status">{record === null ? "Backtest unavailable." : "Running backtest…"}</p>}
    <table>
      <thead><tr><th>Market</th><th>Live</th><th>Backtest</th></tr></thead>
      <tbody>{marketKeys.map(key => {
        const settled = live.filter(({ line }) => line.market === key).map(({ line }) => line);
        const overs = settled.filter(l => l.winner === "over").length;
        const predicted = settled[0]?.p != null ? settled.reduce((sum, l) => sum + l.p!, 0) / settled.length : null;
        const past = record?.markets[key];
        return <tr key={key}><th scope="row">{markets[key]}</th>
          <td>{rate(overs, settled.length, predicted)}</td>
          <td>{past ? rate(past.overs, past.count, past.predictedRate) : "—"}</td>
        </tr>;
      })}</tbody>
    </table>
  </>;
}

const badges = [
  ["streak", "Four weeks on goal", "Meet your weekly target four weeks in a row."],
  ["balanced", "Balanced Week", "Train chest, shoulders, core, arms, back, glutes and legs on two days each in a week."],
  ["step", "Earned Step-up", "A live Step-up settles on More within the jump limit."],
  ["comeback", "Sensible comeback", "After 28+ days away, return at or below the restart weight."],
] as const;

function Training({ live, openLines }: { live: Live; openLines: () => void }) {
  const { data, pending, error, submit } = live;
  return <section className={s.training}>
    <h2 className="eyebrow">Training</h2>
    <details>
      <summary>Weekly goal <span>{data.goal ? data.goal.targetWorkouts + " workouts" : "Choose"}</span></summary>
      <Goal {...live} />
    </details>
    <div className={s.setting}>
      <h3>Units · {data.unit}</h3>
      <div className={s.chips} role="group" aria-label="Units">
        {(["kg", "lb"] as const).map(unit =>
          <button key={unit} disabled={pending} aria-pressed={data.unit === unit}
            onClick={() => submit({ action: "unit", unit })}>{unit}</button>)}
      </div>
    </div>
    <p className={s.note}>Existing marks keep their original units. Weeks start Monday in {data.timeZone}.</p>
    <div className={s.setting}>
      <h3>{data.paused ? "Paused" : "Take a break"}</h3>
      <button className={s.back} disabled={pending}
        onClick={() => submit({ action: data.paused ? "resume" : "pause" })}>{data.paused ? "Resume" : "Pause"}</button>
    </div>
    <p className={s.note}>Pause freezes your rotation, closes open marks and refunds open calls. Workouts already started still count.</p>
    <p role="status">{pending ? "Saving…" : error}</p>
    <button className={s.setting} onClick={openLines}>My marks</button>
    <details>
      <summary>Habit badges</summary>
      {badges.map(([key, title, hint]) => <div key={key} className={s.sets}>
        <div><strong>{title}</strong><p className={s.note}>{hint}</p></div>
        {data.badges[key] ? <b className={s.win}>✓ Earned</b> : <span>Locked</span>}
      </div>)}
    </details>
  </section>;
}

function Disconnect({ live }: { live: Live }) {
  const { pending, submit, error, clearError } = live;
  const [confirm, setConfirm] = useState(false);
  return <>
    <button className={s.setting} disabled={pending} onClick={() => { clearError(); setConfirm(true); }}>
      Disconnect and delete
    </button>
    {confirm && <Sheet title="Disconnect and delete?" dismiss={() => setConfirm(false)}>
      <p>This permanently removes your account, workouts, marks, results and points here. Your Hevy log stays intact.</p>
      <p>Weekly award receipts expire at week’s end. The shared request counter stays.</p>
      {error && <p role="alert">{error}</p>}
      <button className={s.primary} disabled={pending} onClick={event => closeSheet(event.currentTarget)}>Cancel</button>
      <button className={s.back} disabled={pending} onClick={() => submit({ action: "disconnect" })}>Confirm deletion</button>
    </Sheet>}
  </>;
}

type SettingsProps = {
  live: Live | null;
  mode: BoardMode;
  loading: boolean;
  loadError: string;
  openLines: () => void;
  practice: { balance: number; wins: number; losses: number };
};

export function Settings({ live, mode, loading, loadError, openLines, practice }: SettingsProps) {
  const [rules, setRules] = useState(false);
  const data = live?.data;
  const settled = data ? calledMarks(data) : [];
  const solo = settled.filter(({ call }) => !call.crewId);
  const circle = settled.filter(({ call }) => call.crewId);
  const wins = data ? solo.filter(({ call }) => call.result === "win").length : practice.wins;
  const losses = data ? solo.length - wins : practice.losses;
  const circleWins = circle.filter(({ call }) => call.result === "win").length;
  return <div className={s.settings}>
    <div><p className="eyebrow">Settings</p><h1>You</h1></div>
    {loading ? <p role="status">{loadError || "Loading your Hevy workouts…"}</p> :
      <div className={s.stats}>
        <div>{formatNumber(data?.balance ?? practice.balance)}<span className="eyebrow">{data ? "Solo" : "Practice"} points</span></div>
        <div>{wins}–{losses}<span className="eyebrow">{data ? "Solo wins–losses" : "Wins–losses"}</span></div>
        {data && <div>{Object.values(data.badges).filter(Boolean).length}<span className="eyebrow">Badges</span></div>}
      </div>}
    {circle.length > 0 && <p className={s.note}>
      Circle wins–losses · {circleWins}–{circle.length - circleWins}. Circle points stay in each circle.
    </p>}
    <Appearance />
    {live && <Training live={live} openLines={openLines} />}
    <section>
      <h2 className="eyebrow">Privacy and account</h2>
      <a className={s.setting} href="/crew">Circle</a>
      <details onToggle={event => setRules(event.currentTarget.open)}>
        <summary>How marks work</summary>
        <p>{SAFETY_NOTICE}</p>
        <p>Lift uses your last three top sets. Best working reps at the called weight or heavier count.
          Volume and Session use the last eight totals of weight × reps for one exercise or the whole workout.
          Warm-ups, bodyweight and assisted sets don’t contribute to these marks.</p>
        <p>Week uses six full weeks and stops at your goal. Week and Step-up returns reflect your own history.
          Other wins return twice the points. Winning by more and training to failure pay nothing extra.</p>
        <p>Step-up needs 8+ reps at your recent best twice in three sessions. A heavier set of 5+ reps wins.
          Jumps beyond 10% or 5 lb (2.5 kg), whichever is larger, void it.</p>
        <p>After 28 days away, the first session back has no Lift or Step-up score.
          Above 1.5× your prior four-week average of working sets in seven days, Volume, Session and Step-up wait.</p>
        <p><a href="https://acsm.org/resistance-training-guidelines-update-2026/">ACSM’s 2026 guidance</a> prioritizes
          consistency and training each major muscle group at least twice a week.</p>
        <p>A <a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC9068575/">review of training to failure</a> found
          no significant overall difference in strength or muscle growth compared with stopping short.
          Hard sets can still help. These game rules are not medical limits.</p>
        {rules && data && <RecordTable data={data} />}
      </details>
      <a className={s.setting} href="/privacy">Privacy</a>
      {data?.reconnect && <a className={s.setting} href="/connect">Reconnect Hevy</a>}
      {live ? <Disconnect live={live} /> : !loading && (mode === "sample"
        ? <button className={s.setting} disabled>Connect Hevy · Unavailable</button>
        : <a className={s.setting} href="/connect">Connect Hevy</a>)}
      {live && <p className={s.note}>Only you see your full workouts. Sharing starts off.</p>}
    </section>
  </div>;
}
