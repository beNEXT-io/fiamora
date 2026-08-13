import { existsSync } from "node:fs";

/**
 * Load .env for local runs so the integration tests find APP_DATABASE_URL and
 * MIGRATION_DATABASE_URL. CI supplies both as workflow env instead, hence the
 * existsSync guard.
 *
 * process.loadEnvFile is Node's built-in (>= 22) — no dotenv dependency, and
 * `.nvmrc` already pins Node 24.
 */
if (existsSync(".env")) {
  process.loadEnvFile(".env");
}
