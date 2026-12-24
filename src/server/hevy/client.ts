import type { ExerciseType, SetType } from "../../core/types";
import type { Database } from "../db";
import { coolDown, reserve } from "./throttle";

// Selected at app registration, not passed in the authorize query.
export const scopes = ["read-workout", "read-exercise", "read-profile"] as const;

export interface HevyWorkout {
  id: string;
  start_time: string;
  end_time: string;
  created_at?: string | null;
  updated_at: string;
  exercises: {
    index: number;
    exercise_template_id: string;
    sets: {
      index: number;
      type: SetType;
      weight_kg: number | null;
      reps: number | null;
    }[];
  }[];
}

export type HevyEvent = { type: "updated"; workout: HevyWorkout }
  | { type: "deleted"; id: string; deleted_at?: string | null };
type Template = { id: string; title: string; type: ExerciseType; primary_muscle_group: string | null };
type Page = { page: number; page_count: number };
type History = { workout_id: string; start_time: string; weight_kg: number | null; reps: number | null };
export type Tokens = {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  user_id: string;
};

function origin(api = false) {
  const fake = process.env.HEVY_FAKE_ORIGIN;
  if (fake) {
    // Local e2e runs next start, which also sets NODE_ENV to production.
    const callback = new URL(process.env.HEVY_REDIRECT_URI ?? "");
    if (process.env.VERCEL || process.env.VERCEL_ENV
      || !["127.0.0.1", "localhost", "[::1]"].includes(callback.hostname)
      || !["http:", "https:"].includes(callback.protocol)
      || !/^http:\/\/127\.0\.0\.1:\d+$/.test(fake)) throw new Error("Invalid fake origin");
    return fake;
  }
  if (process.env.NODE_ENV === "test") throw new Error("Fake Hevy is required");
  return api ? "https://api.hevyapp.com" : "https://hevy.com";
}

function clientId() {
  if (!process.env.HEVY_CLIENT_ID?.trim()) throw new Error("Missing Hevy client ID");
  return process.env.HEVY_CLIENT_ID;
}

export function authorize(state: string) {
  const redirect_uri = process.env.HEVY_REDIRECT_URI;
  if (!redirect_uri) throw new Error("Missing Hevy callback");
  const url = new URL("/oauth/authorize", origin());
  url.search = new URLSearchParams({ client_id: clientId(), redirect_uri, state }).toString();
  return url;
}

export class TooManyRequests extends Error {}
export class HevyRequestError extends Error {
  constructor(message: string, readonly status?: number) { super(message); }
}
// Only a token rejection can start or complete the deletion timer.
export class GrantRejected extends HevyRequestError {}

const nonGrantErrors = new Set([
  "invalid_request", "unsupported_grant_type", "invalid_scope", "temporarily_unavailable", "server_error",
]);

async function limited<T>(db: Database, work: () => Promise<T>) {
  await reserve(db);
  try {
    return await work();
  } catch (error) {
    if (error instanceof TooManyRequests) return coolDown(db);
    throw error;
  }
}

async function request<T>(url: URL, init: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10_000),
  }).catch(() => { throw new HevyRequestError("Hevy unavailable"); });
  if (!response.ok) {
    // OAuth may explicitly reject the app's credentials, independent of the grant.
    if (url.pathname === "/api/token" && (response.status === 400 || response.status === 401)) {
      const body = await response.json().catch(() => null);
      if (body?.error === "invalid_client" || body?.error === "unauthorized_client") {
        throw new Error("Hevy rejected the client configuration");
      }
      // A refusal can have free text or no body. Exclude only known non-grant failures.
      if (!nonGrantErrors.has(body?.error)) {
        throw new GrantRejected("Hevy rejected the grant", response.status);
      }
    } else {
      await response.body?.cancel();
    }
    if (response.status === 429) throw new TooManyRequests();
    throw new HevyRequestError(`Hevy returned ${response.status}`, response.status);
  }
  return response.json().catch(() => { throw new HevyRequestError("Invalid Hevy response"); });
}

async function exchange(grant: { code: string } | { refresh_token: string }) {
  const client_secret = process.env.HEVY_CLIENT_SECRET;
  if (!client_secret?.trim()) throw new Error("Missing Hevy client secret");
  const tokens = await request<Tokens & { token_type: string }>(new URL("/api/token", origin()), {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "code" in grant ? "authorization_code" : "refresh_token",
      ...grant, client_id: clientId(), client_secret,
    }),
  });
  if (!tokens || tokens.token_type !== "Bearer" || !Number.isSafeInteger(tokens.expires_in) || tokens.expires_in <= 0
    || ![tokens.user_id, tokens.access_token, tokens.refresh_token].every(v => typeof v === "string" && v)) {
    throw new HevyRequestError("Invalid Hevy credentials");
  }
  return tokens;
}

export function exchangeCode(db: Database, code: string) {
  return limited(db, () => exchange({ code }));
}

// Reserve before locking the connection so waiting refreshes cannot exhaust the pool.
export function withRefresh(db: Database, work: (refresh: (token: string) => Promise<Tokens>) => Promise<string | null>) {
  return limited(db, () => work(refresh_token => exchange({ refresh_token })));
}

function segment(id: string) {
  if (!id || id === "." || id === "..") throw new Error("Invalid Hevy ID");
  return encodeURIComponent(id);
}

function pageParams(page: number, size: number) {
  if (!Number.isSafeInteger(page) || page < 1) throw new RangeError("Invalid page");
  return { page: String(page), pageSize: String(size) };
}

export function hevyClient(db: Database, accessToken: () => Promise<string>) {
  async function get<T>(path: string, params: Record<string, string> = {}) {
    const url = new URL("/v1/" + path, origin(true));
    url.search = new URLSearchParams(params).toString();
    const token = await accessToken();
    return limited(db, () => request<T>(url, { headers: { Authorization: `Bearer ${token}` } }));
  }
  return {
    workouts: (page = 1) => get<Page & { workouts: HevyWorkout[] }>("workouts", pageParams(page, 10)),
    count: () => get<{ workout_count: number }>("workouts/count"),
    events: (page = 1, since?: string) => get<Page & { events: HevyEvent[] }>("workouts/events", {
      ...pageParams(page, 10), ...(since && { since }),
    }),
    workout: (id: string) => get<HevyWorkout>(`workouts/${segment(id)}`),
    history: (id: string, dates: { start_date?: string; end_date?: string } = {}) =>
      get<{ exercise_history: History[] }>(`exercise_history/${segment(id)}`, dates),
    templates: (page = 1) => get<Page & { exercise_templates: Template[] }>("exercise_templates", pageParams(page, 100)),
    template: (id: string) => get<Template>(`exercise_templates/${segment(id)}`),
    profile: () => get<{ data: { id: string; username: string; weight_unit: "kg" | "lbs" } }>("user/info"),
  };
}
