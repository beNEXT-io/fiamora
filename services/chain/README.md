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

**The prover pins to the verifier by SHA, with that revision's own patch block
(C59).** `polymesh-dart` is pinned to `bbfb31e3b1eda…` — branch `dart-v0.1.0`,
which is what the deployed testnet verifier runs — and the workspace root carries
that revision's `[patch.crates-io]` block verbatim. **Both halves are required**:
cargo applies `[patch.crates-io]` only from the top-level manifest, so without it
`ark-dlog-gadget` does not resolve at all; and the block is versioned with the
DART branch, so `main`'s block against the `v0.1.0` crate fails with 29 compile
errors. Building against the wrong revision produces `InvalidProof`; building with
the wrong patch block does not compile.

**Metadata.** `polymesh-api` 3.14 can codegen its bindings from a live node
(`--features live-metadata`, requiring `POLYMESH_NODE_URL`) or use the bundled
spec. The bundled one is 8000010 and testnet runs 8001000; signing against the
stale one fails with `BadProof` — *"Invalid proof provided"*, which reads as a
zero-knowledge failure and is a **signature** error. The default is bundled,
because `download_metadata` dials a node inside a proc macro at compile time and
bakes the result into an artefact cargo never invalidates — two bad properties for
a deterministic build. **PR 3 signs nothing, so that is safe here**, and
`chain-info` prints which metadata a given binary carries so the question is
never assumed. After a runtime upgrade: `cargo clean -p polymesh-api`.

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
