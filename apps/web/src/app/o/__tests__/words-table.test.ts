/**
 * SPEC-0005 DESK CHORE 5 — THE WORDS TABLE (the brief §3.9; the order §6).
 *
 * Every sentence this chore writes, with its variants, as a table the tests
 * run: the charter's §2a rule 4 — *a sentence is a function of the record and
 * nothing else; its variants a table the tests run*. A sentence that is not in
 * this table is not a sentence the desk says. The rows are the brief's, row
 * for row; where this chore needed a sentence the brief did not give, its row
 * is here first and named so (§11).
 *
 * Pure: no database, no page. The clocks run on fixed UTC instants, so the
 * table reads the same on every machine.
 *
 * DESK CHORE 6 (the brief §3.9; the order §1, §5): the seats' sentences — the
 * Overview's card, the seats page's three tables and its invite card, the two
 * act pages — row for row; the two rows §3.9 implies but does not name
 * (`invitedCell`, `invitationRecordState`, the withdraw page's record) here
 * first and named so (the order §10).
 *
 * DESK CHORE 7 (the brief §3.9; addendum 1): the On chain card, the evidence
 * page, the Terms card and the Tokenize page, row for row — with the
 * addendum's words: the jobs in the operator's queue (A6), the panel's
 * seconds (A5), the fourth state of the aside (A4), the in-flight findings for
 * everyone (A6), the heading naming the asset (§B), and amber on the evidence
 * page for MISMATCH and DOES NOT MATCH (§C). Two rows §3.9 implies but does
 * not name are here first and named so: `durationWords`, the unit table under
 * `ageWords`, and the Tokenize page's record title.
 */
import { describe, expect, it } from "vitest";
import type { ChainPanelView, ServiceHealth, ServiceObservation } from "@/modules/chain";
import type { AssetOffering, AssetSeat, AssetTab, OfferingRequirement, OperatorOrder, StripInvitation, StripRevoked, StripSeat } from "@/modules/platform";
import {
  EVIDENCE_WORDS,
  ISSUER_WORDS,
  ON_CHAIN_WORDS,
  SEAT_COLUMNS,
  SEAT_WORDS,
  TABLE_WORDS,
  TERMS_WORDS,
  TOKENIZE_WORDS,
  ageWords,
  attestationPeriod,
  burstCell,
  chainAssetCell,
  chainCell,
  clock,
  count,
  day,
  denominatedCell,
  durationWords,
  evidenceTitle,
  evidenceView,
  ghostLabel,
  grantedCell,
  hhmm,
  inFlightAside,
  invitationRecordState,
  invitationStateCell,
  invitationWhen,
  invitedCell,
  isoSecond,
  jobsLine,
  listOf,
  mediatorCell,
  num,
  offeringCells,
  offeringMeta,
  offeringOrderCells,
  offeringOrdersCutLine,
  onChainAside,
  onChainAsOf,
  onChainCardView,
  onChainFindings,
  orderCells,
  ordersAside,
  ordersCutLine,
  orderTitle,
  personCell,
  pricePerToken,
  publishTitle,
  reasonCell,
  requirementLine,
  revokedCell,
  revokeSentence,
  rulesRow,
  seatLinkMask,
  seatsCardLink,
  seatsCardRow,
  seatsTitle,
  settlementsCount,
  subscanBlock,
  supersededWords,
  supplyCell,
  tabLabel,
  termsCardView,
  tokenizeButton,
  tokenizeSentence,
  tokenizeTitle,
  tokensWords,
  unitsCell,
  withdrawSentence,
} from "../_components/words";

const utc = (y: number, m: number, d: number, h = 0, min = 0) => new Date(Date.UTC(y, m - 1, d, h, min));
/** A UTC instant as its fields, so a row's title reads the same on every machine — never a local `Date#toString`. */
type At = readonly [y: number, m: number, d: number, h: number, min: number];
const at = (fields: At) => utc(...fields);

