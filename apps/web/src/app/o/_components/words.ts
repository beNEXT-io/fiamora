/**
 * THE DESK'S, THE CHOOSER'S AND THE ASSET PAGE'S WORDS (SPEC-0005 C1b, C1c),
 * in one home so the tests read them from here rather than retyping them
 * (rule 15), and so the translation from the module's facts to the reader's
 * line happens on the server before any component (rule 19): a server
 * component's props are published in the RSC payload whether or not they
 * render. The asset page's sentences are the brief's, verbatim, and its page
 * test asserts them as the brief has them.
 */
import { assertCurrency, formatMoney } from "@/modules/ledger";
import type {
  AssetOffering,
  AssetSeat,
  AssetTabId,
  CaseParty,
  DeskCard,
  MediationRow,
  OperatorStanding,
  SeatRole,
} from "@/modules/platform";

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

/** The asset page's words (SPEC-0005 C1c): the crumbs, the strip, the tabs, their bodies. */
export const ASSET_WORDS = {
  desk: "Desk",
  crumb: "›",
  yourSeats: "Your seats",
  seatsOnAsset: "Seats on this asset",
  none: "none",
  noSeat: "no seat",
  hideGhosts: "hide ghosts",
  showGhosts: "show ghosts",
  noSeatOnAsset: "You belong to this operator but hold no seat on this asset.",
  tabs: { issue: "Issue", mediate: "Mediate", audit: "Audit" } satisfies Record<AssetTabId, string>,
  audit: "Audit arrives in C3 — the cap table at a block, the supply check, verdict coverage, exceptions.",
  offerings: "Offerings",
  noOfferings: "none yet",
  issuance: "Tokenize and manage offerings on the issuance page →",
} as const;

/**
 * THE MEDIATE TAB'S WORDS (SPEC-0005 C2): the queue's lines (M-1) — the case
 * file's are below them. Codes and grounds, never the investor's words: this
 * is the mediator's surface, and a state reads as its code (`pending`,
 * `settled`, `rejected`, `reverted`), a verdict as its action and reasons.
 */
export const MEDIATE_WORDS = {
  readOnly: "Read-only: the mediator's own act — affirm, refuse, hold — arrives next.",
  queue: "Every settlement in this asset, oldest first; nothing is hidden.",
  empty: "No settlements in this asset yet.",
  notHeld: "not held",
  unknownParty: "someone not on your books",
  partiesNotRead: "parties not yet read back",
  amountNotRead: "amount not yet read back",
  awaiting: "awaiting a verdict",
  noReferral: "no referral",
} as const;

/** How long a case has waited, in the largest whole unit: `12 min`, `9 h`, `3 d`. Never rounded up. */
export function ageWords(raisedAt: Date, now: Date): string {
  const minutes = Math.floor((now.getTime() - raisedAt.getTime()) / 60_000);
  if (minutes < 1) return "under a minute";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours} h`;
  return `${Math.floor(hours / 24)} d`;
}

/** A party by name, or the words for one the platform does not know. */
export function partyWords(party: CaseParty): string {
  return party.kind === "unknown" ? MEDIATE_WORDS.unknownParty : party.name;
}

/** `40 tokens`, `1 token`. */
export function tokensWords(tokens: bigint): string {
  return `${tokens.toString()} token${tokens === 1n ? "" : "s"}`;
}

/** A verdict's reasons as its codes — the operator's citation — or that it gave none. */
export function codesWords(reasons: readonly string[]): string {
  return reasons.length > 0 ? reasons.join(", ") : "no codes";
}

/**
 * THE GROUNDS (M-1), from the verdict that decides the case. The referral
 * policy is not built (W1), so nothing is referred: an issuance reads "no
 * referral" and what the settlement-time verdict said, if anything has; a
 * settlement raised by others reads the operator's refusal, or that it awaits
 * one. A refusal carries its codes.
 */
export function groundsWords(row: Pick<MediationRow, "kind" | "verdict">): string {
  const verdict = row.verdict;
  if (row.kind === "issuance") {
    if (!verdict) return `${MEDIATE_WORDS.noReferral} · not yet judged at settlement time`;
    return verdict.allowed
      ? `${MEDIATE_WORDS.noReferral} · allowed at settlement time`
      : `refused at settlement time · ${codesWords(verdict.reasons)}`;
  }
  if (!verdict) return MEDIATE_WORDS.awaiting;
  return `${verdict.allowed ? "allowed" : "refused"} · ${codesWords(verdict.reasons)}`;
}

/**
 * ONE ROW OF THE QUEUE (M-1), in one line: kind · state · parties · amount ·
 * grounds · age · held-by. An issuance's amount carries what the order agreed,
 * through the currency registry like every amount (iron rule 1).
 */
export function queueRowLine(row: MediationRow, now: Date): string {
  const parties = row.parties
    ? `from ${partyWords(row.parties.from)} to ${partyWords(row.parties.to)}` +
      (row.moreLegs > 0 ? ` and ${row.moreLegs} more leg${row.moreLegs === 1 ? "" : "s"}` : "")
    : MEDIATE_WORDS.partiesNotRead;
  const amount =
    row.tokens === null
      ? MEDIATE_WORDS.amountNotRead
      : row.consideration
        ? `${tokensWords(row.tokens)} · ${formatMoney({ amount: row.consideration.amountMinor, currency: assertCurrency(row.consideration.currency) })}`
        : tokensWords(row.tokens);
  return [row.kind, row.state, parties, amount, groundsWords(row), `age ${ageWords(row.raisedAt, now)}`, MEDIATE_WORDS.notHeld].join(" · ");
}

/** The roles in the order the pills and the lines read: issuer · mediator · auditor. */
const ROLE_ORDER: readonly SeatRole[] = ["issuer", "mediator", "auditor"];

/** A card's second line: issuer of record · instrument · supply N · tokenised or not. */
export function cardLine(card: DeskCard): string {
  const chain = card.chain
    ? `${CARD_WORDS.chainAsset} #${card.chain.onChainAssetId} · ${card.chain.code}`
    : CARD_WORDS.notYetTokenised;
  return `${card.issuerOfRecord} · ${card.instrument} · ${CARD_WORDS.supply} ${card.supply} · ${chain}`;
}

/** The strip's first line: the person's own roles on this asset, in the roles' order — or none. */
export function yourSeatsLine(roles: readonly SeatRole[]): string {
  const held = ROLE_ORDER.filter((role) => roles.includes(role));
  return `${ASSET_WORDS.yourSeats}: ${held.length > 0 ? held.join(" · ") : ASSET_WORDS.none}`;
}

/** The strip's second line: every live seat on the asset, oldest grant first — name · roles — or none. */
export function seatsOnAssetLine(seats: readonly AssetSeat[]): string {
  const listed = seats.map((seat) => `${seat.name} · ${seat.roles.join(", ")}`);
  return `${ASSET_WORDS.seatsOnAsset}: ${listed.length > 0 ? listed.join(" · ") : ASSET_WORDS.none}`;
}

/** A ghost tab's label: the tab, then why it is not live. */
export function ghostLabel(tab: AssetTabId): string {
  return `${ASSET_WORDS.tabs[tab]} · ${ASSET_WORDS.noSeat}`;
}

/** An offering's line on the Issue tab: name · marketplace · status. */
export function offeringLine(offering: AssetOffering): string {
  return `${offering.name} · ${offering.marketplace} · ${offering.status}`;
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
