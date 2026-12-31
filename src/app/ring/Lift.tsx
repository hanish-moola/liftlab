import { useEffect } from "react";
import type { RingView } from "../../components/ring/view";
import { Plate } from "../../components/Plate";
import energy from "../../components/energy.module.css";
import { APP_NAME } from "../../config/app";
import { RUST } from "../../core/config";
import { isBodyweight, isEligibleExercise } from "../../core/history";
import type { LiftEntry, LiftHistory } from "../../core/journal";
import type { Unit, WorkoutSet } from "../../core/types";
import { fromKg } from "../../core/units";
import { JournalLink, Mark, number, Pages, setText, Stat } from "./shared";
import s from "./journal.module.css";

function displayedMax(entry: LiftEntry) {
  if (entry.estimatedMax === null) return null;
  // Match the load's precision for singles. Estimates need only one decimal.
  const scale = entry.top?.reps === 1 ? 100 : 10;
  return Math.round(entry.estimatedMax * scale) / scale;
}

function Trend({ history, date, unit }: { history: LiftHistory; date: (time: number) => string; unit: Unit }) {
  const { entries, exercise } = history;
  const weighted = isEligibleExercise(exercise);
  const reps = isBodyweight(exercise);
  const metric = weighted ? "Estimated max" : reps ? "Top set" : "Set count";
  const suffix = weighted ? unit : reps ? "reps" : "sets";
  const points = [];
  for (const entry of entries) {
    const value = weighted ? displayedMax(entry) : reps ? entry.top?.reps : entry.sets.length;
    if (value != null) points.push({ date: date(entry.startTime), value });
    if (points.length === 8) break;
  }
  const last = points[0];
  const change = last ? last.value - points.at(-1)!.value : 0;
  const headline = last && <div className={s.headline + " " + energy.metric}>
    <span className={number(last.value).length > 4 ? s.compact : undefined}>{number(last.value)}</span>
    <span>{suffix} {weighted ? "estimated max" : reps ? "in top set" : "logged"}
      {points.length > 1 && <><br />{change > 0 ? "+" : ""}{number(change)} {suffix} since {points.at(-1)!.date}</>}
    </span>
  </div>;
  if (points.length < 2) return <>{headline}<p>A trend needs two sessions with {weighted
    ? "weighted working sets" : reps ? "logged working reps" : "logged sets"}.</p></>;

  points.reverse();
  const values = points.map(p => p.value);
  const low = Math.max(0, Math.floor(Math.min(...values)) - 1);
  const high = Math.ceil(Math.max(...values)) + 1;
  const coords = points.map(({ value }, index) => ({
    x: 5 + 270 * index / (points.length - 1),
    y: 6 + 78 * (high - value) / (high - low),
  }));
  const end = coords.at(-1)!;
  return <>
    {headline}
    <svg className={s.plot} viewBox="0 0 280 90" role="img" aria-label={metric + " in " + suffix + " by session, " +
      points.map(p => p.date + " " + number(p.value)).join(", ")}>
      <polyline fill="none" stroke="currentColor" strokeWidth="1.5" pathLength="1"
        points={coords.map(p => p.x + "," + p.y).join(" ")} />
      <circle cx={end.x} cy={end.y} r={4} fill="currentColor" />
    </svg>
  </>;
}

function topLabel(top: WorkoutSet | null, unit: Unit) {
  if (!top) return "—";
  if (isBodyweight(top.exercise)) return setText(top, unit);
  return number(fromKg(top.weightKg!, unit)) + "×" + top.reps;
}

export function Lift({ history, rotation, unit, timeZone }: {
  history?: LiftHistory; rotation?: RingView["lifts"][number]; unit: Unit; timeZone: string;
}) {
  const title = `${history?.exercise.title ?? "Lift unavailable"} · ${APP_NAME}`;
  useEffect(() => {
    const previous = document.title;
    document.title = title;
    return () => {
      if (document.title === title) document.title = previous;
    };
  }, [title]);
  const back = <JournalLink className={s.back} href="/ring?tab=lifts">← Lifts</JournalLink>;
  if (!history) return <>{back}<h1>Lift unavailable</h1><p>This exercise isn’t in your journal.</p></>;
  const { entries, exercise } = history;
  const weighted = isEligibleExercise(exercise);
  const reps = isBodyweight(exercise);
  const latest = entries.find(entry => entry.top);
  const type = {
    weight_reps: "Weighted sets", bodyweight_reps: "Bodyweight", bodyweight_assisted_reps: "Assisted",
    reps_only: "Repetitions", duration: "Time", weight_duration: "Timed holds",
    distance_duration: "Distance and time", short_distance_weight: "Loaded distance",
  }[exercise.type];
  const date = new Intl.DateTimeFormat("en-US", { timeZone, dateStyle: "medium" }).format;
  return <>
    <section className={energy.lift}>
      <Plate />
      <div className={s.heading}>{back}</div>
      <span className="eyebrow">{[exercise.primaryMuscle, type].filter(Boolean).join(" · ").replaceAll("_", " ")}</span>
      <h1>{exercise.title}</h1>
      {!!entries.length && <Trend history={history} date={date} unit={unit} />}
    </section>
    {!entries.length ? <p className={s.note}>No sessions yet for this lift.</p> : <>
      <div className={s.heading}>
        <h2 className="eyebrow">Game log</h2>
        {rotation && <span className="eyebrow">In your rotation</span>}
      </div>
      <Pages items={entries}>{page => <table className={s.log} aria-label="Session log">
        <thead><tr>
          <th scope="col">Date</th>
          {(weighted || reps) && <th scope="col">Top set</th>}
          <th scope="col">{weighted ? "Volume" : "Sets"}</th>
          {weighted && <th scope="col">Mark</th>}
        </tr></thead>
        <tbody>{page.map(entry => <tr key={entry.workoutId}>
          <td>{date(entry.startTime)}</td>
          {(weighted || reps) && <td>{entry.top ? setText(entry.top, unit) : "—"}</td>}
          <td>{weighted ? number(entry.volume) + " " + unit : entry.sets.length}</td>
          {weighted && <td>{entry.marks.length
            ? entry.marks.map(mark => <Mark key={mark.lineId} mark={mark} />) : "—"}</td>}
        </tr>)}</tbody>
      </table>}</Pages>
      <dl className={s.stats}>
        {weighted || reps
          ? <Stat label={weighted ? "Last top · " + unit : "Last top set"}>{topLabel(latest?.top ?? null, unit)}</Stat>
          : <Stat label="Last sets">{entries[0]!.sets.length}</Stat>}
        {rotation ? <Stat label="Rust value">{rotation.value}/{RUST.fresh}</Stat>
          : <Stat label="Sessions">{number(entries.length)}</Stat>}
      </dl>
      <p className={s.note}>{weighted
        ? "The top set is your heaviest working set, breaking ties by reps. For one rep, the max is the weight lifted. For more reps, we use the Epley formula. Marks show the results of your lift calls."
        : "One-rep estimates need weighted working sets."}
        {rotation && " Rust is a game score, not a measure of strength."}</p>
    </>}
  </>;
}
