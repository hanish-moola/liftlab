"use client";

import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { AppShell } from "../../components/AppShell";
import { Button } from "../../components/Button";
import { SampleBadge } from "../../components/SampleBadge";
import { Ring } from "../../components/ring/Ring";
import { ringView, type RingView } from "../../components/ring/view";
import { RUST } from "../../core/config";
import { isAssisted, isBodyweight, isEligibleExercise, workingSets } from "../../core/history";
import { journal, type JournalSource, type LiftHistory } from "../../core/journal";
import { selectRingLift } from "../../core/rust/value";
import type { Pause, RingLift, Unit } from "../../core/types";
import type { BoardMode } from "../../server/live/mode";
import { useLive, type Live } from "../board/useLive";
import { Lift } from "./Lift";
import { Sessions } from "./Sessions";
import { sampleJournal } from "./sample";
import { JournalLink, liftHref, Pages, setText } from "./shared";
import s from "./journal.module.css";

type Source = JournalSource & {
  lifts: readonly RingLift[];
  now: number;
  pauses: readonly Pause[];
  paused: boolean;
  importing?: boolean;
  reconnect?: boolean;
};

export function Journal({ mode }: { mode: BoardMode }) {
  const { live, loading, error } = useLive(mode);
  const params = useSearchParams();
  const tab = params.get("tab");
  const lift = params.get("lift");
  if (loading) return <AppShell active="Journal" busy={!error}>
    <h1>Journal</h1>
    {error ? <><p role="alert">{error}</p><Button onClick={() => window.location.reload()}>Retry</Button></>
      : <p role="status">Loading your workouts…</p>}
  </AppShell>;
  return live ? <JournalScreen source={live.data} live={live} tab={tab} lift={lift} />
    : <Sample tab={tab} lift={lift} />;
}

type Location = { tab: string | null; lift: string | null };

function Sample(props: Location) {
  const [source] = useState(sampleJournal);
  return <JournalScreen {...props} source={source} />;
}

const titles = ["Choose lifts", "One lift", "Two lifts", "Three lifts", "Four lifts", "Five lifts"];

// The session, lift list and detail views share the same entries. Resolve
// equal-rep ties for display without reordering sets or changing scoring.
function displayJournal(source: JournalSource) {
  const log = journal({ ...source, calls: source.calls.filter(c => c.result === "win" || c.result === "loss") });
  for (const { exercise, entries } of log.lifts.values()) {
    if (!isBodyweight(exercise)) continue;
    for (const entry of entries) {
      if (!entry.top) continue;
      for (const set of workingSets(entry.sets)) {
        if (set.reps !== entry.top.reps) continue;
        const delta = (set.weightKg ?? 0) - (entry.top.weightKg ?? 0);
        if (isAssisted(exercise) ? delta < 0 : delta > 0) entry.top = set;
      }
    }
  }
  return log;
}

export function JournalScreen({ source, live, tab, lift }: Location & { source: Source; live?: Live }) {
  const log = useMemo(() => displayJournal(source), [source]);
  const { lifterId, timeZone, unit, now, pauses, exercises } = source;
  const [sampleLifts, setSampleLifts] = useState(source.lifts);
  const lifts = live ? source.lifts : sampleLifts;
  const context = useMemo(() => ({ lifterId, timeZone, history: log.history, pauses }),
    [lifterId, timeZone, log, pauses]);
  const showLifts = tab === "lifts" || lift !== null;
  const view = useMemo(() => showLifts ? ringView({ context, lifts, now, unit, exercises }) : null,
    [showLifts, context, lifts, now, unit, exercises]);

  async function change(templateId: string, replaceTemplateId?: string) {
    if (live) return live.submit({ action: "ring", templateId, replaceTemplateId });
    const result = selectRingLift(context, lifts, log.lifts.get(templateId)!.exercise, now, replaceTemplateId);
    if (result.ok) setSampleLifts(result.lifts);
    return result.ok;
  }

  const selected = lift === null ? undefined : log.lifts.get(lift);
  return <AppShell active="Journal" cover={selected ? "lift" : undefined} badge={live ? (source.paused ? "Paused" : "Hevy") : <SampleBadge />}>
    {lift !== null ? <Lift key={lift} history={selected} rotation={view?.lifts.find(l => l.templateId === lift)}
      unit={unit} timeZone={timeZone} /> : <>
      <p className="eyebrow">{view ? "Your rotation" : "Your training"}</p>
      <h1>{view ? titles[view.lifts.length] : "Journal"}</h1>
      <nav className={s.tabs} aria-label="Journal views">
        <JournalLink href="/ring" current={!view}>Sessions</JournalLink>
        <JournalLink href="/ring?tab=lifts" current={!!view}>Lifts</JournalLink>
      </nav>
      {view ? <>
        {view.lifts.length ? <Ring key={view.lifts.map(l => l.templateId).join()} view={view} link={(id, title) =>
          <JournalLink href={liftHref(id)}>{title}</JournalLink>} />
          : <p className={s.note}>Choose up to {RUST.maxLifts} lifts to start your rotation. Rust is a game score, not a measure of strength.</p>}
        <RotationForm source={source} view={view} live={live} change={change} />
        <OtherLifts lifts={[...log.lifts.values()].filter(({ exercise }) =>
          !view.lifts.some(l => l.templateId === exercise.templateId))} unit={unit} />
      </> : <Sessions log={log} unit={unit} timeZone={timeZone} />}
    </>}
    {source.importing && <p role="status">Importing workouts. Reload to see more.</p>}
    {source.reconnect && <p role="alert">Showing saved workouts. Reconnect Hevy in You to refresh.</p>}
  </AppShell>;
}

