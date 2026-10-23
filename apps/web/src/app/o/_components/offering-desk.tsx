import { cache } from "react";
import {
  type Desk,
  type DeskOffering,
  type DeskOperator,
  DeskRefusal,
  listDeskCards,
  listStanding,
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

/**
 * The desk at `slug` — or null for the one refusal, so the page decides its
 * `notFound()` outside any `try`.
 *
 * ONE READ PER DOCUMENT REQUEST (W3 §4.1; addendum 1, ruling 11): wrapped in
 * React's `cache`, so the shell's layout and the page beneath it share the
 * one `resolveDesk` — deduped within a render in the server build, a
 * passthrough in vitest (the Builder's Q2), which is why the smoke, not a
 * unit test, is what sees it. The memo lives HERE, in the app: `platform`
 * stays free of React, and the actions call `resolveDesk` themselves, where
 * there is no render to share.
 */
export const deskAt = cache(async (userId: string, slug: string): Promise<Desk | null> =>
  resolveDesk(userId, slug).catch((cause: unknown) => {
    if (cause instanceof DeskRefusal) return null;
    throw cause;
  }),
);

/**
 * THE PERSON'S STANDING, ONCE PER REQUEST (desk chore 3, §1): the profile
 * block's operators, read by the shell on every page under the slug —
 * `listStanding` reads the person's own rows under `withUser`, then each
 * operator under its own context. Memoised as `deskAt` is, by the user id.
 */
export const standingAt = cache((userId: string) => listStanding(userId));

/**
 * THE DESK'S CARDS, ONCE PER REQUEST (desk chore 3, §1): the shell's YOUR
 * ASSETS and the Desk page's cards are one read. Keyed by the desk ITSELF —
 * `cache` compares arguments by identity, and `deskAt` hands the layout and
 * the page the same object within a request, so the second call is the
 * first's answer. `listDeskCards` reads nothing but the desk it is given.
 */
export const deskCardsAt = cache((desk: Desk) => listDeskCards(desk));

/** What an admitted reader's orders page is drawn from. */
export interface OfferingAt {
  desk: Desk;
  offering: DeskOffering;
  operator: DeskOperator;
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
export async function offeringAt(desk: Desk, offeringId: string): Promise<OfferingAt | null> {
  const offering = await readOffering(desk, offeringId);
  if (!offering || !admitted(desk, offering.assetId)) return null;
  const operator = await readDeskOperator(desk);
  return {
    desk,
    offering,
    operator,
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
