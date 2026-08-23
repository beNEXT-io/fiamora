# ADR-0018 — The chain is the finality oracle; the projection is the register of holdings

**Status**: accepted · 2026-08-23 · re-scopes the `chain` concern as ADR-0002
lists it and ADR-0006 imagined it — the module is a projection maintainer
with custody-grade durability duties, not a thin RPC wrapper
**Related**: SPIKE-0001 Q10(a) (the measured basis), ADR-0017 (the watcher
that writes the projection), ADR-0005 (the ledger doctrine this deliberately
mirrors), SPEC-0004 (the chain panel that renders it)

## Context

The confidential-assets pallet has **no balance storage item** — not
plaintext, not encrypted. Value exists on chain only as unlinkable 32-byte
curve-tree commitments plus a nullifier set; every transition burns a
nullifier and appends a freshly re-randomised commitment. You cannot
enumerate the holders of an asset or the assets of an account **even
holding every key**. The reference UI states outright that it cannot
rebuild its state from the chain.

So the naive frame — "the chain is the register of token holdings" — is
false here, and the falseness is a design input, not a disappointment.

## Decision

Three registers, each with one owner:

1. **The ledger is the register of MONEY** (ADR-0005) — untouched, and
   strengthened: since the chain refuses to be a readable register of
   anything, the join between money and tokens necessarily lives in Fiamora.
2. **The projection is the register of HOLDINGS**: an append-only,
   event-sourced record reconstructed from decrypted settlement legs and
   replayed transitions, written **only** by the chain service's watcher
   (ADR-0017). It is an iron money-path component and carries
   **custody-grade durability**: backed up, and the backup proven by
   restore — losing the projection loses the *knowledge* of who holds what,
   while the value itself sits safe but illegible on chain.
3. **The chain is the settlement-finality and integrity oracle**: it
   notarises transitions, enforces the mediator gate (ADR-0020), and
   provides the proof-of-integrity our records are reconciled against. It
   is written to, and witnessed — never treated as a queryable register.

The UI reads reconciliation and projection rows from Postgres, exclusively.
Displayed holdings follow the ledger's own display doctrine: recomputed
through the module's arithmetic, so the ceiling on reads stays tamper
evidence.

## Consequences

- Backup-and-restore of the projection tables is part of the tracer's
  definition of done, not an ops afterthought.
- The upstream docs claim registration randomness is PRF-derived and state
  is *"recoverable by ledger scanning"* — unverified, possibly unimplemented.
  Registered as an open question to the Confidential Assets team; if real,
  it downgrades projection loss from "knowledge gone" to "recovery
  procedure", which is worth knowing before mainnet.
- The chain panel (SPEC-0004) renders the projection beside live subscan
  links on purpose: every demo is also an audit — if the panel and the
  explorer ever disagree, that is a finding, not a display bug to hide.
