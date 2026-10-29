import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/auth";
import { listIngestedForRefusal, ownsOrAdministers, readDeskOperator } from "@/modules/platform";
import { ActPage } from "../../../../../../_components/act-page";
import { assetsAt, deskAt, entitiesAt } from "../../../../../../_components/offering-desk";
import { assetPath, entitiesPath, entityPath } from "../../../../../../_components/operator-form";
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
 * act; *The settlement* as a record — reference, raised, the legs, the
 * chain's status; the one button and *Cancel* back to the tab.
 *
 * POSTED: `refuseSettlement`, unbound, every value from the page — the
 * field keeps `refuseSettlementId`'s name (the order §0.7). Every answer
 * lands on the tab (§3.3), so no `?msg=` reaches this page and it mounts no
 * `ClearFlash` (the evidence page's reason, desk chore 7). The action proves
 * the settlement is the named asset's (addendum 1, §0.7).
 *
 * Rendered on demand, never prerendered: one person's view of one tenant's data.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function RefusePage({
  params,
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

  return (
    <ActPage
      crumb={[
        { text: ISSUER_WORDS.legalEntities, href: entitiesPath(operator.slug) },
        { text: entity.legalName, href: entityPath(operator.slug, entity.id) },
        { text: asset.name, href: assetPath(operator.slug, asset.id) },
      ]}
      heading={REFUSE_WORDS.heading}
      sentence={REFUSE_WORDS.sentence}
      record={{ title: REFUSE_WORDS.record, rows: refuseRecordRows(row) }}
      banner={null}
      flash={null}
      form={{
        action: refuseSettlement,
        hidden: { slug: operator.slug, assetId: asset.id, refuseSettlementId: row.settlement.id },
        select: null,
        note: null,
        dates: null,
        text: null,
        hours: null,
        button: REFUSE_WORDS.button,
        cancelHref: assetPath(operator.slug, asset.id, "settlements"),
      }}
    />
  );
}
