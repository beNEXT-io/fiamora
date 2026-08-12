# ADR-0007 — 0a runs local + one demo deployment; Lambda-first shape reserved
**Status**: accepted · 2026-08-12

Phase 0a needs: docker-compose Postgres locally, and (when show-and-tell
demands) ONE hosted deployment of the Next.js app (OpenNext on Lambda or
Amplify Hosting, eu-west-2) plus one small Postgres (Aurora Serverless v2
scale-to-zero preferred). next.config output=standalone keeps the container
option open. The full Lambda-first per-service shape (fat Lambda per
service, cargo-lambda for Rust, SQS consumers, RDS Proxy) is decided (target
architecture D8) but lands with later phases — no multi-env OpenTofu
ceremony in 0a.
