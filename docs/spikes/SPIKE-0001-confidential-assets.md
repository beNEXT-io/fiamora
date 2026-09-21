# SPIKE-0001 — Polymesh Confidential Assets: the seed

**Status**: complete. Loose mode on code, iron on key hygiene and on the honesty
of this record.
**Deliverable**: this file. The spike branch `spike/confidential-assets` is the
archaeological record and never merges.
**Boundary honoured**: every finding here comes from public sources — the
`polymesh-dart` repository, the public Polymesh pallet source, the live testnet,
and the Confidential Assets team's own replies. The private proof-server
repository on this machine was never opened, listed, built or cited.

---

## What this spike set out to answer, and what it did

Seven steps end to end against testnet, and ten questions. Here is the honest
scoreboard.

| Step | Status |
|---|---|
| 01 two identities through testnet onboarding | **DONE** — 3 DIDs, 100k POLYX each |
| 02 confidential accounts + platform auditor account | **DONE** — 3 registered on chain |
| 03 one asset, platform as auditor AND mediator | **DONE** — asset id **3** |
| 04 mint to the issuer | **DONE** — 1,000 tokens, `AssetMinted` |
| 05 settle issuer → investor with mediator affirm | **NOT RUN** — see below |
| 06 both decrypt vantages | **NOT RUN** |
| 07 the full refusal cycle | **NOT RUN** |

| Question | Status |
|---|---|
| Q1 packages, versions, licences | answered |
| Q2 | retired by the charter |
| Q3 key material, export/import/restore | answered, **plus a defect found** |
| Q4 asset-creation contract, limits, mutability | answered; mutability parked upstream |
| Q5 how "settled" is reliably seen | answered from the pallet and its docs |
| Q6 timings | answered — **and it changed the asset design** |
| Q7 the reject path | answered from the protocol docs; **not exercised** |
| Q8 testnet onboarding | answered, run, verified on chain |
| Q9 on-chain identifier shapes | answered |
| Q10 contradictions with the frame | answered — five of them |

### Why 05–07 did not run, stated plainly

Not a blocker, and not for want of a working chain path — 04b proves the whole
pipeline lands. The settlement flow needs **sender, receiver and mediator
affirmation orchestration plus receiver-claim**, and in `polymesh-dart` those are
not library functions. They exist only as ~2,500 lines of **test harness** in
`tests/common/mod.rs` (`DartUser::sender_affirmation`, `mediator_affirmation`,
`receiver_claims`), driving a simulated chain.

Writing that orchestration against the raw proof types is building the thing the
tracer slice exists to build. The close-out rule for this spike is explicit —
*adds evidence, not features* — so the loop stops at 04b rather than growing a
settlement engine in its last hour. **What is missing is the vantage table and
the refusal arc, and they are the tracer's first deliverables**, now with every
prerequisite proven: keys, accounts, asset, mint, curve-tree replica, and a
verified proof→extrinsic path.

---

## The loop, in evidence

Every step below is a command whose output was captured, on Polymesh testnet,
against runtime spec **8001000**.

### 01 — identities

Three throwaway sr25519 signers generated locally; mnemonics written to a `0600`
gitignored `.env` and never echoed. Then one POST each:

```
$ curl -s -X POST -H 'content-type: application/json' \
    -d '{"targetAccount":"5GU5mGBydNV5EfCsD2U14Fjd6coKhdUv8XEj1oGFCcZYcexK"}' \
    https://pnlytqkx.testnet-onboarding.polymesh.live
{"success":true,"did":"0x56121724…992deb", "targetAccount":"5GU5mGBy…"}
HTTP 200
```

Verified by asking the chain, because an HTTP 200 is not evidence:

```
issuer    keyRecords {"primaryKey":"0x56121724…992deb"}  free 100,000 POLYX  CDD claims 0
investor  keyRecords {"primaryKey":"0x4f444e6e…9ccea0"}  free 100,000 POLYX  CDD claims 0
platform  keyRecords {"primaryKey":"0xea209119…4f7652"}  free 100,000 POLYX  CDD claims 0
```

**Measured: a v8 testnet DID carries zero CDD claims.** Onboarding issues an
identity and POLYX; it issues no `CustomerDueDiligence`. ~65 s between calls
avoided the rate limit.

### 02 — confidential accounts

Derived `HKDF-SHA256(master, salt="fiamora-spike-0001", info=label)` → hex →
`AccountKeys::from_seed`, then registered:

```
issuer    1 confidential account  0x6e59bf05…3705
investor  1 confidential account  0xf6dd1370…2380
platform  1 confidential account  0xab432470…1685
```

Proof sizes: account registration **195 bytes**; encryption-key registration
**99 bytes**.

**`registerAccounts` registers the account AND its encryption key.**
`registerEncryptionKeys` is only for auditor/mediator keys that never hold
assets — registering one separately first yields `EncryptionKeyAlreadyRegistered`.

**The custody round-trip**, which is the evidence the custody slice will cite:

```
per-account keys dropped; re-derived from master alone
  issuer    restored identical: true
  investor  restored identical: true
  platform  restored identical: true
```

### 03 — the asset

```
nextAssetId before: 3
  event: ConfidentialAssets(AssetCreated { caller_did: 0x56121724…, … })
  event: ConfidentialAssets(AssetCurveTreeRootUpdated { … })
  event: ConfidentialAssets(AssetStateLeafUpdated { leaf_index: 3 })
ASSET ID = 3
```

```
name     : Fiamora Spike Equity      symbol: FSPK      decimals: 0
keys     : { "encKeys":   ["0x01c2ec57…e830"],
             "mediators": { "0xab432470…1685": 0 } }
```

**Asset 3 is the first mediator-configured confidential asset on this testnet.**
Follow: <https://polymesh-testnet.subscan.io/>

### 04a — account-asset registration

Both parties registered for asset 3. Proof **1,588 bytes in ~1.5 s** — an order
of magnitude larger and slower than account registration, because it carries
curve-tree membership.

- issuer: <https://polymesh-testnet.subscan.io/block/0x577b542e8d45345708510877a798c69277a3afb9e46c6281b3a775e3b8d7753b>
- investor: <https://polymesh-testnet.subscan.io/block/0x613cd760f53fd438dd7dcc7ed437aa71efc7909b476bc086d5d77ffe73936f1d>

### 04b — the mint, and Q10(e)'s exhibit

