"use client";

import { useState, type ReactNode } from "react";
import { AppShell } from "../../components/AppShell";
import { Ring } from "../../components/ring/Ring";
import { ringView } from "../../components/ring/view";
import { RUST } from "../../core/config";
import { isBodyweight, isEligibleExercise } from "../../core/history";
import { useLive } from "../board/useLive";
import s from "../board/board.module.css";

export function LiveRing({ children }: { children: ReactNode }) {
  const { live, loading, error } = useLive("session");
  const [replace, setReplace] = useState("");
  if (loading) return <AppShell active="Journal"><p role="status">{error || "Loading your ring…"}</p></AppShell>;
  if (!live) return children;
  const { data, pending, submit } = live;
  const { lifterId, timeZone, workouts: history, pauses, lifts, now, unit, exercises } = data;
  const view = ringView({ context: { lifterId, timeZone, history, pauses }, lifts, now, unit, exercises });
  const options = data.exercises.filter(e => (isEligibleExercise(e) || isBodyweight(e)) &&
    !view.lifts.some(l => l.templateId === e.templateId));
  const full = view.lifts.length >= RUST.maxLifts;
  return <AppShell active="Journal" badge={<strong>{data.paused ? "Paused" : "Your Hevy lifts"}</strong>}>
    {view.lifts.length ? <Ring view={view} /> : <>
      <p className="eyebrow">Journal</p>
      <h1>Your rotation</h1>
      <p>Rust is a game score, not a measure of strength.</p>
      <p>Choose a lift below. One qualifying session earns its first points.</p>
    </>}
    <div className={s.manager}>
      <form className={s.card} onSubmit={async event => {
        event.preventDefault();
        const templateId = String(new FormData(event.currentTarget).get("lift"));
        if (await submit({ action: "ring", templateId, replaceTemplateId: replace || undefined })) setReplace("");
      }}>
        <h2>Ring lifts · {view.lifts.length} / {RUST.maxLifts}</h2>
        <p className={s.note}>One swap per week. Two working sets of 5+ reps earn points once per lift each week.</p>
        {options.length ? <>
          <label>New lift
            <select name="lift">{options.map(e => <option key={e.templateId} value={e.templateId}>{e.title}</option>)}</select>
          </label>
          {!!view.lifts.length && <label>Replace
            <select value={replace} required={full} onChange={e => setReplace(e.target.value)}>
              <option value="">{full ? "Choose a lift" : "Keep all lifts"}</option>
              {view.lifts.map(e => <option key={e.templateId} value={e.templateId}>{e.title}</option>)}
            </select>
          </label>}
          <button className={s.action} disabled={pending || data.paused}>{replace || full ? "Swap lift" : "Add lift"}</button>
        </> : <p>No other rep-based exercises available.</p>}
        <p role="status">{pending ? "Saving…" : error}</p>
      </form>
    </div>
  </AppShell>;
}
