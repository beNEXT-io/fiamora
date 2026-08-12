# ADR-0006 — Polymesh testnet first, behind a chain-agnostic adapter
**Status**: accepted · 2026-08-12

The chain module exposes a chain-agnostic ChainAdapter interface; the only
implementation in 0a is PolymeshTestnetAdapter using the official TS SDK
with a testnet-only signing key from env. Rationale: Polymesh has the
first-class TS SDK (proven by the PCP analysis) and purpose-built securities
primitives; the adapter keeps the DSS-substrate option open (licensing
roadmap D1/D7). On-chain transfer restrictions are configured, not skipped —
PCP's paused-compliance finding is the anti-pattern.
