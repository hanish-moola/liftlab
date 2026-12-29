import { afterEach, expect, test, vi } from "vitest";
import { GET as consent } from "../app/api/auth/connect/route";
import { crewEnabled } from "./crew";

afterEach(() => { vi.unstubAllEnvs(); });

test("crew access requires an explicit server opt-in and the consent page follows it", async () => {
  for (const value of [undefined, "", "false", "TRUE", "yes"]) {
    vi.stubEnv("CREW_ENABLED", value);
    expect(crewEnabled()).toBe(false);
    expect(await consent().text()).toContain("Sharing is off");
  }
  vi.stubEnv("CREW_ENABLED", "true");
  expect(crewEnabled()).toBe(true);
  const page = consent();
  expect(page.headers.get("cache-control")).toContain("no-store");
  const html = await page.text();
  expect(html).toContain("per crew and per market");
  expect(html).toContain("display name");
  expect(html).toContain("Only you see your full workouts");
  expect(html).not.toContain("for my private game");
});
