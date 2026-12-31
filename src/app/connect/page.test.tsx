import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, test, vi } from "vitest";
import { SAFETY_NOTICE } from "../../components/copy";
import { HEVY_MIN_AGE } from "../../core/config";
import { GET } from "../api/auth/connect/route";
import ConnectPage from "./page";

vi.mock("next/server", () => ({ connection: async () => undefined }));
afterEach(() => vi.unstubAllEnvs());

function consentText(html: string) {
  return html.slice(html.indexOf("<h1>"), html.indexOf("</form>"))
    .replace(/<[^>]+>/g, " ").replaceAll("&#x27;", "'").replace(/\s+/g, " ").trim();
}

test.each(["true", "false"])("themed consent preserves the Hevy disclosures with Crew %s", async flag => {
  vi.stubEnv("CREW_ENABLED", flag);
  const html = renderToStaticMarkup(await ConnectPage());
  const original = await GET().text();
  expect(consentText(html)).toBe(consentText(original).replace("in Settings", "in You"));
  expect(consentText(html)).toContain(SAFETY_NOTICE);
  expect(html).toContain(`I’m ${HEVY_MIN_AGE} or older`);
  expect(html).toMatch(/<form[^>]*action="\/api\/auth\/connect"[^>]*method="post"/);
  expect(html).toContain('name="zone"');
  expect(html.match(/type="checkbox"[^>]*required/g)).toHaveLength(2);
  expect(html).toContain('name="age"');
  expect(html).toContain('name="consent"');
});
