# SPEC-0004 — The chain slice (domain spine, for CC to expand)

**Status**: spine · 2026-08-23 · founder-approved direction (rulings
confirmed 2026-08-23; R2 below still open); CC expands into full acceptance
criteria in Plan mode; founder approves the expanded spec before code — the
ADR-0012 → SPEC-0002 flow, repeated.
**Evidence basis**: `docs/spikes/SPIKE-0001-confidential-assets.md` — every
chain fact this spine relies on is measured there; this document cites, it
does not re-prove.
**Related**: ADR-0017 (chain service), ADR-0018 (three registers), ADR-0019
(custody), ADR-0020 (mediation) — born with this spine; ADR-0005 (verdicts),
ADR-0002/0003 (module boundaries and the Rust extraction), ADR-0010 (role
separation — the service gets its own database role), ADR-0014/0015 (tables
born complete), ADR-0009 (register entries at the end), SPEC-0003 (the
platform this joins).

## Problem

SPEC-0003 completed the platform's half of a securities transaction:
invitation, identity, verification, visibility, a verdict with its grounds,
an order, and a balanced ledger. The token itself is still a number in a
database. SPEC-0004 makes the token real: issued and settled on Polymesh as
a **confidential asset** — holdings and transfer amounts private on a public
chain, the platform serving as auditor and mediator — without disturbing the
money model that already works, and without the UI ever speaking to the
chain.

## The spine, in one paragraph

An operator **tokenizes** an asset: from the existing asset screen, with a
supply, and the chain wakes for the first time — DID onboarding, account
registration, `createAsset` under a **neutral on-chain code**, and the mint,
each extrinsic surfacing in a new **chain panel** on the asset detail with a
live subscan link as it confirms. Everything before that moment — sign-in,
tenancy, venue, entity — leaves the chain **silent**, and the silence is
part of the design (ADR-0019: the chain mirrors the domain, not the
session). An investor invites, verifies, and invests through flows that do
not change; an accepted order raises a **settlement**; the chain service
affirms as mediator **only against the persisted verdict** (ADR-0020),
drives the receiver claim, and the watcher walks the reconciliation state to
**settled** — the investor sees "tokens delivered" in plain words, the
operator sees the settlement's evidence chain, and the projection (ADR-0018)
now knows who holds what. A rejection drives the sender's revert so nothing
stays locked. The UI reads only our database, so every demo against subscan
is also an audit of the projection's fidelity.

## Rulings

| # | Ruling | Status |
|---|---|---|
| R1 | **Platform-first custody** — the platform derives and holds all chain keys (ADR-0019); managed-custody selection (Web3Auth-style / custodian / optional self-custody / combination) deferred to slice 2, counsel-gated | **Confirmed** by founder, 2026-08-23 |
| R2 | **Unknown-counterparty mediation** — default-refuse legs whose parties hold no required standing; every Fiamora rejection is followed by the platform driving the sender's revert (ADR-0020 §4) | **Proposed** — one-word confirm requested |
| — | Inherited from 2026-08-21: confidential assets from the outset (gated — see register); per-tenant KYC standing retained; and from the spike: on-chain `decimals = 0` (token counts) | Standing |

## Language

- **Tokenization** — the operator act that gives an existing domain asset a
  chain counterpart. A domain event, deliberately chosen; never a side
  effect of login, tenancy, or drafting.
- **The burst** — tokenization's extrinsic sequence: DID (first time),
  `registerAccounts`, `createAsset`, `mintAsset`. The walkthrough's watchable
  moment.
- **Chain asset** — the pairing of a domain asset with its on-chain `u32`
  asset id, neutral code, and supply. One domain asset has at most one.
- **Confidential account** — an ElGamal account (32-byte public key) holding
  chain assets; platform-derived (ADR-0019), pseudonymous on chain.
- **Settlement** — the chain-side counterpart of an accepted order's token
  leg. Domain states: `pending → settled | rejected → reverted`, mapped from
  the chain's four-state machine (below).
- **Projection** — the register of holdings (ADR-0018), watcher-written.
- **Vantage** — what one key can decrypt at one settlement state. The
  mediator vantage is the verdict engine's settlement-time input.

## Architecture (ADR-0017/0018 applied)

The Rust sidecar (`services/chain`) is the only chain-talker and the only
key-holder: prover + replica + submitter + watcher, version preflight when
upstream ships version storage. The app's `chain` TS module is the seam.

**Seam contract, spine-level** (CC expands the exact shapes):

- Commands are **idempotent on domain references** — `tokenize(assetRef,
  supply)`, `provisionInvestorAccount(participationRef)`,
  `settle(orderRef)`, `mediate(settlementRef, verdictRef)` — repeats
  converge, exactly as `submitOrder` dedupe heals.
- All chain work is **asynchronous** (Postgres job table first, ADR-0002's
  own ordering). No app request blocks on chain I/O; the UI renders whatever
  reconciliation state the watcher has written, and says so honestly.
