import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// src/core is pure: relative imports inside src/core only, and no clock, network or randomness.
const coreImports = (escape) => ({
  "no-restricted-imports": [
    "error",
    {
      patterns: [
        { regex: "^[^.]", message: "src/core has no outside dependencies." },
        { regex: escape, message: "src/core can't import from outside src/core." },
      ],
    },
  ],
});

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["src/core/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-globals": [
        "error",
        ...["fetch", "XMLHttpRequest", "WebSocket", "process", "require", "performance", "crypto", "window", "document", "globalThis"],
      ],
      "no-restricted-syntax": [
        "error",
        { selector: "NewExpression[callee.name='Date'][arguments.length=0]", message: "Pass `now` in." },
        { selector: "CallExpression[callee.name='Date']", message: "Pass `now` in." },
        { selector: "MemberExpression[object.name='Date'][property.name='now']", message: "Pass `now` in." },
        { selector: "MemberExpression[object.name='Math'][property.name='random']", message: "Pass a seeded generator in." },
        { selector: "ImportExpression", message: "No dynamic imports in src/core." },
      ],
    },
  },
  // Tests may import vitest and src/sample. Everything else in core may not.
  { files: ["src/core/*.{ts,tsx}"], ignores: ["**/*.test.*"], rules: coreImports("^\\.\\./") },
  { files: ["src/core/*/**/*.{ts,tsx}"], ignores: ["**/*.test.*"], rules: coreImports("^\\.\\./\\.\\./") },
  globalIgnores([
    ".next/**", "out/**", "build/**", "next-env.d.ts", ".worktrees/**", ".claude/**",
    "test-results/**", "playwright-report/**",
  ]),
]);
