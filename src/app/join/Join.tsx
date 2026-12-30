"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { accountLabel, crewRequest } from "../../components/crew/api";
import { Hero } from "../../components/crew/Hero";
import type { CrewAccount } from "../../server/auth/crew";
import { sessionDays } from "../../server/auth/lifetime";
import board from "../board/board.module.css";
import s from "../../components/crew/crew.module.css";

export function Join({ accounts }: { accounts: Omit<CrewAccount, "crews">[] | null }) {
  const [account, setAccount] = useState(accounts?.[0]?.account);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function join(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const token = window.location.hash.slice(1);
    if (!token) return setError("Open the full invite link, including the part after #.");
    setBusy(true);
    setError("");
    try {
      if (!account) {
        // The API prefers any session cookie to a typed name. Another tab may
        // have signed in since this page loaded, so refuse to join as that account.
        const session = await fetch("/api/crew", { cache: "no-store" });
        if (session.ok) throw new Error("You’re now signed in on this browser. Reload to choose who joins.");
        if (session.status !== 401) throw new Error("Couldn’t join. Try the link again.");
      }
      const { crewId } = await crewRequest<{ crewId: string }>(account, {
        action: "join", token, displayName: name.trim(),
      });
      window.location.replace("/crew?" + new URLSearchParams({ account: account ?? "friend", crewId }));
    } catch (error) {
      setError(error instanceof Error ? error.message : "Couldn’t join. Try the link again.");
      setBusy(false);
    }
  }

  return <div className={board.board}>
    <main className={board.main + " " + s.join}>
      <Link className={board.ring} href="/">← Friends</Link>
      <Hero title="Join">Call your crew’s lines and compare points.</Hero>
      {accounts === null ? <p>Invites are unavailable. <a href="/crew">See the sample crew</a></p> :
        <form className={board.card} onSubmit={join}>
          <h2>Join crew</h2>
          {account ? <label>Join as
            <select value={account} disabled={busy} onChange={event =>
              setAccount(accounts.find(a => a.account === event.target.value)!.account)}>
              {accounts.map(a => <option key={a.account} value={a.account}>{accountLabel[a.account]} · {a.name}</option>)}
            </select>
          </label> : <label>Display name
            <input required value={name} maxLength={64} autoComplete="nickname" disabled={busy}
              onChange={event => setName(event.target.value)} />
          </label>}
          <p>Members see your name, crew points, calls and reactions.</p>
          <p className={board.note}>{account === "hevy"
            ? "Workout sharing starts off. Choose what to show in Crew."
            : `No Hevy needed. Friend access lasts ${sessionDays} days in this browser. Clearing cookies ends access. Delete your friend account before access expires or contact the operator.`}</p>
          <a href="/privacy" target="_blank" rel="noreferrer">Privacy and deletion (new tab)</a>
          {error && <p role="alert" className={board.loss}>{error}</p>}
          <button disabled={busy || (!account && !name.trim())} className={s.cta}>
            {busy ? "Joining…" : "Join crew"}
          </button>
        </form>}
    </main>
  </div>;
}
