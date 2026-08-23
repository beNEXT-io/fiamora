# SPIKE-0001 — Polymesh Confidential Assets: build the seed

**Status**: in progress. Loose mode — the deliverable is knowledge plus a
working seed, not hardened code.
**Branch**: `spike/confidential-assets` (never merges; only this file does).
**Scope boundary honoured**: every finding below comes from PUBLIC sources —
the `polymesh-dart` repository, the live Polymesh testnet, and public docs. The
private proof-server repository on this machine was not opened, listed, built
or cited at any point.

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

## THE LOOP — blocked at step 02, and the blocker is environmental

Steps 01 and 02's off-chain half are done. Step 02's **chain** half is blocked by
something outside our code, and it is recorded here rather than fought (charter:
a named blocker is a spike result).

### What works

```
$ node submit-reg.mjs proofs.env enc
signer: 5GU5mGBydNV5EfCsD2U14Fjd6coKhdUv8XEj1oGFCcZYcexK
submitting registerEncryptionKeys…
  in block 0x4f31e246b01a1287…
  event: confidentialAssets.EncryptionKeyRegistered
  event: system.ExtrinsicSuccess
```

**The first confidential-asset write to testnet succeeded.** The whole path is
proven end to end: HKDF derivation → `polymesh-dart` proof → SCALE encode →
extrinsic → signed → included → event emitted.

### What does not

`registerAccounts` fails, every time:

```
  DISPATCH ERROR: confidentialAssets.InvalidProof
  docs: Invalid proof provided.
```

The proof verifies locally (`proof.verify(&identity)` → `true`) and the chain
rejects it. Eliminated by experiment, each costing a real extrinsic and fee:

| Hypothesis | Result |
|---|---|
| Stale bundled metadata (spec 8000010 vs live 8001000) | **Real, and fixed** — it caused `BadProof` (a *signature* error). `polymesh-api`'s `download_metadata` feature, codegenning against the live node, resolves it. Different error afterwards. |
| Locally-generated DART parameters differ from the chain's | **No** — measured byte-identical for the chain blob's full length; the chain's copy is simply 328 bytes shorter, missing the trailing structure `load_params` expects (which is why `load_params` rejects the chain's own cache). |
| Wrong limits generic — `()` vs the chain's `PolymeshLimits` | **No** — `PolymeshLimits` is exported by the crate; rebuilding the proof with it changes the encoding from 195 to 202 bytes and the error is unchanged. |
| Encryption key must be registered first | **No, and the opposite** — `registerAccounts` registers **both** the account and its encryption key; `registerEncryptionKeys` is only for auditor/mediator keys that never hold assets. Registering separately first yields `EncryptionKeyAlreadyRegistered`. |

### The likely cause, evidenced but not proven

The pallet does not verify proofs inline. `register_accounts` calls
`submit_and_wait(VerifyDartAssetRequest::AccountRegistration { did, proof })` —
verification is delegated to an **off-chain worker**. The pallet carries a
`NoCurrentWorkerSession` error variant, and:

```
currentWorkerSessionId = null
```

**There is no active verifier worker session on testnet.**

That is consistent with everything observed: `registerEncryptionKeys` succeeds
(it does not need the worker), `registerAccounts` fails, and lifetime testnet
usage stands at 46 confidential extrinsics with activity roughly eleven days
stale.

**Stated honestly**: the dispatch error is `InvalidProof`, not
`NoCurrentWorkerSession`, so the causal chain is a well-evidenced hypothesis
rather than a proven one. It is the only hypothesis left standing after the four
above were eliminated by experiment.

### What this means for the spike

Steps 03–07 cannot run against testnet while the verifier worker is down —
every one of them submits a proof through the same path. **Routed to the
founder's CA channel** rather than ground against. The remaining loop is
written and ready to run the moment a worker session exists.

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
capabilities"*, so holding both is redundant — and possibly unaffordable, because
`MaxAssetEncryptionKeys = 2` is documented as *"(mediators + auditors)"*. If that
cap is combined, **Fiamora-as-both consumes an asset's entire key budget
forever**, leaving no seat for a regulator, transfer agent, or counterparty
compliance function.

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

**The one joint everything rests on is unverified**: `polymesh-dart`'s proof
types `.encode()`d, then `Decode`d into `polymesh-api`'s generated types. Reading
says it works — `BoundedVec` encodes identically to `Vec`, and the `DartLimits`
generic changes decode-time validation rather than bytes. **Inferred, not
measured.** It is a one-hour offline experiment and it is the next thing to run.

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

## Two questions for the Confidential Assets team

Both are answers rather than experiments, and both change the product more than
any code in this spike will:

1. **The licence of `curve-trees` and its sub-crates**, and whether a non-GPL
   client path is planned or possible.
2. **Whether mutable auditors/mediators are on the roadmap** — the defined but
   unreachable `AssetUpdated` event suggests they are. Immutable seats mean no
   key rotation, no adding a regulator later, and no recovery from key loss.

---

## Still open

Q3 (key serialisation round-trip), Q6 (timings), Q8 (testnet onboarding), Q10
(contradictions) — plus the seven-step loop itself, which has not yet been run
against testnet. The crate's `tests/simple_mint_and_transfer.rs`
(`test_mint_and_transfer_with_mediator`) is the executable spec for steps 02–07
and maps onto them almost exactly; what it does **not** do is submit anything to
a real chain.