```
replica: 39 leaves, root block 25554131
mint proof: 2664 bytes in 1.786970583s (amount 1000)
  event: AssetMinted
  event: AccountStateLeafInserted
  event: ExtrinsicSuccess

AssetMinted { caller_did: 0x56121724…, asset_id: 3, amount: 1000,
              total_supply: 1000, account: AccountPublicKey(…) }

asset 3 totalSupply now: Some(1000)
```

<https://polymesh-testnet.subscan.io/block/0x7078f2dc593c6b13fd9cfe4cd81be4b9f1b7e7cd6063050190d7d4dae5967c49>

**That event is Q10(e) in one line: the amount and the total supply are in the
clear.** Issuance is public. Only holdings and transfers are private.

---

## The curve-tree replica — built, and proved faithful

The prover cannot construct a membership proof without the account curve tree,
and the tree lives on chain as leaves plus inner nodes. So the chain service
keeps a replica.

```
chain tree: height=1 next_leaf=32 committed=32
replica: inserted 32 leaves
local root encode : 1058 bytes, 0x909c090a916f2a2e5110b7b6bd613e48…
chain root encode : 1071 bytes, 0x01909c090a916f2a2e5110b7b6bd613e…
local payload found inside chain root at offset 1

REPLICA ROOT MATCHES CHAIN ROOT: true
```

The replica recomputes the root and compares it to the root the chain published;
it refuses to proceed if they disagree. **A replica whose root disagrees is not a
replica.**

**Vocabulary, so the spec does not fight its own lessons later**: this is a
protocol-required, mechanically-synchronised replica whose staleness **fails
loud** (`CurveTreeRootNotFound`) — not the hand-maintained mirror iron rule 15
forbids. The distinction is that nothing here is maintained by a human, and drift
is detected by the system rather than by review.

Implementation: the crate's own `ProverCurveTree` over `CurveTreeMemoryBackend`.
A real service swaps the backend for Postgres; the shape is identical. Both trees
are height 1 today, so this is cheap now and will not stay cheap.

---

## The finding that decides the architecture

**`polymesh-dart` cannot talk to a chain, and is not meant to.**

Measured, not inferred:

- A grep across `src/` and `dart-common/src/` for `jsonrpc|websocket|subxt|rpc_client|submit_extrinsic|http` returns **nothing**.
- Its dependency tree contains no chain client — the nearest thing is `sp-io`
  (from `PolymeshAssociation/polkadot-sdk`, branch `polymesh-v8-stable2603-4`),
  which is runtime host functions, not RPC.
- Every crate test runs against `DartChainState`, a `HashMap`-backed **in-memory
  simulation** defined in `tests/common/mod.rs:1793` — a mock chain with
  `signers`, `accounts`, `block_number`, `asset_tree`, `next_asset_id`.

And from the other side, the chain agrees. Every extrinsic on the live
`ConfidentialAssets` pallet takes exactly one argument, a proof:

```
createAsset(name, symbol, decimals, mediators: MediatorKeys, auditors: AuditorKeys, data)
mintAsset(proof: AssetMintingProof)
createSettlement(proof: SettlementProof)
senderAffirmation(proof: SenderAffirmationProof)
mediatorAffirmation(proof: MediatorAffirmationProof)
receiverAffirmation(proof: ReceiverAffirmationProof)
receiverClaim(proof: ReceiverClaimProof)
```

So the division of labour is settled by the system itself, not by our
preference: **`polymesh-dart` makes proofs and holds keys; something else
submits them and reads state back.** A Fiamora chain service is therefore at
minimum two things — a prover and a chain client — and the seed must supply the
second.

**The consequence nobody has costed yet**: the prover needs the **curve trees**
(account tree, asset tree) to build membership proofs, and those mirror on-chain
state. The crate ships `DartProverAccountTree` and an `async_tree` feature, and
`dart-testing-cli/sqlite_curve_tree.rs` shows the persistence pattern. That
makes the real chain service **stateful** — it must keep a synchronised
off-chain copy of the trees — rather than a stateless proof helper. This is the
single biggest input to "what the real chain service keeps from this seed".

---

---

## Version compatibility — the doctrine the spike paid for

### THE PROVER PINS TO THE VERIFIER

The deployed testnet verifier matches `polymesh-dart` branch **`dart-v0.1.0`**
(confirmed by the Confidential Assets team). Building against `main` produced
`InvalidProof` on every submission. Re-pinning to v0.1.0 turned the same code
green immediately.

**Pinned by SHA, not by branch**: `bbfb31e3b1edacb860ba87d5862437b67aac391a`
("Dart v0.1.0", 2026-05-27). A branch moves; a moving prover against a fixed
verifier is precisely the bug already paid for once.

### The pin includes the whole fork set

`polymesh-dart`'s `[patch.crates-io]` block is **version-specific**, and cargo
applies patches only from the top-level workspace manifest — so a consumer must
copy the block from **the pinned rev**, not from main:

- v0.1.0 pins `curve-trees`, `crypto` and `arkworks-algebra` all to branch
  `dart-v0.1.0`, and **drops `ark-host-msm-impl`** entirely.
- Using main's block against the v0.1.0 crate fails with **29 compile errors**
  inside `polymesh-dart-bp`.

Pinning the prover to the verifier means pinning **all of it**.

### Metadata is pinned too

`polymesh-api` 3.14 bundles metadata for spec **8000010**; testnet runs
**8001000**. Signing against the stale bundle fails with `BadProof` — a
*signature* error, not a proof error, and easy to misread. The
`download_metadata` feature codegens against a live node URL and resolves it.

### The parameters mystery, closed

Locally generated DART parameters and the chain's `CachedDartParameters` are
**byte-identical for the chain blob's full length**; the chain's copy is 328
bytes shorter. On `main`, `load_params` rejected the chain's own cache with
`InvalidData`; on v0.1.0 it accepts it. **Version skew, not corruption.**

### Q6's numbers are marked measured-at-main

The decryption-cost table below was measured on the `main` rev before the
re-pin. It is retained because the shape of the curve is the finding and the
shape will not have changed — but the numbers are **measured-at-main** and should
be re-measured on the deployed rev before anything depends on their exact values.

Re-measured on the pinned rev at PR 10 (16 September 2026):
`docs/gates/pr-10-decrypt-curve.md` — the flat zone's edge is 2·10⁸ under
release and 10⁸ under debug, by the rule set there; the ceiling stands.

### The watch item

**Polymesh PR #1964** adds version-query storage (and enables in-place DART
version updates). When it lands, the chain service gains a **version preflight**:
read the chain's DART version, refuse to prove on mismatch. Version transitions
then join proof perishability under generate-at-submit.

