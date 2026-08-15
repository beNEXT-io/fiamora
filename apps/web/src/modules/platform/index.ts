/**
 * PLATFORM MODULE — future Platform App service.
 * Tenancy, marketplaces, offerings, order workflow, investor profiles.
 * Owns the product surface; delegates verdicts to `compliance`, value movement
 * to `ledger`, and chain operations to `chain`. See src/modules/README.md.
 */
import { randomUUID } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db, withPublicSlug, withTenant, withUser } from "@/db";
import { assets, legalEntities, marketplaces, memberships, tenants, users } from "@/db/schema";
import { recordEvent } from "@/modules/ledger";

export type TenantId = string & { readonly __brand: "TenantId" };

/** Thrown when a request fails validation at the module boundary. */
export class InvalidRequestError extends Error {
  readonly name = "InvalidRequestError";
  constructor(detail: string) {
    super(`Invalid request: ${detail}`);
  }
}

/**
 * Thrown when a slug is already held by ANOTHER tenant (A9).
 *
 * Deliberately carries the slug and nothing else — no Postgres message, no
 * constraint name, no hint as to who holds it. Callers map it to a clean 4xx.
 */
export class SlugTakenError extends Error {
  readonly name = "SlugTakenError";
  readonly slug: string;
  constructor(slug: string) {
    super(`That address is already in use: ${slug}`);
    this.slug = slug;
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

/* ------------------------------------------------------------------ */
/* Marketplaces                                                        */
/* ------------------------------------------------------------------ */

/**
 * Subdomain-safe: lowercase alphanumerics and interior hyphens, 1–63 chars.
 * This slug is a public URL segment today (`/m/<slug>`) and a candidate
 * subdomain later, so it is validated against the stricter of the two.
 */
const SLUG_PATTERN = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;

/**
 * Branding rules, defined once and applied on BOTH write and read.
 *
 * Re-validating on read is not belt-and-braces: `branding` is free-form jsonb,
 * so a row can be written by anything with INSERT on the table — a fixture, a
 * migration, a future import job — without passing through `createMarketplace`.
 * These values are rendered into an <img src> and a style attribute on a page
 * that is public, so the render path must not trust what it reads.
 */
const logoUrlSchema = z
  .string()
  .url()
  .max(2048)
  // Allowlisted, not blocklisted: `javascript:` and `data:` are URLs too. http
  // is excluded as well — it is mixed content on an https page and blocked.
  .refine((value) => value.startsWith("https://"), "must be an https:// URL");

/** Anything looser than an exact hex literal is CSS injection. */
const primaryColorSchema = z
  .string()
  .regex(/^#[0-9a-f]{6}$/i, "must be a hex colour such as #1a2b3c");

const createMarketplaceSchema = z.object({
  tenantId: z.string().uuid(),
  actorUserId: z.string().uuid(),
  name: z.string().trim().min(1).max(200),
  slug: z
    .string()
    .regex(
      SLUG_PATTERN,
      "must be 1–63 lowercase letters, digits or hyphens, and may not start or end with a hyphen",
    ),
  logoUrl: logoUrlSchema,
  primaryColor: primaryColorSchema,
});

export interface CreateMarketplaceResult {
  marketplaceId: string;
  /** False when this tenant already had that slug — see the idempotency note. */
  created: boolean;
}

export interface MarketplaceSummary {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  primaryColor: string | null;
}

/**
 * Reads stored branding, nulling anything that does not satisfy the same rules
 * a write would have to. Fields are validated independently so one bad value
 * does not discard a good one, and a missing field is simply absent rather
 * than an error — rows predating this feature carry `{}`.
 */
function readBranding(value: unknown): { logoUrl: string | null; primaryColor: string | null } {
  const source: Record<string, unknown> =
    typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};

  const logoUrl = logoUrlSchema.safeParse(source.logoUrl);
  const primaryColor = primaryColorSchema.safeParse(source.primaryColor);

  return {
    logoUrl: logoUrl.success ? logoUrl.data : null,
    primaryColor: primaryColor.success ? primaryColor.data : null,
  };
}

/**
 * Creates a marketplace for a tenant (A7), rejecting a slug another tenant
 * already holds (A9) and an ill-formed slug (A10).
 *
 * WHY THERE IS NO PRE-FLIGHT "IS THIS SLUG FREE?" SELECT
 *
 * `marketplaces.slug` is globally unique, but the table is RLS-scoped by
 * tenant. Selecting a slug held by another tenant returns ZERO ROWS — so a
 * pre-check does not merely race, it returns the wrong answer and the insert
 * fails anyway. The unique index is enforced beneath RLS, so the constraint
 * violation is the only truthful signal. (Verified against Postgres 16 as
 * `fiamora_app`: invisible row, and 23505 on insert.)
 *
 * WHY A SAME-TENANT DUPLICATE IS IDEMPOTENT RATHER THAN AN ERROR
 *
 * The event is appended in `recordEvent`'s own transaction (modules/README
 * rule 3), so a crash between the two commits leaves a marketplace with no
 * creation record — permanently, in an append-only table, exactly the audit gap
 * ADR-0005 exists to close. Returning the caller's existing row instead of
 * throwing means a retry reaches the unconditional `recordEvent` below and
 * repairs it.
 *
 * Note the limit, which is NOT the same as `recordTenantCreated`: that one is
 * re-attempted on every sign-in, so it heals on its own. This one heals only if
 * the same slug is submitted again, which is why the failure banner tells the
 * user to retry with the same address rather than a different one. A
 * reconciliation pass belongs here eventually; it is not worth a job table in
 * phase 0a (CLAUDE.md extraction triggers).
 *
 * A duplicate is still refused at the UI: `created: false` is what the caller
 * turns into "you already have one of those". The distinction that matters here
 * is between *your own* slug (repairable) and *someone else's* (refused).
 */
export async function createMarketplace(request: unknown): Promise<CreateMarketplaceResult> {
  const input = parse(createMarketplaceSchema, request);

  // The actor must belong to the tenant being written to. The page already
  // derives both from the session, so this is redundant today — but this
  // signature becomes an RPC at extraction time (ADR-0002), and an unverified
  // actor id in `events.actor_user_id` is a forged audit attribution.
  await assertMembership(input.actorUserId, input.tenantId);

  let row = await findOwnMarketplaceBySlug(input.tenantId, input.slug);
  let created = false;

  if (!row) {
    const marketplaceId = randomUUID();
    try {
      await withTenant(input.tenantId, (tx) =>
        tx.insert(marketplaces).values({
          id: marketplaceId,
          tenantId: input.tenantId,
          name: input.name,
          slug: input.slug,
          branding: { logoUrl: input.logoUrl, primaryColor: input.primaryColor },
        }),
      );
      row = { id: marketplaceId, name: input.name, slug: input.slug };
      created = true;
    } catch (error) {
      if (!isUniqueViolation(error, "marketplaces_slug_unique")) throw error;

      // Two possibilities, and the aborted transaction above cannot tell them
      // apart: another tenant holds the slug, or this tenant raced itself
      // between the lookup and the insert. Only a fresh look distinguishes
      // them, and calling the loser of a self-race "taken by someone else"
      // would be a lie.
      row = await findOwnMarketplaceBySlug(input.tenantId, input.slug);
      if (!row) throw new SlugTakenError(input.slug);
    }
  }

  // Unconditional, with a deterministic reference: a normal call de-duplicates,
  // and a call that follows a crashed one repairs the missing event.
  await recordEvent({
    tenantId: input.tenantId,
    stream: `marketplace:${row.id}`,
    type: "MarketplaceCreated",
    // Built from the PERSISTED row, not the request. On the idempotent path the
    // request may carry a different name, and an audit record that disagrees
    // with the row it describes is worse than one that is missing.
    payload: { marketplaceId: row.id, name: row.name, slug: row.slug },
    actorUserId: input.actorUserId,
    reference: `marketplace.created:${row.id}`,
  });

  return { marketplaceId: row.id, created };
}

export interface PublicMarketplace {
  name: string;
  slug: string;
  logoUrl: string | null;
  primaryColor: string | null;
}

/**
 * A marketplace as an anonymous visitor sees it (A8), or null when no such slug
 * exists — which the caller renders as a clean 404.
 *
 * Reads through `withPublicSlug`, which activates a FOR SELECT policy admitting
 * only the named slug (migration 0005). A visitor has no session, so there is
 * no tenant context to be had; this is the narrowest thing that answers the
 * question without weakening A6.
 *
 * Returns presentation fields ONLY. `tenant_id`, `id` and `created_at` are read
 * by the query but never leave this function: the page has no use for them, and
 * a public page is the wrong place to publish internal identifiers.
 *
 * Branding is re-validated on the way out by `readBranding`, because the column
 * is free-form jsonb and these values become an <img src> and a style attribute
 * on a page anyone can load.
 */
export async function getPublicMarketplace(slug: unknown): Promise<PublicMarketplace | null> {
  const parsed = z.string().regex(SLUG_PATTERN).safeParse(slug);
  // An ill-formed slug cannot name a marketplace, so it is a 404, not an error.
  // Failing here also keeps obvious nonsense off the database entirely.
  if (!parsed.success) return null;

  const rows = await withPublicSlug(parsed.data, (tx) =>
    tx
      .select({
        name: marketplaces.name,
        slug: marketplaces.slug,
        branding: marketplaces.branding,
      })
      .from(marketplaces)
      .where(eq(marketplaces.slug, parsed.data))
      .limit(1),
  );

  const found = rows[0];
  if (!found) return null;

  return { name: found.name, slug: found.slug, ...readBranding(found.branding) };
}

/** The tenant's own row for a slug, or null. Another tenant's row is invisible here. */
async function findOwnMarketplaceBySlug(
  tenantId: string,
  slug: string,
): Promise<{ id: string; name: string; slug: string } | null> {
  const rows = await withTenant(tenantId, (tx) =>
    tx
      .select({ id: marketplaces.id, name: marketplaces.name, slug: marketplaces.slug })
      .from(marketplaces)
      .where(eq(marketplaces.slug, slug))
      .limit(1),
  );
  return rows[0] ?? null;
}

/** Throws unless `userId` holds a membership in `tenantId`. */
async function assertMembership(userId: string, tenantId: string): Promise<void> {
  const rows = await withUser(userId, (tx) =>
    tx
      .select({ id: memberships.id })
      .from(memberships)
      .where(and(eq(memberships.userId, userId), eq(memberships.tenantId, tenantId)))
      .limit(1),
  );
  if (!rows[0]) {
    throw new InvalidRequestError("actorUserId is not a member of tenantId");
  }
}

/**
 * The tenant's own marketplaces (A7). Scoped by `withTenant`, so another
 * tenant's rows are not merely filtered out — they are never returned by the
 * database in the first place.
 */
export async function listMarketplaces(tenantId: string): Promise<MarketplaceSummary[]> {
  const input = parse(z.string().uuid(), tenantId);

  const rows = await withTenant(input, (tx) =>
    tx
      .select({
        id: marketplaces.id,
        name: marketplaces.name,
        slug: marketplaces.slug,
        branding: marketplaces.branding,
      })
      .from(marketplaces)
      .orderBy(desc(marketplaces.createdAt)),
  );

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    slug: row.slug,
    ...readBranding(row.branding),
  }));
}

