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
import { createHash } from "node:crypto";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { withProviderRef, withTenant, withUser } from "@/db";
import { kycCases, rulesets, verdicts } from "@/db/schema";
// Re-exported through this index, never imported past it (modules/README rule 1).
export {
  assertVerificationProviderUsable,
  resetVerificationEnvForTests,
  verificationEnv,
} from "./verification-env";
import type { Money } from "@/modules/ledger";
import {
  CurrencyNotOfferableError,
  assertCurrency,
  assertRepresentable,
  isOfferable,
  recordEvent,
} from "@/modules/ledger";

/**
 * Actions come in three kinds, and the kind decides the shape of the judgment.
 *
 * RULESET-JUDGED actions are measured against a tenant's compiled ruleset, so
 * they carry a definition and the version that names it. GRANT actions are
 * measured against the platform's own gating rules — whether an invitation was
 * still valid, whether verification cleared — and a tenant's ruleset has no
 * opinion on either. They therefore carry NO ruleset version, and pretending
 * otherwise (pinning some ambient "current" policy) would put a number in the
 * audit trail that answers no question anyone will ask.
 *
 * SETTLEMENT actions are the third family (ruling 31), and they are the reason
 * the versionless rule is no longer "the grants". It always meant "versioned
 * IFF ruleset-judged"; `GRANT_` was simply that family's first genus. The
 * database CHECK now says both halves aloud — the grants by prefix, the
 * settlement letter by name.
 *
 * The `GRANT_` prefix is load-bearing, not decorative: it is the structural
 * marker the database CHECK keys on, so the families stay distinguishable from
 * the stored row alone. `REFUSE_SETTLEMENT` deliberately does NOT borrow that
 * prefix — it is not a grant, and a vocabulary that lies at its edges rots from
 * them — so it is enumerated by name instead, in both places, on purpose.
 */
export const GRANT_ACTIONS = ["GRANT_PARTICIPATION", "GRANT_VERIFICATION"] as const;
export type GrantAction = (typeof GRANT_ACTIONS)[number];

/**
 * `SETTLE` IS THE VERDICT'S SECOND RUN — ADR-0020, ruling 42(b).
 *
 * ADR-0020 says the verdict runs twice: once at order time, once at settlement
 * time. `INVEST` is the first; `SETTLE` is the second, and putting them in one
 * family is that decision made legible rather than described.
 *
 * IT BELONGS HERE AND NOWHERE ELSE. It is not a `GRANT_`, which is platform
 * gating with no rulebook, and it is not `REFUSE_SETTLEMENT`, which is the
 * stranger's letter — no defendant, no ruleset, never allowed. A settlement-time
 * judgement has a defendant (the investor) and is judged under the offering's
 * pinned ruleset, which is exactly what this family means.
 *
 * NO NEW DDL, and that is the point: 0043's biconditionals already bind any
 * action that is neither `GRANT\_%` nor `REFUSE_SETTLEMENT` to a non-null
 * `ruleset_version` and a non-null `subject_id`. A malformed settlement-time
 * verdict is refused by the database, not by a branch here.
 */
export const RULESET_JUDGED_ACTIONS = [
  "VIEW_OFFERING",
  "INVEST",
  "SELL",
  "WITHDRAW",
  "SETTLE",
] as const;
export type RulesetJudgedAction = (typeof RULESET_JUDGED_ACTIONS)[number];

/**
 * SETTLEMENT-TIME ACTIONS — its own family, deliberately (ruling 31).
 *
 * `REFUSE_SETTLEMENT` is the platform declining to affirm a settlement. It is
 * NOT dressed as a `GRANT_`, because it is not one, and a vocabulary that lies
 * at its edges rots from them; it is NOT in `RULESET_JUDGED_ACTIONS`, because
 * no ruleset judges it, and never will be.
 *
 * Three properties, all of them enforced in DDL rather than here — no
 * defendant, no rulebook, never yes:
 *
 *   - `subject_id` IS NULL, always, even when a party resolves to one of ours.
 *     The refusal judges the SETTLEMENT, never a person.
 *   - `ruleset_version` IS NULL. A version names the rules that judged, and no
 *     ruleset judges the default-refuse.
 *   - `allowed` is false. A refusal that allows must not parse.
 *
 * The affected parties remain recoverable through the settlement's legs, so the
 * row gives up no information by naming nobody.
 *
 * WHEN AN APPROVE PATH FOR EXTERNALS IS CHARTERED it gets its OWN letter, with
 * a real subject and a real version. `REFUSE_SETTLEMENT` never grows an approve
 * meaning.
 */
export const SETTLEMENT_ACTIONS = ["REFUSE_SETTLEMENT"] as const;
export type SettlementAction = (typeof SETTLEMENT_ACTIONS)[number];

/**
 * A PERSON'S DECISION ON A SETTLEMENT — its own family (SPEC-0005 W1).
 *
 * `DECIDE_SETTLEMENT` is a mediator's affirm or refuse of a settlement the
 * offering's requirement referred to a person, recorded the moment before the
 * decision row and the mediate job that cites it. A NEW MEANING GETS ITS OWN
 * WORD: the trail must never read as if the rules' second run (`SETTLE`) said
 * what a person said, nor as if the operator's default-refuse
 * (`REFUSE_SETTLEMENT`) had spoken.
 *
 * Three properties, every one of them held by DDL that already exists — 0043's
 * biconditionals bind any action that is neither `GRANT\_%` nor
 * `REFUSE_SETTLEMENT`:
 *
 *   - a SUBJECT — the investor behind the order, as the second run names one;
 *   - a RULESET VERSION — the offering's pinned one, the rules the person
 *     decided under;
 *   - `allowed` per the act: affirm allows, refuse does not.
 *
 * The reason is one decision code (`DECISION_REASON_CODES`); the author — kind,
 * seat, person — and the note ride in the context. No new DDL.
 */
