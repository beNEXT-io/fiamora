import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  // Migrations run as the owner/admin role (ADR-0010). Never the runtime role.
  dbCredentials: { url: process.env.MIGRATION_DATABASE_URL! },
});
