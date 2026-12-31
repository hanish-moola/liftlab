import { useId, useState } from "react";
import { byWeek, type Journal } from "../../core/journal";
import type { Unit } from "../../core/types";
import { compact, JournalLink, liftHref, number, Pages, setText, Stat } from "./shared";
import s from "./journal.module.css";

const labels = { normal: "Working set", warmup: "Warm-up", dropset: "Drop set", failure: "Failure" };
// Imported set IDs are exerciseIndex:setIndex, stored as text.
const setOrder = new Intl.Collator("en", { numeric: true });

function calendar(timeZone: string) {
  const format = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("en-US", { ...options, timeZone }).format;
  return {
    date: format({ dateStyle: "medium" }),
    day: format({ day: "numeric" }),
    weekday: format({ weekday: "short" }),
    time: format({ timeStyle: "short" }),
  };
}

function Session({ session, mark, unit, date }: {
  session: Journal["sessions"][number]; mark?: string; unit: Unit; date: ReturnType<typeof calendar>;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const { workout, entries, volume } = session;
  const { startTime, sets } = workout;
  const first = sets[0]?.exercise;
  const top = first && entries.get(first.templateId)?.top;
  return <div className={s.session}>
    <button type="button" className={s.summary} aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
      <time dateTime={new Date(startTime).toISOString()} aria-label={date.date(startTime)}>
        {date.day(startTime)}<span className="eyebrow">{date.weekday(startTime)}</span>
      </time>
      <span className={s.description}>
        {first?.title ?? "Workout"}{entries.size > 1 && " +" + (entries.size - 1)}
        <small>{top ? setText(top, unit) : date.time(startTime)} · {sets.length} {sets.length === 1 ? "set" : "sets"}</small>
      </span>
      <span className={s.volume}>{number(volume)} {unit}
        {mark && <small className={mark === "Missed" ? s.missed : undefined}>Mark {mark.toLowerCase()}</small>}
      </span>
      <span aria-hidden="true" className={s.chevron} />
    </button>
    <div id={id} hidden={!open}>
      <p className={s.timestamp}>{date.date(startTime)} · {date.time(startTime)}</p>
      {open && (sets.length ? [...entries].map(([templateId, entry]) =>
        <div className={s.exercise} key={templateId}>
          <JournalLink href={liftHref(templateId)}>{entry.sets[0]!.exercise.title} →</JournalLink>
          <ol>{[...entry.sets].sort((a, b) => setOrder.compare(a.id, b.id)).map(set => <li key={set.id}>
            <span>{labels[set.type]}</span><span>{setText(set, unit)}</span>
          </li>)}</ol>
        </div>) : <p className={s.note}>No sets were imported for this workout.</p>)}
    </div>
  </div>;
}

export function Sessions({ log, unit, timeZone }: { log: Journal; unit: Unit; timeZone: string }) {
  const date = calendar(timeZone);
  const met = [...log.marks.values()].filter(value => value === "Met").length;
  if (!log.sessions.length) return <p className={s.note}>No sessions yet. Workouts will appear here after Hevy syncs.</p>;
  return <>
    <dl className={s.stats}>
      <Stat label="Sessions">{number(log.sessions.length)}</Stat>
      <Stat label={unit === "lb" ? "Pounds" : "Kilograms"}>{compact(log.total)}</Stat>
      {log.marks.size
        ? <Stat label="Marks">{met}–{log.marks.size - met}</Stat>
        : <Stat label="Sets">{number(log.sets)}</Stat>}
    </dl>
    <Pages items={log.sessions}>{page => byWeek(page, timeZone).map(week =>
      <section key={week.start} className={s.week}>
        <h2 className="eyebrow">Week of {date.date(week.start)}</h2>
        {week.sessions.map(session => <Session key={session.workout.id} session={session}
          mark={log.marks.get(session.workout.id)} date={date} unit={unit} />)}
      </section>)}</Pages>
    <p className={s.note}>Set counts include warm-ups. Volume counts weight × reps on weighted working sets.
      {!!log.marks.size && " Marks show session marks met and missed."}</p>
  </>;
}
