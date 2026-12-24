import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { promisify } from "node:util";
import { test } from "vitest";
import { fakeHevy } from "../../../test/fake-hevy/server";
import { DAY_MS } from "../../core/config";
import { db } from "../../server/db/test";
import { connections } from "../../server/db/schema";
import { disconnect } from "../../server/live/disconnect";

// npm run build && LIFTLAB_BROWSER=1 npm run test:db
// Run Playwright inside the test-db.sh lifetime and its suite-wide advisory lock.
test.runIf(process.env.LIFTLAB_BROWSER === "1")("connected board in Chromium", async () => {
  const fake = await fakeHevy();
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
      if (fake.paths.at(-1) === "/v1/workouts/finish") fake.workouts.push(workout("finish", Date.now(), 9, 4));
    };

    await promisify(execFile)("node_modules/.bin/playwright", ["test", "connected.spec.ts", "--workers=1", "--max-failures=1"], {
      env: { ...process.env, NODE_ENV: "production", DATABASE_URL: process.env.LIFTLAB_TEST_URL,
        HEVY_CLIENT_ID: "fake-client", HEVY_CLIENT_SECRET: "fake-secret", HEVY_FAKE_ORIGIN: fake.origin,
        HEVY_REDIRECT_URI: "http://127.0.0.1:3100/api/auth/callback", HEVY_TOKEN_KEY: randomBytes(32).toString("base64") },
    }).catch(error => { throw new Error(error.stdout + error.stderr); });
  } finally {
    await fake.close();
    for (const row of await db.select().from(connections)) {
      if (row.hevyUserId === fake.userId) await disconnect(db, row.userId);
    }
  }
}, 150_000);
