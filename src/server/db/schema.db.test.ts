import { getTableColumns, getTableName } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, expect, test } from "vitest";
import { connectDatabase } from "./index";
import * as schema from "./schema";

const url = process.env.LIFTLAB_TEST_URL;
if (!url) throw new Error("Run npm run test:db to provision an isolated database");
const db = connectDatabase(url);
const sql = db.$client;
const now = new Date("2026-12-01T12:00:00Z");
const profile = { displayName: "Sample", timeZone: "UTC", unit: "kg" } as const;

beforeAll(async () => {
  if (process.env.GITHUB_ACTIONS === "true") {
    expect(sql.options.host).toEqual(["127.0.0.1"]);
    expect(sql.options.database).toBe("liftlab_test");
  } else {
    expect(sql.options.path).toMatch(/^\/tmp\/liftlab-pg\.[a-zA-Z0-9]+\/\.s\.PGSQL\.5432$/);
  }
  await migrate(db, { migrationsFolder: "src/server/db/migrations" });
});
afterAll(async () => { await sql.end(); });

test("the migration creates all schema columns and denies public API roles by default", async () => {
  const tables = Object.values(schema);
  expect(tables).toHaveLength(19);
  const columns = await sql`
    select table_name, column_name from information_schema.columns where table_schema = 'public'
  `;
  expect(columns.map(c => `${c.table_name}.${c.column_name}`).sort()).toEqual(
    tables.flatMap(table => Object.values(getTableColumns(table))
      .map(column => `${getTableName(table)}.${column.name}`)).sort(),
  );
  expect(await sql`select tablename from pg_tables where schemaname = 'public' and not rowsecurity`).toHaveLength(0);
  expect(await sql`select policyname from pg_policies where schemaname = 'public'`).toHaveLength(0);

  await db.insert(schema.users).values(profile);
  await sql.begin(async tx => {
    await tx`create role api_reader`;
    await tx`grant usage on schema public to api_reader`;
    await tx`grant select on all tables in schema public to api_reader`;
    await tx`set local role api_reader`;
    expect(await tx`select * from users`).toHaveLength(0);
  });
});

async function createLine() {
  const [user] = await db.insert(schema.users).values(profile).returning();
  const userId = user!.id;
  const terms = {
    lifterId: userId, market: "exercise_volume", templateId: "squat",
    unit: profile.unit, timeZone: profile.timeZone, ruleVersion: "v6",
    openedAt: now, expiresAt: new Date("2026-12-08T12:00:00Z"),
    line: 100.5, winningNumber: 101, odds: { over: 2, under: 2 },
  } as const;
  const [line] = await db.insert(schema.lines).values(terms).returning();
  return { userId, terms, lineId: line!.id };
}

test("the database rejects invalid call and ledger values", async () => {
  const { userId, lineId } = await createLine();
  for (const [stake, side, result, constraint] of [
    [25, "over", null, "calls_stake"],
    [50, "other", null, "calls_side"],
    [100, "under", "draw", "calls_result"],
  ] as const) {
    await expect(sql`
      insert into calls (line_id, caller_id, stake, side, result, placed_at)
      values (${lineId}, ${userId}, ${stake}, ${side}, ${result}, now())
    `).rejects.toMatchObject({ code: "23514", constraint_name: constraint });
  }
  await expect(sql`
    insert into ledger (idempotency_key, user_id, amount, reason, created_at)
    values ('invalid', ${userId}, 10, 'unknown', now())
  `).rejects.toMatchObject({ code: "23514", constraint_name: "ledger_reason" });
});

test("a repeated settlement cannot credit the same call twice", async () => {
  const { userId, terms, lineId } = await createLine();
  const duplicate = { cause: { code: "23505" } };
  await expect(db.insert(schema.lines).values(terms)).rejects.toMatchObject(duplicate);
  const pick = { lineId, callerId: userId, side: "over", stake: 10, placedAt: now } as const;
  const [call] = await db.insert(schema.calls).values(pick).returning();
  await expect(db.insert(schema.calls).values(pick)).rejects.toMatchObject(duplicate);
  const payout = {
    userId, callId: call!.id, amount: 20, reason: "payout", createdAt: now,
    idempotencyKey: JSON.stringify([userId, null, "settlement", call!.id, "initial"]),
  } as const;
  await db.insert(schema.ledger).values(payout);
  await expect(db.insert(schema.ledger).values(payout)).rejects.toMatchObject(duplicate);
  expect(await db.select().from(schema.ledger)).toEqual([{ ...payout, crewId: null }]);
});

test("a set cannot reference another lifter's custom exercise", async () => {
  const [owner, other] = await db.insert(schema.users).values([profile, profile]).returning();
  const lifterId = owner!.id;
  const templateId = "custom";
  await db.insert(schema.workouts).values({ id: "sample", lifterId, startTime: now, updatedAt: now });
  await db.insert(schema.exercises).values({ lifterId: other!.id, templateId, type: "reps_only", title: "Sample" });
  const set = { lifterId, templateId, id: "0:0", workoutId: "sample", type: "normal" } as const;
  await expect(db.insert(schema.sets).values(set)).rejects.toMatchObject({ cause: { code: "23503" } });
});

test("deleting a user removes their imported exercises, workouts and sets", async () => {
  const [user] = await db.insert(schema.users).values(profile).returning();
  const lifterId = user!.id;
  const templateId = "squat";
  const workoutId = "imported";
  await db.insert(schema.exercises).values({ lifterId, templateId, type: "reps_only", title: "Squat" });
  await db.insert(schema.workouts).values({ lifterId, id: workoutId, startTime: now, updatedAt: now });
  await db.insert(schema.sets).values({ lifterId, workoutId, templateId, id: "0:0", type: "normal" });

  await sql`delete from users where id = ${lifterId}`;
  expect(await sql`select id from users where id = ${lifterId}`).toHaveLength(0);
  expect(await sql`select 1 from exercises where lifter_id = ${lifterId}`).toHaveLength(0);
  expect(await sql`select 1 from workouts where lifter_id = ${lifterId}`).toHaveLength(0);
  expect(await sql`select 1 from sets where lifter_id = ${lifterId}`).toHaveLength(0);
});
