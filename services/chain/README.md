# `services/chain` — the Custody & Chain Gateway sidecar

The one process in this system that holds key bytes (SPEC-0004 C8) and the only
one that talks to Polymesh. ADR-0017 places it here; SPEC-0004 is the plan of
record for what it does.

**PR 3 built the service. It reads, and it signs nothing.** It derives keys,
syncs the curve-tree replica, and refuses when its replica's root disagrees with
the root the chain published. There is no submitter, no extrinsic and no
signature anywhere in the crate — that is PR 4.

```
services/chain/
├── Cargo.toml          the workspace, and the [patch.crates-io] block (C59)
├── rust-toolchain.toml pinned, for the same reason the DART rev is
├── gateway/            the crate: config, keys, replica, chain client
├── .env.example        the contract: every key, empty values
└── .env                the values, 0600, gitignored by name — NEVER committed
```

## Running it

```bash
cargo run --bin chain-gateway -- config-check       # offline; validates and exits
cargo run --bin chain-gateway -- chain-info         # the PR 3 founder checkpoint
cargo run --bin chain-gateway -- emit-health-json   # a C55 capture of the real shape
```

`chain-info` prints the version pair, builds the replica, states whether its root
matches the published one, and reports both root ages against their windows. Point
`CHAIN_NODE_WS` at a dead endpoint and it refuses in about two seconds with the
endpoint named — loudly, rather than hanging.

## The build recipe is the doctrine

