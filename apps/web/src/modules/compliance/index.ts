/**
 * COMPLIANCE MODULE — future Compliance Engine service (Rust, ADR-0003).
 * Rules-as-data eligibility + KYC orchestration. Every decision is recorded
 * with its inputs and ruleset version (ADR-0005) — replayable later.
 *
 * Iron rule: NOTHING in the product gates an investor action directly.
 * All gates go through `evaluate`, and every call writes a verdict row.
 *
 * Framework-free (modules/README rule 4): plain TypeScript, zod, and the db
 * executor. No Next, no React — this is Rust-bound.
 */
import { desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { withTenant } from "@/db";
import { rulesets } from "@/db/schema";
import type { Money } from "@/modules/ledger";
import {
  CurrencyNotOfferableError,
  assertCurrency,
  isOfferable,
  recordEvent,
} from "@/modules/ledger";

export type Action = "VIEW_OFFERING" | "INVEST" | "SELL" | "WITHDRAW";

export interface EvaluationContext {
  tenantId: string;
  subjectId: string; // user or institution
  action: Action;
  offeringId?: string;
  amount?: { amount: bigint; currency: string };
}

export interface Verdict {
  allowed: boolean;
  reasons: string[]; // machine-readable reason codes
  rulesetVersion: string;
  verdictId: string; // persisted — the audit trail
}

/* ------------------------------------------------------------------ */
/* Errors                                                              */
/* ------------------------------------------------------------------ */

/** Thrown when a request fails validation at the module boundary. */
export class InvalidRulesetError extends Error {
  readonly name = "InvalidRulesetError";
  constructor(detail: string) {
    super(`Invalid ruleset: ${detail}`);
  }
}

/**
 * Thrown when a ruleset's own limits are denominated in different currencies.
 *
 * ADR-0011 §3: a movement between currencies is two legs joined by an explicit
 * FX record, and implicit conversion exists nowhere. A ruleset whose minimum is
 * in one currency and maximum in another could not be evaluated against any
 * amount without inventing a rate, so it is refused where it is written rather
 * than where it would first be used.
 */
export class CurrencyMismatchError extends Error {
  readonly name = "CurrencyMismatchError";
  readonly currencies: string[];
  constructor(currencies: string[]) {
    super(`A ruleset's limits must share one currency; got ${currencies.join(" and ")}`);
    this.currencies = currencies;
  }
}

/** Thrown when a version names no ruleset for this tenant. */
export class UnknownRulesetError extends Error {
  readonly name = "UnknownRulesetError";
  readonly version: string;
  constructor(version: string) {
    super(`No such ruleset version: ${version}`);
    this.version = version;
  }
}

/**
 * Thrown when a version exists but cannot be selected for a new publish —
 * today, because it is archived (ADR-0016).
 *
 * Distinct from `UnknownRulesetError` on purpose. "There is no such version"
 * and "that version is off the shelf" send an operator to different places: the
 * first is a bug or a typo, the second is a decision someone made, possibly
 * seconds ago in another tab. Collapsing them would make the second look like
 * the first.
 */
export class RulesetNotSelectableError extends Error {
  readonly name = "RulesetNotSelectableError";
  readonly version: string;
  readonly status: string;
  constructor(version: string, status: string) {
    super(`Ruleset ${version} is ${status} and cannot be selected for a new offering`);
    this.version = version;
    this.status = status;
  }
}

/* ------------------------------------------------------------------ */
/* The definition — rules as data, never as code (ADR-0002)            */
/* ------------------------------------------------------------------ */

/**
 * The one investor-category vocabulary, owned here (SPEC-0003 C2).
 *
 * `compliance` owns it because it owns what a ruleset can express: a category a
 * ruleset cannot name is a category no investor can ever be admitted under, so
 * the list and the engine that reads it cannot be allowed to drift apart. Every
 * other site — the compile form, the participation schema — IMPORTS this and
 * derives from it. Nothing restates the values, which is what makes the source
 * scan in `investor-categories.test.ts` a real assertion rather than a
 * formality.
 *
 * TWO REGULATORY AXES, DELIBERATELY FLATTENED FOR THE MVP. `retail`,
 * `elective_professional` and `professional` are COBS client categorisation.
 * `high_net_worth` and `sophisticated` are financial-promotion certifications
 * which in law **overlay** retail rather than sibling it — a certified
 * high-net-worth investor is a retail client carrying an exemption, not a
 * fourth kind of client. The engine treats all five as opaque tags, which is
 * honest for a demo and wrong for a filing; the split into
 * `client_category` × `certification` is on the ADR-0009 register, triggered by
 * the first real venue configuration or FCA application prep.
 *
 * Widening this list is additive and safe: stored `definition` rows are never
 * re-validated on read, and the shape test pins the definition's KEY set rather
 * than its values. NARROWING it is not — a value removed here is still frozen
 * inside compiled definitions that ADR-0016 requires to stay replayable forever.
 */
export const INVESTOR_CATEGORIES = [
  "retail",
  "high_net_worth",
  "sophisticated",
  "elective_professional",
  "professional",
] as const;
export type InvestorCategory = (typeof INVESTOR_CATEGORIES)[number];

/**
 * The category a blank compile form starts on.
 *
 * Here rather than in the form, because "which category is the conservative
 * default" is a compliance judgment, not a layout one: compliance defaults fail
 * RESTRICTIVE, and a form that opened with `retail` ticked would invite a wider
 * policy than anyone chose. Keeping it here also keeps the form free of
 * category literals, which is what `investor-categories.test.ts` asserts — the
 * scan found this exact line on its first run.
 */
export const DEFAULT_INVESTOR_CATEGORY: InvestorCategory = "professional";

/**
 * A money limit inside a ruleset definition.
 *
 * Minor units as a **string**, not a number: `bigint` has no JSON
 * representation, and a JSON number silently loses precision above 2^53 — which
 * a maximum-investment limit reaches sooner than it looks. Iron rule #1 says
 * money is bigint minor units plus a currency code everywhere, and "everywhere"
 * includes the inside of a jsonb column.
 */
const moneyLimitSchema = z.object({
  minor: z.string().regex(/^\d{1,20}$/, "must be integer minor units"),
  currency: z.string().length(3),
});

export interface MoneyLimit {
  minor: string;
  currency: string;
}

export interface RulesetDefinition {
  allowedJurisdictions: string[];
  investorCategories: InvestorCategory[];
  minInvestment: MoneyLimit;
  maxInvestment: MoneyLimit;
}

const compileRulesetSchema = z.object({
  tenantId: z.string().uuid(),
  actorUserId: z.string().uuid(),
  allowedJurisdictions: z
    .array(z.string().regex(/^[A-Za-z]{2}$/, "must be ISO 3166-1 alpha-2"))
    .min(1),
  investorCategories: z.array(z.enum(INVESTOR_CATEGORIES)).min(1),
  minInvestment: moneyLimitSchema,
  maxInvestment: moneyLimitSchema,
  /**
   * Optional display name. Trimmed, never unique — versions of one policy
   * share a label naturally as it evolves.
   *
   * DISPOSITIONED OUT of the content-equality set below, deliberately: it is a
   * column, never part of `definition`, so `findByDefinition`'s jsonb
   * comparison cannot see it. Spelled out because `createAsset` taught us that
   * every column has to be dispositioned against every get-or-create equality
   * set, and the ones silently left out are the ones that bite.
   */
  label: z.string().trim().min(1).max(120).optional(),
});

/**
 * Canonical form — the thing content-equality is decided on.
 *
 * Arrays are sorted because `allowedJurisdictions` and `investorCategories` are
 * *sets*: `["IE","GB"]` and `["GB","IE"]` are the same rule, and a version
 * string that changed depending on which order someone ticked the boxes in
 * would make "the same choices" meaningless. Keys are written in a fixed order
 * for readability; `jsonb` normalises key order anyway, which is what lets the
 * lookup be a plain equality comparison.
 */
function canonicalise(input: z.infer<typeof compileRulesetSchema>): RulesetDefinition {
  return {
    allowedJurisdictions: [...new Set(input.allowedJurisdictions.map((j) => j.toUpperCase()))].sort(),
    investorCategories: [...new Set(input.investorCategories)].sort(),
    minInvestment: canonicalLimit(input.minInvestment),
    maxInvestment: canonicalLimit(input.maxInvestment),
  };
}

/**
 * A limit in canonical form: the amount as its own shortest spelling, the
 * currency as the registry's.
 *
 * Round-tripping `minor` through `BigInt` is not decoration. The lookup compares
 * `jsonb` values, so "050000" and "50000" — the same amount, one of them typed
 * by someone padding a field — would otherwise be different rulesets, and
 * compiling the same choices twice would mint two versions. That is B5 failing
 * for a reason no one would think to look for.
 *
 * `assertCurrency` does the same job for the code, folding "gbp" to "GBP".
 */
function canonicalLimit(limit: { minor: string; currency: string }): MoneyLimit {
  return { minor: BigInt(limit.minor).toString(), currency: assertCurrency(limit.currency) };
}

/**
 * Single-currency evaluation, checked where the ruleset is written.
 *
 * Ordered so each failure names the real problem: an unknown code is not a
 * mismatch, and a mismatch is not an unsupported currency.
 */
function assertLimitsAreCoherent(definition: RulesetDefinition): void {
  const { minInvestment: min, maxInvestment: max } = definition;

  // 1. Currencies already narrowed by assertCurrency in canonicalise().
  // 2. They must agree — no implicit conversion exists (ADR-0011 §3).
  if (min.currency !== max.currency) {
    throw new CurrencyMismatchError([min.currency, max.currency]);
  }

  // 3. And must be one this platform actually settles. A ruleset gates
  //    offerings; offerings are GBP-only in phase 0a, so a limit in anything
  //    else states a condition nothing could ever satisfy. Better refused here
  //    than discovered when an investor is turned away for the wrong reason.
  if (!isOfferable(min.currency)) {
    throw new CurrencyNotOfferableError(min.currency);
  }

  if (BigInt(min.minor) > BigInt(max.minor)) {
    throw new InvalidRulesetError("minInvestment must not exceed maxInvestment");
  }
}

/* ------------------------------------------------------------------ */
/* compileRuleset                                                      */
/* ------------------------------------------------------------------ */

export interface CompileRulesetResult {
  version: string;
  /** False when these choices already had a version. */
  created: boolean;
}

/**
 * Turns eligibility choices into a versioned, immutable ruleset (SPEC-0002 B5).
 *
 * The version is `YYYY-MM-DD.N` per tenant — human-readable, because it is what
 * a regulator reads off a verdict years later, and a hash tells them nothing.
 *
 * Idempotency comes from *content*, not from the string: the canonical
 * definition is looked up by `jsonb` equality before a new version is minted, so
 * compiling the same choices twice — today, or next month — returns the version
 * that already exists. Without that lookup a date-based version and "the same
 * choices produce one row" would pull in opposite directions.
 *
 * Compiling adds to the LIBRARY (ADR-0016). It puts nothing in force: there is
 * no "in force" any more, because eligibility attaches to the distribution
 * event and an offering selects its ruleset explicitly at publish. A compiled
 * version lands `available` and waits to be chosen.
 *
 * `label` rides along but is NOT part of what makes two compilations the same.
 * Same choices, different label, returns the existing version with the label it
 * was first given — relabelling is deferred (ADR-0016), and a get-or-create
 * that silently rewrote a field would be the `createAsset` gap again in
 * reverse.
 */
export async function compileRuleset(request: unknown): Promise<CompileRulesetResult> {
  const parsed = compileRulesetSchema.safeParse(request);
  if (!parsed.success) {
    throw new InvalidRulesetError(
      parsed.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; "),
    );
  }

  const definition = canonicalise(parsed.data);
  assertLimitsAreCoherent(definition);
  const tenantId = parsed.data.tenantId;

  const existing = await findByDefinition(tenantId, definition);
  let row = existing;
  let created = false;

  if (!row) {
    try {
      row = await insertNextVersion(tenantId, definition, parsed.data.label);
      created = true;
    } catch (error) {
      if (!isUniqueViolation(error, "rulesets_tenant_version_key")) throw error;
      // Lost a same-day race for the same N. The winner may or may not hold the
      // same definition, so re-read by content rather than assuming.
      row = await findByDefinition(tenantId, definition);
      if (!row) throw error;
    }
  }

  await recordEvent({
    tenantId,
    stream: `ruleset:${row.id}`,
    type: "RulesetCreated",
    payload: { rulesetId: row.id, version: row.version, definition },
    actorUserId: parsed.data.actorUserId,
    reference: `ruleset.created:${row.id}`,
  });

  return { version: row.version, created };
}

async function findByDefinition(
  tenantId: string,
  definition: RulesetDefinition,
): Promise<{ id: string; version: string } | null> {
  // `jsonb` equality, not a string comparison: Postgres normalises key order and
  // whitespace inside the type, so this compares meaning rather than spelling
  // and needs no hash column to do it.
  const rows = await withTenant(tenantId, (tx) =>
    tx
      .select({ id: rulesets.id, version: rulesets.version })
      .from(rulesets)
      .where(sql`${rulesets.definition} = ${JSON.stringify(definition)}::jsonb`)
      .limit(1),
  );
  return rows[0] ?? null;
}

async function insertNextVersion(
  tenantId: string,
  definition: RulesetDefinition,
  label: string | undefined,
): Promise<{ id: string; version: string }> {
  const today = new Date().toISOString().slice(0, 10);

  return withTenant(tenantId, async (tx) => {
    const sameDay = await tx
      .select({ version: rulesets.version })
      .from(rulesets)
      .where(sql`${rulesets.version} like ${`${today}.%`}`);

    const highest = sameDay.reduce((max, r) => {
      const n = Number.parseInt(r.version.slice(today.length + 1), 10);
      return Number.isNaN(n) ? max : Math.max(max, n);
    }, 0);

    const version = `${today}.${highest + 1}`;
    const inserted = await tx
      .insert(rulesets)
      .values({
        tenantId,
        version,
        definition: definition as unknown as Record<string, unknown>,
        label: label ?? null,
      })
      .returning({ id: rulesets.id, version: rulesets.version });

    const row = inserted[0];
    if (!row) throw new InvalidRulesetError("insert appended no row");
    return row;
  });
}

/* ------------------------------------------------------------------ */
/* The library — list, archive, and the publish gate (ADR-0016)        */
/* ------------------------------------------------------------------ */

export interface RulesetSummary {
  version: string;
  label: string | null;
  status: "available" | "archived";
  definition: RulesetDefinition;
}

/**
 * The tenant's ruleset library, newest first.
 *
 * Returns archived versions too, and that is deliberate: the library screen has
 * to show what was archived in order to offer unarchiving it, and a list that
 * hid them would make an archived version look deleted. Callers that need only
 * selectable ones filter on `status`, which is a decision at the point of use
 * rather than one baked into the read.
 */
export async function listRulesets(tenantId: string): Promise<RulesetSummary[]> {
  const parsed = z.string().uuid().safeParse(tenantId);
  if (!parsed.success) throw new InvalidRulesetError("tenantId must be a uuid");

  const rows = await withTenant(parsed.data, (tx) =>
    tx
      .select({
        version: rulesets.version,
        label: rulesets.label,
        status: rulesets.status,
        definition: rulesets.definition,
      })
      .from(rulesets)
      .orderBy(desc(rulesets.createdAt)),
  );

  return rows.map((row) => ({
    version: row.version,
    label: row.label,
    status: row.status,
    definition: row.definition as unknown as RulesetDefinition,
  }));
}

/**
 * Resolves a version for a NEW publish, or refuses it — the publish gate.
 *
 * Two refusals rather than one: unknown means a typo or a bug, archived means a
 * decision someone made, and an operator needs to be sent to different places.
 *
 * ON THE RESIDUAL WINDOW, since this is the function that owns it.
 *
 * This runs in its own transaction and `platform` pins the version in another —
 * it cannot be otherwise, because `platform` may not read this module's table
 * (iron rule #5) and a live handle may not cross a module boundary
 * (modules/README rule 3; it is what keeps extraction mechanical). So a version
 * archived between this check and that commit would still be pinned.
 *
 * That window is accepted, not hidden. It cannot produce an invalid state:
 * version resolution is NEVER filtered by status, so a pin landing beside a
 * concurrent archive still names an immutable, replayable definition, and both
 * acts appear in the event trail. The gap that COULD mislead someone — a
 * ruleset archived between rendering the form and submitting it — is closed,
 * because this runs at publish rather than at render, and it is tested.
 *
 * Doctrine: close the races that can corrupt; document the races that can only
 * untidy. There is deliberately no test pretending this window is shut.
 */
export async function resolveForPublish(
  tenantId: string,
  version: string,
): Promise<{ version: string }> {
  const input = z
    .object({ tenantId: z.string().uuid(), version: z.string().min(1).max(64) })
    .safeParse({ tenantId, version });
  if (!input.success) {
    throw new InvalidRulesetError(
      input.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; "),
    );
  }

  const rows = await withTenant(input.data.tenantId, (tx) =>
    tx
      .select({ version: rulesets.version, status: rulesets.status })
      .from(rulesets)
      .where(eq(rulesets.version, input.data.version))
      .limit(1),
  );

  const row = rows[0];
  if (!row) throw new UnknownRulesetError(input.data.version);
  if (row.status !== "available") {
    throw new RulesetNotSelectableError(row.version, row.status);
  }
  return { version: row.version };
}

/**
 * Moves a version on or off the shelf.
 *
 * Archiving is reversible and destroys nothing: the row stays, its definition
 * stays, and every offering already pinned to it is untouched — version
 * resolution does not consult status, so past verdicts stay answerable forever.
 * What changes is only whether a NEW offering may select it.
 *
 * Idempotent, like `compileRuleset`: setting the status it already holds is a
 * no-op that still records its event, so a retry repairs a lost one.
 */
async function setRulesetStatus(
  request: unknown,
  status: "available" | "archived",
  eventType: "RulesetArchived" | "RulesetUnarchived",
): Promise<{ version: string }> {
  const input = z
    .object({
      tenantId: z.string().uuid(),
      actorUserId: z.string().uuid(),
      version: z.string().min(1).max(64),
    })
    .safeParse(request);
  if (!input.success) {
    throw new InvalidRulesetError(
      input.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; "),
    );
  }
  const { tenantId, version, actorUserId } = input.data;

  const rulesetId = await withTenant(tenantId, async (tx) => {
    const found = await tx
      .select({ id: rulesets.id })
      .from(rulesets)
      .where(eq(rulesets.version, version))
      .limit(1);
    if (!found[0]) throw new UnknownRulesetError(version);

    await tx.update(rulesets).set({ status }).where(eq(rulesets.id, found[0].id));
    return found[0].id;
  });

  // Beyond B9's list, deliberately — the same reason activation was recorded
  // before it: archiving changes which rules a new offering can be judged
  // against, and beat 5 is the slide where that is shown to a regulator.
  await recordEvent({
    tenantId,
    stream: `ruleset:${rulesetId}`,
    type: eventType,
    payload: { rulesetId, version, status },
    actorUserId,
    // Not keyed on status: archive/unarchive/archive must each append. Keyed on
    // the transition instead, so a retry of ONE of them de-duplicates.
    reference: `ruleset.${status}:${rulesetId}`,
  });

  return { version };
}

/** Takes a version off the shelf for new publishes. Reversible. */
export async function archiveRuleset(request: unknown): Promise<{ version: string }> {
  return setRulesetStatus(request, "archived", "RulesetArchived");
}

/** Puts an archived version back on the shelf. */
export async function unarchiveRuleset(request: unknown): Promise<{ version: string }> {
  return setRulesetStatus(request, "available", "RulesetUnarchived");
}

/**
 * True when `error` — or anything it wraps — is a unique violation on the named
 * constraint. Mirrors the helper in `platform`; duplicated rather than shared
 * because these two modules become separate services (ADR-0003), and a shared
 * utility across that boundary is exactly what extraction has to unpick.
 */
function isUniqueViolation(error: unknown, constraint: string): boolean {
  for (let cause: unknown = error; cause instanceof Error; cause = cause.cause) {
    const candidate = cause as { code?: unknown; constraint?: unknown };
    if (candidate.code === "23505" && candidate.constraint === constraint) return true;
  }
  return false;
}

/* ------------------------------------------------------------------ */
/* evaluate — the gate (SPEC-0003 step 1)                              */
/* ------------------------------------------------------------------ */

/**
 * Machine-readable refusal reasons. Codes, not sentences: a verdict is replayed
 * and audited years later, and prose drifts while a code does not. The UI maps
 * these to language; the regulator reads the code.
 *
 * THREE CATEGORY CODES, KEPT APART DELIBERATELY. They send whoever reads them
 * to three different places:
 *
 *  - `SUBJECT_CATEGORY_UNDECLARED` — the investor has not told us what they are.
 *    They fix it, by declaring.
 *  - `SUBJECT_CATEGORY_NOT_PERMITTED` — they told us, and this deal excludes it.
 *    Nobody fixes it; the system is working, and this is beat 5's refusal.
 *  - `SUBJECT_CATEGORY_UNKNOWN_TO_RULESET` — they told us something this ruleset
 *    has never heard of. **A DEVELOPER fixes it: this is a bug**, a vocabulary
 *    regression between the category list and a compiled definition.
 *
 * Collapsing the third into the second is the failure that matters most here:
 * it would make a bug read as a lawful refusal on the demo's closing slide, and
 * on a real platform it would refuse an eligible investor with a straight face.
 */
export type ReasonCode =
  | "SUBJECT_CATEGORY_UNDECLARED"
  | "SUBJECT_CATEGORY_NOT_PERMITTED"
  | "SUBJECT_CATEGORY_UNKNOWN_TO_RULESET"
  | "SUBJECT_JURISDICTION_UNDECLARED"
  | "SUBJECT_JURISDICTION_NOT_PERMITTED"
  | "AMOUNT_CURRENCY_MISMATCH"
  | "AMOUNT_BELOW_MINIMUM"
  | "AMOUNT_ABOVE_MAXIMUM";

/**
 * The order reasons are reported in, fixed here rather than emerging from the
 * order the checks happen to run in.
 *
 * B14 requires the same input to produce the same ORDERED codes every time, and
 * an array whose order is an accident of control flow is one refactor away from
 * changing without anyone deciding to change it. Sorting alphabetically would
 * be stable too, but it would put `AMOUNT_` before `SUBJECT_` and bury who the
 * investor is beneath how much they offered.
 */
const REASON_ORDER: readonly ReasonCode[] = [
  "SUBJECT_CATEGORY_UNDECLARED",
  "SUBJECT_CATEGORY_NOT_PERMITTED",
  "SUBJECT_CATEGORY_UNKNOWN_TO_RULESET",
  "SUBJECT_JURISDICTION_UNDECLARED",
  "SUBJECT_JURISDICTION_NOT_PERMITTED",
  "AMOUNT_CURRENCY_MISMATCH",
  "AMOUNT_BELOW_MINIMUM",
  "AMOUNT_ABOVE_MAXIMUM",
];

/** What is known about the subject at the moment of evaluation. */
export interface EvaluationSubject {
  /**
   * Both nullable, because an undeclared subject is representable: a
   * participation carries no category until it is declared and no jurisdiction
   * until verification snapshots one. Modelling them as required would push the
   * "not yet known" case into a `""` or a lie.
   */
  investorCategory: string | null;
  jurisdiction: string | null;
}

export interface EvaluationRequest {
  action: Action;
  subject: EvaluationSubject;
  /** Omitted for actions that are not about an amount, e.g. VIEW_OFFERING. */
  amount?: Money;
  /** The PINNED definition and the version that names it (ADR-0016). */
  definition: RulesetDefinition;
  rulesetVersion: string;
}

/**
 * The pure result. `Verdict` is the PERSISTED form and carries a `verdictId`;
 * this one deliberately does not, because nothing here writes a row. Two names
 * for two things — a pure function returning something called a Verdict would
 * imply an audit record that does not exist yet (step 5 persists it).
 */
export interface EvaluationResult {
  allowed: boolean;
  reasons: ReasonCode[];
  rulesetVersion: string;
}

const evaluateSchema = z.object({
  action: z.enum(["VIEW_OFFERING", "INVEST", "SELL", "WITHDRAW"]),
  subject: z.object({
    investorCategory: z.string().nullable(),
    jurisdiction: z.string().nullable(),
  }),
  amount: z.object({ amount: z.bigint(), currency: z.string() }).optional(),
  definition: z.object({
    allowedJurisdictions: z.array(z.string()),
    investorCategories: z.array(z.string()),
    minInvestment: moneyLimitSchema,
    maxInvestment: moneyLimitSchema,
  }),
  rulesetVersion: z.string().min(1),
});

/**
 * Judges a subject and an amount against a pinned ruleset. Pure: no database,
 * no clock, no persistence.
 *
 * It is handed a definition and never resolves one. Selection happens at
 * publish (ADR-0016), and resolution is never filtered by status — so an
 * ARCHIVED version still evaluates, which is exactly what replaying a
 * years-old verdict depends on.
 *
 * EVERY FAILING CHECK CONTRIBUTES A REASON; nothing short-circuits. An investor
 * refused on both jurisdiction and amount is told both, and the audit record
 * shows every ground rather than whichever the control flow reached first.
 * Short-circuiting would also make the reason array depend on check order,
 * which is precisely the determinism B14 exists to pin.
 */
export function evaluate(request: unknown): EvaluationResult {
  const parsed = evaluateSchema.safeParse(request);
  if (!parsed.success) {
    throw new InvalidRulesetError(
      parsed.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; "),
    );
  }
  const { subject, amount, definition, rulesetVersion } = parsed.data;
  const found = new Set<ReasonCode>();

  /* --- category ------------------------------------------------------ */
  if (subject.investorCategory === null) {
    found.add("SUBJECT_CATEGORY_UNDECLARED");
  } else if (!isKnownCategory(subject.investorCategory)) {
    // Declared, but not a value this platform's vocabulary contains. Reported
    // apart from "not permitted" because it is a bug rather than a decision.
    found.add("SUBJECT_CATEGORY_UNKNOWN_TO_RULESET");
  } else if (!definition.investorCategories.includes(subject.investorCategory)) {
    found.add("SUBJECT_CATEGORY_NOT_PERMITTED");
  }

  /* --- jurisdiction --------------------------------------------------- */
  if (subject.jurisdiction === null) {
    found.add("SUBJECT_JURISDICTION_UNDECLARED");
  } else if (!definition.allowedJurisdictions.includes(subject.jurisdiction.toUpperCase())) {
    // Uppercased on the way in: the definition is canonicalised at compile
    // (`canonicalise` upper-cases and sorts), so a subject carrying "gb" is the
    // same jurisdiction, not a different one.
    found.add("SUBJECT_JURISDICTION_NOT_PERMITTED");
  }

  /* --- amount --------------------------------------------------------- */
  if (amount) {
    const limitCurrency = assertCurrency(definition.minInvestment.currency);
    const offered = assertCurrency(amount.currency);

    if (offered !== limitCurrency) {
      // REFUSED, never converted. No FX exists (ADR-0011 §3), so comparing a
      // GBP amount to a JPY limit has no answer — and inventing one by
      // ignoring the currency is how a limit silently becomes 100× wrong.
      found.add("AMOUNT_CURRENCY_MISMATCH");
    } else {
      // Minor units throughout, compared as bigint. Exponent-agnostic by
      // construction: nothing here divides, pads or assumes two decimals, which
      // is what the 0-dp and 3-dp fixtures in the tests exist to prove.
      if (amount.amount < BigInt(definition.minInvestment.minor)) {
        found.add("AMOUNT_BELOW_MINIMUM");
      }
      if (amount.amount > BigInt(definition.maxInvestment.minor)) {
        found.add("AMOUNT_ABOVE_MAXIMUM");
      }
    }
  }

  // Filtered through the declared order rather than emitted in check order, so
  // the array is a property of the RULES and not of this function's shape.
  const reasons = REASON_ORDER.filter((code) => found.has(code));
  return { allowed: reasons.length === 0, reasons, rulesetVersion };
}

/** True when `value` is one of this platform's investor categories. */
function isKnownCategory(value: string): value is InvestorCategory {
  return (INVESTOR_CATEGORIES as readonly string[]).includes(value);
}
