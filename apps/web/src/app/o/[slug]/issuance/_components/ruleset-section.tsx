import { redirect } from "next/navigation";
import { humanise } from "@/app/_lib/humanise";
import { logDriverError } from "@/app/_lib/log";
import { getSession } from "@/auth";
import {
  CurrencyMismatchError,
  DEFAULT_INVESTOR_CATEGORY,
  INVESTOR_CATEGORIES,
  InvalidRulesetError,
  type RulesetSummary,
  UnknownRulesetError,
  archiveRuleset,
  compileRuleset,
  unarchiveRuleset,
} from "@/modules/compliance";
import {
  CurrencyNotOfferableError,
  InvalidAmountError,
  currencyLabel,
  formatMoney,
  minorUnitExponent,
  moneyFromMinorUnits,
  parseMoney,
} from "@/modules/ledger";
import {
  Banner,
  type BannerCode,
  Section,
  bannerFor,
  emptyClass,
  inputClass,
  labelClass,
  submitClass,
} from "../../../_components/shared";
import { issuanceAt, issuanceRefused, operatorFrom } from "../../../_components/operator-form";

/** Limits are GBP because that is what the platform settles; named once so it
 *  reads as a default rather than an assumption (ADR-0011). */
const LIMIT_CURRENCY = "GBP";

/**
 * The browser-side hint, built from the registry's exponent rather than from a
 * literal 2 — the same rule the server side follows. A hint only: `parseMoney`
 * is what actually decides.
 */
const poundsPattern = `[0-9]+(\\.[0-9]{1,${minorUnitExponent(LIMIT_CURRENCY)}})?`;

/** The glyph beside a money field, from the registry rather than typed into
 *  JSX — the same reason the exponent above is looked up. A hardcoded "£"
 *  survives a currency change silently; this does not. */
const LIMIT_SYMBOL = currencyLabel(LIMIT_CURRENCY);

/**
 * The creator form's canvas — constants, not a seed from any stored version.
 *
 * `limitAsPounds` stood here and read the active ruleset's limits into the
 * fields. That was correct while this was an editor: a form that edits state
 * must show the state it edits, or a submit discards what it did not display.
 * It is wrong now that compiling mints a version rather than replacing one —
 * seeding from "the most recent" would be the ambient default ADR-0016 exists
 * to remove, reappearing one screen to the left.
 *
 * Written as pounds because that is what the field takes; `parseMoney` is what
 * turns them into minor units, and these strings go through it like any other
 * input rather than being trusted for having been written here.
 */
const DEFAULT_MIN = "500.00";
const DEFAULT_MAX = "100000.00";

const JURISDICTIONS = [
  { code: "GB", label: "United Kingdom" },
  { code: "IE", label: "Ireland" },
  { code: "FR", label: "France" },
  { code: "DE", label: "Germany" },
] as const;

/**
 * Derived from `compliance`'s vocabulary, never restated.
 *
 * This list used to be written out here with its own labels — a second copy of
 * a set that only `compliance` can meaningfully own, since a category a ruleset
 * cannot name is one no investor can be admitted under. Adding a category then
 * meant remembering this file, and forgetting it would ship a value no operator
 * could tick.
 *
 * Labels are generated rather than mapped, so there is no object literal here
 * holding the values as keys either: `investor-categories.test.ts` asserts the
 * category strings appear ONLY in `compliance`, and a label map would defeat
 * that while looking like it had solved the problem. The same derivation
 * already renders stored definitions further down this file.
 */
const CATEGORIES = INVESTOR_CATEGORIES.map((value) => ({
  value,
  label: humanise(value),
}));

