import { and, eq, isNull, lte } from "drizzle-orm";
import { balanceChecks } from "../../core/settle/settle";
import type { Database } from "../db";
import { calls, ledger, lines, memberships } from "../db/schema";
import { append, lockBalances } from "../live/accounts";
import { settle } from "../live/settle";
import { loadState, lockConnection } from "../live/state";

// A friend has no connection to drive solo maintenance. Reads need the
// current roster. Daily maintenance includes balances preserved for rejoin.
export async function maintainCrew(db: Database, crewId: string, viewerId?: string) {
  const roster = viewerId
    ? await db.select({ userId: memberships.userId }).from(memberships).where(eq(memberships.crewId, crewId))
    : await db.selectDistinct({ userId: ledger.userId }).from(ledger).where(eq(ledger.crewId, crewId));
  if (viewerId && !roster.some(m => m.userId === viewerId)) return false;

  // Settle overdue stakes even if the lifter has since stopped sharing.
  // Each lifter follows the same connection -> lines -> accounts lock order.
  const overdue = await db.selectDistinct({ lifterId: lines.lifterId }).from(lines)
    .innerJoin(calls, eq(calls.lineId, lines.id)).where(and(
      eq(calls.crewId, crewId), isNull(calls.result), eq(lines.status, "open"), lte(lines.expiresAt, new Date(Date.now())),
    ));
  let failure: unknown;
  for (const { lifterId } of overdue) {
    try {
      await db.transaction(async tx => {
        if (await lockConnection(tx, lifterId)) await settle(tx, await loadState(tx, lifterId));
      });
    } catch (error) {
      failure ??= error;
    }
  }
  await db.transaction(async tx => {
    const state = await lockBalances(tx, roster.map(m => m.userId), crewId);
    const accounts = state.owners.map(owner => ({ userId: owner.id, crewId }));
    await append(tx, state, balanceChecks({ ...state, now: Date.now() }, accounts, "UTC"));
  });
  // Reads can show the last committed results. Report the first failure to
  // the daily job for retry only after the crew balance checks have committed.
  if (!viewerId && failure) throw failure;
  return true;
}
