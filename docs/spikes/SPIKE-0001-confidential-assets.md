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

## Still open

Q3 (key serialisation round-trip), Q6 (timings), Q8 (testnet onboarding), Q10
(contradictions) — plus the seven-step loop itself, which has not yet been run
against testnet. The crate's `tests/simple_mint_and_transfer.rs`
(`test_mint_and_transfer_with_mediator`) is the executable spec for steps 02–07
and maps onto them almost exactly; what it does **not** do is submit anything to
a real chain.