/**
 * The ruleset LIBRARY (ADR-0016).
 *
 * A tenant accumulates compiled versions; none is "in force". Publishing an
 * offering selects one explicitly, because eligibility attaches to the
 * distribution event — the same instrument legitimately runs concurrent tranches
 * under different investor classes, and "whatever is active" cannot express two
 * answers at once.
 *
 * This screen used to show a single ACTIVE card and its form both compiled AND
 * activated. Both are gone: compiling adds to the library, and choosing happens
 * where the choice belongs.
 *
 * WHY THE FORM SEEDS FROM CONSTANTS. It used to pre-fill from the active
 * ruleset, which was right for what it then was — an editor, and an editor form
 * seeds from the state it edits, or a submit silently discards what it did not
 * show. It is now a CREATOR: every submit mints or matches a version rather than
 * replacing one. A creator form seeds from a constant, conservative canvas,
 * because seeding it from "the most recent version" would reintroduce exactly
 * the ambient default ADR-0016 removes, on the same field.
 *
 * Professional-only and a single jurisdiction are deliberate as that canvas:
 * compliance defaults fail restrictive. A form that opens with retail ticked
 * invites a wider policy than anyone chose.
 *
 * Copying an existing version's values into a fresh form is a real convenience
 * and is deferred, not dismissed — see ADR-0016's library-management entry for
 * the no-JavaScript shape it takes.
 */
