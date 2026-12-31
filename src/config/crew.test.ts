import { afterEach, expect, test, vi } from "vitest";
import { crewEnabled } from "./crew";

afterEach(() => { vi.unstubAllEnvs(); });

test("crew access requires an explicit server opt-in", () => {
  for (const value of [undefined, "", "false", "TRUE", "yes"]) {
    vi.stubEnv("CREW_ENABLED", value);
    expect(crewEnabled()).toBe(false);
  }
  vi.stubEnv("CREW_ENABLED", "true");
  expect(crewEnabled()).toBe(true);
});
