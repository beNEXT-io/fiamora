# ADR-0017 — The chain service: a stateful Rust sidecar

**Status**: accepted · 2026-08-23 · supersedes ADR-0006 (its TS-SDK,
chain-agnostic-adapter premise did not survive contact with the system —
SPIKE-0001) · consciously pre-fires ADR-0002's extraction trigger 1 and
fulfils ADR-0003's "Rust core later", for the chain concern only
**Related**: SPIKE-0001 report (`docs/spikes/SPIKE-0001-confidential-assets.md`
— the evidence this ADR cites without re-proving), ADR-0018 (what the
service's state *is*), ADR-0019 (whose keys it holds), ADR-0020 (what gates
its affirmations), ADR-0002 (the `chain` TS module remains, as the seam)

## Context

The architecture was decided by the system rather than by preference.
`polymesh-dart` does no chain I/O at all, and every extrinsic on the live
`ConfidentialAssets` pallet takes exactly one argument: a proof. So the
division of labour is fixed — something must make proofs and hold keys, and
something must submit them and read state back. The SCALE joint between the
two halves is verified byte-identical (the chain's types *are* the crate's
types), and the chain client the surveys feared was missing exists:
`polymesh-api` 3.14, Apache-2.0, confidential assets in its metadata.

Two further facts shape the service. The prover cannot build a membership
proof without the account and asset **curve trees**, which live on chain as
leaves — so a real prover keeps a synchronised replica and is therefore
**stateful**, not a stateless proof helper. And proof verification always
runs on-chain (host function in every node, runtime fallback), so nothing
about our design may assume a verifier can be absent.

ADR-0006's premises — official TS SDK, chain-agnostic `ChainAdapter`, one
signing key from env — do not hold for confidential assets: there is no TS
server path for CA proofs under our custody ruling (ADR-0019), and a prover
that must pin to a specific verifier build (see the version doctrine in
SPEC-0004) is the opposite of chain-agnostic. ADR-0006's *spirit* — Polymesh
first, testnet first, seam over vendor lock-in — survives in the seam.

## Decision

One Rust sidecar, `services/chain`, with four responsibilities:

1. **Prover** — `polymesh-dart`, pinned by SHA to the deployed verifier's
   version branch, **with that rev's `[patch.crates-io]` block** (the pin is
   the constellation, not the crate).
2. **Replica** — the curve trees, Postgres-backed, mechanically synchronised
   from chain state; it recomputes its root and compares it to the root the
   chain published, and **refuses to operate if they disagree**. This is the
   protocol-required, staleness-fails-loud replica — not the hand-maintained
   mirror rule 15 forbids.
3. **Submitter** — `polymesh-api`, metadata codegen'd from the live node.
   Proofs are generated **at** submission, never generated-then-queued
   (curve-tree roots expire); retry is rebuild-and-resubmit, idempotent on
   the domain reference.
4. **Watcher** — subscribes to events, writes reconciliation states and
   projection rows (ADR-0018) back to Postgres. The watcher is the only
   writer of chain-derived state.

Planned fifth, when Polymesh PR #1964 lands: a **version preflight** — read
the chain's DART version, refuse to prove on mismatch.

The app's `chain` TS module (ADR-0002) remains, as the **seam**: it owns the
reconciliation tables, exposes commands to the rest of the app, and calls
the sidecar. It never proves, never signs, never holds key material. No app
request ever blocks on chain I/O — chain work is asynchronous (job table
first, per ADR-0002's own ordering). Amounts cross the seam as integers or
strings, never floats.

## Consequences

- The sidecar is the **only** process that talks to the chain and the only
  holder of chain keys. Everything else reads Postgres.
- The GPL-3.0 boundary lives at the sidecar (`polymesh-dart` is GPL-3.0;
  obligation triggers on distribution, not network use). Running it
  ourselves is clean; shipping it to a white-label licensee is a registered
  founder decision, not an accident.
- One new deployable, accepted deliberately: ADR-0002's trigger 1 ("real
  custody keys → extract chain to Rust before real value") was always going
  to fire for this module; arriving as Rust from birth avoids building a TS
  throwaway first.
- The build recipe is part of the decision: pin the crate by SHA, copy that
  rev's patch block, and pin the metadata beside them. An upgrade is a
  deliberate PR that re-runs the acceptance walkthrough, never a floating
  branch.

## Amendments

### Replica backing is in-memory for the tracer — ruled 2026-08-24

Decision 2 above says the replica is **Postgres-backed**. For the tracer it is
**in memory**, rebuilt at startup, and that is a ruling rather than a shortcut.

**The replica is rederivable state.** Every leaf in it comes from chain storage,
so nothing is lost by losing it — a restart re-reads and rebuilds. Durability
buys a faster start, not a safer one.

**Its safety property is root equality, not persistence.** What makes a replica
trustworthy is that it recomputes its root and compares it to the root the chain
published, refusing to operate on disagreement (SPEC-0004 C44). A *persisted*
replica that skipped that check would be less safe than a memory one that
performs it — and persistence introduces a failure mode memory does not have: a
stored tree that is confidently wrong across restarts.

**Custody-grade durability stays with the PROJECTION, and that duty is
unchanged.** ADR-0018 makes the projection the register of holdings; it is the
thing that cannot be rederived from the chain alone, because it carries our own
interpretation of what we observed. Conflating the two duties — treating the
replica as if it carried the projection's obligation — is what this amendment
prevents.

Postgres backing moves to the register (ADR-0009) with its trigger, so it
returns when there is a reason rather than because decision 2 once said so.

*Recorded by SPEC-0004 PR 3, where the tracer's replica was built.*
