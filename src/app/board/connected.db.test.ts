import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { promisify } from "node:util";
import { inArray } from "drizzle-orm";
import { expect, test } from "vitest";
import { fakeHevy } from "../../../test/fake-hevy/server";
import { DAY_MS } from "../../core/config";
import { db } from "../../server/db/test";
import { connections, crews, memberships } from "../../server/db/schema";
import { disconnect } from "../../server/live/disconnect";

test("fake Hevy binds outstanding codes and rotated grants to the authorizing profile", async () => {
  const fake = await fakeHevy();
  try {
    async function authorize() {
      const response = await fetch(fake.origin + "/oauth/authorize?redirect_uri=http://localhost", { redirect: "manual" });
      return new URL(response.headers.get("location")!).searchParams.get("code")!;
    }
    const exchange = (params: Record<string, string>) => fetch(fake.origin + "/api/token", {
      method: "POST",
      body: new URLSearchParams({ client_id: "fake-client", client_secret: "fake-secret", ...params }),
    });
    const read = (token: string, path: string) => fetch(fake.origin + "/v1/" + path, {
      headers: { Authorization: "Bearer " + token },
    });
    const code = await authorize();
    fake.userId = "second";
    fake.workouts = [{ id: "only-second", start_time: "", end_time: "", updated_at: "", exercises: [] }];
    const second = await (await exchange({ grant_type: "authorization_code", code: await authorize() })).json();
    const first = await (await exchange({ grant_type: "authorization_code", code })).json();
    expect(first.user_id).toBe("synthetic");
    expect((await exchange({ grant_type: "authorization_code", code })).status).toBe(400);
    const refresh = { grant_type: "refresh_token", refresh_token: first.refresh_token };
    const rotated = await (await exchange(refresh)).json();
    expect(rotated.user_id).toBe("synthetic");
    expect((await exchange(refresh)).status).toBe(400);
    expect((await read(first.access_token, "workouts")).status).toBe(401);
    expect((await read(rotated.access_token, "workouts/only-second")).status).toBe(404);
    expect(await (await read(rotated.access_token, "workouts")).json()).toMatchObject({ workouts: [] });
    expect(await (await read(second.access_token, "workouts")).json()).toMatchObject({ workouts: fake.workouts });
  } finally {
    await fake.close();
  }
});

// npm run e2e
// Run Playwright inside the test-db.sh lifetime and its suite-wide advisory lock.
test.runIf(process.env.LIFTLAB_BROWSER === "1")("connected board in Chromium", async () => {
  const fake = await fakeHevy();
  const ids = ["browser"];
  try {
    fake.userId = "browser";
    let sessions = 0;
    fake.templates[0]!.title = "Moon press";
    fake.templates.push({ ...fake.templates[0]!, id: "new", title: "Orbit row" });
    fake.templates.push({ ...fake.templates[0]!, id: "step", title: "Star squat" });
    fake.events = [];
    function exercise(index: number, template: string, reps: number) {
      return { index, exercise_template_id: template,
        sets: [{ index: 0, type: "normal" as const, weight_kg: 50, reps }],
      };
    }
    function workout(id: string, at: number, reps: number, squatReps?: number) {
      const time = new Date(at).toISOString();
      const exercises = [exercise(0, "lift", reps)];
      if (squatReps) exercises.push(exercise(1, "step", squatReps));
      return { id, start_time: time, end_time: time, updated_at: time, exercises };
    }
    const prior = Array.from({ length: 14 }, (_, i) =>
      workout("past-" + i, Date.now() - (1 + 7 * i) * DAY_MS, 8, i < 3 ? 8 : undefined));
    fake.beforeRead = async () => {
      if (fake.paths.at(-1) === "/v1/user/info") fake.workouts = ++sessions % 2 ? [...prior] : prior.slice(0, 2);
    };
    fake.train = () => workout("finish", Date.now(), 9, 4);

    for (const project of ["phone", "desktop"]) {
      for (const [key, name, title, reps, actual] of [
        ["crater", "Crater Bot", "Crater press", 8, 9],
        ["nebula", "Nebula Bot", "Nebula row", 6, 5],
      ] as const) {
        const id = project + "-" + key;
        ids.push(id);
        const user = fake.addUser(id, name);
        user.unit = "kg";
        user.templates[0]!.title = title;
        user.workouts = Array.from({ length: 3 }, (_, i) =>
          workout(id + "-past-" + i, Date.now() - (1 + 7 * i) * DAY_MS, reps));
        user.train = () => workout(id + "-finish", Date.now(), actual);
      }
    }

    const tokenKey = randomBytes(32).toString("base64");
    const run = (spec: string, enabled: boolean) => promisify(execFile)("node_modules/.bin/playwright",
      ["test", spec, "--workers=1", "--max-failures=1"], {
      env: { ...process.env, NODE_ENV: "production", DATABASE_URL: process.env.LIFTLAB_TEST_URL,
        CREW_ENABLED: String(enabled),
        HEVY_CLIENT_ID: "fake-client", HEVY_CLIENT_SECRET: "fake-secret", HEVY_FAKE_ORIGIN: fake.origin,
        HEVY_REDIRECT_URI: "http://127.0.0.1:3100/api/auth/callback", HEVY_TOKEN_KEY: tokenKey },
    }).catch(error => { throw new Error(error.stdout + error.stderr); });
    await run("connected.spec.ts", false);
    await run("crew-gate.spec.ts", true);
    // Restart Next with the same populated database and active shares for RT27.
    await run("crew-gate.spec.ts", false);
  } finally {
    await fake.close();
    const players = await db.select().from(connections).where(inArray(connections.hevyUserId, ids));
    const joined = await db.select().from(memberships).where(inArray(memberships.userId, players.map(p => p.userId)));
    for (const row of players) await disconnect(db, row.userId);
    await db.delete(crews).where(inArray(crews.id, joined.map(m => m.crewId)));
  }
}, 300_000);
