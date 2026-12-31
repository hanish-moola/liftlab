import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { APP_NAME } from "./app";

test("the product name is only written in src/config/app.ts", () => {
  const src = join(import.meta.dirname, "..");
  const offenders = readdirSync(src, { recursive: true, encoding: "utf8" })
    .filter((f) => /\.(tsx?|css|json)$/.test(f) && f !== join("config", "app.ts"))
    .filter((f) => readFileSync(join(src, f), "utf8").includes(APP_NAME));
  expect(offenders).toEqual([]);
});
