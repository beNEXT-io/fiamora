/** Types for `_default-policy.mjs` — the suite imports it from TypeScript (`allowJs` is off). */

interface Queryable {
  query(text: string, values?: unknown[]): Promise<{ rowCount: number | null }>;
}

/** The reason a test's planted v1 carries, unless the planter names its own. */
export declare const TEST_DEFAULT_REASON: string;

/** The fixture's: the demo database reads it on the Duties card's history. */
export declare const FIXTURE_DEFAULT_REASON: string;

/** Writes v1 — `permit`, author null — for one asset, unless its v1 is there. True where it wrote the row. */
export declare function plantDefaultPolicy(
  client: Queryable,
  input: { tenantId: string; assetId: string; reason?: string; id?: string | null; createdAt?: Date | null },
): Promise<boolean>;

/** Writes v1 for every asset of these tenants that has none; the count written. */
export declare function plantDefaultPolicies(client: Queryable, tenantIds: readonly string[], reason?: string): Promise<number>;