/**
 * True when `error` — or anything it wraps — is a unique violation on the named
 * constraint.
 *
 * The cause chain is walked because drizzle may wrap the driver error, and the
 * constraint name is checked because "some unique index was violated" is not
 * specific enough to turn into a message about a slug.
 */
function isUniqueViolation(error: unknown, constraint: string): boolean {
  for (let cause: unknown = error; cause instanceof Error; cause = cause.cause) {
    const candidate = cause as { code?: unknown; constraint?: unknown };
    if (candidate.code === "23505" && candidate.constraint === constraint) return true;
  }
  return false;
}

function slugify(value: string): string {
  const cleaned = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return cleaned.length > 0 ? cleaned : "tenant";
}

/* ------------------------------------------------------------------ */
/* Issuance — LegalEntity and Asset (ADR-0012, SPEC-0002 step 3)       */
/* ------------------------------------------------------------------ */

/**
 * Thrown when a registration already names an entity, and the caller is
 * describing a *different* one.
 *
 * Carries the existing id so the caller can offer "did you mean this?" rather
 * than a dead end. It does not carry the stored values: the caller can read
 * them through the id if the user is entitled to, and an error message is a
 * poor place to publish another record's contents.
 */
export class LegalEntityConflictError extends Error {
  readonly name = "LegalEntityConflictError";
  readonly legalEntityId: string;
  readonly field: string;
  constructor(legalEntityId: string, field: string) {
    super(`That registration already names a different entity (differs by ${field})`);
    this.legalEntityId = legalEntityId;
    this.field = field;
  }
}

