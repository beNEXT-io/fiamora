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

Beats 1–3 of that script run today: an issuer signs in, brands a marketplace,
and builds an offering — legal entity, asset, eligibility ruleset, then the
offering itself, published against a pinned ruleset version. Beats 4–8
(investor onboarding, the compliance decision, payment, on-chain settlement,
audit trail) are not built yet.

The four-service target architecture this grows into (TypeScript edges, Rust
financial core, Lambda-first AWS) is maintained as a Cowork artifact
(`newcouk-target-architecture`); this repo's [`docs/adr/`](docs/adr/) records
every decision the code depends on, including what is **deferred, not
rejected** (ADR-0009).

## Quickstart

Needs Node (see [`.nvmrc`](.nvmrc)), [pnpm](https://pnpm.io), and Docker
running. `pnpm install` also installs the pre-commit secret scan, so install
[gitleaks](https://github.com/gitleaks/gitleaks) too — without it, or without
Docker, commits are **refused** rather than scanned (see below).

```bash
brew install gitleaks                     # or your platform's equivalent
pnpm install                              # also wires .githooks/pre-commit
cp apps/web/.env.example apps/web/.env    # see "Environment" below
pnpm db:up                                # Postgres 16 in Docker
pnpm db:migrate
pnpm dev                                  # http://localhost:3000
```

### HTTPS locally

```bash
pnpm dev:https    # https://localhost:3000, with AUTH_URL set to match
```

Worth knowing rather than optional trivia: over plain HTTP the session cookie
is deliberately issued **without** `Secure` and without the `__Host-` prefix,
because WebKit refuses `Secure` cookies on `http://localhost` — measured, not
assumed (see [`session.ts`](apps/web/src/auth/session.ts)). So `pnpm dev` never
exercises the cookie form production actually uses, and `pnpm dev:https` is how
you see it. The certificate is generated on first run into
`apps/web/certificates/`, which is gitignored — it contains a private key.

### Walking the demo by hand

`/` redirects by session state, so start there and sign in.

1. **Sign in.** With `AUTH_PROVIDER=stub` the code is printed to the `pnpm dev`
   console as `[auth:stub] sign-in code for <email>` — no email is sent. Paste
   it in. The stub is refused in production by `createIdentityProvider`. A
   first sign-in provisions an operator of your own and lands on its desk,
   `/o/<operator>/desk`.
2. **Create a marketplace** — the desk's *Marketplaces* link,
   `/o/<operator>/marketplaces`. Name and a URL slug. It appears as
   `/m/<slug>`, the issuer's own branded public page.
3. **Build an offering** on the issuance page, **`/o/<operator>/issuance`** (the
   desk's *Issuance* link). Four sections, in order — each unlocks the next:
   - a **legal entity** (the issuer),
   - an **asset** it has issued, with a total supply,
   - an eligibility **ruleset**, compiled and activated,
   - an **offering**: part of that asset's supply, priced in pounds, on one
     marketplace. Publish it.

Then open `/m/<slug>` and confirm the offering is **not** listed. That is
deliberate: offerings are never anonymously viewable (ADR-0013).

### Checks

```bash
pnpm typecheck
pnpm lint
pnpm test         # unit + real-Postgres integration; needs `pnpm db:up`
pnpm smoke        # drives beats 1-3 end to end against a real dev server
pnpm smoke:webkit # the same sign-in over HTTPS, in Safari's engine
```

`pnpm smoke:webkit` needs the browser once: `pnpm --filter web exec playwright
install webkit`.

`pnpm smoke` is the one to run before believing anything works: it boots the
app, signs in, creates a marketplace, walks the whole issuance chain through
the real forms, publishes, and asserts the public page leaks none of it. It
runs in CI's `build-test` on every push, on the 16 GB runner since gate chore
5 (gate chore 4 had moved it out, R-61), and on the walked head as well — the
Builder's three smokes before each PR body, and the founder's `pnpm smoke` at
each walk.

### Environment

[`apps/web/.env.example`](apps/web/.env.example) documents every key with empty
values. Only the first few are needed to run beats 1–3 — `APP_DATABASE_URL`,
`MIGRATION_DATABASE_URL`, `AUTH_SECRET` (32+ characters), `AUTH_URL` and
`AUTH_PROVIDER=stub`. The Cognito, KYC, Stripe and Polymesh keys belong to
slices that are not built yet; leave them empty.

`.env` is gitignored and stays that way. **Testnet and sandbox keys are still
secrets** (iron rule #6).

### The pre-commit scan

`pnpm install` runs `git config core.hooksPath .githooks`, which wires
[`.githooks/pre-commit`](.githooks/pre-commit) — gitleaks over the staged
changes, using the same pinned version as CI.

It **fails closed**: with neither a local `gitleaks` binary nor a running
Docker, it refuses the commit instead of skipping the scan. A scanner that
silently skips is indistinguishable from one that found nothing, and a secret
that reaches the history is a rewrite rather than an amend.

## Working in this repo

Built with Claude Code driving and a human reviewing every merge. Read
[`CLAUDE.md`](CLAUDE.md) first — it carries the iron rules (money as bigint
minor units, tenancy via RLS, append-only events, verdict-logged gates), the
workflow (spec → plan → implement → review), and the extraction triggers that
decide when this monolith starts shedding services.

Slices are specified before they are built:
[`SPEC-0001`](docs/specs/SPEC-0001-tracer-slice.md) (sign-in, tenancy,
marketplaces) and [`SPEC-0002`](docs/specs/SPEC-0002-offering-builder.md)
(the issuance chain) are both delivered and are the best guide to how a slice
is shaped here.

## Layout

```
apps/web/               Next.js app (the only deployable)
  src/modules/platform/     tenancy, marketplaces, legal entities, assets,
                            offerings, orders (workflow)
  src/modules/ledger/       money + currency registry, double-entry postings
                            over append-only events
  src/modules/compliance/   rules-as-data eligibility + KYC orchestration
  src/modules/chain/        Polymesh testnet adapter (chain-agnostic interface)
  src/db/                   drizzle schema, withTenant executor, migrations
  src/auth/                 provider seam (ADR-0008), sessions, sign-in flow
  scripts/smoke.mjs         the demo script, executing itself
.githooks/pre-commit    gitleaks over staged changes; fails closed
docs/adr/               architecture decision records (0001-0013)
docs/specs/             one-page slice specs
docs/demo-script.md     the north-star demo, step by step
.claude/                Claude Code config: permissions, commands, reviewer agent
infra/                  deliberately near-empty in phase 0a (ADR-0007)
```