---

## Pipeline doctrine, from what the chain actually does

- **Proofs are generated AT submission, never generated-then-queued.** A proof is
  built against a curve-tree root that expires (24 h asset, 48 h account, roots
  updated at most every 10 minutes). A queued proof is a proof that will fail.
  Retry means rebuild-and-resubmit, idempotently.
- **`Executed` is a chased state.** Chain `Pending` and `Executed` both map to
  our "pending"; settled means finalized-after-claim; **the platform drives the
  claim**.
- **A refusal that leaves a balance locked is not a refusal** — the doctrine step
  07 exists to prove. Unproven here; see the honest gap above.

---

## Slot economics — measured, and better than feared

Asset 3's keys read:

```json
{ "encKeys": ["0x01c2ec57…e830"], "mediators": { "0xab432470…1685": 0 } }
```

**Mediators are indices into `encKeys`.** The mediator entry maps the platform's
account key to **index 0** — the same encryption key that serves the auditor
role. So:

- **One key holds both roles.** Being auditor *and* mediator costs **one** of the
  two encryption-key slots, not two.
- **A seat survives.** `MaxAssetAuditors = 2`, `MaxAssetMediators = 2`,
  `MaxAssetEncryptionKeys = 2` — with Fiamora occupying one of each, a
  bring-your-own-auditor or regulator seat remains available per asset.

This closes the survey's feared "arithmetic collision" by measurement.

---

## Q1 — package inventory, versions, licences

**`polymesh-dart` is GPL-3.0, not AGPL-3.0.** Confirmed twice:

- `Cargo.toml`: `license = "GPL-3.0"`, `version = "0.1.0"`, `edition = "2024"`
- `LICENSE`: "GNU GENERAL PUBLIC LICENSE / Version 3, 29 June 2007"

Workspace members: `dart-bp` (the cryptographic spec + prover/verifier),
`dart-common`, `dart-testing-cli`, and the root `polymesh-dart` wrapper.

**It builds.** From a clean checkout on macOS with Rust 1.97.1:

```
200 crates compiled, exit 0, 1m 07s
```

Prerequisites present and used: `cmake`, `clang`. `pkg-config` is absent and was
not needed.

### The supply-chain fact worth naming

Depending on this crate requires **copying its entire `[patch.crates-io]` block
into the consumer's own workspace root**. Cargo applies patches only from the
top-level manifest, so a git dependency's own patch section is ignored — without
the copy, resolution fails:

```
error: no matching package named `ark-dlog-gadget` found
location searched: crates.io index
```

That block pins **three forked repositories**: `PolymeshAssociation/curve-trees`
(bulletproofs, relations, ark-ec-divisors, ark-dlog-gadget),
`PolymeshAssociation/crypto` (dock_crypto_utils, schnorr_pok), and
`PolymeshAssociation/arkworks-algebra` (twelve `ark-*` crates). Any Fiamora
service linking `polymesh-dart` inherits all of them, by branch rather than by
tag, and must keep them in step by hand.

### The licence question that is commercial, not technical

Linking `polymesh-dart` makes the linking work GPL-3.0. It is **GPL, not AGPL** —
so the obligation triggers on *distribution*, not on network use. Running the
chain service ourselves is clean. Shipping it to a white-label licensee is where
it bites. **Founder decision, flagged rather than assumed.**

---

---

## Q3 — key material, measured

| Item | Value |
|---|---|
| `init_params()` | 2,171,059 bytes, **3.24 s** — cached to disk, never regenerated per run |
| Account public key | **32 bytes** SCALE |
| Encryption public key | **32 bytes** SCALE |
| `AccountPublicKeys` (pair) | **64 bytes** |
| `AccountRegistrationProof` (1 account) | **195 bytes**, generated in **2.5 ms** |
| Determinism | same seed + path → identical keys (asserted) |
| Identity binding | proof verifies against its own identity, fails against another (both asserted) |

### A reproducible defect in the path a platform would reach for first

`MasterSeed::derive_account_keys(path)` produces keys whose registration proof
**does not verify**, while `AccountKeys::rand` and `AccountKeys::from_seed` both
do:

```
  isolating by key source:
    AccountKeys::rand        -> verifies
    AccountKeys::from_seed   -> verifies
    MasterSeed::derive m/0   -> FAILS: ProofVerificationError("Signature key proof verification failed")
    same identity            -> true
    different identity       -> false
```

Identity binding is correct in every case, so the proof machinery is sound and
the derivation is not.

**Suspected cause, from reading the source — labelled as suspected, not proven.**
`derive_account_keys` destructures `((acct_sk, acct_pk), (enc_sk, enc_pk))` from a
call whose generators are passed **`(enc_key_gen, sig_key_gen)`** — encryption
first. If `derive_keys` returns in argument order, the two keypairs are swapped,
which is exactly the symptom. It could not be tested from outside: `AccountKeys.enc`
is an `EncryptionKeyPair` and `.acct` an `AccountKeyPair`, so a caller cannot
exchange them — and worth noting for the bug report, both wrap scalars on the
**same curve**, so a swapped assignment inside the crate would not be caught by
the type system either.

**Why this matters beyond the spike**: hierarchical derivation from one master
seed is precisely the shape a platform holding many confidential accounts would
adopt. **Workaround in use here**: `AccountKeys::from_seed` per account, which
verifies. **Routed to the CA team** — see parked questions.

---

---

## Q4 — asset creation contract, limits, mutability

Measured from the live chain's own constants:

| Constant | Value |
|---|---|
| `maxAssetAuditors` | **2** |
| `maxAssetMediators` | **2** |
| `maxAssetEncryptionKeys` | 2 |
| `maxSettlementLegs` | 10 |
| `maxTotalSupply` | 281474976710655 (2⁴⁸−1) |
| `maxAssetDataLength` | 8192 |
| `maxSettlementMemoLength` | 256 |
| `maxBatchedProofs` | 10 |
| `minCurveTreeRootUpdateInterval` | 600000 ms (10 min) |
| `maxAssetCurveTreeRootAge` | 86400000 ms (24 h) |
| `maxAccountCurveTreeRootAge` | 172800000 ms (48 h) |

Auditors and mediators are **both optional individually**, but the error
`NoAuditorsOrMediators` enforces at least one of the two. A further constraint
from the protocol docs: *"if there is even 1 mediator ... there must be at least
1 encryption key available so mediators can decrypt what they are affirming"* —
which means **Fiamora being both auditor and mediator is the natural
configuration**, not a doubling-up.

