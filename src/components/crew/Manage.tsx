import { useRef, useState } from "react";
import { CREW_CAPACITY } from "../../config/crew";
import { Sheet, closeSheet } from "../../app/board/Sheet";
import type { CrewView } from "./live";
import board from "../../app/board/board.module.css";
import s from "./crew.module.css";

export type Management = { action: "leave" | "invite" } | { action: "remove"; memberId: string };

export function Manage({ view, invite, send, busy }: {
  view: CrewView;
  invite?: string;
  send: (action: Management) => void;
  busy: boolean;
}) {
  const [target, setTarget] = useState<{ memberId: string; name: string } | "leave">();
  const [feedback, setFeedback] = useState("");
  const link = useRef<HTMLInputElement>(null);

  async function copy() {
    if (!invite) return;
    try {
      await navigator.clipboard.writeText(invite);
      setFeedback("Invite link copied.");
    } catch {
      link.current?.select();
      setFeedback("Select the link and copy it manually.");
    }
  }

  // Busy buttons here use aria-disabled. A disabled button drops keyboard focus.
  return <section id="members" tabIndex={-1} className={board.card} aria-labelledby="members-title">
    <h2 className="eyebrow" id="members-title">Members · {view.members.length}/{CREW_CAPACITY}</h2>
    {view.removable && <>
      <p className={board.note}>You own this circle. Anyone with the link can join. A new link cancels the previous one.</p>
      {invite && <>
        <label>Invite link
          <input ref={link} readOnly value={invite} onFocus={event => event.target.select()} />
        </label>
        <button className={s.cta} onClick={copy}>Copy invite link</button>
        <p role="status">{feedback}</p>
      </>}
      <button className={board.action} aria-disabled={busy} onClick={() => {
        setFeedback("");
        send({ action: "invite" });
      }}>Generate new invite link</button>
      {view.removable.map(({ index, memberId }) => {
        const name = view.members[index]!.displayName;
        return <div className={board.sets} key={memberId}>
          <strong>{name}</strong>
          <button className={board.back} aria-label={`Remove ${name}, member ${index + 1}`} aria-disabled={busy}
            aria-haspopup="dialog" onClick={() => !busy && setTarget({ memberId, name })}>Remove</button>
        </div>;
      })}
    </>}
    <button className={board.back} aria-haspopup="dialog" aria-disabled={busy}
      onClick={() => !busy && setTarget("leave")}>Leave circle</button>
    {target && <Sheet title={target === "leave" ? "Leave circle?" : `Remove ${target.name}?`}
      dismiss={() => setTarget(undefined)}>
      <p>{target === "leave"
        ? "Your sharing stops. If you own the circle, another member becomes owner or the empty circle closes."
        : "This member loses access and the current invite link stops working."}</p>
      <button className={board.primary} onClick={event => closeSheet(event.currentTarget)}>Cancel</button>
      <button className={board.back} disabled={busy} onClick={event => {
        closeSheet(event.currentTarget);
        send(target === "leave" ? { action: "leave" } : { action: "remove", memberId: target.memberId });
      }}>{target === "leave" ? "Confirm leave" : "Confirm removal"}</button>
    </Sheet>}
  </section>;
}
