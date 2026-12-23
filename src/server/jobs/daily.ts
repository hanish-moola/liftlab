import { lt, sql } from "drizzle-orm";
import type { Database } from "../db";
import { sessions, users } from "../db/schema";
import { enqueue, runNext } from "./queue";

export async function daily(db: Database) {
  await enqueue(db, { type: "maintenance" });
  const handlers = {
    async maintenance() {
      await db.delete(sessions).where(lt(sessions.expiresAt, sql`now()`));
      // C9. Recheck under the same row lock used by reconnect. User data cascades.
      await db.delete(users).where(sql`id in (
        select user_id from connections
        where refresh_failed_at <= now() - interval '7 days' for update
      )`);
    },
  };
  for (let i = 0; i < 20; i++) {
    if (!await runNext(db, handlers)) break;
  }
}
