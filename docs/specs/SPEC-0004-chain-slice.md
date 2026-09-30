# SPEC-0004 — The chain slice: tokenization, settlement, and the register of holdings

**Status**: expanded from the approved spine, 2026-08-23 · **accepted; M2
complete 26 September 2026** · the record is `SPEC-0004-closeout.md`
**Spine**: `SPEC-0004-chain-slice-spine.md` (founder-approved direction; left
unedited — it is history, and the ADRs are the decision record)
**Evidence basis**: `docs/spikes/SPIKE-0001-confidential-assets.md`. Every chain
fact below is measured there; this document **cites, it does not re-prove**.
**Related**: ADR-0017 (the sidecar), ADR-0018 (three registers), ADR-0019
(custody), ADR-0020 (mediation), ADR-0005 (verdicts), ADR-0009 (register),
ADR-0010 (role separation), ADR-0014/0015 (tables born complete), ADR-0002/0003
(module boundaries and the Rust extraction), SPEC-0003 (the platform this joins).

## Rulings carried in

| # | Ruling | Source |
|---|---|---|
| R1 | Platform-first custody; the platform derives and holds all chain keys | Founder, 2026-08-23 (ADR-0019) |
| R2 | **Unknown-counterparty mediation: default-refuse.** Settlements involving counterparties without the required standing are refused, and the platform drives the sender's revert after **every** Fiamora rejection | **Founder, 2026-08-23** (ADR-0020 §4) |
| R3 | **Supply ceiling: 100,000,000 tokens per asset** | Founder, 2026-08-23 |
| — | Confidential assets from the outset (gated); per-tenant KYC standing retained; on-chain `decimals = 0` | Standing |

R2 is ruled, so this document specifies the behaviour outright. There is no
either-answer structure anywhere below.

## Named assumptions, still live

Two claims rest on documentation and the upstream team rather than on our own
measurement. They are cited **by name** at every criterion that relies on them,
and both are discharged by **M2**.

- **A1** — the refusal arc releases the sender's encumbrance exactly as the
  protocol documents (reject → revert → released).
  *Discharged* — PR 10, Sitting Seven on `9e60ac5` (17–18 September 2026): the refusal arc on S4, record 3.1–3.8 — R1′ (763, 1) before the reject, R2′ (763, 1) after it, R3′ (900, 0) after the revert, every act final; `docs/gates/pr-10-vantage-table.md`, "The refusal arc's readings".
- **A2** — the per-state decrypt vantage table matches the report's reading of
  the protocol.
  *Discharged* — PR 10, Sitting Seven on `9e60ac5` (17–18 September 2026): `docs/gates/pr-10-vantage-table.md`.

Until M2 files the measured table and the captured arc beside the spike report,
**no criterion may treat A1 or A2 as established**, and none below does.

---

## Problem

SPEC-0003 completed the platform's half of a securities transaction. The token
is still a number in a database. This slice makes it real — issued and settled
on Polymesh as a confidential asset, holdings and transfer amounts private on a
public chain, the platform serving as auditor and mediator — without disturbing
the money model, and **without the UI ever speaking to the chain**.

## Architecture

One Rust sidecar (`services/chain`, ADR-0017) is the only chain-talker and the
only key-holder: prover, replica, submitter, watcher. The app's `chain` TS
module is the **seam** — it owns the reconciliation tables, exposes commands,
and calls the sidecar. It never proves, never signs, never holds key material.

### The GPL process boundary

`polymesh-dart` is GPL-3.0, and linking it makes the linking work GPL-3.0. The
obligation triggers on **distribution**, not on network use.

**The boundary is a process boundary, and it is drawn deliberately.** All GPL
code lives inside the sidecar, a separate binary and a separate deployable. The
app, the seam and everything under `apps/web` link none of it and communicate
only over a wire protocol. Running the sidecar ourselves is clean. **Shipping it
to a white-label licensee or an on-prem tenant is a distribution event** and a
registered founder decision (ADR-0009 item 4), never a default.

The sidecar lives in this repository for the tracer, with the boundary
documented at its directory root. Same-repo is a convenience of development, not
a merging of the works: the boundary is the process, and it stays legible
whichever repository the source sits in. Should distribution ever be chosen, the
question is about the sidecar alone.

---

## Doctrines this slice establishes

### The supply ceiling — 100,000,000 tokens per asset

**This is the ceiling's only home.** Everywhere else refers here.

`createAsset` takes a supply; the pallet's own `maxTotalSupply` is 2⁴⁸−1, which
is far past the point where the platform's own costs become unreasonable. Our
ceiling is a **product choice**, not a protocol limit, and it comes from a
measured curve.

Leg decryption cost is **flat at ~1 ms up to 10⁸** and then doubles with every
bit of the amount: 0.22 s at 10¹², 1.9 s at 10¹³, 6.8 s at 2⁴⁵ where the
benchmark halts itself. The cost is √n in the amount, because recovering the
scalar is a discrete-log search.

Fiamora decrypts **every leg**, as both auditor and mediator. So the amount's
magnitude is a platform cost paid on every settlement, forever. With
`decimals = 0`, on-chain amounts are token counts, and **no leg can exceed the
asset's supply** — so a supply ceiling is a bound on the worst leg the platform
will ever have to decrypt.

**100,000,000 keeps every possible leg inside the flat zone.** A tokenization
request above it is refused with a typed error (`SupplyAboveCeiling`), naming
the ceiling and the reason.

**M2 re-measure rider**: the curve above was measured at the `main` revision
before the re-pin to `dart-v0.1.0`. The shape of the curve is the finding and
will not have changed, but the numbers are **measured-at-main**. M2 re-measures
on the pinned rev (ADR-0009 item 8). If the flat zone's edge moves materially,
the ceiling is revisited as a founder ruling — it is not silently adjusted.

*Re-measured* — PR 10, 16 September 2026: `docs/gates/pr-10-decrypt-curve.md`.
The flat zone's edge is 2·10⁸ under release and 10⁸ under debug, by the rule
the r1 ruling set (the largest measured amount whose median is within 2× of
the median at 10²), both at or above the `main` measurement's 10⁸. The
ceiling stands — ruled at G0, 15 September 2026.

### `decimals = 0` — chain amounts are token counts

On-chain `decimals` is **0**. Chain amounts are counts of whole tokens; money
lives in the ledger. This is a decryption-cost choice, and it is **never**
conflated with the ledger's currency registry (iron rule 1). Fractionalisation
of a particular instrument is a deliberate per-instrument decision made against
the cost curve above, and it is out of scope here.

### Neutral on-chain naming, and the deterministic generator

Everything in `createAsset` is public forever — name, symbol, decimals, and the
full auditor/mediator key sets — and `AssetMinted` publishes amount and total
supply. Only holdings and transfers are private.

**The u32 is the identity.** The chain asset id is the only identifier the
protocol cares about; the on-chain name and symbol are labels, and this slice
treats them as **opaque codes with no semantic load**. Nothing reads them back
to decide anything.

The generator is defined **once** and reused:

- **Input**: the `chain_assets` row's own stable id (a UUID minted when the row
  is created, before any chain contact), plus a deployment-scoped secret salt.
- **Function**: `code = BASE32(HMAC-SHA256(salt, chain_asset_stable_id))[0..n]`,
  upper-cased, alphabet restricted to the symbol-safe set.
- **Properties**: deterministic (a resumed burst regenerates the same code),
  collision-checkable before submission, and **not invertible without the salt**
  — a public code reveals nothing about tenant, instrument, or deal.
- **Name and symbol** are both derived from the same code, respecting each
  field's own length limit. Human names live in the venue, never on chain.

Determinism off the **stable row id** rather than the domain asset id is
deliberate: it keeps the generator independent of domain identifiers that might
themselves carry meaning, and it means the code exists before the first
extrinsic, so a half-finished burst resumes with the same code rather than
minting a second one.

### The closed-holder invariant

**The holder set is closed under the gate.** Walk it:

- Fiamora is the **sole mediator of every asset from its birth** — the seat is
  set at `createAsset` and cannot be changed (no update extrinsic).
- Every settlement of that asset requires the mediator's signature to complete.
- R2 **default-refuses** any leg whose parties do not resolve to participations
  with the required standing.

Therefore **no non-participant can ever acquire a balance on one of our
assets**. Every sender who holds anything to encumber is a participant whose
keys we hold under R1 — **lapsed participants included**, since standing can
lapse but the keys we derived do not disappear.

The invariant is what makes C40's obligation executable rather than aspirational:
it is not that we promise to revert for everyone, it is that the gate has already
guaranteed everyone with a balance is someone we can revert for. It rests on the
seats being immutable (ADR-0019 §3) — if mediator mutability ever ships
(ADR-0009 item 5), this invariant is re-derived, not assumed.

### The disclosure boundary, stated once for reuse

**Public**: asset existence, code, supply, issuance amounts, key sets, activity
timing. **Private**: holdings, transfer amounts, party balances.

Marketing and UI language follow the boundary. "Confidential holdings" is
accurate; "private cap table", unqualified, is not — issuance is public.

---

## Acceptance criteria

Sixty criteria, each individually testable and each tracing to a spine section
or an ADR. Prefix **C** to avoid collision with SPEC-0003's B-series.

### Silence before commitment (ADR-0019 §4)

- **C1 — The chain is silent before tokenization.** Sign-in, tenant
  provisioning, marketplace creation, legal-entity creation, asset drafting,
  invitation, redemption and verification emit **zero** extrinsics and create
  zero chain rows. Asserted as a **negative observation** in the walkthrough
  (subscan shows nothing for the platform's signers across the whole
  pre-tokenization sequence) and as a test: driving SPEC-0003's flows end to end
  against a mock sidecar records **no** command calls.
- **C2 — Auth never blocks on chain liveness.** With the sidecar stopped and the
  node unreachable, every SPEC-0003 flow completes normally. Proven by running
  the existing suite with the mock sidecar configured to fail every call: the
  suite stays green, because nothing in those paths calls it.

