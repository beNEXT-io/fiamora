# ADR-0009 — Deferred, not rejected
**Status**: accepted · 2026-08-12

Deliberately deferred from the target architecture, with their triggers:

- D2 banking/client-money partner — trigger: phase 2 build start. Longest
  lead time; conversations begin before code does.
- D3 key custody layer (HSM vs MPC vendor; verify KMS ed25519 vs CloudHSM
  EdDSA) — trigger: first real custody key. Testnet env keys until then.
- D5 protobuf contracts — trigger: second consumer of any module interface.
- D6 venue mechanism (auctions vs quote board) — trigger: phase 3 scoping.
- D7 DSS vs partner — trigger: licensing decision ~Q1 2027.
- Ops console with SSO/roles — trigger: first non-founder operator.
- SQS/outbox, OpenTofu multi-env, OTel vendor — triggers per ADR-0002/0007.

When a trigger fires, write the ADR that un-defers it and update CLAUDE.md.
