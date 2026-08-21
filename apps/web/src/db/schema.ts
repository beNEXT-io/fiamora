/**
 * Fiamora database schema — the foundations that are brutal to retrofit
 * (ADR-0004, ADR-0005). Slices extend this file via `pnpm db:generate`.
 *
 * Conventions:
 *  - Tenant-scoped tables carry `tenantId` and get an RLS policy in the
 *    migration that checks `current_setting('app.tenant_id', true)`.
 *  - Money columns are ALWAYS a bigint minor-units column paired with a
 *    3-letter currency column. No numeric/float money. (Iron rule #1.)
 *  - CURRENCY COLUMNS carry `CHECK (… ~ '^[A-Z]{3}$')`. That constrains the
 *    SHAPE of an ISO 4217 code, never the SET of them: it names no currency, so
 *    it is not a second copy of the registry in `ledger/money.ts` (ADR-0011) to
 *    drift from. `'XYZ'` passes the database and is refused by `assertCurrency`
 *    — the database says "this is a currency code", the registry says "this is
 *    a currency we know", and adding a currency stays an application decision
 *    rather than a migration.
 *    What it buys is that malformed-at-rest is unrepresentable: `char(n)` keeps
 *    the case it is handed and pads to width, so without it a column will hold
 *    `'gbp'` or `'GB '`, and two spellings of one currency compare as two
 *    currencies. Every new currency column gets this constraint at birth.
 *  - `events` and `verdicts` are append-only: INSERT granted, UPDATE/DELETE
 *    revoked in the migration. (Iron rule #3.)
 *  - Table ownership follows apps/web/src/modules/README.md — the owning
 *    module is the only writer.
 */
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  foreignKey,
  char,
  check,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
/**
 * Every tenant-scoped table's `tenant_id`, WITH its foreign key (ADR-0015).
 *
 * The FK is not redundant with RLS, and that is the whole argument. For
 * app-role writes the `WITH CHECK` policy already pins `tenant_id` to the
 * session GUC, so the FK never fires. It exists for the writers RLS does not
 * police — the BYPASSRLS role the tests use, superuser fixes, migration seeds,
 * or a session bug setting the GUC to a well-formed uuid that names no tenant
 * (`withTenant` validates format, not existence). Those can write a row that is
 * not merely orphaned but INVISIBLE: no tenant context will ever match it, so
 * nothing will ever read it back to notice. The FK is the only layer that can
 * refuse that write.
 *
 * ON DELETE NO ACTION, the default, stated by omission: tenants are never hard
 * deleted in a regulated platform, so there is no cascade to design.
 *
 * A lazy callback because `tenants` is declared below this helper; drizzle
 * defers resolution, so the ordering is a style choice rather than a
 * constraint.
 */
const tenantId = () =>
  uuid("tenant_id")
    .notNull()
    .references(() => tenants.id);

/* ------------------------------------------------------------------ */
/* platform module                                                     */
/* ------------------------------------------------------------------ */