### Custody and provisioning (ADR-0019)

- **C3 — Two key classes, never conflated.** sr25519 **signing** keys (submit
  extrinsics, pay fees) and ElGamal **confidential-account** keys (hold assets,
  decrypt legs) are separate types in the sidecar, stored separately, and never
  interchangeable in any function signature. A test asserts the two key types
  cannot be passed to each other's constructors.
- **C4 — The Tier-0 platform key is provisioned once, by ceremony, from its own
  root.** The mediator/auditor encryption key is created before the first
  non-throwaway asset and **never** derived from the same root as user account
  keys. Rationale: seats are fixed at `create_asset` with no rotation and no
  recovery, so compromise response is *migration*, and separate roots bound what
  one breach forces you to migrate. For the tracer's testnet identities a single
  master is permitted and **marked testnet-only** in the service's own
  configuration; production provisioning is a ceremony, out of scope here and
  registered.
- **C5 — Derivation is `HKDF(master, label) → AccountKeys::from_seed`.** The
  scheme verified on both upstream revisions. `MasterSeed::derive_account_keys`
  is **not adopted** — it returns its key pairs in reverse order on the deployed
  version (confirmed upstream 23 Aug) — and the reversed order is **never**
  adapted to, because an adapter breaks silently the moment upstream fixes it.
  Adoption of a fixed upstream path is a register item (ADR-0009 item 9).
- **C6a — Mediator and auditor keys must be REGISTERED confidential accounts
  before `create_asset` names them.** *Added by PR 4b (2026-08-25), paid for on
  chain.* The first burst registered only the issuer's account and `create_asset`
  refused with `Confidential account hasn't been registered yet` — because the
  platform key is named as mediator and auditor on the asset, and the pallet
  requires a mediator to be a registered confidential account. **A key that only
  ever appears in someone else's key set still has to exist.** Both registrations
  travel in one `AccountRegistrationProof`, which takes a slice — so it stays one
  extrinsic and one fee.
- **C6 — Issuer chain identity is provisioned at tokenization.** The issuer's
  DID (first time only), confidential account registration, and the asset's
  registration happen as part of the tokenize act — not at sign-in, not at
  entity creation.
- **C7 — Investor accounts are provisioned per participation, at first
  settlement-bound allocation.** Granularity is **per-participation**: one
  confidential account per `(tenant, marketplace, user)` participation, created
  when that participation's first order is accepted. The benefit is honestly
  bounded — registration events link accounts to DIDs and chain identity is
  singular (report Q10(c)) — so this buys **blast-radius containment and clean
  domain mirroring, not anonymity**, and the spec says so rather than implying
  more.
- **C8 — Key material never leaves the sidecar.** The seam, the app and the UI
  hold no key bytes. A source scan asserts no key-shaped type or field crosses
  into `apps/web`. The sidecar's interface to key material is KMS-shaped from
  day one so the custody-slice swap is an adapter, not a rewrite.

### Tokenization and the burst

- **C9 — Tokenize is an operator act carrying a supply.** Initiated from the
  existing asset detail screen by an operator with the tenant's authority. It is
  never a side effect of any other flow, and there is no code path that
  tokenizes implicitly.
- **C10 — The burst is idempotent on the domain asset reference.** `tokenize`
  called twice converges on one chain asset. A burst interrupted after any
  extrinsic **resumes** from the next step rather than restarting: the
  `chain_assets` row and its generated code exist before the first extrinsic, so
  resumption reuses both.
- **C11 — One domain asset has at most one chain asset.** Enforced by a unique
  constraint on `chain_assets.asset_id`, not by convention. The mutation:
  attempt a second row for the same asset inside a rolled-back transaction —
  the constraint refuses, and the attempt leaves **zero** rows (workflow rule
  10).
- **C12 — The neutral code is generated once, deterministically.** Per the
  generator defined above. Tests: the same stable id yields the same code; two
  stable ids do not collide across a large sample; the code contains no
  substring of the tenant, entity, asset or venue names; and a code cannot be
  inverted to its stable id without the salt.
- **C13 — `decimals = 0`, and supply is refused above the ceiling.** Every
  `createAsset` sends `decimals = 0`. A tokenization requesting more than
  **100,000,000** tokens is refused with `SupplyAboveCeiling`, naming the
  ceiling. See the ceiling doctrine above for the rationale and the M2
  re-measure rider.
