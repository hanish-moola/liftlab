import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";
import { isAssisted, isBodyweight } from "../../core/history";
import type { JournalMark } from "../../core/journal";
import type { Unit, WorkoutSet } from "../../core/types";
import { fromKg } from "../../core/units";
import s from "./journal.module.css";

export const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format;
export const compact = new Intl.NumberFormat("en-US", {
  notation: "compact", maximumFractionDigits: 1,
}).format;

export function setText(set: WorkoutSet, unit: Unit) {
  const { weightKg, reps } = set;
  const weight = weightKg === null ? "" : number(fromKg(weightKg, unit)) + " " + unit;
  if (reps === null) return weight || "No weight or reps";
  const count = reps + (reps === 1 ? " rep" : " reps");
  if (!weight || (isBodyweight(set.exercise) && weightKg === 0)) return count;
  if (isAssisted(set.exercise)) return count + " · " + weight + " assistance";
  if (set.exercise.type === "bodyweight_reps") return count + " · " + weight + " added";
  return weight + " × " + reps;
}

export function Mark({ mark, session = false }: { mark: JournalMark; session?: boolean }) {
  return <span className={s.mark}>
    <span className={mark.result === "Missed" ? s.missed : undefined}>
      {session ? "Mark " + mark.result.toLowerCase() : mark.result}
    </span>
    {mark.edited && <small>Edited since settlement</small>}
  </span>;
}

// Keep the authenticated snapshot and sample edits in memory while navigating within Journal.
export function JournalLink({ href, children, current, className }: {
  href: string; children: ReactNode; current?: boolean; className?: string;
}) {
  return <Link href={href} prefetch={false} className={className} aria-current={current ? "page" : undefined}
    onNavigate={event => {
      event.preventDefault();
      if (current) return;
      window.history.pushState(null, "", href);
      window.scrollTo(0, 0);
      document.querySelector("main")?.focus({ preventScroll: true });
    }}>{children}</Link>;
}

export function liftHref(templateId: string) {
  return "/ring?lift=" + encodeURIComponent(templateId);
}

export function Stat({ label, children }: { label: string; children: ReactNode }) {
  return <div><dt className="eyebrow">{label}</dt><dd>{children}</dd></div>;
}

const pageSize = 20;

export function Pages<T>({ items, children }: {
  items: readonly T[]; children: (page: T[]) => ReactNode;
}) {
  const [offset, setOffset] = useState(0);
  const container = useRef<HTMLDivElement>(null);
  const start = offset < items.length ? offset : 0;
  const end = Math.min(items.length, start + pageSize);
  function goTo(next: number) {
    setOffset(next);
    container.current?.focus({ preventScroll: true });
    container.current?.scrollIntoView({ block: "start" });
  }
  return <div className={s.page} ref={container} tabIndex={-1}>
    {children(items.slice(start, end))}
    {items.length > pageSize && <div className={s.pager}>
      <button type="button" disabled={!start} onClick={() => goTo(start - pageSize)}>Previous</button>
      <span aria-live="polite">{start + 1}–{end} of {number(items.length)}</span>
      <button type="button" disabled={end === items.length} onClick={() => goTo(end)}>Next</button>
    </div>}
  </div>;
}
