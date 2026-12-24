import { rootCertificates } from "node:tls";
import { afterEach, expect, test, vi } from "vitest";
import { connectDatabase } from "./index";

// Postgres.js parses options eagerly but opens no socket until the first query.
const url = "postgres://postgres.test@pooler.invalid:6543/postgres";
afterEach(() => { vi.unstubAllEnvs(); });

test.each(["\n", "\\n"])("runtime verifies the pooler with PEM line separator %j", async newline => {
  const ca = rootCertificates[0]!.trim();
  vi.stubEnv("DATABASE_CA_CERT", ca.replaceAll("\n", newline));
  const client = connectDatabase(url + "?sslmode=require").$client;
  try {
    expect(client.options.ssl).toEqual({ ca, rejectUnauthorized: true });
    expect(client.options.prepare).toBe(false);
  } finally {
    await client.end();
  }
});

test("a missing CA cannot silently disable TLS on Vercel", () => {
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("DATABASE_CA_CERT", "");
  expect(() => connectDatabase(url)).toThrow("DATABASE_CA_CERT");
});