`auditors` is a `BoundedBTreeSet<EncryptionPublicKey>`; `mediators` is a
`BoundedBTreeMap`, which is why affirmations carry a `key_index`
(`MediatorAffirmed(leg_ref, key_index: u8)`).

**Mutability after creation — OPEN, and a genuine puzzle.** The chain emits
`AssetUpdated(caller_did, asset_id, mediators, auditors)` and stores
`keys: "Mapping of Confidential Asset ID to its auditor and mediator keys"` —
but **no extrinsic in the v8 metadata emits it**. Either it arrives via
`submitBatchedProofs`, or it is reserved. Not resolved by reading; needs an
experiment or a question to the CA team.

### The curve-tree root ages are an operational constraint, not trivia

Proofs are built against a curve-tree root, and roots **expire** (24 h for the
asset tree, 48 h for the account tree, updated at most every 10 minutes). A proof
built against a stale root fails with `CurveTreeRootNotFound`. **Proofs have a
validity window**, which the real service's retry and queueing design must
respect.

---

---

## Q5 — how "settled" is reliably seen

**The state machine is four states, not three**, and this corrects the frame in
the charter:

- `SettlementStatus`: `Pending → Executed → Finalized`, or `Pending → Rejected → Finalized`
- `AffirmationStatus` (per leg, per role): `Pending | Affirmed | Rejected | Finalized`

**`Executed` does not mean the asset moved.** Per the protocol's own flow doc,
`Executed` means every required affirmation is in. The receiver must then submit
a **claim proof** (`receiverClaim`) and the sender a **counter update**
(`senderUpdateCounter`) before the settlement reaches `Finalized`.

So Fiamora's pending/settled/failed maps as:

| Fiamora | Chain |
|---|---|
| pending | `Pending`, **and `Executed`** — affirmed but not yet claimed |
| settled | `Finalized` (after `ReceiverClaimed`) |
| failed | `Rejected` → still needs cleanup before `Finalized` |

The authoritative signal is the event
`SettlementStatusUpdated(settlement_ref, status)`, with
`SenderAffirmed`/`ReceiverAffirmed`/`MediatorAffirmed`/`ReceiverClaimed` as the
leg-level detail.

---

---

## Q6 — timings, and the one that shapes the design

Measured on this machine (Apple Silicon, `cargo bench --bench leg_decrypt`,
release profile with `lto = "fat"`), decrypting one settlement leg:

| Amount (minor units) | Decrypt time |
|---|---|
| 0 – 100,000,000 (10⁸) | **0.001 s** (flat) |
| 10⁹ | 0.002 s |
| 10¹⁰ | 0.019 s |
| 10¹¹ | 0.032 s |
| 10¹² | 0.218 s |
| 10¹³ | **1.942 s** |
| 2⁴⁰ | 0.226 s |
| 2⁴¹ | 0.434 s |
| 2⁴² | 0.849 s |
| 2⁴³ | 1.750 s |
| 2⁴⁴ | 3.436 s |
| 2⁴⁵ | **6.800 s** — the bench stops itself here, "exceeded threshold of 4.0 secs" |

Criterion's own sampling of the flat region: **≈655 µs** per decryption,
consistent across amounts from 100 to 100,000.

**Decryption cost doubles with every bit of the amount above roughly 2³⁰.** This
is discrete-log recovery — the protocol docs say as much: *"amount and (when
encrypted) asset-id are chosen to be small enough that recovering the scalar from
a group element is feasible for authorized parties."* The cost is √n in the
amount, and the crate ships a `large_baby_steps` feature (on by default) that
trades memory for speed on exactly this.

### Why this is a design input, not trivia

**Fiamora, as auditor and mediator, decrypts every leg.** So the asset's
`decimals` choice directly sets the platform's per-leg CPU cost, superlinearly.
With the testnet convention of `decimals = 6`:

| Instrument value | Minor units | Mediator cost per leg |
|---|---|---|
| £1,000 | 10⁹ | 2 ms |
| £1,000,000 | 10¹² | 0.22 s |
| £10,000,000 | 10¹³ | **1.9 s** |

At `decimals = 2`, that £10M leg costs 2 ms instead of 1.9 s.

**Two things follow for SPEC-0004.** Choose the chain asset's `decimals` as small
as the instrument honestly allows — the mediator pays for magnitude on every
single leg, forever. And keep that decision **separate from the ledger's currency
registry** (iron rule 1): the chain's `decimals: u8` is a token-granularity
choice driven by decryption cost, not a currency's minor-unit scale, and
conflating them would import a performance constraint into the money model.

The pallet's own `maxTotalSupply` of 2⁴⁸−1 sits well past the point where a
single decryption takes minutes.

*(Not yet measured: proof generation time, and end-to-end settlement wall clock.
Those need the chain.)*

---

---

## Q7 — the reject path, and whether anything stays locked

**Something does stay locked, and the charter's phrasing assumes otherwise.**

A mediator rejection moves the settlement to `Rejected`. It does not unwind the
sender. The sender must submit a **revert affirmation**
(`senderRevertAffirmation`) to undo their earlier committed-to-send state
transition; only then can the settlement reach `Finalized`.

For Fiamora this is an operational obligation, not a detail: after a refusal,
**the platform must drive the sender's reversal or the investor's balance stays
encumbered.** That is a state the chain service has to own.

---

---

## Q8 — testnet onboarding

v8 severed KYC from identity, so "whatever CDD/onboarding testnet requires" turns
out to be: **get a DID.** That is all.

```
POST https://pnlytqkx.testnet-onboarding.polymesh.live
     {"targetAccount":"<SS58>"}
```

Returns a DID, seeds POLYX, and rate-limits with HTTP 429. On chain it surfaces
as `Identity.cdd_register_did` by a permissioned registrar. The new DID carries
**no** `CustomerDueDiligence` claim and `identity_getDidStatus` returns
`"Active"`. SS58 prefix 42, token decimals 6.

### Run, and verified on chain rather than from the HTTP reply

Three throwaway sr25519 signers were generated locally (mnemonics written to a
`0600` gitignored `.env`, never echoed), then onboarded one at a time:

```
$ curl -s -X POST -H 'content-type: application/json' \
    -d '{"targetAccount":"5GU5mGBydNV5EfCsD2U14Fjd6coKhdUv8XEj1oGFCcZYcexK"}' \
    https://pnlytqkx.testnet-onboarding.polymesh.live
{"success":true,"did":"0x56121724b1981ec1a2e093839294dc2556478d804e20dcf43d23de3770992deb",
 "targetAccount":"5GU5mGBydNV5EfCsD2U14Fjd6coKhdUv8XEj1oGFCcZYcexK"}
HTTP 200
```