export const DECIDED_ACTIONS = ["DECIDE_SETTLEMENT"] as const;
export type DecidedAction = (typeof DECIDED_ACTIONS)[number];

export type Action = RulesetJudgedAction | GrantAction | SettlementAction | DecidedAction;

/** True for actions judged by platform gating rules rather than by a ruleset. */
export function isGrantAction(action: string): action is GrantAction {
  return action.startsWith("GRANT_");
}

/**
 * True for actions that carry no ruleset version — the versionless family.
 *
 * The grants join by PREFIX and the settlement letter by NAME, which mirrors
 * `verdicts_unjudged_has_no_ruleset` exactly. Both halves are spelled out so
 * this predicate and that constraint cannot drift apart silently.
 */
export function isUnjudgedAction(action: string): boolean {
  return isGrantAction(action) || (SETTLEMENT_ACTIONS as readonly string[]).includes(action);
}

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
 * The one jurisdiction-code validator, owned here for INVESTOR_CATEGORIES'
 * reason: a jurisdiction a ruleset cannot name is one no investor can be
 * admitted under, so the shape and the engine that reads it cannot drift.
 *
 * IT WAS WRITTEN BY HAND IN THREE PLACES — `platform`'s legal-entity schema,
 * this module's `allowedJurisdictions`, and the HTML `pattern` attribute on the
 * legal-entity form. That is past CLAUDE.md workflow rule 9's threshold, and the
 * copies had already drifted in a way nobody could adjudicate: `platform`
 * trimmed before matching and `compliance` did not, so a leading space was
 * accepted by one and refused by the other. Neither behaviour was written down
 * as intended, which is the whole case for a single source.
 *
 * TWO FORMS, BECAUSE THERE ARE GENUINELY TWO. Input is case-insensitive because
 * people type `gb`; storage is upper-case because that is what the column holds
 * and what `evaluate` compares. `normaliseJurisdiction` is the only bridge, so
 * "which case is this string in?" has one answer per side rather than one answer
 * per call site.
 *
 * THE DATABASE CARRIES THE SHAPE ON ALL THREE COLUMNS that store a jurisdiction
 * — `kyc_cases`, `participations` and `legal_entities` — which is the ADR-0011
 * currency treatment, where a column born constrained never needs a normaliser
 * as its only wall.
 *
 * That sentence has been true only since migration 0024. It was written long
 * before, and `legal_entities` had no CHECK the whole time: two of three, with
 * the third guarded solely by `jurisdictionField()` at its one writer. Nothing
 * was ever mis-stored, because every shipped path went through that validator —
 * which is exactly why nothing noticed for so long.
 *
 * WHAT KEEPS IT TRUE is not this paragraph. `security-substrate.test.ts` runs a
 * census over every jurisdiction-named column in the live catalogue and fails on
 * any without a shape CHECK — including one carrying a mere presence
 * constraint, which is the near-miss that would otherwise pass.
 *
 * There used to be an exported `JURISDICTION_SHAPE_SQL` here, meant to be the
 * single source for those CHECKs. It had no consumer and could not have had
 * one: `schema.ts` cannot import from `compliance`, because the dependency runs
 * the other way. Deleted in #83; the three CHECKs are hand-written, and the
 * census is what makes them agree.
 */
export const JURISDICTION_PATTERN = "[A-Za-z]{2}";
const JURISDICTION_INPUT = new RegExp(`^${JURISDICTION_PATTERN}$`);

/** Trims and upper-cases. The only bridge between the input and stored forms. */
export function normaliseJurisdiction(value: string): string {
  return value.trim().toUpperCase();
}

/**
 * A zod field for a jurisdiction as a person types it.
 *
 * Trims before matching — `platform`'s behaviour, chosen over `compliance`'s
 * because a trailing space in a pasted country code is a typing artefact, not an
 * assertion — and emits the stored form, so no caller can forget to normalise.
 */
export function jurisdictionField(): z.ZodEffects<z.ZodString, string, string> {
  return z
    .string()
    .trim()
    .regex(JURISDICTION_INPUT, "must be an ISO 3166-1 alpha-2 code")
    .transform(normaliseJurisdiction);
}

/** The jurisdiction a blank form starts on — an operating default, not a rule. */
export const DEFAULT_JURISDICTION = "GB";

/**
 * A money limit inside a ruleset definition.
 *
 * Minor units as a **string**, not a number: `bigint` has no JSON
 * representation, and a JSON number silently loses precision above 2^53 — a
 * magnitude the representability ceiling in `canonicalLimit` now makes
 * unreachable. Iron rule #1 says money is bigint minor units plus a currency
 * code everywhere, and "everywhere" includes the inside of a jsonb column.
 *
 * THE STRING IS KEPT ANYWAY, and the reason is worth stating because it is no
 * longer the obvious one. The ceiling is a POLICY — `MAX_INTEGER_DIGITS` in the
 * currency registry — not a law of this encoding. A future ceiling, or a
 * currency with a wider one, would put limits back above 2^53, and a number
 * encoding would start losing digits silently at that moment rather than
 * failing. Two decisions depend on each other here; this says which is which,
 * where the older wording described one in ignorance of the other.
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
  allowedJurisdictions: z.array(jurisdictionField()).min(1),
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
    // Already upper-cased by `jurisdictionField`; the Set still matters, because
    // "gb" and "GB" ticked together are one jurisdiction, not two.
    allowedJurisdictions: [...new Set(input.allowedJurisdictions)].sort(),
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
/**
 * The one place a limit's magnitude is judged, and it judges it in `ledger`.
 *
 * The grammar above accepts twenty digits; `ledger` refuses anything past
 * twelve integer digits for GBP. So a ruleset could carry a maximum this
 * platform cannot represent — a limit that reads as set and could never bind.
 *
 * NOT REACHABLE THROUGH THE APP TODAY, and closed anyway. The only writer is
 * the operator's ruleset form, whose amounts go through `parseMoney`, which
 * already calls `assertRepresentable`. "The UI is the only writer" is exactly
 * the assumption this remediation exists to stop leaning on: an import tool, a
 * seed script or an API that writes a limit without that form in front of it
 * makes the seam live, and nothing here would have noticed.
 *
 * THE JUDGMENT STAYS IN `ledger`, called through its public surface rather than
 * restated here. A second magnitude rule in `compliance` would be the second
 * money grammar this file already had — iron rule 1 says there is one, and it
 * is not in this module.
 */
