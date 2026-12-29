"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import type { CrewAccount } from "../../server/auth/crew";
import type { Side, Stake } from "../../core/types";
import { DeleteFriend } from "../../components/crew/DeleteFriend";
import { CallSlip, CrewStatus, FeedCard } from "../../components/crew/Feed";
import { Hero } from "../../components/crew/Hero";
import { Manage, type Management } from "../../components/crew/Manage";
import { Sharing, Standings } from "../../components/crew/Sharing";
import { accountLabel, crewRequest } from "../../components/crew/api";
import { feed, options, preview, type CrewView, type Member } from "../../components/crew/live";
import type { NewLine, ShareKey } from "../../components/crew/model";
import type { ReactionId } from "../../components/crew/reactions";
import board from "../board/board.module.css";
import s from "../../components/crew/crew.module.css";

type Change = Management
  | { action: "create" }
  | { action: "share"; market: ShareKey; enabled: boolean }
  | { action: "call"; lineId: string; side: Side; stake: Stake }
  | { action: "react"; lineId: string; reaction: ReactionId };

function Ring({ items }: { items: NonNullable<Member["ring"]> }) {
  return <p className={board.note}>Rust Ring · {items.map(r => r.exercise + " " + r.value).join(" · ")}</p>;
}

function Preview({ member, now }: { member: Member; now: number }) {
  return <>
    <strong>{member.displayName}</strong>
    {member.status === "paused" ? <p>Paused</p> : <>
      {member.lines.map(line => <p className={board.note} key={line.id}>{preview(line, now)}</p>)}
      {!!member.ring.length && <Ring items={member.ring} />}
      {!member.lines.length && !member.ring.length && <p>No items yet.</p>}
    </>}
  </>;
}

