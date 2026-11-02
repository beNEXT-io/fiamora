import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/auth";
import { listRulesets } from "@/modules/compliance";
import { listAssetOfferings, ownsOrAdministers, readDeskOperator } from "@/modules/platform";
import { ClearFlash } from "../../../../../../_components/clear-flash";
import { assetsAt, deskAt, entitiesAt } from "../../../../../../_components/offering-desk";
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

  const [operator, assets, entities] = await Promise.all([readDeskOperator(desk), assetsAt(desk), entitiesAt(desk)]);
  const asset = assets.find((row) => row.id === assetId);
  if (!asset) notFound();
  const entity = entities.find((row) => row.id === asset.legalEntityId);
  // A SAME-TENANT KEY: an asset's entity is always there — and if it ever is not, the one sentence, never a 500.
  if (!entity) notFound();
  // THE OFFERING IS THIS ASSET'S, AND A DRAFT — or the one refusal.
  const offering = (await listAssetOfferings(desk, asset.id)).find((row) => row.id === offeringId);
  if (!offering || offering.status !== "draft") notFound();

  const parsed = issuanceSearchParams.safeParse(await searchParams);
  const msg = parsed.success ? parsed.data.msg : undefined;
  // THE AVAILABLE VERSIONS ONLY: an archived one is not choosable (ADR-0016).
  const shelf = (await listRulesets(desk.tenantId)).filter((ruleset) => ruleset.status === "available");
  const choice = choiceOf(shelf.length, "Select a ruleset…");
  const back = assetPath(operator.slug, asset.id, "offerings");
  // THE CRUMB, the asset's ancestors for the owner or an admin; THE ASSET ALONE for the issuer seat (`offeringTrail`'s precedent).
  const assetCrumb = { text: asset.name, href: assetPath(operator.slug, asset.id) };
  const crumb = holdsOperator
    ? [
        { text: ISSUER_WORDS.legalEntities, href: entitiesPath(operator.slug) },
        { text: entity.legalName, href: entityPath(operator.slug, entity.id) },
        assetCrumb,
      ]
    : [assetCrumb];

  return (
    <main className="flex flex-col gap-4">
      <PageHeader crumb={crumb} title={publishTitle(offering.name)} />

      <Banner code={bannerFor(msg, "offering_")} />
      {msg === "no_tenant" || msg === "failed" ? <Banner code={msg} /> : null}
      <Suspense fallback={null}>
        <ClearFlash />
      </Suspense>

      {shelf.length === 0 ? (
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
          <input type="hidden" name="assetId" value={asset.id} />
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
