import { and, eq, inArray, isNull } from "drizzle-orm";
import { applyEntries } from "../../core/settle/ledger";
import type { LedgerEntry, Line } from "../../core/types";
import type { Database } from "../db";
import { calls, ledger, lines, users } from "../db/schema";

export type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

export function readLine(row: typeof lines.$inferSelect): Line {
  // Nullable columns encode the market and outcome unions in a single table.
  return {
    ...row, kind: "line", openedAt: +row.openedAt, expiresAt: +row.expiresAt,
    locksAt: row.locksAt?.getTime() ?? null, settledAt: row.settledAt?.getTime() ?? null,
  } as Line;
}

export function readCall(row: typeof calls.$inferSelect) {
  return { ...row, placedAt: +row.placedAt };
}

// Lock order for every writer: connection, lines, then account owners in UUID
// order. A user's row protects even an empty ledger, across all their balances.
export async function lockAccounts(tx: Tx, lifterId: string, recipients: string[] = []) {
  const owned = await tx.select().from(lines).where(eq(lines.lifterId, lifterId))
    .orderBy(lines.id).for("update");
  const placed = await tx.select().from(calls).where(inArray(calls.lineId, owned.map(l => l.id)));
  const ids = [...new Set([lifterId, ...placed.map(c => c.callerId), ...recipients])];
  const { owners, ...balances } = await lockBalances(tx, ids);
  const lifter = owners.find(u => u.id === lifterId);
  if (!lifter) throw new Error("Missing lifter");
  return {
    ...balances, lifter, solo: { userId: lifterId, crewId: null },
    lines: owned.map(readLine),
    calls: placed.filter(c => balances.accountTimeZones[c.callerId]).map(readCall),
  };
}

export async function lockBalances(tx: Tx, ids: string[], crewId?: string) {
  const owners = await tx.select().from(users).where(inArray(users.id, ids))
    .orderBy(users.id).for("no key update");
  const entries = await tx.select().from(ledger).where(and(
    inArray(ledger.userId, ids), crewId ? eq(ledger.crewId, crewId) : undefined,
  ));
  const outstanding = await tx.select().from(calls)
    .where(and(inArray(calls.callerId, ids), isNull(calls.result), crewId ? eq(calls.crewId, crewId) : undefined));
  return {
    owners,
    accountTimeZones: Object.fromEntries(owners.map(u => [u.id, u.timeZone])),
    openCalls: outstanding.map(readCall),
    ledger: entries.map(entry => ({ ...entry, createdAt: +entry.createdAt })),
  };
}

export type Accounts = Awaited<ReturnType<typeof lockAccounts>>;

export async function append(tx: Tx, state: Pick<Accounts, "ledger">, entries: readonly LedgerEntry[]) {
  if (!entries.length) return;
  await tx.insert(ledger).values(entries.map(e => ({ ...e, createdAt: new Date(e.createdAt) })))
    .onConflictDoNothing();
  state.ledger = applyEntries(state.ledger, entries);
}
