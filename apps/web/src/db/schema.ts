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
  customType,
  foreignKey,
  primaryKey,
  char,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  smallint,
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
/**
 * Raw bytes, for chain material that IS bytes (SPEC-0004).
 *
 * Account and encryption public keys are 32-byte compressed curve points and
 * extrinsic hashes are 32 bytes; storing them as hex text would be a second
 * encoding to keep consistent, and two spellings of one key compare as two
 * keys. Every column using this carries an `octet_length` CHECK at birth, for
 * the reason the currency shape-CHECK exists: malformed-at-rest should be
 * unrepresentable.
 */
const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType: () => "bytea",
});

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
  (t) => [
    index("memberships_tenant_idx").on(t.tenantId),
    /**
     * R-25 (SPEC-0005 W3, 0060): the three words the enum above names, held by
     * the database too — the TypeScript enum binds the app's writes and nothing
     * else's. `ownsOrAdministers` stays an admit-list beside it.
     */
    check("memberships_role_check", sql`${t.role} in ('owner', 'admin', 'member')`),
  ],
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
     * THE BELT ON RULING 21 — the declared supply cannot exceed the ceiling.
     *
     * The chain mints exactly what is declared, so this number and
     * `chain_assets.supply` are the same number and must obey the same bound.
     * `createAsset` refuses above it with a banner naming it; this is what makes
     * the refusal a property of the DATA rather than of one code path, and it is
     * the reason a future writer — an import, a fixture, a manual correction —
     * cannot declare an asset the chain could never mint.
     *
     * A THIRD HOME FOR ONE NUMBER, and named as such (rule 9). It joins
     * `chain_assets_supply_within_ceiling` (0026) and `SUPPLY_CEILING` in
     * TypeScript. The copies are not merely tolerated: `supply-ceiling.test.ts`
     * reads BOTH constraints out of `pg_constraint` and asserts each holds the
     * value the constant does, so one of them changing turns the others red.
     */
    check("assets_supply_within_ceiling", sql`${t.totalSupply} <= 100000000`),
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
    /**
     * THE MEDIATOR REQUIREMENT — SPEC-0005 W1 (D-1, ruled 5 October 2026).
     * Whether a mediator reviews every subscription under this offering, and
     * why in its issuer's words: the regime is the offering's. Both are pinned
     * at publication beside the ruleset and never change once it is live —
     * 0058's trigger refuses the update — so a change of mind is a new
     * offering. False and null for every offering published before W1, which
     * is what "not required (before W1)" reads.
     */
    mediatorRequired: boolean("mediator_required").notNull().default(false),
    mediatorRequirementReason: text("mediator_requirement_reason"),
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
    /**
     * A REQUIRED OFFERING SAYS WHY (SPEC-0005 W1, addendum 3 #11). Without it a
     * row could be required with no reason, which `requirementOf` reads as "not
     * required (before W1)" while `submitOrder` refers its orders — the two
     * readers of one switch disagreeing. Not required asks nothing: the default
     * every offering published before W1 holds.
     */
    check(
      "offerings_requirement_has_reason",
      sql`${t.mediatorRequired} = false or (${t.mediatorRequirementReason} is not null and btrim(${t.mediatorRequirementReason}) <> '')`,
    ),
  ],
);

/**
 * An investor's intent to take part of an offering, and what was decided about
 * it (SPEC-0003 step 5).
 *
 * FOUR STATUSES, AND THE FOURTH IS THE POINT — and a fifth since W1,
 * `returned`, below the CHECK.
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
    status: text("status", { enum: ["submitted", "accepted", "refused", "unfilled", "returned"] })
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
    /**
     * Composite-FK target for `chain_settlements` (SPEC-0004 C17).
     *
     * Added when `orders` became a composite-FK target for the FIRST time —
     * every other target in this file (`participations`, `verdicts`, `assets`,
     * `legal_entities`, `kyc_cases`, `ledger_accounts`) carries the same
     * `*_tenant_id_key` for the same reason. Logically redundant beside the
     * primary key on `id`; structurally required, because Postgres will not
     * accept a two-column foreign key without a two-column unique to point at.
     */
    unique("orders_tenant_id_key").on(t.tenantId, t.id),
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
     * BOTH DIRECTIONS, on `verdicts_unjudged_has_no_ruleset`'s precedent — and the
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
    /**
     * `returned` (SPEC-0005 W1, addendum 3 #5): accepted, then refused by a
     * person after acceptance — its tokens reverted, its consideration given
     * back by the ledger's `order.refused`. Written by `completeDecision` beside
     * that posting and never otherwise. It keeps its INVEST verdict, so the
     * biconditional above holds; and the capacity sum reads `accepted` alone,
     * so the tranche it held frees.
     */
    check(
      "orders_status_check",
      sql`${t.status} in ('submitted', 'accepted', 'refused', 'unfilled', 'returned')`,
    ),
    check("orders_tokens_positive", sql`${t.tokens} > 0`),
    check("orders_price_positive", sql`${t.pricePerTokenMinor} > 0`),
    /** Shape, not membership — see CURRENCY COLUMNS at the top of this file. */
    check("orders_currency_shape", sql`${t.currency} ~ '^[A-Z]{3}$'`),
    check("orders_client_ref_shape", sql`${t.clientRef} ~ '^[A-Za-z0-9_-]{1,64}$'`),
  ],
);

/**
 * A SEAT — (person, asset, role), granted and revocable, inside one tenant
 * (SPEC-0005 C1a; `docs/specs/SPEC-0005-seat-model.md` §2).
 *
 * A person's POWER on the desk. Not to be confused with `chain_asset_seats`
 * below, which is key material per asset, observed from the chain: the
 * platform holds the key; the person holds the seat. A mediator's seat means
 * "this person may author decisions the platform's key will sign for this
 * asset" — it puts no key in anybody's hands.
 *
 * BESIDE `memberships`, NOT INSTEAD OF IT. A membership says a person belongs
 * to an operator; it confers nothing on any asset. A seat says what a person
 * may do on ONE asset, and a person may hold seats in several tenants — which
 * is what retires "the person's tenant is the first one a membership names".
 *
 * THREE ROLES AND NO FOURTH. The investor's seat is derived, never stored: a
 * participation with standing IS it (ADR-0016). The platform's seat is not
 * tenant-scoped and will be a table of its own. So neither word is in the
 * CHECK, and the CHECK is what keeps them out.
 *
 * REVOCATION IS A ROW'S HISTORY, NOT ITS REMOVAL. `revoked_at` and
 * `revoked_by` are written by UPDATE and the row stays; the app holds no
 * DELETE on this table (0056). The uniqueness below is therefore PARTIAL —
 * one LIVE seat per role per asset per person — so the same seat can be
 * granted again later as a new row beside the old one.
 *
 * Posture is in the migration, as it is for every table here: row security
 * enabled and forced, the tenant's policy and the person's own SELECT-only
 * read, nothing at all for the chain service's role.
 */
