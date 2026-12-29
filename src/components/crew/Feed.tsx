import { useState } from "react";
import { closeSheet, Sheet, Stakes } from "../../app/board/Sheet";
import board from "../../app/board/board.module.css";
import { POINTS } from "../../core/config";
import type { Side, Stake } from "../../core/types";
import { formatNumber as number } from "../replay/format";
import type { CalledLine, NewLine, Reply, SettledLine } from "./model";
import { reactions, type ReactionId } from "./reactions";
import s from "./crew.module.css";

const sides = { over: "Over", under: "Under" };
const statuses = { new: "New line", called: "Calls in", settled: "Settled" };

function ReactionPicker({ title, replies, selected, onReact, label }: {
  title: string;
  replies: Reply[];
  selected?: ReactionId;
  onReact: (id: ReactionId) => void;
  label: string;
}) {
  const [open, setOpen] = useState(false);
  return <>
    <div className={s.reaction}>
      <div>
        {replies.map(({ name, reaction }) =>
          <div key={name} className={board.note}>{name} · {reactions[reaction]}</div>
        )}
        <span role="status">{selected && `You · ${reactions[selected]}`}</span>
      </div>
      <button aria-haspopup="dialog" onClick={() => setOpen(true)}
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
  line: NewLine | CalledLine | SettledLine;
  onPick: (line: NewLine, side: Side) => void;
  onReact: (reaction: ReactionId) => void;
  reaction?: ReactionId;
  label: string;
};

export function FeedCard({ line, onPick, onReact, reaction, label }: CardProps) {
  const title = `${line.name} · ${line.title}`;
  const value = `${number(line.value)} ${line.unit}`;
  return <article className={board.card + " " + s.item} aria-label={title}>
    <div className={board.row}>
      <h3 className={s.status}>{statuses[line.kind]}</h3>
      {line.kind === "new" && <span className={board.note}>{line.timeLeft}</span>}
      {line.kind !== "new" && <strong>{value}</strong>}
    </div>
    <p className={s.title}>{title}</p>
    {line.kind === "new" && <>
      <div className={board.tiles}>
        <div><span className={board.label}>Line</span><strong>{value}</strong></div>
        {(["over", "under"] as const).map(side => (
          <button key={side} className={board.tile} aria-haspopup="dialog"
            aria-label={`${sides[side]} ${value}, ${title}, ${line.odds[side]}×`}
            onClick={() => onPick(line, side)}>
            <span aria-hidden="true">{side === "over" ? "↑" : "↓"}</span> {sides[side]}
            <b>{line.odds[side]}×</b>
          </button>
        ))}
      </div>
      <p className={board.note}>{number(Math.ceil(line.value))} {line.unit} wins Over. More pays the same.</p>
      <p className={board.note}>Lock your call to see the crew’s picks.</p>
    </>}
    {line.kind === "called" && <div className={s.calls} id={line.id} tabIndex={-1} role="group" aria-label="Calls in">
      <strong>You · {sides[line.own]}</strong>
      {line.others.map(({ name, side }) => <span key={name}>{name} · {sides[side]}</span>)}
    </div>}
    {line.kind === "settled" && <>
      <strong className={s.score}>{number(line.result)} {line.unit} · {sides[line.winner]}</strong>
      <p>Winners · {line.winners.join(", ")}</p>
      <p className={s.quote}>“{line.announcement}”</p>
    </>}
    {line.kind !== "new" && <ReactionPicker title={title} replies={line.replies}
      selected={reaction} onReact={onReact} label={label} />}
  </article>;
}

export function CrewStatus({ paused, voided }: { paused: { name: string }; voided: { name: string } }) {
  return <div className={board.card}>
    <p className={board.row}><strong>{paused.name}</strong> Paused</p>
    <p className={board.sets}><strong>{voided.name}</strong> Void · Points refunded</p>
  </div>;
}
