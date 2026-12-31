import { useState } from "react";
import { useDialogReturn } from "../../components/useDialogReturn";
import { SAFETY_NOTICE, sides } from "../../components/copy";
import { formatNumber as number } from "../../components/replay/format";
import { POINTS, STEP_UP, WEEK } from "../../core/config";
import { restartWeightKg } from "../../core/guardrails";
import { isEligibleExercise, workingSets } from "../../core/history";
import type { Opening } from "../../core/live";
import type { Line, Market, Stake } from "../../core/types";
import { fromKg, toKg } from "../../core/units";
import { liftRange, marketKeys, markets, terms, weight, winningReturn } from "./liveLines";
import { Sheet, Stakes } from "./Sheet";
import type { Live } from "./useLive";
import s from "./board.module.css";

export function Goal({ data, pending, submit }: Live) {
  const current = data.goal?.targetWorkouts;
  const [target, setTarget] = useState(data.nextGoal ?? current ?? WEEK.minGoal);
  const nextWeek = !!current && target > current;
  return (
    <section className={s.card}>
      <h2>Weekly goal · {current ? current + " workouts" : "Choose a target"}</h2>
      <p className={s.note}>Raises start Monday. {data.nextGoal && `Next week · ${data.nextGoal} workouts`}</p>
      <div className={s.chips} role="group" aria-label="Weekly workouts">
        {Array.from({ length: WEEK.maxGoal - WEEK.minGoal + 1 }, (_, i) => WEEK.minGoal + i).map(n =>
          <button key={n} aria-pressed={target === n} onClick={() => setTarget(n)}>{n}</button>)}
      </div>
      <button className={s.action} disabled={pending}
        onClick={() => submit({ action: "goal", targetWorkouts: target, nextWeek })}>
        {nextWeek ? "Set for Monday" : data.nextGoal ? "Set weekly goal and cancel raise" : "Set weekly goal"}
      </button>
    </section>
  );
}

function OpeningForm({ data, pending, submit, clearError }: Live) {
  const [market, setMarket] = useState<Market>("lift");
  const exercises = data.exercises.filter(isEligibleExercise);
  const [id, setId] = useState(exercises[0]?.templateId ?? "");
  const [load, setLoad] = useState("");
  const exercise = market !== "session" && market !== "week";
  const restart = market === "lift" || market === "step_up"
    ? restartWeightKg(data.workouts, id, data.now, data.timeZone) : null;
  const request: Opening = market === "lift" ? { market, templateId: id, calledKg: toKg(Number(load), data.unit) }
    : market === "session" || market === "week" ? { market } : { market, templateId: id };

  return (
    <form className={s.card} onSubmit={event => {
      event.preventDefault();
      void submit({ action: "open", ...request });
    }}>
      <div className={s.filters} role="group" aria-label="Market">
        {marketKeys.map(key => <button type="button" key={key} aria-pressed={market === key}
          onClick={() => { clearError(); setMarket(key); }}>{markets[key]}</button>)}
      </div>
      {exercise && (exercises.length ? (
        <label>Exercise
          <select value={id} onChange={e => { setId(e.target.value); setLoad(""); clearError(); }}>
            {exercises.map(e => <option key={e.templateId} value={e.templateId}>{e.title}</option>)}
          </select>
        </label>
      ) : <p>Log a weighted exercise to start.</p>)}
      {market === "lift" && id && <>
        <label>Called weight ({data.unit})
          <input required type="number" inputMode="decimal" min="0" step="any" value={load}
            onChange={e => { setLoad(e.target.value); clearError(); }} />
        </label>
        <p className={s.note}>{liftRange(data, id)}</p>
      </>}
      {market === "week" && <p>{data.weekLocked && "Week calls are locked until next Monday. "}
        Calls lock at your first workout or Monday night, whichever comes first.</p>}
      {market === "session" && <p>Total weight × reps in your next weighted workout.</p>}
      {market === "exercise_volume" && <p>Weight × reps for this exercise in its next session.</p>}
      {market === "step_up" && <p>Requires 8+ reps at your recent best in two of the last three sessions.</p>}
      {restart !== null && <p>First session back · Restart weight {Math.floor(fromKg(restart, data.unit))} {data.unit}.
        {" "}{SAFETY_NOTICE}</p>}
      <button className={s.action} disabled={pending || (exercise && !id) || restart !== null ||
        (market === "week" && data.weekLocked) || (market === "lift" && !(Number(load) > 0))}>Open {markets[market]} mark</button>
    </form>
  );
}

