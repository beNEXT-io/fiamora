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
import { admitted, assetPath, entitiesPath, entityPath, offeringPath } from "./operator-form";
import { ISSUER_WORDS } from "./words";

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
export const deskAt = cache(async (userId: string, slug: string): Promise<Desk | null> => resolveDesk(userId, slug).catch(refusalToNull));

/**
 * A REFUSAL IS AN ANSWER, NOT A FAULT: it becomes the page's one 404 — and
 * anything else is rethrown. Spelled once (desk chore 6; rule 9): the desk's
 * read above, the asset page's and the seats page's reads of the asset and
 * the tabs' records.
 */
export function refusalToNull(cause: unknown): null {
  if (cause instanceof DeskRefusal) return null;
  throw cause;
}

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
  /** The owner or an admin — whose menu draws the tree; a seat's does not. */
  holdsOperator: boolean;
  /** The asset's issuer of record, for the owner's or an admin's crumb (desk chore 4); null for a seat, whose trail starts at the asset. */
  entity: { id: string; name: string } | null;
}

/**
 * The offering, read under `desk`, for a reader admitted to it — or null for
 * an offering that is another operator's, nobody's or not an id, and for a
 * reader the gate refuses: one refusal for all of them.
 *
 * FOR THE OWNER OR AN ADMIN, ITS ASSET'S ENTITY TOO (desk chore 4): the
 * tree's two reads, the shell's own (`assetsAt`, `entitiesAt`), so the crumb
 * can name the asset's ancestors. A same-tenant key, so the entity is always
 * there — and if it ever is not, the one refusal, never a 500 (the order §11).
 */
export async function offeringAt(desk: Desk, offeringId: string): Promise<OfferingAt | null> {
  const offering = await readOffering(desk, offeringId);
  if (!offering || !admitted(desk, offering.assetId)) return null;
  const holdsOperator = ownsOrAdministers(desk);
  const [operator, assets, entities] = await Promise.all([
    readDeskOperator(desk),
    holdsOperator ? assetsAt(desk) : Promise.resolve([]),
    holdsOperator ? entitiesAt(desk) : Promise.resolve([]),
  ]);
  const legalEntityId = assets.find((asset) => asset.id === offering.assetId)?.legalEntityId;
  const entity = entities.find((row) => row.id === legalEntityId);
  if (holdsOperator && !entity) return null;
  return {
    desk,
    offering,
    operator,
    operatorAt: `/o/${encodeURIComponent(operator.slug)}`,
    holdsOperator,
    entity: entity ? { id: entity.id, name: entity.legalName } : null,
  };
}

/** Which of the two orders pages a trail leads to: an offering's own, or one of its orders. */
export type OfferingPage = "offering" | "order";

/**
 * THE PAGE'S ANCESTORS (desk chore 3, §5 and addendum 1; desk chore 4, §2.5),
 * which the page's header takes as its crumb — every step a link, and never
 * the page itself, whose name is its heading. The two pages sit beneath their
 * asset now, so the trail is the tree's: for the owner or an admin *Legal
 * entities › the entity › the asset* on an offering's page, and the offering
 * after them on an order's; for the issuer seat, whose way in is the menu's
 * YOUR ASSETS, the asset alone, and the offering after it on an order's.
 * `offeringTrail` grew a level and lost nothing.
 */
export function offeringTrail(at: OfferingAt, offeringId: string, page: OfferingPage): Crumb[] {
  const slug = at.operator.slug;
  const asset: Crumb = { text: at.offering.assetName, href: assetPath(slug, at.offering.assetId) };
  const ancestors: Crumb[] = at.entity
    ? [
        { text: ISSUER_WORDS.legalEntities, href: entitiesPath(slug) },
        { text: at.entity.name, href: entityPath(slug, at.entity.id) },
        asset,
      ]
    : [asset];
  return page === "order" ? [...ancestors, { text: at.offering.name, href: offeringPath(slug, at.offering.assetId, offeringId) }] : ancestors;
}
