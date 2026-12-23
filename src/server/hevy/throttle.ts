import type { Database } from "../db";

// Queue retries wait in Postgres, never inside a request or a row lock.
export class RateLimited extends Error {
  constructor(readonly retryAt: Date) {
    super("Hevy request deferred");
  }
}

export async function reserve(db: Database) {
  const sql = db.$client;
  const [slot] = await sql`
    insert into rate_windows as w (key, started_at, requests)
    values ('hevy', now(), 1)
    on conflict (key) do update set
      started_at = case when w.started_at <= now() - interval '5 minutes'
                        then now() else w.started_at end,
      requests = case when w.started_at <= now() - interval '5 minutes'
                      then 1 else w.requests + 1 end,
      blocked_until = null
    where (w.blocked_until is null or w.blocked_until <= now())
      and (w.requests < 800 or w.started_at <= now() - interval '5 minutes')
    returning requests
  `;
  if (!slot) {
    const [window] = await sql`
      select greatest(started_at + interval '5 minutes', blocked_until) as deadline
      from rate_windows where key = 'hevy'
    `;
    throw new RateLimited(new Date(window!.deadline));
  }
}

export async function coolDown(db: Database): Promise<never> {
  // The upstream IP window may have started later. There is no Retry-After.
  const [window] = await db.$client`
    update rate_windows set blocked_until = greatest(blocked_until, now() + interval '5 minutes')
    where key = 'hevy' returning blocked_until
  `;
  throw new RateLimited(new Date(window!.blocked_until));
}