function date(at: number, timeZone: string) {
  return new Date(at).toLocaleString("en-US", { timeZone, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function Result({ data, line }: { data: Live["data"]; line: Exclude<Line, { status: "open" }> }) {
  const call = data.calls.find(c => c.callerId === data.lifterId && c.lineId === line.id);
  const returned = call?.result === "win" && line.status === "settled" ? winningReturn(call, line, data.timeZone) : undefined;
  const won = returned === undefined ? "Won · Previous season" : `Won · ${returned} returned`;
  return <>
    <div className={s.reveal}>
      <span className={s.label}>{line.status === "settled" ? sides[line.winner] : "Void"}</span>
      {line.status === "void" ? <p>{line.voidReason.replaceAll("_", " ")}</p>
        : line.market === "step_up" && line.resultValue === 0 ? <strong>No {STEP_UP.winReps}-rep set</strong>
        : <strong>{number(line.resultValue)} <small>{terms(line, data).metric}</small></strong>}
      {call && <p>More · {call.stake} {call.crewId ? "circle points" : "points"} · {call.result === "void"
        ? (call.voidReason ? "Late call refunded" : "Refunded")
        : call.result === "win" ? won : "Lost"}</p>}
    </div>
    <h3>{line.market === "week" ? "Counted workouts" : "Working sets"}</h3>
    {line.market === "week" && <p className={s.note}>Workout starts count up to the goal of {line.goal}.</p>}
    {!line.evidence.length && <p>No qualifying workouts.</p>}
    {line.evidence.map(({ workoutId, setIds }) => {
      const workout = data.workouts.find(w => w.id === workoutId);
      if (!workout) return <p key={workoutId}>Workout no longer available.</p>;
      const sets = workingSets(workout.sets).filter(set => line.market === "week" || setIds.includes(set.id));
      return <section key={workoutId}>
        <p className={s.note}>{date(workout.startTime, line.timeZone)}</p>
        {workout.updatedAt > line.settledAt && <p>Edited since settlement. Showing current sets.</p>}
        {sets.map(set => <div className={s.sets} key={set.id}>
          <strong>{set.exercise.title}</strong>
          <span>{set.weightKg !== null && weight(set.weightKg, line.unit)}
            {set.weightKg !== null && set.reps !== null && " × "}{set.reps !== null && `${set.reps} reps`}</span>
        </div>)}
        {!sets.length && <p>No working sets available.</p>}
      </section>;
    })}
    <p className={s.note}>Results can change for 24 hours after settlement.</p>
  </>;
}

function LineCard({ line, live, show, select }: {
  line: Line; live: Live; show: boolean; select: (id: string | null) => void;
}) {
  const { data, submit, pending, error, clearError } = live;
  const [stake, setStake] = useState<Stake>(POINTS.stakes[0]);
  const { title, value, win } = terms(line, data);
  const call = data.calls.find(c => c.callerId === data.lifterId && c.lineId === line.id);
  const locked = line.locksAt !== null && data.now > line.locksAt;
  const closed = line.status !== "open";
  const dismiss = () => select(null);
  return <article className={s.card}>
    <div className={s.row}><h2>{title}</h2><span className={s.label}>{line.status}</span></div>
    <div className={s.tiles}>
      <div><span className={s.label}>Mark</span><strong>{value}</strong></div>
      {!closed && (call || locked) ? <p id={line.id} tabIndex={-1} className={s.span}>
        {call ? `More · ${call.stake} ${call.crewId ? "circle points" : "points"}` : "Calls locked"}
      </p> : <button id={line.id} className={s.span} aria-haspopup="dialog"
        aria-label={closed ? `Result · ${line.winner ? sides[line.winner] : "void"}, ${title}, ${value}`
          : `I’ll beat it · More ${value}, ${title}, ${line.odds.over}×`}
        onClick={() => { clearError(); select(line.id); }}>
        {closed ? <>Result · {line.winner ? sides[line.winner] : "void"}</> : <>I’ll beat it <b>{line.odds.over}×</b></>}
      </button>}
    </div>
    <p className={s.note}>{win}</p>
    <p className={s.note}>{closed ? "Settled " + date(line.settledAt, line.timeZone)
      : "Expires " + date(line.expiresAt, line.timeZone)}</p>
    {show && <Sheet title={closed ? "Result" : "Call slip"} dismiss={dismiss}>
      <div className={s.selection}><div><h3>{title}</h3><strong>{closed ? "Mark" : "More"} {value}</strong>
        <p className={s.note}>{win}</p></div></div>
      {error && <p role="alert">{error}</p>}
      {closed ? <Result data={data} line={line} /> : <>
        <Stakes stake={stake} setStake={setStake} balance={data.balance} odds={line.odds.over} />
        <button className={s.primary} disabled={pending || stake > data.balance} onClick={async event => {
          const button = event.currentTarget;
          const saved = await submit({ action: "call", lineId: line.id, side: "over", stake });
          // A completed request must not dismiss a different slip opened in the meantime.
          if (saved && button.isConnected) dismiss();
        }}>Lock it in</button>
      </>}
      {closed && <button className={s.primary} onClick={dismiss}>Back to My marks</button>}
    </Sheet>}
  </article>;
}

export function MyLines({ live, initial }: { live: Live; initial?: string }) {
  const { data, pending, error } = live;
  // A refused call can move the selected line from Open marks to Results.
  const [selected, select] = useState<string | null>(initial ?? null);
  useDialogReturn(selected);
  const lines = [...data.lines].sort((a, b) => (b.settledAt ?? b.openedAt) - (a.settledAt ?? a.openedAt));
  return <div className={s.stack}>
    <h1>My marks</h1>
    <p className={s.note}>Live · More only · Calls lock at workout start · {data.timeZone}</p>
    <div className={s.cards}>
      {data.paused ? <p>Paused. Resume in You.</p> :
        data.reconnect ? <a href="/connect">Reconnect Hevy to open marks</a> :
        data.importing ? <p>History import pending. Reload in a moment.</p> : <OpeningForm {...live} />}
      <Goal {...live} />
    </div>
    <p role="status">{pending ? "Saving…" : error}</p>
    {["Open marks", "Results"].map(section => {
      const items = lines.filter(l => (l.status === "open") === (section === "Open marks"));
      return <section key={section} className={s.stack}>
        <h2>{section} · {items.length}</h2>
        <div className={s.cards}>
          {items.map(line => <LineCard key={line.id} line={line} live={live} show={selected === line.id} select={select} />)}
        </div>
      </section>;
    })}
  </div>;
}
