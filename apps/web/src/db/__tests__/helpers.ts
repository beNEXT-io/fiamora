import { Pool } from "pg";
import { plantDefaultPolicies, plantDefaultPolicy } from "../../../scripts/_default-policy.mjs";

/**
 * EVERY PLANTED ASSET CARRIES ITS V1 (SPEC-0005 W4, addendum 1, A): the one
 * helper, here for the suite — its text is `scripts/_default-policy.mjs`, which
 * the fixture and the shots call too, so there is one text and not one per
 * planter (rule 9). `policyOf` answers an asset without a row with
 * `AssetPolicyMissing`; a planter that skipped this would plant a fault.
 */
export { plantDefaultPolicies, plantDefaultPolicy };

/**
 * Test connections. Two roles, mirroring ADR-0010:
 *
 *  - appPool     — `fiamora_app`, RLS-subject. Everything under test runs here.
 *  - ownerPool   — owner/admin. Used ONLY to seed fixtures and inspect
 *                  catalogues, never to assert isolation. Seeding as the owner
 *                  is what lets us prove the app role cannot see the rows.
 */
export function appPool(): Pool {
  const url = process.env.APP_DATABASE_URL;
  if (!url) {
    throw new Error(
      "APP_DATABASE_URL is not set — the substrate tests must connect as " +
        "fiamora_app. Run `pnpm db:up && pnpm db:migrate`, then copy " +
        ".env.example to .env and fill both database URLs.",
    );
  }
  return new Pool({ connectionString: url });
}

/**
 * Every pool `ownerPool()` makes, kept so the suite's setup can count what a
 * file left checked out and close what it left open (R-20, gate chore 1).
 * PROCESS-GLOBAL, under a registered symbol, so the setup reads it without
 * importing this module — an import there would load modules ahead of a
 * file's own `vi.mock` — and a file's `vi.resetModules()` cannot hide a pool.
 */
const OWNER_POOLS = Symbol.for("fiamora.test.ownerPools");
export const ownerPools: Set<Pool> = ((globalThis as Record<symbol, unknown>)[OWNER_POOLS] ??= new Set<Pool>()) as Set<Pool>;

export function ownerPool(): Pool {
  const url = process.env.MIGRATION_DATABASE_URL;
  if (!url) {
    throw new Error("MIGRATION_DATABASE_URL is not set — needed to seed fixtures.");
  }
  const pool = new Pool({ connectionString: url });
  ownerPools.add(pool);
  return pool;
}

export const TENANT_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
export const TENANT_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

/** Seeds two tenants each owning one marketplace. Idempotent across runs. */
export async function seedTwoTenants(owner: Pool): Promise<void> {
  await owner.query(`delete from marketplaces where tenant_id = any($1::uuid[])`, [
    [TENANT_A, TENANT_B],
  ]);
  await owner.query(`delete from tenants where id = any($1::uuid[])`, [[TENANT_A, TENANT_B]]);
  await owner.query(
    `insert into tenants (id, name, slug) values ($1,'Tenant A','rls-tenant-a'), ($2,'Tenant B','rls-tenant-b')`,
    [TENANT_A, TENANT_B],
  );
  await owner.query(
    `insert into marketplaces (tenant_id, name, slug) values ($1,'A Market','rls-a-market'), ($2,'B Market','rls-b-market')`,
    [TENANT_A, TENANT_B],
  );
}

export const ENTITY_A = "e1111111-1111-4111-8111-111111111111";
export const ENTITY_B = "e2222222-2222-4222-8222-222222222222";
export const ASSET_A = "a1111111-1111-4111-8111-111111111111";
export const ASSET_B = "a2222222-2222-4222-8222-222222222222";

/**
 * Seeds one legal entity and one asset per tenant (ADR-0012), as the owner role
 * so the rows exist regardless of RLS — which is what lets a test prove the app
 * role *cannot* see the other tenant's.
 *
 * Kept separate from `seedTwoTenants` rather than folded into it: 300-odd tests
 * call that one, and none of them need issuance rows.
 */
export { deleteChain };

