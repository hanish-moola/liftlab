import { createHash, randomBytes } from "node:crypto";
import { and, eq, exists, isNull, notExists, sql } from "drizzle-orm";
import { CREW_CAPACITY } from "../../config/crew";
import { openingEntries } from "../../core/settle/ledger";
import { issueSession } from "../auth/connection";
import type { Database } from "../db";
import { connections, crews, ledger, memberships, shares, users } from "../db/schema";
import type { Tx } from "../live/accounts";
import { leaveAll, lockCrew } from "./membership";

export type ShareMarket = typeof shares.$inferSelect.market;
export const markets: readonly ShareMarket[] = ["lift", "session", "exercise_volume", "week", "step_up", "ring"];

const digest = (token: string) => createHash("sha256").update(token).digest("hex");

// The fragment stays out of HTTP access logs. Only the digest reaches Postgres.
function invite() {
  const token = randomBytes(32).toString("base64url");
  return { inviteToken: digest(token), invitePath: "/join#" + token };
}

async function addMember(tx: Tx, crewId: string, userId: string, role: "owner" | "member") {
  await tx.insert(memberships).values({ crewId, userId, role });
  const entries = openingEntries({ userId, crewId }, Date.now());
  // Rejoining resumes this crew balance. Never award the opening twice.
  await tx.insert(ledger).values(entries.map(e => ({ ...e, createdAt: new Date(e.createdAt) })))
    .onConflictDoNothing();
}

async function lockMember(tx: Tx, userId: string) {
  const [user] = await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for("share");
  return user;
}

export function createCrew(db: Database, userId: string) {
  return db.transaction(async tx => {
    if (!await lockMember(tx, userId)) return null;
    const { inviteToken, invitePath } = invite();
    const [crew] = await tx.insert(crews).values({ inviteToken }).returning({ id: crews.id });
    await addMember(tx, crew!.id, userId, "owner");
    return { crewId: crew!.id, invitePath };
  });
}

export async function renewInvite(db: Database, userId: string, crewId: string) {
  const { inviteToken, invitePath } = invite();
  return db.transaction(async tx => {
    await lockCrew(tx, crewId);
    const owner = tx.select().from(memberships).where(and(
      eq(memberships.crewId, crewId), eq(memberships.userId, userId), eq(memberships.role, "owner"),
    ));
    const [updated] = await tx.update(crews).set({ inviteToken })
      .where(and(eq(crews.id, crewId), exists(owner))).returning({ id: crews.id });
    return updated ? { crewId, invitePath } : null;
  });
}

// Screen out unknown links before charging a slot. joinCrew rechecks under lock
// in case the owner rotates the invite between the two reads.
export async function isCurrentInvite(db: Database, token: string) {
  const [crew] = await db.select({ id: crews.id }).from(crews).where(eq(crews.inviteToken, digest(token)));
  return !!crew;
}

export function joinCrew(db: Database, token: string, userId: string | undefined, displayName: string) {
  return db.transaction(async tx => {
    // Match account deletion's user-before-crew order for existing users.
    if (userId && !await lockMember(tx, userId)) return null;
    // Lock before counting. Under READ COMMITTED the next statement sees the
    // preceding join even when this transaction started before it committed.
    const [crew] = await tx.select({ id: crews.id }).from(crews)
      .where(eq(crews.inviteToken, digest(token))).for("no key update");
    if (!crew) return null;
    const crewId = crew.id;
    const members = await tx.select().from(memberships).where(eq(memberships.crewId, crewId));
    if (!members.some(m => m.role === "owner")) return null;
    if (members.some(m => m.userId === userId)) return { crewId };
    if (members.length >= CREW_CAPACITY) return "full";

    let session: string | undefined;
    if (!userId) {
      const [friend] = await tx.insert(users).values({ displayName, timeZone: "UTC", unit: "kg" }).returning();
      userId = friend!.id;
      session = await issueSession(tx, userId);
    }
    await addMember(tx, crewId, userId, "member");
    return { crewId, session };
  });
}

export function setSharing(db: Database, lifterId: string, crewId: string, market: ShareMarket, enabled: boolean) {
  return db.transaction(async tx => {
    // Match departures' crew-before-membership order. Otherwise inserting
    // the first share can wait on the crew while departure waits on us.
    await lockCrew(tx, crewId);
    const [member] = await tx.select().from(memberships)
      .where(and(eq(memberships.userId, lifterId), eq(memberships.crewId, crewId)));
    if (!member) return false;
    const active = and(eq(shares.crewId, crewId), eq(shares.lifterId, lifterId),
      eq(shares.market, market), isNull(shares.disabledAt));
    if (!enabled) {
      await tx.update(shares).set({ disabledAt: sql`clock_timestamp()` }).where(active);
    } else if (!(await tx.select().from(shares).where(active)).length) {
      await tx.insert(shares).values({ crewId, lifterId, market, enabledAt: sql`clock_timestamp()` });
    }
    return true;
  });
}

export async function deleteFriend(db: Database, userId: string) {
  await db.transaction(async tx => {
    const [friend] = await tx.select({ id: users.id }).from(users).where(and(eq(users.id, userId),
      notExists(tx.select().from(connections).where(eq(connections.userId, userId))))).for("update");
    if (!friend) return;
    await leaveAll(tx, userId);
    await tx.delete(users).where(eq(users.id, userId));
  });
}
