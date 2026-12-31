"use client";

import { useState } from "react";
import { sessionDays } from "../../server/auth/lifetime";
import { Button } from "../Button";
import s from "./crew.module.css";

export function DeleteFriend() {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function remove() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth/friend", { method: "DELETE" });
      if (response.ok) return window.location.replace("/privacy");
      setError(response.status === 401 || response.status === 403
        ? "Friend access expired or unavailable. Contact the operator for deletion."
        : "Couldn’t confirm deletion. Try again.");
    } catch {
      setError("Couldn’t confirm deletion. Check your connection.");
    }
    setBusy(false);
  }

  return <section className={s.delete} aria-label="Friend account">
    <p>Friend access lasts {sessionDays} days in this browser. Deleting this account removes its
      name, memberships, calls, reactions and points. Your Hevy account stays separate.</p>
    <Button variant="secondary" aria-expanded={confirm} disabled={busy} onClick={() => setConfirm(!confirm)}>
      {confirm ? "Cancel" : "Delete friend account"}
    </Button>
    {confirm && <Button variant="secondary" disabled={busy} onClick={remove}>Confirm friend deletion</Button>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
