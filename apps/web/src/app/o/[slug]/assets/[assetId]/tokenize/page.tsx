import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/auth";
import { ChainSeam } from "@/modules/chain";
import { ownsOrAdministers, readDeskOperator } from "@/modules/platform";
import { ClearFlash } from "../../../../_components/clear-flash";
import { assetsAt, deskAt, entitiesAt } from "../../../../_components/offering-desk";
import { admitted, assetPath, entitiesPath, entityPath } from "../../../../_components/operator-form";
import { PageHeader } from "../../../../_components/page-header";
import { Banner, Card, RecordList, bannerFor, cancelClass, issuanceSearchParams, submitClass } from "../../../../_components/shared";
import {
  ISSUER_WORDS,
  TOKENIZE_WORDS,
  denominatedCell,
  tokenizeButton,
  tokenizeSentence,
  tokenizeTitle,
  tokensWords,
} from "../../../../_components/words";
import { tokenizeAsset } from "../actions";

/**
 * *TOKENIZE ⟨THE ASSET⟩*, A PAGE OF ITS OWN (SPEC-0005 desk chore 7, §3.4,
 * §6.2; the charter's §2a rules 2 and 3): the one-button form that was the last
 * act inline on a reading page, moved beneath its asset in the publish page's
 * shape — the record, the sentence that says what tokenizing does and that it
 * cannot be undone, and the button with the supply in it. Reached from the On
 * chain card's *Tokenize*.
 *
 * THE GATE, IN THE PUBLISH PAGE'S ORDER: the session; the desk; the owner, an
 * admin, or — since W4 (ruling 6.5) — the live issuer seat on THIS asset
 * (`admitted`, the Offerings tab's predicate); the asset among the desk's; its
 * entity, a same-tenant key; and THE ASSET WITH NO CHAIN ROW — an asset in
 * flight or on chain has no Tokenize page (the card says where it got to).
 * Anything else is the one 404, the operator's own pages' sentence
 * (`not-found.tsx`): the issuer seat on another asset, a mediator's or an
 * auditor's seat, a stranger, another operator's asset, an id that is not one.
 * Decided outside any `try`. The issuer seat's crumb is the asset alone.
 *
 * THE ACT IS `tokenizeAsset`, UNCHANGED IN ITS BODY: no supply read from the
 * form (ruling 21), the entity resolved from the asset (C16). The form posts
 * the operator and the asset as hidden fields — `tokenizeAssetId`, the name the
 * harness selects by — and nothing a render made is closed over (Framework
 * traps). Its answers (addendum 1, A2): success on the Overview with its
 * banner; `_already` on the Overview too, since this page is gone for an asset
 * with a chain row; `_ceiling` and `_supply` HERE, with their sentences — the
 * seam's declared answers, which the schema's CHECKs keep this act from ever
 * reaching; `ClearFlash` takes a shown key back out of the URL.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function TokenizePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; assetId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  // DECIDED OUTSIDE ANY `try`: `notFound()` works by throwing (Framework traps).
  const { slug, assetId } = await params;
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
  // THE ASSET WITH NO CHAIN ROW: in flight or on chain, the page is gone — the On chain card says where it got to.
  if (await new ChainSeam().chainAssetFor({ tenantId: desk.tenantId, assetId: asset.id })) notFound();

  const parsed = issuanceSearchParams.safeParse(await searchParams);
  const msg = parsed.success ? parsed.data.msg : undefined;
  // THE CRUMB, the asset's ancestors for the owner or an admin; THE ASSET ALONE for the issuer seat, whose way in is the
  // menu's — the entities list is no page of theirs (`offeringTrail`'s precedent).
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
      <PageHeader
        crumb={crumb}
        title={tokenizeTitle(asset.name)}
        facts={tokenizeSentence(asset.name, asset.totalSupply)}
      />

      <Banner code={bannerFor(msg, "asset_tokenize_")} />
      <Suspense fallback={null}>
        <ClearFlash />
      </Suspense>

      <Card title={TOKENIZE_WORDS.record}>
        <RecordList
          rows={[
            [TOKENIZE_WORDS.keys.asset, asset.name],
            [TOKENIZE_WORDS.keys.entity, entity.legalName],
            [TOKENIZE_WORDS.keys.supply, tokensWords(asset.totalSupply)],
            [TOKENIZE_WORDS.keys.denominatedIn, denominatedCell(asset.denominationCurrency)],
          ]}
        />
      </Card>

      {/* THE ACT'S ROW, not a column of fields: the button and the way back (no field to measure — `width.test.ts`). */}
      <form action={tokenizeAsset} className="flex items-center gap-4">
        <input type="hidden" name="slug" value={operator.slug} />
        <input type="hidden" name="tokenizeAssetId" value={asset.id} />
        <button type="submit" className={submitClass}>
          {tokenizeButton(asset.totalSupply)}
        </button>
        <a href={assetPath(operator.slug, asset.id)} className={cancelClass}>
          {ISSUER_WORDS.cancel}
        </a>
      </form>
    </main>
  );
}