**The prover pins to the verifier by SHA, with the verifier's own patch block
(C59).** Since chain chore 9, `polymesh-dart` 1.0.1 is pinned to
`022cee37319a338b3a06e5f0eb3b2b997c83e231`, tag `dart-v1.0.1`. That is the
revision Polymesh v8.2.1 (runtime spec 8_002_010) pins in its own
`Cargo.lock` at the release tag `v8.2.1` (`f304ddc`, the squash of
PolymeshAssociation/Polymesh#2035, 25 November 2026): five commits on v1.0.0
(#29, #30, #32, #33, #34), a fix from the bug bounty. No API the gateway uses
changed, so the move needed no code; this pin's own `save_params` is
2,167,217 bytes, where v1.0.0's was 2,171,190.

The workspace root's `[patch.crates-io]` block is the NODE'S, from Polymesh's
root `Cargo.toml` at the tag `v8.2.1`: every fork on tag `dart-v1.0.1`, as the
node's block has it, with the seven crates its block names that ours lacked
under v0.1.0. `ark-host-msm-impl` is unused in our graph and stays because the
node has it (R-79). The node's `sp-crypto-hashing` entry, its own
de-duplication for subxt, is not DART's and is not copied; nor are its three
`polymesh-dart` lines, since our dependency pins that repository by `rev`.
`polymesh-dart`'s own manifest names other branches (`polymesh`, `main`,
`polymesh-master`), which is why it is not the source.

A branch moves, and so can a tag (`dart-v1.0.1` moved before the release,
from `313a413` to `022cee3`, by the architect's reading of 24 November), so
the lock is the pin. `Cargo.lock` resolves the four repositories
to the node's revisions: polymesh-dart `022cee3`, curve-trees `778bb7b`,
crypto `3b095f4` and arkworks-algebra `2380877`.
`version.rs`' `the_lockfile_resolves_the_constellation_the_verifier_was_built_with`
reads the lockfile and asserts all four, so a `cargo update` that moves a tag
or a branch is red in the suite, not `InvalidProof` on a walk. The v1.0.x line
does not descend from the v0.1.0 line below: the branches forked at `c9dc01d`.

**Before it, DART v1.0.0** (chain chores 7 and 8): `polymesh-dart` 1.0.0 at
`406b8349e9cffeaaa48b854573f62286d6b37b7c`, branch `dart-v1.0.0`, the revision
Polymesh v8.2.0 (spec 8_002_000) pinned in its `Cargo.lock` at `develop`
`5a69307` (PolymeshAssociation/Polymesh#2012), confirmed with the Confidential
Assets team on 10 November; the patch block on branch `dart-v1.0.0`, the lock
at curve-trees `bac76fa`, crypto `3b095f4` and arkworks-algebra `ece0f9c`.

**Before it, DART v0.1.0:** `polymesh-dart` was pinned to `76f766f732fbf…`,
branch `dart-v0.1.0` (PR 11, R1; `bbfb31e3b1eda…` from SPIKE-0001 to PR 10),
and the workspace root carried that revision's `[patch.crates-io]` block
verbatim (unchanged across that move: the range touched `Cargo.lock`,
`src/bp/leg.rs` and `src/bp/leg/instant.rs` only). **The pairing, stated (PR 9b) and re-stated (PR 11):** the deployed
testnet runtime pinned `polymesh-dart` at `c9dc01d` — unchanged from v8.1.0 (tag
commit `6041f9f8e511a49013f3bda92090ffbba75e1b95`, runtime spec 8001000) to
v8.1.1 (tag commit `356b7fe88ca5491b4217434fdaa48434f6f69d3e`, runtime spec
8001010) — and `bbfb31e3` is that commit plus one manifest-only commit
(`Cargo.toml`/`Cargo.lock` branch names, no source); proofs built here were
accepted at nonces 165–177 on runtime 8001000 and the pin did not move at
8001010 — a pairing measured, not a coincidence. **The row for v8.1.2, read from
its `Cargo.lock` (PR 11, ADR-0009's pairing entry):** tag commit
`d44a84c1634d2fa6e0b3c690c569f43345683a1d` · runtime spec **8_001_020** ·
`polymesh-dart` branch `dart-v0.1.0` · pin **`9df3109dad012884fcec31eccb848a8a8996ead6`**
(`Cargo.lock:10800–10802`, three crates alike; `Cargo.toml:39–41`) — beside the
vendored spec **8001020**, vendored on 21 September 2026 after testnet moved
(under 9b's rule, `runtime_at(hash(b−1))`: #25959541 was executed by 8001010
and carried the code change; #25959542 is the first block executed by 8001020;
the watcher's crossing line is the measured statement). `9df3109` is
`bbfb31e3` plus one lockfile commit and one source commit
(`src/bp/leg/instant.rs`, the instant path this service does not use; nothing
under `dart-bp/` — the circuits and the settlement proof are the verifier's,
unchanged), so the format the vendored bindings sign against is the format
`bbfb31e3` builds; the gateway's pin moves to `76f766f` — two wrapper-API
commits past `9df3109`, zero `dart-bp` change — at G3's first commit (R1),
before any act is raised on the new runtime. The two earlier tag commits were
read through `gh api repos/PolymeshAssociation/Polymesh/git/ref/tags/v8.1.0`
and `…/v8.1.1` on 16 September 2026 (PR 10), v8.1.2's on 21 September: all are
lightweight tags on commits, each release's `target_commitish` equals its
tag's commit, and the v8.1.1 release body names `spec_version` 8001010; no
release body names a build commit, so the tag ref is the corroboration. **Both halves are required**:
cargo applies `[patch.crates-io]` only from the top-level manifest, so without it
`ark-dlog-gadget` does not resolve at all; and the block is versioned with the
DART branch, so `main`'s block against the `v0.1.0` crate fails with 29 compile
errors. Building against the wrong revision produces `InvalidProof`; building with
the wrong patch block does not compile.

**The client.** Since chain chore 8 the gateway signs and reads through
`polymesh-api-client` 3.15.1, with its bindings generated by
`polymesh-api-codegen` 3.9.1 under the 3.8 macro, and `version.rs`' lockfile
test holds both. Below 3.15.1 the client signs each extrinsic as mortal against
the best block, so one dies when the chain replaces its tip (three of the first
ten at the walk of 14 November 2026); below 3.9.1 the codegen generates a bare
`u32` for `SettlementLegCount`, which the chain stores as `Compact<u32>`, and
every live read of it fails with *Not enough data to fill buffer*.

**Metadata.** The bindings are generated from ONE vendored file,
`gateway/metadata/polymesh.meta`, with its record beside it
(`polymesh.meta.json`: spec, chain, transaction version, byte count); the
preflight compares the live node against the record and REFUSES a mismatch at
every node-dialling command's boot (P29-refusal), because signing against stale
metadata fails with `BadProof` — *"Invalid proof provided"*, which reads as a
zero-knowledge failure and is a **signature** error. `polymesh-api`'s
`download_metadata` is never used: it dials a node inside a proc macro at compile
time and bakes the result into an artefact cargo never invalidates — stale while
reporting itself fresh. The file is refreshed by a person, in a diff:
`cargo run --bin chain-gateway -- vendor-metadata`, then commit BOTH files —
or, when the artifact has been moved aside and the crate no longer builds,
the last built binary: `./target/debug/chain-gateway vendor-metadata` (PR 11's
re-vendor, 21 Sep 2026). The command overwrites the pair in place, so copy it
under `metadata/prior/` as `polymesh-<spec>.meta` and `.meta.json` first; and
the `cargo run` that vendors built its binary before the files changed, so
`cargo build --bin chain-gateway` again before `serve` (chain chore 2, R-46).
The vendored spec is 8001030 since chain chore 2 (testnet v8.1.3, upgraded
30 Oct 2026 at block 26,495,436; 500,613 bytes, transaction version 8); the
specs it replaced — 8001000 (PR 9b's prior), 8001010 (PR 9b's vendored,
498,806 bytes) and 8001020 (PR 11's vendored, testnet v8.1.2, 498,888 bytes),
each moved byte-identical — are kept under `metadata/prior/` as the fixtures
the cross-spec equality test loads — nothing at boot or codegen reads `prior/`.

**Since chain chore 7 the vendored spec is 8002000** (v8.2.0, DART v1.0.0).
Its first file came from a tree, not a dialled node, because no node at 8002000
existed to dial: Polymesh's own `.metadata/polymesh_testnet/8002000.meta` at
`develop` `5a69307` (514,764 bytes, git blob `093036eb`, sha256
`9ab4a0f3…dba3`). One spec number then carried three runtimes — that file, a
node of `df73b93` (515,880 bytes) and the release — so on 13 November, with the
tag `v8.2.0` cut (`b3a8845`) and Testnet upgraded to it, the pair was vendored
again **from Testnet itself**: 517,778 bytes, transaction version 8, sha256
`c0d62303…1ef4`. A node of the release's image
(`polymeshassociation/polymesh:8.2.0-testnet-debian`, digest
`sha256:7c1f7861…5e73`, `--chain testnet-dev`) served the same bytes under
`cmp`. Against the file it replaced the structural diff is additions alone —
#2031's `CachedDartParametersVersion`, #2021's per-NFT freezes, and the
errors and storage `develop` added since `5a69307` — and nothing the bindings
name moved. The replaced file was kept under `prior/` as
`polymesh-8002000.meta` until chain chore 9 put Testnet's own 8002000 pair in
its place (below).

**Since chain chore 9 the vendored spec is 8002010** (v8.2.1, DART v1.0.1):
533,569 bytes, transaction version 8, sha256 `490c8736…e462`, vendored with
`vendor-metadata` from a node of the release's image
(`polymeshassociation/polymesh:8.2.1-testnet-debian`, tag digest
`sha256:195e791d…150b`, `--chain testnet-dev`) on 25 November, while Testnet
still ran 8002000. **That pair is provisional:** on the day Testnet upgrades,
`vendor-metadata` against Testnet itself must reproduce it byte for byte
(`cmp`), or the pair is vendored again from Testnet in one commit. Against
8002000 the structural diff is additions alone: the pallet appends
`AccountStateUpdated` (31) and `FeeAccountStateUpdated` (32), which are not
ours and which the watcher passes over, and System's event storage and
version constant follow from them; no call, no other event, error or storage
item, no signed extension moved. Testnet's own 8002000 pair (517,778 bytes,
`c0d62303…1ef4`) moved under `prior/` byte-identical, replacing the tree's
514,764-byte file there, which nothing read, and joined the proven-compatible
list: the roster's ten are laid out identically in both.

8001030 moved under `prior/` byte-identical and joined the proven-compatible
list. The roster's ten events are laid out identically but for one bound:
8002000's legs wrap a `BoundedVec<u8>` where 8001030's wrapped a `Vec<u8>`.
Those are the same bytes on the wire, and the layout renderer reads a bound
as the sequence it wraps (narrowly, by path, and tested so). The new
bindings decode the recorded pre-upgrade blocks, so the last old blocks need
no old binary. That is as well: a v0.1.0 binary cannot boot against the
upgraded chain, whose preflight refuses 8002000.

A leg of the previous format (DART v0.1.0) is not a halt, and it is not set
aside. Every opener reads it through `from_v0`: tier 2, the ingest, the leg
rows and the vantage table. Each classifies it as v0.1.0 classified it, so a
leg of ours is kept and a stranger's is foreign. The cycle line counts it
(`previous format N`), and the vantage line's source carries `PREVIOUS_FORMAT`'s
words, "a leg of the previous format (DART v0.1.0), read through `from_v0`".
Only the history refuses one, by name, because no replay can be built on it
(`watcher::read_through`, `prover_state::attribute_leg`).
A runtime this build must not decode halts the watcher, and since chain chore 3
the halt is said where a person looks: `serve` records it beside its heartbeat
on `chain_service_status` (`watch_halted_at`, `watch_halt_block`,
`watch_halt_text`; cleared at its start and when the watch resumes), the Desk
of the operator's owner or an admin carries one amber line, the asset's On
chain card, evidence page and Audit tab say it, and the console prints it
before every minute's report and repeats the banner once an hour.

## Testing

The deterministic gate is **network-free** (C54). Every test in the crate is a
unit test or replays committed bytes; the replica's live behaviour is proven by
`chain-info`, by hand. `cargo test` also runs the `compile_fail` doctests that
carry C3 — a claim only the compiler can make, and only a doctest can watch fail.

## Testnet only, and mechanically so

SPEC-0004 C4 permits a **single master seed** for the tracer's identities on
condition that it is *marked testnet-only in the service's own configuration*.
`CHAIN_ALLOW_SINGLE_MASTER_SEED` is that marking. It is a required key rather
than a comment, because of the shape of what it guards: mediator and auditor
seats are fixed at `create_asset` with **no rotation and no recovery**
(ADR-0019), so a production Tier-0 key sharing a root with user account keys
turns one compromise into a migration of everything that key ever mediated.

There is no undo, so there is no *separate the roots later*. The separation has
to be true at the first non-throwaway asset, and the only way to know it was
true is for single-root mode to be unreachable from mainnet.

Every key here is throwaway, faucet-funded, and treated as burned. Production
provisioning is a ceremony with its own root, out of scope and registered.

## The GPL process boundary

The prover links `polymesh-dart`, which is **GPL-3.0**. That is why this is a
separate process reached over a socket rather than a library linked into
`apps/web`: the boundary is a process boundary, and the seam (ADR-0017) is the
only thing that crosses it. Nothing in `apps/web` imports from here.

The obligation attaches on **distribution**, so running it ourselves is clean.
A white-label or on-premise shipment is the case that needs a decision, and it
is registered rather than assumed away (ADR-0009).

## Its own database role

`fiamora_chain`, created in migration `0026`. It holds `SELECT`, `INSERT` and
`UPDATE` on the six reconciliation tables, `SELECT` and `INSERT` only on the
append-only holdings projection (C19), and **no grant at all** on any SPEC-0003
table.

That last clause is the reason the role exists. Handing a key-bearing sidecar
`fiamora_app`'s credential would give it `orders`, `verdicts`, `participations`
and everything else — ADR-0010's argument applied a second time. The grant matrix
is pinned by a drift guard that reads `information_schema`, so a widening shows
up as an extra row rather than as nothing at all.

## Hand-driving a job that failed

A job that fails is parked with a backoff (`next_attempt_at`), and only `serve`
requeues it — which is OFF during a sitting. The founder wrote
`update chain_jobs set state = 'queued' …` by hand twice in one drive; that is
what `requeue-due` is for.

**The cap (chain chore 5).** A job of any kind but `mediate` stops after
`MAX_ATTEMPTS` — 24 — attempts (`jobs.rs`): `failed` with no retry scheduled
and `last_error` `stopped after 24 attempts: …`, the shape `requeue-due` never
returns. That is about three hours of failing at the eight-minute ceiling; a
deferral gives its attempt back and never counts. A stopped job is a person's
to look at — the console reads it as *stopped*. A `mediate` is spared: failed
with no retry is how it yields to a person's hand (below), so it keeps its
retry and reads *failing*.

**Retry and Retire, from the console (chain chore 5).** A stopped job offers
two acts on the console's jobs page, each a page of its own with a reason of at
least ten characters, taken by a person who holds a live platform seat. Each
goes through a definer door (`platform_retry_job`, `platform_retire_job`,
migration 0069), which records the act in `chain_job_acts`: who, when, why.
The app holds no UPDATE on `chain_jobs`, and nothing here rewrites the worker's
row:

- **Retry** inserts a NEW row of the same kind, reference, params and
  settlement — `queued`, no attempts, no error. The idempotency index admits it
  because the stopped row is `failed`, so `serve` claims it like any other.
  The stopped row stays as it was, and reads *retried*. The door refuses a
  retry where a live row of the same work already stands (`superseded`):
  queued, running, done, or failing with a retry scheduled. That last one is
  what `requeue-due` would bring back to `queued`, where a copy beside it would
  meet the idempotency key.
- **Retire** records the act alone. The row stays failed with no retry, the
  shape the gateway never claims, and the console reads it *retired*, counted
  among the done. Nothing on chain changes.

Neither act takes a `mediate`'s yield: that is a person's decision on the
Desk.

The sequence, for a job failing with a retry scheduled:

1. **Read the row**: `select state, attempts, deferrals, last_error,
   next_attempt_at from chain_jobs where id = '<job>'`. The `last_error` names
   the read that failed and says whether an extrinsic was submitted (22g.3).
2. **Read the nonce**: `chain-gateway emit-signer-json` — if the nonce moved,
   something landed; find it before retrying.
3. **Wait out `next_attempt_at`**, then `chain-gateway requeue-due` — it prints
   `requeued N job(s) whose backoff elapsed`, or `nothing due` if the backoff
   has not.
4. **Drain by id again**: `chain-gateway drain-once <job>`.

**A lookup made to fail on purpose — `CHAIN_FAIL_LOOKUP` (PR 11, item 11; P1a).**
A ONE-COMMAND environment, never a line in `.env`: `.env.example` and `.env`
declare the same keys both ways (the custody guard), and a hand-drive aid is
not a configuration key. `CHAIN_FAIL_LOOKUP=encryption_key_account
./target/debug/chain-gateway drain-once …` makes the ingest's party lookup
answer "unreadable" AFTER the connect succeeds — the arm
`a_node_outage_never_spends_the_bound` proves and a dead socket cannot
produce (it fails the connect, not the lookup): the job defers with `could
not ask; the bound is not spent`. The other name is `settlement_state`, a
hand command's pre-act probe. Refused off testnet by `Config::validate`;
refused for any other name; and named on every dialling command's prologue
while set — `override     : lookup encryption_key_account fails —
CHAIN_FAIL_LOOKUP, a hand-drive aid (P1a)` — so a sitting's "could not ask"
is read as the aid and never as an outage.

**Recovering a settlement the record lost — three commands (PR 11, item 6;
R2).** The procedure is `docs/runbooks/projection-backup-restore.md` §5, in
its order: `key-of <label>` prints a label's two public keys (offline, no
dial, never a secret — the proof that the record's key derives before a row
is planted); the rows are planted by the owner from the page's statements;
`harvest-range <from> <to>` harvests a finalized range BELOW the watcher's
cursor through the watcher's own path and leaves the cursor where it is
(refused in words for no cursor, a range above the cursor, or past the head —
a cold database would take the range's end as its cursor, which is
`watch-once`'s cold start, not this). What the harvest fills is `chain_events`
— the record's evidence and the prover's replay input. **The interpreter never
walks below its own cursor**, so a row harvested this way is never a
transition: the leg's `affirmed` in the recovery is planted, not interpreted,
and a stranger's rows in the range are kept as the harvest keeps them and
read by nothing. Then `sender-withdraw <settlement>` — the sender's revert of
a Pending settlement, one nonce, refused unless the chain reads Pending at the
finalized head and the sender's leg Affirmed (`settlement_state` is the
override's other name, for producing "could not ask" by hand). The live
watcher harvests the ending and the interpreter folds it, as any ending.

**The mediator's affirmation, and the yield (R-10; chain chore 4).** The
interpreter raises `mediate` for a platform settlement born with an allowing
verdict once both parties have affirmed — unless a person has laid a hand on it
from the desk (a hold, lapsed or not, or a decision: `chain_mediation_hands`),
when it raises nothing and says once, at the event, `mediation yields at
<block>:<index> — a person's hand on settlement <id> (hold until <time> |
decision <verdict>)`, both sides taking the settlement's advisory lock first.
And the mediate runner yields too: an engine job raised before the hand and
returned by `requeue_due` links nothing, signs nothing and ends — failed with
no retry, `mediate job … yields — a person's hand on settlement …` its record —
unless the hand is the decision that job is for.

## The prover's state — one asset's history

To prove its side of a settlement the gateway needs the account's private
state in that asset, and where the cache cannot be trusted it rebuilds the
state by replaying the operations the harvest recorded
(`prover_state::operations_for`, then `replay`). **An account's history is per
asset, as its state is:** the scope is the tenant's settlements in this asset
(`chain_settlements.chain_asset_id`), and a leg counts only where it opens to
this asset (`history_for`), since one seat opens every asset of ours. Until
chain chore 6 the history was gathered across every asset of the operator and
attributed by party alone, and the fold — which is the assembly's auditor —
could not say so until an account acted in two assets: at the founder's walk of
R2a on 11 November, Tom R., holding chain asset 40, could not receive asset 41,
because his receiver affirmation replayed an operation of 40 into 41's state
and the crate refused it, *Asset-id mismatch between leg config and account
state*. The fold audits only what an account has done, so the tests that
gather a history give an account two assets (`prover_state.rs`' two-asset
fixtures).

**Across DART v0.1.0 → v1.0.0 (chain chore 7) the cache carries an account and
the heal does not.** `prover_state.rs` holds a golden captured at v0.1.0: the
states, leaves and sealed `chain_account_states` rows of an issuer and an
investor in two assets, with the legs they acted on. On v1.0.0 it shows three
things:
- **the cache:** every v0.1.0 row opens to its leaf and reads as current, and
  affirmations built from the rows on a new leg of the old asset pass the
  crate's verifier;
- **the heal as it stands:** `replay` from v1.0.0's `init_asset_state`
  cannot rebuild a pre-upgrade account. The opening's identity scalar and
  random fields are derived differently: the arkworks fork's RFC 9380
  correction, and HKDF in place of a field hash. Pinned as that fact;
- **a legacy heal, measured and not built:** v0.1.0's opening through the
  fork's `LegacyFieldHasher`, with the old legs read through `from_v0`,
  reproduced every leaf (`fiamora-chain-chore-7-f1-measured-12nov.md`). The
  founder ruled on 12 November that the Testnet data is made again from scratch
  after the upgrade, with no migration of ours, so the test-only helper was
  removed and the path is not built.

So an account's state cannot be assumed rebuildable from its key across a
protocol version: the sealed row is custody data, to be backed up and
versioned, and no production upgrade is taken without the protocol's own path
for existing accounts.

**Beside it, the same world captured at v1.0.0** (`golden-v1.json`, by
`GOLDEN_V1_CAPTURE=1` on `406b834` only): its rebuild from the recorded
operations is green, its legs are v1.0.0's own layout, and its sealed rows
open. It is what the next protocol move is measured against, as `golden.json`
measured this one: capture the next golden on the old pin before the pin
moves, then ask the same three questions on the new one.

**Across v1.0.0 → v1.0.1 (chain chore 9) the cache and the heal both carry.**
Asked of `golden-v1.json`, not captured again: every row opens on v1.0.1 to
the state and leaf recorded beside it and reads as current, and a sender's and
a receiver's affirmation built from those rows on a new leg of the old asset
pass the crate's verifier
(`the_golden_v1_sealed_rows_are_current_and_still_prove`); `replay` from the
recorded operations rebuilds all thirteen leaves. So an account sealed or
rebuilt under v1.0.0 proves on under v1.0.1, and the third question did not
arise. The v0.1.0 golden on v1.0.1 reads as it did on v1.0.0: its rows still
prove, its heal still stops at the opening.

**`golden-v1.json` stays the baseline for the next move; no third golden was
captured.** Measured on v1.0.1 (chain chore 9, addendum 2, D): the thirteen
states rebuilt from the recorded operations are byte-identical to v1.0.0's
SCALE encodings, so v1.0.1 seals the same bytes; and every one of the seven
v1.0.0 legs decodes on v1.0.1 and re-encodes to the same bytes, while a fresh
v1.0.1 leg is the same 527 bytes long. (A sealed row itself differs on every
seal, on one build as across two: the seal is randomized.)

## Gating against a scratch database

A hand drive seals the database and the tree for everyone (canon, D·25): while
the founder drives a checkpoint, nobody runs `pnpm chain` against the shared
local database. The gate can still run — against a SCRATCH database, by
environment alone. Every database-touching step reads its URL from a fixed
variable with no fallback, and both loaders preserve a variable already set in
the shell (dotenvy's `from_path` sets only absent keys; Node's
`process.loadEnvFile` does the same, measured on Node 24). Set these four on
the target and run the chain:

```sh
CHAIN_GATE_DATABASE=fiamora_scratch \
MIGRATION_DATABASE_URL=postgres://fiamora:…@localhost:5432/fiamora_scratch \
APP_DATABASE_URL=postgres://fiamora_app:…@localhost:5432/fiamora_scratch \
CHAIN_DATABASE_URL=postgres://fiamora_chain:…@localhost:5432/fiamora_scratch \
CHAIN_TEST_OWNER_DATABASE_URL=postgres://fiamora:…@localhost:5432/fiamora_scratch \
caffeinate -i pnpm gate chain
```

**No gate targets a database the shell did not name (5(g), PR 10).**
`CHAIN_GATE_DATABASE` is the name of the one database this run may touch, set
on the shell and nowhere else — a value in a `.env` file is exactly the
fall-through the rule refuses, so both readers take it before they load one.
Under the gate (`CHAIN_GATE=1` or `CI`) it is required; everywhere, a URL that
resolves to another database refuses, naming the rule, both names and where
the URL came from — and `db:replay` refuses *before* its DROP, because the
drop is the dangerous half. Off the gate an absent name keeps today's
`gate database : … (from …)` print and refuses nothing. `pnpm db:replay
--dry-run` says what a replay would do and does nothing, which is how the
refusal is tested without a database. CI names its own (`fiamora`) on both
jobs.

Three constraints on the target:

- **Local host only.** `db:replay` refuses any host but `localhost`,
  `127.0.0.1` or `::1`, and `pnpm chain` never passes `--force`.
- **The role names are fixed**: `fiamora_app` (a test asserts `current_user`)
  and `fiamora_chain`. A scratch database inside the existing local cluster
  inherits both roles and their passwords.
- **A fresh cluster needs the passwords set** after the first migrate, as CI
  does: the migrations create both roles WITHOUT passwords, deliberately.
  `ALTER ROLE fiamora_app PASSWORD '…'; ALTER ROLE fiamora_chain PASSWORD '…';`

**The trap, and R51 closing it.** Before Checkpoint D, a scratch run with the
`CHAIN_*` pair left unset did not fail: the Rust tests fell through to
`services/chain/.env` — the shared database the drive was sealing — or, with no
`.env` either, printed `SKIPPED: database URLs not set` and passed, and the
chain still exited 0. **Under the gate, a skipped test is a failed test (R51).**
`chain:rust` and CI set `CHAIN_GATE=1`; with it set, a database-backed test
that finds either URL missing panics naming the rule, and the custody-posture
tests fail rather than skip when `services/chain/.env` is absent. So a scratch
run that forgets a variable is red, not green-with-a-skip, and a run that
forgets both `CHAIN_*` variables cannot fall through to the sealed database
without one of them being set to it on purpose.

**The projection's backup, restore and rebuild** — the procedure a person runs,
on a named database that is not `fiamora`, with the derived read compared line
for line before and after — is `docs/runbooks/projection-backup-restore.md`
(C46, C47; PR 11). The scratch recipe above is how its restore target is
addressed.

## Loops, and the catch-up between sittings

**Every loop runs the built binary, never `cargo run`.** `cargo run -q` compiles
the working tree on every pass and hides the compile line, so a Builder editing
the crate while a loop runs puts unaudited code against whatever database the
loop names — measured on 21 September 2026: an interpreter loop ran five passes
of an uncommitted fix against the sealed database, with nobody choosing it. A
loop is pinned to one build: `cargo build --bin chain-gateway` once, the
binary's build time read (`ls -l target/debug/chain-gateway`), then the loop
idioms of a sitting — from `services/chain`, nothing sourced, nothing piped:

```sh
# the watcher, one cycle at a time, tee'd to the log
for i in $(seq 1 400); do ./target/debug/chain-gateway watch-once || break; done 2>&1 | tee -a watcher.log

# the interpreter, rule 13's loop: 0 after a pass, 3 when caught up, else STOP
( while true; do ./target/debug/chain-gateway interpret-once; rc=$?; case $rc in 0) continue;; 3) break;; *) echo "STOP: interpret-once exited $rc"; exit $rc;; esac; done )
```

**The rule, in force:** every loop is stopped before the Builder touches the
crate, and the Builder says before it edits.

**A catch-up between sittings is not a sitting** (R13, PR 11). The debug profile
is for the acts of a sitting, as the runbook pins; a catch-up to the head runs
under `--release` from the built binary — `cargo build --release --bin
chain-gateway`, then `./target/release/chain-gateway watch-once` in the loop
above and `./target/release/chain-gateway interpret-once --until-caught-up`
(one process, every pass line, the epilogue once, exit 3 when caught up).
Measured at PR 11's G0.2 on `fiamora_scratch`, 1,000 blocks each way, four
250-block cycles:

| profile | the baby-steps table, per process | the node, per block | 1,000 blocks | blocks/hour |
|---|---|---|---|---|
| debug | 25.8–26.2 s | 459–834 ms (one cycle lost 52 s to connect retries) | 802 s | **≈ 4,490** |
| release | 1.2–1.7 s | 412–513 ms | 549 s | **≈ 6,560** |

The per-block cost is the node's and the same under both profiles — ~460–510
ms/block when the public RPC is well, 506 node reads a cycle; the table is the
difference, 26 s of a ~150 s debug cycle against 1.3 s of a ~120 s release one.
A three-day gap (~43,000 blocks at 600/h) is ~9.6 h under debug and ~6.6 h
under release at the hand cadence. `serve` stays OFF — its trigger is the
deploy slice.

**Which cursor is which.** The log's `cursor  : block N (after)` is a
full-cycle marker, not the cursor: the watcher commits its cursor within a cycle
(block by block, each with its own advance), so a Ctrl-C leaves the database's
row beyond the log's last `(after)` line. The cursor is the table —
`chain_watcher_cursor`, rows `watcher` and `interpreter`, column
`last_finalized_block`; where a runbook reads the cursor it reads the table, and
where it reads the log it says "the last full cycle".

**Tier 2's figure on the cycle line, and its bound (PR 11, item 5(b); R8,
R25).** `tier2 <ms> (<n> legs tried, <s> skipped foreign asset, <k> live
reads, bound 10 s)`. Before any key is touched the watcher reads a leg's
asset id where it is revealed: a revealed id we never issued is *skipped
foreign asset* at the decode — this was the slow case, the crate's amount
search for a revealed id running to its own limit before saying "not yours";
a revealed id of ours bounds the amount search by that asset's supply (the
catalogue reads `coalesce(chain_total_supply, supply)` from `chain_assets`,
a chain table, never `platform`'s); a hidden id keeps the catalogue's
asset-id bound and the largest supply we issued, and fails in milliseconds
for a foreign key. `is_party` was not called by the watcher because its
auditor door is the filter already built around the decrypt, and it returns
a role, not the leg. Every trial runs on vantage's own two-thread pool under
the **10 s bound** (vantage's precedent); with the pre-filter the bound should
never be spent, so a spent bound is the finding the line names — the event
reads `undecided: … no answer within 10 s — the bound, not a verdict`; the
block is harvested and the cursor moves on (the harvest is the chain's word,
whatever the classification), this cycle records no verdict for it, and the
interpreter's ingest is the second look, opening the leg under the same
amount bounds — its refusal halts the pass by name. The watcher does NOT
retry it. A trial whose thread ends without an answer (a refused spawn, a
panic) is told apart from the bound in its own words. The abandoned trial
costs two busy threads until the process ends (a loop of `watch-once`
processes ends them every cycle; a long-lived `serve` would not — the deploy
slice's page). Rule 20 stays the runbook's STOP. The bound presumes the
baby-steps table: the prologue's warm-up pays it before any cycle.

## The local chain — how the next upgrade is rehearsed (chain chore 7)

Before Testnet moves, the build is proven on a local chain running the Testnet
runtime: Polymesh's own image of the release, `--chain testnet-dev`, a database
migrated from `0000`, and the gateway's own commands and the web app's own
pages against them. Nothing of it touches Testnet, and nothing of it signs with
a key that holds anything anywhere else.

**The node.** One container, named, on a loopback port that is not 3000 or
5432, removed at the end:

```sh
docker run -d --name=fiamora-<chore>-testnet-dev -p 127.0.0.1:19944:9944 \
  -v <dir>:/spec:ro polymeshassociation/polymesh:<release-image> \
  --chain /spec/testnet-dev-params.json --alice --tmp \
  --node-key 0000000000000000000000000000000000000000000000000000000000000001 \
  --rpc-external --rpc-cors all --rpc-port 9944 --force-authoring
```

`--node-key` is required: without it the node exits with `NetworkKeyNotFound`.
`build-spec` needs `--user 0`, because the image's user cannot write its base
path.

**The spec is testnet-dev's, with one entry added (F4).** The gateway proves
with the chain's own DART parameters (`CachedDartParameters`). Only
`on_runtime_upgrade` writes them, so a chain built from genesis holds none:
measured at `5a69307` and again at `df73b93`. At `5a69307` an upgrade left an
existing cache in place; since `df73b93` (#2031) an upgrade regenerates a
cache that the current protocol version did not write. So the rehearsal
starts from `build-spec --chain testnet-dev --raw`, with the parameters' SCALE
value added under `ConfidentialAssets::CachedDartParameters`
(`0x8efdde7c…7192`) in `genesis.raw.top`. The value is the pinned crate's own
`save_params` bytes: 2,167,217 B at `022cee3` (v1.0.1), 2,171,190 B at
`406b834` (v1.0.0). `examples/devchain.rs params <out.json>` writes the entry,
and `params-check <file>` says whether a chain's cached bytes load in this
build. A pin refuses another protocol version's bytes with `InvalidData`:
v1.0.0 refused v0.1.0's 2,170,731 B (the F4 paper), and v1.0.1 refuses
v1.0.0's 2,171,190 B, which is what `chain-info` against Testnet said while it
ran 8002000 (25 November). Testnet's upgrade regenerates them, since #2031.

**The acts genesis leaves to its own keys.** `examples/devchain.rs` signs
these with the development chain's published keys only. It refuses a node
that is not loopback, and a chain whose name is not *Polymesh Testnet
Develop*. Each act is an ordinary extrinsic, so polkadot.js can sign it just
as well:

| Act | Extrinsic | Signed by |
|---|---|---|
| the signer's identity | `identity.cdd_register_did_with_cdd(account, [], None)` | `//polymesh_1` — identity 1, the genesis's only DID registrar (`//Eve`, a CDD provider, is refused: *Only DID registrars … are allowed*). The registration grants 100,000 POLYX on this runtime |
| more POLYX, if wanted | `balances.transfer_allow_death(account, n)` | `//polymesh_1` (each genesis key holds 6,000 POLYX) |
| the roles' claims | `identity.add_claim(did, KnowYourCustomer(Custom("DART:AssetCreator" · "DART:Auditor" · "DART:Mediator")), None)` | `//polymesh_1` — identity 1, testnet-dev's `confidentialAssets.trustedIssuer` |

All three claims go to the platform signer's DID. That DID creates the asset,
and it registers the seat's encryption key and DART account, which is where
the pallet checks the auditor and mediator claims. This is what a chain that
requires the claims asks for. On Staging and Testnet, Robert disables the
requirement right after the upgrade, so nothing is needed from us there: no
claim, no DID (`chain-info`'s role lines say which a chain requires). The
parameters are regenerated by the upgrade itself (#2031).

**Then the gateway's own commands and the pages**, in the order *A fresh
database on Testnet* gives below. Here `CHAIN_NETWORK=polymesh-local`,
`CHAIN_NODE_WS=ws://127.0.0.1:19944`, a throwaway master with
`CHAIN_ALLOW_SINGLE_MASTER_SEED=true`, and the scratch database's URLs.

**The upgrade in place (chain chore 9).** What matters most is the founder's
data crossing an upgrade, so it is rehearsed on ONE chain, in the order an
operator takes it: the node first, then the runtime. The chain's base path is
a named volume (`-v <volume>:/data --base-path /data --user 0`), not `--tmp`.

1. The old release's image, and a gateway built at the old pin: the first
   seat, the operator, Tokenize, one order settled.
2. The node stopped and the NEW release's image started on the same volume
   and the same spec file. The chain still runs the old runtime, and the old
   gateway's `chain-info` still reads it whole.
3. The new runtime enacted on chain. This runtime has no sudo and
   `system.set_code` takes Root alone, so it goes as the dev chain's own
   governance enacts it, by a PIP: the upgrade committee (DID 1,
   `//polymesh_1`, threshold 1/2) votes `pips.propose(system.set_code(wasm))`;
   the governance council (DIDs 1–3, threshold 2/3) votes
   `pips.approve_committee_proposal(id)` twice (`//polymesh_1`,
   `//polymesh_2`); the release coordinator (DID 1) calls
   `pips.reschedule_execution(id, None)`; and the scheduler executes it as Root
   in the next block. The wasm is the new image's genesis `:code`, from its
   `build-spec --chain testnet-dev --raw`.
4. The new gateway on the same database.

Measured on 25 November, 8.2.0 to 8.2.1: the upgrade block regenerated the
parameters (the node logged *Regenerating cached DART parameters for protocol
version 1.0.1*; `chain-info` read 2,167,217 bytes where it had read 2,171,190);
the old gateway halted at the upgrade block, naming it; the new one read on and
settled orders on the old asset and on a new one. **A restarted gateway prints
no crossing line** when the old one halted at the upgrade block: its first
window begins at that block, already under the new runtime, and `plan_window`
records a crossing only inside a window. `harvest-range` over a window that
holds the block prints it.

## A fresh database on Testnet (chain chore 7)

The Testnet data is made again from scratch after the upgrade (the founder's
ruling, 12 November). The new database never sees the old chain history. The
old database is kept and not served, as a fallback that costs nothing. In
order:

1. **Before:** Testnet at the new spec. `chain-gateway chain-info` shows two
   things there:
   - **the roles open.** Robert disables the requirement on Staging and
     Testnet after the upgrade, and no claim or DID is needed from us.
     `chain-info`'s three role lines should then read `open`; a line that
     reads otherwise names what the chain still requires;
   - **the parameters accepted:** `dart params : <n> bytes, accepted by the
     pinned revision`.

   If the parameters do not load, `chain-info`, every burst and `serve`'s
   status line refuse with the fact and both causes, ours first
   (`src/dart_params.rs`): *the chain's cached DART parameters do not load in
   this build; nothing was proved. Either this build's pin is not the DART
   revision the chain runs — ours: compare the release's `Cargo.lock` with the
   four in `version.rs` — or the chain's cache was not refreshed at its
   upgrade — Polymesh's: since #2031 an upgrade regenerates it.*
2. **The dev server and `serve` stopped**, and anything else with a session
   on `fiamora`. The old database is left exactly as it stands.
3. **The old database renamed aside, and a new one under its name**, from
   `-d postgres` so that this session holds neither:

   ```sh
   docker exec fiamora-postgres-1 psql -U fiamora -d postgres -c 'alter database fiamora rename to fiamora_before_8_2'
   docker exec fiamora-postgres-1 psql -U fiamora -d postgres -c 'create database fiamora'
   ```

   The three URLs (`MIGRATION_`, `APP_`, `CHAIN_DATABASE_URL`) stay as they
   are. They name `fiamora`, which is now the new database, so there is no
   URL to edit by hand and none that can disagree. The old database is kept
   as `fiamora_before_8_2`, and no URL names it. The new one is in the same
   cluster, so it inherits both roles and their passwords.

   While a session is open on `fiamora`, the rename waits about five
   seconds, then refuses and changes nothing:

   ```
   ERROR:  database "fiamora" is being accessed by other users
   DETAIL:  There is 1 other session using the database.
   ```

   This names who holds it. Stop that, then run the rename again:

   ```sh
   docker exec fiamora-postgres-1 psql -U fiamora -d postgres -c "select pid, usename, application_name, client_addr, backend_start, state from pg_stat_activity where datname = 'fiamora'"
   ```
4. **`pnpm db:migrate`**, from `0000`, with the URLs as they are.
5. **The first platform seat:**
   `CONSOLE_DATABASE=fiamora pnpm console:seat <address> "<reason>"`.
6. **The signer:** `chain-gateway identity`. It is the same address, DID and
   POLYX as before, because they derive from the master and live on chain,
   not in the database. Nothing is onboarded again.
7. **The watcher's first cursor:** `chain-gateway watch-once` prints `cursor :
   none — this is a cold start` and reads one block, the finalized head. With
   no cursor and no `chain_evidence` in the new database, `backfill_start`
   starts at the head, and nothing behind it is read. The old database's
   history stays in the old database. Measured on the local chain: cursor
   22, no events, with the signer's DID, funds and claims in blocks 9–21
   unread.
8. **`serve`.**
9. **The pages:** operators made from the console by the seat (or
   `FIXTURE_DATABASE=fiamora pnpm fixture:desk` for the demo's people), then
   tokenise, order and decide.

Steps 2 to 5 were measured on names of the Builder's, never on `fiamora`. A
migrated, seated database was renamed aside and a new one created under its
name. With one session open, the rename refused with the words above, SQLSTATE
55006, after 5.3 s, and the query named that session; psql printed the same
in a `postgres:16` container of the same image. `pnpm db:migrate` then applied
all 71 migrations to the new database from `0000`, and the first seat was
granted. `fiamora_app` and `fiamora_chain` connected to it with the unchanged
passwords, and the old database kept its rows under its new name.

**For a scratch run**, which must not touch `fiamora`, the named route stays:
`create database <new>` from `-d postgres`; the URLs name `<new>` on the shell
(*Gating against a scratch database*); `pnpm db:migrate`; and
`CONSOLE_DATABASE=<new> pnpm console:seat <address> "<reason>"`.

## What `.local/` holds, and what does not cross to a fresh database

`services/chain/.local/` is gitignored. The gateway's code writes two kinds of
file there, each at mode `0600`, and reads back one:

| File | Written by | Read by | Belongs to |
|---|---|---|---|
| `observer-keys-<code>.md` | `export-observer <asset>` and the last step of `pnpm chain:walkthrough`: the import seeds of one asset's issuer and platform seat | nothing in the code | **a database:** the asset named by its code and on-chain id, and the issuer's label from its legal entity, are that database's. Not carried. A fresh database's assets export their own |
| `stranger-<tag>.env` | the harness's `stranger-keys <tag>`: a stranger's own root seed, independent of the master | `stranger-onboard`, `-status`, `-register`, `-raise` (`load_stranger`) | **the old protocol:** its DID and POLYX stay on Testnet, but a confidential account it registered was opened under DART v0.1.0, and this build cannot rebuild such an account (F1). Not carried. A sitting makes a fresh stranger, as every sitting has |

The platform signer's material is not there: it derives from
`CHAIN_MASTER_SEED`. Anything else in that directory was not written by the
gateway's code, and this README does not describe it.

## Files

| Path | Committed? | What it is |
|---|---|---|
| `.env.example` | yes | the contract: every key, empty values |
| `.env` | **never** | the values, `0600`, gitignored by name |
| `Cargo.lock` | yes | this is an application, so the resolved graph ships — and `build.rs` reads the DART revision out of it rather than from a hand-typed constant |
| `target/` | no | build output, gigabytes, machine-specific |
| `README.md` | yes | this |

`.env` is matched by an explicit `services/chain/` block in the root
`.gitignore` — not left to the repo-wide `.env` pattern, so the rule is legible
where someone reviewing custody will look for it. The block also covers the
shapes `.env` does not: derived keystores, exported backups, and the scratch
directory a ceremony writes into.
