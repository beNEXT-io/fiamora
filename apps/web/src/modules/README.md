# Modules

Four modules, one process (ADR-0002). Each module is a future service; the
boundaries are enforced now so extraction later is mechanical.

| Module        | Future service            | Owns (tables)                                  |
| ------------- | ------------------------- | ---------------------------------------------- |
| `platform/`   | Platform App (TS)         | tenants, users, memberships, marketplaces, legal_entities, assets, offerings, invitations, participations |
| `ledger/`     | Financial Core (Rust)     | events                                         |
| `compliance/` | Compliance Engine (Rust)  | rulesets                                       |
| `chain/`      | Custody & Chain Gateway   | (none yet)                                     |

The table lists what EXISTS, not what is planned. ADR-0014 dropped the seven
tables nothing wrote to — `orders`, `verdicts`, `kyc_cases`,
`ledger_accounts`, `ledger_entries`, `chain_assets`, `chain_transactions` —
and they return with their first writers, born complete in one migration.
Ownership when they do is unchanged: this table's rows are module boundaries,
which the prune did not move.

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
