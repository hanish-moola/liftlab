import { playerMessage } from "../copy";
import type { CrewAccount } from "../../server/auth/crew";

export type Account = CrewAccount["account"];
export const accountLabel = { hevy: "Hevy", friend: "Friend" };

export async function crewRequest<T>(account: Account | undefined, body?: object, crewId?: string, signal?: AbortSignal): Promise<T> {
  const query = new URLSearchParams();
  if (account) query.set("account", account);
  if (crewId) query.set("crewId", crewId);
  const response = await fetch("/api/crew" + (query.size ? "?" + query : ""), {
    cache: "no-store", signal,
    ...(body && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  if (response.status === 401) throw new Error("Your session ended. Reload to check your account.");
  if (response.status === 404) throw new Error("This circle, link or item is no longer available.");
  const data = await response.json();
  if (!response.ok) throw new Error(data?.error ? playerMessage(data.error) : "Couldn’t confirm the change. Reload to check.");
  return data;
}
