import { lt, sql } from "drizzle-orm";
import { retryFailedConnections } from "../auth/connection";
import type { Database } from "../db";
import { sessions } from "../db/schema";
import { enqueue, runNext } from "./queue";

export async function daily(db: Database) {
  await enqueue(db, { type: "maintenance" });
  const handlers = {
    async maintenance() {
      await db.delete(sessions).where(lt(sessions.expiresAt, sql`now()`));
      await retryFailedConnections(db);
    },
  };
  let ok = true;
  for (let i = 0; i < 20; i++) {
    const result = await runNext(db, handlers);
    if (!result) break;
    if (result !== true) {
      console.error(result);
      ok = false;
    }
  }
  return ok;
}