function RotationForm({ source, view, live, change }: {
  source: Source; view: RingView; live?: Live;
  change: (id: string, replace?: string) => Promise<boolean>;
}) {
  const [replace, setReplace] = useState("");
  const [message, setMessage] = useState("");
  const full = view.lifts.length >= RUST.maxLifts;
  const options = source.exercises.filter(e => (isEligibleExercise(e) || isBodyweight(e)) &&
    !view.lifts.some(l => l.templateId === e.templateId));
  return <form className={s.form} onSubmit={async event => {
    event.preventDefault();
    const id = String(new FormData(event.currentTarget).get("lift"));
    if (await change(id, replace || undefined)) {
      setReplace("");
      setMessage("Rotation updated.");
    } else setMessage(live ? "" : "One swap per week. Reload to reset the sample.");
  }}>
    <h2>Rotation · {view.lifts.length} / {RUST.maxLifts}</h2>
    <p>One swap per week. Two working sets of 5+ reps earn points once per lift each week.</p>
    {source.paused && <p>Resume in You to change your rotation.</p>}
    {options.length ? <>
      <label>New lift
        <select name="lift" disabled={live?.pending}>{options.map(e =>
          <option key={e.templateId} value={e.templateId}>{e.title}</option>)}</select>
      </label>
      {!!view.lifts.length && <label>Replace
        <select value={replace} required={full} disabled={live?.pending} onChange={e => setReplace(e.target.value)}>
          <option value="">{full ? "Choose a lift" : "Keep all lifts"}</option>
          {view.lifts.map(e => <option key={e.templateId} value={e.templateId}>{e.title}</option>)}
        </select>
      </label>}
      <Button type="submit" disabled={live?.pending || source.paused}>{replace || full ? "Swap lift" : "Add lift"}</Button>
    </> : <p>No other rep-based exercises available.</p>}
    <p aria-live="polite">{live?.pending ? "Saving…" : live?.error || message}</p>
  </form>;
}

function OtherLifts({ lifts, unit }: { lifts: LiftHistory[]; unit: Unit }) {
  const [query, setQuery] = useState("");
  const filtered = lifts.filter(({ exercise }) => exercise.title.toLowerCase().includes(query.trim().toLowerCase()));
  return <section className={s.others}>
    <h2>Other lifts</h2>
    {lifts.length > 0 && <label className="eyebrow">Find a lift
      <input type="search" value={query} onChange={e => setQuery(e.target.value)} />
    </label>}
    {!filtered.length && <p className={s.note}>{query ? "No lifts match your search." : "No other lifts yet."}</p>}
    <Pages key={query} items={filtered}>{page => page.map(({ exercise, entries }) =>
      <JournalLink key={exercise.templateId} href={liftHref(exercise.templateId)} className={s.other}>
        <span>{exercise.title}<small>{entries.length ? entries.length + (entries.length === 1 ? " session" : " sessions") : "No sessions yet"}</small></span>
        {entries[0]?.top && <span>{setText(entries[0].top, unit)}</span>}
      </JournalLink>)}</Pages>
  </section>;
}
