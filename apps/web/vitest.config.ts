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
    // R-20 — MEASURED AND MITIGATED, NOT CLOSED (gate chore 4, stop 4). A test
    // that passes alone and on a rerun has timed out once in a whole gate, at
    // vitest's default 5 s, in most chores of the milestone — never in Postgres
    // (R1a's instrument), never twice in a row. Fifteen seconds lets such a run
    // finish; the reporter beside the default one names, after every run, each
    // test over 2,500 ms with its file and the file that ran before it, so the
    // slowness stays visible instead of being absorbed by the larger limit.
    testTimeout: 15_000,
    // Naming any reporter switches vitest's defaults off — and on CI one of
    // them is `github-actions`, which turns a failing test into an annotation
    // on the pull request's diff (vitest adds it only when none are configured).
    // So it is named here too, on CI only, as vitest would have added it.
    reporters: [
      "default",
      ...(process.env.GITHUB_ACTIONS === "true" ? ["github-actions"] : []),
      "./scripts/_slow-tests-reporter.mjs",
    ],
  },
});