/**
 * Thrown when an asset names a legal entity this tenant cannot see.
 *
 * Deliberately does not distinguish "no such entity" from "belongs to another
 * tenant" — the same reasoning `SlugTakenError` carries no owner. A caller who
 * can tell the two apart can enumerate other tenants' identifiers.
 */
export class UnknownLegalEntityError extends Error {
  readonly name = "UnknownLegalEntityError";
  readonly legalEntityId: string;
  constructor(legalEntityId: string) {
    super(`No such legal entity: ${legalEntityId}`);
    this.legalEntityId = legalEntityId;
  }
}

/**
 * The canonical form of a registration reference (SPEC-0002 B16).
 *
 * The unique index dedups exact strings, so without this "12345678",
 * " 12345678 " and "1234 5678" are three entities — the constraint satisfied by
 * spelling rather than by identity, which is the failure it exists to prevent.
 *
 * Whitespace is REMOVED, not merely collapsed: registers print the same number
 * as "SC 123456" and "SC123456", and a space inside an identifier is
 * formatting rather than content. So "1234 5678" and "12345678" are one
 * registration, which is what B16 asks for.
 *
 * Punctuation is left alone, deliberately. Some registers use it meaningfully,
 * and folding "SC-123456" into "SC123456" would merge references this platform
 * has no authority to declare equal.
 */
