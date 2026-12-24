import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, expect, vi } from "vitest";
import { database } from "./index";

const url = process.env.LIFTLAB_TEST_URL;
if (!url) throw new Error("Run npm run test:db to provision an isolated database");
vi.stubEnv("DATABASE_URL", url);
export const db = database();
const sql = db.$client;
let guard: Awaited<ReturnType<typeof sql.reserve>>;

beforeAll(async () => {
  if (process.env.GITHUB_ACTIONS === "true") {
    expect(sql.options.host).toEqual(["127.0.0.1"]);
    expect(sql.options.database).toBe("liftlab_test");
  } else {
    expect(sql.options.path).toMatch(/^\/tmp\/liftlab-pg\.[a-zA-Z0-9]+\/\.s\.PGSQL\.5432$/);
  }
  // Files share one throttle, job queue and set of sessions. Serialize suites,
  // leaving the rest of each pool free for concurrent workers within a test.
  guard = await sql.reserve();
  await guard`select pg_advisory_lock(24)`;
  await migrate(db, { migrationsFolder: "src/server/db/migrations" });
}, 30000);
afterAll(async () => {
  if (guard) {
    await guard`select pg_advisory_unlock(24)`;
    guard.release();
  }
  await sql.end();
});
