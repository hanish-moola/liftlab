import { inArray } from "drizzle-orm";
import type { Database } from "../db";
import { rateWindows } from "../db/schema";
import type { Tx } from "../live/accounts";

const limits = { invite: 10, join: 60 };
type Action = keyof typeof limits;
const key = (action: Action, userId?: string) => `crew:${action}:${userId ?? "anonymous"}`;

// One shared window for signed-out joins. Never key rows by untrusted links or IP headers.
// FOR SHARE serializes account-scoped reservations with both kinds of account deletion.
export async function reserveCrewRequest(db: Database, action: Action, userId?: string) {
  const sql = db.$client;
  const [slot] = await sql`
    insert into rate_windows as w (key, started_at, requests)
    select ${key(action, userId)}, now(), 1
    ${userId ? sql`where exists (select 1 from users where id = ${userId} for share)` : sql``}
    on conflict (key) do update set
      started_at = case when w.started_at <= now() - interval '1 minute' then now() else w.started_at end,
      requests = case when w.started_at <= now() - interval '1 minute' then 1 else w.requests + 1 end
    where w.requests < ${limits[action]} or w.started_at <= now() - interval '1 minute'
    returning requests
  `;
  return !!slot;
}

export function clearCrewLimits(tx: Tx, userId: string) {
  return tx.delete(rateWindows).where(inArray(rateWindows.key, [key("invite", userId), key("join", userId)]));
}
