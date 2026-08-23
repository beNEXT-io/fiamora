# `services/chain` — the Custody & Chain Gateway sidecar

The one process in this system that holds key bytes (SPEC-0004 C8) and the only
one that talks to Polymesh. ADR-0017 places it here; SPEC-0004 is the plan of
record for what it does.

**PR 1 creates the directory, its configuration contract and its database role —
not the service.** The Rust binary arrives in PR 3. What is here now is the part
that has to exist *before* any key is generated: a documented `.env.example`, a
`.env` that git cannot see, and a posture guard that reads the filesystem rather
than trusting this paragraph.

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
| `README.md` | yes | this |

`.env` is matched by an explicit `services/chain/` block in the root
`.gitignore` — not left to the repo-wide `.env` pattern, so the rule is legible
where someone reviewing custody will look for it. The block also covers the
shapes `.env` does not: derived keystores, exported backups, and the scratch
directory a ceremony writes into.
