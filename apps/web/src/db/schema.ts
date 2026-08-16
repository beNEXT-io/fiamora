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
  char,
  check,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const tenantId = () => uuid("tenant_id").notNull();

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
export const users = pgTable("users", {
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
});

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
  (t) => [index("marketplaces_tenant_idx").on(t.tenantId)],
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
    legalEntityId: uuid("legal_entity_id")
      .notNull()
      .references(() => legalEntities.id),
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
    assetId: uuid("asset_id")
      .notNull()
      .references(() => assets.id),
    marketplaceId: uuid("marketplace_id")
      .notNull()
      .references(() => marketplaces.id),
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
    check("offerings_price_positive", sql`${t.pricePerTokenMinor} > 0`),
    check("offerings_tokens_offered_positive", sql`${t.tokensOffered} > 0`),
    /** Shape, not membership — see CURRENCY COLUMNS at the top of this file. */
    check("offerings_currency_shape", sql`${t.currency} ~ '^[A-Z]{3}$'`),
  ],
);

export const orders = pgTable(
  "orders",
  {
    id: id(),
    tenantId: tenantId(),
    offeringId: uuid("offering_id")
      .notNull()
      .references(() => offerings.id),
    investorUserId: uuid("investor_user_id")
      .notNull()
      .references(() => users.id),
    status: text("status", {
      enum: [
        "created",
        "verdict_refused",
        "awaiting_payment",
        "paid",
        "settled",
        "cancelled",
      ],
    })
      .notNull()
      .default("created"),
    tokens: bigint("tokens", { mode: "bigint" }).notNull(),
    amountMinor: bigint("amount_minor", { mode: "bigint" }).notNull(),
    currency: char("currency", { length: 3 }).notNull(),
    /** verdict that admitted this order — audit linkage (iron rule #4) */
    verdictId: uuid("verdict_id"),
    createdAt: createdAt(),
  },
  (t) => [
    index("orders_tenant_idx").on(t.tenantId),
    /** Shape, not membership — see CURRENCY COLUMNS at the top of this file. */
    check("orders_currency_shape", sql`${t.currency} ~ '^[A-Z]{3}$'`),
  ],
);

/* ------------------------------------------------------------------ */
/* ledger module (future Financial Core)                               */
/* ------------------------------------------------------------------ */

export const ledgerAccounts = pgTable(
  "ledger_accounts",
  {
    id: id(),
    tenantId: tenantId(),
    /** e.g. investor:<userId>:cash, offering:<id>:unsold, house:fees */
    ref: text("ref").notNull(),
    kind: text("kind", {
      enum: ["investor_cash", "offering_inventory", "investor_assets", "house"],
    }).notNull(),
    currency: char("currency", { length: 3 }),
    createdAt: createdAt(),
  },
  (t) => [
    index("ledger_accounts_tenant_ref_idx").on(t.tenantId, t.ref),
    /**
     * Shape, not membership — and NULLABLE, unlike the other three. A
     * multi-currency account has no single currency, so `null` is meaningful
     * here rather than missing.
     *
     * The `is null or` arm is explicit rather than load-bearing: a CHECK passes
     * when its expression is NULL, so `null ~ '…'` would already be admitted.
     * Written out because that rule is a thing a reader has to *know* — and the
     * alternative is a constraint whose treatment of the interesting case is
     * invisible unless you remember three-valued logic.
     */
    check(
      "ledger_accounts_currency_shape",
      sql`${t.currency} is null or ${t.currency} ~ '^[A-Z]{3}$'`,
    ),
  ],
);

