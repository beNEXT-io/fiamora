import { redirect } from "next/navigation";
import { logDriverError } from "@/app/_lib/log";
import { getSession } from "@/auth";
import {
  type ActiveRuleset,
  CurrencyMismatchError,
  type MoneyLimit,
  InvalidRulesetError,
  activateRuleset,
  compileRuleset,
} from "@/modules/compliance";
import {
  CurrencyNotOfferableError,
  InvalidAmountError,
  currencyLabel,
  formatMoney,
  minorUnitExponent,
  moneyFromMinorUnits,
  parseMoney,
  toDecimalString,
} from "@/modules/ledger";
import { getTenantForUser } from "@/modules/platform";
import {
  Banner,
  type BannerCode,
  Section,
  bannerFor,
  emptyClass,
  inputClass,
  labelClass,
  submitClass,
} from "./shared";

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

const JURISDICTIONS = [
  { code: "GB", label: "United Kingdom" },
  { code: "IE", label: "Ireland" },
  { code: "FR", label: "France" },
  { code: "DE", label: "Germany" },
] as const;

const CATEGORIES = [
  { value: "retail", label: "Retail" },
  { value: "professional", label: "Professional" },
  { value: "elective_professional", label: "Elective professional" },
] as const;

/**
 * Eligibility as data, compiled to an immutable version (SPEC-0002 B5/B6).
 *
 * Compiling and activating are one submission here because that is the demo's
 * gesture, but they remain two module calls: activation changes who may invest,
 * and beat 5's live flip is a deliberate act on a named version. The version
 * string is shown because it is what a regulator reads off a verdict years
 * later.
 */
export function RulesetSection({
  active,
  msg,
}: {
  active: ActiveRuleset | null;
  msg: BannerCode | undefined;
}) {
  async function compileAndActivate(formData: FormData) {
    "use server";

    const actor = await getSession();
    if (!actor) redirect("/sign-in");
    const owned = await getTenantForUser(actor.userId);
    if (!owned) redirect("/signed-in/issuance?msg=no_tenant");

    // Checkbox groups arrive as repeated fields; getAll is the whole reason the
    // form works without JavaScript.
    const jurisdictions = formData.getAll("allowedJurisdictions").map(String);
    const categories = formData.getAll("investorCategories").map(String);

    // Two calls, two try blocks. They were one, and the fallback log said
    // "compileRuleset failed" for either — so an activation failure was
    // reported as a compilation failure, sending anyone reading the log to the
    // wrong function.
    let version;
    try {
      const compiled = await compileRuleset({
        tenantId: owned.id,
        actorUserId: actor.userId,
        allowedJurisdictions: jurisdictions,
        investorCategories: categories,
        // Pounds in, minor units stored — the same rule as an offering price.
        minInvestment: { minor: poundsToMinor(formData.get("minInvestment")), currency: LIMIT_CURRENCY },
        maxInvestment: { minor: poundsToMinor(formData.get("maxInvestment")), currency: LIMIT_CURRENCY },
      });
      version = compiled.version;
    } catch (cause) {
      if (cause instanceof CurrencyMismatchError || cause instanceof CurrencyNotOfferableError) {
        redirect("/signed-in/issuance?msg=ruleset_currency");
      }
      if (cause instanceof InvalidRulesetError || cause instanceof InvalidAmountError) {
        redirect("/signed-in/issuance?msg=ruleset_invalid");
      }
      logDriverError("compliance", "compileRuleset", cause);
      redirect("/signed-in/issuance?msg=failed");
    }

    try {
      await activateRuleset({ tenantId: owned.id, actorUserId: actor.userId, version });
    } catch (cause) {
      if (cause instanceof InvalidRulesetError) redirect("/signed-in/issuance?msg=ruleset_invalid");
      logDriverError("compliance", "activateRuleset", cause);
      redirect("/signed-in/issuance?msg=failed");
    }

    redirect("/signed-in/issuance?msg=ruleset_activated");
  }

  return (
    <Section
      title="Eligibility ruleset"
      hint="Who may invest, and how much. Compiled to a version that anything published from here is judged against."
    >
      <Banner code={bannerFor(msg, "ruleset_")} />

      {active ? (
        <div className="flex flex-col gap-2 rounded border border-neutral-300 p-3 text-sm">
          <div className="flex items-baseline gap-3">
            <span className="rounded bg-neutral-900 px-2 py-0.5 text-xs text-white">ACTIVE</span>
            <span className="font-mono text-xs">{active.version}</span>
          </div>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs text-neutral-600">
            <dt>Jurisdictions</dt>
            <dd className="font-mono">{active.definition.allowedJurisdictions.join(", ")}</dd>
            <dt>Categories</dt>
            <dd>{active.definition.investorCategories.map((c) => c.replace("_", " ")).join(", ")}</dd>
            <dt>Investment</dt>
            <dd>
              {/* The definition is jsonb, so its currency is a bare string until
                  moneyFromMinorUnits validates it. */}
              {formatMoney(
                moneyFromMinorUnits(
                  BigInt(active.definition.minInvestment.minor),
                  active.definition.minInvestment.currency,
                ),
              )}{" "}
              &ndash;{" "}
              {formatMoney(
                moneyFromMinorUnits(
                  BigInt(active.definition.maxInvestment.minor),
                  active.definition.maxInvestment.currency,
                ),
              )}
            </dd>
          </dl>
        </div>
      ) : (
        <p className={emptyClass}>None active. Nothing can be published until one is.</p>
      )}

      <form action={compileAndActivate} className="flex flex-col gap-3">
        <fieldset className="flex flex-col gap-2">
          <legend className={labelClass}>Allowed jurisdictions</legend>
          {JURISDICTIONS.map((j) => (
            <label key={j.code} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="allowedJurisdictions"
                value={j.code}
                defaultChecked={
                  active ? active.definition.allowedJurisdictions.includes(j.code) : j.code === "GB"
                }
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
                defaultChecked={
                  active
                    ? active.definition.investorCategories.includes(c.value)
                    : c.value === "professional"
                }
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
          defaultValue={limitAsPounds(active?.definition.minInvestment, "500.00")}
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
          defaultValue={limitAsPounds(active?.definition.maxInvestment, "100000.00")}
          className={`${inputClass} font-mono`}
        />

        <button type="submit" className={submitClass}>
          Compile and activate
        </button>
      </form>
    </Section>
  );
}

/**
 * A stored limit as pounds, for pre-filling the form — `toDecimalString`'s
 * documented second job.
 *
 * The form used to be hardcoded to 500.00/100000.00 with GB and professional
 * ticked, ignoring the ruleset it renders directly above. Found by review:
 * because every submit compiles AND activates, an issuer who reopened this page
 * to add one jurisdiction would silently reset the investment limits and drop
 * the others — changing who may invest, under a banner reading "Ruleset
 * activated". The form now starts from what is in force, so a submit changes
 * only what was edited.
 */
function limitAsPounds(limit: MoneyLimit | undefined, fallback: string): string {
  if (!limit) return fallback;
  return toDecimalString(moneyFromMinorUnits(BigInt(limit.minor), limit.currency));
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
