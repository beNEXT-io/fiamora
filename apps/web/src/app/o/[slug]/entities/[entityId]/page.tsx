import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/auth";
import {
  listAssetCards,
  listIngestedForRefusal,
  listOfferings,
  listOrdersForOffering,
  ownsOrAdministers,
  readDeskOperator,
} from "@/modules/platform";
import { ClearFlash } from "../../../_components/clear-flash";
import { assetsAt, deskAt, entitiesAt } from "../../../_components/offering-desk";
import { assetPath, entitiesPath, newAssetPath } from "../../../_components/operator-form";
import { PageHeader } from "../../../_components/page-header";
import { Banner, actionClass, bannerFor, cardClass, emptyClass, issuanceSearchParams } from "../../../_components/shared";
import { ASSET_WORDS, ISSUER_WORDS, cardLine, entityFacts } from "../../../_components/words";

/**
 * AN ENTITY'S PAGE (SPEC-0005 desk chore 4, §2): the issuer of record, its
 * facts, and its assets as the Desk's cards — the name a link to the asset,
 * the Desk's own card line beneath it (`cardLine`, rule 9). For the owner or
 * an admin, the list's gate; *Legal entities* its crumb; *New asset* in its
 * head, the asset form's page with the issuer fixed by the address.
 *
 * AN ID THAT IS NOT ONE OF THIS DESK'S ENTITIES is the one `notFound()` —
 * another operator's entity, nobody's, or not an id at all: it is looked for
 * among `entitiesAt`'s rows, read under the desk's tenant, so nothing is
 * asked of the database with it.
 *
 * THE CARDS ARE `listAssetCards`', picked by `assetsAt`, which knows each
 * asset's entity: the card itself names its issuer of record but carries no
 * entity id, and a legal name is not an identity. Beneath each, its three
 * children with their counts, each a link to the asset's tab — *Offerings ·
 * n* (`listOfferings`, every status), *Orders · n* (`listOrdersForOffering`
 * over its offerings, *n+* where a page was cut: a count that lies is worse
 * than none), *Settlements awaiting · n* (`listIngestedForRefusal`, this
 * asset's). No *Edit*: nothing in the tree updates an entity, and a control
 * with no act behind it is not drawn.
 *
 * WHAT LANDS HERE: the asset form's success (`asset_created`,
 * `asset_exists`), taken back out of the URL once shown (P41).
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function EntityPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; entityId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const { slug, entityId } = await params;
  const desk = await deskAt(session.userId, slug);
  if (!desk || !ownsOrAdministers(desk)) notFound();

  const [operator, entities, assets] = await Promise.all([readDeskOperator(desk), entitiesAt(desk), assetsAt(desk)]);
  const entity = entities.find((row) => row.id === entityId);
  if (!entity) notFound();

  const parsed = issuanceSearchParams.safeParse(await searchParams);
  const msg = parsed.success ? parsed.data.msg : undefined;

  const owned = new Set(assets.filter((asset) => asset.legalEntityId === entity.id).map((asset) => asset.id));
  const [cards, offerings, awaiting] =
    owned.size === 0
      ? [[], [], []]
      : await Promise.all([listAssetCards(desk), listOfferings(desk.tenantId), listIngestedForRefusal(desk.tenantId)]);
  // THE COUNTS, read by the reads the tabs read — an entity's card counts what they return, no more.
  const ours = offerings.filter((offering) => owned.has(offering.assetId));
  const orderPages = await Promise.all(
    ours.map(async (offering) => ({ assetId: offering.assetId, page: await listOrdersForOffering(desk.tenantId, offering.id) })),
  );
  const countsOf = (assetId: string) => {
    const pages = orderPages.filter((entry) => entry.assetId === assetId);
    const orders = pages.reduce((sum, entry) => sum + entry.page.rows.length, 0);
    return {
      offerings: ours.filter((offering) => offering.assetId === assetId).length,
      orders: `${orders}${pages.some((entry) => entry.page.truncated) ? "+" : ""}`,
      awaiting: awaiting.filter((row) => row.settlement.assetId === assetId).length,
    };
  };

  return (
    <main className="flex flex-col gap-4">
      <PageHeader
        crumb={[{ text: ISSUER_WORDS.legalEntities, href: entitiesPath(operator.slug) }]}
        title={entity.legalName}
        actions={
          <a href={newAssetPath(operator.slug, entity.id)} className={actionClass}>
            {ISSUER_WORDS.newAsset}
          </a>
        }
        facts={entityFacts(entity)}
      />

      <Banner code={bannerFor(msg, "asset_")} />
      <Suspense fallback={null}>
        <ClearFlash />
      </Suspense>

      {cards.length > 0 ? (
        <ul className="flex flex-col gap-3">
          {cards
            .filter((card) => owned.has(card.assetId))
            .map((card) => {
              const counts = countsOf(card.assetId);
              return (
                // A CARD AT THE ONE MEASURE (desk chore 7, R-35; the architect's ruling, relayed by the founder): the same card as the Desk's.
                <li key={card.assetId} className={cardClass}>
                  <a href={assetPath(operator.slug, card.assetId)} className="font-medium underline underline-offset-4">
                    {card.name}
                  </a>
                  <p className="text-sm text-neutral-600">{cardLine(card)}</p>
                  <p className="flex flex-wrap gap-4 text-sm">
                    <a href={assetPath(operator.slug, card.assetId, "offerings")} className="underline underline-offset-4">
                      {`${ASSET_WORDS.tabs.offerings} · ${counts.offerings}`}
                    </a>
                    <a href={assetPath(operator.slug, card.assetId, "orders")} className="underline underline-offset-4">
                      {`${ASSET_WORDS.tabs.orders} · ${counts.orders}`}
                    </a>
                    <a href={assetPath(operator.slug, card.assetId, "settlements")} className="underline underline-offset-4">
                      {`${ISSUER_WORDS.settlementsAwaiting} · ${counts.awaiting}`}
                    </a>
                  </p>
                </li>
              );
            })}
        </ul>
      ) : (
        <p className={emptyClass}>{ISSUER_WORDS.noAssets}</p>
      )}
    </main>
  );
}
