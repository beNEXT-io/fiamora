"use server";

import { redirect } from "next/navigation";
import { logDriverError } from "@/app/_lib/log";
import { getSession } from "@/auth";
import { CurrencyMismatchError, InvalidRulesetError, compileRuleset } from "@/modules/compliance";
import { CurrencyNotOfferableError, InvalidAmountError, parseMoney } from "@/modules/ledger";
import { newRulesetPath, operatorFrom, rulesetsPath } from "../../../_components/operator-form";
import { LIMIT_CURRENCY } from "../../../_components/ruleset-limits";

/**
 * THE COMPILER'S ACT (ADR-0016; desk chore 4, §4), moved from the issuance
 * page's ruleset section with its body unchanged: compiling mints a version
 * or matches one — never replaces one. Told apart on the library, because
 * they are different outcomes: a new version joined it, or these exact
 * choices already had one. A refusal returns to the form page with its
 * banner; the operator proven from the form (`operatorFrom`).
 */

/** Where a refused post lands: the form page of the operator the form named, whose gate says the one sentence. */
const refused = (slug: string): string => `${newRulesetPath(slug)}?msg=no_tenant`;

export async function compileVersion(formData: FormData): Promise<void> {
  const actor = await getSession();
  if (!actor) redirect("/sign-in");
  const { desk, slug } = await operatorFrom(formData, actor.userId, refused);

  // Checkbox groups arrive as repeated fields; getAll is the whole reason the form works without JavaScript.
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
      // Omitted rather than sent empty: the schema takes an optional label, and "" is not a name.
      ...(label ? { label } : {}),
    });
    created = compiled.created;
  } catch (cause) {
    if (cause instanceof CurrencyMismatchError || cause instanceof CurrencyNotOfferableError) {
      redirect(`${newRulesetPath(slug)}?msg=ruleset_currency`);
    }
    if (cause instanceof InvalidRulesetError || cause instanceof InvalidAmountError) redirect(`${newRulesetPath(slug)}?msg=ruleset_invalid`);
    logDriverError("compliance", "compileRuleset", cause);
    redirect(`${newRulesetPath(slug)}?msg=failed`);
  }

  redirect(`${rulesetsPath(slug)}?msg=${created ? "ruleset_compiled" : "ruleset_exists"}`);
}

/**
 * Pounds as typed to the minor-unit string a ruleset definition carries —
 * delegated to `ledger.parseMoney`, never re-derived: a second rounding policy
 * outside `ledger` is iron rule #1's breach, and the money-boundary scan's.
 * `InvalidAmountError` propagates to the caller's catch, `ruleset_invalid`.
 */
function poundsToMinor(value: FormDataEntryValue | null): string {
  return parseMoney(String(value ?? ""), LIMIT_CURRENCY).amount.toString();
}
