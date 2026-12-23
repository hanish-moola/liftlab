import { and, eq, inArray, sql } from "drizzle-orm";
import type { Database } from "../db";
import { jobs } from "../db/schema";
import { RateLimited } from "../hevy/throttle";

type Job = typeof jobs.$inferSelect;
type Handler = (job: Job) => Promise<void>;

export function jobFailure(jobType: string, error: unknown) {
  return { jobType, errorClass: error instanceof Error ? error.constructor.name : "Unknown" };
}

export async function enqueue(db: Database, job: Pick<Job, "type"> & Partial<Pick<Job, "userId" | "workoutId" | "runAt">>) {
  await db.insert(jobs).values(job);
}

export async function runNext(db: Database, handlers: Record<string, Handler>) {
  // Commit the claim before doing I/O. A crashed worker loses its lease after five minutes.
  const [job] = await db.update(jobs)
    .set({ lockedAt: sql`now()`, attempts: sql`attempts + 1` })
    .where(sql`id = (
      select id from jobs where run_at <= now()
        and (locked_at is null or locked_at < now() - interval '5 minutes')
        and ${inArray(jobs.type, Object.keys(handlers))}
      order by run_at, id limit 1 for update skip locked
    )`).returning();
  if (!job) return false;
  const claim = and(eq(jobs.id, job.id), eq(jobs.attempts, job.attempts));
  try {
    await handlers[job.type]!(job);
  } catch (error) {
    const runAt = error instanceof RateLimited ? error.retryAt
      : new Date(Date.now() + Math.min(3600, 2 ** job.attempts) * 1000);
    await db.update(jobs).set({ lockedAt: null, runAt }).where(claim);
    return jobFailure(job.type, error);
  }
  await db.delete(jobs).where(claim);
  return true;
}
