import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/auth";
import { listIngestedForRefusal, nameIngestedLegs, ownsOrAdministers, readDeskOperator } from "@/modules/platform";
import { ActPage } from "../../../../../../_components/act-page";
import { ClearFlash } from "../../../../../../_components/clear-flash";
import { assetsAt, deskAt, entitiesAt } from "../../../../../../_components/offering-desk";
import { assetPath, casePath, entitiesPath, entityPath } from "../../../../../../_components/operator-form";
import { BANNERS, bannerCodeOf } from "../../../../../../_components/shared";
import { ISSUER_WORDS, REFUSE_WORDS, refuseRecordRows } from "../../../../../../_components/words";
import { refuseSettlement } from "../../../actions";

/**
 * REFUSE A SETTLEMENT RAISED BY OTHERS, A PAGE OF ITS OWN (SPEC-0005 desk
 * chore 8a, §3.3; the order §4; the charter's §2a rule 2): the Settlements
 * tab's one act, which was a button per row.
 *
 * THE GATE, THE TOKENIZE PAGE'S ORDER: the session; the desk the slug names,
 * for its owner or an admin alone; the asset among the desk's, its entity for
 * the crumb; then THE SETTLEMENT THIS ASSET'S AND AWAITING — found in the
 * operator's own queue (`listIngestedForRefusal`, the read that offers the
 * refusal) by its id AND this asset, our refusal not yet recorded. The queue
 * is the tenant's, so a pick by id alone would reach another asset's: the
 * asset is asked for (rule 16). Anything else is the one 404 with the
 * operator's own pages' sentence (`not-found.tsx`): a seat holder; a
 * stranger; another operator's owner; a settlement already refused by us, or
 * judged, or ours; an id nobody's or not one. Decided outside any `try`.
 *
 * THE PAGE, IN THE ACT PAGES' SHAPE (`ActPage`): the crumb, the asset's
 * ancestors and the asset; the heading; ruling 31's two truths said at the
 * act; *The settlement* as a record — reference, raised, the legs with their
 * parties named by this page's own read (`nameIngestedLegs`, desk chore 9;
 * R-43), the chain's status; the one button and *Cancel* back to the case, where its
 * link stands since desk chore 8c (§0.5).
 *
 * POSTED: `refuseSettlement`, unbound, every value from the page — the
 * field keeps `refuseSettlementId`'s name (the order §0.7). Its answers land
 * where the act pages' rule puts them (desk chore 8c, §0.5; addendum 1, §B,
 * §C2): refused, and a stale form's already refused, on the case page; the
 * refusals whose case may not be this asset's, and a form naming none, on the
 * Settlements tab; and the one answer that is the form's own — a fault, try
 * again — back here, in the page-wide banner's words (`BANNERS.failed`).
 * `ClearFlash` takes it back out of the URL. The action proves the
 * settlement is the named asset's (addendum 1, §0.7).
 *
 * Rendered on demand, never prerendered: one person's view of one tenant's data.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function RefusePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; assetId: string; settlementId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  // DECIDED OUTSIDE ANY `try`: `notFound()` works by throwing (Framework traps).
  const { slug, assetId, settlementId } = await params;
  const desk = await deskAt(session.userId, slug);
  if (!desk || !ownsOrAdministers(desk)) notFound();

  const [operator, assets, entities] = await Promise.all([readDeskOperator(desk), assetsAt(desk), entitiesAt(desk)]);
  const asset = assets.find((row) => row.id === assetId);
  if (!asset) notFound();
  const entity = entities.find((row) => row.id === asset.legalEntityId);
  // A SAME-TENANT KEY: an asset's entity is always there — and if it ever is not, the one sentence, never a 500.
  if (!entity) notFound();
  // THE SETTLEMENT THIS ASSET'S AND AWAITING — by its id and this asset, our half not yet done.
  const row = (await listIngestedForRefusal(desk.tenantId)).find(
    (candidate) => candidate.settlement.id === settlementId && candidate.settlement.assetId === asset.id && !candidate.refusalRecorded,
  );
  if (!row) notFound();
  // ITS LEGS NAMED, BY THIS PAGE'S OWN READ (desk chore 9, addendum 1, C; R-43): the queue above stays a list of
  // ids — it feeds the menu's count on every page — and the names are made here, where they are printed.
  const legs = await nameIngestedLegs(desk.tenantId, row.settlement);

  // THE FORM'S OWN ANSWER (§0.5): a fault, in the page-wide banner's words — looked up as an own key, never indexed;
  // every other key is another page's, and says nothing here.
  const query = await searchParams;
  const failed = bannerCodeOf(typeof query.msg === "string" ? query.msg : undefined) === "failed";

  return (
    <ActPage
      crumb={[
        { text: ISSUER_WORDS.legalEntities, href: entitiesPath(operator.slug) },
        { text: entity.legalName, href: entityPath(operator.slug, entity.id) },
        { text: asset.name, href: assetPath(operator.slug, asset.id) },
      ]}
      heading={REFUSE_WORDS.heading}
      sentence={REFUSE_WORDS.sentence}
      record={{ title: REFUSE_WORDS.record, rows: refuseRecordRows(row, legs) }}
      banner={failed ? BANNERS.failed.text : null}
      flash={
        <Suspense fallback={null}>
          <ClearFlash />
        </Suspense>
      }
      form={{
        action: refuseSettlement,
        hidden: { slug: operator.slug, assetId: asset.id, refuseSettlementId: row.settlement.id },
        select: null,
        note: null,
        dates: null,
        text: null,
        hours: null,
        button: REFUSE_WORDS.button,
        cancelHref: casePath(operator.slug, asset.id, row.settlement.id),
      }}
    />
  );
}
