/**
 * EVERY PLANTED ASSET CARRIES ITS V1 (SPEC-0005 W4, addendum 1, A) — the one
 * text every planter of an asset calls beside its insert: the fixture, the
 * shots, the mediation world, the test files (through `db/__tests__/helpers.ts`,
 * which re-exports it; `allowJs` is off, so its types are `_default-policy.d.mts`).
 *
 * WHY EVERY ONE. 0064 wrote v1 for every asset that existed when it ran, and
 * `createAsset` writes v1 in the asset's own transaction; an asset planted by
 * SQL after the migration has neither. `policyOf` answers such an asset with
 * `AssetPolicyMissing` — a broken row, never a quiet *permit* — so a planter
 * that skipped this would be planting a fault for whatever page reads it next.
 *
 * As the migration writes it: version 1, `permit`, the platform's (author
 * null), in the planter's own words. Idempotent on the version's key, so a
 * planter that runs again — the fixture is get-or-create — finds the row it
 * wrote and writes no second.
 *
 * `client` is anything with pg's `query(text, values)`: a Pool, a PoolClient.
 * Run as the owner, as every planter runs.
 */

/** The reason a test's planted v1 carries, unless the planter names its own. */
export const TEST_DEFAULT_REASON = "the default, written by a test";

/** The fixture's: the demo database reads it on the Policy card's history (addendum 1, A; the Duties card before R2a). */
export const FIXTURE_DEFAULT_REASON = "the default, written by the fixture";

/**
 * Writes v1 — `permit`, author null — for one asset, unless its v1 is there.
 * Returns true where it wrote the row, false where it found one.
 */
export async function plantDefaultPolicy(client, { tenantId, assetId, reason = TEST_DEFAULT_REASON, id = null, createdAt = null }) {
  const { rowCount } = await client.query(
    `insert into asset_policies (id, tenant_id, asset_id, version, duties, author_user_id, reason, created_at)
     values (coalesce($1::uuid, gen_random_uuid()), $2, $3, 1, 'permit', null, $4, coalesce($5::timestamptz, now()))
     on conflict on constraint asset_policies_version_key do nothing`,
    [id, tenantId, assetId, reason, createdAt],
  );
  return rowCount === 1;
}

/** Writes v1 for every asset of these tenants that has none — for a planter that inserts several at once. */
export async function plantDefaultPolicies(client, tenantIds, reason = TEST_DEFAULT_REASON) {
  const { rowCount } = await client.query(
    `insert into asset_policies (tenant_id, asset_id, version, duties, author_user_id, reason)
     select a.tenant_id, a.id, 1, 'permit', null, $2 from assets a
      where a.tenant_id = any($1::uuid[])
     on conflict on constraint asset_policies_version_key do nothing`,
    [tenantIds, reason],
  );
  return rowCount ?? 0;
}
