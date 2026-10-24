import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { humanise } from "@/app/_lib/humanise";
import { getSession } from "@/auth";
import { DEFAULT_INVESTOR_CATEGORY, INVESTOR_CATEGORIES } from "@/modules/compliance";
import { currencyLabel, minorUnitExponent } from "@/modules/ledger";
import { ownsOrAdministers, readDeskOperator } from "@/modules/platform";
import { ClearFlash } from "../../../_components/clear-flash";
import { deskAt } from "../../../_components/offering-desk";
import { rulesetsPath } from "../../../_components/operator-form";
import { PageHeader } from "../../../_components/page-header";
import { LIMIT_CURRENCY } from "../../../_components/ruleset-limits";
import {
  Banner,
  bannerFor,
  cancelClass,
  inputClass,
  issuanceSearchParams,
  labelClass,
  submitClass,
} from "../../../_components/shared";
import { ISSUER_WORDS } from "../../../_components/words";
import { compileVersion } from "./actions";

/** The browser-side hint, built from the registry's exponent rather than a literal 2 — a hint only: `parseMoney` decides. */
const poundsPattern = `[0-9]+(\\.[0-9]{1,${minorUnitExponent(LIMIT_CURRENCY)}})?`;

/** The glyph beside a money field, from the registry rather than typed into JSX. */
const LIMIT_SYMBOL = currencyLabel(LIMIT_CURRENCY);

/**
 * The creator form's canvas — constants, not a seed from any stored version:
 * seeding from "the most recent" would be the ambient default ADR-0016
 * removes. Written as pounds because that is what the field takes; they go
 * through `parseMoney` like any other input.
 */
const DEFAULT_MIN = "500.00";
const DEFAULT_MAX = "100000.00";

const JURISDICTIONS = [
  { code: "GB", label: "United Kingdom" },
  { code: "IE", label: "Ireland" },
  { code: "FR", label: "France" },
  { code: "DE", label: "Germany" },
] as const;

/** Derived from `compliance`'s vocabulary, never restated: a category a ruleset cannot name is one no investor can be admitted under. */
const CATEGORIES = INVESTOR_CATEGORIES.map((value) => ({ value, label: humanise(value) }));

/**
 * THE COMPILER'S FORM PAGE (ADR-0016; SPEC-0005 desk chore 4, §4): the
 * issuance page's ruleset form, moved whole — the label, the jurisdictions,
 * the investor categories, the investment band — beneath *Rulesets*, with
 * *Cancel* back to the library. A CREATOR, not an editor: every submit mints
 * or matches a version, so it seeds from a conservative canvas — professional
 * only, one jurisdiction — never from a stored version. For the owner or an
 * admin; a refusal comes back here with its banner (P41).
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function NewRulesetPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const { slug } = await params;
  const desk = await deskAt(session.userId, slug);
  if (!desk || !ownsOrAdministers(desk)) notFound();

  const parsed = issuanceSearchParams.safeParse(await searchParams);
  const msg = parsed.success ? parsed.data.msg : undefined;
  const operator = await readDeskOperator(desk);

  return (
    <main className="flex max-w-xl flex-col gap-4">
      <PageHeader crumb={[{ text: ISSUER_WORDS.rulesets, href: rulesetsPath(operator.slug) }]} title={ISSUER_WORDS.compileRuleset} />

      <Banner code={bannerFor(msg, "ruleset_")} />
      {msg === "no_tenant" || msg === "failed" ? <Banner code={msg} /> : null}
      <Suspense fallback={null}>
        <ClearFlash />
      </Suspense>

      <p className="text-sm text-neutral-600">
        Who may invest, and how much. Compiled versions accumulate in the library; publishing an offering selects and pins one.
      </p>

      <form action={compileVersion} className="flex flex-col gap-3">
        <input type="hidden" name="slug" value={operator.slug} />
        <label htmlFor="rulesetLabel" className={labelClass}>
          Label (optional)
        </label>
        <input id="rulesetLabel" name="label" maxLength={120} placeholder="UK retail · £500–£100k" className={inputClass} />
        <p className="-mt-1 text-xs text-neutral-500">
          What this policy is called when you pick it at publish. Not part of what makes two compilations the same —
          recompiling identical choices under a new label returns the existing version, keeping its first label.
        </p>

        <fieldset className="flex flex-col gap-2">
          <legend className={labelClass}>Allowed jurisdictions</legend>
          {JURISDICTIONS.map((j) => (
            <label key={j.code} className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="allowedJurisdictions" value={j.code} defaultChecked={j.code === "GB"} />
              {j.label} <span className="font-mono text-xs text-neutral-500">{j.code}</span>
            </label>
          ))}
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className={labelClass}>Investor categories</legend>
          {CATEGORIES.map((c) => (
            <label key={c.value} className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="investorCategories" value={c.value} defaultChecked={c.value === DEFAULT_INVESTOR_CATEGORY} />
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

        <div className="flex items-center gap-4">
          <button type="submit" className={submitClass}>
            Compile
          </button>
          <a href={rulesetsPath(operator.slug)} className={cancelClass}>
            {ISSUER_WORDS.cancel}
          </a>
        </div>
      </form>
    </main>
  );
}
