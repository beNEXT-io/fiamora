import { cache } from "react";
import {
  type Desk,
  type DeskOffering,
  type DeskOperator,
  DeskRefusal,
  listAssets,
  listDeskCards,
  listLegalEntities,
  listStanding,
  ownsOrAdministers,
  readDeskOperator,
  readOffering,
  resolveDesk,
} from "@/modules/platform";
import type { Crumb } from "./crumbs";
import { admitted } from "./operator-form";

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

/**
 * THE OPERATOR'S ENTITIES AND ITS ASSETS, ONCE PER REQUEST (desk chore 4,
 * §1): the menu's tree for the owner or an admin, and the pages that list the
 * same rows, are one read of each. Keyed by the desk itself, as
 * `deskCardsAt` is, and read under its tenant — asked for only once the
 * caller has seen `ownsOrAdministers`. By name, the lists' own order: the
 * tree does not sort them again.
 */
export const entitiesAt = cache((desk: Desk) => listLegalEntities(desk.tenantId));
export const assetsAt = cache((desk: Desk) => listAssets(desk.tenantId));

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

/** Which of the two orders pages a trail leads to: an offering's own, or one of its orders. */
export type OfferingPage = "offering" | "order";

/**
 * THE PAGE'S ANCESTORS BELOW ITS SECTION (desk chore 3, §5 and addendum 1),
 * which the page's header takes as its crumb — every step a link, and never
 * the page itself, whose name is its heading. For the owner or an admin an
 * offering sits beneath Issuance in the menu, so an offering's page has no
 * ancestor there (`[]`, no crumb) and an order's has its offering. For the
 * issuer seat, whose menu has no Issuance and whose YOUR ASSETS the layout
 * cannot mark here, the asset leads: the asset on an offering's page, the
 * asset and the offering on an order's.
 *
 * It replaces desk chore 1's `OfferingCrumbs`, which drew *Desk › Issuance ›*
 * or *Desk › the asset ›* ahead of the page's own name: the header draws the
 * trail now, and the name once, as the title.
 */
export function offeringTrail(at: OfferingAt, offeringId: string, page: OfferingPage): Crumb[] {
  const asset: Crumb[] = at.holdsOperator
    ? []
    : [{ text: at.offering.assetName, href: `${at.operatorAt}/assets/${at.offering.assetId}` }];
  return page === "order" ? [...asset, { text: at.offering.name, href: `${at.operatorAt}/offerings/${offeringId}` }] : asset;
}