Then asked the chain, because an HTTP 200 is not evidence:

```
chain: Polymesh Testnet  |  token: POLYX (6 dp)

issuer    5GU5mGBydNV5EfCsD2U14Fjd6coKhdUv8XEj1oGFCcZYcexK
  keyRecords : {"primaryKey":"0x56121724…992deb"}
  free POLYX : 100000000000 (100,000)
  CDD claims : 0 found for this DID

investor  5D743Tz1PTcLYMBQS1eJhtSWcKNRS2gibwG6D2Ci1vBRUqFk
  keyRecords : {"primaryKey":"0x4f444e6e…9ccea0"}
  free POLYX : 100000000000 (100,000)
  CDD claims : 0 found for this DID

platform  5E1w9hEhF3j7Ru31XwtxuWUfRemKF3YxL3sxQZWPT48eWW5s
  keyRecords : {"primaryKey":"0xea209119…4f7652"}
  free POLYX : 100000000000 (100,000)
  CDD claims : 0 found for this DID
```

**Measured, not merely reported: a v8 testnet DID carries zero CDD claims.** The
onboarding service issues an identity and 100,000 POLYX; it issues no
`CustomerDueDiligence`. Anything downstream that treats "has a DID" as "is
KYC'd" is reading the pre-v8 model — which is why, per Q10(c), the mediator's
signature is the only gate the chain enforces.

One pause of ~65 s between accounts avoided the rate limit; no 429 was hit.

*(An older endpoint at `urjfdjjfff.devnet-onboard.polymesh.dev` still appears in
a stale `.env.example` upstream; the one above came from the deployed bundle and
is the one that works.)*

---

---

## Q9 — on-chain identifier shapes (future column shapes)

All resolved from live metadata:

| Identifier | Shape |
|---|---|
| Confidential asset id | **`u32`** (sequential; `nextAssetId` was 3 at time of writing) |
| `SettlementRef` | **`[u8; 32]`** — derived from the settlement proof bytes |
| `LegRef` | `{ settlement: [u8;32], leg_id: LegId }` |
| `AccountPublicKey` | `CompressedAffine` → **`[u8; 32]`** |
| `EncryptionPublicKey` | `CompressedAffine` → **`[u8; 32]`** |
| `AssetDetails` | `{ total_supply: Balance, owner_did: IdentityId, data: BoundedVec<u8> }` |

The chain's own types are namespaced `polymesh_dart::bp::*` — **the public
GPL-3.0 crate is the source of the on-chain type definitions**, so a Rust service
built on it speaks the chain's native language without a translation layer.

### What is already on testnet

Three confidential assets exist (ids 0–2), all with **one auditor and zero
mediators**:

```
asset 0  DEMO1 / DEMO1 / 6 decimals   encKeys: [0xffeba5…], mediators: {}
asset 1  TEST-SC / SC123 / 6          encKeys: [0xffeba5…], mediators: {}
asset 2  TMS Confidential Demo / TMSC / 6   encKeys: [0x34436a…], mediators: {}
```

`data` is free-form JSON in a bounded byte vector — the existing assets use it
for `assetType` / `assetSubType` / `description`, one for a `schema` key. That
is a usable affordance for Fiamora's own asset metadata.

**A named risk, not a contradiction**: Fiamora's frame puts the platform on the
**mediator** path, and nobody on testnet is currently exercising it. The pallet
supports it fully (`mediatorAffirmation`, `MediatorAffirmed`, `MediatorRejected`,
`maxAssetMediators = 2`), and the crate's own test
`test_mint_and_transfer_with_mediator` covers it against the simulator — but we
will be early on that path against a real chain.

---

---

## The SCALE joint — verified, and the architecture holds

The single risk everything rested on: `polymesh-dart` builds the proof,
`polymesh-api`'s generated type is what the extrinsic takes, and nobody had
checked that one decodes as the other. Measured:

```
dart proof  : 195 bytes, self-verifies
DECODE      : OK — polymesh-api accepted polymesh-dart's bytes
re-encode   : 195 bytes
byte-identical round trip: true
```

The generated type is
`polymesh_api::polymesh::types::polymesh_dart::bp::keys::AccountRegistrationProof`
— the chain client's type tree mirrors the crate's own module path, because the
chain's types *are* the crate's types.

Both crates also **build together**, exit 0 — the `sp-*` version collision the
surveys feared does not occur, because `polymesh-dart` pulls its forked `sp-io`
only under a non-default feature.

**The Rust-native architecture is therefore confirmed, not assumed.**

### The chain client, chosen

`polymesh-api` 3.14 (Apache-2.0) over raw `subxt`: it ships generated bindings
for `pallet_confidential_assets` rather than requiring us to codegen and maintain
them, and `polymesh_v8` is a default feature.

One drift to know: the bundled metadata is spec **8000010**; live testnet is
**8001000**. The crate has a `download_metadata` feature that codegens against a
live node URL, which is the right setting for a service that must track the
chain.

### Dependency pinning

`polymesh-dart` is pinned by **rev `175cbcfce1c40023126124ed0a91223faa225f07`**,
not by branch. `main` moves, and a floating rev makes every byte count and timing
in this report unreproducible. Upgrades are deliberate from here.

---

---

## The Rust chain client exists — the feared gap is closed

Three of four surveys expected "there may be no mature Rust Polymesh client".
There is one:

**`polymesh-api` v3.14.0**, crates.io, **Apache-2.0**, published 2026-05-19 by
Polymesh's own maintainer. Default features are
`["std", "polymesh_v8", "rpc", "serde", "v14"]` — v8 by default, not opt-in. It
codegens the runtime API from bundled metadata that **contains
`pallet_confidential_assets`**, with every extrinsic and proof type. A
`download_metadata` feature codegens against a live node URL, so it can track
testnet's actual specVersion rather than the bundled one. Transport is
`jsonrpsee`; signing is `subxt-signer`.

So the service is one binary with two dependencies:

| Concern | Crate | Licence |
|---|---|---|
| Proofs, keys, leg decryption, client-side state | `polymesh-dart` (git, pinned) | **GPL-3.0** |
| Extrinsics, storage reads, events, signing | `polymesh-api` 3.14 | Apache-2.0 |
| Durable state + curve-tree mirror | Postgres via `sqlx` (the crate ships `sqlx` impls) | — |

