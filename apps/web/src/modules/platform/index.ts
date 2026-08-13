/**
 * PLATFORM MODULE — future Platform App service.
 * Tenancy, marketplaces, offerings, order workflow, investor profiles.
 * Owns the product surface; delegates verdicts to `compliance`, value movement
 * to `ledger`, and chain operations to `chain`. See src/modules/README.md.
 */
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, withTenant, withUser } from "@/db";
import { memberships, tenants, users } from "@/db/schema";
import { recordEvent } from "@/modules/ledger";

export type TenantId = string & { readonly __brand: "TenantId" };

/** Thrown when a request fails validation at the module boundary. */
export class InvalidRequestError extends Error {
  readonly name = "InvalidRequestError";
  constructor(detail: string) {
    super(`Invalid request: ${detail}`);
  }
}

function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new InvalidRequestError(
      result.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; "),
    );
  }
  return result.data;
}

/* ------------------------------------------------------------------ */
/* Users                                                               */
/* ------------------------------------------------------------------ */

const oidcIdentitySchema = z.object({
  subject: z.string().min(1),
  email: z.string().email(),
  issuer: z.string().min(1),
});

export interface GetOrCreateUserResult {
  userId: string;
  created: boolean;
}

/**
 * Resolves the app's user for a verified IdP identity, creating one on first
 * sign-in (A1).
 *
 * Uses the plain `db` executor rather than `withTenant`: `users` is the global
 * identity table and carries no RLS by deliberate decision (see the 0001
 * migration), precisely because this lookup happens BEFORE any tenant exists.
 *
 * Matching is on email, not subject — see the schema comment for why that keeps
 * the ADR-0008 provider swap cheap.
 */
export async function getOrCreateUserFromOidc(identity: unknown): Promise<GetOrCreateUserResult> {
  const input = parse(oidcIdentitySchema, identity);
  const email = input.email.toLowerCase();

  const inserted = await db
    .insert(users)
    .values({
      email,
      oidcSubject: input.subject,
      oidcIssuer: input.issuer,
    })
    .onConflictDoNothing({ target: users.email })
    .returning({ id: users.id });

  const created = inserted[0];
  if (created) return { userId: created.id, created: true };

  const existing = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);

  const found = existing[0];
  if (!found) {
    // The insert conflicted, so a row with this email exists. Not finding it
    // means something is wrong with the query, not with the data — better to
    // fail than to invent an identity.
    throw new InvalidRequestError(`user with email conflict could not be read back`);
  }
  return { userId: found.id, created: false };
}

/* ------------------------------------------------------------------ */
/* Tenants                                                             */
/* ------------------------------------------------------------------ */

const provisionSchema = z.object({
  userId: z.string().uuid(),
  email: z.string().email(),
});

export interface ProvisionTenantResult {
  tenantId: string;
  created: boolean;
}

export interface TenantSummary {
  id: string;
  name: string;
  slug: string;
}

/**
 * The tenant a user belongs to, derived from their membership.
 *
 * This is the ONLY way tenant context is established for a request (A3, iron
 * rule #2). Nothing accepts a tenant id from a header, body or query param —
 * there is deliberately no parameter here to forge.
 */
export async function getTenantForUser(userId: string): Promise<TenantSummary | null> {
  const input = parse(z.string().uuid(), userId);

  // withUser, not db: `memberships` is RLS-scoped by tenant_id, so a user's own
  // membership is invisible until tenant context exists — and that context is
  // precisely what this function is trying to establish (migration 0004).
  const rows = await withUser(input, (tx) =>
    tx
      .select({ tenantId: memberships.tenantId })
      .from(memberships)
      .where(eq(memberships.userId, input))
      .limit(1),
  );

  const membership = rows[0];
  if (!membership) return null;

  // Reading the tenant row itself needs tenant context: `tenants` is policied
  // on its own id (see the 0001 migration), so without this the row is
  // invisible even to its owner.
  return withTenant(membership.tenantId, async (tx) => {
    const found = await tx
      .select({ id: tenants.id, name: tenants.name, slug: tenants.slug })
      .from(tenants)
      .where(eq(tenants.id, membership.tenantId))
      .limit(1);
    return found[0] ?? null;
  });
}

/**
 * Provisions a tenant and owner membership on first sign-in, idempotently (A2).
 *
 * The bootstrap problem (SPEC-0001, designed in advance): the `tenants` policy
 * is FOR ALL with a WITH CHECK, so the INSERT that establishes a tenant is
 * itself policy-checked — and at that moment there is no tenant context. The
 * resolution is to generate the id in the application, set it as
 * transaction-local context, and insert inside that transaction. `withTenant`
 * already does exactly this, so no new primitive is needed.
 *
 * It never reaches for the admin connection. Doing so would disable RLS for the
 * whole code path, not just the insert, and A16's boot check would not notice
 * because it only inspects the runtime role.
 */
export async function provisionTenantForUser(request: unknown): Promise<ProvisionTenantResult> {
  const input = parse(provisionSchema, request);

  // Same self-read as getTenantForUser: without app.user_id this returns zero
  // rows even when a membership exists, and provisioning would create a second
  // tenant on every sign-in.
  const existing = await withUser(input.userId, (tx) =>
    tx
      .select({ tenantId: memberships.tenantId })
      .from(memberships)
      .where(eq(memberships.userId, input.userId))
      .limit(1),
  );

  const membership = existing[0];
  if (membership) return { tenantId: membership.tenantId, created: false };

  const tenantId = randomUUID();
  const localPart = input.email.split("@")[0] ?? "tenant";
  const name = localPart.slice(0, 60);
  // Random suffix rather than a retry loop: `tenants.slug` is globally unique,
  // and two people called founder@ at different companies would otherwise race.
  const slug = `${slugify(localPart)}-${randomUUID().slice(0, 6)}`;

  await withTenant(tenantId, async (tx) => {
    await tx.insert(tenants).values({ id: tenantId, name, slug });
    await tx.insert(memberships).values({ tenantId, userId: input.userId, role: "owner" });
  });

  return { tenantId, created: true };
}

/**
 * Records `TenantCreated`, and is safe — required, in fact — to call on EVERY
 * sign-in rather than only when the tenant was just created.
 *
 * `recordEvent` commits in its own transaction (modules/README rule 3), so a
 * crash between provisioning and the event is possible. The tempting repair is
 * "provisioning is idempotent, so a retry fixes it" — but a retry finds the
 * membership already present, returns early, and never re-attempts the event.
 * The tenant would then exist forever with no creation record, which is exactly
 * the audit gap ADR-0005 exists to close.
 *
 * Calling it unconditionally with a deterministic reference means a normal
 * sign-in de-duplicates and a missed event is repaired by the next one.
 */
export async function recordTenantCreated(input: {
  tenantId: string;
  userId: string;
  name: string;
}): Promise<void> {
  await recordEvent({
    tenantId: input.tenantId,
    stream: `tenant:${input.tenantId}`,
    type: "TenantCreated",
    payload: { name: input.name },
    actorUserId: input.userId,
    reference: `tenant.created:${input.tenantId}`,
  });
}

function slugify(value: string): string {
  const cleaned = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return cleaned.length > 0 ? cleaned : "tenant";
}
