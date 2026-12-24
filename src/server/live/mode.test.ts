import { afterEach, expect, test, vi } from "vitest";
import { boardMode } from "./mode";

vi.mock("next/headers", () => ({ cookies: async () => new Map() }));
afterEach(() => { vi.unstubAllEnvs(); });

test.each(["VERCEL", "VERCEL_ENV"])("the board requires a CA to offer Connect with %s set", async variable => {
  for (const key of ["DATABASE_URL", "HEVY_CLIENT_ID", "HEVY_CLIENT_SECRET", "HEVY_REDIRECT_URI", "HEVY_TOKEN_KEY"]) {
    vi.stubEnv(key, "fake");
  }
  vi.stubEnv(variable, "1");
  vi.stubEnv("DATABASE_CA_CERT", "  ");
  expect(await boardMode()).toBe("sample");
  vi.stubEnv("DATABASE_CA_CERT", "fake-ca");
  expect(await boardMode()).toBe("connect");
});