**The one joint everything rests on** — `polymesh-dart`'s proof types
`.encode()`d, then `Decode`d into `polymesh-api`'s generated types — was this
survey's highest-named risk. It is verified above, byte-identically, on the first
attempt (see "The SCALE joint"). What reading predicted, measurement confirmed:
`BoundedVec` encodes identically to `Vec`, and the `DartLimits` generic changes
decode-time validation rather than bytes.

### Two more costs worth naming now

- **No orchestration layer ships.** The pleasant API in the repo — `DartUser`,
  `DartChainState`, `issuer.mint_asset(...)`, `decrypt_leg` — is ~2,520 lines of
  **test harness** in `tests/common/mod.rs`, not library code. What ships is the
  raw `CurveTreeLookup` / `CurveTreeBackend` / `AsyncCurveTreeBackend` traits.
  The mirror, the state store and the leaf-index commit loop are ours to write.
  **This is the largest hidden cost in the slice.**
- **An unlicensed transitive dependency.** `PolymeshAssociation/curve-trees`
  (branch `polymesh`) has **no LICENSE file and no detected licence**;
  `bulletproofs/Cargo.toml` says MIT while `relations`, `ark-ec-divisors` and
  `ark-dlog-gadget` declare **no licence field at all**. It is unavoidable — it
  arrives through the `[patch.crates-io]` block. The other forks
  (`crypto`, `arkworks-algebra`) are Apache-2.0.

---

---

## Q10 — what contradicts the frame

Four independent surveys — the crate, the developer docs, the reference UI, and
the live chain — reached the same three walls from different directions. That
convergence is itself part of the finding. Stated plainly, and not absorbed.

### (a) "The chain is the register of TOKEN HOLDINGS" is false here

There is no balance storage item in the confidential-assets pallet — not
plaintext, not encrypted. Value exists only as 32-byte curve-tree commitments
plus a nullifier set, and commitments are **unlinkable by design**: every
transition burns a nullifier and appends a freshly re-randomised commitment. You
cannot enumerate "all holders of asset X" or "all assets of account Y" even
holding every key.

So the register of holdings is **Fiamora's own database**, reconstructed from
decrypted legs and replayed transitions. The chain is a settlement-finality and
integrity oracle, not a register you can read.

**This relocates the frame rather than killing it** — but `chain` stops being a
thin RPC wrapper and becomes a projection maintainer with a first-class
durability and backup requirement. That is a materially larger module than
ADR-0002 describes, and in phase 2 it carries custody-grade data-loss
consequences: the reference UI states outright that it cannot rebuild state from
the chain. One softening note, unverified: registration randomness is PRF-derived
from the account secret plus (identity, asset id, counter), and the docs claim
this makes state *"recoverable by ledger scanning"* — so recovery may be possible
in principle and merely unimplemented. **Worth a founder question.**

### (b) Mediator + auditor + claim issuer is three roles, and they may not fit

- **Auditor** = a bare `EncryptionPublicKey`. Passive; no on-chain action.
- **Mediator** = a *pair* `(AccountPublicKey, EncryptionPublicKey)`. Active;
  generates and submits a ZK affirmation per leg; addressed on-leg by
  `key_index: u8`.
- **Trusted claim issuer** = an `IdentityId` on pallets the confidential pallet
  never consults.

Nothing on chain links the three. The docs say a mediator *"possesses all auditor
capabilities"*, so holding both is natural rather than doubled-up — and the slot
arithmetic, feared combined, was closed by measurement on asset 3 (see slot
economics above): the mediator entry maps to an index into `encKeys`, one key
serves both roles at the cost of one slot, and a regulator or BYO-auditor seat
survives. What remains live in this item is the mutability half.

And both seats are fixed at `create_asset` with **no update extrinsic**: no
rotation, no adding a regulator later, no removing Fiamora if a tenant leaves, no
recovery if a key is lost. (The *plaintext* asset pallet has
`add_mandatory_mediators`/`remove_mandatory_mediators` and is freely mutable; the
confidential side does not.) This is the same puzzle as the unreachable
`AssetUpdated` event recorded under Q4 — mutation looks planned but is not
shipped.

### (c) Per-tenant KYC standing — the mechanism holds; three premises do not

The founder's mechanism is *"per-tenant KYC standing survives the chain's global
identity BECAUSE the mediator enforces the tenant's standing at settlement
time."* The mechanism survives. Its premises need correcting:

- **Chain identity is singular, global, and baked into the cryptography** — not
  attached beside it. `AccountRegistrationProof` binds keys to `identity: &[u8]`,
  and `hash_identity()` folds the DID into the account state commitment. Two
  tenants onboarding the same beneficial owner either share one DID (and are
  correlatable) or hold two DIDs (and standing genuinely does not transfer).
  There is no third option.
- **The claim layer has gone quiet.** `Identity.ClaimAdded` has fired zero times
  since block 25,000,000 — the v8 cutover. New DIDs carry no
  `CustomerDueDiligence` claim. Anything reading "has a DID" as "is KYC'd" is
  reading the pre-v8 model.
- **The confidential pallet has zero ComplianceManager integration** — no claims,
  conditions, venues, portfolios or trusted issuers, and not one
  compliance-related error variant. "compliance.evaluate() and then the chain
  enforces it" does not hold. The chain enforces exactly one thing: the
  mediator's signature.

**The frame survives in its strongest reading, and gets more demanding.** Because
the mediator vote is the *only* gate, Fiamora's off-chain per-tenant standing is
not an additional layer — it is the entirety of the enforcement, re-expressed as
a signature. **Iron rule 4 becomes more load-bearing here, not less**: the
persisted verdict is the only thing standing between an ineligible investor and a
settled trade.

Three consequences for SPEC-0004:

1. **Mediator scope is per-asset and global.** One key gates every settlement of
   that asset for every holder on the network — including counterparties Fiamora
   never onboarded and has no KYC basis to judge. There is no way to say
   "mediate only legs where one side is our tenant".
2. **Per-tenant mediator keys do not scale.** At most 2 mediators per asset means
   at most 2 tenants per asset. A single shared Fiamora mediator key is the only
   workable shape — which makes Fiamora's mediator identity global rather than
   per-tenant.
3. **The mediator is not a pre-trade gate.** Affirmations are unordered and the
   sender is typically debited before the mediator looks. It gates the settlement
   *completing*, not value leaving an account.

### (d) "From the outset" is a founder ruling, not an engineering answer

