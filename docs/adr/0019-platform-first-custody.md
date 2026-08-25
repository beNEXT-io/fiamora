# ADR-0019 — Platform-first custody: two key classes, provisioned at first domain need

**Status**: accepted · 2026-08-23 · founder ruling confirmed 2026-08-23
("platform-first"); revises the browser-wallet-first sequencing of the
2026-08-21 ruling — recorded here, not erased: the earlier ruling predates the
spike's architecture findings
**Related**: ADR-0017 (the service that holds the keys), ADR-0020 (the
mediator key's role), SPIKE-0001 custody section and defect appendix,
ADR-0009 (slice-2 selection registered)

## Context

Everything the spike proved is **server-side proving**: the platform holds
the master secret, derives every account key, and builds every proof in the
chain service. Client-side proving — investor keys that never leave their
device, DART's WASM in the browser — is a **different architecture**, not a
configuration flag: it changes where keys live, what the platform can
decrypt, what a lost device costs, what the mediator can see, and it would
strand the proven prover for user flows while requiring its own spike.

The precedent agrees (PCP is platform-managed, via Web3Auth), and so does
the product: Fiamora's investors are private-markets investors, and the
investor surface is wallet-free by doctrine. The cost — custody weight — is
accepted and gated: counsel at first real issuance regardless of path.

Two facts from the spike bind the mechanics. A single master secret
restores every account (dropped per-account keys re-derived identically).
And the crate's own hierarchical path is defective on the deployed version:
`MasterSeed::derive_account_keys` returns its key pairs in reverse order —
confirmed upstream, 23 Aug.

## Decision

1. **The platform holds all chain key material initially.** Two classes,
   never conflated: **signing keys** (sr25519, submit extrinsics) and
   **ElGamal confidential-account keys** (hold assets, decrypt legs). Both
   live only in the chain service (ADR-0017).
2. **Derivation scheme**: `HKDF(master, label) → AccountKeys::from_seed`,
   which verifies on both upstream revisions. **Do not adopt**
   `derive_account_keys` until the upstream fix is confirmed on the deployed
   revision; **never adapt** to the reversed order — an adapter breaks
   silently the moment upstream fixes it. Which scheme becomes permanent is
   an explicit custody-slice decision once the fix ships.
3. **The platform's mediator/auditor encryption key is Tier-0 custody
   material from day one.** Seats are fixed at `create_asset` with no
   rotation and no recovery — a lost mediator key strands every asset it
   mediates, permanently. Therefore: provisioned by a deliberate key
   ceremony before the first non-throwaway asset, and the custody slice
   hardens **platform keys before user keys**.
4. **Provisioning happens at first domain need — the chain mirrors the
   domain, not the session.** Platform key: once ever. Issuer DID +
   confidential account + asset registration: at asset tokenization.
   Investor confidential account: at first settlement-bound allocation.
   Login and tenancy provisioning touch the chain **not at all** — a DID is
   a permanent global identity and a login is not a commitment; onboarding
   is rate-limited and auth must never block on chain liveness; there is
   nothing to see on chain at login anyway; and since HKDF derivation is
   free, instant, and deterministic, keys "exist" mathematically from day
   zero — only on-chain registration costs and can fail, so deferring loses
   nothing.
5. **Slice 2 — managed key custody** (trigger: first real issuance; counsel
   first): candidates are a Web3Auth-style threshold service (the PCP
   precedent), a third-party qualified custodian, an optional browser-wallet
   self-custody mode for clients who demand it, or a combination. The
   selection is deliberately deferred to the register (ADR-0009), one step
   at a time; the interface to key material is KMS-shaped from day one so
   the swap is an adapter, not a rewrite.

## Consequences

- **The production Tier-0 ceremony includes ON-CHAIN REGISTRATION of the
  platform account, not only key derivation.** *(Added 2026-08-25, from
  SPEC-0004 PR 4b.)* Deriving the mediator/auditor key is not enough for it to
  be usable: `create_asset` refuses to name a mediator that is not a registered
  confidential account. So the ceremony has a chain step, it must happen before
  the first asset names those seats, and — because seats are fixed at
  `create_asset` with no rotation — getting it wrong is answered by migration
  rather than by re-registering.


- Testnet tracer keys live in the service's `.env` (0600, gitignored by a
  root rule, never committed, treated as burned on exposure) — acceptable
  **only** because they are throwaway testnet material behind the KMS-shaped
  interface.
- Every `create_asset` reserves the second auditor/mediator seat (regulator
  / bring-your-own-auditor) — one key serves Fiamora's both roles at the
  cost of one slot, measured on asset 3.
- Investor holdings render from the platform's decrypt vantage — no wallet
  UX anywhere on the investor surface.
- A future self-custody option is a new architecture decision with its own
  spike (client-side proving), never a toggle.
