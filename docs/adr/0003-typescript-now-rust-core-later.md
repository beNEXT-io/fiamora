# ADR-0003 — TypeScript everywhere in 0a; Rust for the financial core at phase 2
**Status**: accepted · 2026-08-12

Phase 0a is non-custodial: the ledger RECORDS value, it does not hold it.
A TS implementation of ledger/compliance with exhaustive tests is sufficient
and much faster to iterate. When the platform starts holding value (client
money / custody, phase 2 of the licensing roadmap), ledger and compliance are
reimplemented in Rust (axum, sqlx, rust_decimal, proptest) against the same
interfaces and the same Postgres schema. Keeping those modules framework-free
and small-surfaced now is what makes that a port, not a rewrite.
