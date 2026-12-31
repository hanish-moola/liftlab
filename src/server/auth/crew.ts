import { cookies } from "next/headers";
import { inArray } from "drizzle-orm";
import { crewEnabled } from "../../config/crew";
import { myCrews } from "../crew/membership";
import { database } from "../db";
import { users } from "../db/schema";
import { friendCookie, friendSession, joinKey, sessionCookie, sessionStatus } from "./connection";

// Validate both cookies even when one identity doesn't belong to any crews.
// Never send a session token or a global user ID to the crew screens.
export async function crewAccounts() {
  const jar = await cookies();
  if (!crewEnabled()) return null;
  const token = jar.get(sessionCookie())?.value;
  const guest = jar.get(friendCookie())?.value;
  if (!token && !guest) return [];
  const db = database();
  const [hevy, friend] = await Promise.all([sessionStatus(db, token), friendSession(db, guest)]);
  const ids = [hevy, friend].flatMap(session => session ? [session.userId] : []);
  if (!ids.length) return [];
  const [rows, memberships] = await Promise.all([
    db.select({ id: users.id, name: users.displayName }).from(users).where(inArray(users.id, ids)),
    myCrews(db, hevy?.userId, friend?.userId),
  ]);
  return (["hevy", "friend"] as const).flatMap(account => {
    const [session, cookie] = account === "hevy" ? [hevy, token] : [friend, guest];
    const user = rows.find(row => row.id === session?.userId);
    if (!user || !cookie) return [];
    const crews = memberships.filter(m => m.account === account).map(m => m.crewId).sort();
    return [{ account, name: user.name, crews, joinKey: joinKey(cookie) }];
  });
}

export type CrewAccount = NonNullable<Awaited<ReturnType<typeof crewAccounts>>>[number];
