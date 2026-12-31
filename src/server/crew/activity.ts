import { and, eq, exists, gt, isNull, lte, notExists, or } from "drizzle-orm";
import type { ReactionId } from "../../components/crew/reactions";
import { balanceChecks } from "../../core/settle/settle";
import type { Side, Stake } from "../../core/types";
import type { Database } from "../db";
import { calls, lines, memberships, pauses, reactions, shares } from "../db/schema";
import { append, lockBalances, readCall, readLine } from "../live/accounts";
import { placeCall } from "../live/service";
import { lockCrew } from "./membership";

type Activity =
  | { action: "call"; side: Side; stake: Stake }
  | { action: "react"; reaction: ReactionId };

export function crewActivity(db: Database, userId: string, crewId: string, lineId: string, request: Activity) {
  return db.transaction(async tx => {
    // Settlement takes lines before accounts. Hold both through the grant
    // check and insert so a pause, departure or second stake cannot race it.
    const [row] = await tx.select().from(lines).where(eq(lines.id, lineId)).for("update");
    if (!row) return false;
    const state = await lockBalances(tx, [userId], crewId);
    await lockCrew(tx, crewId);
    const now = Date.now();
    const at = new Date(now);
    const member = (id: string) => tx.select().from(memberships).where(and(
      eq(memberships.crewId, crewId), eq(memberships.userId, id),
    ));
    const paused = tx.select().from(pauses).where(and(
      eq(pauses.lifterId, row.lifterId), lte(pauses.start, at), or(isNull(pauses.end), gt(pauses.end, at)),
    ));
    const [grant] = await tx.select().from(shares).where(and(
      eq(shares.crewId, crewId), eq(shares.lifterId, row.lifterId), eq(shares.market, row.market),
      isNull(shares.disabledAt), exists(member(userId)), exists(member(row.lifterId)), notExists(paused),
      row.status === "open" ? undefined : lte(shares.enabledAt, row.settledAt!),
    ));
    if (!grant) return false;
    if (request.action === "react") {
      const { reaction } = request;
      await tx.insert(reactions).values({ crewId, userId, lineId, reaction }).onConflictDoUpdate({
        target: [reactions.crewId, reactions.userId, reactions.lineId], set: { reaction },
      });
      return true;
    }

    // D8 applies across solo and all crews, even though picks are private to each crew.
    const previous = await tx.select().from(calls).where(and(eq(calls.lineId, lineId), eq(calls.callerId, userId)));
    const account = { userId, crewId };
    await append(tx, state, balanceChecks({ ...state, now }, [account], row.timeZone));
    await placeCall(tx, { ...state, calls: previous.map(readCall) }, readLine(row), account, request, now);
    return true;
  });
}
