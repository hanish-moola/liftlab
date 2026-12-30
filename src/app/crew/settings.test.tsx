import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import { Settings } from "../board/Settings";
import type { Live } from "../board/useLive";

// Settings can't read the server-side crew flag, so its copy must hold either way.
test("Settings links to Crew without promising sharing controls", () => {
  const data = { unit: "kg", timeZone: "UTC", lines: [], badges: {} } as unknown as Live["data"];
  const html = renderToStaticMarkup(
    <Settings live={{ data, error: "", pending: false, submit: vi.fn(), clearError: vi.fn() }} />);
  expect(html).toContain('<a href="/crew">Crew</a>');
  expect(html).not.toMatch(/manage crew sharing/i);
});
