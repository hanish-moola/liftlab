import { createHash, randomBytes } from "node:crypto";
import { and, eq, getTableColumns, gt, isNotNull, isNull, lte, or, sql } from "drizzle-orm";
import type { Database } from "../db";
import { connections, sessions, users } from "../db/schema";
import { exchangeCode, GrantRejected, hevyClient, HevyRequestError, withRefresh } from "../hevy/client";
import { encrypted, unseal } from "./tokens";
import { deleteConnectedUser } from "../live/disconnect";
import type { Tx } from "../live/accounts";
import { sessionSeconds } from "./lifetime";

export { sessionSeconds };
export const sessionCookie = () => process.env.NODE_ENV === "production" ? "__Host-liftlab_session" : "liftlab_session";
const hash = (token: string) => createHash("sha256").update(token).digest("hex");
// Bind an invite form to its session without exposing the cookie or its database lookup hash.
export const joinKey = (token: string) => hash("crew-join:" + token);
const reconnectMessage = "Reconnect Hevy to open new lines.";

export async function issueSession(tx: Tx, userId: string) {
  const session = randomBytes(32).toString("base64url");
  await tx.insert(sessions).values({
    userId, tokenHash: hash(session), expiresAt: new Date(Date.now() + sessionSeconds * 1000),
  });
  return session;
}

export async function connect(db: Database, code: string, timeZone: string) {
  const tokens = await exchangeCode(db, code);
  const credentials = encrypted(tokens);
  const { data } = await hevyClient(db, async () => tokens.access_token).profile();
  if (data.id !== tokens.user_id || typeof data.username !== "string" || !data.username
    || !["kg", "lbs"].includes(data.weight_unit)) throw new Error("Invalid Hevy profile");

  return db.transaction(async tx => {
    // FOR UPDATE alone cannot serialize two callbacks before the first row exists.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${data.id}, 0))`);
    const [existing] = await tx.select().from(connections)
      .where(eq(connections.hevyUserId, data.id)).for("update");
    let userId = existing?.userId;
    if (!userId) {
      const [user] = await tx.insert(users).values({
        timeZone, displayName: data.username, unit: data.weight_unit === "lbs" ? "lb" : "kg",
      }).returning();
      userId = user!.id;
      await tx.insert(connections).values({ userId, hevyUserId: data.id, ...credentials });
    } else {
      await tx.update(connections).set(credentials).where(eq(connections.userId, userId));
    }
    return issueSession(tx, userId);
  });
}

// A separate cookie keeps the solo board's session hint specific to Hevy.
export const friendCookie = () => process.env.NODE_ENV === "production" ? "__Host-liftlab_friend" : "liftlab_friend";

export async function friendSession(db: Database, friend?: string) {
  if (!friend) return null;
  const [row] = await db.select({ userId: sessions.userId }).from(sessions)
    .leftJoin(connections, eq(connections.userId, sessions.userId))
    .where(and(eq(sessions.tokenHash, hash(friend)), gt(sessions.expiresAt, sql`now()`),
      isNull(connections.userId)));
  return row ?? null;
}

export async function sessionStatus(db: Database, token?: string) {
  if (!token) return null;
  const [row] = await db.select({ userId: sessions.userId, failed: connections.refreshFailedAt })
    .from(sessions).innerJoin(connections, eq(connections.userId, sessions.userId))
    .where(and(eq(sessions.tokenHash, hash(token)), gt(sessions.expiresAt, sql`now()`)));
  if (!row) return null;
  return {
    userId: row.userId, canOpenLines: !row.failed,
    message: row.failed ? reconnectMessage : null,
  };
}

export class ReconnectRequired extends Error {
  constructor() { super(reconnectMessage); }
}

type Connection = typeof connections.$inferSelect;

function backingOff(row: Connection) {
  return row.refreshRetryAt && row.refreshRetryAt.getTime() > Date.now();
}

function current(row?: Connection) {
  if (!row || backingOff(row)) throw new ReconnectRequired();
  if (row.refreshFailedAt || row.expiresAt.getTime() <= Date.now() + 30_000) return null;
  return unseal(row.accessTokenEncrypted, "access:" + row.hevyUserId);
}

async function accessToken(db: Database, userId: string) {
  const where = eq(connections.userId, userId);
  const [row] = await db.select().from(connections).where(where);
  const valid = current(row);
  if (valid) return valid;

  const token = await rotate(db, userId, "read");
  if (!token) throw new ReconnectRequired();
  return token;
}

// Each successful exchange replaces expiresAt. Check idle grants without
// importing workouts or needing a separate last-checked timestamp.
function dueForMaintenance() {
  return and(
    or(isNotNull(connections.refreshFailedAt), lte(connections.expiresAt, sql`now() - interval '72 hours'`)),
    or(isNull(connections.refreshRetryAt), lte(connections.refreshRetryAt, sql`now()`)),
  );
}

export async function checkConnections(db: Database) {
  const due = await db.select({ userId: connections.userId }).from(connections).where(dueForMaintenance());
  let failure: unknown;
  for (const { userId } of due) {
    try { await rotate(db, userId, "maintenance"); }
    catch (error) { failure ??= error; }
  }
  if (failure) throw failure;
}

function rotate(db: Database, userId: string, source: "read" | "maintenance") {
  const where = eq(connections.userId, userId);
  return withRefresh(db, refresh => db.transaction(async tx => {
    // Another worker may have rotated the single-use token while we waited.
    // Use the database clock at transaction start, before the final attempt.
    const [locked] = await tx.select({
      ...getTableColumns(connections),
      overdue: sql<boolean>`${connections.refreshFailedAt} <= now() - interval '168 hours'`,
    }).from(connections).where(and(where, source === "maintenance" ? dueForMaintenance() : undefined)).for("update");
    if (source === "maintenance" && !locked) return null;
    if (!locked) throw new ReconnectRequired();
    const fresh = current(locked);
    if (fresh) return fresh;
    const id = locked.hevyUserId;
    const secret = unseal(locked.refreshTokenEncrypted, "refresh:" + id);
    let next;
    try {
      next = await refresh(secret);
      if (next.user_id !== id) throw new HevyRequestError("Hevy account changed");
    } catch (error) {
      if (!(error instanceof GrantRejected)) throw error;
      if (source === "maintenance" && locked.overdue) {
        await deleteConnectedUser(tx, userId);
        return null;
      }
      const delayMinutes = Math.min(60, 2 ** locked.refreshFailures);
      await tx.update(connections).set({
        refreshFailedAt: sql`coalesce(${connections.refreshFailedAt}, clock_timestamp())`,
        refreshFailures: locked.refreshFailures + 1,
        refreshRetryAt: sql`clock_timestamp() + ${delayMinutes} * interval '1 minute'`,
      }).where(where);
      return null; // Commit the failure before reporting it to the caller.
    }
    await tx.update(connections).set(encrypted(next)).where(where);
    return next.access_token;
  }));
}

export function hevyForUser(db: Database, userId: string) {
  return hevyClient(db, () => accessToken(db, userId));
}
