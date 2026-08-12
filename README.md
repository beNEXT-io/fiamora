# Fiamora

**Tokenised securities, done properly.** UK-first white-label platform for
issuing, distributing and (eventually) trading tokenised securities — built
from day one so the demo MVP grows into a regulated platform without a
rewrite.

> **Working title.** Run trademark / Companies House / FCA-register checks
> before anything public-facing carries the name.

## Status: phase 0a — demo MVP

One Next.js app, four internal modules (`platform`, `ledger`, `compliance`,
`chain`), Postgres, Polymesh **testnet**, sandbox KYC and test-mode payments.
Non-custodial by design; nothing here holds real value. The goal is the
end-to-end demo in [`docs/demo-script.md`](docs/demo-script.md).

The four-service target architecture this grows into (TypeScript edges, Rust
financial core, Lambda-first AWS) is maintained as a Cowork artifact
(`newcouk-target-architecture`); this repo's [`docs/adr/`](docs/adr/) records
every decision the code depends on, including what is **deferred, not
rejected** (ADR-0009).

## Quickstart

```bash
pnpm install
pnpm db:up            # Postgres 16 in Docker
cp apps/web/.env.example apps/web/.env   # fill values as slices need them
pnpm db:migrate
pnpm dev              # http://localhost:3000
```

First-time repo setup: `pnpm dlx lefthook install` (pre-commit hooks) and
install [gitleaks](https://github.com/gitleaks/gitleaks) locally.

## Working in this repo

This repo is built with Claude Code driving and a human reviewing every merge.
Read [`CLAUDE.md`](CLAUDE.md) first — it carries the iron rules (money as
bigint minor units, tenancy via RLS, append-only events, verdict-logged
gates), the workflow (spec → plan → implement → review), and the extraction
triggers that decide when this monolith starts shedding services.

Start with [`docs/specs/SPEC-0001-tracer-slice.md`](docs/specs/SPEC-0001-tracer-slice.md).

## Layout

```
apps/web/               Next.js app (the only deployable)
  src/modules/platform/     tenancy, marketplaces, offerings, orders (workflow)
  src/modules/ledger/       double-entry postings over append-only events
  src/modules/compliance/   rules-as-data eligibility + KYC orchestration
  src/modules/chain/        Polymesh testnet adapter (chain-agnostic interface)
  src/db/                   drizzle schema, withTenant executor
docs/adr/               architecture decision records (0001–0009)
docs/specs/             one-page slice specs
docs/demo-script.md     the north-star demo, step by step
.claude/                Claude Code config: permissions, commands, reviewer agent
infra/                  deliberately near-empty in phase 0a (ADR-0007)
```
