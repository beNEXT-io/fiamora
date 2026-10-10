import {
  type Desk,
  type DeskOffering,
  type DeskOperator,
  DeskRefusal,
  displayNameOf,
  ownsOrAdministers,
  readDeskOperator,
  readOffering,
  resolveDesk,
} from "@/modules/platform";
import { Crumbs } from "./crumbs";
import { admitted, issuanceAt } from "./operator-form";
import { ASSET_WORDS, ISSUER_WORDS } from "./words";

/**
 * THE TWO ORDERS PAGES' COMMON GROUND (desk chore 1): an offering's orders and
 * an order's evidence both bind the operator the URL names, read the offering
 * under that desk, and admit the owner, an admin, or the issuer seat on the
 * offering's asset (addendum 1, item 7) — and both draw the crumb by what the
 * reader holds (item 9). Written once here rather than twice.
 */

/** The desk at `slug` — or null for the one refusal, so the page decides its `notFound()` outside any `try`. */
export async function deskAt(userId: string, slug: string): Promise<Desk | null> {
  return resolveDesk(userId, slug).catch((cause: unknown) => {
    if (cause instanceof DeskRefusal) return null;
    throw cause;
  });
}

/** What an admitted reader's orders page is drawn from. */
export interface OfferingAt {
  desk: Desk;
  offering: DeskOffering;
  operator: DeskOperator;
  displayName: string | null;
  /** `/o/<slug>`, encoded once. */
  operatorAt: string;
  /** The owner or an admin — who is offered the issuance page; a seat is not. */
  holdsOperator: boolean;
}

/**
 * The offering, read under `desk`, for a reader admitted to it — or null for
 * an offering that is another operator's, nobody's or not an id, and for a
 * reader the gate refuses: one refusal for all of them.
 */
export async function offeringAt(desk: Desk, userId: string, offeringId: string): Promise<OfferingAt | null> {
  const offering = await readOffering(desk, offeringId);
  if (!offering || !admitted(desk, offering.assetId)) return null;
  const [operator, displayName] = await Promise.all([readDeskOperator(desk), displayNameOf(userId)]);
  return {
    desk,
    offering,
    operator,
    displayName,
    operatorAt: `/o/${encodeURIComponent(operator.slug)}`,
    holdsOperator: ownsOrAdministers(desk),
  };
}

/**
 * *Desk › Issuance › the offering* for the owner or an admin; *Desk › the
 * asset › the offering* for the issuer seat, to whom the issuance page would
 * say no. On an order's page the offering is a link and the order follows.
 */
export function OfferingCrumbs({ at, offeringId, order }: { at: OfferingAt; offeringId: string; order?: string }) {
  return (
    <Crumbs
      trail={[
        { text: ASSET_WORDS.desk, href: `${at.operatorAt}/desk` },
        at.holdsOperator
          ? { text: ISSUER_WORDS.issuance, href: issuanceAt(at.operator.slug) }
          : { text: at.offering.assetName, href: `${at.operatorAt}/assets/${at.offering.assetId}` },
        order === undefined
          ? { text: at.offering.name }
          : { text: at.offering.name, href: `${at.operatorAt}/offerings/${offeringId}` },
        ...(order === undefined ? [] : [{ text: order }]),
      ]}
    />
  );
}
