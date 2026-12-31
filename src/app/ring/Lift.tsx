import { useEffect } from "react";
import type { RingView } from "../../components/ring/view";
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
  if (points.length < 2) return <p className={s.note}>A trend needs two sessions with {weighted
    ? "weighted working sets" : reps ? "logged working reps" : "logged sets"}.</p>;

  points.reverse();
  const first = points[0]!;
  const last = points.at(-1)!;
  const change = last.value - first.value;
  const values = points.map(p => p.value);
  const low = Math.max(0, Math.floor(Math.min(...values)) - 1);
  const high = Math.ceil(Math.max(...values)) + 1;
  const coords = points.map(({ value }, index) => ({
    x: 5 + 270 * index / (points.length - 1),
    y: 6 + 78 * (high - value) / (high - low),
  }));
  return <figure className={s.trend}>
    <figcaption>
      <span className="eyebrow">{metric} · {suffix}</span>
      <span>{change > 0 ? "+" : ""}{number(change)} {suffix}</span>
    </figcaption>
    <div className={s.plot}>
      <div><span>{number(high)}</span><span>{number(low)}</span></div>
      <svg viewBox="0 0 280 90" role="img" aria-label={metric + " in " + suffix + " by session, " +
        points.map(p => p.date + " " + number(p.value)).join(", ")}>
        <path d="M5 6H275 M5 84H275" stroke="var(--rule)" />
        <polyline fill="none" stroke="currentColor" strokeWidth="1.5"
          points={coords.map(p => p.x + "," + p.y).join(" ")} />
        {coords.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r={i === coords.length - 1 ? 4 : 2}
          fill="currentColor" />)}
      </svg>
    </div>
    <div className={s.range}>
      <span>{first.date} · {number(first.value)} {suffix}</span>
      <span>{last.date} · {number(last.value)} {suffix}</span>
    </div>
    <p>Last {points.length} {weighted ? "estimates" : "sessions with data"}, spaced by session.</p>
  </figure>;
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
  const max = latest && displayedMax(latest);
  const date = new Intl.DateTimeFormat("en-US", { timeZone, dateStyle: "medium" }).format;
  return <>
    <div className={s.heading}>{back}{rotation && <span className="eyebrow">In your rotation</span>}</div>
    <p className="eyebrow">{[exercise.primaryMuscle, exercise.type].filter(Boolean).join(" · ").replaceAll("_", " ")}</p>
    <h1>{exercise.title}</h1>
    {!entries.length ? <p className={s.note}>No sessions yet for this lift.</p> : <>
      <dl className={s.stats}>
        {weighted || reps
          ? <Stat label={weighted ? "Last top · " + unit : "Last top set"}>{topLabel(latest?.top ?? null, unit)}</Stat>
          : <Stat label="Last sets">{entries[0]!.sets.length}</Stat>}
        {weighted && <Stat label={"Est. max · " + unit}>{max == null ? "—" : number(max)}</Stat>}
        {rotation ? <Stat label="Rust value">{rotation.value}/{RUST.fresh}</Stat>
          : <Stat label="Sessions">{number(entries.length)}</Stat>}
      </dl>
      <Trend history={history} date={date} unit={unit} />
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
      <p className={s.note}>{weighted
        ? "The top set is your heaviest working set, breaking ties by reps. For one rep, the max is the weight lifted. For more reps, we use the Epley formula. Marks show the results of your lift calls."
        : "One-rep estimates need weighted working sets."}
        {rotation && " Rust is a game score, not a measure of strength."}</p>
    </>}
  </>;
}
