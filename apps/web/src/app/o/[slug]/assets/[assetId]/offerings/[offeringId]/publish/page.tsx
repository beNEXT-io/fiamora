import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/auth";
import { ChainSeam } from "@/modules/chain";
import { listRulesets } from "@/modules/compliance";
import { listAssetOfferings, ownsOrAdministers, readDeskOperator, resolveAsset } from "@/modules/platform";
import { ClearFlash } from "../../../../../../_components/clear-flash";
import { deskAt, refusalToNull } from "../../../../../../_components/offering-desk";
import { admitted, assetPath, entitiesPath, entityPath, newRulesetPath } from "../../../../../../_components/operator-form";
import { PageHeader } from "../../../../../../_components/page-header";
import {
  BANNERS,
  Banner,
  bannerFor,
  Blocked,
  cancelClass,
  choiceOf,
  formClass,
  inputClass,
  issuanceSearchParams,
  submitClass,
} from "../../../../../../_components/shared";
import { ISSUER_WORDS, TABLE_WORDS, publishTitle } from "../../../../../../_components/words";
import { publishDraft } from "../../../actions";

/**
 * A DRAFT'S PUBLISH FORM, A PAGE OF ITS OWN (SPEC-0005 desk chore 5, §3.5;
 * the charter's §2a rule 2 — an act is never inline on a reading page): the
 * form the Offerings tab carried on each draft, moved beneath its offering as
 * it was — the ruleset over the shelf, the mediator requirement's two choices
 * and its reason, *Publish* — with *Cancel* back to the tab, posting the same
 * `publishDraft` with the same three hidden fields.
 *
 * THE OWNER'S OR AN ADMIN'S, OR THE ISSUER SEAT'S ON THIS ASSET (W4, ruling
 * 6.5), THE ADDRESS PROVED (§11): the session, the desk, the standing; the
 * asset among this desk's; the offering among THAT asset's —
 * `listAssetOfferings` reads by the asset under the desk, so another asset's
 * draft, another operator's and nobody's are not among them — and a draft.
 * Anything else is the one refusal, the owner-or-admin sentence its
 * neighbours say (addendum 2 §2.3), decided before the shelf is read.
 * With nothing on the shelf, the sentence that says what comes first, and no
 * form that cannot succeed.
 *
 * THE ISSUER SEAT PUBLISHES WITH A MEDIATOR REQUIRED (W4, addendum 2, C; R-55):
 * for a reader the seat admits who is not the owner or an admin, the one
 * choice, checked, and the sentence beneath it — `offering_requires_mediator`'s,
 * which the act answers a crafted *not required* with. The owner's and an
 * admin's page keeps its two.
 *
 * ON AN ASSET THAT IS ON CHAIN, OR NOT AT ALL (desk chore 10, R-56): where
 * the asset's chain half is not complete — the settle interlock's question,
 * `ChainSeam.assetOnChain` — the sentence stands in place of the form, with
 * *Cancel* back to the tab, for every reader alike; and before the shelf's.
 *
 * A FORM REFUSAL COMES BACK HERE with its `?msg=` — its banner, the form
 * beneath — and `failed` and `no_tenant` page-wide, as the form pages say
 * them; the act's success lands on the Offerings tab.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function PublishOfferingPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; assetId: string; offeringId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  // DECIDED OUTSIDE ANY `try`: `notFound()` works by throwing (Framework traps).
  const { slug, assetId, offeringId } = await params;
  const desk = await deskAt(session.userId, slug);
  // W4 (ruling 6.5): THE ISSUER SEAT'S OWN WRITE — the owner, an admin, or the live issuer seat on THIS asset.
  if (!desk || !admitted(desk, assetId)) notFound();
  const holdsOperator = ownsOrAdministers(desk);

  // THE ASSET ALONE, AND ITS ISSUER OF RECORD (W4 commit 8b): `resolveAsset`, as every other page under the asset reads
  // it — never the shell's lists of the operator's every asset and entity, which the issuer seat may not read and which,
  // awaited here, `next dev` carried into the page's source. Another operator's asset and an id that is not one, the one
  // refusal; a missing entity too — the read joins it, never a 500.
  const [operator, asset] = await Promise.all([readDeskOperator(desk), resolveAsset(desk, assetId).catch(refusalToNull)]);
  if (!asset) notFound();
  // THE OFFERING IS THIS ASSET'S, AND A DRAFT — or the one refusal.
  const offering = (await listAssetOfferings(desk, asset.assetId)).find((row) => row.id === offeringId);
  if (!offering || offering.status !== "draft") notFound();

  const parsed = issuanceSearchParams.safeParse(await searchParams);
  const msg = parsed.success ? parsed.data.msg : undefined;
  // ON CHAIN, OR THE SENTENCE IN PLACE OF THE FORM (desk chore 10, stop 3): the settle interlock's own question, as
  // `publishOffering` asks it — the asset's fact before the operator's shelf (addendum 1, G), so off chain the shelf
  // is not read at all. The platform refuses regardless of this page.
  const onChain = await new ChainSeam().assetOnChain({ tenantId: desk.tenantId, assetId: asset.assetId });
  // THE AVAILABLE VERSIONS ONLY: an archived one is not choosable (ADR-0016).
  const shelf = onChain ? (await listRulesets(desk.tenantId)).filter((ruleset) => ruleset.status === "available") : [];
  const choice = choiceOf(shelf.length, "Select a ruleset…");
  const back = assetPath(operator.slug, asset.assetId, "offerings");
  // THE CRUMB, the asset's ancestors for the owner or an admin; THE ASSET ALONE for the issuer seat (`offeringTrail`'s precedent).
  const assetCrumb = { text: asset.name, href: assetPath(operator.slug, asset.assetId) };
  const crumb = holdsOperator
    ? [
        { text: ISSUER_WORDS.legalEntities, href: entitiesPath(operator.slug) },
        { text: asset.issuerOfRecord, href: entityPath(operator.slug, asset.legalEntityId) },
        assetCrumb,
      ]
    : [assetCrumb];

  return (
    <main className="flex flex-col gap-4">
      <PageHeader crumb={crumb} title={publishTitle(offering.name)} />

      {/* A CRAFTED POST'S ANSWER, said once: off chain the page draws the same sentence in place of its form. */}
      <Banner code={!onChain && msg === "offering_not_on_chain" ? undefined : bannerFor(msg, "offering_")} />
      {msg === "no_tenant" || msg === "failed" ? <Banner code={msg} /> : null}
      <Suspense fallback={null}>
        <ClearFlash />
      </Suspense>

      {!onChain ? (
        // THE ASSET IS NOT ON CHAIN (desk chore 10, R-56): the sentence alone and the way back — no ruleset, no
        // requirement, no *Publish*, for the owner and the seat alike.
        <>
          <Blocked>{BANNERS.offering_not_on_chain.text}</Blocked>
          <div className="flex items-center gap-4">
            <a href={back} className={cancelClass}>
              {ISSUER_WORDS.cancel}
            </a>
          </div>
        </>
      ) : shelf.length === 0 ? (
        <Blocked>
          {ISSUER_WORDS.compileFirst}{" "}
          {/* THE WAY TO IT IS THE OPERATOR'S (W4): rulesets stay the owner's or an admin's — a seat reads the sentence. */}
          {holdsOperator ? (
            <a href={newRulesetPath(operator.slug)} className="underline underline-offset-4">
              {ISSUER_WORDS.compileRuleset}
            </a>
          ) : null}
        </Blocked>
      ) : (
        <form action={publishDraft} className={formClass}>
          <input type="hidden" name="slug" value={operator.slug} />
          <input type="hidden" name="offeringId" value={offering.id} />
          <input type="hidden" name="assetId" value={asset.assetId} />
          <select name="rulesetVersion" required aria-label="Ruleset" defaultValue={choice.defaultValue} className={inputClass}>
            {choice.placeholder}
            {shelf.map((ruleset) => (
              <option key={ruleset.version} value={ruleset.version}>
                {ruleset.label ? `${ruleset.label} · ${ruleset.version}` : ruleset.version}
              </option>
            ))}
          </select>
          {/* THE MEDIATOR REQUIREMENT (SPEC-0005 W1): for the owner or an admin, neither choice preselected — the regime is
              theirs to state; for the issuer seat, the one choice it has (W4, addendum 2, C), checked, and why. */}
          <fieldset className="flex flex-col gap-1 text-sm">
            <legend className="sr-only">Mediator</legend>
            {holdsOperator ? (
              <>
                <label className="flex items-center gap-2">
                  <input type="radio" name="mediatorRequired" value="true" required />
                  a mediator is required
                </label>
                <label className="flex items-center gap-2">
                  <input type="radio" name="mediatorRequired" value="false" required />
                  not required
                </label>
              </>
            ) : (
              <>
                <label className="flex items-center gap-2">
                  <input type="radio" name="mediatorRequired" value="true" required defaultChecked />
                  a mediator is required
                </label>
                <p className="text-neutral-600">{BANNERS.offering_requires_mediator.text}</p>
              </>
            )}
          </fieldset>
          <input
            name="mediatorRequirementReason"
            required
            maxLength={500}
            aria-label="Why — the regime, in your words"
            placeholder="why — the regime, in your words"
            className={inputClass}
          />
          <div className="flex items-center gap-4">
            <button type="submit" className={submitClass}>
              {TABLE_WORDS.publish}
            </button>
            <a href={back} className={cancelClass}>
              {ISSUER_WORDS.cancel}
            </a>
          </div>
        </form>
      )}
    </main>
  );
}
