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
 */
import { describe, expect, it } from "vitest";
import type { AssetOffering, AssetSeat, AssetTab, OfferingRequirement, OperatorOrder, StripInvitation, StripRevoked, StripSeat } from "@/modules/platform";
import {
  ISSUER_WORDS,
  SEAT_COLUMNS,
  SEAT_WORDS,
  TABLE_WORDS,
  ageWords,
  attestationPeriod,
  clock,
  count,
  day,
  ghostLabel,
  grantedCell,
  hhmm,
  invitationRecordState,
  invitationStateCell,
  invitationWhen,
  invitedCell,
  listOf,
  mediatorCell,
  num,
  offeringCells,
  offeringMeta,
  offeringOrderCells,
  offeringOrdersCutLine,
  orderCells,
  orderTitle,
  ordersAside,
  ordersCutLine,
  personCell,
  pricePerToken,
  publishTitle,
  reasonCell,
  requirementLine,
  revokeSentence,
  revokedCell,
  rulesetInUseLine,
  seatLinkMask,
  seatsCardLink,
  seatsCardRow,
  seatsTitle,
  tabLabel,
  tokensWords,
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

  it("rulesetInUseLine names its offerings through listOf (§3.2) — the Overview's Rulesets in use", () => {
    expect(rulesetInUseLine("Professional", "2026-09-29.1", ["Tranche 1"])).toBe("Professional · 2026-09-29.1 — Tranche 1");
    expect(rulesetInUseLine(null, "2026-09-29.1", ["Tranche 1", "Series A"])).toBe(`${ISSUER_WORDS.unlabelled} · 2026-09-29.1 — Tranche 1 and Series A`);
    expect(rulesetInUseLine("Professional", "2026-09-29.1", ["Tranche 1", "Series A", "Series B"])).toBe(
      "Professional · 2026-09-29.1 — Tranche 1, Series A and Series B",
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
