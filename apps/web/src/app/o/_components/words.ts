/**
 * THE DESK'S, THE CHOOSER'S AND THE ASSET PAGE'S WORDS (SPEC-0005 C1b, C1c),
 * in one home so the tests read them from here rather than retyping them
 * (rule 15), and so the translation from the module's facts to the reader's
 * line happens on the server before any component (rule 19): a server
 * component's props are published in the RSC payload whether or not they
 * render. The asset page's sentences are the brief's, verbatim, and its page
 * test asserts them as the brief has them.
 */
import { judgedPhrase, raisedLine, stamp } from "@/app/signed-in/issuance/_components/ingested-section";
import { CHAIN_STATUS_WORDS, truncate } from "@/app/signed-in/issuance/_components/shared";
import { assertCurrency, formatMoney } from "@/modules/ledger";
import type {
  AssetOffering,
  AssetSeat,
  AssetTabId,
  CaseFile,
  CaseParty,
  CaseVerdict,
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
 * referral" and what decided it — the order's own verdict, for one born
 * carrying it (R-11), else what the settlement-time verdict said, if
 * anything has; a settlement raised by others reads the operator's refusal,
 * or that it awaits one. A refusal carries its codes.
 */
export function groundsWords(row: Pick<MediationRow, "kind" | "verdict">): string {
  const verdict = row.verdict;
  if (row.kind === "issuance") {
    if (!verdict) return `${MEDIATE_WORDS.noReferral} · not yet judged at settlement time`;
    if (verdict.action === "INVEST" && verdict.allowed) return `${MEDIATE_WORDS.noReferral} · allowed at order time (level 1)`;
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

/** The case file's fixed words (SPEC-0005 C2, the charter's M-2). */
export const CASE_WORDS = {
  caseFile: "Case file",
  referral: "referral: none — the referral policy is not built yet",
  legs: "legs",
  legsNotRead: "legs: not yet read back",
  evidence: "evidence",
  noEvidence: "evidence: none yet",
  subscan: "open on subscan",
  chainAnswer: "the chain's answer beside ours",
  noDecision: "no decision recorded yet",
  holds: "prior decisions and holds: none",
  exception: "open exception on this asset: none — the audit's checks arrive in C3",
  actNext: "the mediator's own act — affirm, refuse, hold — arrives next.",
  close: "close the case file",
} as const;

/** One evidence row's line and the independent witness for it, by block number (the panels' link). */
export interface EvidenceLine {
  text: string;
  href: string;
}

/**
 * THE CASE FILE, IN LINES (M-2) — made on the server like the queue's, so only
 * the reader's words cross into the markup. The chain's answer for a
 * settlement raised by others travels as the three facts the operator's
 * `ChainAnswer` reads, so the two surfaces say it the same way.
 */
export interface CaseFileView {
  heading: string;
  facts: string[];
  /** Empty while the legs are not read back. */
  legs: string[];
  /** Empty while nothing is recorded. */
  evidence: EvidenceLine[];
  /** For a settlement raised by others: ours in words, and the chain's witness when we have decided; null for an issuance. */
  answer: { ours: string; witness: CaseFile["chainAnswer"]; chain: string } | null;
  closing: string[];
}

/** A verdict as the case cites it: action · letter · reasons · ruleset. */
function verdictWords(verdict: CaseVerdict): string {
  const reasons = verdict.reasons.length > 0 ? verdict.reasons.join(", ") : "none";
  const ruleset = verdict.rulesetVersion ? `ruleset ${verdict.rulesetVersion}` : "no ruleset";
  return `${verdict.action} · ${verdict.allowed ? "allowed" : "refused"} · reasons: ${reasons} · ${ruleset}`;
}

/** The chain's status byte in the operator's words (one home, `CHAIN_STATUS_WORDS`), without its "chain:" label. */
function chainStatusWords(status: number | null): string {
  if (status === null) return "none published yet";
  return (CHAIN_STATUS_WORDS[status] ?? `chain: ${status}`).replace(/^chain: /, "");
}

/** Whether the two verdicts drifted (charter §2): the reasons, the ruleset version, or both. */
function driftWords(file: CaseFile): string {
  if (file.kind === "external") return "drift: not applicable — raised by others, one verdict";
  if (!file.orderVerdict) return "drift: not assessable — no order-time verdict";
  // BORN UNDER THE ORDER'S OWN VERDICT (R-11): nothing will judge it at settlement time.
  if (!file.settlementVerdict && file.decision?.action === "INVEST") return "drift: not assessable — no settlement-time verdict";
  if (!file.settlementVerdict || !file.drift) return "drift: not assessable — no settlement-time verdict yet";
  const versions = `${file.orderVerdict.rulesetVersion ?? "none"} to ${file.settlementVerdict.rulesetVersion ?? "none"}`;
  if (file.drift.reasons && file.drift.ruleset) return `drift: the reasons and the ruleset changed, ${versions}`;
  if (file.drift.ruleset) return `drift: the ruleset changed, ${versions}`;
  if (file.drift.reasons) return "drift: the reasons changed";
  return "drift: none";
}

/** The case file as the panel prints it, top to bottom. */
export function caseFileView(file: CaseFile): CaseFileView {
  const facts = [
    `reference ${file.settlementRef ? truncate(file.settlementRef) : "not yet recorded"}`,
    raisedLine(file.clock === "chain" ? file.raisedAt : null, file.raisedAt),
    `chain status: ${chainStatusWords(file.chainStatus)}`,
  ];
  if (file.kind === "issuance") {
    facts.push(
      file.order
        ? `order: ${tokensWords(file.order.tokens)} · ${formatMoney({ amount: file.order.consideration.amountMinor, currency: assertCurrency(file.order.consideration.currency) })} · by ${file.order.investor} · placed ${stamp(file.order.placedAt)} UTC`
        : "order: not recorded",
      file.orderVerdict ? `order-time verdict: ${verdictWords(file.orderVerdict)}` : "order-time verdict: not recorded",
      file.settlementVerdict
        ? `settlement-time verdict: ${verdictWords(file.settlementVerdict)}`
        : file.decision?.action === "INVEST"
          ? "settlement-time verdict: not yet judged — level 1 affirmed against the order-time verdict"
          : "settlement-time verdict: not yet judged",
    );
  } else {
    facts.push(
      "order: none — raised by others",
      "order-time verdict: none — raised by others",
      file.settlementVerdict ? `the operator's verdict: ${verdictWords(file.settlementVerdict)}` : "the operator's verdict: none yet — awaiting a verdict",
    );
  }
  facts.push(driftWords(file), CASE_WORDS.referral);

  const legs = file.legs.map(
    (leg) =>
      `leg ${leg.legId} · ${tokensWords(leg.tokens)} · from ${partyWords(leg.from)} to ${partyWords(leg.to)} · ` +
      `sender ${leg.senderStatus} · receiver ${leg.receiverStatus} · mediator ${leg.mediatorStatus}`,
  );
  const evidence = file.evidence.map((row) => ({
    text: [
      row.step,
      `block ${row.blockNumber.toString()}`,
      `extrinsic ${row.extrinsicHash ? truncate(row.extrinsicHash) : "not reported"}`,
      row.events,
      // THE ACT'S CLOCK leads (PR 11, 9(a)); a correction is counted, not dated here.
      `observed ${stamp(row.firstObservedAt)} UTC`,
      ...(row.superseded > 0 ? [`${row.superseded} earlier row${row.superseded === 1 ? "" : "s"} superseded`] : []),
    ].join(" · "),
    href: `https://polymesh-testnet.subscan.io/block/${row.blockNumber.toString()}`,
  }));

  const decided = file.decision;
  const answer =
    file.kind === "external"
      ? {
          ours: `ours: ${decided ? judgedPhrase(decided.allowed) : "no verdict recorded yet"}`,
          witness: decided ? file.chainAnswer : null,
          chain: `the chain: ${file.chainStatus === null ? "no status published yet" : chainStatusWords(file.chainStatus)}`,
        }
      : null;
  // AN ISSUANCE ALLOWED IS THE PLATFORM AFFIRMING (chain chore 1, R-10):
  // level 1 signs a clean case against the verdict the action names — INVEST
  // at order time, SETTLE where the operator's recovery judged at settlement
  // time. A refusing one is never auto-affirmed (the ratchet); only the
  // operator's own hand (`platform-reject.mts`) records one, so it reads as
  // the operator's refusal and never as "affirmed".
  //
  // AND UNDER THE ORDER-TIME VERDICT IT WAITS FOR THE MEDIATOR (R-11): a
  // settlement is born carrying INVEST, so "affirmed" is said only once the
  // mediator's leg reads so — never from the moment `settle` drains.
  const mediatorAffirmed = file.legs.length > 0 && file.legs.every((leg) => leg.mediatorStatus === "affirmed");
  const decision = !decided
    ? CASE_WORDS.noDecision
    : file.kind === "issuance" && decided.action === "INVEST" && decided.allowed && !mediatorAffirmed
      ? "decision pending — level 1 affirms against the order-time verdict once both parties have affirmed"
      : `decision recorded: ${decided.action} · ${decided.allowed ? "allowed" : "refused"} — ` +
        (file.kind === "issuance" && decided.allowed
          ? "the platform affirmed against it (level 1)"
          : `the operator's ${decided.allowed ? "verdict" : "refusal"}`);

  return {
    heading: `${CASE_WORDS.caseFile} · ${file.kind} · ${file.state}`,
    facts,
    legs,
    evidence,
    answer,
    closing: [decision, CASE_WORDS.holds, CASE_WORDS.exception, CASE_WORDS.actNext],
  };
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