- **C14 — Each extrinsic's evidence is captured as it confirms.** For every step
  of the burst: extrinsic hash, block number, block hash, timestamp, and the
  events matched. Written by the watcher as each confirms, into
  **`chain_evidence`**, so the panel fills link by link rather than all at once.

  *Amended by PR 4b (2026-08-25), and the original table shapes were incomplete
  against this criterion.* PR 4b was the first code to actually capture evidence
  and found there was nowhere to put it: across the seven tables PR 1 built —
  exactly as the shapes below specified — the only evidence-shaped columns were
  the two `registration_extrinsic` fields and the projection's block number.
  `create_asset`'s extrinsic, **every block hash**, and the matched events had no
  home at all. The block hash is the one that matters most in practice, because
  it is what a subscan link is built from and "fills link by link" is this
  criterion's stated purpose. **The criteria and the shapes disagreed, and the
  shapes lost** (issue #104).

### Tables (ADR-0014/0015, ADR-0010)

- **C15 — `chain_assets` is born complete**, with its RLS policy, its grants and
  its constraints in the same migration that creates it.
- **C16 — `chain_issuer_accounts` and `chain_investor_accounts` are born
  complete.** **Two tables, deliberately** (CP1 ruling): the issuer account is
  anchored to the **legal entity**, the investor account to the
  **participation**. Their common columns are **nominally identical** — same
  names, same types, same constraints — so the shapes read as one concept
  wearing two anchors. **There is no union view.** A caller that wants both asks
  both, which keeps every foreign key composite and same-tenant with no nullable
  arms (ADR-0015) and makes the two lifecycles legible.
- **C17 — `chain_settlements` is born complete.**
- **C18 — `chain_settlement_legs` is born complete.** Legs are a separate table
  keyed on `(settlement_ref, leg_id)` because the chain permits up to ten and a
  one-leg assumption baked into column shapes would have to be migrated out
  later. See C33 for the domain constraint that keeps this slice single-leg.
- **C19 — The holdings projection is append-only.** `chain_holdings_events` is
  INSERT-only by grant, exactly as `events` and `verdicts` are (iron rule 3).
  Current holdings are a **derived read** over the event stream, never an
  updated row. Corrections are new compensating events.
  *Exercised* — PR 11, Sitting Eight (record 5.5, 5.6): on the restored copy the projection was emptied and re-derived from the harvest alone in 993 passes (`holdings : 2 row(s) written, 0 refused (already present)` under each of the three claim passes), then the same walk with the projection kept refused every row (`holdings : 0 row(s) written, 2 refused (already present)` ×3 — the unique index of 0038, `on conflict … do nothing`); `docs/gates/pr-11-sitting-8-record.md`; the closeout `docs/specs/SPEC-0004-closeout.md`.
- **C20 — `chain_jobs` is born complete**, carrying attempt history rather than
  a single mutable status.
- **C21 — The chain service has its own database role, and the grant matrix is
  ruled.** Following ADR-0010, and settled rather than inferred:
  - The **owner role owns** the tables (migrations run as owner, as everywhere).
  - **`fiamora_app` gets SELECT** on the projection and the reconciliation
    tables — it renders the panel and the investor holdings line — **plus
    INSERT on `chain_jobs`, and nothing more**.

    *Amended by PR 2 (2026-08-24), and the original wording was wrong.* This
    clause first read "and nothing more" with no exception, and PR 1 applied it
    uniformly to all seven tables — at which point C25's "every command enqueues
    a job" became impossible: the seam's INSERT failed on privilege. The
    exception is `chain_jobs` because `chain_jobs` is the **outbox**, and the
    rows in it are app-authored **intent** rather than chain-derived facts. That
    is exactly why it belongs to neither category this clause names. The outbox
    pattern's whole value is that the producer records intent durably in its own
    transaction, and "tokenize succeeds with the sidecar dead" is that pattern's
    acceptance test. **INSERT alone**: `queued → running → done | failed` is
    UPDATE and remains the service's, so C23 is untouched, and DELETE is granted
    to nobody.
  - **The chain service role gets INSERT**, plus **UPDATE only on
    non-append-only reconciliation rows**. It holds no UPDATE on
    `chain_holdings_events` (append-only, C19) and **no grant at all** on
    SPEC-0003's tables.

  The matrix is pinned by a drift guard that reads `information_schema` — the
  live catalogue, not a written list (iron rule 15).
- **C22 — RLS on every new table.** Chain facts are global; their rows are
  tenant-scoped domain mirrors, so `ENABLE` **and** `FORCE` row level security
  on every one, each with a policy keyed on its own tenant column and comparing
  against `nullif(current_setting('app.tenant_id', true), '')::uuid`.
- **C23 — The watcher is the only writer of chain-derived rows.** Enforced by
  grant: `fiamora_app` holds no UPDATE on chain-derived columns, and the drift
  guard in C21 asserts it. The mutation: grant the app role UPDATE inside a
  rolled-back transaction and watch the guard go red.

### The seam (ADR-0017)

- **C24 — Commands are idempotent on domain references.** `tokenize(assetRef,
  supply)`, `provisionInvestorAccount(participationRef)`, `settle(orderRef)`,
  `mediate(settlementRef, verdictRef)`. The domain reference **is** the
  idempotency key — there is no caller-supplied key to get wrong — so a repeat
  is structurally the same command and converges, the `submitOrder` posture.
- **C25 — No app request blocks on chain I/O.** Every command enqueues a job and
  returns a job reference. The UI renders whatever reconciliation state the
  watcher has written and says so honestly ("submitting", "confirming",
  "settled"), never a spinner waiting on a node.
- **C26 — Amounts cross the seam as integers or strings, never floats.** Token
  quantities are `u64` counts. A source scan over the seam asserts no
  `parseFloat`, no `Number(` on an amount, and no float type in any command or
  response shape. The reference UI's `toSmallestUnit()` — `parseFloat` then
  `Math.floor(amount * 10 ** decimals)` — is the counter-exhibit, cited in the
  spike report and **not ported**.
- **C27 — The error taxonomy is typed, and faults are not refusals.** A **domain
  refusal** is a typed answer the operator should see and act on
  (`UnknownAsset`, `AlreadyTokenized`, `SupplyAboveCeiling`, `NoVerdict`,
  `CounterpartyWithoutStanding`, `MultiLegNotSupported`). A **fault** is the
  system failing to answer (sidecar unavailable, replica stale, version
  mismatch, node unreachable) and carries a **sentinel** marking it as such. The
  UI never renders a fault as a domain "no", and a test asserts every fault
  variant carries the sentinel.
- **C28 — The seam holds no policy.** It passes verdict references and never
  answers an eligibility question. A source scan asserts the seam imports
  nothing from `compliance` beyond types.

### The job model and perishability

- **C29 — Proofs are generated at submission, never queued.** The job stores the
  *intent* (kind plus domain reference), never a built proof. The proof is
  constructed inside the submission attempt, immediately before the extrinsic
  goes out, because curve-tree roots expire and a queued proof is a proof that
  will fail.
- **C30 — Retry is rebuild-and-resubmit, and never double-submits.** Each
  attempt is recorded with its outcome. Idempotency on the domain reference
  means a retry after an ambiguous failure converges rather than duplicating: a
  retry first reads chain state for the expected effect and adopts it if
  present.
- **C31 — Perishability windows are respected and observable.** The service
  tracks the age of the account and asset roots against their windows (24 h
  asset, 48 h account, updates at least 10 minutes apart) and **refuses to
  submit** a proof built against a root that has expired or will expire before
  submission, rather than discovering it in a dispatch error. Root age is a
  rendered field (C48).

### Settlement and mediation (ADR-0020; R2 ruled)

- **C32 — An accepted order raises exactly one settlement**, idempotent on the
  order reference.
- **C33 — This slice's domain is single-leg, on a plural schema.** Every
  settlement Fiamora creates has exactly one leg: issuer → investor. A request
  that would create more is refused with `MultiLegNotSupported`. The schema
  (C18) models legs plurally so the future swap is a domain change rather than a
  migration; the **constraint is in the domain, not in the column shapes**.
- **C34 — The mediator affirms only against a persisted verdict [A2].** No verdict
  row → no signature, structurally: the submitter takes a `verdictRef` and
  reads it, and there is no code path that constructs a mediator affirmation
  without one. The mutation: remove the verdict row and watch the affirmation
  refuse. **Cites A2**: the mediator judges only what it can decrypt, so the
  verdict's settlement-time inputs are bounded by the vantage table C53 measures.
- **C35 — The settlement-time verdict is persisted like any other.** Same
  engine, same shape, same append-only table, linked to the settlement — the
  verdict runs twice (ADR-0020 §1), and the second run is evidence in exactly
  the way the first is.

  **Amended per ruling 31 (2026-08-30).** "Same shape" held for our own
  settlements and could not hold for a stranger's. Three things in `verdicts`
  made the refusal of an external settlement unwritable: `subject_id` was NOT
  NULL with an FK to `users` (two strangers give no user of ours to name); no
  settlement-time action existed; and the version CHECK was a biconditional, so
  a non-GRANT action HAD to carry a ruleset version — and versions are pinned
  per offering, while an external settlement has none.

  The letter is **`REFUSE_SETTLEMENT`**, its own family: not dressed as a
  `GRANT_`, and never in `RULESET_JUDGED_ACTIONS`. Its whole semantics live in
  DDL (migration 0043) — **no defendant, no rulebook, never yes**:

  | CHECK | Rule |
  |---|---|
  | `verdicts_settlement_refusal_has_no_subject` | `(action = 'REFUSE_SETTLEMENT') = (subject_id IS NULL)` |
  | `verdicts_unjudged_has_no_ruleset` | the versionless family, grants by prefix and this letter by name |
  | `verdicts_settlement_refusal_never_allows` | `action <> 'REFUSE_SETTLEMENT' OR allowed = false` |

  The subject guarantee **moved rather than weakened**: the column could only
  refuse a missing subject, while the biconditional also refuses a refusal that
  NAMES one. The refusal judges the SETTLEMENT, never a person — a custodied
  investor on a leg of a stranger's settlement is not accused of anything, and
  the parties stay recoverable through the legs. `verdicts_grant_has_no_ruleset`
  was renamed with the widening; its old name described a narrower rule than it
  enforced.
- **C36 — Counterparties without standing are refused by default (R2) [A2].** The
  mediator affirms a leg only when **both** parties resolve to participations
  holding the required standing under the asset's tenant. A leg whose
  counterparty is a stranger — someone who found the asset on chain and has no
  Fiamora participation — is refused with `CounterpartyWithoutStanding`, and the
  refusal is itself a persisted verdict with its grounds. **Cites A2**: resolving
  a leg's parties depends on what the mediator vantage exposes at affirmation
  time, which C53 measures.

  **Amended per ruling 31 (2026-08-30) — one code became three, and the
  difference is load-bearing.** This criterion named a single
  `CounterpartyWithoutStanding`. As built, `refuseIngestedSettlement` records
  one of:

  - `LEGS_NOT_YET_INGESTED` — the ingest has not filled the legs, so who is on
    them is not known. Refusing this as though it carried strangers would say
    something untrue about parties nobody examined.
  - `UNKNOWN_COUNTERPARTY` — a party does not resolve to an account we
    provisioned. R2's own case.
  - `NO_APPROVAL_PATH_FOR_EXTERNAL_SETTLEMENTS` — every party is ours, and it is
    STILL refused. This is what makes the default a **posture** and not a
    filter, and it is recorded separately so these rows are findable the day an
    approve path is chartered.

  **Standing is not what is checked.** `allPartiesKnown` asks whether a party
  resolves to an account WE PROVISIONED; whether it has standing is
  `compliance`'s question, and `chain` holding it would breach C28. The refusal
  is authored on the administrative path the grants use — `evaluate()` is never
  called and `EvaluationContext` is untouched, because no ruleset judges this.
- **C36a — External settlements get the full R2 path, and are rejected
  explicitly.** Mediator scope is per-asset and **global**: anyone holding one of
  our assets can raise a settlement our key gates. The watcher therefore
  **follows the asset, not our own orders** — whoever raised it.

  **Amended per ruling 24.** This criterion previously said the watcher follows
  every `SettlementCreated` "touching one of our chain asset ids". *There is no
  such field.* `SettlementCreated` carries `settlement_ref`, `memo`,
  `asset_root_block` and `legs: BoundedVec<LegEncrypted>` — no asset id and no
  DID — and `SettlementLegs` storage returns `Option<LegEncrypted>`, also with no
  asset id. The absence is not an oversight in the pallet; it *is* the privacy
  the platform sells. A filter on a cleartext asset id was never available to
  anyone, us included.

  The watcher therefore recognises settlements **by what it holds**, in two tiers:

  1. **Ours by reference.** Every settlement we originate has its
     `settlement_ref` in `chain_settlements` before the extrinsic exists (C32's
     row-before-submit). A ref that matches is ours by origin — O(1), no
     cryptography, and it catches the adopted and the acknowledgement-lost alike.
  2. **External by key.** An unmatched ref gets one trial decryption per leg with
     our seat key: `key_index` passed **explicitly** (we know our seat; never
     scan someone else's key set) and `max_asset_id` read from our own catalogue
     at scan time, because a limit read beats a limit believed. It decrypts → an
     external settlement in one of our assets, and this criterion's R2 path owns
     it. It does not → foreign traffic, dropped **unrecorded**: other people's
     settlements are not ours to archive.

  Tier 2 is sound because a leg in our asset **cannot be constructed without
  encrypting to our seat**. The asset curve tree's leaf commits the asset id
  *together with* its registered key set (`AssetState::commitment() =
  keys.commitment(asset_id)`), so a membership proof binds the leg's encryption
  to that asset's registered auditors and mediators; revealed-asset legs are
  bound directly, the pallet loading `Keys::<T>::get(asset_id)` into the
  verifier. Source-verified against the deployed testnet branch
  (`spec_version 8_001_000`): `pallets/confidential-assets/src/lib.rs:1975-1988`,
  and `polymesh-dart@bbfb31e src/bp/asset.rs:228-230`, `src/bp/leg.rs:971-1005`.
  Witnessed live at Sitting Five, Part 4, 12 September 2026 — two strangers'
  settlements in asset 38 recognised by trial decryption, refused and rejected
  on chain (blocks 25832749/25833034 and 25833256/25833460); see
  `docs/gates/pr-9a-external-probe.md`.

  Decrypted legs yield **encryption** public keys, while
  `chain_settlement_legs` stores **account** public keys; the pallet's
  `EncryptionKeyAccount` map is the bridge, at two extra storage reads per leg.

  An external settlement is evaluated exactly as a platform one: standing
  resolved, verdict persisted, and — absent standing — refused. **The rejection
  is submitted on-chain promptly and explicitly.** Ignoring an external
  settlement would be a *passive* refusal that leaves the raiser's lock
  unsignalled; a prompt on-chain reject is what frees their own revert (C40).

- **C37 — The platform drives the receiver claim.** After `Executed`, the
  service submits `receiverClaim` on the investor's behalf and, where the
  protocol requires it, the sender's counter update. Investors never perform
  chain actions and hold no keys.

  **The pallet's counting model — the reference (PR-8 checkpoint amendment,
  founder decisions 1 and 2, landed in PR 9).** A settlement is created
  `Pending` with `pending_affirms = 2 × legs + mediators` and
  `pending_final = 0`. A sender's or receiver's affirmation takes one off
  `pending_affirms` and puts one on `pending_final`; a mediator's affirmation
  takes one off `pending_affirms` only. `pending_affirms = 0 ⇒ Executed`
  (`01`). The sender's counter update and the receiver's claim take one off
  `pending_final` each; `0 ⇒ Finalized` (`03`), and the pallet clears the
  settlement's storage. A rejection sets `pending_final` to the affirmations
  made so far and each revert takes one off. The clearing check looks only at
  Executed, so a rejected settlement WITH affirmations never clears — a pallet
  bug, confirmed by its authors on 4 September 2026, reported to their bounty,
  fixed before mainnet; an unaffirmed rejection clears at once (the measured
  `03` at Sitting Four).

  **The five acts after the sender's affirmation**, every one the platform's
  custody act and none an operator's click: the receiver's **registration for
  the asset** (ruling 50 — `register_account_assets`, performed by the first
  receiver-side act before its first proof; the fifth, found live), the
  receiver's **affirmation**, the mediator's **affirmation** against a
  persisted verdict (C34), the receiver's **claim** (C37), and the sender's
  **counter update**. The investor's word *Settled* follows **delivery — the
  claim** — not the chain's housekeeping (the counter update and `03`).
- **C38 — Domain state maps the chain's four states honestly.** `Pending` and
  `Executed` both map to **pending**. `Executed` does **not** mean the asset
  moved, and no surface says it did.

  **Amended at the PR-8 checkpoint (founder decision 1, R42c; landed in PR 9).**
  This criterion read "`settled` only after `ReceiverClaimed` carries the
  settlement to `Finalized`", which tied `settled` to the chain's housekeeping.
  It is untied: **every leg of ours claimed ⇒ `settled`** — `settled_at` and
  `claimed_at` are written by the last claim of ours, and `Finalized` (`03`) is
  the chain's housekeeping after it and changes nothing (the interpreter's
  Finalized arm writes nothing for a settlement its history already settled).
  The receiver's claim is the transition the investor's plain words wait for.
