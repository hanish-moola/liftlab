"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { LiveWins } from "../../components/Beaten";
import { AppShell } from "../../components/AppShell";
import { useEffect, useState, useTransition } from "react";
import type { CrewAccount } from "../../server/auth/crew";
import type { Side, Stake } from "../../core/types";
import { DeleteFriend } from "../../components/crew/DeleteFriend";
import { CallSlip, CrewStatus, FeedCard } from "../../components/crew/Feed";
import { Hero } from "../../components/crew/Hero";
import { Manage, type Management } from "../../components/crew/Manage";
import { Sharing, Standings } from "../../components/crew/Sharing";
import { accountLabel, crewRequest } from "../../components/crew/api";
import { circleWins, feed, options, preview, type CrewView, type Member } from "../../components/crew/live";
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
  return <p className={board.note}>Rotation · {items.map(r => r.exercise + " " + r.value).join(" · ")}</p>;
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

type CrewProps = { accounts: CrewAccount[]; initial: CrewAccount; crewId?: string };
type Invite = { crewId: string; href: string };

// Remount for every crew, so a view, slip or action can never outlive its crew.
// The server returns an invite only once. Hold it here while a new crew opens.
export function LiveCrew(props: CrewProps) {
  const [invite, setInvite] = useState<Invite>();
  const [notice, setNotice] = useState("");
  const search = useSearchParams().toString();

  useEffect(() => {
    // Next ignores Back to an entry made by a section link, even across crews.
    function restore(event: PopStateEvent) {
      if (!event.state && new URLSearchParams(window.location.search).toString() !== search) window.location.reload();
    }
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, [search]);

  return <>
    <Crew key={props.crewId} {...props} invite={invite?.crewId === props.crewId ? invite?.href : undefined}
      setInvite={setInvite} setNotice={setNotice} />
    <p role="status" className={s.announcement}>{notice}</p>
  </>;
}

function Crew({ accounts, initial, crewId, invite, setInvite, setNotice }: CrewProps & {
  invite?: string; setInvite: (invite?: Invite) => void; setNotice: (notice: string) => void;
}) {
  const router = useRouter();
  const { account, name, crews } = initial;
  const [view, setView] = useState<CrewView>();
  const [loading, setBusy] = useState(!!crewId);
  const [switching, startSwitch] = useTransition();
  const busy = loading || switching;
  function switchTo(url: string) {
    setInvite(undefined);
    setNotice("");
    startSwitch(() => router.push(url));
  }
  const [error, setError] = useState("");
  const [now, setNow] = useState(Date.now);
  const [slip, setSlip] = useState<{ line: NewLine; side: Side }>();
  const [focus, setFocus] = useState(invite ? "members" : "");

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
  }, [focus, slip, view]);

  async function update(change?: Change) {
    if (busy) return;
    setBusy(true);
    setError("");
    setFocus("");
    setNotice("");
    let saved = false;
    try {
      if (change) {
        const result = await crewRequest<{ crewId?: string; invitePath?: string }>(account, { ...change, crewId });
        saved = true;
        if (change.action === "leave") return window.location.replace("/crew?account=" + account);
        if (change.action === "remove") setInvite(undefined);
        if (result.crewId && result.invitePath) {
          setInvite({ crewId: result.crewId, href: new URL(result.invitePath, window.location.origin).href });
          setNotice("New invite link ready.");
        }
        if (change.action === "create") {
          // Navigate through the server. Rewriting only the URL leaves the
          // router on the previous crew, so choosing that circle does nothing.
          startSwitch(() => router.replace(`/crew?account=${account}&crewId=${result.crewId}`));
          return setBusy(false);
        }
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : "Couldn’t confirm the change.");
    }
    // Re-read even after refusal. A pause, a revoked share or a late workout
    // can invalidate a slip while it is open.
    try {
      if (crewId) {
        const next = await crewRequest<CrewView>(account, undefined, crewId);
        setView(next);
        setNow(Date.now());
        if (saved && change?.action === "call") setFocus(change.lineId);
        // The removed member's button is gone, so move to the list.
        if (change?.action === "remove") setFocus("members");
      }
    } catch {
      setView(undefined);
      setError("Couldn’t refresh this circle. Reload to check your membership.");
      setFocus("reload");
    } finally {
      setBusy(false);
    }
  }

  const viewer = view?.members[view.selfIndex];
  const balance = view?.standings.find(row => row.index === view.selfIndex)?.points;
  const items = view && feed(view, now);
  const hevy = account === "hevy";
  const label = accountLabel[account] + " · " + name;

  return <AppShell active="Circle" busy={busy} badge={
    <>{view?.removable && <a href="#members" className={s.invite}>Invite</a>}<span role="status">{busy ? "Updating…" : balance !== undefined && `${balance.toLocaleString("en-US")} circle points`}</span></>
  }>
    <div className={s.crew}>
      {error && <p role="alert">{error} <a id="reload" href="/crew">Reload circles</a></p>}
      <Hero title={crewId ? name : "Circle"}>{crewId ? accountLabel[account] : label}</Hero>
      <div className={s.controls}>
        {accounts.length > 1 && <label>Play as
          <select disabled={busy} value={account} onChange={event =>
            switchTo("/crew?account=" + event.target.value)}>
            {accounts.map(a => <option key={a.account} value={a.account}>{accountLabel[a.account]} · {a.name}</option>)}
          </select>
        </label>}
        {crews.length > 1 && <label>Your circles
          <select disabled={busy} value={crewId} onChange={event =>
            switchTo(`/crew?account=${account}&crewId=${event.target.value}`)}>
            {crews.map(id => <option key={id} value={id}>Circle · {id.slice(0, 8)}</option>)}
          </select>
        </label>}
        {!crews.length && <p>Start an invite-only circle or open a link from a friend.
          Your workout sharing starts off.</p>}
        <button className={crews.length ? board.back : s.cta} disabled={busy}
          onClick={() => update({ action: "create" })}>Create circle</button>
      </div>
      {!switching && view && items && viewer && <>
        <nav className={s.nav} aria-label="Circle">
          <a href="#feed">Feed</a>
          <a href="#standings">Standings</a>
          {hevy && <a href="#sharing">Sharing</a>}
          <a href="#members">Members</a>
        </nav>
        <div className={s.layout}>
          <Standings viewer={viewer.displayName}
              rows={view.standings.map(row => ({ ...row, self: row.index === view.selfIndex }))} />
          <section id="feed" aria-label="Feed" className={s.stack}>
            <div className={board.row}>
              <h2 className="eyebrow">Now</h2>
              <button className={board.back} aria-disabled={busy} onClick={() => update()}>Refresh circle</button>
            </div>
            {!items.cards.length && !items.rings.length && !items.paused.length && !items.voided.length &&
              <p className={board.note}>Nothing shared yet. {hevy && "Choose markets in Sharing to show your marks."}</p>}
            {items.cards.map(({ line, reaction }) =>
              <FeedCard key={line.id} line={line} reaction={reaction} label={label} busy={busy || balance === undefined}
                onPick={(line, side) => { if (!busy) { setFocus(""); setSlip({ line, side }); } }}
                onReact={reaction => update({ action: "react", lineId: line.id, reaction })} />)}
            {items.rings.map(({ name, ring }, index) =>
              <article className={board.card} key={index}><strong>{name}</strong><Ring items={ring} /></article>)}
            <CrewStatus paused={items.paused} voided={items.voided} />
          </section>
          <div className={s.stack}>
            {hevy && <Sharing options={options} shared={view.sharing} busy={busy}
              onToggle={market => update({ action: "share", market, enabled: !view.sharing.includes(market) })}>
              <Preview member={viewer} now={now} />
            </Sharing>}
            <Manage view={view} invite={invite} send={update} busy={busy} />
          </div>
        </div>
        {!slip && !busy && <LiveWins wins={circleWins(viewer)} />}
        {slip && balance !== undefined && <CallSlip {...slip} balance={balance} label={label} dismiss={() => setSlip(undefined)}
          onLock={stake => update({ action: "call", lineId: slip.line.id, side: slip.side, stake })} />}
      </>}
      {!switching && !hevy && <DeleteFriend />}
      <a href="/privacy" className={board.link}>Privacy</a>
    </div>
  </AppShell>;
}
