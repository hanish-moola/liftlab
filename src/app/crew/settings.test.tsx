import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import { Settings } from "../board/Settings";
import type { Live } from "../board/useLive";

// Settings can't read the server-side crew flag, so its copy must hold either way.
const props = {
  loading: false, loadError: "", openLines: vi.fn(),
  practice: { balance: 1000, wins: 0, losses: 0 },
};

test("Settings links to Circle without promising sharing controls", () => {
  const data = { unit: "kg", timeZone: "UTC", lines: [], calls: [], badges: {} } as unknown as Live["data"];
  const html = renderToStaticMarkup(
    <Settings {...props} mode="session" live={{ data, error: "", pending: false, submit: vi.fn(), clearError: vi.fn() }} />);
  expect(html).toContain('href="/crew">Circle</a>');
  expect(html).toContain("Disconnect and delete");
  expect(html).not.toMatch(/manage circle sharing/i);
});

test.each(["connect", "sample"] as const)("You is available in %s mode", mode => {
  const html = renderToStaticMarkup(<Settings {...props} mode={mode} live={null} />);
  expect(html).toMatch(/id="appearance">Appearance/);
  expect(html).toContain('aria-pressed="true">System');
  expect(html).toContain('aria-pressed="false">Light');
  expect(html).toContain('aria-pressed="false">Dark');
  expect(html).toContain('href="/privacy"');
  expect(html).toContain(mode === "connect" ? 'href="/connect"' : "Connect Hevy · Unavailable");
  expect(html).not.toContain("Disconnect and delete");
});
