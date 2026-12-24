import { once } from "node:events";
import { createServer } from "node:http";
import type { HevyEvent, HevyWorkout } from "../../src/server/hevy/client";
import type { ExerciseType } from "../../src/core/types";

export async function fakeHevy() {
  let generation = 0;
  const codes = new Set<string>();
  // Separate authorization codes can issue overlapping grants for the same user.
  const grants = new Map<string, string>();
  const fake = {
    userId: "synthetic",
    workouts: [] as HevyWorkout[],
    events: [{ type: "deleted", id: "old" }] as HevyEvent[],
    templates: [{ id: "lift", title: "Lift", type: "weight_reps" as ExerciseType, primary_muscle_group: "chest" }],
    paths: [] as string[],
    refreshes: 0,
    revoke: () => grants.clear(),
    nextStatus: 0,
    train: undefined as (() => HevyWorkout) | undefined,
    beforeRead: async () => {},
  };
  const server = createServer(async (req, res) => {
    const url = new URL(req.url!, "http://localhost");
    const send = (data: unknown, status = 200) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(data));
    };
    fake.paths.push(url.pathname + url.search);
    if (fake.nextStatus) {
      const status = fake.nextStatus;
      fake.nextStatus = 0;
      return send(status === 429 ? undefined : "private workout and secret token", status);
    }
    if (url.pathname === "/train" && req.method === "POST" && fake.train) {
      const workout = fake.train();
      fake.workouts.unshift(workout);
      return send({ type: "workout.created", workoutId: workout.id, userId: fake.userId });
    }
    if (url.pathname === "/oauth/authorize") {
      const redirect = new URL(url.searchParams.get("redirect_uri")!);
      const code = crypto.randomUUID();
      codes.add(code);
      redirect.searchParams.set("code", code);
      redirect.searchParams.set("state", url.searchParams.get("state")!);
      res.writeHead(302, { location: redirect.href });
      return res.end();
    }
    if (url.pathname === "/api/token" && req.method === "POST") {
      let body = "";
      for await (const chunk of req) body += chunk;
      const form = new URLSearchParams(body);
      if (!req.headers["content-type"]?.startsWith("application/x-www-form-urlencoded")) return send({}, 400);
      if (form.get("client_secret") !== "fake-secret" || form.get("client_id") !== "fake-client") {
        return send({ error: "invalid_client" }, 401);
      }
      if (form.get("grant_type") === "refresh_token") {
        fake.refreshes++;
        if (!grants.delete(form.get("refresh_token")!)) return send({ error: "invalid_grant" }, 400);
      } else if (form.get("grant_type") !== "authorization_code" || !codes.delete(form.get("code")!)) {
        return send({}, 400);
      }
      generation++;
      grants.set(`refresh-${generation}`, `Bearer access-${generation}`);
      return send({
        user_id: fake.userId, token_type: "Bearer", expires_in: 3600,
        access_token: `access-${generation}`, refresh_token: `refresh-${generation}`,
      });
    }
    if (req.method !== "GET" || ![...grants.values()].includes(req.headers.authorization ?? "")) return send({}, 401);
    await fake.beforeRead();
    const page = Number(url.searchParams.get("page") ?? 1);
    const size = Number(url.searchParams.get("pageSize") ?? 10);
    function paged<T>(name: string, items: T[]) {
      return send({ page, page_count: Math.ceil(items.length / size), [name]: items.slice((page - 1) * size, page * size) });
    }
    switch (url.pathname) {
      case "/v1/user/info": return send({ data: { id: fake.userId, username: "Sample", weight_unit: "lbs", profile_pic: "private" } });
      case "/v1/workouts/count": return send({ workout_count: fake.workouts.length });
      case "/v1/workouts": return paged("workouts", fake.workouts);
      case "/v1/workouts/events": {
        const since = Date.parse(url.searchParams.get("since") ?? "");
        return paged("events", fake.events.filter(e => {
          const at = e.type === "deleted" ? e.deleted_at : e.workout.updated_at;
          return !at || !Number.isFinite(since) || Date.parse(at) >= since;
        }));
      }
      case "/v1/workouts/sample": return send({ id: "sample", exercises: [] });
      case "/v1/exercise_templates": return paged("exercise_templates", fake.templates);
      case "/v1/exercise_history/lift": return send({ exercise_history: [] });
      default: {
        const item = fake.workouts.find(w => url.pathname === "/v1/workouts/" + encodeURIComponent(w.id))
          ?? fake.templates.find(t => url.pathname === "/v1/exercise_templates/" + encodeURIComponent(t.id));
        return item ? send(item) : send({}, 404);
      }
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No fake server port");
  return Object.assign(fake, {
    origin: `http://127.0.0.1:${address.port}`,
    close: () => new Promise<void>(resolve => {
      server.close(() => resolve());
      server.closeAllConnections();
    }),
  });
}
