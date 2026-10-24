import type { Metadata } from "next";
import { Fragment, Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/auth";
import { listRulesets } from "@/modules/compliance";
import { formatMoney, moneyFromMinorUnits } from "@/modules/ledger";
import { listOfferingsByRuleset, ownsOrAdministers, readDeskOperator } from "@/modules/platform";
import { ClearFlash } from "../../_components/clear-flash";
import { deskAt } from "../../_components/offering-desk";
import { newRulesetPath, offeringPath } from "../../_components/operator-form";
import { PageHeader } from "../../_components/page-header";
import { Banner, actionClass, bannerFor, emptyClass, issuanceSearchParams } from "../../_components/shared";
import { ISSUER_WORDS } from "../../_components/words";
import { archiveVersion, unarchiveVersion } from "./actions";

/**
 * THE RULESET LIBRARY (ADR-0016; SPEC-0005 desk chore 4, §4) — the last word
 * of the tree under ISSUANCE, for the owner or an admin. Moved from the
 * issuance page's ruleset section: a tenant accumulates compiled versions,
 * none is "in force"; publishing an offering selects one. Each version its
 * status first — an archived one reads as shelved, not deleted — its label
 * (or *Unlabelled*) before its version, its definition, and its act:
 * *Archive* on the shelf, *Unarchive* off it.
 *
 * *PINNED BY* (the founder's ruling of 24 October): who uses each version —
 * its live offerings, each named with its asset and a link to its page
 * beneath the asset (`listOfferingsByRuleset`) — or *not yet pinned*. An
 * archived version still pinned says so: the shelf decides what can be chosen
 * next, never what was.
 *
 * EACH ENTRY IS AN ANCHOR — `<li id="<version>">` — so the asset's Overview
 * can point at `/rulesets#<version>` from *Rulesets in use*. *Compile a
 * ruleset* in the head, the compiler's own page.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function RulesetsPage({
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
  const [operator, rulesets, pinned] = await Promise.all([
    readDeskOperator(desk),
    listRulesets(desk.tenantId),
    listOfferingsByRuleset(desk.tenantId),
  ]);

  return (
    <main className="flex max-w-3xl flex-col gap-4">
      <PageHeader
        title={ISSUER_WORDS.rulesets}
        actions={
          <a href={newRulesetPath(operator.slug)} className={actionClass}>
            {ISSUER_WORDS.compileRuleset}
          </a>
        }
      />

      <Banner code={bannerFor(msg, "ruleset_")} />
      {msg === "no_tenant" || msg === "failed" ? <Banner code={msg} /> : null}
      <Suspense fallback={null}>
        <ClearFlash />
      </Suspense>

      {rulesets.length > 0 ? (
        <ul className="flex flex-col gap-2 text-sm">
          {rulesets.map((ruleset) => {
            const pins = pinned.get(ruleset.version) ?? [];
            return (
              <li key={ruleset.version} id={ruleset.version} className="flex flex-col gap-2 rounded border border-neutral-300 p-3">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span
                    className={
                      ruleset.status === "available"
                        ? "rounded bg-neutral-900 px-2 py-0.5 text-xs text-white"
                        : "rounded border border-neutral-400 px-2 py-0.5 text-xs text-neutral-600"
                    }
                  >
                    {ruleset.status.toUpperCase()}
                  </span>
                  {/* Label before version: choosing between two dates is meaningless, between two policies a decision. */}
                  <span className="flex-1 font-medium">{ruleset.label ?? ISSUER_WORDS.unlabelled}</span>
                  <span className="font-mono text-xs text-neutral-600">{ruleset.version}</span>

                  <form action={ruleset.status === "available" ? archiveVersion : unarchiveVersion}>
                    <input type="hidden" name="slug" value={operator.slug} />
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
                  <dd>{ruleset.definition.investorCategories.map((c) => c.replace("_", " ")).join(", ")}</dd>
                  <dt>Investment</dt>
                  <dd>
                    {/* The definition is jsonb, so its currency is a bare string until moneyFromMinorUnits validates it. */}
                    {formatMoney(
                      moneyFromMinorUnits(BigInt(ruleset.definition.minInvestment.minor), ruleset.definition.minInvestment.currency),
                    )}{" "}
                    &ndash;{" "}
                    {formatMoney(
                      moneyFromMinorUnits(BigInt(ruleset.definition.maxInvestment.minor), ruleset.definition.maxInvestment.currency),
                    )}
                  </dd>
                </dl>

                {/* WHO USES IT: links inline, never a nested list — the entry is one <li>, and its anchor is the version. */}
                <p className="text-xs">
                  {pins.length > 0 ? (
                    <>
                      <span className="text-neutral-600">{ISSUER_WORDS.pinnedBy}</span>{" "}
                      {pins.map((pin, index) => (
                        <Fragment key={pin.offeringId}>
                          {index > 0 ? ", " : null}
                          <a href={offeringPath(operator.slug, pin.assetId, pin.offeringId)} className="underline underline-offset-4">
                            {`${pin.offeringName} · ${pin.assetName}`}
                          </a>
                        </Fragment>
                      ))}
                    </>
                  ) : (
                    <span className="text-neutral-600">{ISSUER_WORDS.notYetPinned}</span>
                  )}
                </p>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className={emptyClass}>None yet. Publishing an offering needs one to pin.</p>
      )}
    </main>
  );
}