describe("the clocks (§3.1)", () => {
  it.each([
    [[2026, 10, 13, 17, 57], "13 Oct 2026, 17:57 UTC"],
    // THE FIRST OF A MONTH, BEFORE TEN PAST: no leading zero on the day, two digits on the hour and minute.
    [[2027, 1, 1, 0, 5], "1 Jan 2027, 00:05 UTC"],
    [[2026, 12, 31, 23, 59], "31 Dec 2026, 23:59 UTC"],
  ] as [At, string][])("clock(UTC %j) → %s", (when, said) => {
    expect(clock(at(when))).toBe(said);
  });

  it.each([
    [[2026, 10, 13, 17, 57], "13 Oct 2026"],
    [[2027, 1, 1, 0, 5], "1 Jan 2027"],
  ] as [At, string][])("day(UTC %j) → %s", (when, said) => {
    expect(day(at(when))).toBe(said);
  });

  it("hhmm is unchanged — the hour and minute, where the sentence has named the day", () => {
    expect(hhmm(utc(2026, 10, 13, 17, 57))).toBe("17:57");
  });

  // ROWS THE BRIEF DID NOT GIVE (§11): two day-forms this chore's pages print.
  it.each([
    [100n, [2026, 10, 9, 10, 0], "100 tokens · 9 Oct 2026"],
    [1n, [2026, 10, 9, 10, 0], "1 token · 9 Oct 2026"],
    [1250n, [2027, 1, 1, 0, 5], "1,250 tokens · 1 Jan 2027"],
  ] as [bigint, At, string][])("orderTitle(%s tokens, placed UTC %j) → %s — the order's page, its heading", (tokens, placed, said) => {
    expect(orderTitle({ tokens, createdAt: at(placed) })).toBe(said);
  });

  it("attestationPeriod — the Audit tab's attestation line, its two stored days in the body's day", () => {
    expect(attestationPeriod("2026-10-01", "2026-10-25")).toBe("1 Oct 2026 – 25 Oct 2026");
    expect(attestationPeriod("2026-12-31", "2027-01-01")).toBe("31 Dec 2026 – 1 Jan 2027");
  });

  it("every month's word, from the fixed table — the same on every machine, no locale", () => {
    const months = Array.from({ length: 12 }, (_, i) => day(utc(2026, i + 1, 2)).split(" ")[1]);
    expect(months).toEqual(["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]);
  });
});

describe("the helpers (§3.2)", () => {
  it.each([
    [0, "0"],
    [999, "999"],
    [1000, "1,000"],
    [1234567, "1,234,567"],
    [1234567n, "1,234,567"],
  ])("num(%s) → %s", (n, said) => {
    expect(num(n)).toBe(said);
  });

  it.each([
    [0, "no orders"],
    [1, "1 order"],
    [9, "9 orders"],
    [1250, "1,250 orders"],
  ])("count(%s, 'order') → %s", (n, said) => {
    expect(count(n, "order")).toBe(said);
  });

  it("count takes the plural where English needs it", () => {
    expect(count(2, "entity", "entities")).toBe("2 entities");
    expect(count(1, "entity", "entities")).toBe("1 entity");
    expect(count(0, "entity", "entities")).toBe("no entities");
  });

  it.each([
    [[], ""],
    [["Tranche 1"], "Tranche 1"],
    [["Tranche 1", "Series A"], "Tranche 1 and Series A"],
    // NO SERIAL COMMA (§6.5): the house's English is British.
    [["Tranche 1", "Series A", "Series B"], "Tranche 1, Series A and Series B"],
  ])("listOf(%j) → %s", (names, said) => {
    expect(listOf(names)).toBe(said);
  });

  it.each([
    [1n, "1 token"],
    [100n, "100 tokens"],
    [1000n, "1,000 tokens"],
  ])("tokensWords(%s) → %s — count's words", (tokens, said) => {
    expect(tokensWords(tokens)).toBe(said);
  });

  it("rulesRow names its offerings through listOf (§3.2) — the Terms card's rules, where the Overview's Rulesets in use was (desk chore 7)", () => {
    const applies = (names: string[]) => rulesRow("Professional", "2026-09-29.1", names).explainer;
    expect(applies(["Tranche 1"])).toBe("applies to Tranche 1 — who may invest, and how much, on every subscription");
    expect(applies(["Tranche 1", "Series A"])).toBe("applies to Tranche 1 and Series A — who may invest, and how much, on every subscription");
    expect(applies(["Tranche 1", "Series A", "Series B"])).toBe(
      "applies to Tranche 1, Series A and Series B — who may invest, and how much, on every subscription",
    );
  });

  // THE HELPERS REFUSE WHAT THEY CANNOT SAY (the review's finding 3): a fraction, a number past exact, an invalid date,
  // a stored day that is not one — never "NaN undefined NaN" or "1.5" on a page.
  it("num refuses a fraction and a number past exact; day an invalid date; attestationPeriod a stored day that is not one", () => {
    expect(() => num(1.5)).toThrow(RangeError);
    expect(() => num(Number.MAX_SAFE_INTEGER + 2)).toThrow(RangeError);
    expect(() => num(Number.NaN)).toThrow(RangeError);
    expect(() => count(1.5, "order")).toThrow(RangeError);
    expect(() => day(new Date(Number.NaN))).toThrow(RangeError);
    expect(() => clock(new Date(Number.NaN))).toThrow(RangeError);
    expect(() => attestationPeriod("2026-13-01", "2026-10-25")).toThrow(RangeError);
    expect(() => attestationPeriod("1 Oct 2026", "2026-10-25")).toThrow(RangeError);
  });

  it("ageWords is unchanged — the Mediate table's age", () => {
    const now = utc(2026, 10, 25, 12, 0);
    const back = (minutes: number) => new Date(now.getTime() - minutes * 60_000);
    expect(ageWords(back(0.5), now)).toBe("under a minute");
    expect(ageWords(back(5), now)).toBe("5 min");
    expect(ageWords(back(3 * 60), now)).toBe("3 h");
    expect(ageWords(back(22 * 24 * 60), now)).toBe("22 d");
  });
});

describe("the tabs (§3.7)", () => {
  it.each([
    ["offerings", 2, "Offerings · 2"],
    ["orders", 9, "Orders · 9"],
    // A ZERO TOLD ON THE TAB (§6.3): a click saved.
    ["orders", 0, "Orders · 0"],
    ["overview", null, "Overview"],
  ] as const)("tabLabel(%s, %s) → %s", (id, n, said) => {
    expect(tabLabel(id, n)).toBe(said);
  });

  it("a ghost carries no count — ghostLabel unchanged", () => {
    const ghost = (id: AssetTab["id"], reason: AssetTab["reason"]): AssetTab => ({ id, live: false, reason });
    expect(ghostLabel(ghost("offerings", "issuer-or-admin"))).toBe("Offerings · issuer seat or admin");
    expect(ghostLabel(ghost("settlements", "owner-or-admin"))).toBe("Settlements · owner or admin");
    expect(ghostLabel(ghost("audit", "no-seat"))).toBe("Audit · no seat");
  });
});

const PIN = { by: "Martin H.", at: utc(2026, 10, 6, 8, 52) };
const REASON = "this offering's regime requires a review of every subscription";

describe("the requirement (§3.5, §3.6)", () => {
  it.each([
    [null, "—"],
    [{ kind: "before-w1" }, "not required (before W1)"],
    [{ kind: "not-required", reason: REASON, pin: PIN }, "not required"],
    [{ kind: "required", reason: REASON, pin: PIN }, "required — pinned at publication by Martin H., 6 Oct 2026, 08:52 UTC"],
    [{ kind: "required", reason: REASON, pin: null }, "required — pinned at publication"],
  ] as [OfferingRequirement | null, string][])("mediatorCell(%j) — the reason leaves the row: %s", (requirement, said) => {
    expect(mediatorCell(requirement)).toBe(said);
  });

  it.each([
    [{ kind: "before-w1" }, "not required (before W1)"],
    [{ kind: "not-required", reason: REASON, pin: PIN }, `not required — "${REASON}"`],
    [{ kind: "required", reason: REASON, pin: PIN }, `required — "${REASON}" · pinned at publication by Martin H., 6 Oct 2026, 08:52 UTC`],
    [{ kind: "required", reason: REASON, pin: null }, `required — "${REASON}" · pinned at publication`],
    // A ROW THE BRIEF DID NOT GIVE (§11): a draft's Terms card — its requirement is chosen when it publishes.
    [null, "—"],
  ] as [OfferingRequirement | null, string][])("requirementLine(%j) — on the offering's page, with the reason: %s", (requirement, said) => {
    expect(requirementLine(requirement)).toBe(said);
  });
});

/** An offering as the Offerings tab reads it. */
const offering = (over: Partial<AssetOffering>): AssetOffering => ({
  id: "o-1",
  name: "Series A",
  marketplace: "Halford Demo",
  status: "live",
  requirement: { kind: "required", reason: REASON, pin: PIN },
  rulesetVersion: "2026-09-29.1",
  pricePerTokenMinor: 1250n,
  currency: "GBP",
  tokensOffered: 500n,
  ...over,
});
const PAGE = "/o/halford-demo/assets/a-1/offerings/o-1";
const PUBLISH = `${PAGE}/publish`;

describe("the Offerings tab's row (§3.5)", () => {
  it("live: the pill, the name a link to its page, marketplace, price, tokens, ruleset, the mediator cell, nothing last", () => {
    expect(offeringCells(offering({}), { href: PAGE, publishHref: null })).toEqual([
      { pill: "live" },
      { text: "Series A", href: PAGE },
      "Halford Demo",
      "£12.50",
      "500",
      "2026-09-29.1",
      "required — pinned at publication by Martin H., 6 Oct 2026, 08:52 UTC",
      "",
    ]);
  });

  it("a draft, as a holder of the operator reads it: the name as text, — for its ruleset and mediator, Publish last", () => {
    const draft = offering({ status: "draft", requirement: null, rulesetVersion: null, name: "Tranche 2", pricePerTokenMinor: 150n, tokensOffered: 1000n });
    expect(offeringCells(draft, { href: PAGE, publishHref: PUBLISH })).toEqual([
      { pill: "draft" },
      "Tranche 2",
      "Halford Demo",
      "£1.50",
      "1,000",
      "—",
      "—",
      { text: TABLE_WORDS.publish, href: PUBLISH },
    ]);
  });

  it("a draft, as the issuer seat reads it: the same row, the last cell empty — the seat reads, it does not write", () => {
    const draft = offering({ status: "draft", requirement: null, rulesetVersion: null, name: "Tranche 2" });
    const cells = offeringCells(draft, { href: PAGE, publishHref: null });
    expect(cells[0]).toEqual({ pill: "draft" });
    expect(cells[1]).toBe("Tranche 2");
    expect(cells[7]).toBe("");
  });

  it("a draft pinned to a version still says — for its ruleset: a draft's pin is not a publication's", () => {
    const draft = offering({ status: "draft", requirement: null, rulesetVersion: "2026-09-29.1" });
    expect(offeringCells(draft, { href: PAGE, publishHref: null })[5]).toBe("—");
  });

  it.each(["paused", "completed"] as const)("%s: the pill says so; the name links; nothing else differs", (status) => {
    const cells = offeringCells(offering({ status }), { href: PAGE, publishHref: null });
    expect(cells[0]).toEqual({ pill: status });
    expect(cells[1]).toEqual({ text: "Series A", href: PAGE });
    expect(cells.slice(2)).toEqual(offeringCells(offering({}), { href: PAGE, publishHref: null }).slice(2));
  });

  it("the table's columns: seven labelled, the eighth unlabelled", () => {
    expect(TABLE_WORDS.offerings).toEqual(["Status", "Offering", "Marketplace", "Price", "Tokens", "Ruleset", "Mediator", ""]);
  });
});

/** An order as the Orders tab reads it. */
const order = (over: Partial<OperatorOrder & { offeringName: string }>): OperatorOrder & { offeringName: string } => ({
  id: "r-1",
  status: "accepted",
  tokens: 100n,
  amountMinor: 125000n,
  currency: "GBP",
  createdAt: utc(2026, 10, 13, 17, 57),
  verdictId: null,
  decidedAt: null,
  investorEmail: "tom@halford.demo",
  offeringName: "Series A",
  ...over,
});
const EVIDENCE = "/o/halford-demo/assets/a-1/orders/r-1";

describe("the Orders tables (§3.6, §3.7)", () => {
  it("an accepted order on the asset's tab: placed (its evidence one step away), the offering a link, the investor, tokens, the amount through the ledger, the pill", () => {
    expect(orderCells(order({}), { offeringHref: PAGE, evidenceHref: EVIDENCE })).toEqual([
      { text: "13 Oct 2026", href: EVIDENCE },
      { text: "Series A", href: PAGE },
      "tom@halford.demo",
      "100",
      "£1,250.00",
      { pill: "accepted" },
    ]);
  });

  it.each(["returned", "submitted", "refused", "unfilled"] as const)("%s: the pill says so; nothing else differs", (status) => {
    const cells = orderCells(order({ status }), { offeringHref: PAGE, evidenceHref: EVIDENCE });
    expect(cells[5]).toEqual({ pill: status });
    expect(cells.slice(0, 5)).toEqual(orderCells(order({}), { offeringHref: PAGE, evidenceHref: EVIDENCE }).slice(0, 5));
  });

  it("an order on its offering's own page: no offering column — placed, investor, tokens, amount, the pill", () => {
    expect(offeringOrderCells(order({ tokens: 1234n, amountMinor: 185100n }), { evidenceHref: EVIDENCE })).toEqual([
      { text: "13 Oct 2026", href: EVIDENCE },
      "tom@halford.demo",
      "1,234",
      "£1,851.00",
      { pill: "accepted" },
    ]);
  });

  // THE PAIR THAT DIVERGES (rule 20; the review's finding 2): an amount in a currency whose scale and sign are not GBP's —
  // JPY with no fraction, KWD with three and no Latin symbol — so a cell that formatted in GBP could not pass.
  it.each([
    ["JPY", 1250n, "¥1,250"],
    ["KWD", 12345n, "KWD 12.345"],
    ["EUR", 125000n, "€1,250.00"],
  ] as const)("the amount in its own currency, %s, through the ledger's formatter: %s → %s", (currency, amountMinor, said) => {
    expect(orderCells(order({ currency, amountMinor }), { offeringHref: PAGE, evidenceHref: EVIDENCE })[4]).toBe(said);
    expect(offeringOrderCells(order({ currency, amountMinor }), { evidenceHref: EVIDENCE })[3]).toBe(said);
  });

  it("the tables' columns", () => {
    expect(TABLE_WORDS.orders).toEqual(["Placed", "Offering", "Investor", "Tokens", "Amount", "Status"]);
    expect(TABLE_WORDS.offeringOrders).toEqual(["Placed", "Investor", "Tokens", "Amount", "Status"]);
  });

  it("the cut line, unchanged; the asides; the empty sentences", () => {
    expect(ordersCutLine(50)).toBe("Showing each offering's 50 most recent orders; more exist.");
    // A ROW THE BRIEF DID NOT GIVE (§11): the offering's own page's cut line, its words today's, moved into the words.
    expect(offeringOrdersCutLine(50)).toBe("Showing the 50 most recent orders for this offering.");
    expect(TABLE_WORDS.ordersAside).toBe("newest first · every order across the asset's offerings");
    expect(ordersAside(4)).toBe("newest first · 4");
    expect(ordersAside(1250)).toBe("newest first · 1,250");
    expect(ISSUER_WORDS.noOrders).toBe("No orders yet.");
    expect(TABLE_WORDS.noneYet).toBe("None yet.");
  });
});

describe("the offering's page (§3.6) and the publish page (§3.5)", () => {
  it("the price per token, through the ledger's formatter — in its own currency, never GBP's by assumption", () => {
    expect(pricePerToken({ pricePerTokenMinor: 150n, currency: "GBP" })).toBe("£1.50 per token");
    expect(pricePerToken({ pricePerTokenMinor: 150n, currency: "JPY" })).toBe("¥150 per token");
    expect(pricePerToken({ pricePerTokenMinor: 1500n, currency: "KWD" })).toBe("KWD 1.500 per token");
    // …and the Offerings row's price cell the same way.
    expect(offeringCells(offering({ pricePerTokenMinor: 150n, currency: "JPY" }), { href: PAGE, publishHref: null })[3]).toBe("¥150");
  });

  it("the facts line beneath the offering's name", () => {
    expect(offeringMeta({ marketplace: "Halford Demo" }, "Walkthrough Ordinaries")).toBe("an offering of Walkthrough Ordinaries on Halford Demo");
  });

  it("the Terms card's rows and title", () => {
    expect(TABLE_WORDS.terms).toEqual(["marketplace", "price", "tokens offered", "ruleset", "mediator"]);
    expect(TABLE_WORDS.termsTitle).toBe("Terms");
  });

  it("the publish page's heading", () => {
    expect(publishTitle("Walkthrough Ordinaries — Tranche 2")).toBe("Publish Walkthrough Ordinaries — Tranche 2");
  });
});

// ─── DESK CHORE 6 — THE SEATS (the brief §3.9) ───

/** The fixed instant the State and record cells count from: 15 Oct 2026, 12:00 UTC. */
const SEAT_NOW = utc(2026, 10, 15, 12, 0);
const assetSeat = (name: string, roles: AssetSeat["roles"], userId = "u-other"): AssetSeat => ({ userId, name, roles });
const liveSeat = (over: Partial<StripSeat> = {}): StripSeat => ({
  seatId: "s-1",
  name: "Priya S.",
  email: "priya@halford.demo",
  role: "mediator",
  grantedBy: "Martin H.",
  grantedAt: utc(2026, 9, 29, 9, 34),
  onAcceptance: false,
  ...over,
});
const seatInvitation = (over: Partial<StripInvitation> = {}): StripInvitation => ({
  invitationId: "i-1",
  email: "nina@halford.demo",
  role: "auditor",
  state: "pending",
  invitedBy: "Martin H.",
  invitedAt: utc(2026, 10, 13, 18, 20),
  // FIVE DAYS LEFT, exactly, from SEAT_NOW.
  expiresAt: utc(2026, 10, 20, 12, 0),
  acceptedBy: null,
  acceptedAt: null,
  withdrawnBy: null,
  withdrawnAt: null,
  withdrawnReason: null,
  ...over,
});
const revokedSeat = (over: Partial<StripRevoked> = {}): StripRevoked => ({
  seatId: "s-2",
  name: "nina@halford.demo",
  email: "nina@halford.demo",
  role: "auditor",
  revokedBy: "Martin H.",
  revokedAt: utc(2026, 10, 13, 18, 34),
  reason: "No longer needed",
  ...over,
});
const ASSET_NAME = "Riverside Loan Notes";

describe("desk chore 6 — the Overview's Seats card (§3.1)", () => {
  it.each([
    ["another person, one role", assetSeat("Priya S.", ["mediator"]), { person: "Priya S.", roles: "mediator" }],
    ["another person, two roles", assetSeat("Martin H.", ["issuer", "mediator"]), { person: "Martin H.", roles: "issuer · mediator" }],
    ["the reader's own row", assetSeat("Martin H.", ["issuer", "mediator"], "u-reader"), { person: "Martin H. · you", roles: "issuer · mediator" }],
    ["a person with no display name", assetSeat("nina@halford.demo", ["auditor"]), { person: "nina@halford.demo", roles: "auditor" }],
  ] as const)("seatsCardRow — %s", (_variant, seat, said) => {
    expect(seatsCardRow(seat, "u-reader")).toEqual(said);
  });

  it("the card's link by standing, its title, and its sentence where nobody holds a seat", () => {
    expect(seatsCardLink(true)).toBe("Manage seats");
    expect(seatsCardLink(false)).toBe("All seats");
    expect(SEAT_WORDS.seats).toBe("Seats");
    expect(SEAT_WORDS.noSeats).toBe("No seats yet.");
  });
});

describe("desk chore 6 — the seats page (§3.3)", () => {
  it("the heading, and the sentence beneath it for everyone", () => {
    expect(seatsTitle(ASSET_NAME)).toBe("Seats on Riverside Loan Notes");
    expect(SEAT_WORDS.pageSentence).toBe("Granted and revoked by the operator's owner or an admin; every change keeps who, when and why.");
  });

  it.each([
    ["named", "Martin H.", "martin@halford.demo", "Martin H. · martin@halford.demo"],
    ["unnamed — the name is the address", "nina@halford.demo", "nina@halford.demo", "nina@halford.demo"],
  ] as const)("personCell — %s", (_variant, name, email, said) => {
    expect(personCell(name, email)).toBe(said);
  });

  it.each([
    ["granted by hand", liveSeat({ grantedAt: utc(2026, 9, 29, 9, 32) }), "by Martin H. · 29 Sep 2026, 09:32 UTC"],
    ["on acceptance", liveSeat({ onAcceptance: true, grantedAt: utc(2026, 10, 13, 19, 9) }), "on acceptance · 13 Oct 2026, 19:09 UTC"],
  ] as const)("grantedCell — %s", (_variant, seat, said) => {
    expect(grantedCell(seat)).toBe(said);
  });

  it.each([
    ["pending, five days left", seatInvitation(), "pending · invited by Martin H. · expires in 5 days"],
    ["pending, under a day left", seatInvitation({ expiresAt: utc(2026, 10, 15, 15, 0) }), "pending · invited by Martin H. · expires in 1 day"],
    ["pending, seven days left — daysLeft unchanged", seatInvitation({ expiresAt: utc(2026, 10, 22, 12, 0) }), "pending · invited by Martin H. · expires in 7 days"],
    ["expired", seatInvitation({ state: "expired" }), "expired · invited by Martin H."],
    [
      "accepted",
      seatInvitation({ state: "accepted", acceptedBy: "nina@halford.demo", acceptedAt: utc(2026, 10, 13, 19, 9) }),
      "accepted by nina@halford.demo",
    ],
    [
      "withdrawn",
      seatInvitation({ state: "withdrawn", withdrawnBy: "Martin H.", withdrawnAt: utc(2026, 10, 13, 19, 34), withdrawnReason: "Sent in error" }),
      'withdrawn by Martin H. — "Sent in error"',
    ],
  ] as const)("invitationStateCell — %s", (_variant, invitation, said) => {
    expect(invitationStateCell(invitation, SEAT_NOW)).toBe(said);
  });

  it.each([
    ["pending — the invitation's own clock", seatInvitation(), "13 Oct 2026, 18:20 UTC"],
    ["expired — the invitation's own clock", seatInvitation({ state: "expired" }), "13 Oct 2026, 18:20 UTC"],
    ["accepted — the acceptance's", seatInvitation({ state: "accepted", acceptedBy: "nina@halford.demo", acceptedAt: utc(2026, 10, 13, 19, 9) }), "13 Oct 2026, 19:09 UTC"],
    [
      "withdrawn — the withdrawal's",
      seatInvitation({ state: "withdrawn", withdrawnBy: "Martin H.", withdrawnAt: utc(2026, 10, 13, 19, 34), withdrawnReason: "Sent in error" }),
      "13 Oct 2026, 19:34 UTC",
    ],
    ["accepted, its stamp null", seatInvitation({ state: "accepted", acceptedBy: "nina@halford.demo", acceptedAt: null }), "—"],
  ] as const)("invitationWhen — %s", (_variant, invitation, said) => {
    expect(invitationWhen(invitation)).toBe(said);
  });

  it.each([
    ["revoked by a person", revokedSeat(), "by Martin H. · 13 Oct 2026, 18:34 UTC"],
    ["revoked before W3 named a revoker", revokedSeat({ revokedBy: "—" }), "by — · 13 Oct 2026, 18:34 UTC"],
  ] as const)("revokedCell — %s", (_variant, seat, said) => {
    expect(revokedCell(seat)).toBe(said);
  });

  it("reasonCell — the reason in quotes, or — where none was recorded", () => {
    expect(reasonCell("No longer needed")).toBe('"No longer needed"');
    expect(reasonCell(null)).toBe("—");
  });

  it("the act links, the cards' titles and the tables' heads", () => {
    expect([SEAT_WORDS.revoke, SEAT_WORDS.withdraw]).toEqual(["revoke", "withdraw"]);
    expect([SEAT_WORDS.liveSeats, SEAT_WORDS.invitations, SEAT_WORDS.revoked]).toEqual(["Live seats", "Invitations", "Revoked seats"]);
    expect(SEAT_COLUMNS).toEqual({
      live: ["Person", "Role", "Granted", ""],
      invitations: ["Address", "Role", "State", "When", ""],
      revoked: ["Person", "Role", "Revoked", "Reason"],
    });
  });

  it("the Invite card — its title, the address's placeholder, the button, the helper; the mask unchanged", () => {
    expect(SEAT_WORDS.inviteTitle).toBe("Invite to a seat");
    expect(SEAT_WORDS.address).toBe("address");
    expect(SEAT_WORDS.invite).toBe("Invite");
    expect(SEAT_WORDS.inviteHelper).toBe("The link is shown once to you, here, and sent by hand — no e-mail in M3. A pending invitation runs seven days.");
    expect(seatLinkMask("nina@halford.demo")).toBe("the link, for nina@halford.demo — shown once");
    expect(SEAT_WORDS.showLink).toBe("show the link");
    expect(SEAT_WORDS.linkGone).toBe("the link was shown once; it is not shown again");
  });

  it("the refusals, unchanged — re-homed to the seats page and the act pages", () => {
    expect([
      SEAT_WORDS.seat_pending,
      SEAT_WORDS.seat_held,
      SEAT_WORDS.seat_reason,
      SEAT_WORDS.seat_not_live,
      SEAT_WORDS.seat_not_pending,
      SEAT_WORDS.seat_owner_only,
      SEAT_WORDS.seat_invalid,
      SEAT_WORDS.seat_failed,
    ]).toEqual([
      "an invitation for that address and role is already pending",
      "a seat of that role already exists for this address",
      "a reason is required",
      "that seat is not live",
      "that invitation is not pending",
      "Seats on this asset are granted and revoked by the operator's owner or an admin.",
      "the form was not understood — an address and a role are required; nothing was written",
      "the act could not be recorded — nothing was written; try again",
    ]);
  });
});

describe("desk chore 6 — the two act pages (§3.5, §3.6)", () => {
  it("the revoke page — its heading, its sentence on a named seat and on an address, its record's labels, its field", () => {
    expect(SEAT_WORDS.revokeTitle).toBe("Revoke a seat");
    expect(revokeSentence(liveSeat(), ASSET_NAME)).toBe(
      "The mediator seat Priya S. holds on Riverside Loan Notes ends when you revoke it. The record keeps who, when and why.",
    );
    expect(revokeSentence(liveSeat({ name: "nina@halford.demo", email: "nina@halford.demo", role: "auditor" }), ASSET_NAME)).toBe(
      "The auditor seat nina@halford.demo holds on Riverside Loan Notes ends when you revoke it. The record keeps who, when and why.",
    );
    expect([SEAT_WORDS.theSeat, SEAT_WORDS.person, SEAT_WORDS.role, SEAT_WORDS.granted]).toEqual(["The seat", "person", "role", "granted"]);
    expect(SEAT_WORDS.reason).toBe("Reason");
    expect(SEAT_WORDS.revokePlaceholder).toBe("Why the seat ends — one sentence is enough.");
    expect(SEAT_WORDS.revokeHelper).toBe("Required. Shown under Revoked seats with your name and the clock.");
    expect(SEAT_WORDS.revokeButton).toBe("Revoke the seat");
    expect(ISSUER_WORDS.cancel).toBe("Cancel");
  });

  it("the withdraw page — its heading, its sentence, its record's labels and cells, its field", () => {
    expect(SEAT_WORDS.withdrawTitle).toBe("Withdraw an invitation");
    expect(withdrawSentence(seatInvitation(), ASSET_NAME)).toBe(
      "The invitation to nina@halford.demo for the auditor seat on Riverside Loan Notes ends when you withdraw it, and its link stops working. The record keeps who, when and why.",
    );
    expect([SEAT_WORDS.theInvitation, SEAT_WORDS.address, SEAT_WORDS.role, SEAT_WORDS.invited, SEAT_WORDS.state]).toEqual([
      "The invitation",
      "address",
      "role",
      "invited",
      "state",
    ]);
    // TWO ROWS §3.9 IMPLIES BUT DOES NOT NAME (the order §10): the record's *invited* and *state*.
    expect(invitedCell(seatInvitation())).toBe("by Martin H. · 13 Oct 2026, 18:20 UTC");
    expect(invitationRecordState(seatInvitation(), SEAT_NOW)).toBe("pending · expires in 5 days");
    expect(invitationRecordState(seatInvitation({ state: "expired" }), SEAT_NOW)).toBe("expired");
    expect(SEAT_WORDS.withdrawPlaceholder).toBe("Why the invitation ends — one sentence is enough.");
    expect(SEAT_WORDS.withdrawHelper).toBe("Required. Shown under Invitations with your name and the clock.");
    expect(SEAT_WORDS.withdrawButton).toBe("Withdraw the invitation");
  });

  it("the crumbs' last step on an act page is the seats page's word", () => {
    expect(SEAT_WORDS.seats).toBe("Seats");
  });
});

// ─── DESK CHORE 7 — the On chain card, the evidence page, the Terms card, the Tokenize page ───

/** The chore's clock: every age below is measured from here, so the table reads the same on every machine. */
const DC7_NOW = new Date("2026-10-02T20:30:00.000Z");
const ago = (seconds: number) => new Date(DC7_NOW.getTime() - seconds * 1000);
const ACCOUNT_WINDOW = 48 * 3600;
const ASSET_WINDOW = 24 * 3600;
/** A 32-byte hash whose truncation reads as the drawing's: its first eight hex digits and its last six. */
const hash32 = (head: string, tail: string) => `0x${head}${"0".repeat(64 - head.length - tail.length)}${tail}`;

function observation(overrides: Partial<ServiceObservation> = {}): ServiceObservation {
  return {
    runtimeSpecVersion: 8001020,
    dartRev: "76f766f7aa11bb22cc33dd44ee55ff6677889900",
    lastSyncedBlock: 26_419_755n,
    rootMatches: true,
    accountRootAgeSeconds: 112,
    assetRootAgeSeconds: 532,
    heartbeatAt: ago(30),
    vendoredSpecVersion: 8001020,
    versionPairAt: new Date("2026-10-13T16:23:58.000Z"),
    versionPairBy: "serve",
    ...overrides,
  };
}

function health(overrides: Partial<ServiceHealth> = {}): ServiceHealth {
  return { queued: 0, failed: 0, oldestQueuedAgeSeconds: null, observed: observation(), ...overrides };
}

type Settlement = ChainPanelView["settlements"][number];
const settlement = (n: number, domainState: Settlement["domainState"], overrides: Partial<Settlement> = {}): Settlement => ({
  id: `5e771e00-0007-4000-8000-${n.toString(16).padStart(12, "0")}`,
  orderId: `4835d184-0007-4000-8000-${n.toString(16).padStart(12, "0")}`,
  domainState,
  settlementRef: hash32("372e419c", "8b46c5"),
  createdAt: new Date("2026-10-02T21:00:00.000Z"),
  chainStatus: domainState === "settled" ? 3 : null,
  ...overrides,
});

/** Walkthrough Ordinaries on chain as #40, as the drawings draw it — every field the card and the page read. */
function panel(overrides: Partial<ChainPanelView> = {}): ChainPanelView {
  return {
    identity: {
      id: "c1a10000-0007-4000-8000-000000000001",
      code: "AHP2HVRLZR",
      onChainAssetId: 40,
      supply: 5000n,
      decimals: 0,
      chainTotalSupply: 5000n,
      maxSeats: 2,
      burstState: "complete",
      completedAt: new Date("2026-10-02T20:19:20.000Z"),
    },
    domainSupply: 5000n,
    chainReportedSupply: 5000n,
    evidence: [
      {
        step: "register_accounts",
        extrinsicHash: hash32("6682646a", "7fb341"),
        blockNumber: 26_112_598n,
        blockHash: hash32("51db5d6c", "ce40b6"),
        events: "Balances(Withdraw, ConfidentialAssets(AccountRegistered, …",
        firstObservedAt: new Date("2026-10-02T20:17:56.686Z"),
        observedAt: new Date("2026-10-02T20:17:56.686Z"),
        superseded: 0,
      },
      {
        step: "create_asset",
        extrinsicHash: null,
        blockNumber: 26_112_601n,
        blockHash: hash32("57b214e7", "0099be"),
        events: "ConfidentialAssets(AssetCreated",
        firstObservedAt: new Date("2026-10-02T20:18:13.000Z"),
        observedAt: new Date("2026-10-02T20:19:40.000Z"),
        superseded: 1,
      },
    ],
    issuerKeys: { accountKey: hash32("281dc33d", "f05d24"), encryptionKey: hash32("80feb083", "68ad26") },
    seats: [{ seatIndex: 0, accountKey: null, encryptionKey: hash32("1415a951", "dab003"), isMediator: true, isAuditor: true }],
    maxSeats: 2,
    settlements: [...Array.from({ length: 8 }, (_, i) => settlement(i + 1, "settled")), settlement(9, "reverted", { chainStatus: 2 })],
    health: health(),
    ...overrides,
  };
}

/** A view's row without its React key — the key is the row's identity, not its words. */
function withoutKey<T extends { key: string }>({ key, ...row }: T): Omit<T, "key"> {
  void key;
  return row;
}

const EVIDENCE_HREF = "/o/halford-demo/assets/a55e7a9e-0004-4000-8000-00000000000a/evidence";
const TOKENIZE_HREF = "/o/halford-demo/assets/a55e7a9e-0004-4000-8000-00000000000a/tokenize";
const cardInput = (overrides: Partial<Parameters<typeof onChainCardView>[0]> = {}): Parameters<typeof onChainCardView>[0] => ({
  panel: null,
  inFlight: null,
  holdsOperator: true,
  tokenizeHref: TOKENIZE_HREF,
  evidenceHref: EVIDENCE_HREF,
  now: DC7_NOW,
  ...overrides,
});

describe("desk chore 7 — the On chain card (§3.1, §3.9; addendum 1, A4, A6)", () => {
  it("its title, its link, its four keys and its fixed sentences", () => {
    expect(ON_CHAIN_WORDS.title).toBe("On chain");
    expect(ON_CHAIN_WORDS.evidence).toBe("The evidence ›");
    expect(Object.values(ON_CHAIN_WORDS.keys)).toEqual(["chain asset", "supply", "burst", "settlements"]);
    expect([ON_CHAIN_WORDS.notTokenised, ON_CHAIN_WORDS.tokenize, ON_CHAIN_WORDS.noneYet, ON_CHAIN_WORDS.noWorker, ON_CHAIN_WORDS.noBlock]).toEqual([
      "not tokenised",
      "Tokenize",
      "none yet",
      "no worker has reported yet",
      "no block synced yet",
    ]);
  });

  it.each([
    [0, "under a minute"],
    [59_999, "under a minute"],
    [60_000, "1 min"],
    [3 * 60_000, "3 min"],
    [59 * 60_000, "59 min"],
    [60 * 60_000, "1 h"],
    [47 * 3_600_000, "47 h"],
    // `ageWords`' FIRST DAY IS 2 d (addendum 1, §G): below 48 h it says hours.
    [48 * 3_600_000, "2 d"],
    [-5_000, "under a minute"],
  ])("durationWords(%s) → %s — ageWords' units, never rounded up (a row §3.9 implies)", (ms, said) => {
    expect(durationWords(ms)).toBe(said);
  });

  it("ageWords is durationWords between two clocks — one table of units", () => {
    expect(ageWords(ago(180), DC7_NOW)).toBe(durationWords(180_000));
    expect(ageWords(ago(7_200), DC7_NOW)).toBe("2 h");
  });

  it("onChainAsOf — the block and the heartbeat's age; a live worker with no block yet; no worker, or the epoch", () => {
    expect(onChainAsOf(observation(), DC7_NOW)).toEqual({ text: "as of block 26,419,755 · under a minute ago", tone: "muted" });
    // A4's FOURTH ROW: a worker has beaten and synced no block — muted, not a finding.
    expect(onChainAsOf(observation({ lastSyncedBlock: null }), DC7_NOW)).toEqual({ text: "no block synced yet · under a minute ago", tone: "muted" });
    expect(onChainAsOf(null, DC7_NOW)).toEqual({ text: "no worker has reported yet", tone: "amber" });
    // THE EPOCH IS "NEVER" (PR 10, item 10): the pair writer's row reads as no row.
    expect(onChainAsOf(observation({ heartbeatAt: new Date(0) }), DC7_NOW)).toEqual({ text: "no worker has reported yet", tone: "amber" });
  });

  it("onChainFindings — none; each finding alone; two together, in the aside's order", () => {
    expect(onChainFindings(health(), DC7_NOW)).toEqual([]);
    // A6: THE OPERATOR'S QUEUE, NOT THE ASSET'S — the words say whose.
    expect(onChainFindings(health({ failed: 1 }), DC7_NOW)).toEqual(["1 job failing in the operator's queue"]);
    expect(onChainFindings(health({ failed: 2 }), DC7_NOW)).toEqual(["2 jobs failing in the operator's queue"]);
    // THE PULSE: stale past 120 s, the panel's own threshold — 120 s is not stale, 121 s is.
    expect(onChainFindings(health({ observed: observation({ heartbeatAt: ago(120) }) }), DC7_NOW)).toEqual([]);
    expect(onChainFindings(health({ observed: observation({ heartbeatAt: ago(121) }) }), DC7_NOW)).toEqual([
      "no pulse for 2 min — is chain-gateway serve running?",
    ]);
    expect(onChainFindings(health({ observed: observation({ heartbeatAt: ago(180) }) }), DC7_NOW)).toEqual([
      "no pulse for 3 min — is chain-gateway serve running?",
    ]);
    expect(onChainFindings(health({ observed: observation({ rootMatches: false }) }), DC7_NOW)).toEqual([
      "the replica root does not match the chain's — the service refuses to prove",
    ]);
    // A ROOT PAST ITS WINDOW AS OF NOW — the stored age advanced by the heartbeat's own age (RootAge's arithmetic).
    expect(onChainFindings(health({ observed: observation({ accountRootAgeSeconds: ACCOUNT_WINDOW + 7_200 - 30 }) }), DC7_NOW)).toEqual([
      "the account root is 2 h past its window",
    ]);
    expect(onChainFindings(health({ observed: observation({ assetRootAgeSeconds: ASSET_WINDOW + 600 - 30 }) }), DC7_NOW)).toEqual([
      "the asset root is 10 min past its window",
    ]);
    // 30 s INSIDE AT THE HEARTBEAT, 60 s PAST BY NOW: judged as of now, never as of the heartbeat.
    expect(onChainFindings(health({ observed: observation({ accountRootAgeSeconds: ACCOUNT_WINDOW - 30, heartbeatAt: ago(90) }) }), DC7_NOW)).toEqual([
      "the account root is 1 min past its window",
    ]);
    expect(
      onChainFindings(health({ failed: 2, observed: observation({ accountRootAgeSeconds: ACCOUNT_WINDOW + 7_200 - 30 }) }), DC7_NOW),
    ).toEqual(["2 jobs failing in the operator's queue", "the account root is 2 h past its window"]);
    // NOTHING RECORDED IS NOT A FINDING: a replica not reported on, and roots with no age.
    expect(
      onChainFindings(health({ observed: observation({ rootMatches: null, accountRootAgeSeconds: null, assetRootAgeSeconds: null }) }), DC7_NOW),
    ).toEqual([]);
  });

  it("onChainAside — silent; speaking after the block, the age said only by the pulse; no worker, then the rest (A4)", () => {
    expect(onChainAside(health(), DC7_NOW)).toEqual({ text: "as of block 26,419,755 · under a minute ago", tone: "muted" });
    expect(
      onChainAside(health({ failed: 2, observed: observation({ lastSyncedBlock: 26_419_601n, accountRootAgeSeconds: ACCOUNT_WINDOW + 7_200 - 30 }) }), DC7_NOW),
    ).toEqual({
      text: "as of block 26,419,601 · 2 jobs failing in the operator's queue · the account root is 2 h past its window",
      tone: "amber",
    });
    expect(onChainAside(health({ observed: observation({ lastSyncedBlock: 26_419_601n, heartbeatAt: ago(180) }) }), DC7_NOW)).toEqual({
      text: "as of block 26,419,601 · no pulse for 3 min — is chain-gateway serve running?",
      tone: "amber",
    });
    expect(onChainAside(health({ observed: null, failed: 1 }), DC7_NOW)).toEqual({
      text: "no worker has reported yet · 1 job failing in the operator's queue",
      tone: "amber",
    });
    expect(onChainAside(health({ observed: observation({ heartbeatAt: new Date(0) }) }), DC7_NOW)).toEqual({
      text: "no worker has reported yet",
      tone: "amber",
    });
    expect(onChainAside(health({ observed: observation({ lastSyncedBlock: null }) }), DC7_NOW)).toEqual({
      text: "no block synced yet · under a minute ago",
      tone: "muted",
    });
    expect(onChainAside(health({ failed: 1, observed: observation({ lastSyncedBlock: null }) }), DC7_NOW)).toEqual({
      text: "no block synced yet · 1 job failing in the operator's queue",
      tone: "amber",
    });
  });

  it("inFlightAside — the burst's word; then any finding, amber, for everyone the page admits (A6)", () => {
    expect(inFlightAside("creating", health(), DC7_NOW)).toEqual({ text: "tokenizing — creating", tone: "muted" });
    expect(inFlightAside("pending", health(), DC7_NOW)).toEqual({ text: "tokenizing — pending", tone: "muted" });
    expect(inFlightAside("creating", health({ observed: observation({ heartbeatAt: ago(180) }) }), DC7_NOW)).toEqual({
      text: "tokenizing — creating · no pulse for 3 min — is chain-gateway serve running?",
      tone: "amber",
    });
    expect(inFlightAside("registering", health({ observed: null }), DC7_NOW)).toEqual({
      text: "tokenizing — registering · no worker has reported yet",
      tone: "amber",
    });
  });

  it("chainAssetCell — on chain, by its id and its code; not tokenised, a row without its id included", () => {
    expect(chainAssetCell({ onChainAssetId: 40, code: "AHP2HVRLZR" })).toBe("#40 · AHP2HVRLZR");
    expect(chainAssetCell({ onChainAssetId: null, code: "AHP2HVRLZR" })).toBe("not tokenised");
    expect(chainAssetCell(null)).toBe("not tokenised");
  });

  it("supplyCell — agree; not read back; disagree, a finding in amber", () => {
    expect(supplyCell(5000n, 5000n)).toEqual({ text: "5,000 tokens · the chain agrees", tone: "plain" });
    expect(supplyCell(1n, 1n)).toEqual({ text: "1 token · the chain agrees", tone: "plain" });
    expect(supplyCell(5000n, null)).toEqual({ text: "5,000 tokens · not yet read back from the chain", tone: "plain" });
    expect(supplyCell(5000n, 4900n)).toEqual({
      text: "5,000 — the chain reports 4,900 · a finding: investigate before relying on either number",
      tone: "amber",
    });
  });

  it("burstCell — complete with the body's clock; complete without one; in flight; failed in amber, with no clock (§G)", () => {
    expect(burstCell({ burstState: "complete", completedAt: new Date("2026-10-02T20:19:20.000Z") })).toEqual({
      text: "complete · 2 Oct 2026, 20:19 UTC",
      tone: "plain",
    });
    expect(burstCell({ burstState: "complete", completedAt: null })).toEqual({ text: "complete", tone: "plain" });
    expect(burstCell({ burstState: "minting", completedAt: null })).toEqual({ text: "minting", tone: "plain" });
    expect(burstCell({ burstState: "failed", completedAt: null })).toEqual({ text: "failed", tone: "amber" });
  });

  it("settlementsCount — the count, then settled · pending · rejected · reverted, zeros omitted; none yet", () => {
    expect(settlementsCount(panel().settlements)).toBe("9 · 8 settled · 1 reverted");
    expect(
      settlementsCount([settlement(1, "reverted"), settlement(2, "pending"), settlement(3, "rejected"), settlement(4, "settled")]),
    ).toBe("4 · 1 settled · 1 pending · 1 rejected · 1 reverted");
    expect(settlementsCount(Array.from({ length: 1_200 }, (_, i) => settlement(i, "settled")))).toBe("1,200 · 1,200 settled");
    expect(settlementsCount([])).toBe("none yet");
  });

  it("jobsLine — idle and busy, in the panel's seconds (A5)", () => {
    expect(jobsLine({ queued: 0, failed: 0, oldestQueuedAgeSeconds: null })).toBe("0 queued · 0 failing · nothing queued");
    expect(jobsLine({ queued: 3, failed: 2, oldestQueuedAgeSeconds: 41 })).toBe("3 queued · 2 failing · oldest 41s");
    expect(jobsLine({ queued: 1_250, failed: 0, oldestQueuedAgeSeconds: 7_200 })).toBe("1,250 queued · 0 failing · oldest 7200s");
  });

  it("onChainCardView on chain — four rows, the aside, the link to the evidence", () => {
    const view = onChainCardView(cardInput({ panel: panel() }));
    expect(view.rows).toEqual([
      { key: "chain asset", text: "#40 · AHP2HVRLZR", tone: "plain" },
      { key: "supply", text: "5,000 tokens · the chain agrees", tone: "plain" },
      { key: "burst", text: "complete · 2 Oct 2026, 20:19 UTC", tone: "plain" },
      { key: "settlements", text: "9 · 8 settled · 1 reverted", tone: "plain" },
    ]);
    expect(view.aside).toEqual({ text: "as of block 26,419,755 · under a minute ago", tone: "muted" });
    expect(view.evidence).toEqual({ text: "The evidence ›", href: EVIDENCE_HREF });
    // A SEAT READS THE SAME CARD: the facts are professionals', the link is a reading page's.
    expect(onChainCardView(cardInput({ panel: panel(), holdsOperator: false }))).toEqual(view);
  });

  it("onChainCardView not tokenised — the holder's Tokenize link, a seat's nothing; in flight the burst's word for everyone, no link (A3, A6)", () => {
    const notTokenised = [{ key: "chain asset", text: "not tokenised", tone: "plain" }];
    expect(onChainCardView(cardInput())).toEqual({ rows: notTokenised, aside: { text: "Tokenize", href: TOKENIZE_HREF }, evidence: null });
    expect(onChainCardView(cardInput({ holdsOperator: false }))).toEqual({ rows: notTokenised, aside: null, evidence: null });
    const inFlight = { burstState: "creating" as const, health: health() };
    for (const holdsOperator of [true, false]) {
      expect(onChainCardView(cardInput({ inFlight, holdsOperator })), String(holdsOperator)).toEqual({
        rows: notTokenised,
        aside: { text: "tokenizing — creating", tone: "muted" },
        evidence: null,
      });
    }
  });
});

describe("desk chore 7 — the evidence page (§3.2, §3.9; addendum 1, §B, §C)", () => {
  it("its heading names the asset; its sentence; its three cards; its tables' heads", () => {
    expect(evidenceTitle("Walkthrough Ordinaries")).toBe("The evidence for Walkthrough Ordinaries");
    expect(EVIDENCE_WORDS.sentence).toBe(
      "What the chain recorded for this asset, with full precision, beside what this desk recorded — open any block on Subscan to compare the two.",
    );
    expect([EVIDENCE_WORDS.burst, EVIDENCE_WORDS.keys, EVIDENCE_WORDS.settlements]).toEqual(["The burst", "Keys, seats and service health", "Settlements"]);
    expect([...EVIDENCE_WORDS.burstColumns]).toEqual(["Step", "Block", "First observed", "Extrinsic", ""]);
    expect([...EVIDENCE_WORDS.settlementColumns]).toEqual(["Status", "Chain", "Order", "Reference"]);
    expect(EVIDENCE_WORDS.noExtrinsics).toBe("No extrinsics recorded yet. Rows appear as each confirms.");
    expect(EVIDENCE_WORDS.subscan).toBe("subscan");
  });

  it("isoSecond, supersededWords, subscanBlock — the stamp, the count, the witness's address", () => {
    expect(isoSecond(new Date("2026-10-02T20:17:56.686Z"))).toBe("2026-10-02T20:17:56Z");
    expect(supersededWords(1)).toBe("1 earlier row superseded");
    expect(supersededWords(2)).toBe("2 earlier rows superseded");
    expect(subscanBlock(26_112_598n)).toBe("https://polymesh-testnet.subscan.io/block/26112598");
  });

  it("the burst's rows — the step, the block through num with the stored hash beneath, the first observation, a correction beneath it, the extrinsic, the link; the events' lines", () => {
    const { burst } = evidenceView(panel(), DC7_NOW);
    expect(burst.rows.map(withoutKey)).toEqual([
      {
        step: "register_accounts",
        block: "26,112,598",
        blockHash: "block hash 0x51db5d6c…ce40b6",
        firstObserved: "2026-10-02T20:17:56Z",
        corrected: null,
        extrinsic: "0x6682646a…7fb341",
        href: "https://polymesh-testnet.subscan.io/block/26112598",
      },
      {
        step: "create_asset",
        block: "26,112,601",
        blockHash: "block hash 0x57b214e7…0099be",
        firstObserved: "2026-10-02T20:18:13Z",
        corrected: "corrected 2026-10-02T20:19:40Z · 1 earlier row superseded",
        extrinsic: "not recorded",
        href: "https://polymesh-testnet.subscan.io/block/26112601",
      },
    ]);
    expect(burst.events).toEqual([
      "register_accounts · Balances(Withdraw, ConfidentialAssets(AccountRegistered, …",
      "create_asset · ConfidentialAssets(AssetCreated",
    ]);
    expect(evidenceView(panel({ evidence: [] }), DC7_NOW).burst).toEqual({ rows: [], events: [] });
  });

  it("the keys' record — the panel's sentences under their keys, in §3.2's order", () => {
    expect(evidenceView(panel(), DC7_NOW).keys).toEqual([
      { key: "version pair", text: "spec 8001020 · vendored 8001020 · dart 76f766f7 — by serve at 2026-10-13T16:23:58Z", tone: "plain" },
      { key: "issuer account", text: "0x281dc33d…f05d24", tone: "plain" },
      { key: "issuer encryption", text: "0x80feb083…68ad26", tone: "plain" },
      { key: "seat 0", text: "mediator + auditor · 0x1415a951…dab003", tone: "plain" },
      { key: "free seats", text: "1 of 2 free (bring-your-own auditor or regulator)", tone: "plain" },
      { key: "worker heartbeat", text: "alive — last seen 30s ago", tone: "plain" },
      { key: "replica root", text: "matches the chain's published root · last synced block 26,419,755", tone: "plain" },
      { key: "account root age", text: "142s of 172800s (112s at the last heartbeat, 30s ago)", tone: "plain" },
      { key: "asset root age", text: "562s of 86400s (532s at the last heartbeat, 30s ago)", tone: "plain" },
      { key: "jobs", text: "0 queued · 0 failing · nothing queued", tone: "plain" },
    ]);
  });

  it("the keys' record says what is not recorded and why, muted — and nothing it cannot", () => {
    const bare = evidenceView(panel({ issuerKeys: null, seats: [], health: health({ observed: null }) }), DC7_NOW).keys;
    expect(bare).toEqual([
      { key: "version pair", text: "not recorded — the service has not reported one yet", tone: "muted" },
      { key: "issuer account", text: "not recorded — provisioning has not run for this asset yet", tone: "muted" },
      { key: "seats", text: "not recorded — not yet read back from the chain", tone: "muted" },
      { key: "worker heartbeat", text: "not recorded — no worker has ever reported — is `chain-gateway serve` running?", tone: "muted" },
      { key: "replica root", text: "not recorded — the service has not reported on its replica yet", tone: "muted" },
      { key: "jobs", text: "0 queued · 0 failing · nothing queued", tone: "plain" },
    ]);
    const unread = evidenceView(panel({ maxSeats: null }), DC7_NOW).keys.find((row) => row.key === "free seats");
    expect(unread).toEqual({ key: "free seats", text: "unknown — the chain's limit has not been read", tone: "plain" });
    const noBlock = evidenceView(panel({ health: health({ observed: observation({ lastSyncedBlock: null }) }) }), DC7_NOW).keys.find((row) => row.key === "replica root");
    expect(noBlock).toEqual({ key: "replica root", text: "matches the chain's published root · last synced block not reported", tone: "plain" });
    const noAge = evidenceView(panel({ health: health({ observed: observation({ accountRootAgeSeconds: null }) }) }), DC7_NOW).keys.find((row) => row.key === "account root age");
    expect(noAge).toEqual({ key: "account root age", text: "not recorded — not reported", tone: "muted" });
  });

  it("the keys' record marks in amber what needs a person — STALE, EXPIRED, MISMATCH and DOES NOT MATCH (§C)", () => {
    const keys = (observed: Partial<ServiceObservation>) => evidenceView(panel({ health: health({ observed: observation(observed) }) }), DC7_NOW).keys;
    const row = (rows: ReturnType<typeof keys>, key: string) => rows.find((r) => r.key === key);
    expect(row(keys({ heartbeatAt: ago(200) }), "worker heartbeat")).toEqual({
      key: "worker heartbeat",
      text: "STALE — last seen 200s ago. No pulse from the worker — is `chain-gateway serve` running?",
      tone: "amber",
    });
    expect(row(keys({ accountRootAgeSeconds: ACCOUNT_WINDOW - 30, heartbeatAt: ago(90) }), "account root age")).toEqual({
      key: "account root age",
      text: `${ACCOUNT_WINDOW + 60}s — EXPIRED, past its ${ACCOUNT_WINDOW}s window (${ACCOUNT_WINDOW - 30}s at the last heartbeat, 90s ago)`,
      tone: "amber",
    });
    expect(row(keys({ vendoredSpecVersion: 8001010 }), "version pair")).toEqual({
      key: "version pair",
      text: "MISMATCH: spec 8001020 · vendored 8001010 · dart 76f766f7 — by serve at 2026-10-13T16:23:58Z",
      tone: "amber",
    });
    expect(row(keys({ rootMatches: false }), "replica root")).toEqual({
      key: "replica root",
      text: "DOES NOT MATCH — the service refuses to prove (C44) · last synced block 26,419,755",
      tone: "amber",
    });
  });

  it("the settlements' rows — the stored word for the pill, the chain's word without its label, the order's eight characters, the reference or not yet issued", () => {
    const rows = evidenceView(
      panel({ settlements: [settlement(1, "settled"), settlement(2, "pending", { settlementRef: null, chainStatus: null })] }),
      DC7_NOW,
    ).settlements;
    expect(rows.map(withoutKey)).toEqual([
      { status: "settled", chain: "finalized · cleared", order: "4835d184", reference: "0x372e419c…8b46c5" },
      { status: "pending", chain: "", order: "4835d184", reference: "not yet issued" },
    ]);
    expect([0, 1, 2, 3].map((status) => chainCell(status))).toEqual(["pending", "executed", "rejected", "finalized · cleared"]);
    expect(chainCell(null)).toBe("");
  });
});

describe("desk chore 7 — the Terms card (§3.3, §3.9)", () => {
  it("its title and its three keys; denominated in; units, one sentence for every asset", () => {
    expect(TERMS_WORDS.title).toBe("Terms");
    expect(Object.values(TERMS_WORDS.keys)).toEqual(["denominated in", "rules", "units"]);
    expect(denominatedCell("GBP")).toBe("GBP (£)");
    expect(denominatedCell("EUR")).toBe("EUR (€)");
    expect(unitsCell()).toBe("whole tokens — no fractions");
    expect(TERMS_WORDS.nonePinned).toBe("none yet — pinned when an offering is published");
  });

  it("rulesRow — the label or Unlabelled, its version, and what it applies to through listOf", () => {
    expect(rulesRow("Halford Demo — professional investors in GB", "2026-09-29.1", ["Tranche 1", "Series A"])).toEqual({
      label: "Halford Demo — professional investors in GB",
      version: "version 2026-09-29.1",
      explainer: "applies to Tranche 1 and Series A — who may invest, and how much, on every subscription",
    });
    expect(rulesRow(null, "2026-09-29.2", ["Tranche 1"])).toEqual({
      label: ISSUER_WORDS.unlabelled,
      version: "version 2026-09-29.2",
      explainer: "applies to Tranche 1 — who may invest, and how much, on every subscription",
    });
  });

  it("termsCardView — the denomination, one line per pinned version with its link by standing, the units; nothing pinned", () => {
    const pinned = [
      { version: "2026-09-29.1", label: "Halford Demo — professional investors in GB", offerings: ["Tranche 1", "Series A"] },
      { version: "2026-09-29.2", label: null, offerings: ["Series B"] },
    ];
    expect(termsCardView({ currency: "GBP", pinned, rulesetHref: (version) => `/o/halford-demo/rulesets#${version}` })).toEqual({
      denominated: "GBP (£)",
      rules: [
        {
          key: "2026-09-29.1",
          label: "Halford Demo — professional investors in GB",
          href: "/o/halford-demo/rulesets#2026-09-29.1",
          version: "version 2026-09-29.1",
          explainer: "applies to Tranche 1 and Series A — who may invest, and how much, on every subscription",
        },
        {
          key: "2026-09-29.2",
          label: "Unlabelled",
          href: "/o/halford-demo/rulesets#2026-09-29.2",
          version: "version 2026-09-29.2",
          explainer: "applies to Series B — who may invest, and how much, on every subscription",
        },
      ],
      units: "whole tokens — no fractions",
    });
    // A SEAT reads the words alone — the library would refuse it.
    expect(termsCardView({ currency: "EUR", pinned, rulesetHref: null }).rules.map((rule) => rule.href)).toEqual([null, null]);
    expect(termsCardView({ currency: "EUR", pinned: [], rulesetHref: null })).toEqual({ denominated: "EUR (€)", rules: [], units: "whole tokens — no fractions" });
  });
});

describe("desk chore 7 — the Tokenize page (§3.4, §3.9)", () => {
  it("its heading, its sentence on two supplies, its record, its button and its way back", () => {
    expect(tokenizeTitle("Riverside Loan Notes")).toBe("Tokenize Riverside Loan Notes");
    expect(tokenizeSentence("Riverside Loan Notes", 1000n)).toBe(
      "Tokenizing creates Riverside Loan Notes on the chain with its whole supply of 1,000 tokens — four extrinsics in one burst, each recorded as evidence as it confirms. It cannot be undone.",
    );
    expect(tokenizeSentence("Walkthrough Ordinaries", 5000n)).toBe(
      "Tokenizing creates Walkthrough Ordinaries on the chain with its whole supply of 5,000 tokens — four extrinsics in one burst, each recorded as evidence as it confirms. It cannot be undone.",
    );
    // THE RECORD'S TITLE, a row §3.9 implies (§3.4 names the card): *The asset*.
    expect(TOKENIZE_WORDS.record).toBe("The asset");
    expect(Object.values(TOKENIZE_WORDS.keys)).toEqual(["asset", "entity", "supply", "denominated in"]);
    expect(tokenizeButton(1000n)).toBe("Tokenize 1,000 tokens");
    expect(tokenizeButton(1n)).toBe("Tokenize 1 token");
    expect(ISSUER_WORDS.cancel).toBe("Cancel");
  });
});