export async function seedIssuance(owner: Pool): Promise<void> {
  await deleteIssuance(owner);
  await owner.query(
    `insert into legal_entities (id, tenant_id, legal_name, entity_kind, jurisdiction, registration_ref)
     values ($1,$2,'A Holdings Ltd','company','GB','00000001'),
            ($3,$4,'B Ventures Ltd','company','GB','00000002')`,
    [ENTITY_A, TENANT_A, ENTITY_B, TENANT_B],
  );
  await owner.query(
    `insert into assets (id, tenant_id, legal_entity_id, name, instrument_type, total_supply)
     values ($1,$2,$3,'A Ordinaries','equity_share',1000000),
            ($4,$5,$6,'B Ordinaries','equity_share',2000000)`,
    [ASSET_A, TENANT_A, ENTITY_A, ASSET_B, TENANT_B, ENTITY_B],
  );
  // W4: each asset's v1, as 0064 would have written it (addendum 1, A).
  await plantDefaultPolicies(owner, [TENANT_A, TENANT_B]);
}

/**
 * The chain slice's rows, deleted before anything they reference.
 *
 * SPEC-0004 PR 1 gave `chain_assets` a composite FK to `assets(tenant_id, id)`,
 * so a single chain row left behind blocks `deleteIssuance` and every test after
 * it — the failure arriving in whichever suite happened to run next, naming a
 * constraint nobody was working on.
 *
 * DELETED BY TENANT, NOT BY ID, and that is CLAUDE.md rule 3 rather than
 * laziness: "the check has to be BROADER than the delete, or it can only ever
 * catch a failed DELETE, never a too-narrow one". A sweep keyed on the specific
 * uuids a test happens to plant sweeps exactly those and silently accumulates
 * everything else — which is how eight users piled up while the script logged
 * that it had cleaned up after itself.
 *
 * Ordered child-before-parent: the projection and the legs reference
 * settlements, settlements reference orders, accounts reference participations
 * and entities, and everything chain-side references `chain_assets`.
 */
async function deleteChain(owner: Pool): Promise<void> {
  const tenants = [[TENANT_A, TENANT_B]];
  for (const table of [
    // FIRST, because it references BOTH chain_assets and chain_settlements —
    // added by PR 4b (#104) and missed here, which surfaced as
    // "update or delete on chain_assets violates chain_evidence_tenant_asset_fk"
    // in a suite that had nothing to do with evidence. A cleanup that does not
    // know about a table is a cleanup that blocks every test after it.
    "chain_evidence",
    "chain_asset_seats",
    "chain_holdings_events",
    "chain_settlement_legs",
    // BEFORE chain_settlements: a `mediate` job names its settlement in
    // `settlement_id` (P34's web half), and the FK behind that column refuses
    // to lose the settlement first. Same lesson as chain_evidence above — the
    // symptom was every seam test after the first mediate failing in cleanup.
    "chain_jobs",
    "chain_settlements",
    "chain_investor_accounts",
    "chain_issuer_accounts",
    "chain_assets",
  ]) {
    await owner.query(`delete from ${table} where tenant_id = any($1::uuid[])`, tenants);
  }
}

/** FK order: chain_* → offerings → orders → asset_policies → assets → legal_entities. */
async function deleteIssuance(owner: Pool): Promise<void> {
  const tenants = [[TENANT_A, TENANT_B]];
  await deleteChain(owner);
  await owner.query(`delete from orders where tenant_id = any($1::uuid[])`, tenants);
  await owner.query(`delete from offerings where tenant_id = any($1::uuid[])`, tenants);
  // W4 (0064): a policy names its asset, so it goes first — the owner's DELETE; the app holds none.
  await owner.query(`delete from asset_policies where tenant_id = any($1::uuid[])`, tenants);
  await owner.query(`delete from assets where tenant_id = any($1::uuid[])`, tenants);
  await owner.query(`delete from legal_entities where tenant_id = any($1::uuid[])`, tenants);
}

export async function cleanup(owner: Pool): Promise<void> {
  // Issuance first: offerings reference marketplaces, and assets reference
  // legal_entities, so deleting in the other order leaves the FKs to complain.
  await deleteIssuance(owner);
  await owner.query(`delete from marketplaces where tenant_id = any($1::uuid[])`, [
    [TENANT_A, TENANT_B],
  ]);
  await owner.query(`delete from tenants where id = any($1::uuid[])`, [[TENANT_A, TENANT_B]]);
}