- **C39 — Mediation is never treated as a pre-trade gate.** Affirmations are
  unordered and the sender is typically debited before the mediator looks, so
  mediation gates a settlement **completing**, not value leaving an account. The
  order-time verdict remains the pre-trade gate, and reconciliation treats any
  not-yet-affirmed settlement as pending, never settled.

### The refusal arc (R2 ruled)

- **C40 — The platform drives the revert for every sender whose keys it holds
  — which, by the closed-holder invariant, is every sender with a balance on our
  assets.** A refusal that leaves a balance locked is not a refusal. When the
  mediator rejects, the service enqueues and drives `senderRevertAffirmation`
  until it lands.

  The obligation is **scoped to what the mechanism permits**:
  `senderRevertAffirmation` takes a proof built from the sender's own keys, and
  no obligation conjures a proof we cannot build. That scope is not a gap,
  because the closed-holder invariant closes it — a sender with a balance is a
  participant, and we hold participants' keys.

  **A keyless-to-us sender's settlement is explicitly rejected** (C36), and its
  revert is that sender's own. What their rejection encumbers is only what they
  actually held — which, by the invariant, is nothing on our assets. The reject
  is issued promptly and on-chain precisely so their own revert is unblocked;
  see C36a.
- **C41 — The refusal arc is captured as evidence [A1].** M2 records the
  sender's balance and encumbrance at three points — before the reject, after
  the reject, and after the revert lands — and files the arc beside the spike
  report. **This criterion is where A1 is discharged**; until it passes, every
  claim that rejection releases the encumbrance cites A1 by name and is not
  treated as established.
  *Measured* — PR 10, Sitting Seven (record 3.8 — C41's three points): `docs/gates/pr-10-vantage-table.md`, from `docs/gates/pr-10-sitting-7-record.md`.
- **C42 — The refusal cycle is an owned state machine.** `rejected → revert
  driven → reverted`, each transition written by the watcher, with `reverted`
  terminal only once the chain reports the settlement finalized.

### The watcher and the replica

- **C43 — Event-to-state transitions are exhaustive and declared.** Every
  consumed event names its transition in one table (below). An event the watcher
  does not recognise is **surfaced as a finding**, never silently dropped — an
  unknown event on a pallet this young is information.
- **C44 — The replica refuses to operate on a root mismatch.** It recomputes its
  root from its own leaves and compares it to the root the chain published; on
  disagreement it refuses to prove and marks itself unhealthy. Staleness fails
  loud, and the refusal is a state the panel renders (C48). This is the
  protocol-required, mechanically-synchronised replica — **not** the
  hand-maintained mirror iron rule 15 forbids, because nothing in it is
  maintained by a human and drift is detected by the system.
- **C45 — Stalledness is derived and alarmed, not a stored state.** A settlement
  is **stalled** when it has been pending past a threshold with a job that is
  failing or not progressing. This is computed from the job dimension — attempt
  count, last attempt, last error — and **not** written as a settlement status,
  because it is a statement about our processing rather than about the chain.
  It raises an alarm and renders distinctly. **Symmetrically, a stuck revert is
  stalled by the same rule**: a rejection whose revert has not landed is exactly
  as alarming as a settlement whose claim has not, and for the same reason —
  someone's balance is encumbered while we are not making progress.
- **C46 — Projection durability is proven by restore.** The projection is
  custody-grade (ADR-0018): losing it loses the knowledge of who holds what,
  while the value sits safe but illegible on chain. The slice's definition of
  done includes a backup **and a restore actually performed**, with the restored
  projection's derived holdings compared to the pre-backup values.
  *Measured* — PR 11, Sitting Eight (record 5.3): the sitting's closed dump restored into `fiamora_restore_20260926`, never `fiamora`, and `holdings-read` there equal to the live print line for line; `docs/gates/pr-11-sitting-8-record.md`; the closeout `docs/specs/SPEC-0004-closeout.md`.
- **C47 — Reconciliation is idempotent under replay.** Redelivered and reordered
  events converge on the same state. Tested by injecting each event twice and in
  reverse order.
  *Measured* — PR 11, Sitting Eight (record 5.5 and 5.6): the projection re-derived from the harvest alone on the restored copy (993 passes, the print equal to the live one line for line) and the same walk once more refusing every row; `docs/gates/pr-11-sitting-8-record.md`; the closeout `docs/specs/SPEC-0004-closeout.md`.

### The chain panel (rule-12 scoped)

- **C48 — The panel renders the declared field list** (below), reading **only**
  our database.
- **C49 — Supply is shown twice, and disagreement is a finding.** Domain supply
  beside chain-read `totalSupply`. Equal, or the panel says so loudly.
- **C50 — The mediator affirmation links to its verdict.** The operator evidence
  chain grows a chain leg: settlement → verdict → grounds.
- **C51 — Subscan is the independent witness.** Every extrinsic row carries a
  link. If the panel and the explorer disagree, that is a finding — every demo
  doubles as an audit of the projection's fidelity.
- **C48a — What the panel cannot show, it says it cannot show.** *Added by PR 5
  (2026-08-25).* Five fields in the list below have no home in the schema — the
  version pair, the chain-reported supply, the mediator/auditor seats, replica
  honesty and the watcher heartbeat (#108). The panel renders each as **"not
  recorded"** with the reason, never as a zero, a dash or a tick. The supply
  comparison is the sharpest case: `chain_assets.supply` is the figure the
  operator *requested*, so rendering it in both columns would produce an
  agreement indicator that agrees with itself — **an audit that cannot fail is
  not an audit**.
- **C52 — The investor surface gains plain words only.** Settlement status in
  plain language ("tokens delivered"), and with M2 a holdings line. Grounds,
  reason codes and chain identifiers stay operator-side (rule 12).

  **Built 2026-08-30.** `pending → Settling`, `settled → Settled`,
  `rejected → Not completed`, `reverted → Returned`. "Settling" carries chain
  `Pending` AND chain `Executed` — C38's collapse honoured where it matters
  most, since `Executed` means every affirmation is in and NOT that the asset
  moved. "Returned" over "Reverted": the investor's word is the money's story,
  not the mechanism's name. Copy is founder-tunable; the semantics are fixed.
  *Measured* — PR 11, Sitting Eight (record 2.15 and 6.9): `You hold 100 Walkthrough Ordinaries 89FC41FF` before the claim's interpreter pass and `You hold 140 Walkthrough Ordinaries 89FC41FF` after it, equal to `holdings-read`'s `Σdelta +140` for the account; the chain's words absent from the page (browser Find `0x` 0 · `eventCount` 0 · `chain` 0); `docs/gates/pr-11-sitting-8-record.md`; the closeout `docs/specs/SPEC-0004-closeout.md`.

  **The payload is part of the page.** The first version passed the raw
  `SettlementState` as a server-component prop and mapped it in the component —
  correct on screen, with `"reverted"` serialised into the RSC payload and so
  present in the page source. Domain vocabulary now stops at the server
  boundary. It was the NEGATIVE assertion that caught this; the positive check
  passed throughout (CLAUDE.md rules 19 and 20).

### Vantage (M2)

- **C53 — The per-state vantage table is produced and filed [A2].** What the
  sender, the receiver and the mediator/auditor can each decrypt at `Pending`,
  `Executed` and `Finalized` — measured, not read. It is the verdict engine's
  settlement-time **input contract**: what the mediator can see is what the
  mediator can judge. **This criterion is where A2 is discharged**; C34 and C36
  cite A2 until it passes.
  *Measured* — PR 10, Sitting Seven (record 2.4a, 2.12a, 2.16.5): `docs/gates/pr-10-vantage-table.md`, from `docs/gates/pr-10-sitting-7-record.md`.

### Testing posture

- **C54 — `pnpm chain` stays deterministic and network-free.** The seam is
  exercised against a **mock sidecar**. No test in the deterministic gate opens a
  socket to a node, and a guard asserts it.
- **C55 — Contract tests pin the seam's shapes in both directions.** What the
  app **writes** and what the worker **reads** are asserted against one
  committed row-shape fixture, so neither side can drift into agreeing with
  itself — the mirror failure iron rule 15 exists to prevent.

  *Amended by PR 5 (2026-08-25), and the original wording assumed a wire
  protocol the architecture replaced.* This criterion read "asserted against the
  mock **and** against fixtures captured from the real sidecar", which described
  an RPC between `apps/web` and `services/chain`. There is none: the app writes
  intent to `chain_jobs` in its own transaction and the service drains it, and
  **nothing ever called `Sidecar.submit`**.

  That was not merely a dead shape. PR 4b's checkpoint found `enqueue` dropping
  the operator's supply and every check stayed green, because the only contract
  test for `params` pointed at the dead channel — **the fixtures guarded a
  surface nothing used while the surface carrying the work had none**. A
  retired interface does not sit quietly; it absorbs the tests that belonged
  elsewhere.

  So the two directions are now the two ENDS OF THE REAL CHANNEL: the
  TypeScript side asserts the row `enqueue` writes, the Rust side asserts the
  worker can read it, and both measure against one committed file — the same
  anti-mirror shape `server-error.json` uses for the sentinel. `Sidecar`,
  `SubmitRequest`, `SubmitResponse` and their fixtures are deleted (#105).
- **C56 — Every declared transition is walked by injected events.** Each row of
  the transition table has a test that drives it without a chain.
- **C57 — The live walkthrough is an explicit, separate script.** Testnet-only,
  never part of the deterministic gate, run deliberately.
- **C58 — Every new guard is mutation-tested in the PR that introduces it**
  (iron rule 15), shown red, with the output quoted in the PR body.

### Version doctrine

- **C59 — The prover pins to the verifier by SHA, with that rev's patch block.**
  The pin is the constellation, not the crate: `polymesh-dart` by SHA, and that
  revision's own `[patch.crates-io]` block copied into the workspace root.
  Building against the wrong revision produces `InvalidProof`; building with the
  wrong patch block fails to compile.
- **C60 — Metadata is never *unknowingly* stale, and the version pair is
  rendered.** Bundled metadata drift surfaces as `BadProof` — a *signature*
  error, easily misread as a proof problem. The runtime specVersion and the
  pinned DART rev are shown in the panel (C48) so the pair is visible.
  **Version preflight** (read the chain's DART version, refuse to prove on
  mismatch) gains a third witness when Polymesh PR #1964 lands — registered
  (ADR-0009 item 10).

  *Amended by PR 3 (2026-08-24), and the original wording asked for the wrong
  mechanism.* This criterion read "**metadata is codegen'd from the live node**",
  which named a compile-time act: `polymesh-api`'s `download_metadata` dials
  `POLYMESH_NODE_URL` **inside a proc macro while compiling** and bakes the
  result into an rlib **with no file input**. Two properties follow, and both are
  bad. Every build then depends on a node being reachable — so CI goes red when
  testnet hiccups, for reasons no commit caused. And cargo has nothing to
  invalidate on, so the baked metadata **survives a runtime upgrade**: the build
  is stale and reports itself fresh, which is worse than being bundled, because
  bundled at least announces what it is.

  So the goal was right and the mechanism was not. The goal is **never
  unknowingly stale**, and the doctrine is three parts:

  1. The metadata is a **vendored, committed artifact**, pinned beside the DART
     revision — the constellation gains a member (C59).
  2. Codegen runs **from the vendored blob**. No proc-macro network dial, so the
     build is fully deterministic and reproducible offline.
  3. The service performs a **runtime preflight** and refuses submission with the
     existing `VersionMismatch` fault on live-vs-vendored skew. Staleness is
     caught where it can be answered — against a running chain — rather than
     frozen into an artifact at compile time.

  **Mandatory before PR 4's first submission**, and PR 3's state is accepted
  meanwhile on the ground that nothing signs: PR 3 reads only, so the `BadProof`
  stale metadata causes is structurally unreachable, and the binary **reports
  which metadata it carries** (`version::METADATA_SOURCE`, printed by
  `chain-info`) rather than leaving it to be assumed. Unknowing is the thing
  ruled out; bundled-and-declared is not unknowing.

---

## Table shapes

All new tables are tenant-scoped, born complete (ADR-0014), carry composite
same-tenant foreign keys (ADR-0015), and have `ENABLE` + `FORCE` row level
security with a policy keyed on their own `tenant_id`.

Chain facts are global; **these rows are tenant-scoped domain mirrors of them**.

### `chain_assets`

| Column | Type | Notes |
|---|---|---|
| `id` | uuid pk | **stable id** — minted before any chain contact; input to the code generator |
| `tenant_id` | uuid not null | FK → `tenants(id)` |
| `asset_id` | uuid not null | composite FK → `assets(tenant_id, id)` |
| `on_chain_asset_id` | integer | the `u32`; **null until `AssetCreated` confirms** |
| `code` | text not null | the generated neutral code; `unique(code)` |
| `decimals` | smallint not null | CHECK `= 0` |
| `supply` | bigint not null | CHECK `> 0 AND <= 100000000` |
| `burst_state` | text not null | `pending \| registering \| creating \| minting \| complete \| failed` |
| `created_at`, `completed_at` | timestamptz | |

`unique(asset_id)` — C11. `unique(on_chain_asset_id)` where not null.

### `chain_issuer_accounts` and `chain_investor_accounts`

**Two tables, no union view** (CP1 ruling). Common columns are nominally
identical; only the anchor differs.

| Column | Type | Both tables |
|---|---|---|
| `id` | uuid pk | |
| `tenant_id` | uuid not null | FK → `tenants(id)` |
| `account_public_key` | bytea not null | 32 bytes, CHECK `octet_length = 32`; unique |
| `encryption_public_key` | bytea not null | 32 bytes, CHECK `octet_length = 32` |
| `derivation_label` | text not null | the HKDF label; never the seed |
| `registered_at` | timestamptz | null until `AccountRegistered` confirms |
| `registration_extrinsic` | bytea | hash |
| `created_at` | timestamptz not null | |

**Anchor, and the only difference:**

- `chain_issuer_accounts.legal_entity_id` → composite FK
  `(tenant_id, legal_entity_id)` → `legal_entities(tenant_id, id)`,
  `unique(legal_entity_id)`.
- `chain_investor_accounts.participation_id` → composite FK
  `(tenant_id, participation_id)` → `participations(tenant_id, id)`,
  `unique(participation_id)` — one account per participation (C7).

No seed, no secret, no key material of any kind: public keys only.

`derivation_label` is kept **structured** (e.g. `investor/<participation-id>`)
rather than opaque — ruled, 2026-08-23. The anchor is already a column beside it,
so opacity would cost recovery legibility and buy nothing.

### `chain_settlements`

| Column | Type | Notes |
|---|---|---|
| `id` | uuid pk | |
| `tenant_id` | uuid not null | |
| `origin` | text not null | `platform \| external` — CHECK-pinned |
| `order_id` | uuid | composite FK → `orders(tenant_id, id)`; `unique(order_id)` where not null (C32) |
| `settlement_ref` | bytea | 32 bytes; null until `SettlementCreated`; unique where not null |
| `domain_state` | text not null | `pending \| settled \| rejected \| reverted` — CHECK pins the domain |
| `verdict_id` | uuid | the settlement-time verdict (C35); composite FK `(tenant_id, verdict_id, verdict_allowed)` → `verdicts(tenant_id, id, allowed)` — **ruling 26, migration 0040** |
| `verdict_allowed` | boolean | the verdict's outcome, carried so the FK binds it; paired with `verdict_id` by CHECK (both null or neither) — **ruling 26, migration 0040** |
| `chain_asset_id` | uuid not null | composite FK → `chain_assets(tenant_id, id)` — **added by ruling 30** |
| `ingest_disposition` | text | `unindexed \| cleared`, null until the ingest reaches its terminal disposition (R36, R45) — **PR 9, migrations 0045/0047** |
| `created_at`, `settled_at`, `claimed_at`, `rejected_at`, `reverted_at` | timestamptz | `claimed_at` and `settled_at` are the claim's block time (C38 as amended) — **PR 9** |

**The settlement names its asset — ruling 30 (2026-08-30), migration 0042.**
It previously recorded none, so every consumer needing one reached it by
`join chain_assets ca on ca.tenant_id = cs.tenant_id ... limit 1` — correct only
while a tenant held exactly ONE tokenized asset, which nothing enforces. Three
live reads guessed: the holdings delta on `ReceiverClaimed`, the revert job's
header (which took `on_chain_asset_id` from an arbitrary row and built a proof
against it), and the mediator seat read (which returned the lowest mediator seat
of ANY asset the tenant held, and borrowed a sibling's seat instead of waiting).

The guess was not laziness: `fiamora_chain` holds no grant on `orders`,
`offerings` or `assets` (C21), so the domain path is unreachable from the
sidecar for both origins. The lawful answer is the settlement carrying it.

**The ban, by travel and not by table**: no read that starts from a settlement
may reach any asset-scoped possession by tenant-join. Catalogue reads — all of a
tenant's assets, as a set — remain legal; they answer a different question.

Every test fixture created exactly one chain asset per tenant, so the arbitrary
pick was right by accident and the suite was blind. Fixtures are now
polycultural with the decoy inserted first, and each test asserts the decoy
would win (CLAUDE.md rule 16).

**The biconditional CHECK**: `origin = 'platform'` **⟺** `order_id IS NOT NULL`.
One table and one state machine for both provenances — what differs is where the
settlement came from, not what shape it has or how it is walked (C36a).

**No stalled column** — stalledness is derived (C45).

### `chain_settlement_legs`

| Column | Type | Notes |
|---|---|---|
| `settlement_id` | uuid not null | composite FK `(tenant_id, settlement_id)` |
| `tenant_id` | uuid not null | |
| `leg_id` | smallint not null | pk `(settlement_id, leg_id)` |
| `sender_account_key` | bytea not null | 32 bytes |
| `receiver_account_key` | bytea not null | 32 bytes |
| `amount` | bigint not null | token count, CHECK `> 0` |
| `sender_status`, `receiver_status` | text not null | `pending \| affirmed \| rejected \| finalized` |
| `mediator_status` | text not null | `pending \| affirmed \| rejected` — NO `finalized`: the mediator affirms or rejects and has no finalising act, and the asymmetry is the pallet's — **migration 0049** |
| `sender_key_kind`, `receiver_key_kind` | text not null | `account \| encryption`, default `account` — which kind of 32-byte key the column beside it holds; `encryption` when the party's account key could not be resolved as the legs were recorded — the `unindexed` disposition, or `cleared` when the chain had already finalised (ruling 45(b)) — since both kinds are 32 bytes and the width CHECK cannot tell them apart — **PR 9, migration 0045** |
| `claimed_at`, `sender_reverted_at`, `receiver_reverted_at` | timestamptz | the reverts told apart by side (rulings 47/49) — **migrations 0050/0051**; the old `reverted_at` is gone |

Plural by construction; single-leg by domain rule (C33).

### `chain_holdings_events` — the projection

Append-only (C19), INSERT-only by grant, the `events`/`verdicts` posture.

| Column | Type | Notes |
|---|---|---|
| `id` | uuid pk | |
| `tenant_id` | uuid not null | |
| `chain_asset_id` | uuid not null | composite FK → `chain_assets` |
| `account_public_key` | bytea not null | 32 bytes |
| `delta` | bigint not null | signed token count; corrections are compensating rows |
| `settlement_id` | uuid | composite FK; null for the mint |
| `block_number` | bigint not null | |
| `observed_at` | timestamptz not null | |

Current holdings are a **derived read** — a sum over this stream — never a
stored balance. Display goes through `ledger`'s arithmetic for the same reason
the audit surface does: the ceiling on reads is tamper evidence.

### `chain_evidence` — what the chain confirmed

| Column | Type | Notes |
|---|---|---|
| `id` | uuid pk | |
| `tenant_id` | uuid not null | FK → `tenants(id)` |
| `chain_asset_id` | uuid | composite FK → `chain_assets(tenant_id, id)` |
| `settlement_id` | uuid | composite FK → `chain_settlements(tenant_id, id)` |
| `step` | text not null | which chain action this notarises |
| `extrinsic_hash` | bytea | the submission's own hash |
| `block_number` | bigint not null | |
| `block_hash` | bytea not null | what the subscan link is built from |
| `events` | text not null | the matched events, as a summary |
| `observed_at` | timestamptz not null | |
| `created_at` | timestamptz not null | |

**Exactly one anchor**, by CHECK — `(chain_asset_id is not null)::int +
(settlement_id is not null)::int = 1`. Both arms exist from birth: the burst
notarises against a chain asset, and PR 7/8's settlement steps against a
settlement, which the panel's per-settlement extrinsic links already require.

**One table, not two**, and Q3's *reasoning* is what applies rather than its
outcome: the account tables split because their foreign relationships genuinely
differ — an issuer account belongs to a legal entity, an investor account to a
participation — so one table would have meant nullable arms on both. Evidence's
relationship is uniform: every row says "this notarises a chain action for X".

**Append-only by grant** (iron rule 3): `fiamora_chain` holds SELECT and INSERT,
`fiamora_app` SELECT, and UPDATE and DELETE are granted to nobody. Evidence that
can be edited is not evidence; a correction is a new row.

### `chain_jobs` — the outbox

| Column | Type | Notes |
|---|---|---|
| `id` | uuid pk | |
| `tenant_id` | uuid not null | |
| `kind` | text not null | `tokenize \| provision_investor_account \| settle \| mediate \| claim \| revert` |
| `domain_ref` | text not null | the idempotency key (C24); `unique(kind, domain_ref)` |
| `params` | jsonb | the command's own parameters — intent, never a proof |
| `state` | text not null | `queued \| running \| done \| failed` |
| `attempts` | integer not null default 0 | |
| `last_attempt_at`, `next_attempt_at` | timestamptz | |
| `last_error` | text | typed refusal code or fault sentinel (C27) |
| `created_at` | timestamptz not null | |

The job stores **intent only** — never a built proof (C29).

*`params` added by PR 4b (2026-08-25).* C29 forbids storing a **proof**, which is
perishable; a parameter is not. The seam's own signature is
`tokenize(assetRef, supply)`, so an outbox carrying only the reference records
half a command. It became load-bearing rather than tidy the moment the service
tried to read the supply from `assets` and was correctly refused — C21 grants the
chain role nothing on SPEC-0003's tables, so the outbox is the only channel
between the app that took the operator's number and the worker that acts on it.

---

## The seam: types and error taxonomy

Shapes are illustrative of the contract, not an implementation.

### Commands — all asynchronous, all idempotent on a domain reference

```
tokenize(assetRef: AssetRef, supply: bigint)         -> Accepted | Refused
provisionInvestorAccount(ref: ParticipationRef)      -> Accepted | Refused
settle(orderRef: OrderRef)                           -> Accepted | Refused
mediate(settlementRef: SettlementRef, v: VerdictRef) -> Accepted | Refused

Accepted = { job: JobRef }
Refused  = { code: RefusalCode, message: string }
```

### Reads — synchronous, from Postgres only

```
chainAssetFor(assetRef)      -> ChainAssetView | null
settlementFor(orderRef)      -> SettlementView | null
holdingsFor(participationRef)-> HoldingsView          // derived from the projection
serviceHealth()              -> ServiceHealth         // replica, watcher, queue, versions
```

### The error taxonomy — refusals and faults are different kinds

**Domain refusals** — a typed answer the operator should see and act on:

| Code | Meaning |
|---|---|
| `UnknownAsset` | no such domain asset in this tenant |
| `UnknownSettlement` | no such settlement in this tenant |
| `AlreadyTokenized` | the asset already has a chain asset |
| `SupplyAboveCeiling` | above 100,000,000 (names the ceiling) |
| `SupplyNotPositive` | zero or negative |
| `NoVerdict` | mediation asked for without a persisted verdict (C34) |
| `CounterpartyWithoutStanding` | R2's default refusal (C36) |
| `MultiLegNotSupported` | more than one leg requested (C33) |
| `NoIssuerAccount` / `NoInvestorAccount` | provisioning has not run |

*`UnknownSettlement` added by PR 3 (2026-08-24) — **carried from PR 2, and it
should have landed there**. PR 2 introduced the code in `errors.ts`, flagged it
in its body as not being in this table, and asked for a ruling; the rider
orphaned when #93 merged, which is exactly the failure workflow rule 6 names — a
merged PR description is not a tracked home. Recording it here is the home.*

*Why it is its own code rather than folded into `UnknownAsset`: they are
different facts with different owners. `UnknownAsset` is about an `assets` row,
which `platform` owns and the seam may not read — `chain` is rank 2 and
`platform` rank 3, so the seam refuses it only when `platform` constructs the
refusal on its behalf. `UnknownSettlement` is about `chain_settlements`, which
the seam owns and checks itself. One code meaning both would leave an operator
unable to tell which system to go and look in.*

**Faults** — the system failing to answer, each carrying the **fault sentinel**:

| Fault | Meaning |
|---|---|
| `SidecarUnavailable` | the process is down or unreachable |
| `ReplicaStale` | root mismatch or expired root (C44, C31) |
| `VersionMismatch` | pinned rev vs chain disagree (C60) |
| `NodeUnreachable` | chain I/O failed |
| `ProofFailed` | proof construction or submission failed unexpectedly |

**The discipline**: a fault is never rendered as a domain "no". A refusal says
*we decided*; a fault says *we could not decide*. The UI shows the first as an
answer and the second as a system state, and a test asserts every fault variant
carries the sentinel and no refusal does.

---

## The watcher: event-to-state transitions

Exhaustive and declared (C43). An event not in this table is surfaced as a
finding, never dropped.

**Event names are READ FROM THE METADATA, never remembered — per ruling 24.**
Six names were once written from plausibility and the vendored metadata refuted
every one: `SettlementExecuted`, `SettlementRejected`, `AffirmedSettlement`,
`SettlementFinalized`, `SettlementReverted` and `LegExecuted` have **zero**
occurrences. The settlement lifecycle is exactly ten kinds, at variant indices
7-16 of `pallet_confidential_assets::Event` (pallet index 70), and the watcher
records **all ten verbatim, interpreted or not** — `SenderCounterUpdated`
included. An event we do not yet understand is still a fact we hold;
interpretation is derived downstream, where refusing is cheap.

Two of the ten are settlement-level (`SettlementCreated`,
`SettlementStatusUpdated`); the other eight are **per-leg**, keyed by
`LegRef { settlement, leg_id }`. Three consequences follow. "Settled" is
`ReceiverClaimed` on *every* leg, so the investor's plain words wait for the
last one. `MediatorRejected` is the **only** rejection event, which makes R2's
explicit reject our own seat's act by construction. And there is **no mediator
revert** — the revert arc models sender and receiver only.

The vocabulary is pinned by a test that decodes a real `EventRecord` through the
same generated type `block_events` returns, so a renamed or renumbered variant
fails the gate rather than the watcher.

| Chain event | Writes | Resulting domain state |
|---|---|---|
| `AccountRegistered` | account row `registered_at` + extrinsic | account usable |
| `EncryptionKeyRegistered` | platform key row | Tier-0 registered |
| `AccountAssetRegistered` | account ↔ asset registration | ready to hold |
| `AssetCreated` | `chain_assets.on_chain_asset_id`, burst → `creating` done | asset exists |
| `AssetMinted` | projection `delta = +amount`; burst → `complete` | issuer holds supply |
| `SettlementCreated` **(ours)** | `settlement_ref`, legs seeded, `origin = platform` | `pending` |
| `SettlementCreated` **(external, on our asset)** | row created with `origin = external`, `order_id` null, legs seeded | `pending` → R2 evaluation (C36a) |
| `SenderAffirmed` | leg `sender_status = affirmed` | `pending` |
| `ReceiverAffirmed` | leg `receiver_status = affirmed` | `pending` |
| `MediatorAffirmed` | leg `mediator_status = affirmed` | `pending` |
| `MediatorRejected` | leg `mediator_status = rejected` | `rejected`; enqueue revert (C40) |
| `SettlementStatusUpdated(Executed)` | — | **still `pending`** (C38) |
| `SettlementStatusUpdated(Rejected)` | `rejected_at` | `rejected` |
| `ReceiverClaimed` | projection deltas: −sender, +receiver; leg `claimed_at`, `receiver_status = finalized` | **`settled`** when every leg of ours is claimed (C38 as amended) |
| `SenderCounterUpdated` | leg `sender_status = finalized` | unchanged — the chain's housekeeping |
| `SenderAffirmationReverted` | leg `sender_reverted_at`, `sender_status = pending` | `reverted` when every affirmed side of ours has reverted |
| `ReceiverAffirmationReverted` | leg `receiver_reverted_at`, `receiver_status = pending` | `reverted` when every affirmed side of ours has reverted |
| `SettlementStatusUpdated(Finalized)` | nothing when the history already reached the state (`settled` by the claim); otherwise the terminal timestamp the history names | `settled` (already, by the claim), `reverted` (after revert) or `rejected` |
| `AccountCurveTreeRootUpdated` | replica sync + root check (C44) | replica health |
| `AssetCurveTreeRootUpdated` | replica sync + root check | replica health |

**`SenderCounterUpdated` is interpreted since PR 9.** It finalises the
sender's side of the leg (`sender_status = finalized`), the twin of
`ReceiverClaimed` on the receiver's, and moves no balance and no settlement
state: it is the chain's housekeeping, which `03` completes. Until PR 9 this
row read "recorded, not interpreted" — an honest `RecordedOnly` arm rather than
an invented column — and the `counter_update` runner that produces the event
landed with the arm that reads it (ruling 42).

**Interpretation is at-least-once.** The interpreter's cursor advances after the
writes it accounts for, not with them, because those writes are tenant-scoped
and one block carries several tenants — ruling 24's wall again. What buys the
cursor its freedom is that every transition is idempotent: leg statuses are
assignments, settlement timestamps `coalesce`, and holdings deltas carry the
harvest's `(block_number, event_index)` under a unique index (migration 0038).
Re-interpreting a block changes nothing, which is C47 on the projection.

---

## The chain panel — concrete field list

One panel on the asset detail, operator-only (rule 12). Reads only our database
(C48).

**Identity**
- domain asset name (from the venue) and its neutral on-chain code
- `on_chain_asset_id` (the u32 — the identity)
- `decimals` (0)
- runtime specVersion, pinned DART rev — the version pair (C60)

**The burst, as evidence** — one row per extrinsic, appearing as it confirms:
- step (DID · account registration · asset registration · createAsset · mint)
- extrinsic hash · block number · timestamp · **subscan link**
- status (submitted · in block · confirmed · failed)

**Supply, twice** (C49)
- domain supply · chain-read `totalSupply` · agreement indicator

**Keys and seats**
- auditor key (truncated, pseudonymous) · mediator key (truncated) · `key_index`
- the reserved second seat, shown **free** (bring-your-own-auditor / regulator)

**Replica honesty** (C44)
- last synced block · root-match status · account-root age vs 48 h · asset-root
  age vs 24 h · healthy / **refusing**

**Per settlement**
- settlement ref (truncated) · domain state · **stalled indicator** if derived
  (C45)
- per-leg: sender/receiver/mediator affirmation status, claim, revert
- the mediator affirmation's **verdict link** (C50)
- extrinsic links per step; for rejections, the revert's progress
- **external attempts**, shown to the asset's operator as
  *"unauthorized settlement attempted — refused"*, with the settlement ref, the
  refusal's verdict link, and the reject extrinsic (C36a). An operator should
  learn that someone tried, and that we said no.

**Service health**
- watcher heartbeat · job queue depth · failing jobs · oldest queued job

---

## Testing plan

**The deterministic gate** (`pnpm chain`) stays network-free (C54). The seam is
exercised against a **mock sidecar** implementing the command and read
interfaces, with:

- **Contract tests both ways** (C55): the mock's shapes asserted against
  fixtures captured from the real sidecar, so the mock cannot drift into
  agreeing with itself.
- **Transition tests** (C56): every row of the watcher table driven by injected
  events, including redelivery and reordering (C47).
- **Refusal and fault tests**: every refusal code reachable; every fault carries
  the sentinel; no fault renders as a refusal (C27).
- **Schema guards**: the grant matrix read from `information_schema` (C21), RLS
  posture per table (C22), append-only enforced by grant (C19). Every guard
  mutation-tested and shown red in its own PR (C58).
- **Source scans**: no float on the seam's money/token boundary (C26), no key
  material outside the sidecar (C8), no policy in the seam (C28).

**The live walkthrough** is a separate script (C57), testnet-only, never in the
gate. It drives M1 and M2 end to end and prints a subscan link per extrinsic.

---

## The walkthrough script

`pnpm chain:walkthrough` — testnet-only, explicit, never in the gate.

Shape: a numbered sequence where **each step prints its own evidence** — the
command it ran, the extrinsic hash, the block, a subscan link, and the events it
matched — so the console output is the demo and the founder can follow along in
the explorer as it goes. It asserts the **negative observation** first (C1),
then drives the burst, then settlement, then the refusal. Any assertion failure
stops the script and prints the chain state it saw.

---

## M1 / M2 PR plan

Eleven PRs under the standing cadence — audit, findings, rulings, build, report,
clearance, merge. **Every PR carries a founder checkpoint**: something the
founder can drive by hand, with the expected observation stated. A PR without
one is an incomplete plan.

### M1 — the issuance walkthrough

**PR 1 — Schema: the tables, born complete, with the service role**
**Owns** C15–C23 (creates them, including `chain_settlement_legs` C18 and the
append-only projection C19; later PRs *exercise* them). Tables, constraints, the
`origin` discriminator and its biconditional CHECK, RLS, the chain service's
database role and its ruled grant matrix, the drift guard reading
`information_schema`.
**Founder checkpoint** — run `pnpm db:replay && pnpm test`. *Expected*: green,
and the new guard's mutation quoted red in the PR body. Then, in `psql`, run the
grant query the guard uses. *Expected*: the chain role holds INSERT-only on
`chain_holdings_events` and **no grant at all** on any SPEC-0003 table.

**PR 2 — The seam: commands, reads, error taxonomy, mock sidecar**
Criteria: C24–C28, C54, C55. No sidecar yet; the mock is the counterparty.
**Founder checkpoint** — run `pnpm test`. *Expected*: contract tests pass in both
directions, and the taxonomy test shows every fault carrying the sentinel and no
refusal carrying it. The PR body quotes one refusal and one fault side by side.

**PR 3 — The sidecar: prover and replica, no submission**
Criteria: C3–C5, C8, C44, C59. The Rust service builds, derives keys, syncs the
replica, and refuses on root mismatch. Reads only.
**Founder checkpoint** — run the sidecar's `chain-info` command. *Expected*: it
prints the runtime specVersion, the pinned DART rev, the replica's root-match
status **true**, and both root ages. Then stop the node in the config and re-run.
*Expected*: it refuses loudly rather than proceeding.

**PR 4 — Tokenization: the burst, submitter and watcher**
Criteria: C6, C9–C14, C29–C31, C43 (burst rows), **C56 (burst transitions)**,
C60.
**Founder checkpoint** — tokenize an asset from the asset screen with a supply of
1,000. *Expected*: within a minute the burst completes; open the subscan link
printed for `AssetCreated` and confirm the asset id shown in the app matches the
one on chain, and that the on-chain name/symbol are the **opaque code**, with no
tenant or instrument word anywhere on the explorer page.

**PR 5 — The chain panel**
Criteria: C48–C51. The operator surface.
**Founder checkpoint** — open the asset detail for the tokenized asset.
*Expected*: supply shown twice and agreeing; every burst extrinsic linked;
replica health green with both root ages; the second auditor/mediator seat shown
**free**. Click any extrinsic link. *Expected*: subscan shows the same block and
hash the panel does.

**PR 6 — The walkthrough script, and M1 acceptance**
Criteria: C1, C2, C57. The negative observation asserted; the script drives M1
end to end.
**Founder checkpoint** — run `pnpm chain:walkthrough`. *Expected*: it asserts
chain silence through sign-in, venue and entity creation, then the burst lands
with a printed subscan link per extrinsic. Then import the asset's observer keys
at <https://testnet-confidential.polymesh.live/>. *Expected*: the minted balance
decrypts to exactly the supply you tokenized.

### M2 — settlement, both endings

**PR 7 — Investor accounts and settlement creation**
Criteria: C7, C32, C33; **exercises** C18 (PR 1 owns it).
**Founder checkpoint** — invite, verify and invest as an investor. *Expected*:
the chain stays silent through invitation and verification (check subscan for
the platform signer), then exactly one account registration and one
`SettlementCreated` appear after the order is accepted. The panel shows the
settlement as **pending**.

**PR 8 — Mediation, external settlements, and the claim**
Criteria: C34–C39 (C34 and C36 cite **A2**), **C36a** — the watcher follows the
asset, external settlements walk the full R2 path and are rejected explicitly —
C43 (settlement rows), **C56 complete (settlement transitions)**, C45.
This PR absorbs the external-settlement scope; it stays one PR because the
external path is the same state machine reached by a different provenance, and
splitting it would separate a rule from the case it exists for.
**Founder checkpoint** — watch the settlement through to completion in the panel.
*Expected*: mediator affirmation appears **with a link to its verdict**; the
state passes through `Executed` **still showing pending**; and only after
`ReceiverClaimed` does it read **settled**. The investor's screen says "tokens
delivered" in plain words with no codes. Then check the panel's external section.
*Expected*: empty, and labelled — an operator should be able to see that nothing
external has been attempted, not merely see nothing.

**PR 9 — The refusal arc [A1 discharge]**
Criteria: C40–C42, C45 (stuck-revert symmetry).
**Founder checkpoint** — drive the refusal path in the walkthrough: an investor
without standing. *Expected*: the mediator rejects; the panel shows `rejected`
and then the revert's progress; and the arc's three balance readings — before
reject, after reject, after revert — are printed, showing the encumbrance
released only at the third. **This is where A1 is discharged**; if the third
reading does not show release, that is a finding and the ADR-0020 §4 obligation
is reopened, not papered over.

**PR 9a — The external probe (timeboxed: half a day)**
A fresh non-participant identity attempts a settlement against one of our assets.
Criteria: C36a exercised against a real stranger rather than a fixture.
**Founder checkpoint** — read the probe's recorded outcome. *Expected*, in
either of two shapes, both of which are results: the attempt is **constructed and
we reject it explicitly on-chain**, with the panel showing "unauthorized
settlement attempted — refused" and a subscan link to our reject; **or** the
protocol makes the attempt **unconstructible**, in which case that is the
**closed-holder invariant's best evidence** and is recorded as the finding.
**Timebox is half a day**; past it, whatever was learned is written down and the
probe stops — a named blocker is a result.
*Discharged* — the probe at Sitting Five (Part 4, 12 September 2026); the panel
line and the recorded outcome in PR 9a.

**PR 10 — The vantage table [A2 discharge] and the Q6 re-measure**
Criteria: C53, plus ADR-0009 item 8.
**Founder checkpoint** — read the filed vantage table beside the spike report.
*Expected*: a 3×3 table (sender / receiver / mediator-auditor × Pending /
Executed / Finalized) with each cell **measured**, and the re-measured decryption
curve on the pinned rev. *Expected*: the flat zone's edge is materially where the
`main` measurement put it; if it is not, the supply ceiling returns for a ruling.

**PR 11 — Investor holdings, projection durability, and M2 acceptance**
Criteria: C46, C47, C52; **exercises** C19 (PR 1 owns it).
**Founder checkpoint** — read the investor's holdings line. *Expected*: it shows
the delivered token count, derived from the projection. Then run the backup and
**restore** procedure the PR documents. *Expected*: the restored projection's
derived holdings equal the pre-backup values, printed side by side.

---

## QUESTIONS

Five questions were raised at CP2. **All five are now ruled** (founder,
2026-08-23); they are kept here with their rulings rather than deleted, because
the reasoning is what a later reader needs.

### Q1 — the revert obligation's scope — **RULED: narrow it, and state the invariant**

The mechanical problem was real: `senderRevertAffirmation` takes a proof built
from the sender's own keys, and for a stranger we hold none.

**Ruled**: resolve to the narrow obligation, and close the gap with the
**closed-holder invariant** (stated in the doctrines above) rather than a
promise. C40 is rewritten accordingly — we drive the revert for every sender
whose keys we hold, which by the invariant is every sender with a balance on our
assets; a keyless-to-us sender is rejected explicitly and their revert is their
own, encumbering only what they actually held.

Verification is retained rather than assumed: three confirmations are with the
Confidential Assets team (register item 13). **A1's bounding stands** — PR 9
discharges only the case where we hold the sender's keys, which the invariant
says is the only case that can carry a balance.

### Q2 — settlements we did not create — **RULED: expand, the watcher follows the asset**

**Ruled**: the watcher follows settlements on our assets, whoever raised it.
(The original wording said "every `SettlementCreated` touching our chain asset
ids"; **withdrawn per ruling 24** — the event carries no asset id, and
recognition is by reference then by trial decryption. See C36a.) Schema takes an
**origin discriminator** (`platform |
external`, CHECK-pinned) with a **biconditional CHECK** — `origin = 'platform'`
⟺ `order_id IS NOT NULL` — rather than a bare nullable column, so provenance is
declared rather than inferred from a null. One table, one state machine (C36a).

External settlements walk the **full R2 path**: standing evaluated, verdict
persisted, default-refuse, and **rejected explicitly on-chain** — because
ignoring is a passive refusal that leaves the raiser's lock unsignalled, and a
prompt reject is what frees their own revert. The panel shows the attempt to the
asset's operator. M2 gains a timeboxed external probe (PR 9a).

### Q3 — table ownership and grants — **RULED, and moved into C21**

Owner owns; `fiamora_app` gets SELECT on the projection and reconciliation
tables; the chain service gets INSERT plus UPDATE only on non-append-only
reconciliation rows. This no longer lives in QUESTIONS — it is C21's body, where
the drift guard pins it.

### Q4 — `derivation_label` opacity — **RULED: keep structured labels**

The anchor is already a column beside the label, so opacity would cost recovery
legibility and buy nothing. Accepted, noted at the table.

### Q5 — the split legs table versus the spine's sketch — **recorded**

Ratified at CP1. Recorded here so the divergence from the spine's sketch is
visible in the spec that implements it — the spine stays unedited because it is
history.

### A note on the supply CHECK, no change

`chain_assets.supply` carries a CHECK at `<= 100000000` **and** the domain
refuses above the ceiling. That is the A9 belt-and-braces pattern applied
on-chain-adjacent: the domain gives the typed refusal, the schema is the belt
that catches any writer bypassing it. Both cite the doctrine section as the
ceiling's one home, which is what keeps the two from drifting apart.

## Register additions (ADR-0009)

The spine's twelve entries stand. This expansion adds:

13. **Three protocol confirmations with the Confidential Assets team** —
    verification for the closed-holder invariant, not a blocker:
    (a) whether a **sender affirmation is possible without a balance**, and
    whether **zero-amount legs** are constructible;
    (b) whether **`mintAsset` can credit a non-issuer account**;
    (c) whether a **sender can revert while the settlement is still `Pending`**.
    Trigger: the team's answers. Each answer either strengthens the invariant or
    names the case that breaks it.
14. **Third-party settlement scope** — **CLOSED, ruled 2026-08-23**: the watcher
    follows the asset; external settlements walk the full R2 path and are
    rejected explicitly (C36a). **Built 2026-08-30** (rulings 29, 30, 31): the
    ingest records the row and its obligation in one transaction, the operator's
    queue lists what awaits a verdict, and the refusal is a persisted
    `REFUSE_SETTLEMENT` verdict followed by `mediate` with `outcome: "rejected"`
    — the SAME oath for a stranger's settlement as for one of our own. What
    remains is the on-chain half, entry 18.
15. **Multi-leg settlements** — the schema is plural, the domain is single-leg
    (C33). Trigger: the first product need for an atomic swap.
16. **Projection recovery by ledger scanning** — upstream claims state is
    "recoverable by ledger scanning"; unverified. If real, projection loss
    downgrades from "knowledge gone" to "recovery procedure". Trigger: the CA
    team's answer.
17. **An approve path for external settlements** — anticipated by ruling 31 and
    deliberately NOT ruled. `REFUSE_SETTLEMENT` never grows an approve meaning;
    the future letter is its own word, ruleset-judged, with a real subject and a
    real version — plausibly pinned through the asset's own offering, since
    `chain_assets.offering_id` already exists. Until then the default-refuse is
    a **posture**: settlements between parties who are all ours are still
    refused, under `NO_APPROVAL_PATH_FOR_EXTERNAL_SETTLEMENTS` so those rows are
    findable on the day. Trigger: the charter.
18. **The refusal's on-chain half** — everything up to the signature is proven
    deterministically; the extrinsic is not. Building the mediator affirmation
    with `accept = false`, submitting it, observing `MediatorRejected` and
    watching the revert land are the walkthrough's, because C54's network-free
    rule (and C57's gate boundary) keep a node out of `pnpm chain`. The
    deterministic side stops where the job waits on `no recorded mediator seat`.
    Trigger: the M1 walkthrough run.
    **Done — exercised live.** The affirmation with `accept = false` was
    signed and final at Sitting Seven, Part 4 (nonce 204,
    `docs/gates/pr-10-sitting-7-record.md:141`) and at Sitting Eight, 3.2
    (nonce 211, `docs/gates/pr-11-sitting-8-record.md:71`), `MediatorRejected`
    among each extrinsic's events; the revert landed for a sender and a
    receiver we custody at Sitting Seven, 3.6–3.7 (nonces 202 and 203,
    `docs/gates/pr-10-sitting-7-record.md:130–133`). Marked at SPEC-0005 C1a,
    commit 0.
19. **The misattribution hygiene query** — ruling 30 §5. After 0042's backfill,
    every holdings row can be checked against its settlement's now-recorded
    asset:

    ```sql
    select count(*) filter (where h.chain_asset_id is distinct from cs.chain_asset_id)
             as misattributed,
           count(*) as total
      from chain_holdings_events h join chain_settlements cs on cs.id = h.settlement_id;
    ```

    Locally it is vacuous — `0` of `0`, because `pnpm chain` replays from `0000`
    and the only rows were a proof test's own. It belongs to the gate runbook
    and the instance where history actually lives. Trigger: the next audit.
20. **A settlement's refusal is visible before the chain signs it, and that
    window is displayed rather than closed** — ruling 31's display half. The row
    leaves the queue only when the runner writes `verdict_id`. The listing marks
    recorded refusals and withdraws their form; a stale form from another tab
    banners "already recorded". Nothing here is deferred — the entry exists so
    the *shape* is on the record: **our truth and the chain's, each shown as
    itself**, never one faked to look like the other.

## Out of scope

Mainnet and real value (gated), custody slice 2, browser-wallet self-custody,
secondary trading, the UI revamp, Cognito/deploy, the KYC vendor adapter,
multi-leg settlements, and any client-side proving.
