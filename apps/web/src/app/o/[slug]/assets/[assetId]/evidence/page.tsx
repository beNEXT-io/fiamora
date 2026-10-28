import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/auth";
import { ChainSeam } from "@/modules/chain";
import { listOrderIdsForAsset, ownsOrAdministers, readDeskOperator, resolveAsset } from "@/modules/platform";
import { EvidenceBurst, EvidenceKeys, EvidenceSettlements } from "../../../../_components/evidence-cards";
import { deskAt, entitiesAt, refusalToNull } from "../../../../_components/offering-desk";
import { assetPath, entitiesPath, entityPath } from "../../../../_components/operator-form";
import { PageHeader } from "../../../../_components/page-header";
import { EVIDENCE_WORDS, ISSUER_WORDS, evidenceTitle, evidenceView } from "../../../../_components/words";

/**
 * *THE EVIDENCE FOR ⟨THE ASSET⟩* (SPEC-0005 desk chore 7, §3.2; addendum 1,
 * A3, A7, §B): what the chain recorded for an asset, with full precision,
 * beside what this desk recorded — the chain panel's every sentence, one step
 * away from the Overview's On chain card (the charter's §2a rule 1).
 *
 * THE GATE IS THE ASSET PAGE'S, AND THEN ON CHAIN (A3): the session; the desk
 * the slug names; `resolveAsset` — a live seat on THIS asset or the
 * membership — and the asset's on-chain id, `resolveAsset`'s own answer; else
 * the one 404, the desk's sentence (`not-found.tsx` re-exports it): another
 * operator's asset, an id that is nobody's or not one, a seat elsewhere, a
 * stranger, an asset with no chain row, and one whose burst is in flight. One
 * rule for the page and the card's link: the card links here exactly where
 * this answers. Decided outside any `try`.
 *
 * THE HEAD: the crumb for a holder of the operator — the asset's ancestors
 * and the asset, every step a link — none for a seat holder, as on the seats
 * page; the heading NAMES THE ASSET (§B), since a seat holder has no crumb to
 * say whose evidence it is; the sentence beneath it for everyone. The menu
 * marks the asset's word as an ancestor by the pathname alone.
 *
 * THE READ IS THE ASSET PAGE'S: `chainPanelFor`, with every order id of the
 * asset (A7, `listOrderIdsForAsset`) — never the Orders tab's pages, which
 * would leave an offering's oldest settlements out. POSTGRES ONLY (C48): a
 * stopped worker is exactly when this page is opened.
 *
 * A READING PAGE, NO SCRIPT: no form, and no `?msg=` ever reaches it — so it
 * mounts nothing, `ClearFlash` included (`no-client-js.test.ts`).
 *
 * Rendered on demand, never prerendered: one person's view of one tenant's data.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function EvidencePage({ params }: { params: Promise<{ slug: string; assetId: string }> }) {
  // BEFORE ANY LOOKUP: with no session there is nobody to refuse.
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const { slug, assetId } = await params;

  // DECIDED OUTSIDE ANY `try` (Framework traps): the asset page's gate, read for read — then on chain.
  const desk = await deskAt(session.userId, slug);
  if (!desk) notFound();
  const asset = await resolveAsset(desk, assetId).catch(refusalToNull);
  if (!asset || !asset.chain) notFound();

  const holdsOperator = ownsOrAdministers(desk);
  const [operator, orderIds] = await Promise.all([readDeskOperator(desk), listOrderIdsForAsset(desk.tenantId, asset.assetId)]);
  const panel = await new ChainSeam().chainPanelFor(
    { tenantId: desk.tenantId, assetId: asset.assetId },
    asset.totalSupply,
    asset.legalEntityId,
    orderIds,
  );
  // ON CHAIN WITH NO ROW is unrepresentable — `asset.chain` is the row's id — and if it ever is, the one sentence, never a 500.
  if (!panel) notFound();

  // THE CRUMB, for the owner or an admin: the asset's entity by the schema's own key — the asset page's.
  const entity = holdsOperator ? (await entitiesAt(desk)).find((row) => row.id === asset.legalEntityId) : undefined;
  if (holdsOperator && !entity) notFound();
  const crumb = entity
    ? [
        { text: ISSUER_WORDS.legalEntities, href: entitiesPath(operator.slug) },
        { text: entity.legalName, href: entityPath(operator.slug, entity.id) },
        { text: asset.name, href: assetPath(operator.slug, asset.assetId) },
      ]
    : undefined;

  const view = evidenceView(panel, new Date());

  return (
    <main className="flex flex-col gap-4">
      <PageHeader crumb={crumb} title={evidenceTitle(asset.name)} facts={EVIDENCE_WORDS.sentence} />
      <EvidenceBurst rows={view.burst.rows} events={view.burst.events} />
      <EvidenceKeys rows={view.keys} />
      <EvidenceSettlements rows={view.settlements} />
    </main>
  );
}
