import { lt, sql } from "drizzle-orm";
import { retryFailedConnections } from "../auth/connection";
import type { Database } from "../db";
import { connections, ringReceipts, sessions } from "../db/schema";
import { sync } from "../hevy/sync";
import { live } from "../live/service";
import { enqueue, runNext } from "./queue";

async function maintenance(db: Database) {
  await db.delete(sessions).where(lt(sessions.expiresAt, sql`now()`));
  await db.delete(ringReceipts).where(lt(ringReceipts.expiresAt, sql`now()`));
  let failure: unknown;
  try { await retryFailedConnections(db); }
  catch (error) { failure = error; }
  // Expiry and Monday checks don't depend on a working upstream connection.
  for (const { userId } of await db.select({ userId: connections.userId }).from(connections)) {
    try { await live(db, userId); }
    catch (error) { failure ??= error; }
  }
  if (failure) throw failure;
}

async function drain(db: Database, handlers: Parameters<typeof runNext>[1]) {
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

export function runWorkouts(db: Database) {
  return drain(db, {
    async workout({ userId, workoutId }) {
      if (userId && workoutId) await sync(db, userId, workoutId);
    },
  });
}

export async function daily(db: Database) {
  await enqueue(db, { type: "maintenance" });
  const ok = await drain(db, { maintenance: () => maintenance(db) });
  return await runWorkouts(db) && ok;
}
