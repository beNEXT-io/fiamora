import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/auth";
import { ORDER_PAGE_SIZE, listAssetOfferings, listOrdersForOffering } from "@/modules/platform";
import { deskAt, offeringAt, offeringTrail } from "../../../../../_components/offering-desk";
import { orderPath, rulesetsPath } from "../../../../../_components/operator-form";
import { PageHeader } from "../../../../../_components/page-header";
import { Pill } from "../../../../../_components/pill";
import { Card } from "../../../../../_components/shared";
import { Table } from "../../../../../_components/table";
import {
  ASSET_WORDS,
  ISSUER_WORDS,
  TABLE_WORDS,
  num,
  offeringMeta,
  offeringOrderCells,
  offeringOrdersCutLine,
  ordersAside,
  pricePerToken,
  requirementLine,
} from "../../../../../_components/words";

/** Its orders' columns (desk chore 5, §3.6; the order §0.9): Placed · Investor · Tokens · Amount · Status, in the picture's px. */
const WIDTHS = ["120px", "240px", "80px", "120px", "100px"] as const;
const COLUMNS = TABLE_WORDS.offeringOrders.map((label, index) => ({ label, width: WIDTHS[index] }));

/**
 * An offering's page, for its operator (SPEC-0003 step 6; desk chore 5, §3.6).
 *
 * THE TENANT IS THE DESK'S (desk chore 1): `deskAt` binds the operator the URL
 * names against the person's own standing, and `offeringAt` reads the offering
 * under it and admits the owner, an admin, or the issuer seat on its asset.
 * The `offeringId` in the URL is a lookup key
 * with no authority attached: an id belonging to another tenant reads nothing
 * under the desk and lands on `notFound()`, as every refusal does. An admitted
 * reader's offering with no orders is a page that says so (addendum 1, item 8).
 *
 * BENEATH ITS ASSET SINCE DESK CHORE 4 (§2.5): `/assets/[assetId]/offerings/
 * [offeringId]`, so the pathname carries the asset and the menu marks it. The
 * address's asset is PROVED against the offering's own (`readOffering` says
 * it): another asset's offering under this address is the one refusal, the
 * owner's too. The old address answers a permanent redirect here, after the
 * same resolution.
 *
 * ITS HEAD (desk chore 3, §5; addendum 1; desk chore 4): the offering's name,
 * once, beneath its ancestors — *Legal entities › the entity › the asset* for
 * the owner or an admin, *the asset* for the issuer seat, each a link
 * (`offeringTrail`) — and beneath it the facts line (desk chore 5).
 *
 * THE OFFERING FIRST, THEN WHAT IT PRODUCED (desk chore 5; the charter's §2a
 * rule 1): a *Terms* card — its stored word in a pill, the marketplace, the
 * price per token, the tokens offered, the ruleset (a link to the library's
 * entry for a holder of the operator, the words alone for the issuer seat,
 * whom the library refuses; *not yet pinned* for a draft) and the mediator
 * requirement with its reason, which the Offerings row lets go — read through
 * the Offerings tab's own read picked by id (the order §0.5: no new read;
 * `readOffering` carries no terms). Then its orders as a table, each row's
 * Placed day a link to the order's page, newest first, said in the card's
 * head where there is a table to describe; the cut line where the page was
 * cut, the sentence where there are none.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function OfferingOrdersPage({
  params,
}: {
  params: Promise<{ slug: string; assetId: string; offeringId: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  // DECIDED OUTSIDE ANY `try`: `notFound()` works by throwing (Framework traps).
  const { slug, assetId, offeringId } = await params;
  const desk = await deskAt(session.userId, slug);
  const at = desk ? await offeringAt(desk, offeringId) : null;
  // THE ADDRESS'S ASSET IS THE OFFERING'S OWN, or this is the one refusal.
  if (!at || at.offering.assetId !== assetId) notFound();
  const [page, offerings] = await Promise.all([
    listOrdersForOffering(at.desk.tenantId, offeringId),
    listAssetOfferings(at.desk, at.offering.assetId),
  ]);
  const offering = offerings.find((row) => row.id === offeringId);
  // ONE OF ITS ASSET'S OFFERINGS, proved above — and if ever it is not among them, the one sentence, never a 500.
  if (!offering) notFound();

  const version = offering.status === "draft" ? null : offering.rulesetVersion;
  const terms: [string, React.ReactNode][] = [
    [TABLE_WORDS.terms[0], offering.marketplace],
    [TABLE_WORDS.terms[1], pricePerToken(offering)],
    [TABLE_WORDS.terms[2], num(offering.tokensOffered)],
    [
      TABLE_WORDS.terms[3],
      version === null ? (
        ISSUER_WORDS.notYetPinned
      ) : at.holdsOperator ? (
        // THE LIBRARY'S ENTRY for a holder of the operator — the words alone for the issuer seat, whom the library refuses.
        <a href={`${rulesetsPath(at.operator.slug)}#${version}`} className="underline underline-offset-4">
          {version}
        </a>
      ) : (
        version
      ),
    ],
    [TABLE_WORDS.terms[4], requirementLine(offering.requirement)],
  ];

  return (
    <main className="flex flex-col gap-4">
      <PageHeader crumb={offeringTrail(at, offeringId, "offering")} title={at.offering.name} facts={offeringMeta(offering, at.offering.assetName)} />

      <Card title={TABLE_WORDS.termsTitle} aside={<Pill word={offering.status} />}>
        <dl className="flex flex-col gap-2">
          {terms.map(([key, value]) => (
            <div key={key} className="flex gap-4">
              <dt className="w-28 shrink-0 text-neutral-600">{key}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </Card>

      <Card title={ASSET_WORDS.tabs.orders} aside={page.rows.length > 0 ? ordersAside(page.rows.length) : null}>
        {page.rows.length === 0 ? (
          <p className="text-neutral-600">{ISSUER_WORDS.noOrders}</p>
        ) : (
          <Table
            cols={COLUMNS}
            rows={page.rows.map((order) => ({
              key: order.id,
              cells: offeringOrderCells(order, { evidenceHref: orderPath(at.operator.slug, at.offering.assetId, order.id) }),
            }))}
          />
        )}
        {/* NO SILENT CAPS — see `ORDER_PAGE_SIZE`. On an audit surface a list that
            quietly stops is the whole failure: the operator reads "these are the
            orders" and it is not true. */}
        {page.truncated ? <p className="text-xs text-neutral-500">{offeringOrdersCutLine(ORDER_PAGE_SIZE)}</p> : null}
      </Card>
    </main>
  );
}