export function RulesetSection({
  rulesets,
  msg,
  slug,
}: {
  rulesets: RulesetSummary[];
  msg: BannerCode | undefined;
  /** The operator this page is for: rendered into every form's hidden field, and read back by each action from the form — never from this prop, which would bind the action (desk chore 1). */
  slug: string;
}) {
  async function compile(formData: FormData) {
    "use server";

    const actor = await getSession();
    if (!actor) redirect("/sign-in");
    const { desk, slug } = await operatorFrom(formData, actor.userId, issuanceRefused);

    // Checkbox groups arrive as repeated fields; getAll is the whole reason the
    // form works without JavaScript.
    const jurisdictions = formData.getAll("allowedJurisdictions").map(String);
    const categories = formData.getAll("investorCategories").map(String);
    const label = String(formData.get("label") ?? "").trim();

    let created: boolean;
    try {
      const compiled = await compileRuleset({
        tenantId: desk.tenantId,
        actorUserId: actor.userId,
        allowedJurisdictions: jurisdictions,
        investorCategories: categories,
        // Pounds in, minor units stored — the same rule as an offering price.
        minInvestment: { minor: poundsToMinor(formData.get("minInvestment")), currency: LIMIT_CURRENCY },
        maxInvestment: { minor: poundsToMinor(formData.get("maxInvestment")), currency: LIMIT_CURRENCY },
        // Omitted rather than sent empty: the schema takes an optional label,
        // and "" is not a name.
        ...(label ? { label } : {}),
      });
      created = compiled.created;
    } catch (cause) {
      if (cause instanceof CurrencyMismatchError || cause instanceof CurrencyNotOfferableError) {
        redirect(`${issuanceAt(slug)}?msg=ruleset_currency`);
      }
      if (cause instanceof InvalidRulesetError || cause instanceof InvalidAmountError) {
        redirect(`${issuanceAt(slug)}?msg=ruleset_invalid`);
      }
      logDriverError("compliance", "compileRuleset", cause);
      redirect(`${issuanceAt(slug)}?msg=failed`);
    }

    // Told apart, because they are different outcomes: a new version joined the
    // library, or these exact choices already had one. The second is not a
    // failure and must not read like an error, but a compile that silently
    // looked like a create would leave someone hunting for a version that was
    // never minted.
    redirect(`${issuanceAt(slug)}?msg=${created ? "ruleset_compiled" : "ruleset_exists"}`);
  }

  /**
   * Two actions, not one factory.
   *
   * `"use server"` has to be the first statement of a function Next can
   * identify statically. A factory returning a closure defeats that: the
   * directive sits inside a function that is *built* at render time, so Next
   * never registers it, and what reaches the form is an ordinary function.
   * React then refuses to serialise it — "Functions cannot be passed directly
   * to Client Components" — on every render.
   *
   * The page still returned 200 while doing it, which is how this shipped: the
   * render error is logged server-side and the response is whatever React had.
   * `pnpm smoke` now reads the server console for exactly this reason.
   *
   * The shared body lives in `shelve` below, which is a plain function and must
   * stay one — it is called BY these actions, never passed as one.
   */
  async function archive(formData: FormData) {
    "use server";
    await shelve(formData, archiveRuleset, "ruleset_archived", "archiveRuleset");
  }

  async function unarchive(formData: FormData) {
    "use server";
    await shelve(formData, unarchiveRuleset, "ruleset_unarchived", "unarchiveRuleset");
  }


  return (
    <Section
      title="Eligibility ruleset"
      hint="Who may invest, and how much. Compiled versions accumulate here; publishing an offering selects and pins one."
    >
      <Banner code={bannerFor(msg, "ruleset_")} />

      {rulesets.length > 0 ? (
        <ul className="flex flex-col gap-2 text-sm">
          {rulesets.map((ruleset) => (
            <li
              key={ruleset.version}
              className="flex flex-col gap-2 rounded border border-neutral-300 p-3"
            >
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                {/* Status first, because it is what decides whether this version
                    can be chosen — and an archived one has to read as shelved
                    rather than as deleted. */}
                <span
                  className={
                    ruleset.status === "available"
                      ? "rounded bg-neutral-900 px-2 py-0.5 text-xs text-white"
                      : "rounded border border-neutral-400 px-2 py-0.5 text-xs text-neutral-600"
                  }
                >
                  {ruleset.status.toUpperCase()}
                </span>
                {/* Label before version: choosing between "2026-08-17.1" and
                    "2026-08-17.2" is meaningless, while choosing between
                    "UK retail" and "Professional only" is a decision. The
                    version still shows, because it is what a regulator reads
                    off a verdict years later. */}
                <span className="flex-1 font-medium">{ruleset.label ?? "Unlabelled"}</span>
                <span className="font-mono text-xs text-neutral-600">{ruleset.version}</span>

                <form action={ruleset.status === "available" ? archive : unarchive}>
                  <input type="hidden" name="slug" value={slug} />
                  <input type="hidden" name="version" value={ruleset.version} />
                  <button type="submit" className="text-xs underline underline-offset-4">
                    {ruleset.status === "available" ? "Archive" : "Unarchive"}
                  </button>
                </form>
              </div>

              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs text-neutral-600">
                <dt>Jurisdictions</dt>
                <dd className="font-mono">{ruleset.definition.allowedJurisdictions.join(", ")}</dd>
                <dt>Categories</dt>
                <dd>
                  {ruleset.definition.investorCategories.map((c) => c.replace("_", " ")).join(", ")}
                </dd>
                <dt>Investment</dt>
                <dd>
                  {/* The definition is jsonb, so its currency is a bare string
                      until moneyFromMinorUnits validates it. */}
                  {formatMoney(
                    moneyFromMinorUnits(
                      BigInt(ruleset.definition.minInvestment.minor),
                      ruleset.definition.minInvestment.currency,
                    ),
                  )}{" "}
                  &ndash;{" "}
                  {formatMoney(
                    moneyFromMinorUnits(
                      BigInt(ruleset.definition.maxInvestment.minor),
                      ruleset.definition.maxInvestment.currency,
                    ),
                  )}
                </dd>
              </dl>
            </li>
          ))}
        </ul>
      ) : (
        <p className={emptyClass}>None yet. Publishing an offering needs one to pin.</p>
      )}

      <form action={compile} className="flex flex-col gap-3">
        <input type="hidden" name="slug" value={slug} />
        <label htmlFor="rulesetLabel" className={labelClass}>
          Label (optional)
        </label>
        <input
          id="rulesetLabel"
          name="label"
          maxLength={120}
          placeholder="UK retail · £500–£100k"
          className={inputClass}
        />
        <p className="-mt-1 text-xs text-neutral-500">
          What this policy is called when you pick it at publish. Not part of what makes two
          compilations the same — recompiling identical choices under a new label returns the
          existing version, keeping its first label.
        </p>

        <fieldset className="flex flex-col gap-2">
          <legend className={labelClass}>Allowed jurisdictions</legend>
          {JURISDICTIONS.map((j) => (
            <label key={j.code} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="allowedJurisdictions"
                value={j.code}
                defaultChecked={j.code === "GB"}
              />
              {j.label} <span className="font-mono text-xs text-neutral-500">{j.code}</span>
            </label>
          ))}
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className={labelClass}>Investor categories</legend>
          {CATEGORIES.map((c) => (
            <label key={c.value} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="investorCategories"
                value={c.value}
                defaultChecked={c.value === DEFAULT_INVESTOR_CATEGORY}
              />
              {c.label}
            </label>
          ))}
        </fieldset>

        <label htmlFor="minInvestment" className={labelClass}>
          Minimum investment ({LIMIT_SYMBOL})
        </label>
        <input
          id="minInvestment"
          name="minInvestment"
          required
          inputMode="decimal"
          pattern={poundsPattern}
          defaultValue={DEFAULT_MIN}
          className={`${inputClass} font-mono`}
        />

        <label htmlFor="maxInvestment" className={labelClass}>
          Maximum investment ({LIMIT_SYMBOL})
        </label>
        <input
          id="maxInvestment"
          name="maxInvestment"
          required
          inputMode="decimal"
          pattern={poundsPattern}
          defaultValue={DEFAULT_MAX}
          className={`${inputClass} font-mono`}
        />

        <button type="submit" className={submitClass}>
          Compile
        </button>
      </form>
    </Section>
  );
}