The pallet is testnet-only and absent from the mainnet runtime. The vendor states
it *"remains pre-release and awaits security audit completion before production
use"* and that one should *"expect the interface to continue changing"*. Lifetime
usage on testnet: 46 confidential extrinsics, 3 assets, 4 settlements, last
activity roughly 11 days stale — and the runtime has already upgraded past the
specVersion those runs executed under.

Compatible with phase 0a's non-custodial testnet scope. Not compatible with a
product commitment.

### (e) Minting is not confidential

`AssetMinted` carries amount and total supply in the clear. `AssetCreated`
publishes name, symbol, decimals, metadata **and the full auditor/mediator key
sets**. Issuance and total supply are public; only holdings and transfers are
private. Anyone modelling "the cap table is private" should read this twice.

### (f) An iron-rule-1 landmine in the reference code

`confidential-assets-ui`'s `toSmallestUnit()` does `parseFloat(decimalAmount)`
then `Math.floor(amount * Math.pow(10, decimals))` — on the live send path. That
is exactly the pattern iron rule 1 forbids. Do not port it, and keep the asset's
`decimals: u8` away from the ledger's currency registry.

### What does NOT contradict the frame

*"Our ledger is the register of MONEY, and orders are the join between them"* is
untouched — and strengthened. The chain refuses to be a readable register of
anything, so the join necessarily happens in Fiamora.

---

---

## The blocker, as it actually happened — including what I got wrong

This section is the record rather than the tidy version, because the tidy version
would teach the wrong lesson.

### The symptom

`registerAccounts` failed with `InvalidProof` on every attempt, while the proof
verified locally. Four hypotheses were eliminated by experiment, each costing a
real extrinsic and a fee:

| # | Hypothesis | Outcome |
|---|---|---|
| 1 | Stale bundled metadata (8000010 vs live 8001000) | **Real, and fixed.** It caused `BadProof` — a *signature* error. `download_metadata` resolved it, and the error changed. |
| 2 | Locally-generated DART parameters differ from the chain's | **No.** Byte-identical for the chain blob's full length. |
| 3 | Wrong limits generic — `()` vs `PolymeshLimits` | **No.** Encoding changed 195→202 bytes; error unchanged. |
| 4 | Encryption key must be registered first | **No, and the opposite.** `registerAccounts` registers both. |

### The hypothesis I published, and withdrew

With those four dead, I proposed a fifth: that testnet's **off-chain verifier
worker was not running**. The evidence I offered was
`currentWorkerSessionId = null`, read from chain storage, plus the pallet's
`NoCurrentWorkerSession` error variant and its `submit_and_wait(VerifyDartAssetRequest…)`
call.

**That was wrong, and it was corrected by the Confidential Assets team.**

- Proof verification **always runs**. It is a host function present in every
  node, with a runtime fallback.
- **`currentWorkerSessionId` is block-scoped.** It is cleared within the block,
  so an external client reading it will see `null` **always** — regardless of
  whether anything is working.

So my measurement measured nothing. The storage item I pointed at cannot
distinguish a healthy chain from a broken one, and I read a constant as a signal.
I labelled the causal chain "evidenced but not proven" at the time, which was the
right hedge and not a substitute for the check I did not do: asking whether the
value could ever be non-null from where I stood.

**`ts/check-worker.mjs` is kept in the spike branch deliberately**, with a header
saying it measures nothing and why. A deleted mistake teaches nobody; a labelled
one teaches the next person who reaches for that storage item.

### The actual cause

Version skew. The prover was built against `main`; the deployed verifier matches
`dart-v0.1.0`. Re-pinning fixed it on the first attempt — see the version
doctrine above.

**The lesson worth carrying**: with four hypotheses dead and one plausible story
left, the story felt like a conclusion. It was a hypothesis with a hole in it,
and the hole was that I never checked whether my instrument could read anything
at all.

---

## Custody — what is proven, and what is deliberately not decided here

**Proven**: a single master secret restores every account. Per-account keys were
dropped and re-derived from the master alone, and every public key came back
identical. That is the property the custody slice needs.

**Also true, and load-bearing**: everything proven in this spike is
**server-side proving**. The platform holds the master secret, derives every
account key, and builds every proof. **Client-side proving — where the investor's
key never leaves their device — is a different architecture**, not a
configuration flag: it changes where keys live, what the platform can decrypt,
what a lost device costs, and what the mediator can see.

**The custody posture itself is a spine ruling, not this report's call.** This
report records what is feasible and what it costs; which posture Fiamora adopts
belongs to SPEC-0004 and the custody slice.

**One caveat on the derivation, recorded rather than buried**: our path is
`HKDF(master, label) → AccountKeys::from_seed`. That is **not** the crate's own
`MasterSeed::derive_account_keys("m/i")` path — the two derive different keys,
and we use ours because the crate's is defective (appendix below). Which scheme
becomes permanent is an explicit decision for the custody slice, especially once
upstream fixes the crate's own hierarchy.

---

## Open upstream items

All four sit with the Confidential Assets team via the founder's channel. None
blocks the tracer slice from starting.

| Item | Status |
|---|---|
| **`derive_account_keys` reverse-order defect** | **CONFIRMED UPSTREAM** (Lovesh, 23 Aug) — see appendix |
| **The `AssetUpdated` ghost** | Parked. The event is defined and carries mediators/auditors, but **no extrinsic in the v8 metadata emits it**. Either it arrives via `submitBatchedProofs` or it is reserved. |
| **Mediator/auditor mutability** — and the lost-key scenario | Open, and the more consequential half. Seats are fixed at `create_asset` with no update path: no rotation, no adding a regulator later, no removing Fiamora if a tenant leaves. **And no recovery if a mediator key is lost** — which, since the mediator gates every settlement of that asset, would strand the asset permanently. |
| **`curve-trees` licensing** | Open. Branch `dart-v0.1.0` of `PolymeshAssociation/curve-trees` has **no LICENSE file**; `bulletproofs` declares MIT while `relations`, `ark-ec-divisors` and `ark-dlog-gadget` declare **no licence field at all**. It is unavoidable — it arrives through the patch block. |

---

## Follow along

- **Subscan (testnet)**: <https://polymesh-testnet.subscan.io/> — every block
  linked in the loop section above.
- **Hosted confidential-assets UI**: <https://testnet-confidential.polymesh.live/>
  — import the observation-deck keys and watch **asset 3 (FSPK)**. The keys are
  in a gitignored local file whose path was reported separately; they are not in
  this repository, this report, or any PR.

