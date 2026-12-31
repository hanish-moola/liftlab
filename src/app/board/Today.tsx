import { useEffect, useState } from "react";
import { Beaten, BigNumber, claimWin, type Win } from "../../components/Beaten";
import { useDialogReturn } from "../../components/useDialogReturn";
import { Plate } from "../../components/Plate";
import { crewRequest, type Account } from "../../components/crew/api";
import { feed, type CrewView } from "../../components/crew/live";
import type { NewLine } from "../../components/crew/model";
import { formatNumber as number } from "../../components/replay/format";
import { weeklyProgress, type Week } from "./week";
import { sampleCrew } from "../../sample/crew";
import type { Snapshot } from "../../server/live/service";
import type { BoardLine } from "./data";
import { claimRecentWin, terms, weight } from "./liveLines";
import energy from "../../components/energy.module.css";
import s from "./board.module.css";

export type Circle = { account: Account; crewId?: string } | null;
const small = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

function ThisWeek({ count, goal, sample, open }: Week & { sample: boolean; open: () => void }) {
  const left = goal ? goal - count : 0;
  return <section className={s.week}>
    <div className={s.row}>
      <h2 className="eyebrow">This week{sample && " · Sample"} <small>{count}{goal && " of " + goal} {count === 1 && !goal ? "session" : "sessions"}</small></h2>
      <span>{left > 0 ? (small[left] ?? left) + " to go" : goal ? "goal met" : "No goal yet"}</span>
    </div>
    {goal ? <div className={s.progress} aria-hidden="true">
      {Array.from({ length: goal }, (_, i) => <i key={i} className={i < count ? s.filled : undefined} />)}
    </div> : <button className={s.setting} onClick={open}>Choose goal</button>}
  </section>;
}

function FromCircle({ circle, first }: { circle: Circle; first: boolean }) {
  const [view, setView] = useState<CrewView>();
  const [now, setNow] = useState(Date.now);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!circle?.crewId) return;
    const controller = new AbortController();
    crewRequest<CrewView>(circle.account, undefined, circle.crewId, controller.signal)
      .then(data => { if (!controller.signal.aborted) { setNow(Date.now()); setView(data); } })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [circle]);
  const next = view ? feed(view, now).cards.map(item => item.line)
    .find((item): item is NewLine => item.kind === "new" && !item.self)
    : !circle ? sampleCrew(null).line : null;
  const href = circle?.crewId ? "/crew?account=" + circle.account + "&crewId=" + circle.crewId : "/crew";
  return <a href={href} className={s.waiting}>
    <span>
      <span className="eyebrow">From your circle{!circle && " · Sample"}</span>
      {next ? <>
        <strong>{next.name} · {next.title}</strong>
        <small>Mark {number(next.value)} {next.unit} · {first
          ? next.stepUp ? "match it to win" : number(Math.ceil(next.value)) + " beats it"
          : "more or fewer?"}</small>
      </> : <strong>{!circle?.crewId ? "Start a circle" : failed ? "Open your circle to refresh"
        : view ? "No calls waiting" : "Checking for calls…"}</strong>}
    </span>
    <span aria-hidden="true">→</span>
  </a>;
}

export function nextMark(data: Snapshot) {
  const called = new Set(data.calls.filter(c => c.callerId === data.lifterId).map(c => c.lineId));
  const open = data.lines.filter(l => l.lifterId === data.lifterId && l.status === "open" && l.expiresAt > data.now);
  const available = open.filter(l => !called.has(l.id) && (l.locksAt === null || l.locksAt >= data.now));
  const line = available.find(l => l.market === "lift") ?? available[0] ?? open.find(l => l.market === "lift") ?? open[0];
  if (!line) return;
  const { title, win, metric } = terms(line, data);
  const exercise = "templateId" in line ? data.exercises.find(e => e.templateId === line.templateId)?.title : null;
  return {
    title: line.market === "lift" ? exercise ?? "Lift" : title,
    label: line.market === "lift" ? weight(line.calledKg, line.unit) : line.market === "step_up" ? "Recent best" : metric,
    value: line.market === "step_up" ? null : line.line,
    detail: line.market === "lift" ? beats(line.winningNumber) : win,
    id: available.includes(line) ? line.id : undefined,
    status: called.has(line.id) ? "Called · More" : "Calls locked",
  };
}

function beats(target: number) {
  const text = small[target] ?? number(target);
  return "reps. " + text.charAt(0).toUpperCase() + text.slice(1) + " beats it. More pays the same.";
}

// Only Today has settlement timestamps, including for calls made in Circle.
function LiveWin({ data }: { data: Snapshot }) {
  const [win, setWin] = useState<Win>();
  useDialogReturn(win && "lines");
  useEffect(() => {
    const frame = requestAnimationFrame(() => setWin(claimRecentWin(data, claimWin)));
    return () => cancelAnimationFrame(frame);
  }, [data]);
  return win ? <Beaten win={win} dismiss={() => setWin(undefined)} /> : null;
}

export function Today({ data, sampleWeek, circle, sample, open, play, disabled }: {
  data?: Snapshot; sampleWeek: Week; circle: Circle; sample?: BoardLine;
  open: (id?: string) => void; play: (line: BoardLine) => void; disabled: boolean;
}) {
  const mark = data ? nextMark(data) : sample && {
    title: sample.category + " day.", value: sample.line, detail: beats(Math.ceil(sample.line)),
    label: number(sample.load!) + " " + sample.weightUnit, id: sample.id, status: "",
  };
  const progress = data ? weeklyProgress(data.workouts, data.now, data.timeZone, data.goal?.targetWorkouts) : sampleWeek;
  return <>
    <section className={energy.today}>
      <h1>{mark?.title ?? (data?.paused ? "On pause." : data ? "Your next set." : "Practice rounds.")}</h1>
      {mark ? <>
        <span className="eyebrow">{data ? "Your mark" : "Sample mark"} · {mark.label}</span>
        {mark.value !== null && <BigNumber value={mark.value} />}
        <p>{mark.detail}{!mark.id && " " + mark.status}</p>
      </> : <p>{data ? data.paused ? "Resume in You whenever you like." :
        "Choose a lift and weight to set your next mark." : "Try another exercise or a sample friend below."}</p>}
      {mark?.id ? <button id="beat" disabled={disabled} aria-haspopup="dialog"
        onClick={() => data ? open(mark.id) : play(sample!)}>I’ll beat it</button>
        : data && <button id="lines" onClick={() => open()}>My marks</button>}
      <Plate />
    </section>
    <ThisWeek {...progress} sample={!data} open={() => open()} />
    <FromCircle circle={circle} first={!mark} />
    {data && <>
      {mark?.id && <button id="lines" className={s.setting} onClick={() => open()}>My marks</button>}
      {data.reconnect && <a className={s.link} href="/connect">Reconnect Hevy to open marks</a>}
      {data.importing && <p role="status">Import pending. Reload in a moment.</p>}
      <LiveWin data={data} />
    </>}
  </>;
}
