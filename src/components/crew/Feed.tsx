import { useState } from "react";
import { closeSheet, Sheet, Stakes } from "../../app/board/Sheet";
import board from "../../app/board/board.module.css";
import { POINTS, STEP_UP } from "../../core/config";
import type { Side, Stake } from "../../core/types";
import { formatNumber as number } from "../replay/format";
import type { CalledLine, ClosedLine, NewLine, Reply, SettledLine } from "./model";
import { reactions, type ReactionId } from "./reactions";
import s from "./crew.module.css";

const sides = { over: "Over", under: "Under" };
const statuses = { new: "New line", called: "Calls in", settled: "Settled", closed: "Calls closed" };

function ReactionPicker({ title, replies, selected, onReact, label, busy }: {
  title: string;
  replies: Reply[];
  selected?: ReactionId;
  busy?: boolean;
  onReact: (id: ReactionId) => void;
  label: string;
}) {
  const [open, setOpen] = useState(false);
  return <>
    <div className={s.reaction}>
      <div>
        {replies.map(({ name, reaction }, index) =>
          <div key={index} className={board.note}>{name} · {reactions[reaction]}</div>
        )}
        <span role="status">{selected && `You · ${reactions[selected]}`}</span>
      </div>
      <button aria-haspopup="dialog" aria-disabled={busy} onClick={() => !busy && setOpen(true)}
        aria-label={`${selected ? "Change reaction" : "React"} to ${title}`}>
        {selected ? "Change reaction" : "+ React"}
      </button>
    </div>
    {open && <Sheet title="React to the call" dismiss={() => setOpen(false)}>
      <p className={board.note}>{title} · {label}</p>
      <div className={s.picker}>
        {(Object.keys(reactions) as ReactionId[]).map(id =>
          <button key={id} aria-pressed={id === selected} onClick={event => {
            onReact(id);
            closeSheet(event.currentTarget);
          }}>{selected === id && "✓ "}{reactions[id]}</button>
        )}
      </div>
    </Sheet>}
  </>;
}

function winRule(line: NewLine, side: Side) {
  if (line.stepUp) {
    return (side === "over"
      ? `Over wins with ${STEP_UP.winReps}+ reps above the recent best. More pays the same.`
      : `Under wins without a set of ${STEP_UP.winReps}+ reps above the recent best.`) +
      " Excessive jumps void the line.";
  }
  if (line.unit === "kg" || line.unit === "lb") {
    return `${sides[side]} wins with volume ${side === "over" ? "above" : "below"} ${number(line.value)} ${line.unit}.` +
      (side === "over" ? " More pays the same." : "");
  }
  const count = side === "over" ? Math.ceil(line.value) : Math.floor(line.value);
  const unit = count === 1 ? line.unit.slice(0, -1) : line.unit;
  return side === "over" ? `Over wins with ${number(count)} ${unit} or more. More pays the same.`
    : `Under wins with ${number(count)} ${unit} or fewer.`;
}

export function CallSlip({ line, side, balance, label, onLock, dismiss }: {
  line: NewLine;
  side: Side;
  balance: number;
  label: string;
  onLock: (stake: Stake) => void;
  dismiss: () => void;
}) {
  const [stake, setStake] = useState<Stake>(POINTS.stakes[0]);
  return <Sheet title="Call slip" dismiss={dismiss}>
    <div className={board.selection}><div>
      <p className={board.note}>{line.name} · {line.title}</p>
      <strong>{sides[side]} {number(line.value)} {line.unit}</strong>
      <p>{winRule(line, side)}</p>
    </div></div>
    <Stakes stake={stake} setStake={setStake} balance={balance} odds={line.odds[side]} />
    <button className={board.primary} disabled={stake > balance} onClick={event => {
      onLock(stake);
      closeSheet(event.currentTarget);
    }}>Lock it in</button>
    <p className={board.sample}>{label}</p>
  </Sheet>;
}

type CardProps = {
  line: NewLine | CalledLine | SettledLine | ClosedLine;
  onPick: (line: NewLine, side: Side) => void;
  onReact: (reaction: ReactionId) => void;
  reaction?: ReactionId;
  busy?: boolean;
  label: string;
};

export function FeedCard({ line, onPick, onReact, reaction, label, busy }: CardProps) {
  const title = `${line.name} · ${line.title}`;
  const value = `${number(line.value)} ${line.unit}`;
  return <article className={board.card + " " + s.item} aria-label={title}>
    <div className={board.row}>
      <h3 className={s.status}>{statuses[line.kind]}</h3>
      {line.timeLeft && <span className={board.note}>{line.timeLeft}</span>}
      {line.kind !== "new" && <strong>{value}</strong>}
    </div>
    <p className={s.title}>{title}</p>
    {line.kind === "new" && <>
      <div className={board.tiles}>
        <div><span className={board.label}>Line</span><strong>{value}</strong></div>
        {(line.self ? ["over"] as const : ["over", "under"] as const).map(side => (
          <button key={side} disabled={busy} className={line.self ? board.span : board.tile} aria-haspopup="dialog"
            aria-label={`${sides[side]} ${value}, ${title}, ${line.odds[side]}×`}
            onClick={() => onPick(line, side)}>
            <span aria-hidden="true">{side === "over" ? "↑" : "↓"}</span> {sides[side]}
            <b>{line.odds[side]}×</b>
          </button>
        ))}
      </div>
      <p className={board.note}>{winRule(line, "over")}</p>
      <p className={board.note}>Lock your call to see the crew’s picks.</p>
    </>}
    {line.kind === "called" && <div className={s.calls} id={line.id} tabIndex={-1} role="group" aria-label="Calls in">
      <strong>You · {sides[line.own]}</strong>
      {line.others.map(({ name, side }, index) => <span key={index}>{name} · {sides[side]}</span>)}
    </div>}
    {line.selfCall && <p>You · {sides[line.selfCall]}{line.callVoid && " · Void · Points refunded"}</p>}
    {line.kind === "settled" && <>
      <strong className={s.score}>{number(line.result)} {line.resultUnit ?? line.unit} · {sides[line.winner]}</strong>
      <p>Winners · {line.winners.join(", ") || (line.selfCall ? "None" : "Only visible to callers")}</p>
      <p className={s.quote}>“{line.announcement}”</p>
    </>}
    {line.kind !== "new" && <ReactionPicker busy={busy} title={title} replies={line.replies}
      selected={reaction} onReact={onReact} label={label} />}
  </article>;
}

export function CrewStatus({ paused, voided }: { paused: { name: string }[]; voided: { name: string }[] }) {
  if (!paused.length && !voided.length) return null;
  return <div className={board.card}>
    {paused.map(({ name }, index) => <p key={index} className={board.row}><strong>{name}</strong> Paused</p>)}
    {voided.map(({ name }, index) => <p key={index} className={board.sets}>
      <strong>{name}</strong> Void · Points refunded
    </p>)}
  </div>;
}