- **Amounts cross the seam as integers or strings, never floats** — the
  reference UI's `parseFloat` send path is the counter-exhibit, cited in the
  spike report. Token quantities are `u64` counts (`decimals = 0`).
- The watcher is the **only** writer of chain-derived rows. The service gets
  its **own database role** (ADR-0010's discipline: grants only on the chain
  and projection tables; the expansion decides the exact posture).

**Returning-table sketch** (born complete — ADR-0014/0015 discipline; CC
proposes exact shapes in Plan mode): `chain_assets` (domain asset ↔ chain
id, code, supply, burst evidence), `chain_accounts` (owner ↔ account public
key, registered_at), `chain_settlements` (order ↔ settlement ref, domain
state, per-leg affirmation detail, extrinsic hashes), a holdings projection
table (append-only), and the job/outbox table. Chain facts are global;
their rows are tenant-scoped domain mirrors — RLS applies as everywhere.

## Settlement doctrine

The chain's own machine has four states and two ends:
`Pending → Executed → Finalized` and `Pending → Rejected → Finalized`.
**`Executed` does not mean the asset moved** — it means every affirmation is
in; the receiver must still claim (`receiverClaim`) and the sender's counter
must update before `Finalized`. **The platform drives the claim** — investors
never perform chain actions.

| Fiamora state | Chain condition |
|---|---|
| pending | `Pending`, and `Executed` before the claim completes |
| settled | `Finalized` after `ReceiverClaimed` |
| rejected | `Rejected` — cleanup owed |
| reverted | sender's revert affirmation driven, settlement finalized |

- **A refusal that leaves a balance locked is not a refusal**: rejection
  encumbers the sender until the revert lands, and driving it is the
  platform's obligation (ADR-0020), tracked as a state, not a hope.
- **Proofs are perishable**: curve-tree roots expire (24 h asset / 48 h
  account, updates ≥ 10 min apart). Proofs are generated **at** submission;
  a queued proof is a proof that will fail; retry is rebuild-and-resubmit,
  idempotent on the domain reference.
- The authoritative signal is `SettlementStatusUpdated` plus leg-level
  affirmation events, consumed by the watcher.

**Named assumptions** — stated here so the spec cannot smuggle them:

- **A1**: the refusal arc releases the sender's encumbrance exactly as the
  protocol documents (reject → revert → released). Answered from docs and
  the team, **not yet exercised**.
- **A2**: the per-state decrypt vantage table (what sender / receiver /
  mediator-auditor can each read at each state) matches the report's
  reading of the protocol.

Both are discharged by tracer **milestone 2**, whose deliverables include
the measured vantage table and the captured refusal arc, filed beside the
spike report. Any expanded-spec claim that depends on A1/A2 cites them.

## Provisioning (ADR-0019 §4, applied)

The chain mirrors the domain, not the session. Platform mediator/auditor
key: once ever, by ceremony, before the first non-throwaway asset. Issuer
DID + accounts + registration: at tokenization. Investor account: at first
settlement-bound allocation. Sign-in, tenancy, venues, entities, drafts,
invitations, verification: **chain-silent**, and the walkthrough asserts
the silence as a negative observation.

## Doctrines the expansion must carry

- **Decimals**: on-chain `decimals = 0`; chain amounts are token counts.
  Decryption cost doubles per bit of amount past ~2³⁰ — the mediator pays
  for magnitude on every leg, forever. Never conflated with the ledger's
  currency registry (iron rule 1). The cost curve was measured at `main`;
  re-measure on the pinned rev before anything SLA-grade cites numbers.
- **Neutral on-chain naming**: everything in `createAsset` is public
  forever — name, symbol, decimals, key sets — and `AssetMinted` publishes
  amount and total supply. On-chain name/symbol are generated opaque codes
  (no tenant, instrument, or deal words); human names live in the venue.
  The expansion defines the code generator once.
- **Disclosure boundary, stated for reuse**: public — asset existence,
  code, supply, issuance amounts, key sets, activity timing; private —
  holdings, transfer amounts, party balances. Marketing language follows
  the boundary ("confidential holdings", never "private cap table"
  unqualified).
- **The verdict runs twice** (ADR-0020): order-time in-app, settlement-time
  as mediator; the sidecar receives verdict references, never policy.

## The chain panel (operator surface)

One panel on the asset detail, rule-12-scoped (operator sees everything;
the investor surface gains only plain-word settlement status and, with
milestone 2, a holdings line). Founder ruling: as much chain information as
appropriate, checkable against subscan. Contents:

- **Identity**: chain asset id, on-chain code, decimals, runtime
  specVersion, pinned DART rev — the version pair the compat doctrine
  watches.
- **The burst, as evidence**: each extrinsic (DID, registrations,
  `createAsset`, mint) with hash, block, timestamp, and subscan link,
  appearing as it confirms.