export function LiveCrew({ accounts, initial, crewId }: {
  accounts: CrewAccount[]; initial: CrewAccount; crewId?: string;
}) {
  const router = useRouter();
  const { account, name } = initial;
  const [crews, setCrews] = useState(initial.crews);
  const [view, setView] = useState<CrewView>();
  const [invite, setInvite] = useState("");
  const [loading, setBusy] = useState(!!crewId);
  const [switching, startSwitch] = useTransition();
  const busy = loading || switching;
  function switchTo(url: string) {
    startSwitch(() => router.push(url));
  }
  const [error, setError] = useState("");
  const [now, setNow] = useState(Date.now);
  const [slip, setSlip] = useState<{ line: NewLine; side: Side }>();
  const [focus, setFocus] = useState("");

  useEffect(() => {
    if (!crewId) return;
    const controller = new AbortController();
    crewRequest<CrewView>(account, undefined, crewId, controller.signal).then(data => {
      if (!controller.signal.aborted) setView(data);
    }).catch(error => {
      if (!controller.signal.aborted) setError(error.message);
    }).finally(() => {
      if (!controller.signal.aborted) setBusy(false);
    });
    return () => controller.abort();
  }, [account, crewId]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (focus && !slip) document.getElementById(focus)?.focus();
  }, [focus, slip]);

  async function update(change?: Change) {
    if (busy) return;
    setBusy(true);
    setError("");
    setFocus("");
    let id = view?.crewId;
    let saved = false;
    try {
      if (change) {
        const result = await crewRequest<{ crewId?: string; invitePath?: string }>(account, { ...change, crewId: id });
        saved = true;
        if (change.action === "leave") return window.location.replace("/crew?account=" + account);
        if (change.action === "remove") setInvite("");
        if (result.invitePath) setInvite(new URL(result.invitePath, window.location.origin).href);
        if (change.action === "create" && result.crewId) {
          id = result.crewId;
          setCrews([...crews, id]);
          setView(undefined);
          window.history.replaceState(null, "", `/crew?account=${account}&crewId=${id}`);
        }
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : "Couldn’t confirm the change.");
    }
    // Re-read even after refusal. A pause, a revoked share or a late workout
    // can invalidate a slip while it is open.
    try {
      if (id) {
        const next = await crewRequest<CrewView>(account, undefined, id);
        setView(next);
        setNow(Date.now());
        if (saved && change?.action === "call") setFocus(change.lineId);
        if (saved && change?.action === "create") setFocus("members");
      }
    } catch {
      setView(undefined);
      setError("Couldn’t refresh this crew. Reload to check your membership.");
    } finally {
      setBusy(false);
    }
  }

  const viewer = view?.members[view.selfIndex];
  const balance = view?.standings.find(row => row.index === view.selfIndex)?.points;
  const items = view && feed(view, now);
  const hevy = account === "hevy";
  const label = accountLabel[account] + " · " + name;

  return <div className={board.board}>
    <header className={board.header}>
      <div className={board.row}>
        <Link className={board.ring} href="/">← Friends</Link>
        <span role="status" className={board.note}>{busy ? "Updating…" : balance !== undefined && `${balance.toLocaleString("en-US")} crew points`}</span>
        <a href="/privacy" className={board.ring}>Privacy</a>
      </div>
      {error && <p role="alert" className={s.error}>{error} <a href="/crew">Reload crews</a></p>}
    </header>
    <main className={board.main + " " + s.crew} aria-busy={busy}>
      <Hero title="Crew">{label}</Hero>
      <div className={s.controls}>
        {accounts.length > 1 && <label>Play as
          <select disabled={busy} value={account} onChange={event =>
            switchTo("/crew?account=" + event.target.value)}>
            {accounts.map(a => <option key={a.account} value={a.account}>{accountLabel[a.account]} · {a.name}</option>)}
          </select>
        </label>}
        {crews.length > 1 && <label>Your crews
          <select disabled={busy} value={view?.crewId ?? crewId} onChange={event =>
            switchTo(`/crew?account=${account}&crewId=${event.target.value}`)}>
            {crews.map(id => <option key={id} value={id}>Crew · {id.slice(0, 8)}</option>)}
          </select>
        </label>}
        {!crews.length && <p>Start an invite-only crew or open a link from a friend.
          Your workout sharing starts off.</p>}
        <button className={crews.length ? board.action : s.cta} disabled={busy}
          onClick={() => update({ action: "create" })}>Create crew</button>
      </div>
      {!switching && view && items && viewer && <>
        <nav className={s.nav} aria-label="Crew">
          <a href="#feed">Feed</a>
          <a href="#standings">Standings</a>
          {hevy && <a href="#sharing">Sharing</a>}
          <a href="#members">Members</a>
        </nav>
        <div className={s.layout}>
          <section id="feed" aria-label="Feed" className={s.stack}>
            <div className={board.row}>
              <h2>Crew feed</h2>
              <button className={board.back} disabled={busy} onClick={() => update()}>Refresh crew</button>
            </div>
            {!items.cards.length && !items.rings.length && !items.paused.length && !items.voided.length &&
              <p className={board.note}>Nothing shared yet. {hevy && "Choose markets in Sharing to show your lines."}</p>}
            {items.cards.map(({ line, reaction }) =>
              <FeedCard key={line.id} line={line} reaction={reaction} label={label} busy={busy}
                onPick={(line, side) => { if (!busy) { setFocus(""); setSlip({ line, side }); } }}
                onReact={reaction => update({ action: "react", lineId: line.id, reaction })} />)}
            {items.rings.map(({ name, ring }, index) =>
              <article className={board.card} key={index}><strong>{name}</strong><Ring items={ring} /></article>)}
            <CrewStatus paused={items.paused} voided={items.voided} />
          </section>
          <div className={s.stack}>
            <Standings viewer={viewer.displayName}
              rows={view.standings.map(row => ({ ...row, self: row.index === view.selfIndex }))} />
            {hevy && <Sharing options={options} shared={view.sharing} busy={busy}
              onToggle={market => update({ action: "share", market, enabled: !view.sharing.includes(market) })}>
              <Preview member={viewer} now={now} />
            </Sharing>}
            <Manage key={view.crewId} view={view} invite={invite} send={update} busy={busy} />
          </div>
        </div>
        {slip && <CallSlip {...slip} balance={balance ?? 0} label={label} dismiss={() => setSlip(undefined)}
          onLock={stake => update({ action: "call", lineId: slip.line.id, side: slip.side, stake })} />}
      </>}
      {!switching && !hevy && <DeleteFriend />}
    </main>
  </div>;
}
