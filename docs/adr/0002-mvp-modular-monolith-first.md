# ADR-0002 — Phase 0a is a modular monolith with service-shaped boundaries
**Status**: accepted · 2026-08-12

## Context
The target architecture is four services (Platform App TS, Financial Core
Rust, Compliance Engine Rust, Custody & Chain Gateway). Building four
deployables now maximises review and operations load on a one-person team
while the product is still finding its shape. AI-assisted development makes
writing code cheap but reviewing and operating it are the bottlenecks.

## Decision
One Next.js deployable containing four modules (`platform`, `ledger`,
`compliance`, `chain`) with enforced boundaries (imports via index.ts only;
exclusive table ownership; remote-call-shaped interfaces; ledger/compliance
kept framework-free). Cut for 0a: protobuf, queues, multi-service infra,
custody/HSM, ops console. Kept even in 0a (the no-retrofit list): managed
OIDC auth, tenant_id + RLS, bigint minor-unit money, append-only events,
verdict logging, migrations, secrets hygiene.

## Extraction triggers (revisit this ADR when one fires)
1. Client money or real custody keys → extract ledger/chain to Rust services
   (ADR-0003) before handling real value.
2. Second consumer of a module's interface → introduce protobuf then.
3. Background workload outliving request/response at volume → SQS then
   (Postgres job table first).
4. Team ≥ 2 squads → split deployables along module lines.
