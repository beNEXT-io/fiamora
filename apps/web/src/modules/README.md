# Modules

Four modules, one process (ADR-0002). Each module is a future service; the
boundaries are enforced now so extraction later is mechanical.

| Module        | Future service            | Owns (tables)                                  |
| ------------- | ------------------------- | ---------------------------------------------- |
| `platform/`   | Platform App (TS)         | tenants, users, memberships, marketplaces, legal_entities, assets, offerings, invitations, participations, orders, seats, referrals, decisions, holds, exceptions, attestations, seat_invitations, asset_policies, platform_seats, operator_invitations |
| `ledger/`     | Financial Core (Rust)     | events, ledger_accounts, ledger_entries        |
| `compliance/` | Compliance Engine (Rust)  | rulesets, verdicts, kyc_cases                  |
| `chain/`      | Custody & Chain Gateway   | chain_assets, chain_issuer_accounts, chain_investor_accounts, chain_settlements, chain_settlement_legs, chain_holdings_events, chain_jobs, chain_evidence, chain_asset_seats, chain_service_status, chain_watcher_cursor, chain_mediation_hands, chain_job_acts |

The table lists what EXISTS, not what is planned. ADR-0014 dropped the seven
tables nothing wrote to — `orders`, `verdicts`, `kyc_cases`,
`ledger_accounts`, `ledger_entries`, `chain_assets`, `chain_transactions` —
and they return with their first writers, born complete in one migration.

All seven have now returned, and ownership was indeed unchanged, which is the
claim ADR-0014 was making: `verdicts` and `kyc_cases` with SPEC-0003 step 3,
`orders`, `ledger_accounts` and `ledger_entries` with step 5, and the `chain_*`
family with SPEC-0004 PR 1 — born complete, with RLS, grants and a service role
of their own.

`chain` came back **larger than ADR-0014 dropped it**. Two tables went out
(`chain_assets`, `chain_transactions`) and seven returned, because the design
that returned with a writer in front of it was not the design guessed a year
early: a settlement is not a transaction, legs are plural, holdings are an
append-only projection rather than a balance, and the outbox is a table because
the work is asynchronous. That is ADR-0014 working as intended rather than a
plan that slipped.

**Ten now**: `chain_evidence` arrived with SPEC-0004 PR 4b, because C14's
per-extrinsic evidence had nowhere to live — the spec's criteria and its table
shapes disagreed, and the shapes lost (#104).

**The chain service writes seven of them; the app writes one.** `chain_jobs` is
the outbox and the app holds INSERT on it (SPEC-0004 C21 as amended by PR 2) —
intent is the app's to record. Everything chain-derived is written by the
watcher alone (C23), and the grant matrix is what enforces that rather than
this paragraph.

**`chain_job_acts` is `chain`'s, and the app never writes it** (SPEC-0005 chain
chore 5, 0069). It records a platform seat's act on a stopped job — *retry* or
*retire* — beside the job, because the app holds no UPDATE on the worker's
table and must not. Two SECURITY DEFINER doors write it; the seam calls them,
and `platform`'s console acts call the seam.

**`seats` is `platform`'s; `chain_asset_seats` is `chain`'s, and they are
different things.** A seat is a person's power on one asset — issuer, mediator
or auditor — granted and revocable (SPEC-0005 C1a, migration 0056). A chain
seat is key material on an asset, observed from the chain. The platform holds
the key; the person holds the seat.

`orders` sits in `platform` and its money sits in `ledger`, joined by nothing
but an opaque string — `ledger_accounts.external_ref`, which `ledger` records
and never resolves. That is the boundary doing its job rather than an
inconvenience worked around: a foreign key from the module scheduled to become
a Rust service into another service's storage is a join that cannot survive the
move.

## Boundary rules (enforced in review — see .claude/agents/reviewer.md)

1. Modules are imported ONLY via their `index.ts` public interface.
2. No module reads or writes another module's tables. The owning module is the
   only path to its data.
3. Cross-module calls are plain async function calls today; they must remain
   shaped like remote calls (single request object in, single response out, no
   shared mutable state) so they can become gRPC/protobuf calls at extraction
   time (ADR-0009/D5).
4. `ledger` and `compliance` code must stay portable: no Next.js imports, no
   React, no framework types — plain TypeScript + zod + the db executor. These
   are the modules that will be rewritten in Rust (ADR-0003); keep their
   surface small and their tests exhaustive.