function canonicalRegistrationRef(value: string): string {
  return value.replace(/\s+/g, "").toUpperCase();
}

/** Trimmed and whitespace-collapsed, but NOT case-folded — the operator's
 *  chosen spelling of a legal name is theirs to keep. */
function tidyName(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

const ENTITY_KINDS = [
  "company",
  "fund",
  "trust",
  "partnership",
  "public_body",
  "natural_person",
] as const;

const INSTRUMENT_TYPES = [
  "equity_share",
  "bond_note",
  "fund_unit",
  "revenue_share",
  "other",
] as const;

const createLegalEntitySchema = z.object({
  tenantId: z.string().uuid(),
  actorUserId: z.string().uuid(),
  legalName: z.string().trim().min(1).max(200),
  entityKind: z.enum(ENTITY_KINDS),
  /** ISO 3166-1 alpha-2, normalised to upper case before use. */
  jurisdiction: z
    .string()
    .trim()
    .regex(/^[A-Za-z]{2}$/, "must be an ISO 3166-1 alpha-2 code"),
  /** Absent for a natural person, who has no company number. */
  registrationRef: z.string().trim().min(1).max(100).optional(),
});

export interface CreateLegalEntityResult {
  legalEntityId: string;
  /** False when this call matched an entity that already existed. */
  created: boolean;
}

/**
 * Records the issuer of record for an asset (ADR-0012). A record only —
 * `verification_status` takes its `unverified` default and nothing here moves
 * it, because compliance owns verification truth and platform only projects it.
 *
 * Get-or-create when the payload matches after normalisation; a typed conflict
 * when it does not. Those two look identical at the database — both are the
 * unique index refusing a second row — but they are opposite intentions: one is
 * a retry, the other is a user asserting different facts about the same
 * registration. Silently returning the existing row would discard the second
 * user's edit without telling them it had happened.
 */
export async function createLegalEntity(request: unknown): Promise<CreateLegalEntityResult> {
  const input = parse(createLegalEntitySchema, request);
  await assertMembership(input.actorUserId, input.tenantId);

  const legalName = tidyName(input.legalName);
  const jurisdiction = input.jurisdiction.toUpperCase();
  const registrationRef = input.registrationRef
    ? canonicalRegistrationRef(input.registrationRef)
    : null;

  // A natural person has no registration, so there is no natural key and no
  // lookup to do: two people with the same name are two people, and the partial
  // index allows exactly that. Stated because a lookup silently not running
  // otherwise reads like a bug.
  const existing = registrationRef
    ? await findLegalEntityByRegistration(input.tenantId, jurisdiction, registrationRef)
    : null;

  let row = existing;
  let created = false;

  if (!row) {
    const legalEntityId = randomUUID();
    try {
      await withTenant(input.tenantId, (tx) =>
        tx.insert(legalEntities).values({
          id: legalEntityId,
          tenantId: input.tenantId,
          legalName,
          entityKind: input.entityKind,
          jurisdiction,
          registrationRef,
        }),
      );
      row = { id: legalEntityId, legalName, entityKind: input.entityKind };
      created = true;
    } catch (error) {
      if (
        !registrationRef ||
        !isUniqueViolation(error, "legal_entities_tenant_jurisdiction_registration_key")
      ) {
        throw error;
      }
      // Lost a race with a concurrent call for the same registration. The
      // aborted transaction cannot say what the winner wrote, so read it back
      // and fall through to the same comparison a first-look hit would take.
      row = await findLegalEntityByRegistration(input.tenantId, jurisdiction, registrationRef);
      if (!row) throw error;
    }
  }

  if (!created) {
    // Case-folded: "ACME LTD" and "Acme Ltd" are one company, and the stored
    // spelling stays as whoever created it first wrote it.
    if (row.legalName.toLowerCase() !== legalName.toLowerCase()) {
      throw new LegalEntityConflictError(row.id, "legalName");
    }
    if (row.entityKind !== input.entityKind) {
      throw new LegalEntityConflictError(row.id, "entityKind");
    }
  }

  // Unconditional, deterministic reference: a repeat call de-duplicates, and a
  // call following a crashed one repairs the event that never landed.
  await recordEvent({
    tenantId: input.tenantId,
    stream: `legalEntity:${row.id}`,
    type: "LegalEntityCreated",
    // From the persisted row, not the request: on the idempotent path the
    // request may spell the name differently, and an audit record that
    // disagrees with the row it describes is worse than one that is missing.
    payload: {
      legalEntityId: row.id,
      legalName: row.legalName,
      entityKind: row.entityKind,
      jurisdiction,
      registrationRef,
    },
    actorUserId: input.actorUserId,
    reference: `legalEntity.created:${row.id}`,
  });

  return { legalEntityId: row.id, created };
}

async function findLegalEntityByRegistration(
  tenantId: string,
  jurisdiction: string,
  registrationRef: string,
): Promise<{ id: string; legalName: string; entityKind: string } | null> {
  const rows = await withTenant(tenantId, (tx) =>
    tx
      .select({
        id: legalEntities.id,
        legalName: legalEntities.legalName,
        entityKind: legalEntities.entityKind,
      })
      .from(legalEntities)
      .where(
        and(
          eq(legalEntities.jurisdiction, jurisdiction),
          eq(legalEntities.registrationRef, registrationRef),
        ),
      )
      .limit(1),
  );
  return rows[0] ?? null;
}

const createAssetSchema = z.object({
  tenantId: z.string().uuid(),
  actorUserId: z.string().uuid(),
  legalEntityId: z.string().uuid(),
  name: z.string().trim().min(1).max(200),
  instrumentType: z.enum(INSTRUMENT_TYPES),
  /** Token units, not money — no currency pairs with it (ADR-0011 §4). */
  totalSupply: z.bigint().positive(),
});

export interface CreateAssetResult {
  assetId: string;
}

/**
 * Records one fungible class of security issued by one LegalEntity (ADR-0012).
 *
 * The entity is looked up under `withTenant` before the insert, and that is not
 * belt-and-braces. PostgreSQL runs referential-integrity checks as the table
 * owner and does NOT apply row-level security to them, so the foreign key alone
 * would happily accept another tenant's `legal_entity_id`. RLS would then hide
 * that entity from every subsequent read, leaving an asset permanently pointing
 * at something its own tenant cannot see — a broken row that no later query
 * could explain.
 *
 * No `created` flag, unlike `createLegalEntity`: an asset has no natural key, so
 * a repeat call genuinely creates a second asset rather than matching the first.
 */
export async function createAsset(request: unknown): Promise<CreateAssetResult> {
  const input = parse(createAssetSchema, request);
  await assertMembership(input.actorUserId, input.tenantId);

  const visible = await withTenant(input.tenantId, (tx) =>
    tx
      .select({ id: legalEntities.id })
      .from(legalEntities)
      .where(eq(legalEntities.id, input.legalEntityId))
      .limit(1),
  );
  if (!visible[0]) throw new UnknownLegalEntityError(input.legalEntityId);

  const name = tidyName(input.name);
  const assetId = randomUUID();

  await withTenant(input.tenantId, (tx) =>
    tx.insert(assets).values({
      id: assetId,
      tenantId: input.tenantId,
      legalEntityId: input.legalEntityId,
      name,
      instrumentType: input.instrumentType,
      totalSupply: input.totalSupply,
    }),
  );

  await recordEvent({
    tenantId: input.tenantId,
    stream: `asset:${assetId}`,
    type: "AssetCreated",
    payload: {
      assetId,
      legalEntityId: input.legalEntityId,
      name,
      instrumentType: input.instrumentType,
      // Serialised: a bigint has no JSON representation, and the payload column
      // is jsonb. String rather than number, because supply can exceed 2^53.
      totalSupply: input.totalSupply.toString(),
    },
    actorUserId: input.actorUserId,
    reference: `asset.created:${assetId}`,
  });

  return { assetId };
}