---

## Actuals against the plan

| | Planned | Actual |
|---|---|---|
| Sessions | "a few" | four working sessions |
| Wall clock | — | ~6 h |
| POLYX spent | — | **~0.0013 POLYX** of 300,000 faucet — six extrinsics at ~218,152 units each |
| Rust build (cold, full fork set) | unknown | **67 s**, 200 crates |
| Steps completed | 01–07 | **01–04b**; 05–07 not run |

**What ran under**: the chain client question, feared by three of four surveys as
a possible dead end, cost about an hour — `polymesh-api` exists, is Apache-2.0,
and carries confidential assets in its bundled metadata. The SCALE joint, named
as the single highest risk, verified byte-identically on the first attempt.

**What ran over**: the `InvalidProof` blocker consumed roughly a session and a
half, of which the last third was spent on a hypothesis that could not have been
true. Testnet onboarding, feared as the CDD unknown, was one HTTP POST.

**What was not budgeted at all**: the orchestration gap. The pleasant API in the
crate's tests is test harness, not library, and discovering that at step 05 is
why 05–07 did not run. It is the single largest item the tracer inherits.

---

## What the tracer slice inherits

Working, proven, and reusable as-is:

1. **A verified proof→extrinsic path.** `polymesh-dart` (GPL-3.0, pinned by SHA
   to the verifier's version) for proofs, `polymesh-api` 3.14 (Apache-2.0) for
   chain I/O, joined by SCALE with a byte-identical round trip.
2. **The curve-tree replica**, with its root-equality check. Swap
   `CurveTreeMemoryBackend` for Postgres and the shape is unchanged.
3. **The derivation scheme** — `HKDF(master, label) → from_seed` — with the
   single-master restore demonstrated.
4. **Testnet onboarding**, one POST, and the knowledge that a v8 DID carries no
   CDD claim.
5. **A live asset to settle against**: id 3, FSPK, decimals 0, platform as
   auditor and mediator, 1,000 tokens minted to the issuer.
6. **The version doctrine**, and the build recipe that goes with it: pin the
   crate by SHA, copy that rev's patch block, codegen metadata from the live node.

The tracer's **first deliverable** is the settlement orchestration this spike
stopped short of: sender/receiver/mediator affirmation and receiver-claim against
the raw proof types, and with it the two artefacts the report owes —
**the per-state vantage table** (what sender, receiver and mediator/auditor can
decrypt at Pending, Executed and Finalized) and **the refusal arc** (balance and
encumbrance before reject, after reject, after the sender's revert).

## What dies with the spike

- `services/chain-spike/` in its entirety. The branch never merges.
- The three throwaway identities and their keys. **Burned** — never reused, on
  any network.
- `ts/*.mjs` — the polkadot.js drivers were scaffolding for reading metadata and
  decoding dispatch errors precisely. Their findings live in this report; the
  scripts do not survive. (`check-worker.mjs` survives only in the branch, as a
  labelled monument to a wrong measurement.)
- The `()`-vs-`PolymeshLimits` and BadProof detours, which are recorded here so
  nobody pays for them twice.

---

# Appendix — bug report, paste-ready

**Status: CONFIRMED UPSTREAM.** Reported via the founder's channel 23 Aug 2026;
confirmed the same day by Lovesh of the Confidential Assets team: the underlying
call **returns its results in reverse order**, the defect is **specific to that
call**, and it **is present in the deployed version**.

**Scoping — why this had not surfaced before**: the Confidential Assets web UI
does not use master-seed derivation. This spike appears to have been the API's
**first consumer of that path**.

---

### `MasterSeed::derive_account_keys` produces keys whose registration proof fails

**Affects**: `polymesh-dart`, branch `dart-v0.1.0`
(`bbfb31e3b1edacb860ba87d5862437b67aac391a`) and `main`
(`175cbcfce1c40023126124ed0a91223faa225f07`) — identical behaviour on both.

**Summary**: keys produced by `MasterSeed::derive_account_keys(path)` produce an
`AccountRegistrationProof` that fails its own `verify()`. Keys from
`AccountKeys::rand` and `AccountKeys::from_seed` verify correctly.

**Reproduction** (identical output on both revs):

```
  isolating by key source:
    AccountKeys::rand        -> verifies
    AccountKeys::from_seed   -> verifies
    MasterSeed::derive m/0   -> FAILS: DartBulletproofsError(
                                 ProofVerificationError("Signature key proof verification failed"))
    same identity            -> true
    different identity       -> false
```

Identity binding behaves correctly in every case (a proof verifies against its
own identity and fails against another), so the proof machinery is sound and the
derivation is not.

**Suspected cause** (confirmed by the team as the reverse-order return):
`derive_account_keys` destructures

```rust
let ((acct_sk, acct_pk), (enc_sk, enc_pk)) =
    self.0.derive_keys::<_, Blake2b512>(path.as_bytes(), 0, enc_key_gen, sig_key_gen);
//                                                          ^^^^^^^^^^^  ^^^^^^^^^^^
//                                                          enc first    sig second
```

from a call whose generators are passed encryption-first, while the destructuring
binds account-first.

**Hardening note, offered because the type system did not help here**: the two
key pairs wrap scalars and points on the **same curve**, so a swapped assignment
is invisible to the compiler and cannot be tested from outside — `AccountKeys.enc`
is an `EncryptionKeyPair` and `.acct` an `AccountKeyPair`, so a caller cannot
exchange them to probe the hypothesis. **Distinct internal types for the two key
roles would be the only compile-time witness.** A unit test asserting that
`derive_account_keys` output produces a verifying `AccountRegistrationProof`
would also have caught it.

---

### Open items on this defect

1. **Do the WASM bindings re-swap?** If the bindings compensate for the reversed
   order somewhere, fixing the Rust call could break them. Worth checking before
   the fix lands.
2. **Fix vehicle and version** — which branch, and which deployed rev first
   carries it.

### Our adoption rule, in both directions

- **Do not adopt the fix until it is confirmed on the deployed rev.** The prover
  pins to the verifier; adopting a fixed derivation against an unfixed verifier
  reintroduces exactly the skew that cost this spike a session.
- **Never adapt to the reversed order.** Writing an adapter that swaps the pair
  back would work today and **break silently at the moment upstream fixes it** —
  the failure mode being wrong keys that still look like keys.
- **Our ground is unchanged either way**: `HKDF(master, label) → from_seed`, which
  verifies on both revs and does not touch the defective path.