/** Append-only. One row per balanced double-entry transaction leg. */
export const ledgerEntries = pgTable(
  "ledger_entries",
  {
    id: id(),
    tenantId: tenantId(),
    /** groups the legs of one balanced transaction */
    entryGroupId: uuid("entry_group_id").notNull(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => ledgerAccounts.id),
    direction: text("direction", { enum: ["debit", "credit"] }).notNull(),
    amountMinor: bigint("amount_minor", { mode: "bigint" }).notNull(),
    currency: char("currency", { length: 3 }).notNull(),
    /** idempotency key from the caller (e.g. order id + step) */
    reference: text("reference").notNull(),
    kind: text("kind").notNull(), // e.g. "order.payment.recorded"
    createdAt: createdAt(),
  },
  (t) => [
    index("ledger_entries_tenant_group_idx").on(t.tenantId, t.entryGroupId),
    index("ledger_entries_reference_idx").on(t.tenantId, t.reference),
    /** Shape, not membership — see CURRENCY COLUMNS at the top of this file. */
    check("ledger_entries_currency_shape", sql`${t.currency} ~ '^[A-Z]{3}$'`),
  ],
);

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
    active: boolean("active").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    index("rulesets_tenant_idx").on(t.tenantId),
    /** A version names one definition per tenant — it is what a verdict is
     *  replayed against years later, so it must resolve to exactly one row. */
    uniqueIndex("rulesets_tenant_version_key").on(t.tenantId, t.version),
    /** At most one active ruleset per tenant, enforced by the database rather
     *  than by whichever code path last wrote `active` (SPEC-0002 B6). */
    uniqueIndex("rulesets_one_active_per_tenant")
      .on(t.tenantId)
      .where(sql`${t.active}`),
  ],
);

/** Append-only. Every gate decision, with its inputs — replayable. */
export const verdicts = pgTable(
  "verdicts",
  {
    id: id(),
    tenantId: tenantId(),
    subjectId: uuid("subject_id").notNull(),
    action: text("action").notNull(), // compliance.Action
    allowed: boolean("allowed").notNull(),
    reasons: jsonb("reasons").$type<string[]>().notNull(),
    rulesetVersion: text("ruleset_version").notNull(),
    /** full evaluation inputs, snapshotted for replay */
    context: jsonb("context").$type<Record<string, unknown>>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("verdicts_tenant_subject_idx").on(t.tenantId, t.subjectId)],
);

export const kycCases = pgTable(
  "kyc_cases",
  {
    id: id(),
    tenantId: tenantId(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    status: text("status", {
      enum: ["not_started", "in_progress", "approved", "rejected", "review"],
    })
      .notNull()
      .default("not_started"),
    /** vendor references only — no PII documents stored here */
    providerRef: text("provider_ref"),
    createdAt: createdAt(),
  },
  (t) => [index("kyc_cases_tenant_user_idx").on(t.tenantId, t.userId)],
);

/* ------------------------------------------------------------------ */
/* chain module (future Custody & Chain Gateway)                       */
/* ------------------------------------------------------------------ */

/**
 * The on-chain representation of an Asset (ADR-0012). Re-pointed from the
 * offering: a token belongs to the security, and outlives any single offering
 * of it.
 *
 * `chain_ref` was called `asset_id` until ADR-0012's amendment — that name now
 * belongs to the FK, so `unique (asset_id, chain)` means "one token per Asset
 * per chain" rather than accidentally constraining the ticker.
 */
export const chainAssets = pgTable(
  "chain_assets",
  {
    id: id(),
    tenantId: tenantId(),
    assetId: uuid("asset_id")
      .notNull()
      .references(() => assets.id),
    chain: text("chain").notNull().default("polymesh-testnet"),
    /** on-chain identifier / ticker */
    chainRef: text("chain_ref").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("chain_assets_tenant_idx").on(t.tenantId),
    uniqueIndex("chain_assets_asset_chain_key").on(t.assetId, t.chain),
  ],
);

export const chainTransactions = pgTable(
  "chain_transactions",
  {
    id: id(),
    tenantId: tenantId(),
    chain: text("chain").notNull().default("polymesh-testnet"),
    kind: text("kind").notNull(), // create_asset | mint | settle
    /** links chain movement back to ledger entries / orders */
    reference: text("reference").notNull(),
    txHash: text("tx_hash"),
    status: text("status", {
      enum: ["submitted", "finalised", "failed"],
    })
      .notNull()
      .default("submitted"),
    createdAt: createdAt(),
  },
  (t) => [index("chain_tx_tenant_ref_idx").on(t.tenantId, t.reference)],
);