- **Supply, twice**: domain supply beside chain-read `totalSupply` — equal
  or it's a finding.
- **Keys and seats**: auditor/mediator configuration (truncated pseudonymous
  keys), the reserved second seat shown as free.
- **Replica honesty**: last synced block, root-match status, root age
  against the expiry windows — the staleness-fails-loud state, rendered.
- **Per settlement**: ref, domain state, per-leg affirmation detail, the
  mediator affirmation linked to **its verdict** (the evidence chain grows a
  chain leg), extrinsic links, and for rejections the revert's progress.
- **Service health**: watcher heartbeat, job queue depth.

The panel reads only our database. Subscan is the independent witness: if
they disagree, that is a finding — every demo doubles as an audit.

## Milestones

**M1 — the issuance walkthrough** (acceptance narrative): sign in, venue,
entity — subscan shows nothing, asserted; tokenize an asset with supply —
the burst lands, the chain panel fills link by link; import the asset's
observer keys at the hosted testnet UI and watch the minted balance
decrypt. Fresh master seed, fresh identities (spike identities are burned;
asset 3 is a read-only exhibit). Neutral code from the first asset.

**M2 — settlement, both endings**: invite → verify → invest (unchanged
flows, chain-silent); accepted order → settlement → verdict-gated mediator
affirmation → claim → settled → "tokens delivered"; then the refusal: a
disqualified counterpart → rejection → driven revert → reverted, nothing
left locked. Deliverables: the **vantage table** and the **refusal arc**
(A1/A2 discharged), the Q6 re-measure on the pinned rev, and the investor
holdings line. M2 is also beat-5-grade footage.

Both milestones land as ordinary PRs under the standing cadence — audit,
findings, rulings, build, report, clearance, merge.

## Testing posture

`pnpm chain` stays deterministic and network-free: the suite exercises the
seam against a **mock sidecar** (contract tests on the seam's shapes;
reconciliation walked by injected events). The live walkthrough is an
**explicit script** (`chain:walkthrough` or similar), testnet-only, never
part of the deterministic gate. The tracer's guards follow rule 15 —
mutation-tested in the PR that introduces them. Rigor: this slice is house
rigor, not spike-loose — iron on key material, the seam's money/token
boundary, and the projection.

## Version doctrine (carried from the spike, now normative)

Pin `polymesh-dart` by SHA to the deployed verifier's branch **with that
rev's patch block**; codegen metadata from the live node; upgrades are
deliberate PRs that re-run the walkthrough. When Polymesh PR #1964 lands,
the service gains the version preflight and the register entry closes.

## Register additions (ADR-0009)

1. **Real-issuance gates**: mainnet presence + completed security audit +
   version-stability window + counsel — preconditions to any non-testnet
   asset (founder ruling with the dual-hat disclosed in ADR-0019's record).
2. **Slice-2 custody selection** (Web3Auth-style / custodian / self-custody
   option / combination) — trigger: first real issuance.
3. **`curve-trees` licensing** — fork branch carries no LICENSE; unavoidable
   via the patch block; upstream question open.
4. **GPL distribution** — white-label/on-prem of the sidecar is a founder
   decision, not a default.
5. **Mediator/auditor mutability + lost-key scenario** — no update
   extrinsic today; upstream question open; until then the ceremony and
   seat-reservation doctrines carry the risk.
6. **`AssetUpdated` ghost** — event defined, no v8 extrinsic emits it;
   parked upstream.
7. **Ledger-scan recovery** — docs claim, unverified; upstream question.
8. **Q6 re-measure on the pinned rev** — before any SLA-grade claim
   — done at PR 10, `docs/gates/pr-10-decrypt-curve.md`.
9. **`derive_account_keys` adoption** — only after the upstream fix is
   confirmed on the deployed rev; never adapt to the reversed order.
10. **Version preflight** — activate when PR #1964 lands.
11. **Exchange-listing incompatibility** — confidential assets cannot list
    on venues that require readable registers; secondary trading is
    RFQ/windowed at the venue layer, a future SPEC; continuous CLOB/AMM is
    out.
12. **Supply-zone ceiling** — the A9 pattern applied to on-chain supply
    (`maxTotalSupply` = 2⁴⁸−1 is far past the decrypt-cost wall; our
    ceiling is a product choice the expansion sets).

## Out of scope

Mainnet and real value (gated), custody slice 2, browser-wallet
self-custody, secondary trading, the UI revamp (the chain panel rides the
existing test UI), Cognito/deploy, the KYC vendor adapter.

## What the tracer inherits from the spike

The verified proof→extrinsic path; the replica pattern with its
root-equality refusal; `HKDF → from_seed` with single-master restore
proven; testnet onboarding (one POST; a v8 DID carries zero CDD claims);
the version doctrine and build recipe; the report itself as the evidence
base. What died with the spike stays dead: its code, its identities, its
scaffolding.
