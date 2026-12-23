import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, expect, vi } from "vitest";
import { database } from "./index";

const url = process.env.LIFTLAB_TEST_URL;
if (!url) throw new Error("Run npm run test:db to provision an isolated database");
vi.stubEnv("DATABASE_URL", url);
export const db = database();
const sql = db.$client;

beforeAll(async () => {
  if (process.env.GITHUB_ACTIONS === "true") {
    expect(sql.options.host).toEqual(["127.0.0.1"]);
    expect(sql.options.database).toBe("liftlab_test");
  } else {
    expect(sql.options.path).toMatch(/^\/tmp\/liftlab-pg\.[a-zA-Z0-9]+\/\.s\.PGSQL\.5432$/);
  }
  // Vitest runs files concurrently against the same throwaway cluster.
  await sql.begin(async tx => {
    await tx`select pg_advisory_xact_lock(24)`;
    await migrate(db, { migrationsFolder: "src/server/db/migrations" });
  });
});
afterAll(async () => { await sql.end(); });