function canonicalLimit(limit: { minor: string; currency: string }): MoneyLimit {
  const currency = assertCurrency(limit.currency);
  const minor = BigInt(limit.minor);
  assertRepresentable(minor, currency);
  return { minor: minor.toString(), currency };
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
/**
 * The pinned definitions behind a set of versions — the investor read path's
 * resolver (SPEC-0003 step 4).
 *
 * THIS IS THE ONE PLACE THE READ PATH OPENS TENANT CONTEXT, and the reason is
 * worth the paragraph. B10 requires `rulesets` to return ZERO rows to a
 * participant: a ruleset is the operator's policy, not the investor's data.
 * But an offering cannot be judged without the definition it pinned. Both hold,
 * and the investor's own context cannot satisfy both.
 *
 * So the resolution is done by the module that OWNS the table, on the caller's
 * behalf, and the ORDER is what makes it safe:
 *
 *   1. `platform` lists visible offerings under `withUser` ALONE. The policy —
 *      not the application — decides what exists to be seen.
 *   2. Those rows carry their pinned versions, and the participation carries the
 *      tenant. Both are now known from data the investor legitimately read.
 *   3. Only then does this open tenant context, to look up those exact versions.
 *
 * That is NOT C1's mistake. C1 is establishing a broad context in order to
 * narrow it with policy — where the broad context wins, because permissive
 * policies OR. Here visibility was already decided at (1) under the narrow
 * context, and this is a keyed lookup of versions the caller has already been
 * shown. The investor gains no tenant context and reads no ruleset row.
 *
 * NEVER STATUS-FILTERED (ADR-0016). An archived version still resolves, because
 * an offering pinned to it must stay judgeable — and a verdict replayed years
 * later must reach the same definition.
 */
export async function resolveDefinitions(
  tenantId: string,
  versions: readonly string[],
): Promise<Map<string, RulesetDefinition>> {
  const input = z
    .object({ tenantId: z.string().uuid(), versions: z.array(z.string().min(1).max(64)) })
    .safeParse({ tenantId, versions: [...new Set(versions)] });
  if (!input.success) {
    throw new InvalidRulesetError(
      input.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; "),
    );
  }
  if (input.data.versions.length === 0) return new Map();

  const rows = await withTenant(input.data.tenantId, (tx) =>
    tx
      .select({ version: rulesets.version, definition: rulesets.definition })
      .from(rulesets)
      .where(inArray(rulesets.version, input.data.versions)),
  );

  // A version that resolves to nothing is simply absent from the map, and the
  // caller treats absence as "cannot judge, so do not show". Returning a
  // permissive default here would be the one shape that turns an unresolvable
  // pin into a visible offering.
  return new Map(rows.map((r) => [r.version, r.definition as unknown as RulesetDefinition]));
}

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
  | "AMOUNT_ABOVE_MAXIMUM"
  | "SUBJECT_NOT_VERIFIED"
  | GrantReasonCode
  | DecisionReasonCode;

/**
 * Grounds on which a GRANT is withheld.
 *
 * Separate from the ruleset-judged codes above because they answer a different
 * question: those say "this ruleset does not permit you", these say "the
 * platform's own gating rules withheld the grant". A tenant's compiled ruleset
 * has no opinion about whether an invitation had expired.
 *
 * `platform` OBSERVES these facts; `compliance` decides what they mean and in
 * what order they are reported. That split is why they are reason codes rather
 * than booleans on a request object.
 */
export type GrantReasonCode =
  | "INVITATION_EXPIRED"
  | "INVITATION_EMAIL_MISMATCH"
  | "INVITATION_VENUE_MISMATCH"
  | "INVITATION_ALREADY_REDEEMED"
  | "VERIFICATION_REJECTED";

export const GRANT_REASON_CODES = [
  "INVITATION_EXPIRED",
  "INVITATION_EMAIL_MISMATCH",
  "INVITATION_VENUE_MISMATCH",
  "INVITATION_ALREADY_REDEEMED",
  "VERIFICATION_REJECTED",
] as const;

/**
 * Grounds a PERSON gives for a decision (SPEC-0005 W1) — codes for
 * professionals; the investor's words are untouched (I-8). Three affirm, four
 * refuse, in the brief's order; `DECISION_OTHER` asks for a note.
 */
export const AFFIRM_REASON_CODES = ["DECISION_REVIEWED_NO_CONCERN", "DECISION_COUNTERPARTY_KNOWN", "DECISION_AMOUNT_JUSTIFIED"] as const;
export const REFUSE_REASON_CODES = [
  "DECISION_SOURCE_OF_FUNDS_UNCLEAR",
  "DECISION_SANCTIONS_CONCERN",
  "DECISION_DOCUMENTS_MISSING",
  "DECISION_OTHER",
] as const;
/**
 * THE AGENT'S GROUNDS (SPEC-0005 R2b, ruling 3.6) — the fixture's agent, *rules-mirror v1*, decides by the letter of the
 * rules' second run and says so: it affirms what the settlement-time run allowed and refuses what it refused. Decision
 * codes, so they belong to `DECISION_REASON_CODES` — and to NO PERSON'S LIST: `platform`'s `ACT_REASONS` is the person's
 * and is built from the two lists above, so a person's form never offers these and a person's act refuses them.
 * APPENDED LAST, so the reason order every stored verdict reports in is kept (the append rule below).
 */
export const AGENT_REASON_CODES = ["DECISION_RULES_ALLOWED", "DECISION_RULES_REFUSED"] as const;
export type AgentReasonCode = (typeof AGENT_REASON_CODES)[number];
export const DECISION_REASON_CODES = [...AFFIRM_REASON_CODES, ...REFUSE_REASON_CODES, ...AGENT_REASON_CODES] as const;
export type DecisionReasonCode = (typeof DECISION_REASON_CODES)[number];

/**
 * The order reasons are reported in, fixed here rather than emerging from the
 * order the checks happen to run in.
 *
 * B14 requires the same input to produce the same ORDERED codes every time, and
 * an array whose order is an accident of control flow is one refactor away from
 * changing without anyone deciding to change it. Sorting alphabetically would
 * be stable too, but it would put `AMOUNT_` before `SUBJECT_` and bury who the
 * investor is beneath how much they offered.
 *
 * GRANT CODES ARE APPENDED, NEVER INTERLEAVED. The existing order is a contract:
 * once verdicts are persisted, a replayed decision must report its reasons in
 * the order it originally did, and inserting a code in the middle would silently
 * re-order every historical refusal that carries a later code. Appending cannot.
 * The discipline starts before it strictly binds — adopting it only once the
 * first verdict is stored would mean remembering to start.
 *
 * EXPORTED, READ-ONLY, as every code compliance can write (SPEC-0005 W1,
 * addendum 3 #8): a party's view is swept for all of them, and a sweep reads
 * its vocabulary from its home rather than a copy (rule 30).
 */
export const REASON_ORDER: readonly ReasonCode[] = [
  "SUBJECT_CATEGORY_UNDECLARED",
  "SUBJECT_CATEGORY_NOT_PERMITTED",
  "SUBJECT_CATEGORY_UNKNOWN_TO_RULESET",
  "SUBJECT_JURISDICTION_UNDECLARED",
  "SUBJECT_JURISDICTION_NOT_PERMITTED",
  "AMOUNT_CURRENCY_MISMATCH",
  "AMOUNT_BELOW_MINIMUM",
  "AMOUNT_ABOVE_MAXIMUM",
  ...GRANT_REASON_CODES,
  // LAST, and it reads oddly beside the invitation grounds — a subject fact
  // reported after them. That is the append rule holding under pressure rather
  // than bending: founder ruling, SPEC-0003 step 4. Moving it up to sit with the
  // other `SUBJECT_` codes would re-order the reasons of every stored verdict
  // that carries a later code, and a replayed verdict must report what it
  // originally reported. Aesthetics lose to the contract.
  "SUBJECT_NOT_VERIFIED",
  // SPEC-0005 W1 — a person's grounds, APPENDED, never interleaved, as the
  // grant codes were.
  ...DECISION_REASON_CODES,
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

/**
 * A subject a RULESET judges — the same facts, plus whether verification has
 * cleared.
 *
 * The raw timestamp rather than a boolean, and rather than the caller deciding:
 * `platform` observes `participations.verified_at`, `compliance` decides what it
 * means. Same split as a grant's `grounds`. It is nullable for the reason the
 * two fields above are — "has not happened" is a representable state, not an
 * omission.
 *
 * SEPARATE FROM THE GRANT SUBJECT DELIBERATELY. Both branches of the request
 * union used to share one schema, so adding a required field here would have
 * broken every existing grant call site — and making it optional instead would
 * have let a caller omit the fact and get an unverified-passes-silently verdict.
 * Splitting keeps it required exactly where it is judged.
 */
export interface RulesetJudgedSubject extends EvaluationSubject {
  verifiedAt: Date | null;
}

export interface EvaluationRequest {
  action: RulesetJudgedAction;
  subject: RulesetJudgedSubject;
  /** Omitted for actions that are not about an amount, e.g. VIEW_OFFERING. */
  amount?: Money;
  /** The PINNED definition and the version that names it (ADR-0016). */
  definition: RulesetDefinition;
  rulesetVersion: string;
}

/**
 * A grant, judged against platform gating rules.
 *
 * A DISCRIMINATED UNION with `EvaluationRequest`, not one type with optional
 * fields — so the compiler refuses a grant carrying a `rulesetVersion` and
 * refuses a ruleset-judged action without one. That is the same constraint the
 * database CHECK enforces at rest, stated at the seam where it can be caught
 * before a row is ever written.
 */
export interface GrantEvaluationRequest {
  action: GrantAction;
  subject: EvaluationSubject;
  /**
   * The facts `platform` observed. `compliance` decides what they mean — today
   * "any ground withholds the grant", which is a platform gating rule and may
   * grow more nuanced without any caller changing.
   */
  grounds?: readonly GrantReasonCode[];
}

export type AnyEvaluationRequest = EvaluationRequest | GrantEvaluationRequest;

/**
 * The pure result. `Verdict` is the PERSISTED form and carries a `verdictId`;
 * this one deliberately does not, because nothing here writes a row. Two names
 * for two things — a pure function returning something called a Verdict would
 * imply an audit record that does not exist yet (step 5 persists it).
 */
export interface EvaluationResult {
  allowed: boolean;
  reasons: ReasonCode[];
  /**
   * NULL for a grant, and that is the point: a grant is judged by platform
   * gating rules, not by a tenant's compiled ruleset, so there is no version to
   * pin. The database enforces the same biconditional on the stored row.
   */
  rulesetVersion: string | null;
}

const subjectSchema = z.object({
  investorCategory: z.string().nullable(),
  jurisdiction: z.string().nullable(),
});

/** The grant subject plus the verification fact. Required, never optional. */
const rulesetJudgedSubjectSchema = subjectSchema.extend({
  verifiedAt: z.date().nullable(),
});

const rulesetJudgedSchema = z.object({
  action: z.enum(RULESET_JUDGED_ACTIONS),
  subject: rulesetJudgedSubjectSchema,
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
 * `.strict()` so a grant carrying a `rulesetVersion` is REFUSED rather than
 * quietly ignored. Without it the extra key would be stripped, the verdict would
 * be written with a null version, and the caller's mistaken belief that they had
 * pinned something would survive unchallenged all the way into the audit trail.
 */
const grantSchema = z
  .object({
    action: z.enum(GRANT_ACTIONS),
    subject: subjectSchema,
    grounds: z.array(z.enum(GRANT_REASON_CODES)).default([]),
  })
  .strict();

const evaluateSchema = z.discriminatedUnion("action", [rulesetJudgedSchema, grantSchema]);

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
  /* --- grants: judged by platform gating rules, never by a ruleset ----- */
  // Narrowed on the whole request rather than on `action` alone, so `isGrantAction`
  // stays the one structural test — the same prefix the database CHECK keys on.
  const isGrant = (
    value: z.infer<typeof evaluateSchema>,
  ): value is z.infer<typeof grantSchema> => isGrantAction(value.action);

  if (isGrant(parsed.data)) {
    const grounds = new Set<ReasonCode>(parsed.data.grounds);
    return {
      allowed: grounds.size === 0,
      // Filtered through the same declared order as every other verdict, so a
      // grant refusal reports its reasons as deterministically as a ruleset one.
      reasons: REASON_ORDER.filter((code) => grounds.has(code)),
      rulesetVersion: null,
    };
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

  /* --- verification --------------------------------------------------- */
  if (subject.verifiedAt === null) {
    // Defence in depth on the read path, and the gate itself on the invest
    // path. Step 4's policy already refuses an unverified reader at the
    // database, so this rarely fires there — but "the policy will catch it" is
    // a claim about a different layer, and step 6 has no policy between an
    // investor and an order.
    found.add("SUBJECT_NOT_VERIFIED");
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

/* ------------------------------------------------------------------ */
/* Verification seam — the platform orchestrates, it does not verify   */
/* ------------------------------------------------------------------ */

/**
 * A CDD case for one person at one operator.
 *
 * VENDOR-NEUTRAL BY CONSTRUCTION (B6, invariant 8). No name of any candidate
 * provider appears in this module or anywhere in `src`, and the contract below
 * is OURS: `start`, `decide`, and a reference we hash. A vendor adapter maps its
 * own shapes onto this, which is what makes swapping one a provider change
 * rather than an interface change (the ADR-0008 seam precedent).
 *
 * WHAT IS DELIBERATELY ABSENT is as load-bearing as what is here: no identity
 * documents, no images, no dates of birth, no addresses. Documents and media
 * stay with the vendor, always (ADR-0009). A `provider_ref` is a pointer, and a
 * pointer is not personal data in the sense that matters for retention.
 */
export interface VerificationCase {
  id: string;
  tenantId: string;
  userId: string;
  status: "open" | "approved" | "rejected";
  jurisdiction: string | null;
  decidedAt: Date | null;
}

/** SHA-256 hex of a provider reference. The raw value is never stored. */
function hashProviderRef(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

/** Validates at the module boundary, reporting every issue rather than the first. */
function parseCompliance<T extends z.ZodTypeAny>(schema: T, request: unknown): z.infer<T> {
  const parsed = schema.safeParse(request);
  if (!parsed.success) {
    throw new InvalidRulesetError(
      parsed.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; "),
    );
  }
  return parsed.data;
}

const startVerificationSchema = z.object({
  tenantId: z.string().uuid(),
  userId: z.string().uuid(),
  /**
   * The vendor's case reference. In the stub the caller mints one; with a real
   * provider it is whatever came back from `create case`. Opaque to us either
   * way — we hash it and never interpret it.
   */
  providerRef: z.string().min(1).max(200),
});

export interface StartVerificationResult {
  caseId: string;
  /** True when an existing OPEN case was returned rather than a new one opened. */
  existing: boolean;
}

export interface StartedVerification extends StartVerificationResult {
  /**
   * The raw reference, returned ONCE and only when a case was newly opened.
   *
   * Only a hash is stored, so this is the single opportunity to hold it — the
   * same shape as the invitation link, and for the same reason. `null` for an
   * existing case is not an oversight: the value is genuinely unrecoverable, and
   * returning something that looked like it would be a lie.
   *
   * With a real provider this is the vendor's own case reference and the
   * platform never needs it again. With the stub it is what drives the simulated
   * webhook, which is why the demo surfaces it.
   */
  providerRef: string | null;
}

/**
 * Opens a case, or returns the open one this operator already has.
 *
 * GET-OR-CREATE against the partial unique, not "create and hope". B8 says one
 * open case per `(tenant, user)` serves all of that tenant's venues, so an
 * investor who starts verification from a second venue must land on the case
 * they already have — pressing the button twice is not two investigations.
 *
 * The race is settled by the database rather than by checking first: two
 * concurrent starts both attempt the insert, one loses on the partial unique,
 * and the loser reads back the winner's row. A check-then-insert would leave a
 * window where both see nothing and both insert.
 */
export async function startVerification(request: unknown): Promise<StartVerificationResult> {
  const input = parseCompliance(startVerificationSchema, request);

  return withTenant(input.tenantId, async (tx) => {
    const inserted = await tx
      .insert(kycCases)
      .values({
        tenantId: input.tenantId,
        userId: input.userId,
        providerRefHash: hashProviderRef(input.providerRef),
      })
      .onConflictDoNothing()
      .returning({ id: kycCases.id });

    const row = inserted[0];
    if (row) return { caseId: row.id, existing: false };

    const open = await tx
      .select({ id: kycCases.id })
      .from(kycCases)
      .where(and(eq(kycCases.userId, input.userId), eq(kycCases.status, "open")))
      .limit(1);

    const found = open[0];
    if (!found) {
      throw new InvalidRulesetError("verification case could not be opened or read back");
    }
    return { caseId: found.id, existing: true };
  });
}

/**
 * The case a provider reference names, read with NO tenant context.
 *
 * This is the webhook's only way in, and it is deliberately the narrowest one:
 * holding a reference admits its one row and nothing else. The row names the
 * tenant, and the caller opens tenant context from there.
 */
export async function readCaseByProviderRef(providerRef: string): Promise<VerificationCase | null> {
  if (typeof providerRef !== "string" || providerRef.length === 0) return null;

  const rows = await withProviderRef(hashProviderRef(providerRef), (tx) =>
    tx
      .select({
        id: kycCases.id,
        tenantId: kycCases.tenantId,
        userId: kycCases.userId,
        status: kycCases.status,
        jurisdiction: kycCases.jurisdiction,
        decidedAt: kycCases.decidedAt,
      })
      .from(kycCases)
      .limit(1),
  );
  return rows[0] ?? null;
}

/**
 * The operator's most recent approved case for this person, if any.
 *
 * ORDERED DETERMINISTICALLY rather than relying on there being at most one. The
 * partial unique bounds the OPEN set, not the closed one, so approvals
 * accumulate as history — and a read that would return an arbitrary row when
 * history grows is a read that works until it quietly does not.
 */
export async function readApprovedCase(
  tenantId: string,
  userId: string,
): Promise<{ jurisdiction: string | null; decidedAt: Date | null } | null> {
  const rows = await withTenant(tenantId, (tx) =>
    tx
      .select({ jurisdiction: kycCases.jurisdiction, decidedAt: kycCases.decidedAt })
      .from(kycCases)
      .where(and(eq(kycCases.userId, userId), eq(kycCases.status, "approved")))
      .orderBy(desc(kycCases.decidedAt), desc(kycCases.id))
      .limit(1),
  );
  return rows[0] ?? null;
}

/**
 * The status of this person's most relevant case at one operator, or null.
 *
 * READ UNDER `withUser` ALONE — no tenant context. `kyc_cases_self_read` admits
 * exactly this user's rows, which is the narrowest door that answers "have I
 * started verification?", and the only one an investor can open: they have no
 * tenant, so `withTenant` here would mean the server asserting an authority the
 * caller does not have.
 *
 * `tenantId` filters IN the query rather than through a policy, deliberately.
 * The policy is what makes the read safe; this is what makes it correct — a
 * person verified at operator X must not read as verified at operator Y (B8's
 * cross-tenant half).
 *
 * An OPEN case wins over a decided one: if this person has re-started after a
 * rejection, "in progress" is the true answer.
 */
export async function readCaseStatusForUser(
  tenantId: string,
  userId: string,
): Promise<"open" | "approved" | "rejected" | null> {
  const rows = await withUser(userId, (tx) =>
    tx
      .select({ status: kycCases.status, decidedAt: kycCases.decidedAt })
      .from(kycCases)
      .where(and(eq(kycCases.userId, userId), eq(kycCases.tenantId, tenantId)))
      .orderBy(desc(kycCases.decidedAt), desc(kycCases.id)),
  );
  if (rows.length === 0) return null;
  if (rows.some((r) => r.status === "open")) return "open";
  return rows[0]?.status ?? null;
}

export interface DecidedCase {
  /** False when the case was ALREADY decided and this call changed nothing. */
  transitioned: boolean;
  /**
   * What the case is decided as — the SETTLED truth, not what the caller
   * delivered. On a redelivery those can differ, and everything downstream of a
   * decision must key on this one: a caller acting on the delivered value would
   * grant standing on a case that was refused.
   */
  status: "open" | "approved" | "rejected";
  decidedAt: Date;
  jurisdiction: string | null;
}

const decideCaseSchema = z.object({
  tenantId: z.string().uuid(),
  caseId: z.string().uuid(),
  outcome: z.enum(["approved", "rejected"]),
  /** Present on approval; the jurisdiction the provider asserted. */
  jurisdiction: jurisdictionField().optional(),
});

/**
 * Records the provider's decision on a case.
 *
 * Only an OPEN case transitions. A redelivered webhook finds the case already
 * decided and changes nothing, which is what makes the whole outcome path
 * idempotent without a dedupe table.
 */
export async function decideCase(request: unknown): Promise<DecidedCase> {
  const input = parseCompliance(decideCaseSchema, request);
  const decidedAt = new Date();

  return withTenant(input.tenantId, async (tx) => {
    const updated = await tx
      .update(kycCases)
      .set({
        status: input.outcome,
        decidedAt,
        jurisdiction: input.jurisdiction ?? null,
      })
      .where(and(eq(kycCases.id, input.caseId), eq(kycCases.status, "open")))
      .returning({
        status: kycCases.status,
        decidedAt: kycCases.decidedAt,
        jurisdiction: kycCases.jurisdiction,
      });

    const row = updated[0];
    if (row) {
      return {
        transitioned: true,
        status: row.status,
        decidedAt: row.decidedAt ?? decidedAt,
        jurisdiction: row.jurisdiction,
      };
    }

    // Already decided. Report what it was decided AS — which this used to
    // promise in a comment and not deliver, returning everything except the
    // status. A caller that cannot see the settled outcome has nothing to act
    // on but the one it was handed, which is exactly the value a redelivery may
    // be wrong about.
    const settled = await tx
      .select({
        status: kycCases.status,
        decidedAt: kycCases.decidedAt,
        jurisdiction: kycCases.jurisdiction,
      })
      .from(kycCases)
      .where(eq(kycCases.id, input.caseId))
      .limit(1);

    const found = settled[0];
    if (!found) throw new InvalidRulesetError("no such verification case for this tenant");
    return {
      transitioned: false,
      status: found.status,
      decidedAt: found.decidedAt ?? decidedAt,
      jurisdiction: found.jurisdiction,
    };
  });
}

/* ------------------------------------------------------------------ */
/* Verdict persistence — the audit trail (ADR-0005)                    */
/* ------------------------------------------------------------------ */

export interface RecordVerdictRequest {
  tenantId: string;
  /**
   * The user the decision is about — NULL exactly for `REFUSE_SETTLEMENT`.
   *
   * That one letter judges a settlement rather than a person, so it names
   * nobody; every other action still requires a subject, and the database
   * biconditional refuses both mistakes rather than only the missing one.
   */
  subjectId: string | null;
  action: Action;
  allowed: boolean;
  reasons: readonly string[];
  /**
   * NULL exactly for the versionless family — the grants and
   * `REFUSE_SETTLEMENT`. The database enforces the biconditional.
   */
  rulesetVersion: string | null;
  /** Full input snapshot, so the decision is replayable. */
  context: Record<string, unknown>;
  /**
   * Idempotency key, unique per tenant. A redelivered webhook must leave ONE
   * verdict. Strongly recommended for anything a caller might retry.
   */
  reference?: string;
}

export interface RecordVerdictResult {
  verdictId: string;
  deduplicated: boolean;
}

const recordVerdictSchema = z
  .object({
    tenantId: z.string().uuid(),
    // NULLABLE FOR ONE LETTER ONLY — ruling 31, and the refinement below is
    // what keeps that "one letter only" rather than "sometimes optional".
    subjectId: z.string().uuid().nullable(),
    action: z.enum([...RULESET_JUDGED_ACTIONS, ...GRANT_ACTIONS, ...SETTLEMENT_ACTIONS, ...DECIDED_ACTIONS]),
    allowed: z.boolean(),
    reasons: z.array(z.string()),
    rulesetVersion: z.string().min(1).nullable(),
    context: z.record(z.unknown()),
    reference: z.string().min(1).max(200).optional(),
  })
  // THE SAME THREE RULES THE DATABASE ENFORCES, said here so a caller gets a
  // typed refusal instead of a constraint violation surfacing as a 500. The
  // database remains the authority — this is a nearer error, never the guard.
  .refine((v) => (v.action === "REFUSE_SETTLEMENT") === (v.subjectId === null), {
    message: "REFUSE_SETTLEMENT names no subject, and every other action must",
    path: ["subjectId"],
  })
  .refine((v) => isUnjudgedAction(v.action) === (v.rulesetVersion === null), {
    message: "a ruleset version is carried by exactly the ruleset-judged actions",
    path: ["rulesetVersion"],
  })
  .refine((v) => v.action !== "REFUSE_SETTLEMENT" || v.allowed === false, {
    message: "a refusal that allows is not a verdict",
    path: ["allowed"],
  });

/**
 * Appends a verdict. INSERT-only by grant; a correction is a new row.
 *
 * IT OPENS ITS OWN TRANSACTION, exactly as `recordEvent` does, and for the same
 * reason: `verdicts` is this module's table, and a caller in `platform` cannot
 * write it without either reading another module's table (iron rule 5) or
 * sharing a live handle across a boundary that becomes a gRPC call at
 * extraction (modules/README rule 3). ADR-0016 decision 4 made exactly this
 * trade already, and rejected the literal same-transaction check for it.
 *
 * SO THE ORDER IS THE SAFETY PROPERTY, and callers must keep it: **record the
 * verdict BEFORE performing the grant.** Two commits cannot be made atomic
 * across a module boundary, but they can be arranged so the survivable failure
 * is the one that happens. A crash between them then leaves a verdict with no
 * grant — an judgment that was reached and not acted on, which is inert and
 * self-evidently so — rather than a grant with no verdict, which is standing
 * nobody can account for. `reference` makes the retry idempotent.
 *
 * The biconditional on `ruleset_version` is enforced in SQL, not here: a CHECK
 * cannot be bypassed by a caller that constructs the row a different way.
 */
export async function recordVerdict(request: RecordVerdictRequest): Promise<RecordVerdictResult> {
  const parsed = recordVerdictSchema.safeParse(request);
  if (!parsed.success) {
    throw new InvalidRulesetError(
      parsed.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; "),
    );
  }
  const input = parsed.data;

  return withTenant(input.tenantId, async (tx) => {
    const inserted = await tx
      .insert(verdicts)
      .values({
        tenantId: input.tenantId,
        subjectId: input.subjectId,
        action: input.action,
        allowed: input.allowed,
        reasons: [...input.reasons],
        rulesetVersion: input.rulesetVersion,
        context: input.context,
        reference: input.reference ?? null,
      })
      .onConflictDoNothing({ target: [verdicts.tenantId, verdicts.reference] })
      .returning({ id: verdicts.id });

    const row = inserted[0];
    if (row) return { verdictId: row.id, deduplicated: false };

    if (!input.reference) {
      throw new InvalidRulesetError("insert appended no verdict and no reference was supplied");
    }

    const existing = await tx
      .select({ id: verdicts.id })
      .from(verdicts)
      .where(and(eq(verdicts.tenantId, input.tenantId), eq(verdicts.reference, input.reference)))
      .limit(1);

    const found = existing[0];
    if (!found) throw new InvalidRulesetError("conflicting verdict could not be read back");
    return { verdictId: found.id, deduplicated: true };
  });
}

export interface VerdictView {
  id: string;
  action: string;
  allowed: boolean;
  reasons: string[];
  rulesetVersion: string | null;
  reference: string | null;
  createdAt: Date;
}

/**
 * One verdict, for the operator's evidence screen (SPEC-0003 step 6).
 *
 * READ-ONLY, and under tenant context — so it can only ever return a verdict
 * belonging to the tenant asking. There is deliberately no participant-facing
 * counterpart: reason codes are the OPERATOR's evidence, not the investor's
 * notification, and an investor who could read the grounds could learn why an
 * offering was withheld, which is ADR-0013's doctrine failing from the other
 * side.
 *
 * `context` is NOT returned. It is the replay input and can hold whatever a
 * future subject carries; a screen that renders it would be a screen that shows
 * whatever gets added to it next, which is not a decision this function should
 * make on a page's behalf.
 */
/**
 * WHICH OF THESE REFERENCES ALREADY HAVE A VERDICT — ruling 31's display half.
 *
 * A caller that authored verdicts under known references needs to know which
 * ones landed, without holding their ids. `verdicts_tenant_reference_key` makes
 * a reference unique per tenant, so this is a set membership question and is
 * answered as one: the references present, nothing more.
 *
 * Deliberately returns REFERENCES rather than rows. The caller asking this is
 * asking "did I already record that?", and handing back grounds and outcomes
 * would let a display surface start rendering judgment detail it has no
 * business showing — `platform` composes this into "recorded" and stops.
 *
 * An empty input short-circuits rather than issuing `in ()`.
 */
export async function verdictReferencesPresent(
  tenantId: string,
  references: readonly string[],
): Promise<Set<string>> {
  if (references.length === 0) return new Set();
  return withTenant(tenantId, async (tx) => {
    const rows = await tx
      .select({ reference: verdicts.reference })
      .from(verdicts)
      .where(and(eq(verdicts.tenantId, tenantId), inArray(verdicts.reference, [...references])));
    const present = new Set<string>();
    for (const row of rows) if (row.reference) present.add(row.reference);
    return present;
  });
}

/**
 * THE VERDICTS RECORDED UNDER THESE REFERENCES, by reference — SPEC-0005 C2.
 *
 * The Mediate tab's question about each settlement is "what has been decided
 * about it?", and the answer is a verdict recorded under the settlement's own
 * reference — `settlement.judged:<id>` for ours, `settlement.refused:<id>` for a
 * stranger's — whether or not the mediate runner has linked it yet. A refusal
 * recorded and not yet linked is still the refusal; read by the linked id
 * alone, it would read as nothing decided (the pair the tab's test plants).
 *
 * READ-ONLY and under tenant context, like `readVerdict`, and for the same
 * surface: the operator's people. `context` is not returned, for
 * `readVerdict`'s reason. `verdicts_tenant_reference_key` makes a reference
 * unique per tenant, so the map has at most one verdict per reference. An
 * empty input short-circuits rather than issuing `in ()`.
 */
export async function readVerdictsByReference(
  tenantId: string,
  references: readonly string[],
): Promise<Map<string, VerdictView>> {
  if (references.length === 0) return new Map();
  return withTenant(tenantId, async (tx) => {
    const rows = await tx
      .select({
        id: verdicts.id,
        action: verdicts.action,
        allowed: verdicts.allowed,
        reasons: verdicts.reasons,
        rulesetVersion: verdicts.rulesetVersion,
        reference: verdicts.reference,
        createdAt: verdicts.createdAt,
      })
      .from(verdicts)
      .where(and(eq(verdicts.tenantId, tenantId), inArray(verdicts.reference, [...references])));
    const byReference = new Map<string, VerdictView>();
    for (const row of rows) if (row.reference) byReference.set(row.reference, { ...row, reasons: [...row.reasons] });
    return byReference;
  });
}

export async function readVerdict(tenantId: string, verdictId: string): Promise<VerdictView | null> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx
      .select({
        id: verdicts.id,
        action: verdicts.action,
        allowed: verdicts.allowed,
        reasons: verdicts.reasons,
        rulesetVersion: verdicts.rulesetVersion,
        reference: verdicts.reference,
        createdAt: verdicts.createdAt,
      })
      .from(verdicts)
      .where(and(eq(verdicts.tenantId, tenantId), eq(verdicts.id, verdictId)))
      .limit(1);

    const row = rows[0];
    if (!row) return null;
    return { ...row, reasons: [...row.reasons] };
  });
}
