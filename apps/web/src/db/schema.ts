/**
 * Fiamora database schema — the foundations that are brutal to retrofit
 * (ADR-0004, ADR-0005). Slices extend this file via `pnpm db:generate`.
 *
 * Conventions:
 *  - Tenant-scoped tables carry `tenantId` and get an RLS policy in the
 *    migration that checks `current_setting('app.tenant_id', true)`.
 *  - Money columns are ALWAYS a bigint minor-units column paired with a
 *    3-letter currency column. No numeric/float money. (Iron rule #1.)
 *  - `events` and `verdicts` are append-only: INSERT granted, UPDATE/DELETE
 *    revoked in the migration. (Iron rule #3.)
 *  - Table ownership follows apps/web/src/modules/README.md — the owning
 *    module is the only writer.
 */
import {
  bigint,
  boolean,
  char,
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

export const offerings = pgTable(
  "offerings",
  {
    id: id(),
    tenantId: tenantId(),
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
    totalTokens: bigint("total_tokens", { mode: "bigint" }).notNull(),
    /** compiled ruleset version this offering gates on (compliance module) */
    rulesetVersion: text("ruleset_version"),
    createdAt: createdAt(),
  },
  (t) => [index("offerings_tenant_idx").on(t.tenantId)],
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
  (t) => [index("orders_tenant_idx").on(t.tenantId)],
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
  (t) => [index("ledger_accounts_tenant_ref_idx").on(t.tenantId, t.ref)],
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
  (t) => [index("rulesets_tenant_idx").on(t.tenantId)],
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

export const chainAssets = pgTable(
  "chain_assets",
  {
    id: id(),
    tenantId: tenantId(),
    offeringId: uuid("offering_id").references(() => offerings.id),
    chain: text("chain").notNull().default("polymesh-testnet"),
    assetId: text("asset_id").notNull(), // on-chain identifier / ticker
    createdAt: createdAt(),
  },
  (t) => [index("chain_assets_tenant_idx").on(t.tenantId)],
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
