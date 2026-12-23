import { once } from "node:events";
import { createServer } from "node:http";

export async function fakeHevy() {
  let generation = 0;
  const codes = new Set<string>();
  // Separate authorization codes can issue overlapping grants for the same user.
  const grants = new Map<string, string>();
  const fake = {
    paths: [] as string[],
    refreshes: 0,
    nextStatus: 0,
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
        if (!grants.delete(form.get("refresh_token")!)) return send({}, 401);
      } else if (form.get("grant_type") !== "authorization_code" || !codes.delete(form.get("code")!)) {
        return send({}, 400);
      }
      generation++;
      grants.set(`refresh-${generation}`, `Bearer access-${generation}`);
      return send({
        user_id: "synthetic", token_type: "Bearer", expires_in: 3600,
        access_token: `access-${generation}`, refresh_token: `refresh-${generation}`,
      });
    }
    if (req.method !== "GET" || ![...grants.values()].includes(req.headers.authorization ?? "")) return send({}, 401);
    await fake.beforeRead();
    switch (url.pathname) {
      case "/v1/user/info": return send({ data: { id: "synthetic", username: "Sample", weight_unit: "lbs" } });
      case "/v1/workouts/count": return send({ workout_count: 0 });
      case "/v1/workouts": return send({ workouts: [], page: 2, page_count: 2 });
      case "/v1/workouts/events": return send({ events: [{ type: "deleted", id: "old" }], page: 1, page_count: 1 });
      case "/v1/workouts/sample": return send({ id: "sample", exercises: [] });
      case "/v1/exercise_templates": return send({ exercise_templates: [], page: 1, page_count: 1 });
      case "/v1/exercise_templates/lift": return send({ id: "lift", title: "Lift", type: "weight_reps" });
      case "/v1/exercise_history/lift": return send({ exercise_history: [] });
      default: return send({}, 404);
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
