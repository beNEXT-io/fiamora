import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/**
 * Integration tests talk to a real Postgres as `fiamora_app` — RLS cannot be
 * exercised against a mock, and cannot be exercised as a superuser either
 * (ADR-0010).
 */
export default defineConfig({
  resolve: {
    // Mirrors the `@/*` path in tsconfig.json. Next resolves it from there;
    // vitest does not read tsconfig paths, so it needs stating once here.
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  // The app's surfaces are TSX, and a test that renders one needs the same
  // automatic JSX runtime Next gives them. Without it a `.tsx` test compiles to
  // `React.createElement` against a `React` nothing imported.
  esbuild: { jsx: "automatic" },
  test: {
    environment: "node",
    // R-15 — THE TEST SUITE IS ALWAYS A GATE (gate chore 1): before any file
    // runs, a database the shell did not name — or no name at all — refuses.
    globalSetup: ["./scripts/_suite-gate.mjs"],
    // Loads .env locally; CI passes both database URLs as workflow env.
    setupFiles: ["./vitest.setup.ts"],
    // The substrate tests share one database; running files in parallel would
    // let one file's seed data race another's isolation assertions.
    fileParallelism: false,
  },
});
