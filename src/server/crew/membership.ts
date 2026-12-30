import { createHash, randomBytes } from "node:crypto";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Database } from "../db";
import { connections, crews, memberships, sessions, shares } from "../db/schema";
import type { Tx } from "../live/accounts";
import { clearCrewLimits } from "./limits";

export async function myCrews(db: Database, hevy?: string, friend?: string) {
  const ids = [hevy, friend].filter((id): id is string => !!id);
  const rows = await db.select().from(memberships).where(inArray(memberships.userId, ids));
  return rows.map(({ crewId, role, userId }) => ({ crewId, role, account: userId === hevy ? "hevy" : "friend" }));
}

// Give the owner an unambiguous target even for two identical display names.
// Never return a global user ID or act on an index from a stale roster.
export function memberId(crewId: string, userId: string) {
  return createHash("sha256").update(crewId.toLowerCase() + ":" + userId).digest("hex");
}

export async function lockCrew(tx: Tx, crewId: string) {
  await tx.select({ id: crews.id }).from(crews).where(eq(crews.id, crewId)).for("no key update");
}

// Every departure, including a cascading account deletion, takes the join
// lock first. Re-read the role after waiting for any earlier handoff.
async function leaveLocked(tx: Tx, userId: string, crewId: string, removeId?: string) {
  const roster = await tx.select().from(memberships).where(eq(memberships.crewId, crewId));
  const actor = roster.find(m => m.userId === userId);
  if (!actor) return false;
  const target = removeId === undefined ? actor : roster.find(m =>
    actor.role === "owner" && m.role === "member" && memberId(crewId, m.userId) === removeId);
  if (!target) return false;

  await tx.delete(memberships).where(and(eq(memberships.crewId, crewId), eq(memberships.userId, target.userId)));
  await tx.update(shares).set({ disabledAt: sql`clock_timestamp()` }).where(and(
    eq(shares.crewId, crewId), eq(shares.lifterId, target.userId), isNull(shares.disabledAt),
  ));
  if (target.role === "owner" || removeId !== undefined) {
    // Burn the old link. The current owner can issue a new one.
    await tx.update(crews).set({ inviteToken: randomBytes(32).toString("hex") }).where(eq(crews.id, crewId));
  }
  if (target.role === "owner") {
    // Prefer a reachable member over a ghost. A connected lifter can sign
    // back in even after their last session expires.
    const [next] = await tx.select({ id: memberships.userId }).from(memberships)
      .where(eq(memberships.crewId, crewId)).orderBy(
        sql`exists (select 1 from ${sessions} where ${sessions.userId} = ${memberships.userId}
          and ${sessions.expiresAt} > now()) desc`,
        sql`exists (select 1 from ${connections} where ${connections.userId} = ${memberships.userId}) desc`,
        memberships.userId,
      ).limit(1);
    if (next) await tx.update(memberships).set({ role: "owner" }).where(and(
      eq(memberships.crewId, crewId), eq(memberships.userId, next.id),
    ));
  }
  return true;
}

export function depart(db: Database, userId: string, crewId: string, removeId?: string) {
  return db.transaction(async tx => {
    await lockCrew(tx, crewId);
    return leaveLocked(tx, userId, crewId, removeId);
  });
}

export async function leaveAll(tx: Tx, userId: string) {
  await clearCrewLimits(tx, userId);
  const rows = await tx.select({ crewId: memberships.crewId }).from(memberships)
    .where(eq(memberships.userId, userId)).orderBy(memberships.crewId);
  for (const { crewId } of rows) {
    await lockCrew(tx, crewId);
    await leaveLocked(tx, userId, crewId);
  }
}
