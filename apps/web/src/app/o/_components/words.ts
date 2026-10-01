/**
 * THE DESK'S AND THE CHOOSER'S WORDS (SPEC-0005 C1b), in one home so the
 * tests read them from here rather than retyping them (rule 15), and so the
 * translation from the module's facts to the reader's line happens on the
 * server before any component (rule 19): a server component's props are
 * published in the RSC payload whether or not they render.
 */
import type { DeskCard, OperatorStanding, SeatRole } from "@/modules/platform";

/** The charter's sentence (SPEC-0005 §1, the brief's click 3): what decides a desk. */
export const DESK_SENTENCE =
  "What you can do here is decided by the seats you hold, asset by asset — not by your login.";

export const CARD_WORDS = {
  supply: "supply",
  notYetTokenised: "not yet tokenised",
  chainAsset: "chain asset",
} as const;

export const CHOOSER_WORDS = {
  seats: "Where you hold seats",
  invest: "Where you invest",
  none: "None.",
  noSeat: "no seat",
} as const;

/** The roles in the order the pills and the lines read: issuer · mediator · auditor. */
const ROLE_ORDER: readonly SeatRole[] = ["issuer", "mediator", "auditor"];

/** A card's second line: issuer of record · instrument · supply N · tokenised or not. */
export function cardLine(card: DeskCard): string {
  const chain = card.chain
    ? `${CARD_WORDS.chainAsset} #${card.chain.onChainAssetId} · ${card.chain.code}`
    : CARD_WORDS.notYetTokenised;
  return `${card.issuerOfRecord} · ${card.instrument} · ${CARD_WORDS.supply} ${card.supply} · ${chain}`;
}

/** A chooser row's line: the membership, then the seats by role — or "no seat". */
export function standingLine(operator: OperatorStanding): string {
  const parts: string[] = [];
  if (operator.membership) parts.push(operator.membership);
  const held = ROLE_ORDER.filter((role) => operator.seats[role] > 0).map(
    (role) => `${role} on ${operator.seats[role]}`,
  );
  parts.push(...(held.length > 0 ? held : [CHOOSER_WORDS.noSeat]));
  return parts.join(" · ");
}
