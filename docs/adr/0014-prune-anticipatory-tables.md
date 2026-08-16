# ADR-0014 — Prune anticipatory tables; tables land with their feature

**Status**: accepted · 2026-08-16
**Related**: ADR-0002 (the scaffold that created them), ADR-0004 (RLS substrate — unchanged), ADR-0005 (verdicts doctrine — the shape survives this ADR), ADR-0009 (register style; the cancelled-status precedent), ADR-0012 (invariant 3 — posture in the creating migration), ADR-0015 (defines "born complete"), SPEC-0003 (recreates most of these with their writers).

## Context

The scaffold created the full target shape on day one. As of PR #41, seven of
sixteen tables have no writer anywhere in the code — verified by import, not
recollection: the only `db/schema` imports are `events` (ledger), `rulesets`
(compliance), and platform's seven; every other mention is a comment.

The risk of anticipatory tables is not theoretical here. Two were wrong before
any code touched them — `chain_assets` had to be re-pointed from offering to
asset, and `offerings` needed renaming and reshaping (ADR-0012) — and both
were cheap to fix only because the slice that used them happened to arrive
while they were still empty. That is luck, not design. The codebase already
states the principle one level down (SPEC-0002 B13): *an enum value no code
path can set is worse than none at all — it reads as an unimplemented feature
rather than a deliberate omission.* A table no code path writes is the same
statement, one level up.

## Decision

1. **Drop the seven writerless tables** in one migration:
   `verdicts`, `orders`, `kyc_cases`, `ledger_accounts`, `ledger_entries`,
   `chain_assets`, `chain_transactions`. The migration (or its test) proves
   each is empty before dropping — a safety assertion, not a formality.
2. **The standing rule: a table lands in the same slice as its first
   writer, born complete in one migration** — RLS ENABLE+FORCE,
   least-privilege grants, its tenant FK and CHECKs (ADR-0015), and its
   posture tests, all in the migration that creates it. This extends
   ADR-0012 invariant 3 and generalises the B13 principle. The reviewer's
   question for any new table is "where is its writer in this slice?"
3. **Shapes are not lost, they are re-decided with context.** The doctrine
   that shaped the dropped tables lives in the ADRs, not the DDL: verdicts'
   replayable shape is ADR-0005; one-token-per-asset-per-chain is ADR-0012.
   SPEC-0003 recreates `verdicts`, `orders`, `kyc_cases` and the ledger pair
   together with their first writers — `orders.status` designed against the
   real invest/payment flow, `kyc_cases` against the real vendor seam — and
   the chain tables return with the chain slice. Where a recreated shape
   matches the old guess, the guess was confirmed cheaply, not trusted
   blindly.
4. **Ripples land in the same PR**: the drift guard's pinned policy
   inventory shrinks to match (the pin is designed to change deliberately,
   never silently); B12/B14-era posture tests update; the modules/README
   ownership table updates. The demo script is untouched — beats 4–5 were
   never runnable.

## Consequences

- **Easier**: SPEC-0003's schema step starts from a blank page with full
  context, which is the point; the pins, posture tests, and diagrams tell
  the truth about what exists; ADR-0015 has fewer edges to constrain; the
  database stops carrying maintenance surface for features that do not
  exist.
- **Harder**: SPEC-0003 recreates roughly five tables — minutes of work on
  empty tables, and they return born-complete under the new rule; the
  migration history contains create-then-drop, which is honest, append-only
  provenance — 0000 is never rewritten.
