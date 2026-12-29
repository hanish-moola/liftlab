import { randomUUID } from "node:crypto";
import { and, eq, inArray, like } from "drizzle-orm";
import { carryForwardEntry, settlementEntries } from "../../core/settle/ledger";
import { balanceChecks } from "../../core/settle/settle";
import type { Database } from "../db";
import { leaveAll } from "../crew/membership";
import { calls, connections, ledger, rateWindows, users } from "../db/schema";
import { append, lockAccounts, type Tx } from "./accounts";

export async function disconnect(db: Database, userId: string) {
  await db.transaction(async tx => {
    const [row] = await tx.select({ id: connections.userId }).from(connections)
      .where(eq(connections.userId, userId)).for("update");
    if (row) await deleteConnectedUser(tx, userId);
  });
}

// Both explicit disconnect and final refresh failure hold the connection lock.
export async function deleteConnectedUser(tx: Tx, userId: string) {
  // A recipient may have left every shared crew without ever making a call.
  // The connection lock prevents any further awards from this lifter.
  const bonuses = await tx.selectDistinct({ userId: ledger.userId, crewId: ledger.crewId }).from(ledger)
    .where(and(eq(ledger.reason, "goal_bonus"), like(ledger.idempotencyKey, `%"${userId}"%`)));
  const state = await lockAccounts(tx, userId, bonuses.map(b => b.userId));
  await leaveAll(tx, userId);
  const now = Date.now();
  const affected = new Set(state.calls.map(c => c.id));
  const open = state.openCalls.filter(c => affected.has(c.id));
  const balances = state.calls.map(c => ({ userId: c.callerId, crewId: c.crewId }));
  await append(tx, state, balanceChecks({ ...state, now }, balances, state.lifter.timeZone));
  for (const call of open) {
    const line = state.lines.find(l => l.id === call.lineId)!;
    await append(tx, state, settlementEntries(state.ledger, call, line, "void", now, "disconnect"));
    await tx.update(calls).set({ result: "void" }).where(eq(calls.id, call.id));
  }

  // Keep unrelated stakes, ring payments and other lifters' goal keys intact.
  const linked = state.ledger.filter(e => e.reason === "goal_bonus" || (e.callId && affected.has(e.callId)));
  const surviving = [...balances, ...bonuses].filter(a => a.userId !== userId);
  for (const account of new Map(surviving.map(a => [JSON.stringify(a), a])).values()) {
    const plan = carryForwardEntry(linked, account, randomUUID(), now, userId);
    if (!plan) continue;
    await tx.delete(ledger).where(inArray(ledger.idempotencyKey, plan.removeKeys));
    await append(tx, state, [plan.replacement]);
  }
  await tx.delete(ledger).where(eq(ledger.userId, userId));
  await tx.delete(rateWindows).where(eq(rateWindows.key, "poll:" + userId));
  await tx.delete(users).where(eq(users.id, userId));
}
