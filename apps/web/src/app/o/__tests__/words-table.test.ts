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
 */
import { describe, expect, it } from "vitest";
import type { AssetOffering, AssetTab, OfferingRequirement, OperatorOrder } from "@/modules/platform";
import {
  ISSUER_WORDS,
  TABLE_WORDS,
  ageWords,
  attestationPeriod,
  clock,
  count,
  day,
  ghostLabel,
  hhmm,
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
  pricePerToken,
  publishTitle,
  requirementLine,
  rulesetInUseLine,
  tabLabel,
  tokensWords,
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
