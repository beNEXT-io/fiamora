import { defineConfig } from "vitest/config";

/**
 * Integration tests talk to a real Postgres as `fiamora_app` — RLS cannot be
 * exercised against a mock, and cannot be exercised as a superuser either
 * (ADR-0010).
 */
export default defineConfig({
  test: {
    environment: "node",
    // Loads .env locally; CI passes both database URLs as workflow env.
    setupFiles: ["./vitest.setup.ts"],
    // The substrate tests share one database; running files in parallel would
    // let one file's seed data race another's isolation assertions.
    fileParallelism: false,
  },
});