/**
 * What archive and unarchive both do, minus the one call that differs.
 *
 * A plain async function, NOT a server action: it carries no `"use server"`
 * and is never handed to a form. The two actions above call it. Keeping the
 * shared body out of the directive is what lets the directive stay first in a
 * function Next can register.
 *
 * `redirect` throws a control-flow signal that Next catches, so it works the
 * same from here as from the action itself.
 */
async function shelve(
  formData: FormData,
  move: typeof archiveRuleset,
  banner: string,
  operation: string,
): Promise<never> {
  const actor = await getSession();
  if (!actor) redirect("/sign-in");
  const { desk, slug } = await operatorFrom(formData, actor.userId, issuanceRefused);

  try {
    await move({
      tenantId: desk.tenantId,
      actorUserId: actor.userId,
      version: String(formData.get("version") ?? ""),
    });
  } catch (cause) {
    if (cause instanceof UnknownRulesetError) {
      redirect(`${issuanceAt(slug)}?msg=ruleset_unknown`);
    }
    if (cause instanceof InvalidRulesetError) redirect(`${issuanceAt(slug)}?msg=ruleset_invalid`);
    logDriverError("compliance", operation, cause);
    redirect(`${issuanceAt(slug)}?msg=failed`);
  }

  redirect(`${issuanceAt(slug)}?msg=${banner}`);
}

/**
 * Pounds as typed to the minor-unit string a ruleset definition carries.
 *
 * Delegates to `ledger.parseMoney` rather than re-deriving it. The first draft
 * of this function did re-derive it — a regex with `\d{1,2}` and a
 * `padEnd(2, "0")` — which is a second rounding policy outside `ledger` (iron
 * rule #1) and a hardcoded two decimal places (ADR-0011). The money-boundary
 * scan would have failed on it, which is what that scan is for.
 *
 * `InvalidAmountError` propagates to the caller's catch, where it becomes the
 * ruleset_invalid banner.
 */
function poundsToMinor(value: FormDataEntryValue | null): string {
  return parseMoney(String(value ?? ""), LIMIT_CURRENCY).amount.toString();
}
