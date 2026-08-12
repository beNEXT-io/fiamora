# infra/

Deliberately near-empty (ADR-0007). Phase 0a runs on:

- Local: `docker compose up -d` (Postgres 16) + `pnpm dev`.
- Demo hosting (when needed): one Next.js deployment on AWS (OpenNext on
  Lambda or Amplify Hosting) + one small Postgres. Add OpenTofu here when
  that step arrives — keep it to a handful of resources.

Do not add multi-environment ceremony, queues, or per-service infra here in
phase 0a. The full Lambda-first shape is documented in the target-architecture
artifact and lands with later phases.
