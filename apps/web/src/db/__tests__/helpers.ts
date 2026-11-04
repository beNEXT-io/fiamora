import { Pool } from "pg";
import { UNDER_GATE } from "@/test/gate";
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
 * ON-CHAIN IDS ARE GLOBAL (rule 27): every span a planter takes, named here beside the helper so the next planter sees
 * them (desk chore 10, addendum 1, D). The column is the chain's `u32` (0035), and `chain_assets_on_chain_id_key` is the
 * live guard behind this list — two planters on one id fail loudly at the insert, never quietly share it.
 *
 *   4,100,000,000 + 8 × (the prefix's last four hex) + 1…7   the worlds: the mediation world's (`mediation-world.ts`), and
 *                                                            the W4 world's by the same formula (`w4-world.ts`, 0x4a01–0x4aff)
 *   4,150,000,000 – 4,150,000,999                            `offerings.test.ts`
 *   4,150,001,000 – 4,150,001,999                            `orders.test.ts`
 *   4,150,002,000 – 4,150,002,999                            `tree-pages.test.tsx`'s own asset
 *   4,150,003,000 – 4,150,003,999                            `console.test.ts` (R1a: the console's on-chain count)
 *   4,150,004,000 – 4,150,004,999                            `reads.test.ts`'s console describe (R1a: the seam's four reads; R1b from + 21)
 *   4,150,005,000 – 4,150,005,999                            `console-pages.test.tsx` (R1b: an operator's page's chain half)
 *   4,200,000,000 – 4,209,999,999                            the smoke (`smoke.mjs`)
 *   from 1, below the largest it finds                       the fixture's chain layer (`fixture-desk.mjs`)
 *   8,100 – 8,411, and 4,270,000 + a lane                    the gateway crate's own tests
 *   below 10,000, literal                                    the older files' own plants, not through this helper —
 *                                                            seam.test and reads.test 42, reads.test 77, 9, 11, 55, 56,
 *                                                            settlement-refusal 71, settlement-verdict 9138, and the
 *                                                            scripts' tests 9201, 9301 — each swept by its own file; serial files keep the
 *                                                            shared 42 apart (R-57's shape, desk chore 10's review)
 */
export const ON_CHAIN_SPANS = {
  offerings: { from: 4_150_000_000, to: 4_150_000_999 },
  orders: { from: 4_150_001_000, to: 4_150_001_999 },
  treePages: { from: 4_150_002_000, to: 4_150_002_999 },
  console: { from: 4_150_003_000, to: 4_150_003_999 },
  consoleReads: { from: 4_150_004_000, to: 4_150_004_999 },
  consolePages: { from: 4_150_005_000, to: 4_150_005_999 },
} as const;

/** The lowest and highest id a test planter may take: above every real chain's and the fixture's, inside the `u32`. */
const PLANTED_ID_FLOOR = 4_100_000_000;
const PLANTED_ID_CEILING = 4_294_967_295;

/**
 * AN ASSET ON CHAIN, AS THE INTERLOCK ASKS IT (desk chore 10, stop 7): a `chain_assets` row at `complete` WITH its
 * on-chain id — the one state in which `settle` raises and `publishOffering` admits. A test about another state
 * plants this and spoils it (`update … set burst_state, on_chain_asset_id`), as `seam.test.ts` does. UNDER THE GATE
 * ONLY (R-6): a gateway's seat catalogue reads every id it finds, on whatever database the suite runs. The id is the
 * caller's, from its own span above; one outside every planter's range is refused here, before anything is written.
 */
export async function plantChainHalf(owner: Pool, half: { tenantId: string; assetId: string; onChainAssetId: number }): Promise<void> {
  if (!UNDER_GATE) {
    throw new Error("a chain half's on-chain id is planted under the gate only — a gateway's seat catalogue reads every id it finds (R-6)");
  }
  if (!Number.isInteger(half.onChainAssetId) || half.onChainAssetId < PLANTED_ID_FLOOR || half.onChainAssetId > PLANTED_ID_CEILING) {
    throw new Error(`on-chain id ${half.onChainAssetId} is outside every test span (${PLANTED_ID_FLOOR}–${PLANTED_ID_CEILING}; ON_CHAIN_SPANS)`);
  }
  const { rowCount } = await owner.query(
    `insert into chain_assets (tenant_id, asset_id, code, supply, burst_state, on_chain_asset_id, completed_at)
     select tenant_id, id, $3, least(total_supply, 100000000), 'complete', $4, now() from assets where id = $2 and tenant_id = $1`,
    [half.tenantId, half.assetId, `ZZ${half.onChainAssetId}`, half.onChainAssetId],
  );
  if (rowCount !== 1) throw new Error(`no asset ${half.assetId} under tenant ${half.tenantId} to give a chain half`);
}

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
