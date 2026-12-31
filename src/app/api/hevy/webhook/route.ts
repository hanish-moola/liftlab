import { createHmac, timingSafeEqual } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { after } from "next/server";
import { database } from "../../../../server/db";
import { connections, jobs, webhookEvents } from "../../../../server/db/schema";
import { runWorkouts } from "../../../../server/jobs/daily";

export async function POST(request: Request) {
  const secret = process.env.HEVY_CLIENT_SECRET;
  const signature = request.headers.get("Hevy-Signature")?.match(/^sha256=([a-fA-F0-9]{64})$/);
  if (!secret?.trim() || !signature) return new Response(null, { status: 401 });
  const raw = Buffer.from(await request.arrayBuffer());
  const expected = createHmac("sha256", secret).update(raw).digest();
  if (!timingSafeEqual(expected, Buffer.from(signature[1]!, "hex"))) return new Response(null, { status: 401 });
  let body;
  try { body = JSON.parse(raw.toString("utf8")); }
  catch { return new Response(null, { status: 400 }); }
  if (typeof body?.type !== "string" || !body.type) return new Response(null, { status: 400 });
  if (body.type !== "workout.created") return new Response(null, { status: 200 });
  if (typeof body.userId !== "string" || !body.userId
    || typeof body.workoutId !== "string" || !body.workoutId) return new Response(null, { status: 400 });

  const db = database();
  try {
    const queued = await db.transaction(async tx => {
      await tx.execute(sql`set local lock_timeout = '2s'`);
      const [owner] = await tx.select({ userId: connections.userId }).from(connections)
        .where(eq(connections.hevyUserId, body.userId));
      if (!owner) return false;
      const { userId } = owner;
      const { workoutId, type } = body;
      const inserted = await tx.insert(webhookEvents).values({ userId, workoutId, type }).onConflictDoNothing().returning();
      if (!inserted.length) return false;
      await tx.insert(jobs).values({ type: "workout", userId, workoutId });
      return true;
    });
    // Daily cron also drains the durable queue if this process exits early.
    if (queued) after(async () => { await runWorkouts(db); });
  } catch {
    return new Response(null, { status: 503 });
  }
  return new Response(null, { status: 200 });
}
