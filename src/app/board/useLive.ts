import { useEffect, useState } from "react";
import { forgetWins } from "../../components/Beaten";
import { playerMessage } from "../../components/copy";
import type { NoLine } from "../../core/types";
import type { BoardMode } from "../../server/live/mode";
import type { Action, Snapshot } from "../../server/live/service";

const reasons = {
  insufficient_history: "More history needed.",
  no_goal: "Set a weekly goal first.",
  ineligible_exercise: "Choose an eligible exercise.",
  weight_out_of_range: "Choose a weight in the range shown.",
  implied_reps_out_of_range: "That weight predicts fewer than 1 or more than 20 reps. Try another weight.",
  absence: "First session back after 28 days. No scored Lift or Step-up.",
  spike: "Recent working sets exceed 1.5× your prior four-week average. This mark is on hold.",
  step_up_not_earned: "Step-up needs 8+ reps at the recent best weight in two of the last three sessions.",
  paused: "This mark is paused.",
  already_open: "That mark is already open.",
  already_selected: "Already in your rotation.",
  ring_full: "Choose a lift to replace.",
  lift_not_selected: "Choose a lift in your rotation.",
  weekly_swap_limit: "One swap per week. Try again Monday.",
};

export function refusal(result: NoLine) {
  const count = result.missing;
  const label = result.market === "week" ? "full week" : "session";
  return count ? `Needs ${count} more ${label}${count === 1 ? "" : "s"}.` : reasons[result.reason];
}

async function read(signal?: AbortSignal): Promise<Snapshot | null> {
  const response = await fetch("/api/live", { cache: "no-store", signal });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error();
  return response.json();
}

export type Live = {
  data: Snapshot;
  pending: boolean;
  error: string;
  clearError: () => void;
  submit: (action: Action | { action: "disconnect" }) => Promise<boolean>;
};

export function useLive(mode: BoardMode) {
  const [data, setData] = useState<Snapshot | null | undefined>(mode === "session" ? undefined : null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (mode !== "session") return;
    const abort = new AbortController();
    read(abort.signal).then(snapshot => {
      if (abort.signal.aborted) return;
      if (new URLSearchParams(window.location.search).get("account") === "changed") {
        if (snapshot) setError("You’re signed in as a different account. Nothing was changed.");
        window.history.replaceState(null, "", "/");
      }
      setData(snapshot);
    }).catch(() => {
      if (!abort.signal.aborted) setError("Couldn’t load your workouts. Reload to retry.");
    });
    return () => abort.abort();
  }, [mode]);

  async function submit(action: Action | { action: "disconnect" }) {
    if (pending || !data) return false;
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/live", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...action, lifterId: data.lifterId }),
      });
      if (response.status === 401 || response.status === 409) {
        window.location.replace(response.status === 409 ? "/?account=changed" : "/");
        return false;
      }
      const result = await response.json();
      const refused = !response.ok || result.kind === "no_line" || result.ok === false;
      if (refused) {
        setError(result?.error ? playerMessage(result.error) : (result?.kind === "no_line" ? refusal(result)
          : reasons[result?.reason as keyof typeof reasons]) ?? "Couldn’t save. Reload and try again.");
      } else if (action.action === "disconnect") {
        forgetWins(data.lines);
        window.location.replace("/");
        return true;
      }
      const next = await read();
      if (next?.lifterId !== data.lifterId) window.location.replace("/");
      else setData(next);
      return !refused;
    } catch {
      setError("Couldn’t confirm the change. Reload to check your board.");
      return false;
    } finally {
      setPending(false);
    }
  }

  const clearError = () => setError("");
  return { live: data ? { data, pending, submit, error, clearError } : null, loading: data === undefined, error, clearError };
}
