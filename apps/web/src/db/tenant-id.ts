import { z } from "zod";

/**
 * Tenant id validation, kept deliberately free of any `pg` or drizzle import so
 * it unit-tests without a database and without APP_DATABASE_URL being set.
 *
 * A4 requires the rejection to happen *before* any database round-trip, which
 * is only meaningful if the check is separable from the connection — hence this
 * file rather than an inline guard.
 */

/** Thrown when an identifier bound into a GUC is not a UUID. Typed so callers can map it to a 4xx. */
export class InvalidTenantIdError extends Error {
  readonly name = "InvalidTenantIdError";

  constructor(received: unknown, label = "Tenant id") {
    // Deliberately does not echo the received value: it is attacker-controlled
    // in the paths that matter, and this message reaches logs.
    super(`${label} must be a UUID (received ${typeof received}).`);
  }
}

const tenantIdSchema = z.string().uuid();

/** True when `value` is a syntactically valid UUID. */
export function isTenantId(value: unknown): value is string {
  return tenantIdSchema.safeParse(value).success;
}

/**
 * Returns the tenant id, or throws `InvalidTenantIdError`.
 *
 * This is the chokepoint that makes tenant ids safe to interpolate *if anyone
 * ever does* — but the caller binds the parameter regardless. Two independent
 * defences, because iron rule #2 makes this the single path to every
 * tenant-scoped query.
 */
export function assertTenantId(value: unknown): string {
  return assertUuid(value, "Tenant id");
}

/**
 * The same guard for any identifier bound into a GUC that a policy casts to
 * uuid — `app.user_id` as well as `app.tenant_id`. A non-UUID would otherwise
 * fail deep inside Postgres rather than at the boundary, with a message that
 * says nothing about which value was wrong.
 */
export function assertUuid(value: unknown, label: string): string {
  const parsed = tenantIdSchema.safeParse(value);
  if (!parsed.success) throw new InvalidTenantIdError(value, label);
  return parsed.data;
}