export const seats = pgTable(
  "seats",
  {
    id: id(),
    tenantId: tenantId(),
    /** Composite FK below: a seat is on an asset of its OWN tenant. */
    assetId: uuid("asset_id").notNull(),
    /** The person — a global identity, so the same id across tenants. */
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    role: text("role", { enum: ["issuer", "mediator", "auditor"] }).notNull(),
    grantedBy: uuid("granted_by")
      .notNull()
      .references(() => users.id),
    grantedAt: timestamp("granted_at", { withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    revokedBy: uuid("revoked_by").references(() => users.id),
    note: text("note"),
  },
  (t) => [
    index("seats_tenant_idx").on(t.tenantId),
    /** The self-read's road: a person's seats, before any tenant is bound. */
    index("seats_user_idx").on(t.userId),
    /**
     * SAME-TENANT (ADR-0015). Under another tenant's context the policy admits
     * a row naming that tenant, whatever asset it names; this is what refuses
     * a seat on somebody else's asset — the forged route, stopped by the key
     * rather than by an `if`.
     */
    foreignKey({
      columns: [t.tenantId, t.assetId],
      foreignColumns: [assets.tenantId, assets.id],
      name: "seats_tenant_asset_fk",
    }),
    check("seats_role_check", sql`${t.role} in ('issuer', 'mediator', 'auditor')`),
    /**
     * WHAT A DECISION'S AND A HOLD'S SEAT KEY POINTS AT (SPEC-0005 W1, 0058;
     * addendum 3, #9): same-tenant AND the person, so a seat named on either is
     * that row's person's — never another's seat beside one's own name. A
     * composite FK needs a unique on exactly the columns it references, as
     * `orders` needed one for SPEC-0004's settlements. `(tenant_id, id)` alone
     * is unique by the primary key and referenced by nothing (addendum 4, #1).
     */
    unique("seats_tenant_id_user_key").on(t.tenantId, t.id, t.userId),
    /** One LIVE seat per role per asset per person; history is not counted. */
    uniqueIndex("seats_live_key")
      .on(t.tenantId, t.assetId, t.userId, t.role)
      .where(sql`${t.revokedAt} is null`),
  ],
);

/**
 * AN ASSET'S DUTIES POLICY — one version of it (SPEC-0005 W4, migration 0064;
 * decision 5: separation of duties is a per-asset policy, not code).
 *
 * ONE KEY TODAY, `duties`: *permit* — one person may hold the issuer and the
 * mediator seats on this asset, and the desk says so wherever it matters — or
 * *forbid* — no person may hold both; an invitation or an acceptance that would
 * make it so is refused with the policy's sentence. An overlap already in place
 * when *forbid* is recorded is reported, never revoked: a revocation is a
 * person's act with a reason on its own page.
 *
 * EVERY VERSION KEPT, NONE EVER EDITED (I-16): the current policy is the
 * highest version, and a change of mind is the next version beside the last.
 * The app holds SELECT and INSERT and nothing else (0064), as `verdicts` and
 * every table born since; the version's uniqueness is the referee when two
 * people record at once — the second is refused by the key, never a silent
 * overwrite.
 *
 * EVERY ASSET HAS ONE FROM ITS FIRST DAY: 0064 wrote v1 for every asset that
 * existed, `createAsset` writes v1 in the asset's own transaction, and every
 * planter of an asset writes its v1 beside it. An asset without one is a broken
 * row (`AssetPolicyMissing`), never a quiet *permit*.
 *
 * `author_user_id` null is the platform — the migration's v1, and a fixture's.
 */
export const assetPolicies = pgTable(
  "asset_policies",
  {
    id: id(),
    tenantId: tenantId(),
    /** Composite FK below: a policy is on an asset of its OWN tenant. */
    assetId: uuid("asset_id").notNull(),
    /** From 1; the current policy is the highest. */
    version: integer("version").notNull(),
    duties: text("duties", { enum: ["permit", "forbid"] }).notNull(),
    /** Who recorded it — null is the platform (the migration's v1, a fixture's). */
    authorUserId: uuid("author_user_id").references(() => users.id),
    /** Why, in the recorder's words; required by the act, trimmed, never blank. */
    reason: text("reason").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    /**
     * THE SECOND KEY — WHO DECIDES A SUBSCRIPTION (SPEC-0005 R2a, rulings 3.1, 3.2; migration 0070): *every*
     * subscription to a person (level 0); the *offering* decides by its own requirement, pinned at publication
     * (level 1 — W1's, the default, so 0070 reads every version already written as what every asset did); the
     * policy's *grounds* refer what any ticked ground holds for and the rules clear the rest; an *agent* decides what
     * the grounds refer (R2b — refused by the act until it lands).
     */
    referral: text("referral", { enum: ["every", "offering", "grounds", "agent"] }).notNull().default("offering"),
    /** The ticked grounds, in no particular order — non-empty exactly under *grounds* and *agent*, by CHECK. */
    referralGrounds: text("referral_grounds").array().notNull().default(sql`'{}'::text[]`),
    /**
     * *Above ⟨N⟩ units*: in the asset's minor units, as `orders.tokens` holds a count (I-13) — present exactly when
     * its ground is ticked, then above zero.
     */
    referralThreshold: bigint("referral_threshold", { mode: "bigint" }),
    /** *One in ⟨N⟩*, chosen by the order's own id — present exactly when its ground is ticked, then two or more. */
    referralSample: integer("referral_sample"),
  },
  (t) => [
    index("asset_policies_tenant_idx").on(t.tenantId),
    /**
     * SAME-TENANT (ADR-0015), `seats_tenant_asset_fk`'s shape: under another
     * tenant's context the policy admits a row naming that tenant, whatever
     * asset it names; this is what refuses a policy on somebody else's asset.
     * NO ACTION, never cascade — a cascade runs as the owner and would delete
     * append-only rows behind the app's want of DELETE.
     */
    foreignKey({
      columns: [t.tenantId, t.assetId],
      foreignColumns: [assets.tenantId, assets.id],
      name: "asset_policies_tenant_asset_fk",
    }),
    check("asset_policies_duties_check", sql`${t.duties} in ('permit', 'forbid')`),
    check("asset_policies_version_positive", sql`${t.version} >= 1`),
    // R2a (0070): THE SECOND KEY'S SHAPE, each a CHECK the record cannot get round — the act validates the same before
    // it writes, so a refusal here is a fault, never the first word.
    check("asset_policies_referral_check", sql`${t.referral} in ('every', 'offering', 'grounds', 'agent')`),
    check("asset_policies_referral_grounds_known", sql`${t.referralGrounds} <@ array['first-time', 'threshold', 'sample', 'exception']::text[]`),
    /** Grounds under *grounds* and *agent*, and under nothing else. */
    check(
      "asset_policies_referral_grounds_with_setting",
      sql`(${t.referral} in ('grounds', 'agent')) = (cardinality(${t.referralGrounds}) > 0)`,
    ),
    /** A threshold exactly when its ground is ticked, and then above zero. */
    check(
      "asset_policies_referral_threshold_with_ground",
      sql`('threshold' = any(${t.referralGrounds})) = (${t.referralThreshold} is not null) and (${t.referralThreshold} is null or ${t.referralThreshold} > 0)`,
    ),
    /** A sample exactly when its ground is ticked, and then one in two or more. */
    check(
      "asset_policies_referral_sample_with_ground",
      sql`('sample' = any(${t.referralGrounds})) = (${t.referralSample} is not null) and (${t.referralSample} is null or ${t.referralSample} >= 2)`,
    ),
    /** One row per version per asset — the referee of two people recording at once. */
    unique("asset_policies_version_key").on(t.tenantId, t.assetId, t.version),
  ],
);

/**
 * A PLATFORM SEAT (SPEC-0005 R1a, migration 0065; the charter's §2: *a
 * platform seat (person, platform) opens the console*) — a person's power over
 * the platform's own page: every operator read, an operator made. NOT a
 * tenant's: no tenant column and no asset, because the seat is on the
 * platform. Platform staff are not an operator's people (§2).
 *
 * The first is granted from outside — `pnpm console:seat <email> "<reason>"`,
 * as the migration role, `granted_by` null because nobody inside granted it.
 * The rest from the console by a person who holds one (R1b), with a reason at
 * `REASON_FLOOR`; revoked the same way, with one. Revocation is the row's
 * history: `revoked_at`, `revoked_by` and `revoke_note` written by UPDATE —
 * the app's UPDATE reaches those three columns and no other (0065) — and the
 * uniqueness below is PARTIAL, one LIVE seat per person, so a seat can be
 * granted again as a new row.
 *
 * Posture is in the migration: row security enabled and forced, the person's
 * own SELECT-only read, and the console's read and writes admitted by
 * `platform_seat_held()` — the one text of the console predicate, which every
 * console policy on every table asks.
 */
export const platformSeats = pgTable(
  "platform_seats",
  {
    id: id(),
    /** The person — a global identity. */
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    /** Who granted it; NULL for the bootstrap's — nobody inside granted the first. */
    grantedBy: uuid("granted_by").references(() => users.id),
    grantedAt: timestamp("granted_at", { withTimezone: true }).notNull().defaultNow(),
    /** Why — the bootstrap's reason, the grant page's (R1b); never blank. */
    note: text("note").notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    revokedBy: uuid("revoked_by").references(() => users.id),
    revokeNote: text("revoke_note"),
  },
  (t) => [
    check("platform_seats_note_present", sql`btrim(${t.note}) <> ''`),
    /** A revocation is whole or absent: its clock, its author and its reason together. */
    check(
      "platform_seats_revocation_whole",
      sql`(${t.revokedAt} is null) = (${t.revokedBy} is null) and (${t.revokedAt} is null) = (${t.revokeNote} is null)`,
    ),
    /** One LIVE seat per person; history is not counted (`seats_live_key`'s shape). */
    uniqueIndex("platform_seats_live_key")
      .on(t.userId)
      .where(sql`${t.revokedAt} is null`),
  ],
);

/**
 * AN OPERATOR INVITATION (SPEC-0005 R1c, migration 0066; the brief's 3.7 (a)) —
 * the seat invitation one level up: a platform seat issues it with the
 * operator's name, its slug and its owner's address; the owner redeems it at
 * sign-in by that address, and the redeem makes the operator — the tenant, the
 * owner membership and the `TenantCreated` — in one transaction, the issuer
 * its author. NOT a tenant's: no tenant column, because no tenant exists until
 * it is redeemed; `accepted_tenant_id` names the one it became.
 *
 * The token mechanics are the seat invitation's: minted once, stored only as
 * its SHA-256, a seven-day expiry judged where it matters and stored as no
 * state. A ROW'S LIFE IS ITS OWN — pending, then accepted (the operator it
 * became, and whose) or withdrawn (by whom, when, why); an expired or
 * withdrawn one is replaced by a fresh row, never revived (ruling 3). The app
 * holds SELECT, INSERT, and UPDATE of the lifecycle columns alone (0066).
 */
export const operatorInvitations = pgTable(
  "operator_invitations",
  {
    id: id(),
    /** The operator's name, trimmed — `createOperator`'s rule, 1–120 characters. */
    name: text("name").notNull(),
    /** The operator's slug — `SLUG_PATTERN`, never parsed; one PENDING invitation per slug (below). */
    slug: text("slug").notNull(),
    /** The owner's address, lower-cased on write as `users.email` is; the address that must sign in. */
    ownerEmail: text("owner_email").notNull(),
    /** The note the New operator form carries — null where none was given. */
    note: text("note"),
    /** SHA-256 hex of the token, never the token. */
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    state: text("state", { enum: ["pending", "accepted", "withdrawn"] }).notNull().default("pending"),
    /** The platform person who issued it — the `TenantCreated`'s author when it is redeemed. */
    invitedBy: uuid("invited_by")
      .notNull()
      .references(() => users.id),
    invitedAt: timestamp("invited_at", { withTimezone: true }).notNull().defaultNow(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    /** The person who redeemed it — the owner, by the address (the seat invitation's `accepted_by`). */
    acceptedBy: uuid("accepted_by").references(() => users.id),
    /** The operator it became. */
    acceptedTenantId: uuid("accepted_tenant_id").references(() => tenants.id),
    withdrawnBy: uuid("withdrawn_by").references(() => users.id),
    withdrawnAt: timestamp("withdrawn_at", { withTimezone: true }),
    withdrawNote: text("withdraw_note"),
  },
  (t) => [
    /** ONE PENDING invitation per slug; expiry is the mint's to judge, a partial index cannot read the clock. */
    uniqueIndex("operator_invitations_one_pending")
      .on(t.slug)
      .where(sql`${t.state} = 'pending'`),
    check("operator_invitations_name_present", sql`btrim(${t.name}) <> ''`),
    check("operator_invitations_owner_email_lower", sql`${t.ownerEmail} = lower(${t.ownerEmail})`),
    check("operator_invitations_token_shape", sql`${t.tokenHash} ~ '^[0-9a-f]{64}$'`),
    check("operator_invitations_state_check", sql`${t.state} in ('pending', 'accepted', 'withdrawn')`),
    check(
      "operator_invitations_accepted_shape",
      sql`(${t.state} = 'accepted') = (${t.acceptedAt} is not null and ${t.acceptedBy} is not null and ${t.acceptedTenantId} is not null)`,
    ),
    check(
      "operator_invitations_withdrawn_shape",
      sql`(${t.state} = 'withdrawn') = (${t.withdrawnAt} is not null and ${t.withdrawnBy} is not null and ${t.withdrawNote} is not null and btrim(${t.withdrawNote}) <> '')`,
    ),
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
    /**
     * WHO WAS JUDGED — null exactly for `REFUSE_SETTLEMENT` (ruling 31).
     *
     * NOT NULL for every other action, and that guarantee is not weakened: it
     * moved from the column to the biconditional below, which is stricter than
     * the column was — it also refuses a settlement refusal that NAMES someone.
     *
     * A settlement refusal judges the SETTLEMENT, never a person. An investor we
     * custody who appears on a leg of a stranger's settlement is not accused of
     * anything, and a verdicts row bearing their id would hang an
     * adverse-looking record on a user nobody judged. Several of our parties on
     * one settlement would also force a pick among a tenant's possessions —
     * precisely the pattern ruling 30 buried.
     *
     * Nothing is lost: the affected parties stay fully recoverable through
     * `chain_settlement_legs` → `chain_investor_accounts` → `participations`.
     */
    subjectId: uuid("subject_id").references(() => users.id),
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
    /**
     * REDUNDANT BY DESIGN — ruling 26, and it costs one small index.
     *
     * `(tenant_id, id)` is already unique; adding `allowed` makes the triple a
     * legal FK target, so `chain_settlements` can reference the verdict AND its
     * answer in ONE constraint. That is what lets the chain service — which
     * holds no grant on this table at all (C21) — prove not just that a verdict
     * exists but that it said what the mediate job claims it said.
     *
     * The alternative was to trust the enqueuer. Authorship checked beats
     * authorship trusted: the author writes under a constraint that knows.
     */
    unique("verdicts_tenant_id_outcome_key").on(t.tenantId, t.id, t.allowed),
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
      // RENAMED — ruling 31. The old name said `grant`, and the rule is no
      // longer about grants: it always meant "versioned IFF ruleset-judged",
      // and `GRANT_` was merely that family's first genus. A constraint whose
      // name describes a narrower rule than it enforces is a constraint the
      // next reader will misjudge.
      "verdicts_unjudged_has_no_ruleset",
      // `\\_`, not `\_`. In a template literal `\_` is not an escape sequence, so
      // it collapses to a bare `_` before drizzle ever sees it — and `_` is
      // LIKE's single-character WILDCARD. The constraint then read "GRANT plus
      // any character", which is not the prefix this file, ADR-0005 and
      // `isGrantAction`'s `startsWith("GRANT_")` all describe: `GRANTED` would
      // have been treated as a grant by the database and as an ordinary action
      // by the code.
      //
      // `REFUSE_SETTLEMENT` joins by NAME, never by pattern. It is deliberately
      // not dressed as a `GRANT_`, because it is not one and a vocabulary that
      // lies at its edges rots from them. A version names the rules that
      // judged; no ruleset judges the default-refuse, and minting one would be
      // "whatever is current" wearing a number — what `rulesets` already
      // outlaws.
      sql`(${t.action} like 'GRANT\\_%' or ${t.action} = 'REFUSE_SETTLEMENT') = (${t.rulesetVersion} is null)`,
    ),
    /**
     * NO DEFENDANT — ruling 31, and BOTH directions.
     *
     * A settlement refusal names nobody, and nothing else may go unnamed. The
     * `=` is what carries the second half: this is also the constraint that
     * keeps `subject_id` mandatory everywhere it was before the column stopped
     * saying so.
     */
    check(
      "verdicts_settlement_refusal_has_no_subject",
      sql`(${t.action} = 'REFUSE_SETTLEMENT') = (${t.subjectId} is null)`,
    ),
    /**
     * NEVER YES — ruling 31.
     *
     * A refusal that allows is not an error state to be tested for; it is a
     * sentence that must not parse. With this, the letter's whole semantics
     * live in DDL: no defendant, no rulebook, never yes. An implication rather
     * than an equivalence on purpose — plenty of OTHER actions are legitimately
     * `allowed = false`.
     */
    check(
      "verdicts_settlement_refusal_never_allows",
      sql`${t.action} <> 'REFUSE_SETTLEMENT' or ${t.allowed} = false`,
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

/* ==================================================================== *
 * SPEC-0004 — the chain slice (C15–C23)
 *
 * Seven tables, born complete (ADR-0014/0015). Chain facts are GLOBAL —
 * an asset id, a settlement ref and an account key mean the same thing to
 * every holder on the network. These rows are tenant-scoped DOMAIN MIRRORS
 * of them, so RLS applies here exactly as it does everywhere else, and the
 * global fact never becomes a route around tenancy.
 *
 * The chain service's own database role, its grant matrix and every policy
 * live in the migration beside these definitions — drizzle expresses none of
 * ENABLE/FORCE, grants or policies (see 0001).
 * ==================================================================== */

/**
 * A domain asset's chain counterpart (C15).
 *
 * `id` IS THE STABLE ID, and it is load-bearing rather than a habit: it is
 * minted before any chain contact and is the generator's input for the neutral
 * on-chain code (SPEC-0004's code-generator doctrine). Because the row and its
 * code exist before the first extrinsic, a burst interrupted halfway RESUMES
 * with the same code instead of minting a second asset (C10).
 *
 * `on_chain_asset_id` is null until `AssetCreated` confirms — the u32 is the
 * chain's identity for this asset, and we do not invent it locally.
 */
export const chainAssets = pgTable(
  "chain_assets",
  {
    id: id(),
    tenantId: tenantId(),
    assetId: uuid("asset_id").notNull(),
    /** The chain's `u32`. Null until `AssetCreated`; the identity thereafter. */
    onChainAssetId: bigint("on_chain_asset_id", { mode: "number" }),
    /** The generated neutral code. Opaque by construction — see the generator. */
    code: text("code").notNull(),
    /**
     * ZERO, and the CHECK pins it. On-chain amounts are TOKEN COUNTS, not money
     * (SPEC-0004's decimals doctrine): leg decryption cost is the square root of
     * the amount, Fiamora decrypts every leg as auditor and mediator, so
     * magnitude is a platform cost paid forever. Never conflated with the
     * ledger's currency registry — that is iron rule 1's scale, this is a
     * decryption-cost choice.
     */
    decimals: smallint("decimals").notNull().default(0),
    /**
     * The belt on the domain ceiling. The domain refuses above 100,000,000 with
     * a typed error; this CHECK catches any writer that bypasses it. Both cite
     * SPEC-0004's ceiling doctrine as the one home, which is what stops the two
     * drifting apart.
     */
    supply: bigint("supply", { mode: "bigint" }).notNull(),
    /**
     * What the CHAIN says the total supply is — read back, never derived.
     *
     * THE SECOND COLUMN EXISTS TO DISAGREE WITH THE FIRST (C49, #108). `supply`
     * above is the figure the operator requested; this is what the ledger
     * reports afterwards. Rendering the first in both places would have produced
     * an agreement indicator that agrees with itself, and an audit that cannot
     * fail is not an audit.
     *
     * Null until `AssetMinted` has been observed and the readback has run —
     * "not yet confirmed", which the panel says in those words rather than
     * showing a hopeful match.
     */
    chainTotalSupply: bigint("chain_total_supply", { mode: "bigint" }),
    /**
     * How many auditor/mediator seats the chain permits on this asset.
     *
     * Read back rather than assumed. `MaxAssetAuditors` and `MaxAssetMediators`
     * are 2 today, and "the second seat is free" is a claim about what the chain
     * enforces — so it is computed from a stored number, not from a constant
     * this codebase believes.
     */
    maxSeats: smallint("max_seats"),
    burstState: text("burst_state", {
      enum: ["pending", "registering", "creating", "minting", "complete", "failed"],
    })
      .notNull()
      .default("pending"),
    createdAt: createdAt(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (t) => [
    index("chain_assets_tenant_idx").on(t.tenantId),
    /** One domain asset has at most one chain asset (C11). */
    unique("chain_assets_asset_key").on(t.assetId),
    unique("chain_assets_code_key").on(t.code),
    /** Composite-FK target for legs, holdings and settlements. */
    unique("chain_assets_tenant_id_key").on(t.tenantId, t.id),
    foreignKey({
      columns: [t.tenantId, t.assetId],
      foreignColumns: [assets.tenantId, assets.id],
      name: "chain_assets_tenant_asset_fk",
    }),
    /** Null while unconfirmed; unique once the chain has spoken. */
    uniqueIndex("chain_assets_on_chain_id_key")
      .on(t.onChainAssetId)
      .where(sql`${t.onChainAssetId} is not null`),
    check("chain_assets_decimals_zero", sql`${t.decimals} = 0`),
    /**
     * THE IDENTITY FITS THE IDENTITY'S WIDTH. `on_chain_asset_id` is documented
     * above as the chain's `u32`, and was stored in an unbounded `bigint` with
     * nothing but a unique index on it — so the column could hold a value the
     * type it mirrors cannot. Narrowing one in the sidecar TRUNCATES: `2^32 + 1`
     * becomes `1`, a perfectly valid id for a DIFFERENT asset, with no error to
     * notice. `widths::asset_id` refuses at the boundary; this is the belt, the
     * same pairing `supply` already has with `SUPPLY_CEILING`.
     */
    check(
      "chain_assets_on_chain_id_fits_u32",
      sql`${t.onChainAssetId} is null or (${t.onChainAssetId} >= 0 and ${t.onChainAssetId} <= 4294967295)`,
    ),
    check(
      "chain_assets_supply_within_ceiling",
      sql`${t.supply} > 0 and ${t.supply} <= 100000000`,
    ),
    check(
      "chain_assets_burst_state_check",
      sql`${t.burstState} in ('pending', 'registering', 'creating', 'minting', 'complete', 'failed')`,
    ),
  ],
);

/**
 * The issuer's confidential account, anchored to the LEGAL ENTITY (C16).
 *
 * TWO ACCOUNT TABLES, and the split is the ruling rather than an accident. The
 * issuer account belongs to a legal entity; the investor account belongs to a
 * participation. Their common columns below are NOMINALLY IDENTICAL — same
 * names, same types, same constraints — so the two read as one concept wearing
 * two anchors.
 *
 * THERE IS NO UNION VIEW, deliberately. A caller that wants both asks both.
 * That keeps every foreign key composite and same-tenant with no nullable arms
 * (ADR-0015), and it keeps the two lifecycles legible: an issuer account is
 * provisioned at tokenization, an investor account at first settlement-bound
 * allocation.
 *
 * PUBLIC KEYS ONLY. No seed, no secret, no key material of any kind — those
 * live in the chain service and never reach this database (C8).
 */
export const chainIssuerAccounts = pgTable(
  "chain_issuer_accounts",
  {
    id: id(),
    tenantId: tenantId(),
    legalEntityId: uuid("legal_entity_id").notNull(),
    accountPublicKey: bytea("account_public_key").notNull(),
    encryptionPublicKey: bytea("encryption_public_key").notNull(),
    /**
     * The HKDF label, never the seed. Kept STRUCTURED rather than opaque
     * (ruled 2026-08-23): the anchor is already a column beside it, so opacity
     * would cost recovery legibility and buy nothing.
     */
    derivationLabel: text("derivation_label").notNull(),
    registeredAt: timestamp("registered_at", { withTimezone: true }),
    registrationExtrinsic: bytea("registration_extrinsic"),
    createdAt: createdAt(),
  },
  (t) => [
    index("chain_issuer_accounts_tenant_idx").on(t.tenantId),
    unique("chain_issuer_accounts_entity_key").on(t.legalEntityId),
    unique("chain_issuer_accounts_account_key").on(t.accountPublicKey),
    foreignKey({
      columns: [t.tenantId, t.legalEntityId],
      foreignColumns: [legalEntities.tenantId, legalEntities.id],
      name: "chain_issuer_accounts_tenant_entity_fk",
    }),
    check(
      "chain_issuer_accounts_account_key_width",
      sql`octet_length(${t.accountPublicKey}) = 32`,
    ),
    check(
      "chain_issuer_accounts_enc_key_width",
      sql`octet_length(${t.encryptionPublicKey}) = 32`,
    ),
  ],
);

/**
 * The investor's confidential account, anchored to the PARTICIPATION (C7, C16).
 *
 * ONE ACCOUNT PER PARTICIPATION. The benefit is honestly bounded and stated
 * rather than implied: registration events link accounts to DIDs and chain
 * identity is singular (SPIKE-0001 Q10(c)), so per-participation granularity
 * buys BLAST-RADIUS CONTAINMENT and clean domain mirroring — not anonymity.
 *
 * Columns below are nominally identical to `chain_issuer_accounts`; only the
 * anchor differs. See that table for why there is no union view.
 */
export const chainInvestorAccounts = pgTable(
  "chain_investor_accounts",
  {
    id: id(),
    tenantId: tenantId(),
    participationId: uuid("participation_id").notNull(),
    accountPublicKey: bytea("account_public_key").notNull(),
    encryptionPublicKey: bytea("encryption_public_key").notNull(),
    derivationLabel: text("derivation_label").notNull(),
    registeredAt: timestamp("registered_at", { withTimezone: true }),
    registrationExtrinsic: bytea("registration_extrinsic"),
    createdAt: createdAt(),
  },
  (t) => [
    index("chain_investor_accounts_tenant_idx").on(t.tenantId),
    unique("chain_investor_accounts_participation_key").on(t.participationId),
    unique("chain_investor_accounts_account_key").on(t.accountPublicKey),
    foreignKey({
      columns: [t.tenantId, t.participationId],
      foreignColumns: [participations.tenantId, participations.id],
      name: "chain_investor_accounts_tenant_participation_fk",
    }),
    check(
      "chain_investor_accounts_account_key_width",
      sql`octet_length(${t.accountPublicKey}) = 32`,
    ),
    check(
      "chain_investor_accounts_enc_key_width",
      sql`octet_length(${t.encryptionPublicKey}) = 32`,
    ),
  ],
);

/**
 * The chain-side counterpart of a token transfer (C17).
 *
 * ORIGIN IS A DISCRIMINATOR, NOT A NULLABLE INFERENCE. Mediator scope is
 * per-asset and GLOBAL: anyone holding one of our assets can raise a settlement
 * our key gates, so the watcher follows the ASSET, not our own orders (C36a).
 * Rather than let a null `order_id` silently mean "external", provenance is
 * declared — and the biconditional CHECK below makes the two statements one
 * fact that cannot drift apart.
 *
 * ONE TABLE, ONE STATE MACHINE. What differs between a settlement we raised and
 * one a stranger raised is where it came from, not what shape it has or how it
 * is walked.
 *
 * THERE IS NO `stalled` COLUMN, deliberately (C45). Stalledness is a statement
 * about OUR PROCESSING, not about the chain — it is derived from the job
 * dimension and alarmed, never stored as a settlement status.
 */
export const chainSettlements = pgTable(
  "chain_settlements",
  {
    id: id(),
    tenantId: tenantId(),
    origin: text("origin", { enum: ["platform", "external"] }).notNull(),
    /** Null exactly when `origin = 'external'` — see the biconditional. */
    orderId: uuid("order_id"),
    /**
     * THE SETTLEMENT NAMES ITS OWN ASSET — ruling 30.
     *
     * Before this column a settlement recorded no asset at all, and every
     * consumer that needed one invented the same join:
     * `join chain_assets ca on ca.tenant_id = cs.tenant_id ... limit 1`.
     * That is correct only when a tenant holds exactly one tokenized asset —
     * and nothing enforces that, since `chain_assets` is unique on `asset_id`,
     * never on `tenant_id`. Two live queries guessed: the holdings delta on
     * `ReceiverClaimed`, and the revert job's header, which took
     * `on_chain_asset_id` from an arbitrary row and built a proof against it.
     *
     * The guess was not laziness. `fiamora_chain` holds no grant whatsoever on
     * `orders`, `offerings` or `assets`, so the domain path that would answer
     * the question is unreachable from the sidecar for BOTH origins. The only
     * lawful answer is for the settlement to carry it, which is what this is.
     *
     * NOT NULL: a settlement whose asset is unknown is exactly the state that
     * produced the defect. The value is in hand at both write sites — the
     * ingest resolves it from the opened leg, the settle path from its own
     * precondition — so nothing has to go looking for it.
     */
    chainAssetId: uuid("chain_asset_id").notNull(),
    /** The chain's 32-byte ref. Null until `SettlementCreated`. */
    settlementRef: bytea("settlement_ref"),
    /**
     * `Executed` IS NOT `settled`. The chain's four states collapse to four
     * domain ones, and the collapse is where the honesty lives: chain `Pending`
     * AND chain `Executed` both map to `pending`, because `Executed` means every
     * affirmation is in — not that the asset moved. `settled` follows the
     * last claim of ours (C38 as amended at the PR-8 checkpoint); `Finalized`
     * is the chain's housekeeping after it and changes nothing.
     */
    domainState: text("domain_state", {
      enum: ["pending", "settled", "rejected", "reverted"],
    })
      .notNull()
      .default("pending"),
    /** The settlement-time verdict (C35) — the second run of the verdict. */
    verdictId: uuid("verdict_id"),
    /**
     * THE OUTCOME THE MEDIATOR WAS AUTHORISED BY — ruling 26.
     *
     * Written by the service beside `verdict_id`, and the widened FK
     * `(tenant_id, verdict_id, verdict_allowed)` refuses the absent, the
     * cross-tenant AND the MISMATCHED in one breath. A mediate job claiming
     * "approved" against a verdict that said no cannot be recorded, so it cannot
     * be signed.
     *
     * `accept` is then DERIVED from this column, never carried as a bare
     * boolean: no truth value exists in the runner that the schema has not
     * already sworn to.
     */
    verdictAllowed: boolean("verdict_allowed"),
    createdAt: createdAt(),
    settledAt: timestamp("settled_at", { withTimezone: true }),
    rejectedAt: timestamp("rejected_at", { withTimezone: true }),
    revertedAt: timestamp("reverted_at", { withTimezone: true }),
    /**
     * WHAT THE INGEST CONCLUDED — ruling 36.
     *
     * Null until an ingest has run. Then one of three words, and the panel can
     * ask for it in SQL without decoding a leg or dialling the chain:
     *
     * - `recorded` — the parties resolved and the legs are the chain's own.
     * - `unindexed` — a party's `EncryptionKeyAccount` is absent and the bound
     *   is spent. The chain will never index them, so waiting longer is not
     *   patience, it is a job that runs every thirty seconds for ever.
     * - `cleared`  — the settlement was already finalized when we recorded it,
     *   so the legs are history rather than live state and nothing more will
     *   change them.
     *
     * A COLUMN RATHER THAN A NOTE IN `chain_jobs.params`, because `params` is
     * the job's INPUT and this is the settlement's own conclusion — and because
     * jobs are swept while settlements are durable. The panel filters on it.
     */
    ingestDisposition: text("ingest_disposition", {
      enum: ["recorded", "unindexed", "cleared"],
    }),
    /**
     * WHEN THE LAST LEG OF OURS WAS CLAIMED — the moment of delivery.
     *
     * The leg has carried its own `claimed_at` since 0026; the settlement had
     * none, because `settled` used to be written by the Finalized branch and
     * `settled_at` was the only time anyone asked for. Ruling 42(c) keys
     * `settled` on the receiver's claim, so the settlement needs the claim's own
     * time — and the panel needs to show delivery apart from the chain's later
     * housekeeping, which is what `03` is.
     */
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
  },
  (t) => [
    /**
     * BOTH OR NEITHER, and this is not tidiness — it closes a hole.
     *
     * A multi-column FK defaults to MATCH SIMPLE, which is NOT ENFORCED AT ALL
     * when any of its columns is null. So `verdict_id` set with
     * `verdict_allowed` null would slip past the widened key entirely and
     * reintroduce exactly the trust ruling 26 removes. This CHECK is what makes
     * the pair inseparable.
     */
    check(
      "chain_settlements_verdict_pair",
      sql`(${t.verdictId} is null) = (${t.verdictAllowed} is null)`,
    ),
    index("chain_settlements_tenant_idx").on(t.tenantId),
    index("chain_settlements_state_idx").on(t.domainState),
    /** Composite-FK target for legs and holdings. */
    unique("chain_settlements_tenant_id_key").on(t.tenantId, t.id),
    /** One settlement per order (C32) — and null orders do not collide. */
    uniqueIndex("chain_settlements_order_key")
      .on(t.orderId)
      .where(sql`${t.orderId} is not null`),
    uniqueIndex("chain_settlements_ref_key")
      .on(t.settlementRef)
      .where(sql`${t.settlementRef} is not null`),
    foreignKey({
      columns: [t.tenantId, t.orderId],
      foreignColumns: [orders.tenantId, orders.id],
      name: "chain_settlements_tenant_order_fk",
    }),
    /**
     * SAME-TENANT BY KEY (ADR-0015). The target
     * `chain_assets_tenant_id_key` already existed — ruling 26's redundant
     * unique, earning its second use — so a settlement cannot name an asset
     * belonging to another tenant even if the id were guessed correctly.
     */
    foreignKey({
      columns: [t.tenantId, t.chainAssetId],
      foreignColumns: [chainAssets.tenantId, chainAssets.id],
      name: "chain_settlements_tenant_chain_asset_fk",
    }),
    index("chain_settlements_chain_asset_idx").on(t.chainAssetId),
    foreignKey({
      // THREE COLUMNS — ruling 26. `(tenant_id, verdict_id)` proved a verdict
      // EXISTS and was this tenant's; adding the outcome makes the same key
      // prove it SAID WHAT THE JOB CLAIMS. One constraint refuses the absent,
      // the cross-tenant and the mismatched, and the chain service still holds
      // no read access to `verdicts` whatsoever (C21).
      //
      // The target is `verdicts_tenant_id_outcome_key`, a redundant unique that
      // exists only to be referenced. RI checks are performed by Postgres with
      // the table owner's reach, so this is an oracle across a grant wall: a
      // writer proving facts about a table it cannot read.
      columns: [t.tenantId, t.verdictId, t.verdictAllowed],
      foreignColumns: [verdicts.tenantId, verdicts.id, verdicts.allowed],
      name: "chain_settlements_tenant_verdict_fk",
    }),
    check("chain_settlements_origin_check", sql`${t.origin} in ('platform', 'external')`),
    check(
      "chain_settlements_domain_state_check",
      sql`${t.domainState} in ('pending', 'settled', 'rejected', 'reverted')`,
    ),
    /**
     * THE BICONDITIONAL: `origin = 'platform'` if and only if `order_id` is
     * present. Written as an equivalence rather than two implications so
     * neither half can be satisfied alone — a platform settlement with no
     * order, and an external settlement carrying one, are both unrepresentable.
     */
    check(
      "chain_settlements_origin_order_biconditional",
      sql`(${t.origin} = 'platform') = (${t.orderId} is not null)`,
    ),
    check(
      "chain_settlements_ingest_disposition_check",
      sql`${t.ingestDisposition} is null or ${t.ingestDisposition} in ('recorded', 'unindexed', 'cleared')`,
    ),
    /**
     * ONLY AN EXTERNAL SETTLEMENT IS INGESTED. A platform settlement raised its
     * own legs at the settle path and no ingest ever touches it, so a
     * disposition on one would be a claim about work that did not happen.
     */
    check(
      "chain_settlements_disposition_is_external",
      sql`${t.ingestDisposition} is null or ${t.origin} = 'external'`,
    ),
  ],
);

/**
 * A settlement's legs (C18).
 *
 * PLURAL BY CONSTRUCTION, SINGLE-LEG BY DOMAIN RULE. The chain permits ten legs
 * per settlement; every flow in this slice uses one, and the domain refuses more
 * with a typed error (C33). The constraint lives in the DOMAIN, not in these
 * column shapes — a one-leg assumption baked into the schema would have to be
 * migrated out the first time an atomic swap is wanted.
 */
export const chainSettlementLegs = pgTable(
  "chain_settlement_legs",
  {
    tenantId: tenantId(),
    settlementId: uuid("settlement_id").notNull(),
    legId: smallint("leg_id").notNull(),
    senderAccountKey: bytea("sender_account_key").notNull(),
    receiverAccountKey: bytea("receiver_account_key").notNull(),
    /** A TOKEN COUNT, not money. `decimals = 0` — see `chain_assets`. */
    amount: bigint("amount", { mode: "bigint" }).notNull(),
    senderStatus: text("sender_status", {
      enum: ["pending", "affirmed", "rejected", "finalized"],
    })
      .notNull()
      .default("pending"),
    receiverStatus: text("receiver_status", {
      enum: ["pending", "affirmed", "rejected", "finalized"],
    })
      .notNull()
      .default("pending"),
    /**
     * NO `finalized` HERE, and the asymmetry is the pallet's.
     *
     * Sender and receiver each have a finalisation the chain emits —
     * `SenderCounterUpdated` and `ReceiverClaimed`, one `pending_final` apiece.
     * The mediator has none: the pallet never finalises a mediator's
     * affirmation separately, so the word had no producer and never could. A
     * state the schema promises and nothing can reach is a state that reads as
     * "not yet" for ever.
     */
    mediatorStatus: text("mediator_status", {
      enum: ["pending", "affirmed", "rejected"],
    })
      .notNull()
      .default("pending"),
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
    /**
     * REVERTS TOLD APART BY SIDE — ruling 42, and one column could not.
     *
     * There was a single `reverted_at`. PR 9 gives the receiver a revert of its
     * own (`ReceiverAffirmationReverted`, 0x0e), so both sides would have
     * written the same column and "which side withdrew" would have become
     * unanswerable from the row — while the interpreter's ruling-40(d) branch
     * keys on exactly that question.
     *
     * The status returns to `pending` on a revert, because the affirmation is
     * WITHDRAWN rather than refused, so the timestamp is the only thing that can
     * answer "has this side reverted at all".
     */
    senderRevertedAt: timestamp("sender_reverted_at", { withTimezone: true }),
    receiverRevertedAt: timestamp("receiver_reverted_at", { withTimezone: true }),
    createdAt: createdAt(),
    /**
     * WHICH KIND OF 32-BYTE KEY THE COLUMN BESIDE THIS ONE HOLDS.
     *
     * Ordinarily an ACCOUNT key, resolved through custody or the chain's
     * `EncryptionKeyAccount` index. When a party is `unindexed` there is no
     * account key to resolve — that absence is the whole disposition — so the
     * leg is recorded with the ENCRYPTION key the leg itself carries, which is
     * what the chain published and all anyone can know.
     *
     * The width CHECK cannot tell them apart: both are 32 bytes. Without this
     * column a reader would take an encryption key for an account key and join
     * against custody for ever without a match.
     */
    senderKeyKind: text("sender_key_kind", { enum: ["account", "encryption"] })
      .notNull()
      .default("account"),
    receiverKeyKind: text("receiver_key_kind", { enum: ["account", "encryption"] })
      .notNull()
      .default("account"),
  },
  (t) => [
    index("chain_settlement_legs_tenant_idx").on(t.tenantId),
    /**
     * THE TABLE DECLARES ITS IDENTITY. This was a UNIQUE named `_pk`, which
     * every tool renders as a primary key and which was not one — the table had
     * no declared identity at all, and the DBML regeneration is what noticed.
     * `(settlement_id, leg_id)` IS the leg. No FK references the pair, both
     * columns are already NOT NULL, and `on conflict (settlement_id, leg_id)`
     * keeps working because a primary key is a unique index.
     */
    primaryKey({
      columns: [t.settlementId, t.legId],
      name: "chain_settlement_legs_pkey",
    }),
    foreignKey({
      columns: [t.tenantId, t.settlementId],
      foreignColumns: [chainSettlements.tenantId, chainSettlements.id],
      name: "chain_settlement_legs_tenant_settlement_fk",
    }),
    /**
     * NON-NEGATIVE, NOT POSITIVE — and the difference is who raised the leg.
     *
     * An EXTERNAL settlement's legs are the chain's business: a stranger may
     * raise whatever the pallet accepts, and refusing to record a leg the chain
     * plainly holds would make this projection a lie about what happened. So
     * zero is representable here.
     *
     * A leg WE raise for no tokens is a mistake, and it is refused at the seam
     * as `LegNotPositive` — where the caller can see it, rather than as a
     * constraint violation inside the sidecar after the job is queued. The pair
     * is deliberate: the table records what the chain did, the seam governs what
     * we ask for. Negative stays refused everywhere; there is no such leg.
     */
    check("chain_settlement_legs_amount_non_negative", sql`${t.amount} >= 0`),
    check(
      "chain_settlement_legs_sender_status_check",
      sql`${t.senderStatus} in ('pending', 'affirmed', 'rejected', 'finalized')`,
    ),
    check(
      "chain_settlement_legs_receiver_status_check",
      sql`${t.receiverStatus} in ('pending', 'affirmed', 'rejected', 'finalized')`,
    ),
    check(
      "chain_settlement_legs_mediator_status_check",
      sql`${t.mediatorStatus} in ('pending', 'affirmed', 'rejected')`,
    ),
    check(
      "chain_settlement_legs_sender_key_width",
      sql`octet_length(${t.senderAccountKey}) = 32`,
    ),
    check(
      "chain_settlement_legs_receiver_key_width",
      sql`octet_length(${t.receiverAccountKey}) = 32`,
    ),
    check(
      "chain_settlement_legs_sender_key_kind_check",
      sql`${t.senderKeyKind} in ('account', 'encryption')`,
    ),
    check(
      "chain_settlement_legs_receiver_key_kind_check",
      sql`${t.receiverKeyKind} in ('account', 'encryption')`,
    ),
  ],
);

/**
 * The register of holdings (C19, ADR-0018).
 *
 * APPEND-ONLY, and it earns the same posture `events` and `verdicts` have: the
 * chain has NO balance storage — value exists there only as unlinkable
 * commitments — so you cannot enumerate holders even holding every key. This
 * table is therefore the register, not a cache of one, and losing it loses the
 * KNOWLEDGE of who holds what while the value sits safe but illegible on chain.
 * Hence custody-grade durability, and hence backup proven by restore (C46).
 *
 * Current holdings are a DERIVED READ — a sum over this stream — never a stored
 * balance. Corrections are compensating rows, never an UPDATE (iron rule 3).
 */
export const chainHoldingsEvents = pgTable(
  "chain_holdings_events",
  {
    id: id(),
    tenantId: tenantId(),
    chainAssetId: uuid("chain_asset_id").notNull(),
    accountPublicKey: bytea("account_public_key").notNull(),
    /** Signed token count. Negative rows are the sender's side of a transfer. */
    delta: bigint("delta", { mode: "bigint" }).notNull(),
    /** Null for the mint — issuance is not a settlement. */
    settlementId: uuid("settlement_id"),
    blockNumber: bigint("block_number", { mode: "bigint" }).notNull(),
    /**
     * THE HARVEST'S OTHER COORDINATE, and the reason this table can be replayed.
     *
     * `block_number` alone cannot separate two events in one block, so a
     * re-interpreted block appended its deltas a second time and the projection
     * double-counted — permanently, since nobody holds DELETE here. Carrying the
     * event index lets the unique index below make replay a no-op: the
     * idempotency `chain_events` has by construction, inherited by referencing
     * the same coordinates (ruling 24).
     */
    eventIndex: integer("event_index").notNull(),
    /**
     * THE INGESTION CLOCK — when the interpreter wrote the row. Never
     * repurposed: it says when we saw it, and `block_time` says when it
     * happened.
     */
    observedAt: timestamp("observed_at", { withTimezone: true }).notNull(),
    /**
     * THE BLOCK'S OWN CLOCK (PR 10, item 7 — migration 0054). Written from the
     * harvested event's `block_time` (0052) as the interpreter appends the
     * delta; null for a row whose block was harvested before 0052 and for
     * nothing else. 7.1's Q8 read an `observed_at` of 20:47:58Z for a block of
     * 20:40:18Z and could not tell the reader which was which.
     */
    blockTime: timestamp("block_time", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index("chain_holdings_events_tenant_idx").on(t.tenantId),
    index("chain_holdings_events_account_idx").on(t.chainAssetId, t.accountPublicKey),
    /**
     * ONE DELTA PER ACCOUNT PER EVENT. A single `ReceiverClaimed` moves two
     * balances — minus the sender, plus the receiver — so the account key is
     * part of the key and the event's coordinates are the rest. Written with
     * `on conflict do nothing`, re-interpreting a block changes nothing.
     */
    uniqueIndex("chain_holdings_events_coordinates_key").on(
      t.blockNumber,
      t.eventIndex,
      t.accountPublicKey,
    ),
    foreignKey({
      columns: [t.tenantId, t.chainAssetId],
      foreignColumns: [chainAssets.tenantId, chainAssets.id],
      name: "chain_holdings_events_tenant_asset_fk",
    }),
    foreignKey({
      columns: [t.tenantId, t.settlementId],
      foreignColumns: [chainSettlements.tenantId, chainSettlements.id],
      name: "chain_holdings_events_tenant_settlement_fk",
    }),
    check(
      "chain_holdings_events_account_key_width",
      sql`octet_length(${t.accountPublicKey}) = 32`,
    ),
    check("chain_holdings_events_delta_nonzero", sql`${t.delta} <> 0`),
  ],
);

/**
 * The outbox (C20).
 *
 * THE JOB STORES INTENT, NEVER A BUILT PROOF (C29). Proofs are generated AT
 * submission because curve-tree roots expire — 24 h for the asset tree, 48 h for
 * the account tree — so a queued proof is a proof that will fail. Retry is
 * rebuild-and-resubmit, idempotent on the domain reference.
 *
 * `(kind, domain_ref)` IS THE IDEMPOTENCY KEY, and there is deliberately no
 * caller-supplied key to get wrong: the domain reference IS the key, so a repeat
 * is structurally the same command rather than a second one that happens to look
 * alike (C24).
 *
 * `attempts` and `last_attempt_at` are what STALLEDNESS is derived from (C45) —
 * which is why there is no stalled column here either.
 */
export const chainJobs = pgTable(
  "chain_jobs",
  {
    id: id(),
    tenantId: tenantId(),
    kind: text("kind", {
      enum: ["tokenize", "provision_investor_account", "settle", "mediate", "claim", "revert",
      // RULING 29 — ingesting is an obligation, not a side effect. An external
      // settlement's row and its legs are recorded by a job, because a row with
      // no job sits legless forever and a job with no row fails every drain.
      "ingest",
      // RULING 42 — the eighth word. One kind for both sides of a leg: in the
      // product the issuer's affirmation and the investor's are equally the
      // platform's custody act, and a sender path only the harness exercises is
      // a path the product does not test. The side lives in `domain_ref`
      // (`<settlement>:sender`), because the idempotency key is
      // `(kind, domain_ref)` and one kind for two obligations on one settlement
      // would otherwise collide.
      "affirm",
      // THE NINTH WORD. `SenderCounterUpdated` has been decoded and recorded
      // since the watcher was built and nothing produced it, so `pending_final`
      // never reached zero from our side and no settlement of ours could reach
      // the chain's Finalized.
      "counter_update"],
    }).notNull(),
    domainRef: text("domain_ref").notNull(),
    /**
     * The command's own parameters — SPEC-0004 C29, added by PR 4b.
     *
     * C29 says the job stores "the intent (kind plus domain reference), **never
     * a built proof**". The prohibition is on PROOFS, which are perishable; a
     * parameter is not. And the seam's own command signature is
     * `tokenize(assetRef, supply)` — so an outbox carrying only the reference
     * drops half the command, and what it records is not the intent.
     *
     * It became load-bearing rather than tidy the moment the service tried to
     * read the supply from `assets` and was correctly refused: C21 grants the
     * chain role nothing on SPEC-0003's tables, so the operator's chosen supply
     * has no other path from the app to the worker.
     *
     * `jsonb` because the four commands take different parameters and a column
     * per command would be four nullable columns, three of them always null.
     */
    params: jsonb("params"),
    /**
     * WHAT THIS JOB PRODUCED, when what it produced was a settlement — ruling 38.
     *
     * `domain_ref` is the job's IDENTITY: the reference it is idempotent on, and
     * for a `settle` job that is the ORDER's id. So a platform settlement's only
     * job names its order and nothing names the settlement, and the two commands
     * that resolve a tenant from a settlement id — `sender-state` and
     * `sender-affirm` — refused a freshly settled row with "no chain job names
     * settlement …". `revert`, `mediate` and `ingest` happen to key on the
     * settlement, which is why the gap showed only on the platform path.
     *
     * NOT `params`, DELIBERATELY. That column carries the producer's INTENT,
     * authored at enqueue inside RLS (ruling 13). A settlement id is an OUTCOME
     * the runner mints at run time, and writing it there would have the runner
     * editing the intent it was handed — a boundary this schema is careful about
     * everywhere else.
     *
     * Null until the runner creates the row, and null forever for every kind
     * that produces no settlement. The composite FK is therefore MATCH SIMPLE
     * and unenforced while null — the same shape and the same reason as
     * `chain_settlements.order_id`.
     */
    settlementId: uuid("settlement_id"),
    state: text("state", { enum: ["queued", "running", "done", "failed"] })
      .notNull()
      .default("queued"),
    attempts: integer("attempts").notNull().default(0),
    /**
     * HOW MANY TIMES THIS JOB HAS WAITED — and why `attempts` cannot say.
     *
     * `claim` increments `attempts`; `defer` decrements it again, deliberately:
     * a wait is not an attempt at the work, and leaving it counted would burn
     * the retry budget of a job that has failed at nothing. That property is
     * right and it stays. The consequence is that `attempts` is 1 on every
     * drain of a job that keeps deferring, so nothing in the system could count
     * waits — a job that has waited two hundred times looked exactly like one
     * that waited once.
     *
     * Ruling 36 needs a BOUND on one particular wait (the ingest's party
     * lookup), and a bound needs a number that grows. This is it. It never
     * decrements.
     */
    deferrals: integer("deferrals").notNull().default(0),
    /**
     * HOW MANY TIMES THE CHAIN ANSWERED "I HAVE NO SUCH ACCOUNT" — ruling 45(a).
     *
     * A strict subset of `deferrals`, and the distinction is the whole point.
     * "Not indexed by the chain" is a CLAIM ABOUT THE CHAIN, and only the chain
     * answering can be evidence for it. A read we could not perform — a node
     * down, a socket refused, a decode that failed — is not a small amount of
     * that evidence; it is none of it.
     *
     * The ingest's bound counts THIS, never `deferrals`. Counting deferrals
     * meant three failed dials during a node outage recorded a settlement as
     * permanently unindexed, which is a false statement about a party who may be
     * perfectly well registered.
     */
    absentReads: integer("absent_reads").notNull().default(0),
    lastAttemptAt: timestamp("last_attempt_at", { withTimezone: true }),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }),
    /** A typed refusal code or a fault sentinel — never a raw driver message. */
    lastError: text("last_error"),
    createdAt: createdAt(),
  },
  (t) => [
    index("chain_jobs_tenant_idx").on(t.tenantId),
    /**
     * SAME-TENANT BY KEY FOR WHAT POINTS HERE (ADR-0015; chain chore 5, the
     * reading's F2). Logically redundant beside the primary key; it exists so
     * `chain_job_acts` can name a job — and the job a retry made — by
     * `(tenant_id, id)`, and so never another tenant's. A constraint, not a
     * column or a grant: the worker's table is otherwise as it was.
     */
    unique("chain_jobs_tenant_id_key").on(t.tenantId, t.id),
    /** The lookup ruling 38 adds: settlement id → the tenant that holds it. */
    index("chain_jobs_settlement_idx").on(t.settlementId),
    /**
     * SAME-TENANT BY KEY (ADR-0015). A job cannot record a settlement belonging
     * to another tenant even if the id were guessed correctly — and since this
     * column exists precisely so an UNCONTEXTED read can find a tenant from it,
     * that guarantee is the point rather than a formality.
     */
    foreignKey({
      columns: [t.tenantId, t.settlementId],
      foreignColumns: [chainSettlements.tenantId, chainSettlements.id],
      name: "chain_jobs_tenant_settlement_fk",
    }),
    index("chain_jobs_state_idx").on(t.state, t.nextAttemptAt),
    /**
     * THE IDEMPOTENCY KEY, AND A FAILED JOB FALLS OUT OF IT (rider 2 on #119).
     *
     * `on conflict do nothing` on `(kind, domain_ref)` is what makes two raises
     * converge on one job (C7, C32). It also meant a FAILED row tombstoned its
     * own key: the app holds INSERT only on this table, so a re-raise converged
     * onto the failure and did nothing, and the work became unreachable through
     * every app-side channel. The founder's checkpoint met that exactly — a
     * provision job failed by a mis-dispatch could not be revived by re-invest.
     *
     * PARTIAL, so `failed` rows stop holding the key while `queued`, `running`
     * and `done` keep holding it. A retry therefore INSERTS a fresh job, and the
     * old failure stays as history — this table records attempts, and deleting or
     * rewriting one to make room would throw away the record of what went wrong.
     *
     * `done` still holds the key, which is the property that matters: one
     * account per participation, one settlement per order, however many times a
     * client retries.
     *
     * A partial index rather than a wider grant. The alternative was UPDATE on
     * `chain_jobs` for `fiamora_app` so it could flip a failure back to queued,
     * which hands the producer the power to rewrite the worker's own state — a
     * much larger perimeter for the same outcome.
     */
    uniqueIndex("chain_jobs_idempotency_key")
      .on(t.kind, t.domainRef)
      .where(sql`${t.state} <> 'failed'`),
    check(
      "chain_jobs_kind_check",
      sql`${t.kind} in ('tokenize', 'provision_investor_account', 'settle', 'mediate', 'claim', 'revert', 'ingest', 'affirm', 'counter_update')`,
    ),
    check(
      "chain_jobs_state_check",
      sql`${t.state} in ('queued', 'running', 'done', 'failed')`,
    ),
    check("chain_jobs_attempts_nonnegative", sql`${t.attempts} >= 0`),
    check("chain_jobs_deferrals_nonnegative", sql`${t.deferrals} >= 0`),
    check("chain_jobs_absent_reads_nonnegative", sql`${t.absentReads} >= 0`),
    /**
     * AND IT CANNOT EXCEED THE WAITS IT IS A SUBSET OF. Every absent read is a
     * deferral; not every deferral is an absent read. A row where it were
     * greater would mean the bound had been advanced by something that never
     * waited.
     */
    check("chain_jobs_absent_reads_within_deferrals", sql`${t.absentReads} <= ${t.deferrals}`),
  ],
);

/**
 * A PERSON'S HAND ON A SETTLEMENT — SPEC-0005 chain chore 4, ruling 9.2,
 * migration 0063.
 *
 * One row per hand a person lays on a settlement's mediation: a HOLD (taken up,
 * until a time) or a DECISION (affirmed or refused, naming the verdict the
 * person recorded). It is the one fact the desk tells the engine, and the
 * engine's whole reading of it is "does any hand stand here?" — `mediation_due`
 * yields to a hand of either kind, lapsed or not (ruling 9.3). A laid hand is
 * final: the engine never resumes a settlement a person has taken.
 *
 * AN AGENT'S HAND IS THE AGENT'S (R2b): an agent's decision lays a hand as a
 * person's does, naming the agent by name and version and no seat or person —
 * an agent holds no seat. The engine reads no author: a hand is a hand.
 *
 * NEVER REVISED. The app holds SELECT and INSERT, the chain role SELECT alone,
 * and nobody holds UPDATE or DELETE: a hold that lapses is still a hand, and a
 * person's later decision is a second row beside it, not an edit of the first.
 *
 * LAID UNDER THE SETTLEMENT'S LOCK. The desk's act and the interpreter's raise
 * both take `pg_advisory_xact_lock` on the settlement id's text before they
 * read, so a hand and a `mediate` job are never both born for one settlement:
 * whichever side commits first, the other sees it.
 *
 * Not `holds` or `decisions` read by the gateway: those are the desk's own
 * vocabulary and the chain role holds nothing on them (0058). This table is
 * the narrow channel between the two — who laid it, on what, and its one
 * datum (`until` for a hold, `verdict_id` for a decision).
 */
export const chainMediationHands = pgTable(
  "chain_mediation_hands",
  {
    id: id(),
    tenantId: tenantId(),
    settlementId: uuid("settlement_id").notNull(),
    kind: text("kind", { enum: ["hold", "decision"] }).notNull(),
    /** The verdict a person's decision recorded — a decision's datum, null on a hold. */
    verdictId: uuid("verdict_id"),
    /** When a hold lapses — a hold's datum, null on a decision. A lapsed hold is still a hand. */
    until: timestamp("until", { withTimezone: true }),
    /** A person's hand: the seat they acted under and the person — both, or (an agent's hand) neither. */
    seatId: uuid("seat_id"),
    userId: uuid("user_id").references(() => users.id),
    /** AN AGENT'S HAND (R2b): the agent by name and version, as its decision row names it — no seat, no person. */
    agent: text("agent"),
    laidAt: timestamp("laid_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("chain_mediation_hands_tenant_idx").on(t.tenantId),
    /** The interpreter's read and the desk's: the hands on one settlement. */
    index("chain_mediation_hands_settlement_idx").on(t.tenantId, t.settlementId),
    foreignKey({
      columns: [t.tenantId, t.settlementId],
      foreignColumns: [chainSettlements.tenantId, chainSettlements.id],
      name: "chain_mediation_hands_tenant_settlement_fk",
    }),
    // THE PERSON RIDES THE SEAT'S KEY, as a hold's and a decision's do (0058).
    foreignKey({
      columns: [t.tenantId, t.seatId, t.userId],
      foreignColumns: [seats.tenantId, seats.id, seats.userId],
      name: "chain_mediation_hands_tenant_seat_fk",
    }),
    // The verdict this tenant's (`verdicts_tenant_id_key`, 0026's shape). Null on
    // a hold, so MATCH SIMPLE checks it exactly where a decision carries one.
    foreignKey({
      columns: [t.tenantId, t.verdictId],
      foreignColumns: [verdicts.tenantId, verdicts.id],
      name: "chain_mediation_hands_tenant_verdict_fk",
    }),
    check("chain_mediation_hands_kind_check", sql`${t.kind} in ('hold', 'decision')`),
    /** A hold carries its `until` and no verdict; a decision its verdict and no `until`. */
    check(
      "chain_mediation_hands_datum_matches_kind",
      sql`(${t.kind} = 'hold' and ${t.until} is not null and ${t.verdictId} is null) or (${t.kind} = 'decision' and ${t.verdictId} is not null and ${t.until} is null)`,
    ),
    /**
     * WHOSE HAND (R2b): a person's — the seat and the person, no agent — or an agent's — the agent, no seat and no
     * person. The seat key above is MATCH SIMPLE and admits the agent's nulls; this says they come together.
     */
    check(
      "chain_mediation_hands_whose",
      sql`(${t.seatId} is not null and ${t.userId} is not null and ${t.agent} is null) or (${t.seatId} is null and ${t.userId} is null and ${t.agent} is not null)`,
    ),
    /** AN AGENT'S HAND IS A DECISION (R2b's addendum 3, C — the review's N3): an agent decides or leaves a case; it never holds one. */
    check("chain_mediation_hands_agent_is_a_decision", sql`${t.agent} is null or ${t.kind} = 'decision'`),
    /** AN AGENT'S NAME IS NOT EMPTY (the same): blank is no author. */
    check("chain_mediation_hands_agent_not_blank", sql`${t.agent} is null or btrim(${t.agent}) <> ''`),
  ],
);

/**
 * A PLATFORM SEAT'S ACT ON A STOPPED JOB — SPEC-0005 chain chore 5, the
 * founder's rulings 5.2 (a) and 5.3 (a), migration 0068.
 *
 * One row per act: *retry* — the gateway runs the job again as a NEW row of the
 * same kind and reference, `retried_as` naming it — or *retire* — the job set
 * aside for good. Who acted (a person holding a live platform seat), when, and
 * why, at the seats' floor.
 *
 * WHY A RECORD BESIDE THE JOB AND NOT A NEW STATE. `chain_jobs` is the worker's
 * table: the app holds SELECT and INSERT on it and no UPDATE, and the
 * idempotency key's docblock says why — *UPDATE … hands the producer the power
 * to rewrite the worker's own state.* So nothing here touches a job's row: a
 * retired job stays `failed` with no retry, which the worker never claims, and
 * reads *retired* wherever a person looks because this row stands beside it; a
 * retried job is a fresh row the idempotency index admits exactly because the
 * stopped one is `failed`.
 *
 * WRITTEN BY TWO DOORS ALONE — `platform_retry_job` and `platform_retire_job`,
 * SECURITY DEFINER in `platform_seat_held()`'s shape. The app holds SELECT and
 * nothing else; the chain role holds nothing. ONE ACT PER JOB (`…_job_key`): a
 * retired job is final, and a retried one is retried once — its new row is a
 * job of its own, with its own fate.
 *
 * `chain`'s table (the reading's F4): an act on `chain`'s outbox, read beside
 * each job by the seam.
 */
export const chainJobActs = pgTable(
  "chain_job_acts",
  {
    id: id(),
    tenantId: tenantId(),
    jobId: uuid("job_id").notNull(),
    act: text("act", { enum: ["retry", "retire"] }).notNull(),
    /** The job a retry made — present exactly on a retry. */
    retriedAs: uuid("retried_as"),
    /** The person who acted: a live platform seat's holder, `app.user_id` at the door. */
    byUserId: uuid("by_user_id")
      .notNull()
      .references(() => users.id),
    reason: text("reason").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("chain_job_acts_tenant_idx").on(t.tenantId),
    /** ONE ACT PER JOB — and the seam's read beside each job, by its key. */
    unique("chain_job_acts_job_key").on(t.tenantId, t.jobId),
    /** One copy is one act's. */
    unique("chain_job_acts_retried_as_key").on(t.retriedAs),
    foreignKey({
      columns: [t.tenantId, t.jobId],
      foreignColumns: [chainJobs.tenantId, chainJobs.id],
      name: "chain_job_acts_tenant_job_fk",
    }),
    foreignKey({
      columns: [t.tenantId, t.retriedAs],
      foreignColumns: [chainJobs.tenantId, chainJobs.id],
      name: "chain_job_acts_tenant_retried_as_fk",
    }),
    check("chain_job_acts_act_check", sql`${t.act} in ('retry', 'retire')`),
    /** A retry names its new job; a retirement names none. */
    check("chain_job_acts_retried_as_matches_act", sql`(${t.act} = 'retry') = (${t.retriedAs} is not null)`),
    /** The seats' floor (`REASON_FLOOR`, ten characters), held by the table as well as the doors. */
    check("chain_job_acts_reason_floor", sql`length(btrim(${t.reason})) >= 10`),
  ],
);

/**
 * CHAIN EVIDENCE — SPEC-0004 C14, added by PR 4b under the architect's ruling.
 *
 * C14 asks that every extrinsic's evidence be "captured as it confirms … written
 * by the watcher as each confirms, **so the panel fills link by link**". PR 4b
 * was the first code to actually capture it and found there was nowhere to put
 * it: `create_asset`'s extrinsic, any block hash, and the matched events had no
 * column in any of the seven tables. The spec's criteria and its table shapes
 * disagreed, and the shapes lost.
 *
 * BOTH ANCHORS NOW, exactly one per row (issue #104's ruling). The burst
 * notarises against a `chain_asset`; PR 7/8's settlement steps notarise against
 * a `chain_settlement`, and the panel section already specifies per-settlement
 * extrinsic links — so born complete means both arms exist from the start
 * rather than one being migrated in later.
 *
 * WHY ONE TABLE AND NOT TWO, given Q3 split the account tables. That precedent's
 * REASONING is what applies, not its outcome: the account tables split because
 * their foreign relationships genuinely differ — an issuer account belongs to a
 * legal entity, an investor account to a participation, and forcing them
 * together would have meant nullable FK arms on both. Evidence's relationship is
 * uniform: every row says "this notarises a chain action for X". One concept,
 * one table, and a CHECK that keeps exactly one arm populated.
 *
 * APPEND-ONLY BY GRANT, like `events`, `verdicts` and the holdings projection
 * (iron rule 3). Evidence that can be updated is not evidence.
 */
export const chainEvidence = pgTable(
  "chain_evidence",
  {
    id: id(),
    tenantId: tenantId(),
    /** The burst's anchor. Exactly one of this and `settlementId` is set. */
    chainAssetId: uuid("chain_asset_id"),
    /** The settlement's anchor, for what PR 7/8 will write. */
    settlementId: uuid("settlement_id"),
    /**
     * Which chain action this notarises.
     *
     * Free text rather than an enum, deliberately: the burst's four steps are
     * known, the settlement's are not yet written, and a CHECK listing today's
     * values would have to be migrated by every PR that adds a step. The panel
     * renders it; nothing branches on it.
     */
    step: text("step").notNull(),
    /** The extrinsic's own hash. Null when the chain reported none. */
    extrinsicHash: bytea("extrinsic_hash"),
    blockNumber: bigint("block_number", { mode: "bigint" }).notNull(),
    /** What the subscan link is built from — the field C14 most needs. */
    blockHash: bytea("block_hash").notNull(),
    /**
     * The events matched, as a summary line.
     *
     * A summary rather than the full records: the records are large and carry
     * chain internals, while the question C14 asks is "did the thing we wanted
     * happen", which a list of names answers.
     */
    events: text("events").notNull(),
    observedAt: timestamp("observed_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("chain_evidence_tenant_idx").on(t.tenantId),
    index("chain_evidence_asset_idx").on(t.chainAssetId),
    index("chain_evidence_settlement_idx").on(t.settlementId),
    foreignKey({
      columns: [t.tenantId, t.chainAssetId],
      foreignColumns: [chainAssets.tenantId, chainAssets.id],
      name: "chain_evidence_tenant_asset_fk",
    }),
    foreignKey({
      columns: [t.tenantId, t.settlementId],
      foreignColumns: [chainSettlements.tenantId, chainSettlements.id],
      name: "chain_evidence_tenant_settlement_fk",
    }),
    // EXACTLY ONE ANCHOR. Not "at least one" — a row notarising both an asset
    // and a settlement would be a fact about two things, and the panel would
    // render it twice.
    check(
      "chain_evidence_exactly_one_anchor",
      sql`(${t.chainAssetId} is not null)::int + (${t.settlementId} is not null)::int = 1`,
    ),
  ],
);

/**
 * WHO HOLDS THIS ASSET'S AUDITOR AND MEDIATOR SEATS — SPEC-0004 C48, #108.
 *
 * Fixed at `create_asset` with no rotation and no recovery (ADR-0019), so this
 * records a decision that cannot be revisited. The panel shows the occupied
 * seats and the free ones, and "free" is `chain_assets.max_seats` minus these
 * rows — what the chain enforces rather than what we intended.
 *
 * ONE KEY CAN HOLD BOTH ROLES. The platform's Tier-0 key is named as mediator
 * AND auditor at index 0, costing one of two slots rather than two — so the
 * roles are booleans on a seat rather than a discriminator, because a seat is a
 * slot and the roles are what that slot does.
 *
 * READ BACK FROM THE CHAIN, not copied from what we submitted. The two should
 * agree; the point of storing the chain's answer is that a disagreement is
 * visible.
 */
export const chainAssetSeats = pgTable(
  "chain_asset_seats",
  {
    id: id(),
    tenantId: tenantId(),
    chainAssetId: uuid("chain_asset_id").notNull(),
    /** The chain's own index. Mediator affirmations carry it (`key_index`). */
    seatIndex: smallint("seat_index").notNull(),
    /** Present for a mediator; auditors are keyed by encryption key alone. */
    accountKey: bytea("account_key"),
    encryptionKey: bytea("encryption_key").notNull(),
    isMediator: boolean("is_mediator").notNull().default(false),
    isAuditor: boolean("is_auditor").notNull().default(false),
    observedAt: timestamp("observed_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("chain_asset_seats_tenant_idx").on(t.tenantId),
    unique("chain_asset_seats_slot_key").on(t.chainAssetId, t.seatIndex),
    foreignKey({
      columns: [t.tenantId, t.chainAssetId],
      foreignColumns: [chainAssets.tenantId, chainAssets.id],
      name: "chain_asset_seats_tenant_asset_fk",
    }),
    // A seat that is neither is not a seat. The chain requires at least one of
    // the two roles per key (`NoAuditorsOrMediators`), and a row saying "this
    // key occupies a slot and does nothing" would render as an occupied seat
    // with no purpose.
    check(
      "chain_asset_seats_has_a_role",
      sql`${t.isMediator} or ${t.isAuditor}`,
    ),
  ],
);

/**
 * WHAT THE SERVICE SEES RIGHT NOW — SPEC-0004 C48, #108.
 *
 * # This class UPDATES IN PLACE, and evidence does not
 *
 * `chain_evidence` is *what happened*: append-only, because a record of a
 * confirmed extrinsic that can be rewritten is not a record. This table is
 * *what I see now*: the runtime the node is running, whether the replica's root
 * still matches, how old the roots are, and when the worker last drew breath.
 *
 * Those are observations, not events. Yesterday's heartbeat has no value —
 * keeping it would be keeping a log of "the service was alive at 14:03", which
 * is a thing a log does. What an operator needs is one row that is either fresh
 * or stale, and a table of them would bury that answer in its own history.
 *
 * So: **one row per service instance, overwritten every drain cycle.**
 *
 * # Not tenant-scoped, and that is the honest shape
 *
 * Nothing here is a tenant's fact. The runtime version, the curve-tree roots and
 * the worker's liveness are the same for every tenant, and giving each their own
 * copy would present a global truth as a private one — while making the service
 * write N rows to say one thing.
 *
 * It carries no `tenant_id`, so there is nothing for a tenant policy to key on.
 * RLS is still enabled and forced; the policies simply do not mention a tenant,
 * which the drift guard records as a deliberate widening rather than discovering
 * later.
 *
 * # Staleness is the signal
 *
 * `heartbeat_at` is rewritten every cycle precisely so a stopped worker is
 * detectable by a clock rather than by an absence. The panel renders fresh,
 * stale ("last seen Ns ago") and none as three distinct things — C48a's rule
 * carries over: staleness is stated, never dressed as health.
 */
/**
 * THE PROVER'S WORKING STATE, SEALED — ruling 23, and the amendment that seals it.
 *
 * # Two classes of holdings fact, and this is the private one
 *
 * `AccountAssetState` is what the PROVER needs to build a proof at all: the
 * balance, the counter, and the commitment openings (`rho`, `randomness`) that
 * let an affirmation prove membership of the account's committed state. The
 * chain stores only commitments and nullifiers — there is no plaintext state to
 * fetch — so a prover that cannot remember cannot affirm.
 *
 * That is NOT the holdings projection. PR 11 owns what the world can observe;
 * this is what the service needs privately to act, and the line between them is
 * drawn by the grants: `fiamora_app` gets NOTHING here, not even SELECT. A
 * display surface that could read this would make the private class public by
 * accident, which is exactly the blur this comment exists to prevent.
 *
 * # A cache of a derivation, never an authority
 *
 * The state is derivable — `mint-audit` proved it — so this table is an
 * optimisation over replay, and the CHAIN is the arbiter. On every use the
 * cached state's commitment is checked against the account's current
 * `AccountStateCommitment` leaf; a mismatch or an absence rebuilds by replaying
 * the recorded operations in chain order and refreshes the row. A mismatch that
 * survives replay halts loud: that is an unrecorded operation or a defect, and a
 * finding either way.
 *
 * Deliberately stricter than the reference implementation, which persists the
 * blob and trusts it. We persist and verify.
 *
 * # SENSITIVE: sealed at the application layer
 *
 * The opening material is plaintext-equivalent balance state. It sits inside the
 * existing custodial boundary — this service already derives every key — but the
 * blob is encrypted under a key derived from the master seed with its own
 * derivation label, a domain distinct from every account and encryption key, and
 * never stored. The table holds ciphertext and identifiers only.
 *
 * A blob that fails to decrypt or authenticate is treated exactly as an absent
 * one: replay, refresh, log. That is a heal, not an error to paper over.
 *
 * What the seal buys: a database dump reveals nothing the domain tables do not
 * already say. The amounts were always in `orders`, `chain_settlement_legs` and
 * the ledger; what is now opaque at rest is the opening material.
 */
export const chainAccountStates = pgTable(
  "chain_account_states",
  {
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id),
    /** The confidential account, by its public key — issuer or investor alike. */
    accountPublicKey: bytea("account_public_key").notNull(),
    chainAssetId: uuid("chain_asset_id").notNull(),
    /**
     * The sealed `AccountAssetState`. Ciphertext; never read by the app.
     *
     * No plaintext commitment column beside it: the commitment is derivable from
     * the state, and a second copy would be a fact that could disagree with
     * itself. Verification decrypts and recomputes.
     */
    sealedState: bytea("sealed_state").notNull(),
    /**
     * The block whose operation this state last folded in — provenance, not
     * authority. Replay orders by the evidence rows' block numbers; this says
     * how far the cache believes it has got.
     */
    observedBlock: bigint("observed_block", { mode: "number" }),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({
      name: "chain_account_states_pk",
      columns: [t.chainAssetId, t.accountPublicKey],
    }),
    index("chain_account_states_tenant_idx").on(t.tenantId),
    unique("chain_account_states_tenant_id_key").on(t.tenantId, t.chainAssetId, t.accountPublicKey),
    check(
      "chain_account_states_account_key_width",
      sql`octet_length(${t.accountPublicKey}) = 32`,
    ),
    foreignKey({
      name: "chain_account_states_tenant_asset_fk",
      columns: [t.tenantId, t.chainAssetId],
      foreignColumns: [chainAssets.tenantId, chainAssets.id],
    }),
  ],
);

export const chainServiceStatus = pgTable("chain_service_status", {
  /**
   * Which service instance this is.
   *
   * A name rather than a uuid, so the row is addressable by the process that
   * owns it without coordination — one worker today, named `gateway`, and a
   * second one would take its own name rather than racing for a shared row.
   */
  instance: text("instance").primaryKey(),
  /** The runtime the node reported — half the version pair (C59/C60). */
  runtimeSpecVersion: bigint("runtime_spec_version", { mode: "number" }),
  /** The `polymesh-dart` commit this binary was built against — the other half. */
  dartRev: text("dart_rev"),
  /**
   * The spec the binary's vendored metadata was taken at (PR 9b, the
   * architect's §3). Beside `runtime_spec_version` it is what makes a runtime
   * boundary VISIBLE on the panel: equal is the pair, unequal is a MISMATCH in
   * words. Written by every node-dialling command at boot, before the P29
   * refusal decides — so a refused command has written the mismatch it refused
   * on. Nullable: rows written before this column carry no vendored spec.
   */
  vendoredSpecVersion: bigint("vendored_spec_version", { mode: "number" }),
  /**
   * When the pair was last written — its own clock. `heartbeat_at` is the
   * worker's pulse and a hand command must not fake one; `updated_at` moves
   * with the pulse too. A pair without its clock is the Studio disease (§3).
   */
  versionPairAt: timestamp("version_pair_at", { withTimezone: true }),
  /** Which command wrote the pair — a hand command's name, or `serve`. */
  versionPairBy: text("version_pair_by"),
  /**
   * When the watcher halted — `serve`'s own knowledge of itself, the one thing
   * it used to keep in its terminal (chain chore 3, R-46's second half). The
   * three `watch_halt*` columns are NON-NULL EXACTLY WHILE A RUNNING `serve`
   * KNOWS ITS WATCHER TO BE HALTED: written at the halt, nulled at `serve`'s
   * start and when the watch resumes, and touched by nothing else — not the
   * full report, not the pulse. A `serve` that is not running leaves them as
   * they were, and then the pulse is the first finding and says so.
   */
  watchHaltedAt: timestamp("watch_halted_at", { withTimezone: true }),
  /** The block the watcher's cursor rests on at the halt — read from the cursor row, never parsed from the text. */
  watchHaltBlock: bigint("watch_halt_block", { mode: "bigint" }),
  /** The halt's own sentence, as the watcher raised it: the block, the spec where it knows one, and the fix. */
  watchHaltText: text("watch_halt_text"),
  /** The block the replica last synced to. */
  lastSyncedBlock: bigint("last_synced_block", { mode: "bigint" }),
  /** C44: does the recomputed root equal the published one? */
  rootMatches: boolean("root_matches"),
  /** C31's windows: 48 h account, 24 h asset. */
  accountRootAgeSeconds: bigint("account_root_age_seconds", { mode: "number" }),
  assetRootAgeSeconds: bigint("asset_root_age_seconds", { mode: "number" }),
  /** Rewritten every drain cycle. Staleness here is how a stopped worker shows. */
  heartbeatAt: timestamp("heartbeat_at", { withTimezone: true }).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * THE WATCHER'S HARVEST — SPEC-0004 C23/C43/C47, per ruling 24.
 *
 * Every settlement-lifecycle event the watcher keeps, recorded in the chain's own
 * coordinates and in the chain's own words. It is the substrate three other
 * things stand on, and it exists because none of them worked without it.
 *
 * # `(block_number, event_index)` is the whole design
 *
 * That key is simultaneously the DEDUPE, the ORDINAL and the ORDER. Written with
 * `on conflict do nothing`, reprocessing a block is idempotent by construction
 * rather than by care — which is what C47 asks for and what nothing we owned
 * could deliver: `chain_holdings_events` and `chain_evidence` carry surrogate
 * keys only, no natural key, no `ON CONFLICT`, and nobody holds DELETE, so a
 * replayed block double-counted them permanently and irreversibly.
 *
 * It is also the answer to a subtler gap: ruling 23's replay folds "recorded
 * operations in chain order", and `block_number` ALONE cannot order two events
 * in the same block. Chain order was not expressible before this column existed.
 * The halt that accuses the watcher of an incomplete history is only as sound as
 * this table is complete.
 *
 * # Verbatim, and only then interpreted
 *
 * `kind` is the chain's own event name and `payload` is the SCALE encoding,
 * unaltered. There is deliberately NO CHECK pinning `kind` to the ten names we
 * know: an eleventh is a fact we hold before it is a fact we understand, and a
 * constraint here would stop the watcher on a runtime upgrade rather than
 * surface the novelty. Interpretation happens downstream, where refusing is
 * cheap and reversible (C43's "surfaced, never dropped").
 *
 * # Why this one carries no `tenant_id`
 *
 * Two reasons, and the first is structural. Ruling 24 requires the cursor to
 * advance in the SAME TRANSACTION as the harvest it accounts for — but one
 * finalized block carries events for several tenants, and `withTenant` pins a
 * transaction to exactly one. A tenant-scoped harvest could not be written
 * atomically with its cursor, which is the property the whole arrangement is for.
 *
 * The second is that there is nothing here to scope. Block number, event index,
 * event name, settlement reference, SCALE bytes — every one is published on a
 * public chain and readable by anyone. The tenant-meaningful facts (who, how
 * much, which asset) are recovered by DECRYPTION and land in the derived,
 * tenant-scoped tables. The harvest is what the chain said; the projections are
 * what it means to a tenant. `chain_service_status` set this precedent (0031)
 * and carries the same role-scoped policy shape.
 *
 * Foreign traffic never reaches this table at all: ruling 24 drops it unrecorded
 * at classification, because other people's settlements are not ours to archive.
 */
export const chainEvents = pgTable(
  "chain_events",
  {
    id: id(),
    /** The finalized block. Only finalized blocks are consumed (ruling 24). */
    blockNumber: bigint("block_number", { mode: "number" }).notNull(),
    /** Position within that block's event list — the intra-block ordinal. */
    eventIndex: integer("event_index").notNull(),
    /** The chain's own name for it. Unconstrained, deliberately — see above. */
    kind: text("kind").notNull(),
    /**
     * The settlement this event belongs to. Present for all ten settlement-
     * lifecycle kinds: carried directly by `SettlementCreated` and
     * `SettlementStatusUpdated`, and reached through `LegRef.settlement` by the
     * eight per-leg kinds.
     */
    settlementRef: bytea("settlement_ref").notNull(),
    /** The leg, for the eight per-leg kinds. Null for the two settlement-level ones. */
    legId: integer("leg_id"),
    /** The SCALE-encoded event, unaltered. The fact, as opposed to our reading of it. */
    payload: bytea("payload").notNull(),
    observedAt: timestamp("observed_at", { withTimezone: true }).notNull().defaultNow(),
    /**
     * THE BLOCK'S OWN CLOCK (P33, R44). Read by the watcher from `Timestamp::Now`
     * at the block's hash, and ONLY for blocks that keep at least one event — an
     * empty block costs no extra node read. Nullable: rows harvested before 0052
     * have no block time and never will (a backfill would be a live read inside a
     * migration); the interpreter falls back to `now()` for them and SAYS so.
     */
    blockTime: timestamp("block_time", { withTimezone: true }),
  },
  (t) => [
    /**
     * THE IDEMPOTENCY. `on conflict do nothing` against this index is what makes
     * reprocessing a block a no-op instead of a duplicate.
     */
    uniqueIndex("chain_events_block_position_key").on(t.blockNumber, t.eventIndex),
    /** The join every downstream reader makes, in chain order. */
    index("chain_events_settlement_idx").on(t.settlementRef, t.blockNumber, t.eventIndex),
    check("chain_events_settlement_ref_width", sql`octet_length(${t.settlementRef}) = 32`),
    check("chain_events_leg_id_range", sql`${t.legId} is null or (${t.legId} >= 0 and ${t.legId} < 256)`),
    check("chain_events_block_positive", sql`${t.blockNumber} >= 0 and ${t.eventIndex} >= 0`),
  ],
);

/**
 * HOW FAR THE WATCHER HAS READ — ruling 24's cursor.
 *
 * One row. It advances in the SAME TRANSACTION as the harvest rows it accounts
 * for, so the cursor commits with its harvest or neither does. That is the only
 * arrangement under which "we have consumed every event up to block N" is a
 * statement rather than a hope — and ruling 23's halt depends on it being a
 * statement.
 *
 * NOT `chain_service_status.last_synced_block`, which was already taken and means
 * something else: that column reports the block at which the CHAIN last moved its
 * account-tree root, is overwritten every sixty-second report cycle, and is
 * written outside any transaction. Bending it would have produced a cursor that
 * silently went backwards.
 *
 * FINALIZED BLOCKS ONLY. Polymesh finalizes under GRANDPA, and a finalized block
 * cannot be reorganized short of chain catastrophe — so the reorg question is
 * answered by declining to consume anything reorganizable, at a cost of seconds
 * of lag this system already pays elsewhere.
 */
export const chainWatcherCursor = pgTable(
  "chain_watcher_cursor",
  {
    /** Exactly one row, and the CHECK is what makes that structural. */
    id: text("id").primaryKey(),
    /** The last finalized block whose events are fully harvested. */
    lastFinalizedBlock: bigint("last_finalized_block", { mode: "number" }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    /**
     * A SMALL NAMED SET, not one row. The watcher's position and the
     * interpreter's are different facts moving at different speeds: the harvest
     * must be able to run ahead while interpretation catches up, and collapsing
     * them would make a slow interpreter look like a stalled watcher. Still a
     * CHECK rather than free text, so a typo is a refusal instead of a third
     * cursor nobody advances.
     */
    check("chain_watcher_cursor_named", sql`${t.id} in ('watcher', 'interpreter')`),
    check("chain_watcher_cursor_block_positive", sql`${t.lastFinalizedBlock} >= 0`),
  ],
);

/* ------------------------------------------------------------------ */
/* platform module — the desk's writes (SPEC-0005 W1, migration 0058)  */
/* ------------------------------------------------------------------ */
/*
 * `platform`'s, like `seats`, and written LAST because each names a chain
 * settlement same-tenant — the table is declared above. Append-only by grant
 * (I-4): the app holds SELECT and INSERT, so a correction is a new row — a
 * renewed hold is a second hold, never an edited first. The chain role holds
 * nothing on any of them: the gateway reads no table of the desk's (R-16).
 */

/**
 * THE REQUIREMENT, AS IT SPOKE AT ACCEPTANCE — one row per evaluation, cleared
 * or referred, so the queue reads the outcome rather than inferring it and
 * M-8's report can count both. Keyed on the ORDER: the gateway births the
 * settlement minutes after the requirement has spoken, so the row cannot name
 * it (§10, amended for issuance by erratum 0.2.7).
 */
export const referrals = pgTable(
  "referrals",
  {
    id: id(),
    tenantId: tenantId(),
    orderId: uuid("order_id").notNull(),
    offeringId: uuid("offering_id").notNull(),
    outcome: text("outcome", { enum: ["cleared", "referred"] }).notNull(),
    /** What the requirement read — the switch, the reason (null before W1) and the order's verdict. */
    detail: jsonb("detail").$type<Record<string, unknown>>().notNull(),
    createdAt: createdAt(),
    /**
     * THE GROUNDS THAT HELD (SPEC-0005 R2a, ruling 3.3; migration 0070) — the database's word for why, read by every
     * surface and never recomputed, so a later version cannot rewrite why an older case was referred: `every`,
     * `offering`, or the policy's grounds in `REFERRAL_GROUNDS`' order. Empty when cleared.
     */
    grounds: text("grounds").array().notNull().default(sql`'{}'::text[]`),
    /**
     * THE POLICY VERSION IT WAS EVALUATED UNDER — the asset and the version, both or neither, a composite key into
     * `asset_policies`. Neither is a row from before R2a, read as W1's *level 1*.
     */
    policyAssetId: uuid("policy_asset_id"),
    policyVersion: integer("policy_version"),
  },
  (t) => [
    index("referrals_tenant_idx").on(t.tenantId),
    /** One evaluation per order: a heal reads the row, it never writes a second. */
    unique("referrals_tenant_order_key").on(t.tenantId, t.orderId),
    /**
     * THE VERSION THE ROW NAMES IS ONE THE ASSET HAD (R2a): `asset_policies_version_key`'s three columns, same-tenant
     * (ADR-0015). MATCH SIMPLE, so a row from before R2a — no version — checks nothing, which is what it is.
     */
    foreignKey({
      columns: [t.tenantId, t.policyAssetId, t.policyVersion],
      foreignColumns: [assetPolicies.tenantId, assetPolicies.assetId, assetPolicies.version],
      name: "referrals_tenant_policy_fk",
    }),
    check("referrals_grounds_known", sql`${t.grounds} <@ array['every', 'offering', 'first-time', 'threshold', 'sample', 'exception']::text[]`),
    check("referrals_policy_both_or_neither", sql`(${t.policyAssetId} is null) = (${t.policyVersion} is null)`),
    /**
     * THE GROUNDS AGREE WITH THE OUTCOME — FOR A ROW THAT NAMES ITS VERSION (the reading's F1): referred with grounds,
     * cleared with none. A row from before R2a names no version and carries no grounds; W1's referred rows are such
     * rows, so 0070 adds this over them and writes nothing.
     */
    check(
      "referrals_grounds_with_outcome",
      sql`(${t.policyVersion} is null and cardinality(${t.grounds}) = 0) or (${t.policyVersion} is not null and (${t.outcome} = 'referred') = (cardinality(${t.grounds}) > 0))`,
    ),
    foreignKey({
      columns: [t.tenantId, t.orderId],
      foreignColumns: [orders.tenantId, orders.id],
      name: "referrals_tenant_order_fk",
    }),
    foreignKey({
      columns: [t.tenantId, t.offeringId],
      foreignColumns: [offerings.tenantId, offerings.id],
      name: "referrals_tenant_offering_fk",
    }),
    check("referrals_outcome_check", sql`${t.outcome} in ('cleared', 'referred')`),
  ],
);

/**
 * A PERSON'S DECISION ON A REFERRED SETTLEMENT — affirm or refuse, under a
 * seat, against the DECIDE_SETTLEMENT verdict recorded the moment before.
 *
 * ONE PER SETTLEMENT IN W1, and the unique is the rule: the mediate job is
 * raised in the same breath, so a superseding decision (M-3) has no window
 * here and arrives with the agent (R2).
 *
 * NO JOB ID (addendum 2): the settlement and the verdict named here ARE the
 * mediate job's reference, `<settlement>:<verdict>`, and the job is found by it
 * (`ChainSeam.mediateJobFor`). The job is born after this row and nothing may
 * update the row (I-4).
 */
export const decisions = pgTable(
  "decisions",
  {
    id: id(),
    tenantId: tenantId(),
    settlementId: uuid("settlement_id").notNull(),
    verdictId: uuid("verdict_id").notNull(),
    /**
     * THE VERDICT'S LETTER, CARRIED (addendum 3, #9) — ruling 26's third
     * column: the key below proves the verdict SAID it, and the CHECK binds the
     * act to it, so a decision claiming affirm against a refusing verdict is
     * no row at all.
     */
    verdictAllowed: boolean("verdict_allowed").notNull(),
    /**
     * D-8's authorship: a person (W1) or an agent (R2b). `rule_engine` keeps its place with no writer: R2a names the
     * rules on a cleared case without a row (the engine's affirmation lands under the order's own verdict), so no
     * decision row is ever the rules'.
     */
    authorKind: text("author_kind", { enum: ["person", "rule_engine", "agent"] }).notNull(),
    /** The seat the person acted under, read live at the act. */
    seatId: uuid("seat_id"),
    userId: uuid("user_id").references(() => users.id),
    /**
     * THE AGENT, BY NAME AND VERSION, in one column (R2b, ruling 3.5): *rules-mirror v1*. Set exactly on an agent's
     * row, and an agent's row names no seat and no person — an agent holds no seat and no key (F-1's eighth point).
     */
    agent: text("agent"),
    act: text("act", { enum: ["affirm", "refuse"] }).notNull(),
    /** A decision code, compliance's vocabulary (`DECISION_REASON_CODES`). */
    reasonCode: text("reason_code").notNull(),
    note: text("note"),
    decidedAt: timestamp("decided_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("decisions_tenant_idx").on(t.tenantId),
    unique("decisions_tenant_settlement_key").on(t.tenantId, t.settlementId),
    foreignKey({
      columns: [t.tenantId, t.settlementId],
      foreignColumns: [chainSettlements.tenantId, chainSettlements.id],
      name: "decisions_tenant_settlement_fk",
    }),
    // THREE COLUMNS — ruling 26's, against `verdicts_tenant_id_outcome_key`.
    foreignKey({
      columns: [t.tenantId, t.verdictId, t.verdictAllowed],
      foreignColumns: [verdicts.tenantId, verdicts.id, verdicts.allowed],
      name: "decisions_tenant_verdict_fk",
    }),
    // THE PERSON RIDES THE SEAT'S KEY: the seat is the decider's own.
    foreignKey({
      columns: [t.tenantId, t.seatId, t.userId],
      foreignColumns: [seats.tenantId, seats.id, seats.userId],
      name: "decisions_tenant_seat_fk",
    }),
    check("decisions_author_kind_check", sql`${t.authorKind} in ('person', 'rule_engine', 'agent')`),
    check("decisions_act_check", sql`${t.act} in ('affirm', 'refuse')`),
    check("decisions_act_matches_verdict", sql`(${t.act} = 'affirm') = ${t.verdictAllowed}`),
    /** A person's decision names the seat and the person. */
    check("decisions_person_names_its_seat", sql`${t.authorKind} <> 'person' or (${t.seatId} is not null and ${t.userId} is not null)`),
    /**
     * A SEAT ON A ROW IS ALWAYS THAT ROW'S PERSON'S (addendum 4, #1). The seat
     * key above is MATCH SIMPLE: with `user_id` null it checks nothing, so an
     * author that is no person could name another tenant's seat, or none. Such
     * an author names neither — R2b's two CHECKs below say so of the agent.
     */
    check("decisions_seat_with_its_person", sql`(${t.seatId} is null) = (${t.userId} is null)`),
    /** R2b: AN AGENT NAMES ITSELF — the agent column set exactly on an agent's row. */
    check("decisions_agent_names_itself", sql`(${t.authorKind} = 'agent') = (${t.agent} is not null)`),
    /** R2b: AN AGENT HOLDS NO SEAT — its row names no seat and no person. */
    check("decisions_agent_holds_no_seat", sql`${t.authorKind} <> 'agent' or (${t.seatId} is null and ${t.userId} is null)`),
    /** R2b: AN AGENT'S NAME IS NOT EMPTY (its addendum 3, C — the review's N3): blank is no author. */
    check("decisions_agent_not_blank", sql`${t.agent} is null or btrim(${t.agent}) <> ''`),
  ],
);

/**
 * A HOLD — a note for people (brief 4.1): who has the case, why, until when,
 * so that two mediators do not take up the same one. Never a lock on the chain:
 * a referred settlement carries no verdict, so nothing can sign it held or not,
 * and the interpreter never reads this table. An expiry is a marker, never an
 * act; a renewal is a new row.
 */
export const holds = pgTable(
  "holds",
  {
    id: id(),
    tenantId: tenantId(),
    settlementId: uuid("settlement_id").notNull(),
    seatId: uuid("seat_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    /** A hold code, the desk's vocabulary (`HOLD_REASON_CODES`) — a hold is not a verdict. */
    reasonCode: text("reason_code").notNull(),
    note: text("note"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("holds_tenant_idx").on(t.tenantId),
    /** The queue's read: a settlement's holds, newest first. */
    index("holds_settlement_idx").on(t.tenantId, t.settlementId),
    foreignKey({
      columns: [t.tenantId, t.settlementId],
      foreignColumns: [chainSettlements.tenantId, chainSettlements.id],
      name: "holds_tenant_settlement_fk",
    }),
    // THE PERSON RIDES THE SEAT'S KEY: a hold under another's seat is no row (addendum 3, #9).
    foreignKey({
      columns: [t.tenantId, t.seatId, t.userId],
      foreignColumns: [seats.tenantId, seats.id, seats.userId],
      name: "holds_tenant_seat_fk",
    }),
    check("holds_expiry_after_creation", sql`${t.expiresAt} > ${t.createdAt}`),
  ],
);

/**
 * AN AUDITOR'S ROW (SPEC-0005 W2, migration 0059) — the auditor's act on an
 * exception's KEY: explained with a note, closed with a reason, open again
 * with a reason; or, of kind `finding`, a finding recorded by hand (I-5). The
 * exception itself is never stored — the checks derive it at read time (C3),
 * and a stored copy would go stale the moment its fact ceased — so this table
 * holds acts, and the LATEST row on a key rules its status (W2 §4.2). Never
 * changed: the app holds SELECT and INSERT, and a trigger refuses an UPDATE
 * for every role, the owner included (W2 addendum 1, ruling 1); a change of
 * status is a new row (I-4).
 */
export const exceptions = pgTable(
  "exceptions",
  {
    id: id(),
    tenantId: tenantId(),
    assetId: uuid("asset_id").notNull(),
    /** The exception's key, one spelling per kind (`exceptionKey`); a finding's is `finding:` and its first row's id. */
    key: text("key").notNull(),
    kind: text("kind").notNull(),
    /** The settlement it is about; null for a holder's or the asset's. */
    settlementId: uuid("settlement_id"),
    /** The holder it is about, by account key; null for a settlement's or the asset's. */
    accountKey: text("account_key"),
    status: text("status").notNull(),
    /** Why — and a finding's first row carries the finding itself. */
    note: text("note").notNull(),
    seatId: uuid("seat_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    /** The latest row by key, cheaply (W2 §3). */
    index("exceptions_asset_key_idx").on(t.tenantId, t.assetId, t.key, t.createdAt),
    foreignKey({
      columns: [t.tenantId, t.assetId],
      foreignColumns: [assets.tenantId, assets.id],
      name: "exceptions_tenant_asset_fk",
    }),
    foreignKey({
      columns: [t.tenantId, t.settlementId],
      foreignColumns: [chainSettlements.tenantId, chainSettlements.id],
      name: "exceptions_tenant_settlement_fk",
    }),
    // THE PERSON RIDES THE SEAT'S KEY, as W1's rows do: a row's seat is its person's.
    foreignKey({
      columns: [t.tenantId, t.seatId, t.userId],
      foreignColumns: [seats.tenantId, seats.id, seats.userId],
      name: "exceptions_tenant_seat_fk",
    }),
    check("exceptions_kind_check", sql`${t.kind} in ('supply', 'coverage', 'revert', 'evidence', 'event', 'finding')`),
    check("exceptions_status_check", sql`${t.status} in ('open', 'explained', 'closed')`),
    /** Every row says why. */
    check("exceptions_note_present", sql`btrim(${t.note}) <> ''`),
    /**
     * A FINDING'S KEY IS A FINDING'S — A SHAPE (W2 addendum 1, ruling 2). The
     * recording row's key is its own id; every later row on that key carries
     * the same key and its own id, so the identity is the act's to hold (its
     * gate refuses a key no read raises and no recording row carries), and the
     * schema holds the shape both ways.
     */
    check("exceptions_finding_key", sql`(${t.kind} = 'finding') = (${t.key} like 'finding:%')`),
    /** On a settlement, on a holder, or on the asset — never two. */
    check("exceptions_one_subject", sql`not (${t.settlementId} is not null and ${t.accountKey} is not null)`),
  ],
);

/**
 * AN ATTESTATION (SPEC-0005 W2, migration 0059; charter A-7, D-6) — the
 * auditor's statement, frozen at the moment it is made: the asset at the
 * cursor's block, over a period the auditor states, the checks' results as
 * the tab read them, the exceptions in scope with their statuses, a finding
 * in their words, the seat and the measured clock — and the document rendered
 * from them with the SHA-256 of its bytes, so the file served is the bytes
 * stored. Never changed: the app holds SELECT and INSERT, and a trigger
 * refuses an UPDATE for every role (W2 addendum 1, ruling 1); a new
 * attestation never edits an old one.
 */
export const attestations = pgTable(
  "attestations",
  {
    id: id(),
    tenantId: tenantId(),
    assetId: uuid("asset_id").notNull(),
    /** The projection's cursor at the read — the block the statement is made at. */
    block: bigint("block", { mode: "bigint" }).notNull(),
    periodFrom: date("period_from", { mode: "string" }).notNull(),
    periodTo: date("period_to", { mode: "string" }).notNull(),
    finding: text("finding").notNull(),
    /** The checks' results as the tab read them — every bigint a decimal string. */
    results: jsonb("results").notNull(),
    /** The exceptions in scope, each with its status and its latest row. */
    exceptions: jsonb("exceptions").notNull(),
    /** The rendering, stored — the file served is these bytes, never a later rendering. */
    document: text("document").notNull(),
    documentSha256: text("document_sha256").notNull(),
    seatId: uuid("seat_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    /** Newest first, and the last one for the diff (W2 §3). */
    index("attestations_asset_idx").on(t.tenantId, t.assetId, t.createdAt),
    foreignKey({
      columns: [t.tenantId, t.assetId],
      foreignColumns: [assets.tenantId, assets.id],
      name: "attestations_tenant_asset_fk",
    }),
    foreignKey({
      columns: [t.tenantId, t.seatId, t.userId],
      foreignColumns: [seats.tenantId, seats.id, seats.userId],
      name: "attestations_tenant_seat_fk",
    }),
    check("attestations_period_order", sql`${t.periodFrom} <= ${t.periodTo}`),
    /** "No findings" is a finding; silence is not. */
    check("attestations_finding_present", sql`btrim(${t.finding}) <> ''`),
    check("attestations_sha256_shape", sql`${t.documentSha256} ~ '^[0-9a-f]{64}$'`),
  ],
);

/**
 * A SEAT INVITATION (SPEC-0005 W3, 0060) — an owner or an admin invites a
 * professional to ONE seat on ONE asset, by address; the invitee accepts at
 * sign-in by that address, and the invitation becomes the seat. Its own table
 * (the founder's ruling of 12 October), the token mechanics shared with the
 * marketplace's invitation: minted once, stored only as its SHA-256, expiry a
 * timestamp judged where it matters and stored as no state.
 *
 * A ROW'S LIFE IS ITS OWN: pending, then accepted (the seat it became, and
 * whose) or withdrawn (by whom, when, why). The app holds SELECT, INSERT, and
 * UPDATE of those columns alone — never the address, the asset, the role or
 * the token's hash (the migration's grant, asserted by the column census).
 */
export const seatInvitations = pgTable(
  "seat_invitations",
  {
    id: id(),
    tenantId: tenantId(),
    /** Composite FK below: an asset of its OWN tenant. */
    assetId: uuid("asset_id").notNull(),
    role: text("role", { enum: ["issuer", "mediator", "auditor"] }).notNull(),
    /** Lower-cased on write, as `invitations.email` and `users.email` are. */
    email: text("email").notNull(),
    /** SHA-256 hex of the token, never the token. */
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    state: text("state", { enum: ["pending", "accepted", "withdrawn"] }).notNull().default("pending"),
    invitedBy: uuid("invited_by")
      .notNull()
      .references(() => users.id),
    invitedAt: timestamp("invited_at", { withTimezone: true }).notNull().defaultNow(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    /** The person who accepted — the seat's, by the three-column key below (addendum 1, ruling 12). */
    acceptedBy: uuid("accepted_by").references(() => users.id),
    seatId: uuid("seat_id"),
    withdrawnBy: uuid("withdrawn_by").references(() => users.id),
    withdrawnAt: timestamp("withdrawn_at", { withTimezone: true }),
    withdrawnReason: text("withdrawn_reason"),
  },
  (t) => [
    index("seat_invitations_tenant_idx").on(t.tenantId),
    /** ONE PENDING invitation per address, role and asset; expiry is the mint's to judge, a partial index cannot read the clock. */
    uniqueIndex("seat_invitations_one_pending")
      .on(t.tenantId, t.assetId, t.role, t.email)
      .where(sql`${t.state} = 'pending'`),
    foreignKey({
      columns: [t.tenantId, t.assetId],
      foreignColumns: [assets.tenantId, assets.id],
      name: "seat_invitations_tenant_asset_fk",
    }),
    /** The seat it became is this tenant's AND the accepting person's — the house's three columns, as a decision names a seat. */
    foreignKey({
      columns: [t.tenantId, t.seatId, t.acceptedBy],
      foreignColumns: [seats.tenantId, seats.id, seats.userId],
      name: "seat_invitations_tenant_seat_fk",
    }),
    check("seat_invitations_role_check", sql`${t.role} in ('issuer', 'mediator', 'auditor')`),
    check("seat_invitations_email_lower", sql`${t.email} = lower(${t.email})`),
    check("seat_invitations_token_shape", sql`${t.tokenHash} ~ '^[0-9a-f]{64}$'`),
    check("seat_invitations_state_check", sql`${t.state} in ('pending', 'accepted', 'withdrawn')`),
    check(
      "seat_invitations_accepted_shape",
      sql`(${t.state} = 'accepted') = (${t.acceptedAt} is not null and ${t.seatId} is not null and ${t.acceptedBy} is not null)`,
    ),
    check(
      "seat_invitations_withdrawn_shape",
      sql`(${t.state} = 'withdrawn') = (${t.withdrawnAt} is not null and ${t.withdrawnBy} is not null and ${t.withdrawnReason} is not null and btrim(${t.withdrawnReason}) <> '')`,
    ),
  ],
);
