import { runInNewContext } from "node:vm";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, test, vi } from "vitest";
import { SAFETY_NOTICE } from "../../components/copy";
import { HEVY_MIN_AGE } from "../../core/config";
import { boardMode } from "../../server/live/mode";
import { GET } from "../api/auth/connect/route";
import ConnectPage from "./page";

vi.mock("../../server/live/mode", () => ({ boardMode: vi.fn() }));
afterEach(() => vi.unstubAllEnvs());

test("the legacy consent URL redirects without caching", () => {
  const response = GET();
  expect(response.status).toBe(307);
  expect(response.headers.get("location")).toBe("/connect");
  expect(response.headers.get("cache-control")).toContain("no-store");
});

test.each(["true", "false"])("consent and disclosures with Circle %s", async flag => {
  vi.stubEnv("CREW_ENABLED", flag);
  vi.mocked(boardMode).mockResolvedValueOnce("connect");
  const html = renderToStaticMarkup(await ConnectPage());
  const text = html.replace(/<[^>]+>/g, " ").replaceAll("&#x27;", "'").replace(/\s+/g, " ");
  for (const fragment of [SAFETY_NOTICE, "Only you see your full workouts", "replay", "read-workout",
    "read-exercise", "read-profile", "Disconnect and delete", "I consent", "We never write to Hevy",
    ...(flag === "true" ? ["per circle and per market", "display name", "sharing only as described above",
      "Workout sharing is off by default", "Friends keep their points"] : ["Sharing is off"])]) {
    expect(text).toContain(fragment);
  }
  expect(html).toContain(`I’m ${HEVY_MIN_AGE} or older`);
  expect(html).toMatch(/<form[^>]*action="\/api\/auth\/connect"[^>]*method="post"/);
  expect(html.match(/type="checkbox"[^>]*required/g)).toHaveLength(2);
  expect(html).toContain('name="age"');
  expect(html).toContain('name="consent"');
});

test("the inline script fills the browser zone before hydration or submit", async () => {
  vi.mocked(boardMode).mockResolvedValueOnce("connect");
  const html = renderToStaticMarkup(await ConnectPage());
  const script = html.match(/name="zone"[^>]*><script>(.*?)<\/script>/)?.[1];
  expect(script).toBeDefined();
  const input = { value: "UTC" };
  runInNewContext(script!, {
    document: { currentScript: { previousElementSibling: input } },
    Intl: { DateTimeFormat: () => ({ resolvedOptions: () => ({ timeZone: "Asia/Tokyo" }) }) },
  });
  expect(input.value).toBe("Asia/Tokyo");
});

test("an unconfigured deployment cannot submit the consent form", async () => {
  vi.mocked(boardMode).mockResolvedValueOnce("sample");
  const html = renderToStaticMarkup(await ConnectPage());
  expect(html).toContain("Unavailable");
  expect(html).not.toContain("<form");
});
