/**
 * DBML emitter for the Fiamora drizzle schema — SPEC-0004 PR 6b.
 *
 * Ported from the architect's seed, which has produced this diagram at every era
 * boundary since SPEC-0003. It introspects `schema.ts` via drizzle's
 * `getTableConfig`, so it reads columns, indexes, foreign keys and CHECKs from
 * the schema itself and cannot drift from it.
 *
 * Regenerate the committed artifact with `pnpm db:dbml`.
 *
 * ## The four dbdiagram behaviours, each found the hard way
 *
 * dbdiagram.io's parser is stricter and stranger than DBML's grammar suggests,
 * and four of the things below look like they could be simplified. They cannot;
 * each one is a parse failure that was diagnosed against the real parser, and
 * each keeps its own comment at the line that needs it:
 *
 *   1. object defaults are emitted as BACKTICKED expressions — a bare `{}` is
 *      rejected outright;
 *   2. functional index parts are backticked — `lower(name)` is an expression,
 *      not an identifier;
 *   3. single quotes are escaped inside index notes — a `WHERE status = 'open'`
 *      otherwise closes the note string early;
 *   4. table Notes are multi-line `'''` blocks with the terminator on its own
 *      line — a CHECK whose body ends in a quote (regex shapes do) otherwise
 *      fuses with the closing `'''` into a four-quote run the parser chokes on.
 *
 * Do not simplify them away. The output is consumed by dbdiagram, and the test
 * beside this file parse-validates every emission with `@dbml/core` — dbdiagram's
 * own parser — so the first consumer of the artifact is in the loop.
 */
import { readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PgDialect, PgTable, getTableConfig } from "drizzle-orm/pg-core";
import * as schema from "../src/db/schema.ts";

const dialect = new PgDialect();

/** Renders a drizzle SQL fragment, or says so when it cannot. */
function checkSql(value: unknown): string {
  try {
    return dialect.sqlToQuery(value as never).sql;
  } catch {
    return "(unrenderable)";
  }
}

/**
 * The migration high-water mark, read from the directory rather than written down.
 *
 * Same reason the table count is emitted: an era stated by hand in a generated
 * file is a claim that rots the next time anyone runs `db:generate`.
 */
function migrationRange(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const names = readdirSync(path.join(here, "..", "drizzle"))
    .filter((f) => f.endsWith(".sql"))
    .map((f) => f.slice(0, 4))
    .sort();
  const last = names.at(-1);
  return last ? `0000-${last}` : "none found";
}

interface Emitted {
  name: string;
  body: string[];
  refs: string[];
}