export const tenants = pgTable("tenants", {
  id: id(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(), // subdomain-safe
  createdAt: createdAt(),
});

/**
 * Global identity table — deliberately NOT tenant-scoped and NOT under RLS
 * (see the 0001 migration): sign-in must resolve a user by email before any
 * tenant context exists, so a tenant policy here would break authentication.
 */
export const users = pgTable(
  "users",
  {
    id: id(),
    email: text("email").notNull().unique(),
    displayName: text("display_name"),
    /**
     * The IdP's subject and issuer, RECORDED but not keyed on.
     *
     * Matching returning users happens on email, because subjects are
     * provider-specific: if the ADR-0008 tripwire fires and Cognito is swapped
     * for Auth0, every subject changes and subject-keyed users would all become
     * new accounts — the migration ADR-0008 exists to keep cheap. Storing them
     * keeps the audit trail of which IdP identity a user signed in with, and
     * leaves re-keying open once the provider is settled.
     */
    oidcSubject: text("oidc_subject"),
    oidcIssuer: text("oidc_issuer"),
    createdAt: createdAt(),
  },
  (t) => [
    /**
     * One IdP identity, one user (SPEC-0003 B1).
     *
     * PARTIAL, because both columns are nullable and NULLs are distinct in
     * Postgres: without the `where`, any number of rows carrying no subject
     * would satisfy a plain unique index and the constraint would say nothing
     * about the case it exists for.
     *
     * A constraint, NOT a match key. Matching returning users still resolves on
     * email — see the column note above. This makes a duplicate pair
     * unrepresentable ahead of the re-key, which lands with the Cognito
     * finishing slice, where it can be proven against real tokens rather than
     * against the stub's subjects.
     */
    uniqueIndex("users_oidc_identity_key")
      .on(t.oidcIssuer, t.oidcSubject)
      .where(sql`${t.oidcIssuer} is not null and ${t.oidcSubject} is not null`),
  ],
);

export const memberships = pgTable(
  "memberships",
  {
    id: id(),
    tenantId: tenantId(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    role: text("role", { enum: ["owner", "admin", "member"] }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("memberships_tenant_idx").on(t.tenantId)],
);

export const marketplaces = pgTable(
  "marketplaces",
  {
    id: id(),
    tenantId: tenantId(),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    /** white-label theming, validated by zod at the edge */
    branding: jsonb("branding").$type<Record<string, unknown>>().default({}),
    createdAt: createdAt(),
  },
  (t) => [
    index("marketplaces_tenant_idx").on(t.tenantId),
    /**
     * The target of a composite same-tenant foreign key (ADR-0015). Redundant
     * as a uniqueness claim — `id` is already the primary key — and that is
     * fine: its job is to be referenceable, so a child can name
     * `(tenant_id, id)` and make a cross-tenant reference unrepresentable
     * rather than merely unreached.
     */
    unique("marketplaces_tenant_id_key").on(t.tenantId, t.id),
  ],
);

/**
 * An invitation to one venue, addressed to one email (SPEC-0003).
 *
 * Not plumbing: ADR-0013's lawful route to showing a deal is invitation plus
 * certification, so this table IS the financial-promotion surface. A row here is
 * the record that a promotion was made to a named person by a named operator.
 *
 * THE TOKEN IS STORED AS A HASH, never in the clear. The app hashes what the
 * invitee presents and compares hashes, so a database read — a backup, a support
 * query, a leaked dump — yields no working credential. The GUC used to read this
 * row carries the hash too, so the secret never enters a database session where
 * `pg_stat_activity` or a statement log would capture it.
 *
 * That the raw token travels in an emailed link at all is acceptable only
 * because redemption is EMAIL-BOUND (B2a): a forwarded or leaked link admits
 * nobody but the person it was addressed to.
 */
export const invitations = pgTable(
  "invitations",
  {
    id: id(),
    tenantId: tenantId(),
    marketplaceId: uuid("marketplace_id").notNull(),
    /** Lower-cased on write, as `users.email` is — the two are compared. */
    email: text("email").notNull(),
    /** SHA-256 of the token. Unique: one row per credential. */
    tokenHash: text("token_hash").notNull().unique(),
    /**
     * Expiry is a TIMESTAMP, not a status.
     *
     * A stored `expired` flag would need a writer, and the only writer is a
     * scheduled job this slice does not have — so it would sit permanently
     * `false` and silently wrong. Expiry is computed at redemption instead
     * (B2b), which is also the only moment it matters.
     */
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    /**
     * `pending | redeemed` only. No `revoked`: nothing in this slice revokes,
     * and a value no code path can set reads as an unimplemented feature rather
     * than a deliberate omission (the cancelled-enum principle). Revocation
     * arrives with operator participant management, on the ADR-0009 register.
     */
    status: text("status", { enum: ["pending", "redeemed"] })
      .notNull()
      .default("pending"),
    invitedBy: uuid("invited_by")
      .notNull()
      .references(() => users.id),
    redeemedAt: timestamp("redeemed_at", { withTimezone: true }),
    redeemedBy: uuid("redeemed_by").references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    index("invitations_tenant_idx").on(t.tenantId),
    /** Referenceable by `participations`, same-tenant (ADR-0015). */
    unique("invitations_tenant_id_key").on(t.tenantId, t.id),
    /** SAME-TENANT edge: an invitation cannot name another tenant's venue. */
    foreignKey({
      columns: [t.tenantId, t.marketplaceId],
      foreignColumns: [marketplaces.tenantId, marketplaces.id],
      name: "invitations_tenant_marketplace_fk",
    }),
    check("invitations_status_check", sql`${t.status} in ('pending', 'redeemed')`),
  ],
);

/**
 * A user's relationship with ONE marketplace — the venue axis applied to people
 * (SPEC-0003).
 *
 * Staff belong to operators (`memberships`); investors belong to venues. One
 * human holds one identity and N participations: KYC is done once per operator
 * (see `kyc_cases`, step 3), never once per venue.
 *
 * Investors NEVER get a tenant. That is invariant 1, and it is why redemption
 * forks provisioning rather than layering onto it.
 */
export const participations = pgTable(
  "participations",
  {
    id: id(),
    tenantId: tenantId(),
    marketplaceId: uuid("marketplace_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    /**
     * Where this participation came from. NOT NULL, because in this slice every
     * participation originates in an invitation — stating that as a constraint
     * rather than leaving it to be inferred.
     *
     * A real column rather than provenance reconstructed from `redeemedBy` plus
     * the unique triple below: derived provenance is provenance someone has to
     * rebuild, and it stops working the first time a second route to a
     * participation exists.
     */
    invitationId: uuid("invitation_id").notNull(),
    /**
     * NO `status` COLUMN — removed in step 3, deliberately.
     *
     * It shipped in step 2 as `invited | active`, and neither value earned its
     * place: redemption inserts straight at `active`, so nothing could ever
     * write `invited`, and nothing read the column at all. A column with one
     * reachable value that nothing reads is exactly what ADR-0014 prunes, and
     * the same reasoning ADR-0009 already used to defer `suspended` applies to
     * the whole column — the operator's suspend/reinstate feature is what will
     * define what a participation's status MEANS, so it returns with that.
     *
     * Standing is not a status here. It is `verified_at` below, plus the
     * presence of a `kyc_cases` row, both of which have writers.
     */
    /**
     * NULL until declared (B5a). Not defaulted, because a categorisation is an
     * assertion the investor makes — defaulting it would put words in their
     * mouth on the most consequential field they supply, and `evaluate` reports
     * "undeclared" as its own distinct refusal precisely so the difference
     * survives to the audit trail.
     *
     * DELIBERATELY NO MEMBERSHIP CHECK, and no drizzle enum. The vocabulary is
     * `INVESTOR_CATEGORIES` in `compliance`, which this file cannot import —
     * `compliance` imports this schema, so the dependency only runs one way, and
     * SQL cannot import at all. Naming the five values here would therefore
     * create exactly the second source of truth ADR-0011 refused for currencies:
     * a copy that drifts, silently, in the direction of whichever list someone
     * edited. Validation is at the edge through the exported constant, and
     * B19a's scan is what keeps it the only list.
     */
    investorCategory: text("investor_category"),
    /**
     * ISO 3166-1 alpha-2, snapshotted at verification. Shape-constrained in SQL
     * (`^[A-Z]{2}$`) like every currency column — a column born constrained
     * never needs a normaliser as its only wall (ADR-0011's precedent).
     *
     * Unlike `investor_category` above, the SHAPE is expressible here without
     * creating a second source of truth: it is a fact about the notation, not a
     * membership list. Which codes are *permitted* stays in a ruleset.
     */
    jurisdiction: text("jurisdiction"),
    /**
     * THE STANDING. Non-null means verification cleared, and it is what step 4's
     * read path filters on.
     *
     * On the participation rather than derived from `kyc_cases` at read time,
     * because the case is WORKFLOW, the verdict is EVIDENCE, and the
     * participation is STANDING — three different questions. Policies read
     * standing, so it must be one column on the row the policy already sees;
     * a join through another module's table is not something an RLS policy can
     * safely do, and it would make visibility depend on compliance's schema.
     *
     * Written only beside its jurisdiction snapshot, never alone: a verified
     * participation with a null jurisdiction would make `evaluate` report
     * `SUBJECT_JURISDICTION_UNDECLARED` for someone who is in fact verified.
     */
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index("participations_tenant_idx").on(t.tenantId),
    index("participations_user_idx").on(t.userId),
    /** One relationship per person per venue. */
    unique("participations_venue_user_key").on(t.tenantId, t.marketplaceId, t.userId),
    /** Composite-FK target for `orders` — see the note on `offerings`. */
    unique("participations_tenant_id_key").on(t.tenantId, t.id),
    foreignKey({
      columns: [t.tenantId, t.marketplaceId],
      foreignColumns: [marketplaces.tenantId, marketplaces.id],
      name: "participations_tenant_marketplace_fk",
    }),
    foreignKey({
      columns: [t.tenantId, t.invitationId],
      foreignColumns: [invitations.tenantId, invitations.id],
      name: "participations_tenant_invitation_fk",
    }),
    check(
      "participations_jurisdiction_shape",
      sql`${t.jurisdiction} is null or ${t.jurisdiction} ~ '^[A-Z]{2}$'`,
    ),
    /**
     * A BICONDITIONAL: both fields, or neither. Standing and the jurisdiction it
     * was granted in are ONE fact, and this is what makes them inseparable in
     * the only place that cannot be bypassed.
     *
     * The column comment above already said "written only beside its
     * jurisdiction snapshot, never alone" — which was a description of the one
     * writer that happens to exist, not a property of the table. `evaluate` would
     * report SUBJECT_JURISDICTION_UNDECLARED for someone who is in fact
     * verified: a refusal that reads as the investor's fault, for a row the
     * platform got wrong.
     *
     * BICONDITIONAL, WHERE `kyc_cases` GETS AN IMPLICATION, and the asymmetry is
     * deliberate — see `kyc_cases_approved_has_jurisdiction`. A case is a
     * workflow record and may carry the provider's answer whatever the decision
     * was; a participation is STANDING, and standing without its jurisdiction is
     * not a weaker fact but an unusable one.
     *
     * THE DAY THIS BECOMES WRONG is the day jurisdiction is self-declared before
     * verification rather than snapshotted at it. That is a real possible design
     * and this constraint is where it gets decided, rather than discovered.
     */
    check(
      "participations_verified_with_jurisdiction",
      sql`(${t.verifiedAt} is null) = (${t.jurisdiction} is null)`,
    ),
  ],
);

/**
 * The issuer of record for its assets (ADR-0012). Anchored to the tenant, not
 * to a marketplace: identity is one thing a party has, not one per venue it
 * appears in. Cross-venue presence is a listing concern; duplicating the entity
 * would duplicate its verification, which invariant 2 forbids.
 *
 * `verification_status` is a **projection** of compliance-module state, never
 * the truth of it — platform displays, compliance decides. Nothing in SPEC-0002
 * moves it off `unverified`.
 */
export const legalEntities = pgTable(
  "legal_entities",
  {
    id: id(),
    tenantId: tenantId(),
    legalName: text("legal_name").notNull(),
    /** Drives the verification path: KYB for organisations, KYC for a natural
     *  person, manager + fund docs for a fund. */
    entityKind: text("entity_kind", {
      enum: ["company", "fund", "trust", "partnership", "public_body", "natural_person"],
    }).notNull(),
    /** ISO 3166-1 alpha-2. Part of the registration key: a company number is
     *  only unique within the register that issued it. */
    jurisdiction: text("jurisdiction").notNull(),
    /** Company number or equivalent. Null for a natural person, who has none. */
    registrationRef: text("registration_ref"),
    verificationStatus: text("verification_status", {
      enum: ["unverified", "in_progress", "verified", "rejected"],
    })
      .notNull()
      .default("unverified"),
    createdAt: createdAt(),
  },
  (t) => [
    index("legal_entities_tenant_idx").on(t.tenantId),
    /**
     * The target of a composite same-tenant foreign key (ADR-0015). Redundant
     * as a uniqueness claim — `id` is already the primary key — and that is
     * fine: its job is to be referenceable, so a child can name
     * `(tenant_id, id)` and make a cross-tenant reference unrepresentable
     * rather than merely unreached.
     */
    unique("legal_entities_tenant_id_key").on(t.tenantId, t.id),
    /**
     * One entity per registration, per jurisdiction, per tenant — so the same
     * company cannot be onboarded twice and end up with two verification
     * records. Partial, because natural persons have no registration ref and
     * NULLs would otherwise collide with each other.
     *
     * Scoped per tenant deliberately: two operators onboarding the same company
     * is legitimate, and deduplicating across tenants would cut against the
     * isolation model.
     */
    uniqueIndex("legal_entities_tenant_jurisdiction_registration_key")
      .on(t.tenantId, t.jurisdiction, t.registrationRef)
      .where(sql`${t.registrationRef} is not null`),
    // TS unions are compile-time only; these are what stop a bad value arriving
    // from a future RPC or a manual fix. entity_kind is load-bearing (ADR-0012).
    check(
      "legal_entities_entity_kind_check",
      sql`${t.entityKind} in ('company','fund','trust','partnership','public_body','natural_person')`,
    ),
    check(
      "legal_entities_verification_status_check",
      sql`${t.verificationStatus} in ('unverified','in_progress','verified','rejected')`,
    ),
    /**
     * The third jurisdiction column, and the one that had no shape.
     *
     * Two comments claimed the database carried this on EVERY column storing a
     * jurisdiction. It carried it on two of three, and this was the third —
     * guarded only by `jurisdictionField()` at its one writer, which is the
     * "normaliser as its only wall" those comments claimed to have outgrown.
     *
     * NO `is null or` ARM, unlike its two siblings: this column is `notNull()`
     * and they are nullable. Copying their predicate verbatim would have added
     * a branch that can never be taken — which reads as if a null were expected
     * here, and is the kind of thing a later reader trusts.
     *
     * HAND-WRITTEN, like both siblings. There was an exported constant meant to
     * be their single source; it had no consumer and could not have had one,
     * because `schema.ts` cannot import from `compliance` — the dependency runs
     * the other way. It is gone (#83). What keeps the three honest is the census
     * below, which asks the live catalogue rather than a shared string.
     */
    check("legal_entities_jurisdiction_shape", sql`${t.jurisdiction} ~ '^[A-Z]{2}$'`),
  ],
);

/**
 * One fungible class of security, issued by exactly one LegalEntity (ADR-0012).
 * Ordinary shares and a bond from the same company are two assets.
 *
 * What is tokenised is the *security*, never the physical thing it relates to.
 * `total_supply` defines how much exists; offerings allocate from it.
 */
export const assets = pgTable(
  "assets",
  {
    id: id(),
    tenantId: tenantId(),
    /** Composite FK below — see the same-tenant note in the constraint list. */
    legalEntityId: uuid("legal_entity_id").notNull(),
    name: text("name").notNull(),
    /** Load-bearing: the compliance engine and the FCA analysis key off it. */
    instrumentType: text("instrument_type", {
      enum: ["equity_share", "bond_note", "fund_unit", "revenue_share", "other"],
    }).notNull(),
    /** Token units. Not money — no currency pairs with it (ADR-0011 §4). */
    totalSupply: bigint("total_supply", { mode: "bigint" }).notNull(),
    /**
     * What the instrument is *worth* in — the currency every offering of this
     * asset must price in (ADR-0012 invariant 4, amendment 2026-08-16).
     *
     * Distinct from what the platform *settles*: denomination is a property of
     * the instrument, so a UK entity may issue a USD bond, while `isOfferable`
     * decides what money can actually change hands here. GBP is the operating
     * default (ADR-0011), which is what the column default records — never an
     * assumption baked into a query.
     *
     * CHECK-constrained to the SHAPE of an ISO 4217 code, not to the set of
     * them. The distinction is the whole design: `^[A-Z]{3}$` refuses `'gbp'`,
     * `'GB'` and `''` without naming a single currency, so it adds no second
     * copy of the registry to drift from `ledger/money.ts`. Membership stays at
     * the edge, through `assertCurrency` — the database says "this is a
     * currency code", the registry says "this is a currency we know".
     *
     * Born constrained on purpose. `normaliseStoredCurrency` in `platform`
     * exists because `char` keeps the case it is handed, and a normaliser that
     * is the ONLY wall is one bad writer away from silently comparing 'gbp'
     * against 'GBP'. With this here it is defence-in-depth instead of the last
     * line — and the older currency columns that still lack it are on the
     * register for the same treatment (ADR-0009).
     *
     * Immutable once set. Nothing in `platform` updates `assets`, so today that
     * is structural rather than enforced; redenomination is deferred (ADR-0012)
     * and is where an explicit guard would belong.
     */
    denominationCurrency: char("denomination_currency", { length: 3 })
      .notNull()
      .default("GBP"),
    createdAt: createdAt(),
  },
  (t) => [
    index("assets_tenant_idx").on(t.tenantId),
    /**
     * The target of a composite same-tenant foreign key (ADR-0015). Redundant
     * as a uniqueness claim — `id` is already the primary key — and that is
     * fine: its job is to be referenceable, so a child can name
     * `(tenant_id, id)` and make a cross-tenant reference unrepresentable
     * rather than merely unreached.
     */
    unique("assets_tenant_id_key").on(t.tenantId, t.id),
    /**
     * SAME-TENANT foreign key (ADR-0015), not merely a foreign key.
     *
     * A single-column FK proves the parent EXISTS; it says nothing about whose
     * it is, so nothing in the database stopped a row referencing another
     * tenant's parent. That was module-layer behaviour — the code looks the
     * parent up under its own tenant context first — and house doctrine is to
     * convert behaviour into constraint wherever the database can express it.
     *
     * Naming `(tenant_id, parent_id)` against the parent's `(tenant_id, id)`
     * makes a cross-tenant reference unrepresentable rather than unreached.
     * Note this also closes the FK-checks-bypass-RLS hole from the other side:
     * referential integrity runs as the table owner and ignores RLS, so the
     * plain FK would happily have accepted another tenant's row.
     */
    foreignKey({
      columns: [t.tenantId, t.legalEntityId],
      foreignColumns: [legalEntities.tenantId, legalEntities.id],
      name: "assets_tenant_legal_entity_fk",
    }),
    index("assets_legal_entity_idx").on(t.legalEntityId),
    /**
     * One issuer cannot hold two asset classes with the same display name
     * (SPEC-0002 B17). A domain rule, not double-submit armour: two "Ordinary
     * Shares" under one entity make the asset picker ambiguous, the cap table
     * unreadable, and every statement naming an asset unciteable.
     *
     * An ADDITIONAL constraint — the surrogate uuid primary key is untouched,
     * and this is never a composite key.
     *
     * Case-folded, by the same principle as the registration-ref index above:
     * canonicalise before you make something unique, or the constraint is
     * satisfied by spelling. Whitespace is collapsed by `tidyName` in
     * `platform.createAsset`, which is the only writer.
     */
    uniqueIndex("assets_tenant_entity_name_key").on(
      t.tenantId,
      t.legalEntityId,
      sql`lower(${t.name})`,
    ),
    check(
      "assets_instrument_type_check",
      sql`${t.instrumentType} in ('equity_share','bond_note','fund_unit','revenue_share','other')`,
    ),
    check("assets_total_supply_positive", sql`${t.totalSupply} > 0`),
    /** The shape of an ISO 4217 code, not the set of them — see the column. */
    check(
      "assets_denomination_currency_shape",
      sql`${t.denominationCurrency} ~ '^[A-Z]{3}$'`,
    ),
  ],
);

/**
 * The junction of ADR-0012's two axes: *what* (`asset_id`) × *where*
 * (`marketplace_id`) × *terms*. Asset:Offering is 1:N, parallel or sequential.
 */
export const offerings = pgTable(
  "offerings",
  {
    id: id(),
    tenantId: tenantId(),
    /** What is being offered. A real FK: both tables are platform-owned, so
     *  this crosses no module boundary (unlike ruleset_version below). */
    /** Composite FKs below — see the same-tenant note in the constraint list. */
    assetId: uuid("asset_id").notNull(),
    marketplaceId: uuid("marketplace_id").notNull(),
    name: text("name").notNull(),
    status: text("status", {
      enum: ["draft", "live", "paused", "completed"],
    })
      .notNull()
      .default("draft"),
    /** price per token in minor units + currency (iron rule #1) */
    pricePerTokenMinor: bigint("price_per_token_minor", { mode: "bigint" }).notNull(),
    currency: char("currency", { length: 3 }).notNull().default("GBP"),
    /** An allocation from the asset's total_supply, not a definition of it.
     *  Σ across an asset's non-cancelled offerings ≤ total_supply (ADR-0012
     *  invariant 1) — enforced in the module layer under a row lock, since a
     *  cross-row SUM cannot be a CHECK. */
    tokensOffered: bigint("tokens_offered", { mode: "bigint" }).notNull(),
    /** compiled ruleset version this offering gates on (compliance module).
     *  Carried as a value, not an FK — `rulesets` belongs to another module. */
    rulesetVersion: text("ruleset_version"),
    createdAt: createdAt(),
  },
  (t) => [
    index("offerings_tenant_idx").on(t.tenantId),
    index("offerings_asset_idx").on(t.assetId),
    /**
     * SAME-TENANT foreign key (ADR-0015), not merely a foreign key.
     *
     * A single-column FK proves the parent EXISTS; it says nothing about whose
     * it is, so nothing in the database stopped a row referencing another
     * tenant's parent. That was module-layer behaviour — the code looks the
     * parent up under its own tenant context first — and house doctrine is to
     * convert behaviour into constraint wherever the database can express it.
     *
     * Naming `(tenant_id, parent_id)` against the parent's `(tenant_id, id)`
     * makes a cross-tenant reference unrepresentable rather than unreached.
     * Note this also closes the FK-checks-bypass-RLS hole from the other side:
     * referential integrity runs as the table owner and ignores RLS, so the
     * plain FK would happily have accepted another tenant's row.
     */
    foreignKey({
      columns: [t.tenantId, t.assetId],
      foreignColumns: [assets.tenantId, assets.id],
      name: "offerings_tenant_asset_fk",
    }),
    foreignKey({
      columns: [t.tenantId, t.marketplaceId],
      foreignColumns: [marketplaces.tenantId, marketplaces.id],
      name: "offerings_tenant_marketplace_fk",
    }),
    /**
     * The target `orders` needs to point at same-tenant (SPEC-0003 step 5).
     * A composite FK requires a unique on exactly the columns it references,
     * and this table never had one — nor did `participations` or `verdicts`,
     * the other two edges the order carries.
     */
    unique("offerings_tenant_id_key").on(t.tenantId, t.id),
    check("offerings_price_positive", sql`${t.pricePerTokenMinor} > 0`),
    check("offerings_tokens_offered_positive", sql`${t.tokensOffered} > 0`),
    /** Shape, not membership — see CURRENCY COLUMNS at the top of this file. */
    check("offerings_currency_shape", sql`${t.currency} ~ '^[A-Z]{3}$'`),
    /**
     * THE FULL DECLARED DOMAIN, and the domain is load-bearing rather than
     * decorative here.
     *
     * `listVisibleOfferings` sums allocation over
     * `inArray(offerings.status, [...PUBLISHED_STATUSES])`. A status outside the
     * union does not raise anything — it simply falls out of that filter, so the
     * offering stops counting toward the total and Σ`tokens_offered` can exceed
     * `total_supply`. ADR-0012 invariant 1, defeated by a value nobody declared.
     *
     * ALL FOUR, NOT `PUBLISHED_STATUSES`. The three published ones are what the
     * SUM selects; the domain is what the COLUMN may hold, and `draft` is a
     * legitimate value the sum deliberately excludes. Pinning the narrower set
     * here would refuse every draft ever written — the mirror-image error, and
     * the expensive direction, exactly as `kyc_cases` versus `participations`
     * (#78).
     *
     * `cancelled` is deliberately absent: ADR-0012 fixes the domain at four and
     * `platform/index.ts` records why there is no fifth.
     *
     * Not reachable through the module today, which writes literals. That is the
     * assumption this closes while it is cheap — the same one `users` was
     * carrying when it held UPDATE and DELETE nothing issued (#78).
     */
    check("offerings_status_check", sql`${t.status} in ('draft','live','paused','completed')`),
  ],
);

/**
 * An investor's intent to take part of an offering, and what was decided about
 * it (SPEC-0003 step 5).
 *
 * FOUR STATUSES, AND THE FOURTH IS THE POINT.
 *
 *   submitted  the birth state — written BEFORE evaluate, so a decision always
 *              has a row to land on (C4). The only status with no verdict.
 *   accepted   eligible, and the book had room. The only status that moves
 *              money: `ledger.post` runs here and nowhere else.
 *   refused    compliance said no. One meaning, and it is the one on the
 *              regulator's slide.
 *   unfilled   compliance said YES and the book was full. It carries its
 *              ALLOWED verdict, which is why it cannot be folded into
 *              `refused`: collapsing them would make "refused" mean both "you
 *              were not eligible" and "you were eligible but late", and the
 *              first is a regulatory statement about a person.
 *
 * TOKENS LIVE HERE, NOT IN THE LEDGER (founder ruling 4). The ledger records
 * monetary consideration only; a token count is not money and no posting leg
 * carries one.
 *
 * PRICE AND CURRENCY ARE COPIED, NOT JOINED. An offering's price may move; an
 * order records what was agreed when it was agreed. Reading it back through a
 * join would rewrite history every time the operator repriced.
 */
export const orders = pgTable(
  "orders",
  {
    id: id(),
    tenantId: tenantId(),
    participationId: uuid("participation_id")
      .notNull()
      .references(() => participations.id),
    offeringId: uuid("offering_id")
      .notNull()
      .references(() => offerings.id),
    /**
     * NULL exactly while `submitted` — see the biconditional below.
     *
     * A COMPOSITE FK OVER A NULLABLE COLUMN IS UNENFORCED WHILE NULL, and that
     * gap is load-bearing rather than accidental: it is precisely C4's birth
     * state, where there is no verdict to point at yet. Postgres's default
     * MATCH SIMPLE skips the check when any referenced column is NULL, so the
     * edge is enforced for every row that has a verdict and silent for the one
     * state that must not.
     */
    verdictId: uuid("verdict_id"),
    status: text("status", { enum: ["submitted", "accepted", "refused", "unfilled"] })
      .notNull()
      .default("submitted"),
    tokens: bigint("tokens", { mode: "bigint" }).notNull(),
    pricePerTokenMinor: bigint("price_per_token_minor", { mode: "bigint" }).notNull(),
    currency: char("currency", { length: 3 }).notNull(),
    /**
     * The caller's idempotency key (B23). Client-supplied, so it is bounded in
     * shape as well as length: an unbounded string heading for a unique index
     * is an abuse surface, and the CHECK below agrees with the zod schema at
     * the module boundary rather than trusting it.
     */
    clientRef: text("client_ref").notNull(),
    createdAt: createdAt(),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
  },
  (t) => [
    index("orders_tenant_offering_idx").on(t.tenantId, t.offeringId),
    index("orders_tenant_participation_idx").on(t.tenantId, t.participationId),
    /**
     * B23's key. The same key twice returns the existing order and its outcome
     * — `redeemInvitation`'s idempotent shape, not an error — so a double-tap
     * on a slow form cannot buy twice. A DIFFERENT key for the same
     * participation and offering is a second, legitimate investment.
     */
    unique("orders_client_ref_key").on(t.tenantId, t.participationId, t.offeringId, t.clientRef),
    foreignKey({
      columns: [t.tenantId, t.offeringId],
      foreignColumns: [offerings.tenantId, offerings.id],
      name: "orders_tenant_offering_fk",
    }),
    foreignKey({
      columns: [t.tenantId, t.participationId],
      foreignColumns: [participations.tenantId, participations.id],
      name: "orders_tenant_participation_fk",
    }),
    foreignKey({
      columns: [t.tenantId, t.verdictId],
      foreignColumns: [verdicts.tenantId, verdicts.id],
      name: "orders_tenant_verdict_fk",
    }),
    /**
     * BOTH DIRECTIONS, on `verdicts_grant_has_no_ruleset`'s precedent — and the
     * precedent is the point. An implication (`status = 'submitted' OR
     * verdict_id IS NOT NULL`) would permit a SUBMITTED row CARRYING a verdict,
     * a state the sequence never produces and nothing downstream expects. A
     * biconditional refuses it, so "decided" and "has evidence" cannot come
     * apart in either direction.
     */
    check(
      "orders_verdict_iff_decided",
      sql`(${t.status} = 'submitted') = (${t.verdictId} is null)`,
    ),
    check(
      "orders_status_check",
      sql`${t.status} in ('submitted', 'accepted', 'refused', 'unfilled')`,
    ),
    check("orders_tokens_positive", sql`${t.tokens} > 0`),
    check("orders_price_positive", sql`${t.pricePerTokenMinor} > 0`),
    /** Shape, not membership — see CURRENCY COLUMNS at the top of this file. */
    check("orders_currency_shape", sql`${t.currency} ~ '^[A-Z]{3}$'`),
    check("orders_client_ref_shape", sql`${t.clientRef} ~ '^[A-Za-z0-9_-]{1,64}$'`),
  ],
);

/* ------------------------------------------------------------------ */
/* ledger module (future Financial Core)                               */
/* ------------------------------------------------------------------ */

/** Append-only domain event log — anything money- or compliance-shaped. */
export const events = pgTable(
  "events",
  {
    id: id(),
    tenantId: tenantId(),
    stream: text("stream").notNull(), // e.g. "order:<id>"
    type: text("type").notNull(), // e.g. "OrderCreated"
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    actorUserId: uuid("actor_user_id"),
    /**
     * Caller-supplied idempotency key, unique per tenant when present.
     *
     * `recordEvent` runs in its own transaction (modules/README rule 3 — no
     * shared handles, so extraction stays mechanical), which means a caller can
     * commit its own work and then fail before the event lands. The retry is
     * what makes that survivable, and this key is what stops the retry writing
     * a second copy. Append-only means a duplicate could never be deleted,
     * only compensated.
     */
    reference: text("reference"),
    createdAt: createdAt(),
  },
  (t) => [
    index("events_tenant_stream_idx").on(t.tenantId, t.stream),
    /**
     * Deliberately NOT a partial index. Postgres treats NULLs as distinct in a
     * unique index, so events without a reference never collide and append
     * freely — identical behaviour to `where reference is not null`, without
     * the cost: `ON CONFLICT` can only infer a partial index if the statement
     * repeats its exact predicate, and getting that subtly wrong fails at
     * runtime rather than at compile time.
     */
    uniqueIndex("events_tenant_reference_key").on(t.tenantId, t.reference),
  ],
);

/*
 * VISIBILITY — `legal_entities`, `assets` and `offerings` are never anonymously
 * readable, and no public `FOR SELECT` policy on them will exist in any
 * migration (ADR-0013, invariant 1).
 *
 * This is a regulatory constraint, not a technical one. Showing deals to
 * anonymous visitors is a financial promotion under s21 FSMA; the investor read
 * path is authenticated, membership-scoped and verification-gated, and lands
 * with the investor slice. `marketplaces_public_read` (migration 0005) stays
 * the only anonymous read surface, and stays brand-level — no offering-derived
 * data, not even counts.
 *
 * The drift guard's pinned policy inventory is what enforces this: a rogue
 * policy on these three tables is a test failure. That pin now carries
 * regulatory weight, not just hygiene.
 */

/**
 * The accounts a posting moves money between (SPEC-0003 step 5).
 *
 * `external_ref` IS AN OPAQUE STRING, NOT A FOREIGN KEY, and that is a boundary
 * rather than laziness. `ledger` may not reference `platform`'s tables (iron
 * rule 5) — it is the module scheduled to become a Rust service, and a column
 * pointing into another service's storage is a join that cannot survive the
 * move. The caller says which thing an account is for; the ledger records it
 * without ever resolving it.
 *
 * TWO KINDS, NAMING NO TOKEN (founder ruling 4). `offering_subscription` is
 * what the offering has taken in; `participant_commitment` is what the investor
 * has committed. Both are money. Neither name implies a unit of anything else,
 * because an account kind that mentioned tokens would be the first place a
 * token count leaked into a ledger that must only hold currency.
 */
export const ledgerAccounts = pgTable(
  "ledger_accounts",
  {
    id: id(),
    tenantId: tenantId(),
    kind: text("kind", { enum: ["offering_subscription", "participant_commitment"] }).notNull(),
    currency: char("currency", { length: 3 }).notNull(),
    externalRef: text("external_ref").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("ledger_accounts_tenant_idx").on(t.tenantId),
    /**
     * What `post` upserts on. Currency is part of the key because one thing may
     * legitimately have accounts in more than one currency, and merging them
     * would be exactly the mixed-currency sum iron rule 1 forbids.
     */
    unique("ledger_accounts_identity_key").on(t.tenantId, t.kind, t.externalRef, t.currency),
    /** Composite-FK target for `ledger_entries` — same-tenant, not merely referential. */
    unique("ledger_accounts_tenant_id_key").on(t.tenantId, t.id),
    check(
      "ledger_accounts_kind_check",
      sql`${t.kind} in ('offering_subscription', 'participant_commitment')`,
    ),
    /** Shape, not membership — see CURRENCY COLUMNS at the top of this file. */
    check("ledger_accounts_currency_shape", sql`${t.currency} ~ '^[A-Z]{3}$'`),
  ],
);

/**
 * Double-entry lines. One row per leg; a `group_id` ties the legs of one
 * posting together (SPEC-0003 step 5).
 *
 * APPEND-ONLY by grant, joining `events` and `verdicts`: `SELECT, INSERT` only,
 * UPDATE and DELETE revoked in the migration. A correction is a reversing
 * group, never an edited line (iron rule 3).
 *
 * BALANCE IS NOT A CHECK, AND THIS FILE WILL NOT PRETEND OTHERWISE. "Debits
 * equal credits" is a property of a GROUP, and a cross-row sum cannot be a row
 * constraint — the same shape as the supply invariant `publishOffering` holds
 * with a lock. It is enforced in `ledger.post` before a single row is written,
 * and proven by test. Stating which invariants the database holds and which the
 * code holds is the difference between a reader who can trust the schema and
 * one who assumes too much of it.
 *
 * SIGN LIVES IN `direction`, NEVER IN THE AMOUNT. A negative credit and a
 * positive debit are the same thing written two ways, and a table that permits
 * both will eventually hold both.
 */
export const ledgerEntries = pgTable(
  "ledger_entries",
  {
    id: id(),
    tenantId: tenantId(),
    /** Shared by every leg of one posting. Not unique — that is the point. */
    groupId: uuid("group_id").notNull(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => ledgerAccounts.id),
    direction: text("direction", { enum: ["debit", "credit"] }).notNull(),
    amountMinor: bigint("amount_minor", { mode: "bigint" }).notNull(),
    currency: char("currency", { length: 3 }).notNull(),
    /**
     * PER-LEG idempotency key, derived deterministically from the posting's own
     * reference (`<reference>#debit`, `<reference>#credit`). The unique is per
     * row, so one key for a two-legged posting could only ever admit one leg;
     * deriving them keeps a retry of the whole posting a no-op on both.
     */
    reference: text("reference").notNull(),
    /** What the posting was, e.g. `order.accepted`. */
    kind: text("kind").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("ledger_entries_tenant_group_idx").on(t.tenantId, t.groupId),
    index("ledger_entries_tenant_account_idx").on(t.tenantId, t.accountId),
    uniqueIndex("ledger_entries_tenant_reference_key").on(t.tenantId, t.reference),
    foreignKey({
      columns: [t.tenantId, t.accountId],
      foreignColumns: [ledgerAccounts.tenantId, ledgerAccounts.id],
      name: "ledger_entries_tenant_account_fk",
    }),
    check("ledger_entries_direction_check", sql`${t.direction} in ('debit', 'credit')`),
    check("ledger_entries_amount_positive", sql`${t.amountMinor} > 0`),
    /** Shape, not membership — see CURRENCY COLUMNS at the top of this file. */
    check("ledger_entries_currency_shape", sql`${t.currency} ~ '^[A-Z]{3}$'`),
  ],
);

/* ------------------------------------------------------------------ */
/* compliance module (future Compliance Engine)                        */
/* ------------------------------------------------------------------ */

export const rulesets = pgTable(
  "rulesets",
  {
    id: id(),
    tenantId: tenantId(),
    version: text("version").notNull(), // e.g. "2026-08-12.1"
    /** rules as data — jurisdictions, categories, limits (ADR-0002 principle) */
    definition: jsonb("definition").$type<Record<string, unknown>>().notNull(),
    /**
     * Lifecycle, not selection (ADR-0016). `available` = offerable to a new
     * publish; `archived` = off the shelf, but pinned history forever.
     *
     * There is deliberately no "active". A tenant accumulates a LIBRARY of
     * compiled versions and publishing selects one explicitly — "whatever is
     * active" was an ambient default for the most policy-bearing field in the
     * product, which is the shape this codebase refuses everywhere else.
     *
     * Archiving is a shelf, not a bin: it is reversible, and version
     * resolution is NEVER filtered by status, so an archived version still
     * resolves for replay and every past verdict stays answerable.
     */
    status: text("status", { enum: ["available", "archived"] })
      .notNull()
      .default("available"),
    /**
     * Display name for the version, optional and NOT unique — versions of one
     * policy share a label naturally ("UK retail", twice, as it evolves).
     *
     * Metadata, not identity: deliberately excluded from the content-equality
     * set that makes compilation idempotent, so it lives here rather than
     * inside `definition`. See `compileRuleset`.
     */
    label: text("label"),
    createdAt: createdAt(),
  },
  (t) => [
    index("rulesets_tenant_idx").on(t.tenantId),
    /** A version names one definition per tenant — it is what a verdict is
     *  replayed against years later, so it must resolve to exactly one row. */
    uniqueIndex("rulesets_tenant_version_key").on(t.tenantId, t.version),
    check("rulesets_status_check", sql`${t.status} in ('available', 'archived')`),
  ],
);

/**
 * One operator's CDD case for one person (SPEC-0003 B8).
 *
 * TENANT-SCOPED, not platform-global. Each regulated operator carries its own
 * customer-due-diligence obligations and must be able to discharge them: the
 * platform ORCHESTRATES verification, it does not OWN it. So a second tenant
 * onboarding the same person opens its own case, and "KYC once per operator,
 * never per venue" is exactly what the partial unique below expresses — one
 * OPEN case per `(tenant_id, user_id)`, serving all of that tenant's venues.
 *
 * `open | approved | rejected`, and every value has a writer in this slice. The
 * pruned scaffold guessed five (`not_started`, `in_progress`, `review` besides);
 * `not_started` is not a status at all but the ABSENCE of a row, which is what
 * investor-initiated verification makes true, and `review` had no writer.
 *
 * PROVIDER REF ONLY — no identity documents, no PII, ever (ADR-0009). The ref is
 * stored HASHED for the same reason an invitation token is: it is the credential
 * the webhook presents, so a database read must not yield a working one.
 */
export const kycCases = pgTable(
  "kyc_cases",
  {
    id: id(),
    tenantId: tenantId(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    status: text("status", { enum: ["open", "approved", "rejected"] })
      .notNull()
      .default("open"),
    /**
     * SHA-256 of the vendor's case reference. The webhook presents the raw ref;
     * the app hashes it and the GUC carries the hash, so the secret never enters
     * a database session where `pg_stat_activity` or a statement log would hold
     * it. Same reasoning as `invitations.token_hash`.
     */
    providerRefHash: text("provider_ref_hash").notNull(),
    /**
     * The jurisdiction the vendor asserted, snapshotted at approval.
     * Shape-constrained below, like its siblings on `participations` and
     * `legal_entities`.
     *
     * "Like its siblings" is a true sentence as of migration 0024 and was not
     * before it: `legal_entities.jurisdiction` had no shape CHECK, so the class
     * this comment appealed to had three members and two constraints. What
     * makes the claim checkable rather than believed is the jurisdiction census
     * in `security-substrate.test.ts`, not the comment.
     */
    jurisdiction: text("jurisdiction"),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index("kyc_cases_tenant_idx").on(t.tenantId),
    unique("kyc_cases_tenant_id_key").on(t.tenantId, t.id),
    uniqueIndex("kyc_cases_provider_ref_hash_key").on(t.providerRefHash),
    /**
     * PARTIAL, so closed cases accumulate as history rather than blocking a
     * re-run. One open case per person per operator; a rejected case does not
     * bar a second attempt, which is the difference between a refusal and a ban.
     */
    uniqueIndex("kyc_cases_one_open_per_user")
      .on(t.tenantId, t.userId)
      .where(sql`status = 'open'`),
    check("kyc_cases_status_check", sql`${t.status} in ('open', 'approved', 'rejected')`),
    check(
      "kyc_cases_jurisdiction_shape",
      sql`${t.jurisdiction} is null or ${t.jurisdiction} ~ '^[A-Z]{2}$'`,
    ),
    /**
     * AN IMPLICATION, AND NEVER A BICONDITIONAL. Approved implies a
     * jurisdiction; it does NOT say a jurisdiction implies approved.
     *
     * A REJECTED case may legitimately carry the jurisdiction the provider
     * returned — the provider answered the question and then refused the person,
     * and that answer is evidence worth keeping. `decideCase` writes
     * `input.jurisdiction ?? null` on either outcome, so this is a state the
     * shipped code reaches, not a hypothetical. A biconditional here would
     * refuse those rows.
     *
     * THE MIRROR-IMAGE ERROR IS THE EXPENSIVE ONE, and it is why the shape is
     * named in both directions. #71 shipped prose saying "biconditional" over
     * SQL that was half of one — an over-loose constraint, which admits a bad
     * row. Writing a biconditional where an implication is meant is the reverse:
     * it REFUSES correct data, at a webhook, in production, to a caller that will
     * retry harder.
     *
     * The zod refinement on `applyCaseOutcomeSchema` says the same thing in
     * words so the webhook gets a typed 400 instead of a driver error. This is
     * the wall — it holds for any caller that gets past the boundary, and for
     * every row already in the table.
     */
    check(
      "kyc_cases_approved_has_jurisdiction",
      sql`${t.status} <> 'approved' or ${t.jurisdiction} is not null`,
    ),
  ],
);

/**
 * Why a gate opened or refused — the audit trail, and a feature (ADR-0005).
 *
 * APPEND-ONLY by grant: `SELECT, INSERT` only, UPDATE/DELETE revoked in the
 * migration. A correction is a new verdict, never an edited one.
 *
 * TWO FAMILIES, ONE TABLE, kept apart by a biconditional CHECK:
 *
 *   ruleset-judged  VIEW_OFFERING, INVEST, …   ruleset_version NOT NULL
 *   grants          GRANT_*                    ruleset_version NULL
 *
 * A grant is judged by the platform's own gating rules — was the invitation
 * still valid, did verification clear — and a tenant's compiled ruleset has no
 * opinion on either. Pinning some ambient "current policy" version would put a
 * number in the trail that answers no question anyone will ask, so the honest
 * record is that there was no ruleset. The CHECK keys on the `GRANT_` PREFIX
 * rather than an enumerated list of action names: the database constrains the
 * FORM, the registry in `compliance` constrains the MEANING, and a new grant
 * action must not require a migration to become expressible.
 */
export const verdicts = pgTable(
  "verdicts",
  {
    id: id(),
    tenantId: tenantId(),
    /** The user the decision is about. */
    subjectId: uuid("subject_id")
      .notNull()
      .references(() => users.id),
    action: text("action").notNull(),
    allowed: boolean("allowed").notNull(),
    /** Machine-readable reason codes, in `compliance`'s declared order. */
    reasons: jsonb("reasons").$type<string[]>().notNull(),
    /** NULL exactly when `action` is a grant — see the CHECK below. */
    rulesetVersion: text("ruleset_version"),
    /** The full input snapshot, so the decision can be replayed years later. */
    context: jsonb("context").$type<Record<string, unknown>>().notNull(),
    /**
     * Idempotency key, unique per tenant — the same shape `events.reference`
     * uses. A redelivered webhook must leave ONE verdict, not two.
     */
    reference: text("reference"),
    createdAt: createdAt(),
  },
  (t) => [
    index("verdicts_tenant_subject_idx").on(t.tenantId, t.subjectId),
    uniqueIndex("verdicts_tenant_reference_key").on(t.tenantId, t.reference),
    /** Composite-FK target for `orders.verdict_id` — see the note on `offerings`. */
    unique("verdicts_tenant_id_key").on(t.tenantId, t.id),
    /**
     * BOTH DIRECTIONS. `=` rather than an implication: a grant carrying a
     * ruleset version is refused, and so is a ruleset-judged action missing one.
     * A one-way CHECK would let the second case through, and a verdict that
     * cannot say what it was judged against is not evidence of anything.
     */
    check(
      "verdicts_grant_has_no_ruleset",
      // `\\_`, not `\_`. In a template literal `\_` is not an escape sequence, so
      // it collapses to a bare `_` before drizzle ever sees it — and `_` is
      // LIKE's single-character WILDCARD. The constraint then read "GRANT plus
      // any character", which is not the prefix this file, ADR-0005 and
      // `isGrantAction`'s `startsWith("GRANT_")` all describe: `GRANTED` would
      // have been treated as a grant by the database and as an ordinary action
      // by the code.
      sql`(${t.action} like 'GRANT\\_%') = (${t.rulesetVersion} is null)`,
    ),
  ],
);

/* ------------------------------------------------------------------ */
/* chain module (future Custody & Chain Gateway)                       */
/* ------------------------------------------------------------------ */

/*
 * No tables yet. `chain_assets` and `chain_transactions` were scaffolded here
 * and dropped in migration 0012 (ADR-0014) — nothing wrote to either, and
 * `chain_assets` had already been re-pointed once, from offering to asset,
 * before any code touched it.
 *
 * They return with the chain slice, under ADR-0014's rule: a table lands in
 * the same slice as its first writer, born complete in one migration — RLS
 * ENABLE+FORCE, least-privilege grants, its tenant FK and CHECKs (ADR-0015),
 * and its posture tests. The shape is not lost: one-token-per-asset-per-chain
 * is ADR-0012, and it is re-decided with the writer in front of us rather than
 * guessed a year early.
 */
