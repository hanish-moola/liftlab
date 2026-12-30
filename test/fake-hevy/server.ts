import { once } from "node:events";
import { createServer } from "node:http";
import type { HevyEvent, HevyWorkout } from "../../src/server/hevy/client";
import type { ExerciseType } from "../../src/core/types";

function profile(userId: string, username: string) {
  return {
    userId, username, unit: "lbs" as "lbs" | "kg",
    workouts: [] as HevyWorkout[],
    events: [] as HevyEvent[],
    templates: [{ id: "lift", title: "Lift", type: "weight_reps" as ExerciseType, primary_muscle_group: "chest" }],
    train: undefined as (() => HevyWorkout) | undefined,
    beforeRead: async () => {},
  };
}
type Profile = ReturnType<typeof profile>;

export async function fakeHevy() {
  let generation = 0;
  const codes = new Map<string, Profile>();
  const grants = new Map<string, { bearer: string; user: Profile }>();
  const users = new Map<string, Profile>();
  function addUser(id: string, username: string) {
    if (users.has(id)) throw new Error("Duplicate fake user");
    const user = profile(id, username);
    users.set(id, user);
    return user;
  }
  let current = addUser("synthetic", "Sample");
  current.events.push({ type: "deleted", id: "old" });
  const fake = {
    addUser,
    // Existing single-browser fixtures change userId to select the next login.
    // Copy their initial history without redirecting any issued credentials.
    get userId() { return current.userId; },
    set userId(id: string) {
      const { workouts, events, templates } = current;
      current = users.get(id) ?? Object.assign(addUser(id, current.username), structuredClone({ workouts, events, templates }));
    },
    get workouts() { return current.workouts; },
    set workouts(value: HevyWorkout[]) { current.workouts = value; },
    get events() { return current.events; },
    set events(value: HevyEvent[]) { current.events = value; },
    get templates() { return current.templates; },
    get train() { return current.train; },
    set train(value: Profile["train"]) { current.train = value; },
    get beforeRead() { return current.beforeRead; },
    set beforeRead(value: Profile["beforeRead"]) { current.beforeRead = value; },
    paths: [] as string[],
    refreshes: 0,
    revoke: () => grants.clear(),
    nextStatus: 0,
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
    if (url.pathname === "/train" && req.method === "POST") {
      const user = users.get(url.searchParams.get("user") ?? current.userId);
      if (!user?.train) return send({}, 404);
      const workout = user.train();
      user.workouts.unshift(workout);
      return send({ type: "workout.created", workoutId: workout.id, userId: user.userId });
    }
    if (url.pathname === "/oauth/authorize") {
      const login = req.headers.cookie?.match(/(?:^|; *)fake_user=([^;]+)/)?.[1];
      const user = users.get(login ?? current.userId);
      if (!user) return send({}, 404);
      const redirect = new URL(url.searchParams.get("redirect_uri")!);
      const code = crypto.randomUUID();
      codes.set(code, user);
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
      let user: Profile | undefined;
      if (form.get("grant_type") === "refresh_token") {
        fake.refreshes++;
        const refresh = form.get("refresh_token")!;
        user = grants.get(refresh)?.user;
        if (!user) return send({ error: "invalid_grant" }, 400);
        grants.delete(refresh);
      } else if (form.get("grant_type") === "authorization_code") {
        const code = form.get("code")!;
        user = codes.get(code);
        codes.delete(code);
      }
      if (!user) return send({}, 400);
      generation++;
      grants.set(`refresh-${generation}`, { bearer: `Bearer access-${generation}`, user });
      return send({
        user_id: user.userId, token_type: "Bearer", expires_in: 3600,
        access_token: `access-${generation}`, refresh_token: `refresh-${generation}`,
      });
    }
    const user = [...grants.values()].find(grant => grant.bearer === req.headers.authorization)?.user;
    if (req.method !== "GET" || !user) return send({}, 401);
    await user.beforeRead();
    const page = Number(url.searchParams.get("page") ?? 1);
    const size = Number(url.searchParams.get("pageSize") ?? 10);
    function paged<T>(name: string, items: T[]) {
      return send({ page, page_count: Math.ceil(items.length / size), [name]: items.slice((page - 1) * size, page * size) });
    }
    switch (url.pathname) {
      case "/v1/user/info": return send({ data: { id: user.userId, username: user.username, weight_unit: user.unit, profile_pic: "private" } });
      case "/v1/workouts/count": return send({ workout_count: user.workouts.length });
      case "/v1/workouts": return paged("workouts", user.workouts);
      case "/v1/workouts/events": {
        const since = Date.parse(url.searchParams.get("since") ?? "");
        return paged("events", user.events.filter(e => {
          const at = e.type === "deleted" ? e.deleted_at : e.workout.updated_at;
          return !at || !Number.isFinite(since) || Date.parse(at) >= since;
        }));
      }
      case "/v1/exercise_templates": return paged("exercise_templates", user.templates);
      case "/v1/exercise_history/lift": return send({ exercise_history: [] });
      default: {
        const item = user.workouts.find(w => url.pathname === "/v1/workouts/" + encodeURIComponent(w.id))
          ?? user.templates.find(t => url.pathname === "/v1/exercise_templates/" + encodeURIComponent(t.id));
        if (!item && user.userId === "synthetic" && url.pathname === "/v1/workouts/sample") {
          return send({ id: "sample", exercises: [] });
        }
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