/** Introspects the schema and returns the whole `.dbml` document. */
export function emitDbml(): string {
  const tables: Emitted[] = [];

  for (const maybe of Object.values(schema)) {
    if (!(maybe instanceof PgTable)) continue;
    const cfg = getTableConfig(maybe);
    const body: string[] = [];
    const refs: string[] = [];

    for (const col of cfg.columns) {
      const attrs: string[] = [];
      if (col.primary) attrs.push("pk");
      if (col.notNull && !col.primary) attrs.push("not null");
      if (col.hasDefault && col.default !== undefined) {
        const v = col.default as Record<string, unknown> | string | number | null;
        const d =
          typeof v === "object" && v !== null && "queryChunks" in v
            ? "`" + checkSql(v) + "`"
            : typeof v === "object" && v !== null
              ? "`" + JSON.stringify(v) + "`" // plain object default (jsonb {}) — dbdiagram wants an expression, not a bare literal
              : typeof v === "string"
                ? "'" + v.replace(/'/g, "\\'") + "'" // DBML string literals are single-quoted; double quotes read as identifiers
                : JSON.stringify(v);
        attrs.push(`default: ${d}`);
      } else if (col.hasDefault) {
        attrs.push("default: `(db)`");
      }
      const enumVals = (col as { enumValues?: string[] }).enumValues;
      if (enumVals && enumVals.length) attrs.push(`note: '${enumVals.join(" | ")}'`);
      const ty = col.getSQLType().replace(/\s+/g, " ");
      body.push(`  ${col.name} "${ty}"${attrs.length ? " [" + attrs.join(", ") + "]" : ""}`);
    }

    const idx: string[] = [];
    for (const i of cfg.indexes) {
      const c = i.config;
      // Expression index parts must be backticked for dbdiagram; dequalify
      // "table"."col" to col for readability inside the expression.
      const cols = c.columns
        .map((x) =>
          (x as { name?: string }).name ??
          "`" + checkSql(x).replace(/"[a-z_]+"\."([a-z_]+)"/g, "$1") + "`",
        )
        .join(", ");
      const bits: string[] = [];
      if (c.unique) bits.push("unique");
      if (c.name) bits.push(`name: '${c.name}'`);
      // Escape single quotes: a WHERE like status = 'open' would close the note early.
      if (c.where) bits.push(`note: 'WHERE ${checkSql(c.where).replace(/'/g, "\\'")}'`);
      idx.push(`    (${cols}) [${bits.join(", ")}]`);
    }
    for (const u of cfg.uniqueConstraints) {
      const cols = u.columns.map((x) => x.name).join(", ");
      idx.push(`    (${cols}) [unique, name: '${u.name}']`);
    }
    if (idx.length) {
      body.push("  indexes {");
      body.push(...idx);
      body.push("  }");
    }

    const checkNotes: string[] = [];
    for (const ch of cfg.checks) {
      checkNotes.push(`CHECK ${ch.name}: ${checkSql(ch.value)}`);
    }
    if (checkNotes.length) {
      // Real newlines inside the triple-quoted note, terminator on its own line —
      // a check body ending in a quote (regex shapes do) can then never collide
      // with the closing ''' (the four-quote run dbdiagram chokes on).
      body.push("  Note: '''");
      for (const n of checkNotes) body.push("  " + n);
      body.push("  '''");
    }

    for (const fk of cfg.foreignKeys) {
      const r = fk.reference();
      const from = r.columns.map((c) => c.name).join(", ");
      const toTable = getTableConfig(r.foreignTable).name;
      const to = r.foreignColumns.map((c) => c.name).join(", ");
      if (r.columns.length > 1) {
        refs.push(`Ref: ${cfg.name}.(${from}) > ${toTable}.(${to})`);
      } else {
        refs.push(`Ref: ${cfg.name}.${from} > ${toTable}.${to}`);
      }
    }

    tables.push({ name: cfg.name, body, refs });
  }

  // PRESENTATION ORDER ONLY. A table missing from this list sorts to the end
  // rather than vanishing, and the emitted count below changes either way — so a
  // new table is visible in the diff whether or not anyone updates this array.
  const order = [
    "tenants", "users", "memberships", "marketplaces", "legal_entities", "assets",
    "offerings", "invitations", "participations", "rulesets", "kyc_cases", "verdicts", "events",
    "orders", "ledger_accounts", "ledger_entries",
    "chain_assets", "chain_issuer_accounts", "chain_investor_accounts",
    "chain_settlements", "chain_settlement_legs", "chain_holdings_events", "chain_jobs",
    "chain_asset_seats", "chain_evidence", "chain_service_status",
  ];
  tables.sort((a, b) => {
    const ia = order.indexOf(a.name);
    const ib = order.indexOf(b.name);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });

  const out: string[] = [];
  out.push(`// Fiamora database schema — GENERATED. NEVER HAND-EDITED.
//
//   regenerate:  pnpm db:dbml
//   source:      apps/web/src/db/schema.ts, introspected via drizzle getTableConfig
//
// Columns, indexes, foreign keys and CHECKs are read from the schema itself, so
// this file cannot silently disagree with it. \`schema-artifact.test.ts\`
// regenerates in memory and diffs against this file, so a migration that changes
// the schema without a regeneration fails the gate — and parse-validates the
// result with @dbml/core, dbdiagram's own parser.
//
// ${tables.length} tables. Migrations ${migrationRange()}.
// Both figures are EMITTED from what was introspected, never written down: a
// count typed by hand into a generated file is a claim that rots at the next
// migration.
//
// WHAT THE NOTES BELOW ARE NOT. DBML cannot express RLS, policies or grants, so
// none of the narrative that follows is checked by generating this file. It is a
// map. \`apps/web/src/db/__tests__/security-substrate.test.ts\` is the territory —
// it reads the live catalogue and fails when the posture moves. Read the notes
// for orientation and that test for truth.
//
// ── the eras, as dated history ─────────────────────────────────────────────
// Kept because it explains WHY the shapes below are as they are. Dated
// deliberately: it is a record of decisions, not a description of now.
//
// SPEC-0003 (through 0024) — the 16 tables of the investor slice, tag
// spec-0003-complete. Hardening carried in the CHECKs below: standing requires
// jurisdiction (participations biconditional + kyc_cases implication, 0022);
// every jurisdiction-storing column is shape-checked, with a live-catalogue
// census keeping the class honest (0024); offerings.status pins its full declared
// domain — ADR-0012 invariant 1, belted (0024).
// RLS posture: every tenant-scoped table has ENABLE+FORCE RLS with
// tenant_isolation keyed on app.tenant_id via nullif-current_setting; narrow FOR
// SELECT widenings: marketplaces_public_read, memberships_self_read,
// invitations_token_read, participations_self_read, kyc_cases_provider_ref_read
// (webhook, app.provider_ref_hash), kyc_cases_self_read (app.user_id),
// offerings_participant_read + assets_participant_read (step 4, predicates
// PINNED), orders_participant_read (step 6, migration 0021: own record via
// participations under the caller's own RLS — deliberately NO verified_at and NO
// status filter; predicate PINNED; tested at the policy's own layer by a direct
// read with no application filter).
// ledger_accounts/ledger_entries: plain tenant isolation ONLY. Grants: orders
// SELECT+INSERT+UPDATE, no DELETE (the kyc_cases posture); ledger_accounts
// SELECT+INSERT (an account's identity IS its tuple); users SELECT+INSERT only
// (0023 — the UPDATE and DELETE nothing issued were revoked).
// Append-only BY GRANT: events, verdicts, ledger_entries = SELECT+INSERT only for
// fiamora_app. Ledger doctrine: balance (debits = credits per group_id) is
// enforced in ledger.post() BEFORE insert — a cross-row sum cannot be a row
// constraint; corrections are reversing groups, never edits. Display amounts
// recompute through ledger.multiplyMoney — the ceiling on reads is TAMPER EVIDENCE.
//
// CHAIN SUBSTRATE (0025-0026, SPEC-0004 PR 1 / #91):
// 0025 added orders_tenant_id_key — orders had no composite-FK target; without it
// the chain_settlements edge would have gone in single-column, permitting
// cross-tenant pointing.
// All 7 chain tables: ENABLE+FORCE RLS, tenant_isolation policies
// PUBLIC-WITH-PINNED-ROLES (estate-consistent — SPEC-0003's tenant policies were
// always PUBLIC; the drift guard pins polroles so any TO-change is drift-visible;
// the perimeter is the GRANTS).
// A SECOND RUNTIME ROLE, fiamora_chain (LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB
// NOCREATEROLE NOINHERIT, no password in migration history): the sidecar's
// credential, reaching exactly the chain tables and nothing of SPEC-0003. Grant
// matrix (C21, ruled): fiamora_app = SELECT only on all 7 (it renders the panel
// and holdings; it writes no chain fact); fiamora_chain = SELECT+INSERT+UPDATE on
// the 6 reconciliation tables, SELECT+INSERT ONLY on chain_holdings_events
// (append-only by grant — corrections are compensating rows). No DELETE for
// anyone. The watcher is the only writer of chain-derived rows (C23) — by
// privilege, not convention. chain_settlements.origin <-> order_id biconditional
// carries platform-vs-external provenance (C36a); supply CHECK <= 100,000,000 is
// the schema belt of the one-home ceiling (decrypt-cost curve, SPEC-0004);
// decimals pinned = 0; key columns width-checked at 32 bytes.
//
// THE 0027-0031 ERA (PRs 4-5b, #102/#106/#109/#110 — Milestone 1):
// 0027: fiamora_app gains INSERT on chain_jobs — THE OUTBOX BELONGS TO THE
// PRODUCER; the app writes intent durably in its own transaction ("tokenize
// succeeds with the sidecar dead").
// 0028: chain_evidence — EVIDENCE IS A TABLE; append-only BY GRANT for
// fiamora_chain (SELECT+INSERT, no UPDATE/DELETE — evidence that can be edited is
// not evidence); the exactly-one-anchor CHECK ties every row to an asset XOR a
// settlement.
// 0029: chain_jobs_service_drain — FOR SELECT TO fiamora_chain USING (true). A
// QUEUE MUST BE VISIBLE TO ITS DRAIN: discovery is deliberately cross-tenant on
// this one table (#103's measured deadlock); every ACTION re-enters tenant scope
// via with_tenant. The policy header in the migration quotes the measurement.
// 0030: chain_jobs.params jsonb — THE OUTBOX CARRIES THE WHOLE INTENT (supply and
// legalEntityId as strings, derived server-side inside RLS — never accepted from
// a form).
// 0031 "five homes": chain_asset_seats (slot-unique per asset; mediators carry
// account_key, auditors are encryption-only — account_key nullable; has-a-role
// CHECK), chain_service_status (instance-PK, deliberately UNTENANTED global
// what-I-see-now; role-scoped policies: app FOR SELECT, service FOR ALL), and
// chain_assets.chain_total_supply + max_seats (chain readbacks).
// TWO CLASSES OF FACT: what-happened tables append; what-I-see-now columns
// overwrite on observation, and a failed readback never fails the job it rode
// along with.
`);

  for (const t of tables) {
    out.push(`Table ${t.name} {`);
    for (const line of t.body) out.push(line);
    out.push(`}\n`);
  }
  out.push("// ---- foreign keys (composite pairs are ADR-0015 same-tenant keys) ----");
  for (const t of tables) for (const r of t.refs) out.push(r);

  return out.join("\n") + "\n";
}

/** The committed artifact's path, resolved from this file rather than the cwd. */
export function artifactPath(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.join(here, "..", "..", "..", "docs", "schema", "fiamora-schema.dbml");
}

// RUN DIRECTLY = REGENERATE IN PLACE (`pnpm db:dbml`). Imported = a pure
// function, which is what lets the guard call it in memory and diff without
// touching the working tree.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { writeFileSync } = await import("node:fs");
  const file = artifactPath();
  writeFileSync(file, emitDbml());
  console.log(`wrote ${path.relative(process.cwd(), file)}`);
}
