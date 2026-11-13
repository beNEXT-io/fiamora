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
 *
 * DESK CHORE 8a (the brief §3.9; addendum 1): the Mediate table, the case page
 * and its act pages, the Settlements tab and the refuse page, row for row —
 * with the addendum's words: the Verdict cell's four holes filled (A1: the
 * tree's reason words after ` · `; a party's rows, never amber; before W1
 * never judged; amber only while pending), the hold's button and its hint
 * (A5), the complete page's sentence and owed lines naming the lost event
 * (A6), the Settlements tab's columns (A4). Rows §3.9 implies but does not
 * name are here first and named so (the reading's C5): `actRecordRows`,
 * `owedLines`, `refuseRecordRows` and `evidenceBurstOf`, the one row-maker the
 * evidence page and the case page share (the order §0.4).
 */
import { describe, expect, it } from "vitest";
import type { ChainPanelView, ServiceHealth, ServiceObservation } from "@/modules/chain";
import type { AssetOffering, AssetSeat, AssetTab, CaseDecision, CaseFile, CaseVerdict, InboxRow, InboxStranger, IngestedForRefusal, JudgedExternal, MediationRow, OfferingRequirement, OperatorOrder, ReferralRecord, StripInvitation, StripRevoked, StripSeat } from "@/modules/platform";
// DESK CHORE 8b: the audit's facts, as the tree's read carries them.
import type { AttestationLine, AuditCoverageRow, AuditException, AuditHolder, AuditHolderParty, AuditRefusalRow, AuditView, ExceptionRow, ExceptionStatus } from "@/modules/platform";
import { AUDIT_REFUSALS, DECIDE_REFUSALS, HOLD_HOURS, tabsFor } from "@/modules/platform";
// R1a: the console's one refusal and its form's refusals, by name.
import { JOB_ACT_REFUSALS, NO_PLATFORM_SEAT, OPERATOR_INVITATION_REFUSALS, OPERATOR_REDEEM_REFUSALS, OPERATOR_REFUSALS, PLATFORM_SEAT_REFUSALS } from "@/modules/platform";
import type { QueueAcross } from "@/modules/chain";
import { CHAIN_JOB_KINDS } from "@/modules/chain";
import type { ConsoleHome, OperatorRow } from "@/modules/platform";
import {
  CONSOLE_MESSAGES,
  CONSOLE_WORDS,
  CUSTODY_WORDS,
  INVITATIONS_WORDS,
  INVITE_OPERATOR_REFUSED,
  JOB_ACT_REFUSED,
  JOB_ACT_WORDS,
  NEW_OPERATOR_REFUSED,
  SEATS_WORDS,
  invitationMaskLine,
  refusedBy,
  messageHref,
  pendingInvitationsLine,
  custodySentence,
  CREATED_WORDS,
  JOBS_WORDS,
  OPERATOR_COLUMNS,
  OPERATOR_FORM,
  OPERATOR_PAGE_WORDS,
  PLATFORM_WORDS,
  QUEUE_WORDS,
  REGISTER_WORDS,
  createdBy,
  createdByForFile,
  createdCell,
  gatewayCard,
  lastCreatedWords,
  operatorCreatedBanner,
  platformCard,
  queueCard,
  shortReference,
  subjectCell,
  jobKindWords,
  jobsOnSettlements,
  tokenisationWords,
} from "@/app/console/_components/words";
import { BANNERS, truncate } from "../_components/shared";
import {
  DUTIES_WORDS,
  POLICY_COLUMNS,
  POLICY_KEEPS_DRAFT,
  POLICY_WORDS,
  REFERRAL_WORDS,
  caseDutiesLine,
  dutiesWarningLines,
  policyCells,
  policyFacts,
  policyMessageOf,
  policyRecordedBanner,
  referralCell,
  referralGroundWords,
  referralRecordWords,
  clearedByTheRulesLine,
  groundsWords,
  holderWords,
  seatsCardDuties,
  ACT_MESSAGES,
  ACTS_BY_STATUS,
  DESK_WORDS,
  completionMessage,
  gatewayFindings,
  gatewayLine,
  watcherLine,
  AUDIT_FORM_ANSWERS,
  AUDIT_MESSAGES,
  type AuditCardView,
  type AuditRow,
  CASE_PAGE_WORDS,
  CASE_WORDS,
  EVIDENCE_WORDS,
  ISSUER_WORDS,
  NOTHING_OF_OURS,
  ON_CHAIN_WORDS,
  CHOOSER_WORDS,
  SHELL_WORDS,
  REFUSE_WORDS,
  SEAT_COLUMNS,
  SEAT_WORDS,
  SETTLEMENTS_TABLE_WORDS,
  type SettlementsReader,
  TABLE_WORDS,
  TERMS_WORDS,
  TOKENIZE_WORDS,
  actButton,
  actHeading,
  actMessageOf,
  actRecordRows,
  actSentence,
  auditFileSections,
  auditMessageOf,
  caseActs,
  coverageDecisionCell,
  inboxRowLine,
  caseCardRows,
  caseFactsLine,
  caseHeading,
  chainAnswerWords,
  decisionCardRows,
  evidenceBurstOf,
  legCells,
  mediateAside,
  owedLines,
  queueCells,
  refuseRecordRows,
  settlementCell,
  verdictCell,
  ageWords,
  attestationCells,
  attestationPeriod,
  attestationsAside,
  attestDefaults,
  attestRecordRows,
  auditActButton,
  auditActHeading,
  auditActSentence,
  auditFormAnswerOf,
  burstCell,
  capTableCard,
  chainAssetCell,
  chainCell,
  clock,
  clockSeconds,
  count,
  coverageCard,
  day,
  denominatedCell,
  durationWords,
  evidenceCard,
  evidenceTitle,
  evidenceView,
  exactDuration,
  exceptionCells,
  exceptionHistoryLines,
  exceptionRecordRows,
  exceptionsAside,
  heldRecordRows,
  ghostLabel,
  holdersAside,
  holdersCut,
  holdersTabView,
  holdersTotals,
  noHolderAtBlock,
  noHolderMatches,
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
  periodCell,
  pricePerToken,
  publishTitle,
  reasonCell,
  recordSubjects,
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
  supplyCard,
  supplyCell,
  tabLabel,
  termsCardView,
  tokenizeButton,
  tokenizeSentence,
  tokenizeTitle,
  tokensWords,
  type ToneLine,
  type ToneRow,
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
    // DESK CHORE 9 (ruling 9.3): *issuer seat or admin* shortened, so six tabs fit the content width.
    expect(ghostLabel(ghost("offerings", "issuer-or-admin"))).toBe("Offerings · issuer or admin");
    expect(ghostLabel(ghost("holders", "issuer-auditor-or-admin"))).toBe("Holders · issuer, auditor or admin");
    // DESK CHORE 8c (§3.1, §3.9): the one tab's three readers — the owner or an admin, the mediator seat, the auditor seat.
    expect(ghostLabel(ghost("settlements", "owner-mediator-or-auditor"))).toBe("Settlements · owner, mediator or auditor");
    expect(ghostLabel(ghost("audit", "no-seat"))).toBe("Audit · no seat");
  });

  // DESK CHORE 9 (ruling 9.3): the issuer's ghosts shortened, Holders' its own, the settlements' unchanged — the words
  // asked of the row as the rule makes it for a mediator alone, the reader who sees the most ghosts.
  it("six tabs, the ghosts in ruling 9.3's words — a mediator alone's row", () => {
    const row = tabsFor({ roles: ["mediator"], holdsOperator: false }).tabs.map((tab) => (tab.live ? tabLabel(tab.id, null) : ghostLabel(tab)));
    expect(row).toEqual([
      "Overview",
      "Offerings · issuer or admin",
      "Orders · issuer or admin",
      "Holders · issuer, auditor or admin",
      "Settlements",
      "Audit · no seat",
    ]);
    // THE LIVE LABEL CARRIES ITS COUNT, as every list tab's (desk chore 5) — Holders · n, the holders at the cursor.
    expect(tabsFor({ roles: ["auditor"], holdsOperator: false }).tabs.filter((tab) => tab.id === "holders").map((tab) => tabLabel(tab.id, 1))).toEqual(["Holders · 1"]);
  });
});

/**
 * DESK CHORE 9 (the order §0.5; addendum 1, H) — THE HOLDERS TAB'S SENTENCES, each a row; and its view over a
 * synthetic register of 237, the one place the cut's line and its two links are read with a register past a page.
 */
describe("the Holders tab's words (desk chore 9)", () => {
  it.each([
    [holdersAside(26_513_339n, "cursor", { block: 26_513_339n }), "at block 26,513,339 — the cursor"],
    [holdersAside(26_112_612n, "chosen", { block: 26_513_339n }), "at block 26,112,612 — chosen · the cursor is at 26,513,339"],
    [holdersTotals(590n, 5000n, 4410n, "Walkthrough Holdings Ltd", 0), "issued 590 of 5,000 · unissued 4,410 — with Walkthrough Holdings Ltd"],
    [holdersCut(1, 100, 237), "holders 1–100 of 237"],
    [noHolderMatches("zzz"), 'no holder matches "zzz"'],
    [noHolderAtBlock(5000n, 0), "no holder at this block — issued 0 of 5,000"],
  ])("%s", (made, said) => {
    expect(made).toBe(said);
  });

  const key = (n: number) => `0x${n.toString(16).padStart(64, "0")}`;
  const register = Array.from({ length: 237 }, (_, i) => ({
    accountKey: key(i + 1),
    party: { kind: "investor" as const, name: `Holder ${i + 1}` },
    held: BigInt(1000 - i),
    since: utc(2026, 9, 29, 10, 15),
    lastSettled: null,
    settlements: 1,
  }));
  const issued = register.reduce((total, h) => total + h.held, 0n);
  const view = {
    tokenised: true as const, assetId: "a", assetName: "Walkthrough Ordinaries", decimals: 0, declared: 500_000n, issuer: "Walkthrough Holdings Ltd",
    cursor: { block: 26_513_339n },
    register: { kind: "read" as const, block: 26_513_339n, basis: "cursor" as const, holders: register, issued, unissued: 500_000n - issued },
  };
  const state = { q: "", block: null, sort: "held" as const, dir: "desc" as const, page: 2 };

  it("holdersTabView over 237 — the second hundred, the cut said with both its links, every other part of the address kept; a clock not known a dash", () => {
    const tab = holdersTabView(view, state, "/o/h/assets/a");
    if (tab.kind !== "register" || tab.table === null || !("rows" in tab.table)) throw new Error("a table");
    expect(tab.table.rows.map((row) => row.name).slice(0, 2)).toEqual(["Holder 101", "Holder 102"]);
    expect(tab.table.rows).toHaveLength(100);
    expect(tab.table.rows[0]).toMatchObject({ held: "900", since: "29 Sep 2026", lastSettled: "—", settlements: "1", shortKey: truncate(key(101)), fullKey: key(101) });
    expect(tab.cut).toEqual({
      line: "holders 101–200 of 237",
      earlier: "/o/h/assets/a?tab=holders&sort=held&dir=desc",
      later: "/o/h/assets/a?tab=holders&sort=held&dir=desc&page=3",
    });
    expect(tab.totals).toBe(`issued ${num(issued)} of 500,000 · unissued ${num(500_000n - issued)} — with Walkthrough Holdings Ltd`);
  });

  it("holdersTabView — refused above the cursor: the Audit's sentence muted, the controls kept, no table and no file; no cursor amber; not tokenised the one sentence", () => {
    const above = holdersTabView({ ...view, register: { kind: "refused", reason: "above-cursor", requested: 30_000_000n, cursor: 26_513_339n } }, { ...state, block: 30_000_000n }, "/o/h/assets/a");
    expect(above).toMatchObject({
      kind: "register",
      aside: { text: "block 30,000,000 is above the projection's cursor, block 26,513,339 — the projection cannot answer past what it has read", tone: "muted" },
      controls: { csvHref: null, block: { value: "30000000" } },
      table: null,
      totals: null,
      cut: null,
    });
    expect(holdersTabView({ ...view, cursor: null, register: { kind: "refused", reason: "no-cursor" } }, state, "/o/h/assets/a")).toMatchObject({
      aside: { text: "the projection's cursor is not recorded yet — there is no block to read the register at", tone: "amber" },
    });
    // NOT TOKENISED: the Audit's own sentence (addendum 1, H).
    expect(holdersTabView({ tokenised: false, assetId: "a" }, state, "/o/h/assets/a")).toEqual({ kind: "sentence", text: "Not tokenised — nothing on chain to audit." });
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

  it("a draft, as a reader with no act reads it — a mediator, an auditor; since W4 the issuer seat publishes its own: the same row, the last cell empty", () => {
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

  it("the refusals — re-homed to the seats page and the act pages; since desk chore 10 the reason's floor and the true failure sentence (ruling 3.4, R-54)", () => {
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
      "a reason is required — at least ten characters",
      "that seat is not live",
      "that invitation is not pending",
      "Seats on this asset are granted and revoked by the operator's owner or an admin.",
      "the form was not understood — an address and a role are required; nothing was written",
      "the act did not finish — the seats above are as they stand; if yours is not there, try again",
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
    watchHaltedAt: null,
    watchHaltBlock: null,
    watchHaltText: null,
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

/** R1b (stop 1; addendum 1, C): a span in its tone, and a one-line row of spans — `ToneRow`'s shape, spelled out. */
const plain = (text: string): ToneLine => ({ text, tone: "plain" });
const muted = (text: string): ToneLine => ({ text, tone: "muted" });
const amber = (text: string): ToneLine => ({ text, tone: "amber" });
const row1 = (key: string, ...spans: ToneLine[]): ToneRow => ({ key, lines: [spans] });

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
        // R1b (stop 1; addendum 1, E): the evidence page's rows take the clock with seconds — §2a rule 6 as amended.
        firstObserved: "2 Oct 2026, 20:17:56 UTC",
        corrected: null,
        extrinsic: "0x6682646a…7fb341",
        href: "https://polymesh-testnet.subscan.io/block/26112598",
      },
      {
        step: "create_asset",
        block: "26,112,601",
        blockHash: "block hash 0x57b214e7…0099be",
        firstObserved: "2 Oct 2026, 20:18:13 UTC",
        corrected: "corrected 2 Oct 2026, 20:19:40 UTC · 1 earlier row superseded",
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

  it("the keys' record — the founder's sentences under their keys, in §3.2's order (R1b, stop 1: the gateway's rows superseded by the console's ruling of 3 November)", () => {
    expect(evidenceView(panel(), DC7_NOW).keys).toEqual([
      row1("version pair", plain("chain: 8001020 · gateway: 8001020 · dart protocol 76f766f7 · at 13 Oct 2026, 16:23:58 UTC")),
      row1("issuer account", plain("0x281dc33d…f05d24")),
      row1("issuer encryption", plain("0x80feb083…68ad26")),
      row1("seat 0", plain("mediator + auditor · 0x1415a951…dab003")),
      row1("free seats", plain("1 of 2 free (bring-your-own auditor or regulator)")),
      row1("worker heartbeat", plain("alive — last seen 30 s ago")),
      row1("watcher", muted("running")),
      row1("registers", plain("chain: matches · gateway's copy at block 26,419,755")),
      // The age NOW — the stored age and the heartbeat's own — in exact units, of its window; the arithmetic's two halves muted.
      row1("accounts register age", plain("2 min 22 s of 48 h "), muted("(1 min 52 s at the last heartbeat, 30 s ago)")),
      row1("assets register age", plain("9 min 22 s of 24 h "), muted("(8 min 52 s at the last heartbeat, 30 s ago)")),
      row1("jobs", plain("0 queued · 0 failing · nothing queued")),
    ]);
  });

  it("the keys' record says what is not recorded and why, muted — and nothing it cannot", () => {
    const bare = evidenceView(panel({ issuerKeys: null, seats: [], health: health({ observed: null }) }), DC7_NOW).keys;
    expect(bare).toEqual([
      row1("version pair", muted("not recorded — the service has not reported one yet")),
      row1("issuer account", muted("not recorded — provisioning has not run for this asset yet")),
      row1("seats", muted("not recorded — not yet read back from the chain")),
      row1("worker heartbeat", muted("not recorded — no worker has ever reported — is `chain-gateway serve` running?")),
      row1("watcher", muted("no fresh pulse — see the heartbeat")),
      row1("registers", muted("not recorded — the service has not reported on its replica yet")),
      row1("jobs", plain("0 queued · 0 failing · nothing queued")),
    ]);
    const unread = evidenceView(panel({ maxSeats: null }), DC7_NOW).keys.find((row) => row.key === "free seats");
    expect(unread).toEqual(row1("free seats", plain("unknown — the chain's limit has not been read")));
    const noBlock = evidenceView(panel({ health: health({ observed: observation({ lastSyncedBlock: null }) }) }), DC7_NOW).keys.find((row) => row.key === "registers");
    expect(noBlock).toEqual(row1("registers", plain("chain: matches · gateway's copy at no block reported")));
    const noAge = evidenceView(panel({ health: health({ observed: observation({ accountRootAgeSeconds: null }) }) }), DC7_NOW).keys.find((row) => row.key === "accounts register age");
    expect(noAge).toEqual(row1("accounts register age", muted("not recorded — not reported")));
  });

  it("the keys' record marks in amber what needs a person — the pulse, a root past its window, the two MISMATCH sentences alone in their rows (R1b, stop 1; addendum 1, C, D)", () => {
    const keys = (observed: Partial<ServiceObservation>) => evidenceView(panel({ health: health({ observed: observation(observed) }) }), DC7_NOW).keys;
    const row = (rows: ReturnType<typeof keys>, key: string) => rows.find((r) => r.key === key);
    expect(row(keys({ heartbeatAt: ago(200) }), "worker heartbeat")).toEqual(row1("worker heartbeat", amber("no pulse for 3 min 20 s — is chain-gateway serve running?")));
    expect(row(keys({ accountRootAgeSeconds: ACCOUNT_WINDOW - 30, heartbeatAt: ago(90) }), "accounts register age")).toEqual(
      row1("accounts register age", amber("48 h 1 min — EXPIRED, past its 48 h window "), muted("(47 h 59 min 30 s at the last heartbeat, 1 min 30 s ago)")),
    );
    // A MISMATCH: the sentence alone is amber, and the protocol and its clock move to a second line beneath.
    expect(row(keys({ vendoredSpecVersion: 8001010 }), "version pair")).toEqual({
      key: "version pair",
      lines: [
        [plain("chain: 8001020 · gateway: 8001010 — "), amber("MISMATCH: gateway halted. Contact technical support.")],
        [plain("dart protocol 76f766f7 · at 13 Oct 2026, 16:23:58 UTC")],
      ],
    });
    expect(row(keys({ rootMatches: false }), "registers")).toEqual(
      row1("registers", plain("chain: does not match · gateway's copy at block 26,419,755 — "), amber("MISMATCH: settlements will fail. Contact technical support.")),
    );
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

/* ─── DESK CHORE 8a — the Mediate table, the case and its acts, the Settlements tab, the refuse page (the brief §3.9; addendum 1) ─── */

const DC8_NOW = utc(2026, 10, 24, 9, 0);
/** A verdict as the queue and the case cite it. */
const verdict8 = (over: Partial<CaseVerdict> = {}): CaseVerdict => ({
  id: "dc8a0000-0001-4000-8000-000000000001",
  action: "SETTLE",
  allowed: true,
  reasons: [],
  rulesetVersion: "2026-09-29.1",
  recordedAt: utc(2026, 10, 2, 9, 30),
  ...over,
});
/** One row of the queue: Tom R.'s 105 under the referring offering, raised 2 Oct, nobody holding it. */
const queueRow = (over: Partial<MediationRow> = {}): MediationRow => ({
  settlementId: "dc8a0000-0002-4000-8000-000000000001",
  kind: "issuance",
  state: "pending",
  parties: { from: { kind: "entity", name: "Walkthrough Holdings Ltd" }, to: { kind: "investor", name: "Tom R." } },
  moreLegs: 0,
  tokens: 105n,
  consideration: { amountMinor: 131250n, currency: "GBP" },
  verdict: null,
  raisedAt: utc(2026, 10, 2, 9, 0),
  clock: "chain",
  referral: "referred",
  // R2a: A ROW FROM BEFORE R2a — no record; R2a's words are pinned with one beside it.
  record: null,
  holder: { kind: "not-held" },
  party: false,
  ...over,
});
/** A settlement raised by others: no order, no amount, its legs as the chain left them. */
const strangers = (over: Partial<MediationRow> = {}): MediationRow =>
  queueRow({ kind: "external", parties: { from: { kind: "investor", name: "Tom T." }, to: { kind: "unknown" } }, consideration: null, tokens: 25n, referral: null, ...over });
const AT_14 = utc(2026, 10, 24, 14, 0);
/** THE TAB'S READERS (desk chore 8c, §0.4): a mediator; the operator's owner or an admin, with or without the seat; an auditor. */
const MEDIATOR: SettlementsReader = { holdsOperator: false, mediates: true };
const OPERATOR: SettlementsReader = { holdsOperator: true, mediates: false };
const OPERATOR_WHO_MEDIATES: SettlementsReader = { holdsOperator: true, mediates: true };
const AUDITOR: SettlementsReader = { holdsOperator: false, mediates: false };
const REF8 = `0xbb4980be${"1".repeat(48)}a06326`;
const SUBSCAN8 = "https://polymesh-testnet.subscan.io/block/25833034";

describe("desk chore 8a — the Mediate table (§3.1, §3.9; addendum 1, A1)", () => {
  it("its title, the lead beneath its head, its seven columns — the one Settlements tab's since desk chore 8c (§3.9; ruling 6.7)", () => {
    expect(SETTLEMENTS_TABLE_WORDS.title).toBe("Settlements");
    expect(SETTLEMENTS_TABLE_WORDS.lead).toBe(
      "A case referred to a person is theirs to affirm, refuse or hold from its page; a settlement raised by others awaits the operator's verdict there; the rest are the engine's.",
    );
    expect([...SETTLEMENTS_TABLE_WORDS.columns]).toEqual(["Raised", "Settlement", "Tokens", "Amount", "Verdict", "Status", "Age"]);
  });

  it("mediateAside — silent and muted while nothing is open; amber when an exception is", () => {
    const head = "oldest first · a case whose hold expired comes back to the top · open exceptions:";
    expect(mediateAside(0)).toEqual({ text: `${head} none`, tone: "muted" });
    expect(mediateAside(1)).toEqual({ text: `${head} 1`, tone: "amber" });
    expect(mediateAside(2)).toEqual({ text: `${head} 2`, tone: "amber" });
  });

  it.each([
    ["an issuance: its kind, then its investor", queueRow(), "issuance → Tom R."],
    ["raised by others: the first leg's parties, as the platform knows them", strangers(), "external · from Tom T. to someone not on your books"],
    ["two legs beyond the first", strangers({ moreLegs: 2 }), "external · from Tom T. to someone not on your books · 2 more legs"],
    ["one leg beyond the first", strangers({ moreLegs: 1 }), "external · from Tom T. to someone not on your books · 1 more leg"],
    ["its legs not yet read back", strangers({ parties: null, tokens: null }), "external · parties not yet read back"],
  ] as const)("settlementCell — %s", (_, row, cell) => {
    expect(settlementCell(row)).toBe(cell);
  });

  /**
   * THE VERDICT CELL, EVERY BRANCH (A1). The fields that decide it: `kind`; for
   * an issuance `referral`, then for a referred case `holder.kind` — with its
   * `by`, `until` or `expiredAt`, `act` and `reasonCode` — `state` (A1d) and
   * `party` (A1b); else `verdict` — its `action`, `allowed`, `reasons` and
   * `withheld`. Amber is the one state that needs the mediator: a referred
   * case nobody has decided, still pending, read by a mediator who is no party.
   */
  it.each([
    ["referred, nobody has it — amber", queueRow(), "referred — awaiting your decision", "amber"],
    [
      "referred and affirmed — the decider, and the reason in the tree's words, after the separator holderWords writes (A1a)",
      queueRow({ state: "settled", holder: { kind: "decided", act: "affirm", byAgent: false, by: "Martin H.", reasonCode: "DECISION_REVIEWED_NO_CONCERN" } }),
      "referred — affirmed by Martin H. · reviewed — no concern",
      "plain",
    ],
    [
      "referred and refused",
      queueRow({ state: "reverted", holder: { kind: "decided", act: "refuse", byAgent: false, by: "Martin H.", reasonCode: "DECISION_SOURCE_OF_FUNDS_UNCLEAR" } }),
      "referred — refused by Martin H. · source of funds unclear",
      "plain",
    ],
    [
      "referred and held — who has it, until when, and why",
      queueRow({ holder: { kind: "held", by: "Priya S.", until: AT_14, reasonCode: "HOLD_AWAITING_DOCUMENTS" } }),
      "referred — held by Priya S. until 14:00 UTC — awaiting documents",
      "plain",
    ],
    [
      "a hold that expired — back to the top, and amber",
      queueRow({ holder: { kind: "hold-expired", by: "Priya S.", expiredAt: AT_14 } }),
      "hold expired 14:00 UTC — Priya S. · awaiting your decision",
      "amber",
    ],
    ["cleared — the engine's", queueRow({ referral: "cleared", verdict: verdict8({ action: "INVEST" }) }), "cleared — the offering does not require a mediator", "plain"],
    ["before W1, born under the order's INVEST", queueRow({ referral: null, verdict: verdict8({ action: "INVEST" }) }), "allowed at order time (level 1)", "plain"],
    ["before W1, judged at settlement time", queueRow({ referral: null, verdict: verdict8() }), "allowed at settlement time — before W1", "plain"],
    [
      "before W1, refused at settlement time — its codes",
      queueRow({ referral: null, verdict: verdict8({ allowed: false, reasons: ["DECISION_SANCTIONS_CONCERN"] }) }),
      "refused at settlement time — before W1 · DECISION_SANCTIONS_CONCERN",
      "plain",
    ],
    ["before W1, never judged at settlement time (A1c)", queueRow({ referral: null, verdict: null }), "not yet judged at settlement time — before W1", "plain"],
    // DESK CHORE 8c (§0.4): read by a mediator who does not hold the operator — the operator's to judge, plain.
    ["raised by others, not yet judged", strangers({ verdict: null }), "raised by others — awaiting the operator's verdict", "plain"],
    [
      "raised by others, refused — its codes",
      strangers({ verdict: verdict8({ action: "REFUSE_SETTLEMENT", allowed: false, reasons: ["UNKNOWN_COUNTERPARTY"], rulesetVersion: null }) }),
      "refused · UNKNOWN_COUNTERPARTY",
      "plain",
    ],
    [
      "raised by others, allowed with no codes",
      strangers({ verdict: verdict8({ action: "REFUSE_SETTLEMENT", allowed: true, reasons: [], rulesetVersion: null }) }),
      "allowed · no codes",
      "plain",
    ],
    ["referred, undecided and no longer pending — nobody can decide it (A1d), muted", queueRow({ state: "rejected" }), "referred — no longer pending — nothing is left to decide", "muted"],
    [
      "a hold that expired on a case no longer pending (A1d), muted",
      queueRow({ state: "rejected", holder: { kind: "hold-expired", by: "Priya S.", expiredAt: AT_14 } }),
      "referred — no longer pending — nothing is left to decide",
      "muted",
    ],
    [
      "a party's decided case — the grounds withheld (A1b)",
      queueRow({ party: true, state: "settled", holder: { kind: "decided", act: "affirm", byAgent: false, by: "Martin H.", reasonCode: null } }),
      "decision: recorded — the grounds are not shown to a party",
      "plain",
    ],
    [
      "a party's held case — the reason withheld",
      queueRow({ party: true, holder: { kind: "held", by: "Priya S.", until: AT_14, reasonCode: null } }),
      "referred — held by Priya S. until 14:00 UTC — the reason is not shown to a party",
      "plain",
    ],
    ["a party's case nobody has — not theirs to decide, never amber", queueRow({ party: true }), "referred — awaiting a mediator's decision", "plain"],
    [
      "a party's case whose hold expired — never amber",
      queueRow({ party: true, holder: { kind: "hold-expired", by: "Priya S.", expiredAt: AT_14 } }),
      "referred — awaiting a mediator's decision",
      "plain",
    ],
    ["a party's case no longer pending — the sentence is everyone's", queueRow({ party: true, state: "rejected" }), "referred — no longer pending — nothing is left to decide", "muted"],
    [
      "a party's settlement raised by others — the codes withheld",
      strangers({ party: true, verdict: verdict8({ action: "REFUSE_SETTLEMENT", allowed: false, reasons: [], withheld: true, rulesetVersion: null }) }),
      "refused · reasons not shown to a party",
      "plain",
    ],
    [
      "a party's before-W1 refusal — the codes withheld",
      queueRow({ party: true, referral: null, verdict: verdict8({ allowed: false, reasons: [], withheld: true }) }),
      "refused at settlement time — before W1 · reasons not shown to a party",
      "plain",
    ],
  ] as const)("verdictCell — %s (read by a mediator, as 8a's every reader was)", (_, row, text, tone) => {
    expect(verdictCell(row, MEDIATOR)).toEqual({ text, tone });
  });

  it("queueCells — an issuance: the day, the case one step away, the tokens, the amount through the ledger, the verdict, the pill, the age", () => {
    expect(queueCells(queueRow({ tokens: 1050n, consideration: { amountMinor: 1312500n, currency: "GBP" } }), DC8_NOW, "/o/h/assets/a/cases/s", MEDIATOR)).toEqual({
      raised: "2 Oct 2026",
      settlement: { text: "issuance → Tom R.", href: "/o/h/assets/a/cases/s" },
      tokens: "1,050",
      amount: "£13,125.00",
      verdict: { text: "referred — awaiting your decision", tone: "amber" },
      status: "pending",
      age: "22 d",
    });
  });

  it("queueCells — raised by others: no amount; the tokens as the chain left them, or a dash while not read back", () => {
    expect(queueCells(strangers({ raisedAt: utc(2026, 10, 24, 8, 48), state: "rejected" }), DC8_NOW, "/c", MEDIATOR)).toEqual({
      raised: "24 Oct 2026",
      settlement: { text: "external · from Tom T. to someone not on your books", href: "/c" },
      tokens: "25",
      amount: "—",
      // DESK CHORE 8c (addendum 1, A2): the act's own set — unjudged and no longer pending is still the operator's.
      verdict: { text: "raised by others — awaiting the operator's verdict", tone: "plain" },
      status: "rejected",
      age: "12 min",
    });
    expect(queueCells(strangers({ parties: null, tokens: null }), DC8_NOW, "/c", MEDIATOR)).toMatchObject({
      settlement: { text: "external · parties not yet read back", href: "/c" },
      tokens: "—",
      amount: "—",
    });
  });

  it("the amount in the asset's own currency — never GBP's by assumption (iron rule 1)", () => {
    expect(queueCells(queueRow({ consideration: { amountMinor: 1312500n, currency: "JPY" } }), DC8_NOW, "/c", MEDIATOR).amount).toBe("¥1,312,500");
  });
});

/**
 * DESK CHORE 8c — THE VERDICT CELL BY ITS READER (§0.4; addendum 1, A1, A2):
 * amber is the one state that needs THIS reader. A stranger's settlement
 * awaiting the operator's verdict — the act's own set: external, no verdict
 * linked or recorded, whatever its state — amber for a reader who holds the
 * operator, plain for anyone else. A referred case nobody has decided, amber
 * for a reader who mediates and is no party; a reader without the mediator
 * seat reads the party's words, plain. The party test stays first.
 */
describe("desk chore 8c — the Verdict cell by its reader (§0.4; addendum 1, A1, A2)", () => {
  const awaiting = strangers({ verdict: null });
  it.each([
    ["a stranger's, awaiting — the operator, amber", awaiting, OPERATOR, "raised by others — awaiting your verdict", "amber"],
    ["a stranger's, awaiting — the operator who also mediates, amber", awaiting, OPERATOR_WHO_MEDIATES, "raised by others — awaiting your verdict", "amber"],
    ["a stranger's, awaiting — a mediator, plain", awaiting, MEDIATOR, "raised by others — awaiting the operator's verdict", "plain"],
    ["a stranger's, awaiting — an auditor, plain", awaiting, AUDITOR, "raised by others — awaiting the operator's verdict", "plain"],
    // A2: THE ACT'S OWN SET, NOT THE DOMAIN STATE — unjudged and no longer pending, still the operator's to refuse.
    ["a stranger's, unjudged and rejected — the operator, still amber (A2)", strangers({ verdict: null, state: "rejected" }), OPERATOR, "raised by others — awaiting your verdict", "amber"],
    [
      "a stranger's, refused — 8a's words, for the operator too",
      strangers({ verdict: verdict8({ action: "REFUSE_SETTLEMENT", allowed: false, reasons: ["UNKNOWN_COUNTERPARTY"], rulesetVersion: null }) }),
      OPERATOR,
      "refused · UNKNOWN_COUNTERPARTY",
      "plain",
    ],
    // A1: A REFERRED CASE, BY WHO MAY DECIDE IT.
    ["referred, nobody has it — a mediator, amber", queueRow(), MEDIATOR, "referred — awaiting your decision", "amber"],
    ["referred, nobody has it — the operator who mediates, amber", queueRow(), OPERATOR_WHO_MEDIATES, "referred — awaiting your decision", "amber"],
    ["referred, nobody has it — the operator without the seat, plain", queueRow(), OPERATOR, "referred — awaiting a mediator's decision", "plain"],
    ["referred, nobody has it — an auditor, plain", queueRow(), AUDITOR, "referred — awaiting a mediator's decision", "plain"],
    [
      "a hold that expired — a mediator, amber",
      queueRow({ holder: { kind: "hold-expired", by: "Priya S.", expiredAt: AT_14 } }),
      MEDIATOR,
      "hold expired 14:00 UTC — Priya S. · awaiting your decision",
      "amber",
    ],
    [
      "a hold that expired — an auditor, plain",
      queueRow({ holder: { kind: "hold-expired", by: "Priya S.", expiredAt: AT_14 } }),
      AUDITOR,
      "hold expired 14:00 UTC — Priya S. · awaiting a mediator's decision",
      "plain",
    ],
    [
      "a hold that expired — the operator without the seat, plain",
      queueRow({ holder: { kind: "hold-expired", by: "Priya S.", expiredAt: AT_14 } }),
      OPERATOR,
      "hold expired 14:00 UTC — Priya S. · awaiting a mediator's decision",
      "plain",
    ],
    // THE PARTY TEST FIRST: a party who mediates is still a party.
    ["a party's case, read by a party who mediates — never amber", queueRow({ party: true }), MEDIATOR, "referred — awaiting a mediator's decision", "plain"],
  ] as const)("verdictCell — %s", (_, row, reader, text, tone) => {
    expect(verdictCell(row, reader)).toEqual({ text, tone });
  });
});

/** One case file: Tom R.'s 100 under the referring offering, raised by the chain's clock on 7 Oct, the act open. */
const caseFile = (over: Partial<CaseFile> = {}): CaseFile => ({
  settlementId: "dc8a0000-0003-4000-8000-000000000001",
  kind: "issuance",
  state: "pending",
  settlementRef: REF8,
  raisedAt: utc(2026, 10, 7, 10, 14),
  clock: "chain",
  chainStatus: null,
  order: { tokens: 100n, consideration: { amountMinor: 125000n, currency: "GBP" }, investor: "Tom R.", placedAt: utc(2026, 10, 7, 10, 12) },
  orderVerdict: verdict8({ action: "INVEST" }),
  settlementVerdict: null,
  decision: null,
  drift: null,
  legs: [
    {
      legId: 0,
      tokens: 100n,
      from: { kind: "entity", name: "Walkthrough Holdings Ltd" },
      to: { kind: "investor", name: "Tom R." },
      senderStatus: "affirmed",
      receiverStatus: "affirmed",
      mediatorStatus: "pending",
    },
  ],
  evidence: [],
  chainAnswer: null,
  referral: {
    kind: "referred",
    offering: "Walkthrough Series 2",
    requirement: { kind: "required", reason: "this offering's regime requires a review of every subscription", pin: { by: "Martin H.", at: utc(2026, 9, 29, 10, 39) } },
    // A ROW FROM BEFORE R2a: no grounds, no version — today's words (R2a's are pinned beside them).
    record: null,
  },
  holds: [],
  personDecision: null,
  act: { kind: "open", acts: ["affirm", "refuse", "hold"] },
  party: false,
  completion: null,
  exceptions: [],
  provisional: null,
  recordedRunBinds: false,
  ...over,
});
/** A stranger's case: one verdict — the operator's refusal — and the chain's answer kept apart from ours. */
const strangersFile = (over: Partial<CaseFile> = {}): CaseFile =>
  caseFile({
    kind: "external",
    state: "rejected",
    order: null,
    orderVerdict: null,
    settlementVerdict: verdict8({ action: "REFUSE_SETTLEMENT", allowed: false, reasons: ["UNKNOWN_COUNTERPARTY"], rulesetVersion: null }),
    decision: verdict8({ action: "REFUSE_SETTLEMENT", allowed: false, reasons: ["UNKNOWN_COUNTERPARTY"], rulesetVersion: null }),
    legs: [
      { legId: 0, tokens: 25n, from: { kind: "investor", name: "Tom T." }, to: { kind: "unknown" }, senderStatus: "affirmed", receiverStatus: "pending", mediatorStatus: "rejected" },
      { legId: 1, tokens: 5n, from: { kind: "investor", name: "Tom T." }, to: { kind: "unknown" }, senderStatus: "affirmed", receiverStatus: "pending", mediatorStatus: "rejected" },
    ],
    chainAnswer: {
      verdictAllowed: false,
      rejectedAt: utc(2026, 10, 7, 11, 0),
      reject: { blockNumber: 25_833_034n, blockHash: `0x${"82".repeat(32)}`, extrinsicHash: `0x${"9e".repeat(32)}`, observedAt: utc(2026, 10, 7, 11, 1), superseded: 0 },
    },
    referral: { kind: "external" },
    act: { kind: "closed", refusal: "external" },
    ...over,
  });
const REFERRAL_LINE =
  'referred: Walkthrough Series 2 requires a mediator — "this offering\'s regime requires a review of every subscription" — pinned at publication by Martin H. (issuer), 29 Sep 2026, 10:39 UTC';
/** A person's decision, signed — the mediate job done at the block its signature landed in. */
const decided8 = (over: Partial<CaseDecision> = {}): CaseDecision => ({
  act: "affirm",
  by: "Priya S.",
  byAgent: false,
  reasonCode: "DECISION_REVIEWED_NO_CONCERN",
  note: "checked against the register",
  decidedAt: utc(2026, 10, 7, 10, 45),
  verdictId: "dc8a0000-0004-4000-8000-000000000001",
  job: {
    job: { id: "dc8a0000-0005-4000-8000-000000000001", state: "done", attempts: 1, lastError: null, createdAt: utc(2026, 10, 7, 10, 45), lastAttemptAt: null, nextAttemptAt: null },
    history: [],
  },
  signedAtBlock: 1010n,
  money: null,
  owes: { raise: false, money: false },
  ...over,
});

describe("desk chore 8a — the case page (§3.2, §3.9; addendum 1, A3; the reading's C5)", () => {
  it("its cards, its records' keys, the legs' columns", () => {
    expect(Object.values(CASE_PAGE_WORDS.cards)).toEqual(["The case", "Legs", "Evidence", "The decision"]);
    expect([...CASE_PAGE_WORDS.legColumns]).toEqual(["Leg", "Tokens", "From", "To", "Sender", "Receiver", "Mediator"]);
    // A3: THE DECISION CARD'S KEY IS `exceptions` — the card is this settlement's.
    expect(CASE_PAGE_WORDS.keys.exceptions).toBe("exceptions");
    // THE EMPTY CARDS' SENTENCES, today's.
    expect([CASE_WORDS.legsNotRead, CASE_WORDS.noEvidence]).toEqual(["legs: not yet read back", "evidence: none yet"]);
  });

  it("caseHeading — Case · the Settlement cell's words", () => {
    expect(caseHeading(caseFile())).toBe("Case · issuance → Tom R.");
    expect(caseHeading(strangersFile())).toBe("Case · external · from Tom T. to someone not on your books · 1 more leg");
    expect(caseHeading(strangersFile({ legs: [] }))).toBe("Case · external · parties not yet read back");
  });

  it("caseFactsLine — raised by its clock, the tokens, the amount, the reference", () => {
    expect(caseFactsLine(caseFile())).toBe("raised 7 Oct 2026, 10:14 UTC · 100 tokens · £1,250.00 · reference 0xbb4980be…a06326");
    expect(caseFactsLine(caseFile({ clock: "ours" }))).toBe(
      "raised 7 Oct 2026, 10:14 UTC (our clock — no block time on this row) · 100 tokens · £1,250.00 · reference 0xbb4980be…a06326",
    );
    expect(caseFactsLine(caseFile({ settlementRef: null }))).toBe("raised 7 Oct 2026, 10:14 UTC · 100 tokens · £1,250.00 · reference not yet recorded");
    // RAISED BY OTHERS: the tokens summed over its legs, as the queue sums them; no amount (the reading's C5).
    expect(caseFactsLine(strangersFile())).toBe("raised 7 Oct 2026, 10:14 UTC · 30 tokens · reference 0xbb4980be…a06326");
    expect(caseFactsLine(strangersFile({ legs: [] }))).toBe("raised 7 Oct 2026, 10:14 UTC · tokens not yet read back · reference 0xbb4980be…a06326");
  });

  it("caseCardRows — every sentence the case file printed, under its key: a referred case, undecided", () => {
    expect(caseCardRows(caseFile())).toEqual([
      { key: "chain status", lines: ["none published yet"] },
      { key: "order", lines: ["100 tokens · £1,250.00 · by Tom R. · placed 7 Oct 2026, 10:12 UTC"] },
      { key: "order-time verdict", lines: ["INVEST · allowed · reasons: none · ruleset 2026-09-29.1"] },
      { key: "settlement-time verdict", lines: ["not yet judged — runs when a decision is made"] },
      { key: "drift", lines: ["not assessable — no settlement-time verdict yet"] },
      { key: "referral", lines: [REFERRAL_LINE] },
    ]);
  });

  it("caseCardRows — R-21's reading as its own row, where there is one; and when the rules could not be read", () => {
    const rows = caseCardRows(caseFile({ provisional: { allowed: true, reasons: [], rulesetVersion: "2026-09-29.1" } }));
    expect(rows.at(-1)).toEqual({
      key: "provisional",
      lines: ["if decided now, the rules would say: SETTLE · allowed · reasons: none · ruleset 2026-09-29.1 — provisional: recorded nowhere; the run that binds is made at the decision"],
    });
    expect(caseCardRows(caseFile({ provisional: { unavailable: true, cause: "probe" } })).at(-1)).toEqual({
      key: "provisional",
      lines: ["provisional reading unavailable — the rules could not be read; the decision is unaffected"],
    });
  });

  it("caseCardRows — the settlement-time verdict's five sentences, and the drift that follows it", () => {
    const sv = (over: Partial<CaseFile>) => caseCardRows(caseFile(over)).find((row) => row.key === "settlement-time verdict")?.lines;
    const settle = verdict8({ rulesetVersion: "2026-09-29.2" });
    expect(sv({ settlementVerdict: settle, drift: { reasons: false, ruleset: true } })).toEqual(["SETTLE · allowed · reasons: none · ruleset 2026-09-29.2"]);
    const binding = verdict8({ allowed: false, reasons: ["SUBJECT_NOT_VERIFIED"], recordedAt: utc(2026, 10, 7, 11, 0) });
    expect(sv({ settlementVerdict: binding, recordedRunBinds: true })).toEqual([
      "SETTLE · refused · reasons: SUBJECT_NOT_VERIFIED · ruleset 2026-09-29.1 · recorded 7 Oct 2026, 11:00 UTC by an attempt that did not complete — this run binds any decision (R-21)",
    ]);
    expect(sv({ settlementVerdict: { ...binding, reasons: [], withheld: true }, recordedRunBinds: true, party: true })).toEqual(["recorded — the grounds are not shown to a party"]);
    expect(sv({ referral: { kind: "before-w1" }, decision: verdict8({ action: "INVEST" }) })).toEqual(["not yet judged — level 1 judges by the order-time verdict"]);
    expect(sv({ referral: { kind: "before-w1" } })).toEqual(["not yet judged"]);
    const drift = caseCardRows(caseFile({ settlementVerdict: settle, drift: { reasons: false, ruleset: true } })).find((row) => row.key === "drift")?.lines;
    expect(drift).toEqual(["the ruleset changed, 2026-09-29.1 to 2026-09-29.2"]);
  });

  it("caseCardRows — a settlement raised by others: no order, the operator's verdict, no drift, no referral", () => {
    expect(caseCardRows(strangersFile())).toEqual([
      { key: "chain status", lines: ["none published yet"] },
      { key: "order", lines: ["none — raised by others"] },
      { key: "order-time verdict", lines: ["none — raised by others"] },
      { key: "the operator's verdict", lines: ["REFUSE_SETTLEMENT · refused · reasons: UNKNOWN_COUNTERPARTY · no ruleset"] },
      { key: "drift", lines: ["not applicable — raised by others, one verdict"] },
      { key: "referral", lines: ["none — raised by others"] },
    ]);
    expect(caseCardRows(strangersFile({ settlementVerdict: null, decision: null, chainStatus: 2 }))).toEqual(
      expect.arrayContaining([
        { key: "chain status", lines: ["rejected"] },
        { key: "the operator's verdict", lines: ["none yet — awaiting a verdict"] },
      ]),
    );
  });

  it("legCells — seven cells, the parties by name or not on your books, the statuses as the chain's words", () => {
    expect(legCells(caseFile().legs[0]!)).toEqual({
      leg: "0",
      tokens: "100",
      from: "Walkthrough Holdings Ltd",
      to: "Tom R.",
      sender: "affirmed",
      receiver: "affirmed",
      mediator: "pending",
    });
    expect(legCells(strangersFile().legs[1]!)).toMatchObject({ leg: "1", tokens: "5", from: "Tom T.", to: "someone not on your books", mediator: "rejected" });
  });

  it("decisionCardRows — a referred case, undecided: none yet, yours to make; no hold; no exception", () => {
    expect(decisionCardRows(caseFile())).toEqual([
      { key: "decision", lines: ["none yet — yours to make"] },
      { key: "holds", lines: ["none"] },
      { key: "exceptions", lines: ["none"] },
    ]);
  });

  it("decisionCardRows — a person's decision and what it did, a hold it ended, an exception on the settlement", () => {
    const rows = decisionCardRows(
      caseFile({
        state: "settled",
        personDecision: decided8(),
        act: { kind: "closed", refusal: "decided" },
        holds: [
          {
            by: "Priya S.",
            reasonCode: "HOLD_AWAITING_DOCUMENTS",
            note: "asked for the source of funds",
            from: utc(2026, 10, 7, 10, 20),
            until: utc(2026, 10, 8, 10, 20),
            status: "ended",
            endedAt: utc(2026, 10, 7, 10, 45),
          },
        ],
        exceptions: [
          { key: "event:x:SettlementDecided", kind: "event", status: "open", detail: { kind: "event", eventType: "SettlementDecided", of: "decision", id: "dc8a0000-0006-4000-8000-000000000001" }, act: null, by: null, at: null, note: null },
        ],
      }),
    );
    expect(rows).toEqual([
      {
        key: "decision",
        lines: [
          'affirmed by Priya S. (mediator) · reviewed — no concern · "checked against the register" · 7 Oct 2026, 10:45 UTC · verdict dc8a0000-0004-4000-8000-000000000001',
          "the mediator's affirmation: signed at block 1010",
        ],
      },
      {
        key: "holds",
        lines: [
          'hold by Priya S. (mediator) · awaiting documents · "asked for the source of funds" · 7 Oct 2026, 10:20 UTC – 8 Oct 2026, 10:20 UTC · ended by the decision, 10:45 UTC',
        ],
      },
      { key: "exceptions", lines: ["event · open · SettlementDecided not recorded for decision dc8a0000-0006-4000-8000-000000000001"] },
    ]);
  });

  it("decisionCardRows — a refusal's money owed, and the attempt to complete it; for a party, the grounds withheld and the gate's sentence last", () => {
    const owed = decisionCardRows(
      caseFile({
        state: "rejected",
        personDecision: decided8({ act: "refuse", reasonCode: "DECISION_SANCTIONS_CONCERN", note: null, money: { state: "owed", reference: "order.refused:x" }, owes: { raise: false, money: true } }),
        act: { kind: "complete" },
        completion: { at: utc(2026, 10, 7, 11, 0), owed: { raise: false, money: true }, why: "Cannot combine GBP with EUR: amounts sum only within one currency.", completedAt: null },
      }),
    ).find((row) => row.key === "decision")?.lines;
    expect(owed).toEqual([
      "refused by Priya S. (mediator) · sanctions concern · 7 Oct 2026, 10:45 UTC · verdict dc8a0000-0004-4000-8000-000000000001",
      "the mediator's refusal: signed at block 1010",
      `the money's return: owed — "complete the decision" returns it`,
      "last attempt 7 Oct 2026, 11:00 UTC — Cannot combine GBP with EUR: amounts sum only within one currency.",
    ]);
    const party = decisionCardRows(
      caseFile({ party: true, personDecision: decided8({ reasonCode: null, note: null }), act: { kind: "closed", refusal: "party" }, exceptions: "withheld" }),
    );
    expect(party).toEqual([
      { key: "decision", lines: ["recorded — the grounds are not shown to a party", "the mediator's affirmation: signed at block 1010"] },
      { key: "holds", lines: ["none"] },
      { key: "exceptions", lines: ["not shown to a party"] },
      { key: "act", lines: ["you are a party to this settlement"] },
    ]);
  });

  it("decisionCardRows — the engine's and the operator's decisions, and the gate's sentence where the act is closed", () => {
    const decision = (over: Partial<CaseFile>) => decisionCardRows(caseFile(over)).find((row) => row.key === "decision")?.lines;
    const beforeW1 = { referral: { kind: "before-w1" } as const, act: { kind: "closed", refusal: "before-w1" } as const };
    expect(decision(beforeW1)).toEqual(["none recorded yet"]);
    expect(decision({ ...beforeW1, decision: verdict8({ action: "INVEST" }) })).toEqual([
      "pending — level 1 affirms against the order-time verdict once both parties have affirmed",
    ]);
    expect(decision({ ...beforeW1, state: "settled", decision: verdict8() })).toEqual(["SETTLE · allowed — the platform affirmed against it (level 1)"]);
    // CHAIN CHORE 4 (addendum 2, B — R-50): before W1 is not a person's, and the one sentence is true of both kinds.
    expect(decisionCardRows(caseFile(beforeW1)).at(-1)).toEqual({
      key: "act",
      lines: ["before W1 — not a person's: the engine's where it carries a verdict, the operator's recovery where it carries none"],
    });
    const cleared = { kind: "cleared", offering: "Walkthrough Series 1", requirement: { kind: "not-required", reason: "no review", pin: null }, record: null } as const;
    // CHAIN CHORE 4 (ruling 9.4; the order §0.8): A CLEARED CASE WITH ITS ACT OPEN says whose it is, last, where the
    // retired refusal stood — and one the engine has in flight says that, in the gate's sentence.
    expect(decisionCardRows(caseFile({ referral: cleared })).at(-1)).toEqual({
      key: "act",
      lines: ["cleared by the engine — yours to take; the engine affirms it when both parties have affirmed, unless you act first"],
    });
    expect(decisionCardRows(caseFile({ referral: cleared, act: { kind: "closed", refusal: "engine-mediating" } })).at(-1)).toEqual({
      key: "act",
      lines: ["the engine's affirmation is in flight — too late to take it"],
    });
    // A REFERRED CASE WITH ITS ACT OPEN carries no such row: its "yours to make" is the decision's own line.
    expect(decisionCardRows(caseFile({})).map((row) => row.key)).not.toContain("act");
    // A REFERRED CASE NOBODY MAY DECIDE NOW: none yet, and no "yours to make".
    expect(decision({ act: { kind: "closed", refusal: "not-pending" }, state: "rejected" })).toEqual(["none yet"]);
  });

  it("decisionCardRows — the decision line on a cleared case follows the hand (chain chore 4; addendum 2, D — R-52): held, lapsed, decided", () => {
    const cleared = { kind: "cleared", offering: "Riverside Loan Notes — Series 3", requirement: { kind: "not-required", reason: "no review", pin: null }, record: null } as const;
    const engine = { referral: cleared, decision: verdict8({ action: "INVEST" }) };
    const decision = (over: Partial<CaseFile>) => decisionCardRows(caseFile({ ...engine, ...over })).find((row) => row.key === "decision")?.lines;
    const hold = (status: CaseFile["holds"][number]["status"], until: Date): CaseFile["holds"][number] => ({
      by: "Priya S.",
      reasonCode: "HOLD_ESCALATED",
      note: null,
      from: utc(2026, 11, 1, 9, 0),
      until,
      status,
      endedAt: null,
    });
    // NO HAND: the engine's line, as before.
    expect(decision({})).toEqual(["pending — level 1 affirms against the order-time verdict once both parties have affirmed"]);
    // 1 · A HOLD STANDING — amber for the reader whose act it is; the party's words, plain.
    expect(decision({ holds: [hold("in force", utc(2026, 11, 1, 14, 20))] })).toEqual([
      { text: "pending — held by Priya S. until 14:20 UTC — the engine stands down · awaiting your decision", tone: "amber" },
    ]);
    expect(decision({ holds: [hold("in force", utc(2026, 11, 1, 14, 20))], party: true, act: { kind: "closed", refusal: "party" } })).toEqual([
      { text: "pending — held by Priya S. until 14:20 UTC — the engine stands down · awaiting a mediator's decision", tone: "plain" },
    ]);
    // 2 · A HOLD LAPSED — still a hand; the newest hold is the one read, an older renewed one beneath it is not.
    expect(decision({ holds: [hold("expired", utc(2026, 11, 1, 12, 5)), hold("renewed", utc(2026, 11, 1, 11, 0))] })).toEqual([
      { text: "pending — hold expired 12:05 UTC — Priya S. — the engine stands down · awaiting your decision", tone: "amber" },
    ]);
    // 3 · A PERSON'S DECISION — the referred branch's words as they stand: the decision says itself.
    expect(decision({ personDecision: decided8(), act: { kind: "closed", refusal: "decided" }, holds: [hold("ended", utc(2026, 11, 1, 14, 20))] })).toEqual([
      'affirmed by Priya S. (mediator) · reviewed — no concern · "checked against the register" · 7 Oct 2026, 10:45 UTC · verdict dc8a0000-0004-4000-8000-000000000001',
      "the mediator's affirmation: signed at block 1010",
    ]);
    // A REFERRED CASE A PERSON HOLDS keeps its own line: the condition is the cleared case's alone.
    expect(decision({ referral: caseFile().referral, decision: null, holds: [hold("in force", utc(2026, 11, 1, 14, 20))] })).toEqual(["none yet — yours to make"]);
  });

  it("decisionCardRows — a settlement raised by others: ours, and the chain's answer with its witness by block number; the gate's sentence last", () => {
    expect(decisionCardRows(strangersFile())).toEqual([
      { key: "decision", lines: ["REFUSE_SETTLEMENT · refused — the operator's refusal"] },
      { key: "holds", lines: ["none"] },
      { key: "exceptions", lines: ["none"] },
      { key: "ours", lines: ["unauthorized settlement attempted — refused"] },
      {
        key: "the chain",
        lines: [],
        answer: { lead: "rejected on chain", link: { text: "open on subscan", href: SUBSCAN8 }, tail: "block hash 0x82828282…828282" },
      },
      { key: "act", lines: ["raised by others — the operator's to refuse"] },
    ]);
    // NOTHING DECIDED YET: no witness to read — the chain's own status, or that it has published none.
    const fresh = decisionCardRows(strangersFile({ settlementVerdict: null, decision: null, chainStatus: null }));
    expect(fresh.find((row) => row.key === "ours")).toEqual({ key: "ours", lines: ["no verdict recorded yet"] });
    expect(fresh.find((row) => row.key === "the chain")).toEqual({ key: "the chain", lines: ["no status published yet"] });
  });

  it("caseActs — the three as links where the act is open; refuse and hold once the second run refused (I-14); the one control on a decided case that owes; nothing where the gates refuse", () => {
    const href = (act: string) => `/o/h/assets/b/cases/c/${act}`;
    expect(caseActs(caseFile(), href, null)).toEqual([
      { act: "affirm", text: "Affirm", href: "/o/h/assets/b/cases/c/affirm" },
      { act: "refuse", text: "Refuse", href: "/o/h/assets/b/cases/c/refuse" },
      { act: "hold", text: "Hold", href: "/o/h/assets/b/cases/c/hold" },
    ]);
    expect(caseActs(caseFile({ act: { kind: "open", acts: ["refuse", "hold"] } }), href, null).map((link) => link.text)).toEqual(["Refuse", "Hold"]);
    expect(caseActs(caseFile({ act: { kind: "complete" } }), href, null)).toEqual([{ act: "complete", text: "Complete the decision", href: "/o/h/assets/b/cases/c/complete" }]);
    expect(caseActs(caseFile({ act: { kind: "closed", refusal: "decided" } }), href, null)).toEqual([]);
    expect(caseActs(caseFile({ act: null }), href, null)).toEqual([]);
  });

  /**
   * DESK CHORE 8c — THE OPERATOR'S *REFUSE* (§0.5; addendum 1, A2): a link to the
   * refuse page for a reader who holds the operator — the page passes its href,
   * nobody else's page does — on a settlement raised by others with no verdict of
   * ours linked or recorded, whatever its state. Never on an issuance, never once
   * a verdict is ours; never beside the mediator's acts, which are an issuance's.
   */
  it("caseActs — the operator's Refuse: on a stranger's settlement awaiting our verdict, for the reader the page names; nothing otherwise (desk chore 8c)", () => {
    const href = (act: string) => `/o/h/assets/b/cases/c/${act}`;
    const refuse = "/o/h/assets/b/settlements/c/refuse";
    const awaiting = strangersFile({ state: "pending", settlementVerdict: null, decision: null, chainAnswer: null, act: { kind: "closed", refusal: "no-seat" } });
    const said = (file: CaseFile, refuseHref: string | null) => caseActs(file, href, refuseHref).map((link) => [link.text, link.href]);
    expect(said(awaiting, refuse)).toEqual([["Refuse", refuse]]);
    // A2: UNJUDGED AND NO LONGER PENDING — the act admits it, so the link stands.
    expect(said({ ...awaiting, state: "rejected" }, refuse)).toEqual([["Refuse", refuse]]);
    // THE MEDIATOR'S ACT ROW ON AN EXTERNAL IS `external`, and the operator's link is the same.
    expect(said({ ...awaiting, act: { kind: "closed", refusal: "external" } }, refuse)).toEqual([["Refuse", refuse]]);
    // NOT FOR A READER WHO DOES NOT HOLD THE OPERATOR: the page passes no href.
    expect(said(awaiting, null)).toEqual([]);
    // NOT ONCE OURS IS RECORDED — the refusal recorded, whether or not yet linked.
    expect(said(strangersFile(), refuse)).toEqual([]);
    // NEVER ON AN ISSUANCE: the mediator's acts are the issuance's, and stay as they were.
    expect(said(caseFile(), refuse)).toEqual([
      ["Affirm", href("affirm")],
      ["Refuse", href("refuse")],
      ["Hold", href("hold")],
    ]);
    expect(said(caseFile({ act: { kind: "closed", refusal: "no-seat" } }), refuse)).toEqual([]);
  });
});

describe("desk chore 8a — the act pages (§3.2, §3.9; addendum 1, A5, A6)", () => {
  it.each([
    ["affirm", "Affirm the case", "Affirming records your decision with its reason and queues the mediator's affirmation on chain; it cannot be undone.", "Affirm"],
    ["refuse", "Refuse the case", "Refusing records your decision with its reason, queues the mediator's refusal and posts the money's return; it cannot be undone.", "Refuse"],
    ["hold", "Hold the case", "Holding keeps the case for the hours you give; nothing moves on chain, and another mediator sees who has it and until when.", "Hold"],
    [
      "complete",
      "Complete the decision",
      "Completing records what the decision still owes — its event, the mediator's act, the money's return — and nothing else.",
      "Complete the decision",
    ],
  ] as const)("%s — its heading, its sentence, its one button (A5: Hold, the hours beside it; A6: complete names the event)", (act, heading, sentence, button) => {
    expect(actHeading(act)).toBe(heading);
    expect(actSentence(act)).toBe(sentence);
    expect(actButton(act)).toBe(button);
  });

  it("the hours' hint — the default and the ceiling from the platform's one constant (A5); the reason's prompt and the note's hint", () => {
    expect(CASE_PAGE_WORDS.hoursHint).toBe("hours — 24 unless you change it, at most 120");
    expect(CASE_PAGE_WORDS.hoursHint).toBe(`hours — ${HOLD_HOURS.default} unless you change it, at most ${HOLD_HOURS.max}`);
    expect([CASE_PAGE_WORDS.reason, CASE_PAGE_WORDS.noteHint]).toEqual(["reason", "a note — required when the reason is other"]);
  });

  it("the hours' refusal names the same ceiling — two live sources, one number (§0.3; rule 23)", () => {
    expect(DECIDE_REFUSALS.hours).toBe(`a hold lasts between 1 and ${HOLD_HOURS.max} hours`);
  });

  it("actRecordRows — the case's record above the form: the settlement, the order, raised, the referral, the provisional reading where there is one", () => {
    expect(actRecordRows(caseFile())).toEqual([
      { key: "settlement", lines: ["issuance → Tom R."] },
      { key: "order", lines: ["100 tokens · £1,250.00"] },
      { key: "raised", lines: ["7 Oct 2026, 10:14 UTC"] },
      { key: "referral", lines: [REFERRAL_LINE] },
    ]);
    const ours = actRecordRows(caseFile({ clock: "ours", provisional: { allowed: false, reasons: ["SUBJECT_NOT_VERIFIED"], rulesetVersion: "2026-09-29.1" } }));
    expect(ours.find((row) => row.key === "raised")).toEqual({ key: "raised", lines: ["7 Oct 2026, 10:14 UTC (our clock — no block time on this row)"] });
    expect(ours.at(-1)).toEqual({
      key: "provisional",
      lines: [
        "if decided now, the rules would say: SETTLE · refused · reasons: SUBJECT_NOT_VERIFIED · ruleset 2026-09-29.1 — provisional: recorded nowhere; the run that binds is made at the decision",
      ],
    });
  });

  it("owedLines — what completing would complete: the raise, the money, and a lost event (A6); nothing where nothing is owed", () => {
    const owing = (decision: Partial<CaseDecision>, over: Partial<CaseFile> = {}) =>
      owedLines(caseFile({ personDecision: decided8(decision), act: { kind: "complete" }, ...over }));
    expect(owing({ job: { job: null, history: [] }, owes: { raise: true, money: false } })).toEqual([
      `the mediator's affirmation: not yet raised — "complete the decision" raises it`,
    ]);
    expect(owing({ act: "refuse", job: { job: null, history: [] }, money: { state: "owed", reference: "order.refused:x" }, owes: { raise: true, money: true } })).toEqual([
      `the mediator's refusal: not yet raised — "complete the decision" raises it`,
      `the money's return: owed — "complete the decision" returns it`,
    ]);
    const lost = {
      exceptions: [
        { key: "event:x:SettlementDecided", kind: "event", status: "open", detail: { kind: "event", eventType: "SettlementDecided", of: "decision", id: "dc8a0000-0006-4000-8000-000000000001" }, act: null, by: null, at: null, note: null },
        // A CLOSED ONE IS NOT OWED, and another kind is not completion's to complete.
        { key: "event:y:OrderReturned", kind: "event", status: "closed", detail: { kind: "event", eventType: "OrderReturned", of: "order", id: "dc8a0000-0007-4000-8000-000000000001" }, act: null, by: null, at: null, note: null },
        { key: "evidence:z", kind: "evidence", status: "open", detail: { kind: "evidence", step: "receiver_claim" }, act: null, by: null, at: null, note: null },
      ],
    } satisfies Partial<CaseFile>;
    expect(owing({}, lost)).toEqual(["event · open · SettlementDecided not recorded for decision dc8a0000-0006-4000-8000-000000000001"]);
    expect(owedLines(caseFile({ personDecision: decided8(), act: { kind: "closed", refusal: "decided" } }))).toEqual([]);
  });
});

describe("desk chore 8a — the Settlements tab and the refuse page (§3.3, §3.9; addendum 1, A4; R-41)", () => {
  const RAISED_REF = "0xea2601eb548f39a96ce3395bbbaefe2ab70909f159449daaf243e6bfcecce673";
  const awaiting = (over: Partial<IngestedForRefusal["settlement"]> = {}, refusalRecorded = false): IngestedForRefusal => ({
    settlement: {
      id: "5e771e00-0001-4000-8000-000000000001",
      settlementRef: RAISED_REF,
      assetId: "a5537000-0001-4000-8000-000000000001",
      createdAt: utc(2026, 9, 9, 0, 5),
      raisedAt: utc(2026, 9, 8, 23, 59),
      legs: [
        {
          legId: 0, amount: 250n, senderParticipationId: "9a5c0000-0001-4000-8000-000000000001", receiverParticipationId: null,
          sender: { kind: "investor", participationId: "9a5c0000-0001-4000-8000-000000000001" }, receiver: { kind: "unknown" },
        },
      ],
      allPartiesKnown: false,
      ingestDisposition: "recorded",
      chainStatus: 0,
      ...over,
    },
    refusalRecorded,
  });
  const reject = (superseded = 0) => ({
    blockNumber: 25_833_034n,
    blockHash: `0x${"82".repeat(32)}`,
    extrinsicHash: `0x${"9e".repeat(32)}`,
    observedAt: utc(2026, 9, 12, 18, 1),
    superseded,
  });
  const judged = (over: Partial<JudgedExternal["settlement"]> = {}, grounds: readonly string[] | null = ["UNKNOWN_COUNTERPARTY"]): JudgedExternal => ({
    settlement: {
      id: "5e771e00-0009-4000-8000-000000000001",
      settlementRef: RAISED_REF,
      assetId: "a5537000-0001-4000-8000-000000000001",
      assetCode: "ZZPROBE001",
      onChainAssetId: 38,
      createdAt: utc(2026, 9, 12, 17, 36),
      raisedAt: utc(2026, 9, 12, 17, 31),
      rejectedAt: utc(2026, 9, 12, 18, 1),
      verdictId: "9611c282-7d92-4e5e-a8c5-45822a0c7aeb",
      verdictAllowed: false,
      legs: [{ legId: 0, amount: 7n }],
      reject: reject(),
      ...over,
    },
    grounds,
  });

  // DESK CHORE 8c (§0.8): THE TWO TABLES RETIRE — *Awaiting your verdict* and *Refused* fold into the one Settlements
  // tab, whose rows are the queue's (`queueCells`, above) — and with them their words (`SETTLEMENTS_WORDS`' titles,
  // asides, columns and empties), `awaitingCells`, `refusedCells` and `readBackCell`, struck here with their last
  // reader. What a stranger's row said there, the case page says now: the chain's answer (`chainAnswerWords`, below,
  // on the decision card), the refusal's grounds (the operator's verdict), the read-back (the legs). The refuse
  // page's words stay, below.

  it.each([
    ["rejected on chain, our reject's block by number and the stored hash beside it", {}, { lead: "rejected on chain", link: { text: "open on subscan", href: SUBSCAN8 }, tail: "block hash 0x82828282…828282" }],
    [
      "a correction counted after the hash — one row",
      { reject: reject(1) },
      { lead: "rejected on chain", link: { text: "open on subscan", href: SUBSCAN8 }, tail: "block hash 0x82828282…828282 · 1 earlier row superseded" },
    ],
    [
      "a correction counted — two rows",
      { reject: reject(2) },
      { lead: "rejected on chain", link: { text: "open on subscan", href: SUBSCAN8 }, tail: "block hash 0x82828282…828282 · 2 earlier rows superseded" },
    ],
    [
      "our reject submitted, the chain not yet harvested — the link stays, the verb waits",
      { rejectedAt: null },
      { lead: "reject submitted · not yet harvested", link: { text: "open on subscan", href: SUBSCAN8 }, tail: "block hash 0x82828282…828282" },
    ],
    [
      "an allowed verdict's act is a mediate, never a reject (F-9a-F1-1)",
      { rejectedAt: null, verdictAllowed: true },
      { lead: "mediate submitted · not yet harvested", link: { text: "open on subscan", href: SUBSCAN8 }, tail: "block hash 0x82828282…828282" },
    ],
    ["refused, the reject not yet on chain — no link to a block that does not exist", { rejectedAt: null, reject: null }, { lead: "refused · reject not yet on chain", link: null, tail: null }],
    ["allowed, neither", { rejectedAt: null, reject: null, verdictAllowed: true }, { lead: "mediate not yet on chain", link: null, tail: null }],
    ["rejected on chain with no extrinsic of ours recorded — the harvest's fact (C48a)", { reject: null }, { lead: "rejected on chain · extrinsic not recorded", link: null, tail: null }],
  ] as const)("chainAnswerWords — %s", (_, over, answer) => {
    expect(chainAnswerWords(judged(over).settlement)).toEqual(answer);
  });

  it("the refuse page — its heading, ruling 31's two truths at the act, its record, its button", () => {
    expect(REFUSE_WORDS.heading).toBe("Refuse a settlement raised by others");
    expect(REFUSE_WORDS.sentence).toBe(
      "Refusing records your verdict now; the chain's rejection lands when the runner signs it, and the row stays listed until the chain says so.",
    );
    expect(REFUSE_WORDS.button).toBe("Refuse this settlement");
    // DESK CHORE 9 (R-43; addendum 1, C): the legs as the page's own read names them — the party by name, never its id.
    const named = [{ legId: 0, amount: 250n, sender: { kind: "investor" as const, name: "Tom R." }, receiver: { kind: "unknown" as const } }];
    expect(refuseRecordRows(awaiting(), named)).toEqual([
      { key: "reference", lines: ["0xea2601eb…cce673"] },
      { key: "raised", lines: ["8 Sep 2026, 23:59 UTC"] },
      { key: "legs", lines: ["leg 0 · 250 tokens · from Tom R. to someone not on your books"] },
      { key: "chain status", lines: ["pending"] },
    ]);
    expect(refuseRecordRows(awaiting(), [{ ...named[0]!, sender: { kind: "entity", name: "Riverside Developments Ltd" } }])[2]).toEqual({
      key: "legs",
      lines: ["leg 0 · 250 tokens · from Riverside Developments Ltd to someone not on your books"],
    });
    const bare = refuseRecordRows(awaiting({ raisedAt: null, legs: [], ingestDisposition: null, chainStatus: null }), []);
    expect(bare).toEqual([
      { key: "reference", lines: ["0xea2601eb…cce673"] },
      { key: "raised", lines: ["9 Sep 2026, 00:05 UTC (our clock — no block time on this row)"] },
      { key: "legs", lines: ["not yet read back"] },
      { key: "chain status", lines: ["none published yet"] },
    ]);
  });

  it("evidenceBurstOf — the evidence page's rows and the case page's from one maker (the order §0.4; rule 9)", () => {
    expect(evidenceBurstOf(panel().evidence)).toEqual(evidenceView(panel(), DC7_NOW).burst);
    // A SETTLEMENT'S STEP, wider than a burst's: the same row, the same cells.
    const [row] = evidenceBurstOf([
      {
        step: "receiver_revert_affirmation",
        extrinsicHash: null,
        blockNumber: 1018n,
        blockHash: `0x${"ab".repeat(32)}`,
        events: "ConfidentialAssets(ReceiverRevertAffirmed",
        firstObservedAt: new Date("2026-09-29T11:06:00Z"),
        observedAt: new Date("2026-09-29T11:06:00Z"),
        superseded: 0,
      },
    ]).rows;
    // THE ROW'S KEY — its step and its block — asked apart, as the evidence page's rows are (`withoutKey`).
    expect(row?.key).toBe(["receiver_revert_affirmation", 1018].join("-"));
    expect(withoutKey(row!)).toEqual({
      step: "receiver_revert_affirmation",
      block: "1,018",
      blockHash: "block hash 0xabababab…ababab",
      // R1b (stop 1; addendum 1, E): the clock with seconds — the case page's burst is the evidence page's maker (rule 9).
      firstObserved: "29 Sep 2026, 11:06:00 UTC",
      corrected: null,
      extrinsic: "not recorded",
      href: "https://polymesh-testnet.subscan.io/block/1018",
    });
  });
});

// ─── DESK CHORE 8b — the Audit tab's four cards and two tables, the auditor's act pages (the brief §3.4, §3.5, §3.9; addendum 1) ───

type Tokenised = Extract<AuditView, { tokenised: true }>;
const DC8B_NOW = utc(2026, 10, 28, 12, 0);
const SHA = `ddec3771ab${"0".repeat(48)}f5f21a`;
const REF_A = `0xbb4980be${"1".repeat(48)}a06326`;
const REF_B = `0x6691d441${"2".repeat(48)}200703`;
const KEY_TOM = `0x80feb083${"3".repeat(48)}68ad26`;
const KEY_STRANGER = `0x77aa77aa${"4".repeat(48)}0f0f0f`;
const holder = (party: AuditHolderParty, tokens: bigint, accountKey = KEY_TOM): AuditHolder => ({ accountKey, party, tokens });
const TOM = holder({ kind: "investor", name: "Tom R." }, 590n);
/** The drawing's audit, as the tree's read would carry it — every field the cards read, and nothing more invented. */
const auditView = (over: Partial<Tokenised> = {}): Tokenised => ({
  tokenised: true,
  assetId: "a5537000-0001-4000-8000-000000000001",
  decimals: 0,
  issuer: "Walkthrough Holdings Ltd",
  cursor: { block: 26_419_848n, at: DC8B_NOW },
  observed: null,
  tokenisedAt: utc(2026, 10, 2, 9, 0),
  capTable: { kind: "read", block: 26_419_848n, basis: "cursor", holders: [TOM], inPositions: 590n, unissued: 4410n, since: null },
  supply: { declared: 5000n, chainReported: 5000n, settled: 590n, inPositions: 590n, agree: true, disagreements: [] },
  coverage: { settled: 0, covered: 0, rows: [] },
  refusals: [],
  evidence: { settlements: 9, expected: 52, present: 52, rows: [] },
  exceptions: [],
  exceptionHistory: [],
  subjects: { settlements: [], holders: [] },
  ...over,
});
const coverageRow = (n: number, covered = true): AuditCoverageRow => ({
  settlementId: `5e771e00-00${String(n).padStart(2, "0")}-4000-8000-000000000001`,
  settlementRef: REF_A,
  tokens: 100n,
  decision: { id: `7e7d1c70-00${String(n).padStart(2, "0")}-4000-8000-000000000001`, action: "SETTLE", allowed: true, reasons: [], rulesetVersion: "2026-09-29.1", recordedAt: utc(2026, 10, 9) },
  kind: covered ? "settlement-time" : null,
  covered,
  decidedBy: null,
  offering: null,
});
const refusal = (revert: AuditRefusalRow["revert"], sides: AuditRefusalRow["sides"] = [], n = 1): AuditRefusalRow => ({
  settlementId: `5e771e00-00${String(n).padStart(2, "0")}-4000-8000-0000000000ff`,
  settlementRef: REF_B,
  tokens: 50n,
  revert,
  sides,
});
const lines = (row: AuditRow | undefined) => row?.lines.map((line) => `${line.tone}:${line.text}`);
const rowOf = (card: AuditCardView, key: string) => card.rows.find((row) => row.key === key);
/** A settlement's case page, as the asset page hands the Audit tab its maker (desk chore 8c, §4). */
const CASE_HREF = (settlementId: string) => `/o/h/assets/a/cases/${settlementId}`;

/** The Cap table card at the drawing's clock — the clock its head's halt clause reads (chain chore 3). */
const capTable = (view: Tokenised) => capTableCard(view, DC8B_NOW, "/o/h/assets/a?tab=holders");

describe("desk chore 8b — the Audit tab's cards (§3.4; addendum 1, A1, A2, A5)", () => {
  it("capTableCard — at the cursor: the block as the aside, muted; one holder, the unissued, no attestation yet; no *the checks* row; the holders one link away (desk chore 9)", () => {
    const card = capTable(auditView());
    expect(card.title).toBe("Cap table");
    expect(card.aside).toEqual({ text: "at block 26,419,848 — the cursor", tone: "muted" });
    expect(card.rows.map((row) => row.key)).toEqual(["holders", "unissued", "since attested"]);
    expect(lines(rowOf(card, "holders"))).toEqual(["plain:one — Tom R. · 590"]);
    expect(lines(rowOf(card, "unissued"))).toEqual(["plain:4,410 of 5,000 — with Walkthrough Holdings Ltd"]);
    expect(lines(rowOf(card, "since attested"))).toEqual(["plain:no attestation yet — the diff begins with the first"]);
    // DESK CHORE 9 (addendum 1, G): the holders' table is the Holders tab's — the card's foot links to it.
    expect(card.disclosures).toEqual([]);
    expect(card.link).toEqual({ text: "Show the holders", href: "/o/h/assets/a?tab=holders" });
  });

  it("capTableCard — three holders counted; none yet; the link at the foot either way (desk chore 9)", () => {
    const three = capTable(
      auditView({
        capTable: {
          kind: "read", block: 26_419_848n, basis: "cursor", inPositions: 700n, unissued: 4300n, since: null,
          holders: [TOM, holder({ kind: "entity", name: "Riverside Developments Ltd" }, 100n, REF_A), holder({ kind: "unknown" }, 10n, KEY_STRANGER)],
        },
      }),
    );
    expect(lines(rowOf(three, "holders"))).toEqual(["plain:3 holders"]);
    expect([three.disclosures, three.link?.text]).toEqual([[], "Show the holders"]);
    const none = capTable(auditView({ capTable: { kind: "read", block: 26_419_848n, basis: "cursor", holders: [], inPositions: 0n, unissued: 5000n, since: null } }));
    expect(lines(rowOf(none, "holders"))).toEqual(["plain:none yet"]);
    expect(lines(rowOf(none, "unissued"))).toEqual(["plain:5,000 of 5,000 — with Walkthrough Holdings Ltd"]);
    expect([none.disclosures, none.link?.text]).toEqual([[], "Show the holders"]);
  });

  it("capTableCard — since attested drops the block (A1): the diff's words alone; and at a chosen block, the diff not shown and *the checks* in the tree's spelling", () => {
    const since = capTable(
      auditView({
        capTable: {
          kind: "read", block: 26_419_848n, basis: "cursor", holders: [TOM], inPositions: 590n, unissued: 4410n,
          since: { attestationId: "att", block: 26_217_564n, at: utc(2026, 10, 10, 9, 26), rows: [{ accountKey: KEY_TOM, name: "Tom R.", before: 490n, after: 590n }], unissued: -100n },
        },
      }),
    );
    expect(lines(rowOf(since, "since attested"))).toEqual(["plain:Tom R. +100 (490 → 590) · unissued −100 · no holder gone, none new"]);
    const chosen = capTable(
      auditView({ capTable: { kind: "read", block: 26_400_000n, basis: "chosen", holders: [TOM], inPositions: 590n, unissued: 4410n, since: null } }),
    );
    expect(chosen.aside).toEqual({ text: "at block 26,400,000 — chosen", tone: "muted" });
    expect(lines(rowOf(chosen, "since attested"))).toEqual(["plain:diff: shown at the cursor only"]);
    // DESK CHORE 8c (§3.5; ruling 6.6): the card's block through num's separators — the file keeps its own spelling.
    expect(lines(rowOf(chosen, "the checks"))).toEqual(["plain:the checks below are at the cursor, block 26,419,848 — a settlement's state is current, not historical"]);
  });

  // DESK CHORE 9 (the order §0.7; addendum 1, G): THE DISCLOSURE BECOMES A LINK to the Holders tab, at the card's foot —
  // the summary's words kept, its use changed; the card's rows stand. Read and refused alike, the link is there.
  it("capTableCard — Show the holders a link to the Holders tab at the card's foot, the disclosure gone; the rows as they were", () => {
    const HOLDERS = "/o/h/assets/a?tab=holders";
    const card = capTableCard(auditView(), DC8B_NOW, HOLDERS);
    expect(card).toMatchObject({ link: { text: "Show the holders", href: HOLDERS }, disclosures: [] });
    expect(card.rows.map((row) => row.key)).toEqual(["holders", "unissued", "since attested"]);
    expect(capTableCard(auditView({ capTable: { kind: "refused", reason: "above-cursor", requested: 30_000_000n } }), DC8B_NOW, HOLDERS)).toMatchObject({
      link: { text: "Show the holders", href: HOLDERS },
    });
  });

  it("capTableCard — refused: above the cursor muted, the reader's own ask; no cursor amber, nothing can be attested (A1)", () => {
    const above = capTable(auditView({ capTable: { kind: "refused", reason: "above-cursor", requested: 30_000_000n } }));
    expect(above.aside).toEqual({
      text: "block 30,000,000 is above the projection's cursor, block 26,419,848 — the projection cannot answer past what it has read",
      tone: "muted",
    });
    expect(above.rows.map((row) => row.key)).toEqual(["the checks"]);
    expect(above.disclosures).toEqual([]);
    const none = capTable(auditView({ cursor: null, capTable: { kind: "refused", reason: "no-cursor" } }));
    expect(none.aside).toEqual({ text: "the projection's cursor is not recorded yet — there is no block to read the register at", tone: "amber" });
    expect(lines(rowOf(none, "the checks"))).toEqual(["plain:the checks below read the register whole — no cursor is recorded"]);
  });

  it("supplyCard — the four agree, muted; do not agree, amber; the readback missing, amber, its row muted; the four figures as rows", () => {
    const agree = supplyCard(auditView());
    expect(agree.title).toBe("Supply check");
    expect(agree.aside).toEqual({ text: "the four agree", tone: "muted" });
    expect(agree.rows.map((row) => [row.key, ...(lines(row) ?? [])])).toEqual([
      ["declared", "plain:5,000 — the platform"],
      ["chain-reported", "plain:5,000 — read back from the chain"],
      ["settled", "plain:590"],
      ["in positions", "plain:590"],
    ]);
    const differ = supplyCard(auditView({ supply: { declared: 5000n, chainReported: 4900n, settled: 590n, inPositions: 590n, agree: false, disagreements: ["declared-vs-chain"] } }));
    expect(differ.aside).toEqual({ text: "the four do not agree", tone: "amber" });
    expect(lines(rowOf(differ, "chain-reported"))).toEqual(["plain:4,900 — read back from the chain"]);
    const missing = supplyCard(auditView({ supply: { declared: 5000n, chainReported: null, settled: 0n, inPositions: 0n, agree: false, disagreements: ["readback-missing"] } }));
    expect(missing.aside).toEqual({ text: "not agreed — the chain's figure is not yet read back", tone: "amber" });
    expect(lines(rowOf(missing, "chain-reported"))).toEqual(["muted:not yet read back"]);
  });

  it("coverageCard — all covered, muted, in the count's words; one, its own grammar; none settled, and no disclosure (A2)", () => {
    const eight = coverageCard(auditView({ coverage: { settled: 8, covered: 8, rows: Array.from({ length: 8 }, (_, n) => coverageRow(n)) } }), CASE_HREF);
    expect(eight.title).toBe("Verdict coverage");
    expect(eight.aside).toEqual({ text: "8 of 8 carry their decision", tone: "muted" });
    expect(lines(rowOf(eight, "settled"))).toEqual(["plain:8 — every one carries the decision that signed it"]);
    expect(lines(rowOf(eight, "refusals"))).toEqual(["plain:none, no revert owed"]);
    expect(eight.disclosures.map((d) => d.summary)).toEqual(["Show the 8 settled"]);
    expect(eight.disclosures[0]?.columns).toEqual(["Tokens", "Reference", "Decision"]);
    // DESK CHORE 8c (§3.5, §4; rulings 6.1, 6.6): the Reference a link to the case, the Decision stacked — who and the
    // verdict, the action and the reason beneath, muted.
    expect(eight.disclosures[0]?.rows[0]?.cells).toEqual([
      "100",
      { text: "0xbb4980be…a06326", href: CASE_HREF(coverageRow(0).settlementId) },
      { lines: ["at settlement time · allowed"], beneath: ["SETTLE — the operator's recovery"] },
    ]);
    const one = coverageCard(auditView({ coverage: { settled: 1, covered: 1, rows: [coverageRow(1)] } }), CASE_HREF);
    expect(one.aside).toEqual({ text: "1 of 1 carries its decision", tone: "muted" });
    expect(lines(rowOf(one, "settled"))).toEqual(["plain:1 — it carries the decision that signed it"]);
    expect(one.disclosures.map((d) => d.summary)).toEqual(["Show the one settled"]);
    const none = coverageCard(auditView(), CASE_HREF);
    expect(none.aside).toEqual({ text: "none settled yet", tone: "muted" });
    expect(lines(rowOf(none, "settled"))).toEqual(["plain:none yet"]);
    expect(none.disclosures).toEqual([]);
  });

  it("coverageCard — the uncovered counted in amber; the settled row's counts", () => {
    const some = coverageCard(auditView({ coverage: { settled: 3, covered: 2, rows: [coverageRow(1), coverageRow(2), coverageRow(3, false)] } }), CASE_HREF);
    expect(some.aside).toEqual({ text: "1 of 3 settled without a recorded decision", tone: "amber" });
    expect(lines(rowOf(some, "settled"))).toEqual(["plain:3 — 2 carry the decision that signed them"]);
    const oneOfTwo = coverageCard(auditView({ coverage: { settled: 2, covered: 1, rows: [coverageRow(1), coverageRow(2, false)] } }), CASE_HREF);
    expect(lines(rowOf(oneOfTwo, "settled"))).toEqual(["plain:2 — 1 carries the decision that signed it"]);
    const none = coverageCard(auditView({ coverage: { settled: 3, covered: 0, rows: [coverageRow(1, false), coverageRow(2, false), coverageRow(3, false)] } }), CASE_HREF);
    expect(none.aside).toEqual({ text: "3 of 3 settled without a recorded decision", tone: "amber" });
    expect(lines(rowOf(none, "settled"))).toEqual(["plain:3 — none carries the decision that signed them"]);
  });

  it.each([
    ["its revert completed", [refusal("completed", [{ side: "sender", revert: "completed", job: null }])], "plain:1 — its revert completed"],
    ["its revert in progress — moving, not amber", [refusal("in-progress", [{ side: "sender", revert: "in-progress", job: null }])], "plain:1 — its revert in progress"],
    ["its revert not completed — amber", [refusal("not-completed", [{ side: "sender", revert: "not-completed", job: null }])], "amber:1 — its revert not completed"],
    ["no revert owed", [refusal("not-owed")], "plain:1 — no revert owed"],
    [
      "two, one not completed — amber",
      [refusal("completed", [{ side: "sender", revert: "completed", job: null }], 1), refusal("not-completed", [{ side: "sender", revert: "not-completed", job: null }], 2)],
      "amber:2 — 1 revert completed, 1 not",
    ],
  ] as const)("coverageCard — the refusals row: %s", (_, refusals, expected) => {
    expect(lines(rowOf(coverageCard(auditView({ refusals: [...refusals] }), CASE_HREF), "refusals"))).toEqual([expected]);
  });

  it("coverageCard — the refusals behind their disclosure: each side without its prefix (A5); a refusal that owed none says so in Sender, Receiver empty", () => {
    const card = coverageCard(
      auditView({
        refusals: [
          refusal("not-completed", [
            { side: "sender", revert: "not-completed", job: { state: "failed", attempts: 3, lastError: "no recorded mediator seat" } },
            { side: "receiver", revert: "completed", job: null },
          ], 1),
          refusal("not-owed", [], 2),
          refusal("completed", [{ side: "sender", revert: "completed", job: null }], 3),
        ],
      }),
      CASE_HREF,
    );
    const refusals = card.disclosures.find((d) => d.summary === "Show the refusals");
    expect(refusals?.columns).toEqual(["Tokens", "Reference", "Sender", "Receiver"]);
    // DESK CHORE 8c (§3.5; ruling 6.6): AN ABSENT SIDE SAYS SO, muted — never an empty cell; the not-owed row's Sender keeps its sentence.
    const ours = { text: NOTHING_OF_OURS, tone: "muted" };
    expect(refusals?.rows.map((row) => row.cells)).toEqual([
      ["50", "0x6691d441…200703", `revert not completed — the revert job failed after 3 attempts: the job's last error: "no recorded mediator seat"`, "revert completed"],
      ["50", "0x6691d441…200703", "no revert owed — nothing of ours was affirmed", ours],
      ["50", "0x6691d441…200703", "revert completed", ours],
    ]);
  });

  it("evidenceCard — nothing missing, muted; the counts and the six steps as rows; gaps counted in amber, a line each, the floor's words where they are its", () => {
    const whole = evidenceCard(auditView());
    expect(whole.title).toBe("Evidence");
    expect(whole.aside).toEqual({ text: "nothing missing", tone: "muted" });
    expect(whole.rows.map((row) => [row.key, ...(lines(row) ?? [])])).toEqual([
      ["settlements", "plain:9 · 52 steps expected · 52 present"],
      ["the six steps", "plain:create · sender · receiver · mediator · claim · counter"],
    ]);
    const gaps = evidenceCard(
      auditView({
        evidence: {
          settlements: 9, expected: 52, present: 50,
          rows: [{ settlementId: "s1", settlementRef: REF_A, expected: [], missing: ["receiver_claim", "sender_affirmation"], ahead: ["receiver_claim"] }],
        },
      }),
    );
    expect(gaps.aside).toEqual({ text: "2 steps missing", tone: "amber" });
    expect(lines(rowOf(gaps, "missing"))).toEqual([
      "amber:0xbb4980be…a06326 · missing receiver_claim — the chain has not shown it yet",
      "amber:0xbb4980be…a06326 · missing sender_affirmation",
    ]);
    const one = evidenceCard(auditView({ evidence: { settlements: 1, expected: 6, present: 5, rows: [{ settlementId: "s1", settlementRef: null, expected: [], missing: ["claim"] }] } }));
    expect(one.aside).toEqual({ text: "1 step missing", tone: "amber" });
    expect(lines(rowOf(one, "settlements"))).toEqual(["plain:1 · 6 steps expected · 5 present"]);
    expect(lines(rowOf(one, "missing"))).toEqual(["amber:reference not yet recorded · missing claim"]);
  });
});

describe("desk chore 8b — the Exceptions and Attestations tables (§3.4; addendum 1, A3, A4)", () => {
  const exception = (over: Partial<AuditException>): AuditException => ({
    kind: "supply", settlementId: null, settlementRef: null, accountKey: null, block: 26_419_848n,
    detail: { kind: "supply", disagreement: "declared-vs-chain", figures: { declared: 5000n, chainReported: 4900n, settled: 590n, inPositions: 590n } },
    key: "supply:declared-vs-chain", status: "open", latest: null, history: [], at: null,
    ...over,
  });
  const historyRow = (status: ExceptionStatus, at: Date, note: string, over: Partial<ExceptionRow> = {}): ExceptionRow => ({
    id: `row-${status}-${at.getTime()}`, key: "finding:f1", kind: "finding", status, note, by: "Tom R.", userId: "u-tom", at, settlementId: "s1", accountKey: null, ...over,
  });
  const href = (act: string) => `/act/${act}`;

  it.each([
    ["none raised and none recorded, muted", [] as AuditException[], { text: "none raised by the checks · none recorded", tone: "muted" }],
    ["none open, muted", [exception({ status: "closed" })], { text: "none open · 1 closed", tone: "muted" }],
    ["open ones, amber", [exception({}), exception({ status: "open", key: "k2" }), exception({ status: "explained", key: "k3" })], { text: "2 open · 1 explained", tone: "amber" }],
  ] as const)("exceptionsAside — %s", (_, exceptions, expected) => {
    expect(exceptionsAside(auditView({ exceptions: [...exceptions] }))).toEqual(expected);
  });

  it("exceptionCells — a finding: its words in quotes; the subject stacked, tokens over the reference; the state a pill, who acted beneath (A3: no act word — the pill says it), the note beneath that; when, each act on its own line beneath; Reopen alone on a closed one", () => {
    const recorded = historyRow("open", utc(2026, 10, 9, 12, 30), "refused for an unclear source of funds — screen the investor's next subscription", { id: "f1" });
    const closed = historyRow("closed", utc(2026, 10, 9, 12, 38), "nothing further");
    const view = auditView({ subjects: { settlements: [{ id: "s1", settlementRef: REF_A, tokens: 100n }], holders: [] } });
    const x = exception({
      kind: "finding", settlementId: "s1", settlementRef: REF_A, detail: { kind: "finding", rowId: "f1" }, key: "finding:f1", status: "closed",
      latest: { by: "Tom R.", at: closed.at, note: "nothing further" }, history: [recorded, closed],
    });
    expect(exceptionCells(x, view, href, CASE_HREF)).toEqual({
      finding: `"refused for an unclear source of funds — screen the investor's next subscription"`,
      settlement: { lines: ["100 tokens"], beneath: ["0xbb4980be…a06326"] },
      // DESK CHORE 8c (§4; ruling 6.1): A SETTLEMENT'S SUBJECT OPENS ITS CASE, read-only for the auditor.
      settlementHref: CASE_HREF("s1"),
      state: { pill: "closed", lines: ["by Tom R. (auditor)"], beneath: [`"nothing further"`] },
      when: { lines: ["9 Oct 2026, 12:38 UTC"], beneath: ["recorded 9 Oct 2026, 12:30 UTC", "closed 9 Oct 2026, 12:38 UTC"] },
      acts: [{ text: "Reopen", href: "/act/reopen" }],
    });
  });

  it("exceptionCells — a derived one: its kind and its detail; the asset; open with nobody's act, no clock of its own; Explain and Close", () => {
    expect(exceptionCells(exception({}), auditView(), href, CASE_HREF)).toEqual({
      finding: "supply · declared 5,000 · chain-reported 4,900 — they differ by 100",
      settlement: { lines: ["the asset"], beneath: [] },
      // THE ASSET IS NO CASE: no link.
      settlementHref: null,
      state: { pill: "open", lines: [], beneath: [] },
      when: { lines: ["—"], beneath: [] },
      acts: [{ text: "Explain", href: "/act/explain" }, { text: "Close", href: "/act/close" }],
    });
  });

  it("exceptionCells — a holder's subject stacked by its key; explained admits Close and Reopen (ACTS_BY_STATUS, the one list)", () => {
    const row = exceptionCells(
      exception({ kind: "finding", accountKey: KEY_TOM, detail: { kind: "finding", rowId: "f2" }, key: "finding:f2", status: "explained", history: [historyRow("open", utc(2026, 10, 9), "x", { id: "f2", key: "finding:f2" })] }),
      auditView(),
      href,
      CASE_HREF,
    );
    expect(row.settlement).toEqual({ lines: ["holder"], beneath: ["0x80feb083…68ad26"] });
    // A HOLDER IS NO CASE: no link.
    expect(row.settlementHref).toBeNull();
    expect(row.acts.map((act) => act.text)).toEqual(["Close", "Reopen"]);
    expect(ACTS_BY_STATUS).toEqual({ open: ["explain", "close"], explained: ["close", "reopen"], closed: ["reopen"] });
  });

  it("exceptionHistoryLines — a key the checks no longer raise, its line as W2 wrote it", () => {
    const view = auditView({ exceptionHistory: [historyRow("explained", utc(2026, 10, 9, 12, 40), "the claim landed late", { key: "evidence:s1:receiver_claim", kind: "evidence" })] });
    expect(exceptionHistoryLines(view)).toEqual([`evidence:s1:receiver_claim · explained by Tom R. · 9 Oct 2026, 12:40 UTC — "the claim landed late" · no longer raised by the checks`]);
  });

  it("heldRecordRows — a key the checks no longer raise (§0.5): its kind, its subject, that it is no longer raised; the newest row rules its status, who set it, why", () => {
    const view = auditView({ subjects: { settlements: [{ id: "s1", settlementRef: REF_A, tokens: 100n }], holders: [] } });
    const held = { key: "evidence:s1:receiver_claim", kind: "evidence" as const, settlementId: "s1" };
    const rows = [historyRow("closed", utc(2026, 10, 9, 12, 50), "nothing further", held), historyRow("explained", utc(2026, 10, 9, 12, 40), "the claim landed late", held)];
    expect(heldRecordRows(rows, view).map((row) => [row.key, ...(lines(row) ?? [])])).toEqual([
      ["kind", "plain:evidence"],
      ["subject", "plain:100 tokens · 0xbb4980be…a06326"],
      ["detail", "plain:no longer raised by the checks"],
      ["status", "plain:closed"],
      ["last", `plain:closed by Tom R. (auditor) · 9 Oct 2026, 12:50 UTC — "nothing further"`],
    ]);
  });

  it.each([
    ["none yet", 0, null, "none yet"],
    ["two, the last's block", 2, 26_217_564n, "2 · the last at block 26,217,564"],
  ] as const)("attestationsAside — %s, muted", (_, count, last, text) => {
    expect(attestationsAside(count, last)).toEqual({ text, tone: "muted" });
  });

  it.each([
    ["one month", "2026-10-02", "2026-10-10", "2 – 10 Oct 2026"],
    ["across months", "2026-09-28", "2026-10-03", "28 Sep – 3 Oct 2026"],
    ["across years", "2025-12-30", "2026-01-02", "30 Dec 2025 – 2 Jan 2026"],
    ["the one day", "2026-10-10", "2026-10-10", "10 Oct 2026"],
  ] as const)("periodCell — %s (A4)", (_, from, to, expected) => {
    expect(periodCell(from, to)).toBe(expected);
  });

  it("attestationCells — six cells from what the row froze; the File cell `file` with the sum's short form, the full sum its title (A4); the supply's three phrasings", () => {
    const line = (supply: Partial<AttestationLine["results"]["supply"]>): AttestationLine => ({
      id: "att-1", block: 26_217_564n, periodFrom: "2026-10-02", periodTo: "2026-10-10", at: utc(2026, 10, 10, 9, 26), by: "Tom R.", finding: "x", documentSha256: SHA,
      results: {
        block: "26217564",
        supply: { declared: "5000", chainReported: "5000", settled: "490", inPositions: "490", agree: true, disagreements: [], ...supply },
        coverage: { settled: 0, covered: 0, rows: [] }, refusals: [], evidence: { settlements: 0, expected: 0, present: 0, missing: [] }, capTable: null,
      },
      exceptions: [],
    });
    expect(attestationCells(line({}), "/file/att-1", 0)).toEqual({
      by: "Tom R.",
      block: "26,217,564",
      period: "2 – 10 Oct 2026",
      attested: "10 Oct 2026, 09:26 UTC",
      supply: "the four agree at 490",
      file: { text: "file", href: "/file/att-1", sum: "ddec3771ab…f5f21a", title: SHA },
    });
    expect(attestationCells(line({ agree: false, disagreements: ["declared-vs-chain"] }), "/f", 0).supply).toBe("the four do not agree");
    expect(attestationCells(line({ agree: false, chainReported: null, disagreements: ["readback-missing"] }), "/f", 0).supply).toBe("not agreed — the chain's figure is not yet read back");
  });
});

describe("desk chore 8b — the auditor's act pages (§3.5; addendum 1, §0.6, §0.7)", () => {
  it.each([
    ["explain", "Explain an exception", "Explaining records why this exception stands, in your note; it stays on the list until it is closed, and every change keeps who, when and why.", "Explain"],
    ["close", "Close an exception", "Closing records that this exception needs nothing more, in your note; it can be reopened, and every change keeps who, when and why.", "Close"],
    ["reopen", "Reopen an exception", "Reopening records that this exception needs a person again, in your note; every change keeps who, when and why.", "Reopen"],
    ["record", "Record an exception", "A finding of yours, on a settlement, a holder or the asset; it stands until you close it, and every change keeps who, when and why.", "Record"],
    [
      "attest",
      "Attest",
      "Attesting freezes the cap table and the four checks at the cursor, with the exceptions in scope and your finding, as a document with its sum; it cannot be changed, only followed by another.",
      "Attest",
    ],
  ] as const)("the %s page — its heading, the sentence that says what it records, its button", (act, heading, sentence, button) => {
    expect(auditActHeading(act)).toBe(heading);
    expect(auditActSentence(act)).toBe(sentence);
    expect(auditActButton(act)).toBe(button);
  });

  it("exceptionRecordRows — kind, subject, block, detail, status, who acted last; nobody yet where the checks raised it and no one acted", () => {
    const view = auditView({ subjects: { settlements: [{ id: "s1", settlementRef: REF_A, tokens: 100n }], holders: [] } });
    const derived = {
      kind: "evidence", settlementId: "s1", settlementRef: REF_A, accountKey: null, block: 26_419_848n,
      detail: { kind: "evidence", step: "receiver_claim" }, key: "evidence:s1:receiver_claim", status: "open", latest: null, history: [], at: null,
    } as AuditException;
    expect(exceptionRecordRows(derived, view).map((row) => [row.key, ...(lines(row) ?? [])])).toEqual([
      ["kind", "plain:evidence"],
      ["subject", "plain:100 tokens · 0xbb4980be…a06326"],
      ["block", "plain:26,419,848"],
      ["detail", "plain:evidence missing: receiver_claim"],
      ["status", "plain:open"],
      ["last", "muted:nobody yet — raised by the checks"],
    ]);
  });

  it("attestRecordRows — the cursor it attests at, and the four checks' results as rows, each the card's aside in its tone", () => {
    expect(attestRecordRows(auditView(), DC8B_NOW).map((row) => [row.key, ...(lines(row) ?? [])])).toEqual([
      ["cursor", "plain:at block 26,419,848 — the projection's cursor, under a minute ago"],
      ["cap table", "muted:at block 26,419,848 — the cursor"],
      ["supply", "muted:the four agree"],
      ["coverage", "muted:none settled yet"],
      ["evidence", "muted:nothing missing"],
    ]);
  });

  it("attestDefaults — from the burst's day to today, a date input's values; today for both where no burst is recorded (§0.7)", () => {
    expect(attestDefaults(auditView(), DC8B_NOW)).toEqual({ from: "2026-10-02", to: "2026-10-28" });
    expect(attestDefaults(auditView({ tokenisedAt: null }), DC8B_NOW)).toEqual({ from: "2026-10-28", to: "2026-10-28" });
  });

  it("recordSubjects — the settlements by reference and an id's head, the holders today by name and key, the asset, as the tab's form offered them", () => {
    const view = auditView({
      subjects: {
        settlements: [{ id: "5e771e00-0001-4000-8000-000000000001", settlementRef: REF_A, tokens: 100n }],
        holders: [TOM, holder({ kind: "unknown" }, 1n, KEY_STRANGER)],
      },
    });
    expect(recordSubjects(view)).toEqual([
      { value: "settlement:5e771e00-0001-4000-8000-000000000001", label: "0xbb4980be…a06326 · 5e771e00" },
      { value: `holder:${KEY_TOM}`, label: "Tom R. · 0x80feb083…68ad26" },
      { value: `holder:${KEY_STRANGER}`, label: "a holder known only by key 0x77aa77aa…0f0f0f" },
      { value: "asset", label: "the asset" },
    ]);
  });

  it("auditFormAnswerOf — the form's own answers in their sentences; a success, a gate's refusal, an object's own name: nothing (§0.6)", () => {
    expect([...AUDIT_FORM_ANSWERS]).toEqual(["invalid", "not-this-asset", "not-a-holder", "period", "finding-required", "failed"]);
    expect(auditFormAnswerOf("period")).toBe(AUDIT_MESSAGES.period);
    expect(auditFormAnswerOf("invalid")).toBe(AUDIT_MESSAGES.invalid);
    for (const key of ["recorded", "already", "no-seat", "__proto__", "toString", undefined]) expect(auditFormAnswerOf(key), String(key)).toBeNull();
  });
});

// ─── DESK CHORE 8c — one Settlements tab: the Desk's strangers, the refusal's landing, the Audit tab's pass (the brief §3.9; addendum 1) ───

describe("desk chore 8c — the words the one tab, the Desk and the Audit pass write (§3.9; addendum 1, A2, A3, §B)", () => {
  /** A person's decision, a covered row on the coverage table: who and the verdict, the action and the reason beneath. */
  const covered = (over: Partial<AuditCoverageRow>): AuditCoverageRow => ({ ...coverageRow(1), ...over });

  it.each([
    [
      "a person's decision",
      covered({ kind: "person", decidedBy: "Martin H.", offering: "Series A", decision: { ...coverageRow(1).decision!, action: "DECIDE_SETTLEMENT" } }),
      { lines: ["Martin H. · allowed"], beneath: ["DECIDE_SETTLEMENT — Series A requires a mediator"] },
    ],
    [
      // R2b: THE AGENT'S DECISION, named from its row — no seat, no offering's requirement behind it.
      "the agent's decision",
      covered({ kind: "agent", decidedBy: "the agent rules-mirror v1", decision: { ...coverageRow(1).decision!, action: "DECIDE_SETTLEMENT" } }),
      { lines: ["the agent rules-mirror v1 · allowed"], beneath: ["DECIDE_SETTLEMENT"] },
    ],
    [
      "level 1",
      covered({ kind: "level-1", decision: { ...coverageRow(1).decision!, action: "INVEST" } }),
      { lines: ["level 1 · allowed"], beneath: ["INVEST — affirmed against the order-time verdict"] },
    ],
    ["at settlement time, the operator's recovery", covered({ kind: "settlement-time" }), { lines: ["at settlement time · allowed"], beneath: ["SETTLE — the operator's recovery"] }],
    ["decided under its action", covered({ kind: "other" }), { lines: ["allowed"], beneath: ["SETTLE"] }],
    // A3: THE UNCOVERED — amber, one line, `coverageDecision`'s own sentences: the rows that make the card's aside amber.
    ["uncovered — no decision recorded", covered({ covered: false, kind: null, decision: null }), { text: "settled without a recorded decision", tone: "amber" }],
    ["uncovered — the mediator's affirmation not recorded", covered({ covered: false, kind: null }), { text: "settled without the mediator's affirmation recorded", tone: "amber" }],
    [
      "uncovered — settled against a refusal",
      covered({ covered: false, kind: null, decision: { ...coverageRow(1).decision!, action: "DECIDE_SETTLEMENT", allowed: false } }),
      { text: "settled against a refusal (DECIDE_SETTLEMENT · refused)", tone: "amber" },
    ],
  ] as const)("coverageDecisionCell — %s", (_, row, cell) => {
    expect(coverageDecisionCell(row)).toEqual(cell);
  });

  it("NOTHING_OF_OURS — an absent side's words", () => {
    expect(NOTHING_OF_OURS).toBe("nothing of ours");
  });

  it("the attestation file keeps its own spelling — its cap table's two block sentences unseparated, where the card's have num's (§3.5; ruling 6.6; found by commit 5's M19)", () => {
    const capOf = (view: Tokenised) => auditFileSections(view, DC8B_NOW).find((section) => section.heading === "Cap table")?.lines ?? [];
    // AT THE CURSOR: the file's checks line, as W2 wrote it, byte for byte — and the card's, beside it, with separators.
    expect(capOf(auditView())).toContain("the checks below are at the cursor, block 26419848 — a settlement's state is current, not historical");
    // ABOVE THE CURSOR: the projection's refusal, as W2 wrote it.
    expect(capOf(auditView({ capTable: { kind: "refused", reason: "above-cursor", requested: 30_000_000n } }))).toEqual([
      "block 30000000 is above the projection's cursor, block 26419848 — the projection cannot answer past what it has read",
      "the checks below are at the cursor, block 26419848 — a settlement's state is current, not historical",
    ]);
  });

  it("the attested banner — the block through num's separators; the file keeps its own spelling (§3.5; ruling 6.6)", () => {
    // THE BANNER READS THE BLOCK ALONE: the record's other fields as any attestation's, its results not read.
    const attested: AttestationLine = {
      id: "a77e5700-0001-4000-8000-000000000001", block: 26_482_940n, periodFrom: "2026-10-01", periodTo: "2026-10-28",
      at: utc(2026, 10, 28, 9, 0), by: "Priya S.", finding: "", documentSha256: SHA, results: {} as AttestationLine["results"], exceptions: [],
    };
    expect(auditMessageOf("attested", attested)).toBe("attested at block 26,482,940 — a new attestation never edits an old one");
  });

  it("the refusal's two landings on the case page — the case page's one map (§0.5; addendum 1, §B)", () => {
    expect(ACT_MESSAGES.settlement_refused).toBe("settlement refused — the chain's rejection lands when the runner signs it");
    expect(ACT_MESSAGES.settlement_already_refused).toBe("refusal already recorded — nothing was recorded twice; the chain's rejection lands when the runner signs it");
    expect(actMessageOf("settlement_refused")).toBe(ACT_MESSAGES.settlement_refused);
    expect(actMessageOf("settlement_already_refused")).toBe(ACT_MESSAGES.settlement_already_refused);
    // THE TAB'S ANSWERS STAY THE BANNER'S: not this map's.
    for (const key of ["settlement_not_refusable", "settlement_refuse_invalid"]) expect(actMessageOf(key), key).toBeNull();
  });

  it("inboxRowLine — a stranger's row: the asset, raised by others, awaiting your verdict, its age as the queue spells it (§0.6)", () => {
    const stranger: InboxStranger = {
      kind: "stranger", assetId: "a5537000-0002-4000-8000-000000000001", assetName: "Riverside Loan Notes",
      settlementId: "5e771e00-0047-4000-8000-000000000001", raisedAt: utc(2026, 10, 24, 6, 0), clock: "chain",
    };
    expect(inboxRowLine(stranger, DC8_NOW)).toBe("Riverside Loan Notes · raised by others · awaiting your verdict · age 3 h");
    // THE MEDIATOR'S ROW UNCHANGED: the asset, then the queue's own line.
    const mine: InboxRow = { ...queueRow(), assetId: "a5537000-0001-4000-8000-000000000001", assetName: "Walkthrough Ordinaries" };
    expect(inboxRowLine(mine, DC8_NOW)).toMatch(/^Walkthrough Ordinaries · issuance · pending · /);
  });
});

// ─── CHAIN CHORE 3 — the watcher's halt on the desk (the order §0.5–§0.9; addendum 1, D–H) ───

/** 30 October's halt, as the watcher raised it — the text the row carries. */
const HALT_TEXT =
  "HALTED: block 26495436 executed under runtime 8001030 — neither vendored 8001020 nor a proven-compatible prior spec; fix: vendor-metadata against 8001030, prove the roster's layouts, commit both";
/** A halt two hours old at the drawing's clock, the cursor resting on the last block it decoded. */
const halted = (at: Date): Partial<ServiceObservation> => ({ watchHaltedAt: at, watchHaltBlock: 26_495_435n, watchHaltText: HALT_TEXT });
const HALT_FINDING = "the watcher halted 2 h ago at block 26,495,435 — chain-derived state is stale; the fix is the gateway's README (vendor-metadata)";

describe("chain chore 3 — the watcher's halt, read where the pulse is read (§0.5; addendum 1, D)", () => {
  it("onChainFindings — the halt, after the pulse and before the roots; the failing jobs first; nothing where no worker ever reported", () => {
    expect(onChainFindings(health({ observed: observation(halted(ago(7_200))) }), DC7_NOW)).toEqual([HALT_FINDING]);
    expect(
      onChainFindings(
        health({ failed: 1, observed: observation({ ...halted(ago(7_200)), heartbeatAt: ago(180), accountRootAgeSeconds: ACCOUNT_WINDOW + 7_200 - 30 }) }),
        DC7_NOW,
      ),
    ).toEqual([
      "1 job failing in the operator's queue",
      "no pulse for 3 min — is chain-gateway serve running?",
      HALT_FINDING,
      "the account root is 2 h past its window",
    ]);
    // THE THREE TOGETHER OR NOT AT ALL: a row without its clock is no halt.
    expect(onChainFindings(health({ observed: observation({ ...halted(ago(7_200)), watchHaltedAt: null }) }), DC7_NOW)).toEqual([]);
  });

  it("gatewayFindings — the card's own head first where no worker ever reported, then the findings; nothing in the normal state", () => {
    expect(gatewayFindings(health(), DC7_NOW)).toEqual([]);
    expect(gatewayFindings(health({ observed: null }), DC7_NOW)).toEqual(["no worker has reported yet"]);
    expect(gatewayFindings(health({ observed: null, failed: 2 }), DC7_NOW)).toEqual(["no worker has reported yet", "2 jobs failing in the operator's queue"]);
    // THE EPOCH IS "NEVER" (PR 10, item 10), as the card's head reads it.
    expect(gatewayFindings(health({ observed: observation({ heartbeatAt: new Date(0) }) }), DC7_NOW)).toEqual(["no worker has reported yet"]);
    expect(gatewayFindings(health({ observed: observation({ heartbeatAt: ago(120) }) }), DC7_NOW)).toEqual([]);
    expect(gatewayFindings(health({ observed: observation(halted(ago(7_200))) }), DC7_NOW)).toEqual([HALT_FINDING]);
  });

  it("gatewayLine — the Desk's one line, its head and the findings joined; nothing at all for no finding (§2a rule 7)", () => {
    expect(DESK_WORDS.gateway).toBe("The chain gateway needs a person");
    expect(gatewayLine([])).toBeNull();
    expect(gatewayLine(["no pulse for 2 min — is chain-gateway serve running?"])).toBe(
      "The chain gateway needs a person — no pulse for 2 min — is chain-gateway serve running?",
    );
    expect(gatewayLine(["1 job failing in the operator's queue", HALT_FINDING])).toBe(
      `The chain gateway needs a person — 1 job failing in the operator's queue · ${HALT_FINDING}`,
    );
  });

  it("watcherLine — halted, amber, at its block since its clock with seconds with the gateway's own text; running only with a fresh pulse and no halt; otherwise no fresh pulse (addendum 1, E; R1b, stop 1)", () => {
    expect(watcherLine(observation(halted(ago(7_200))), DC7_NOW)).toEqual({
      text: `halted at block 26,495,435 since 2 Oct 2026, 18:30:00 UTC — ${HALT_TEXT}`,
      tone: "amber",
    });
    // A HALTED serve THAT STOPPED: the halt is the last thing it knew, and still said.
    expect(watcherLine(observation({ ...halted(ago(7_200)), heartbeatAt: ago(600) }), DC7_NOW).tone).toBe("amber");
    expect(watcherLine(observation(), DC7_NOW)).toEqual({ text: "running", tone: "muted" });
    expect(watcherLine(observation({ heartbeatAt: ago(120) }), DC7_NOW)).toEqual({ text: "running", tone: "muted" });
    expect(watcherLine(observation({ heartbeatAt: ago(121) }), DC7_NOW)).toEqual({ text: "no fresh pulse — see the heartbeat", tone: "muted" });
    expect(watcherLine(observation({ heartbeatAt: new Date(0) }), DC7_NOW)).toEqual({ text: "no fresh pulse — see the heartbeat", tone: "muted" });
    expect(watcherLine(null, DC7_NOW)).toEqual({ text: "no fresh pulse — see the heartbeat", tone: "muted" });
  });

  it("the evidence page's keys carry the watcher after the heartbeat — running, no fresh pulse, halted (the order §0.7)", () => {
    const row = (observed: ServiceObservation | null) =>
      evidenceView(panel({ health: health({ observed }) }), DC7_NOW).keys.find((r) => r.key === EVIDENCE_WORDS.keyRows.watcher);
    expect(EVIDENCE_WORDS.keyRows.watcher).toBe("watcher");
    expect(row(observation())).toEqual(row1("watcher", muted("running")));
    expect(row(null)).toEqual(row1("watcher", muted("no fresh pulse — see the heartbeat")));
    expect(row(observation(halted(ago(7_200))))?.lines[0]?.[0]?.tone).toBe("amber");
    const keys = evidenceView(panel(), DC7_NOW).keys.map((r) => r.key);
    expect(keys.indexOf("watcher"), "right after the heartbeat").toBe(keys.indexOf("worker heartbeat") + 1);
  });

  it("the Cap table head — at the cursor the halt's age in amber after the block; at a chosen block the reader's own, muted; no halt, as it was (the order §0.7)", () => {
    const halt = observation(halted(new Date(DC8B_NOW.getTime() - 7_200_000)));
    expect(capTableCard({ ...auditView(), observed: halt }, DC8B_NOW, null).aside).toEqual({
      text: "at block 26,419,848 — the cursor · the watcher halted 2 h ago",
      tone: "amber",
    });
    const chosen = { ...auditView({ observed: halt }), capTable: { kind: "read" as const, block: 26_419_800n, basis: "chosen" as const, holders: [TOM], inPositions: 590n, unissued: 4410n, since: null } };
    expect(capTableCard(chosen, DC8B_NOW, null).aside).toEqual({ text: "at block 26,419,800 — chosen", tone: "muted" });
    expect(capTableCard(auditView({ observed: observation() }), DC8B_NOW, null).aside).toEqual({ text: "at block 26,419,848 — the cursor", tone: "muted" });
  });
});

describe("chain chore 3 — the two refusals' words (R-45, R-42; addendum 1, F, G)", () => {
  it("R-45 — an act the status does not admit, refused by the platform in its own sentence", () => {
    expect(AUDIT_REFUSALS["not-admitted"]).toBe("not an act this exception's status admits — nothing was recorded");
  });

  it("R-42 — a completion that wrote a lost event says which, in the reader's words", () => {
    expect(ACT_MESSAGES["completed-decided"]).toBe("completed: the decision's record written — nothing else was owed");
    expect(ACT_MESSAGES["completed-returned"]).toBe("completed: the order's return recorded — nothing else was owed");
    expect(ACT_MESSAGES["completed-decided-returned"]).toBe("completed: the decision's record written · the order's return recorded — nothing else was owed");
  });

  type Done = Parameters<typeof completionMessage>[0];
  const none = { raise: false, money: false };
  const done = (over: Partial<Done> = {}): Done => ({ act: "refuse", completed: none, owed: none, wrote: [], ...over });
  it.each<[string, Partial<Done>, string]>([
    ["owed", { owed: { raise: false, money: true } }, "still-owed"],
    ["owed, though an event was written", { owed: { raise: true, money: false }, wrote: ["SettlementDecided"] }, "still-owed"],
    ["the raise and the money", { completed: { raise: true, money: true } }, "completed-refusal-money"],
    ["an affirm's raise", { act: "affirm", completed: { raise: true, money: false } }, "completed-affirmation"],
    ["a refusal's raise, its event too", { completed: { raise: true, money: false }, wrote: ["SettlementDecided"] }, "completed-refusal"],
    ["the money", { completed: { raise: false, money: true } }, "completed-money"],
    ["the decision's event alone", { wrote: ["SettlementDecided"] }, "completed-decided"],
    ["the order's return alone", { wrote: ["OrderReturned"] }, "completed-returned"],
    ["both events", { wrote: ["SettlementDecided", "OrderReturned"] }, "completed-decided-returned"],
    ["nothing", {}, "nothing-owed"],
  ])("completionMessage — %s → %s, in precedence: owed, completed, written, nothing", (_name, over, key) => {
    expect(completionMessage(done(over))).toBe(key);
  });
});

/**
 * CHAIN CHORE 4 — THE WORDS (the order §0.8; addendum 1, D, E). The refusals:
 * `cleared` retired — a cleared case is a person's to take — and
 * `engine-mediating` in its place; `before-w1` true of both kinds of case from
 * before W1 (addendum 2, B — R-50). The case's one new sentence, under
 * `CASE_WORDS.clearedYours`. And the
 * Verdict cell of a cleared case a person has taken: the referred branch's
 * holder words under its own lead; one nobody has touched as today.
 */
describe("chain chore 4 — the refusals, the cleared case's sentence, the Verdict cell of a cleared case a person has taken (addendum 1, D, E)", () => {
  it("the refusals: `cleared` retired, `engine-mediating` arrived, `before-w1` not a person's — the engine's or the operator's", () => {
    expect(Object.keys(DECIDE_REFUSALS)).not.toContain("cleared");
    expect(DECIDE_REFUSALS["engine-mediating"]).toBe("the engine's affirmation is in flight — too late to take it");
    // ADDENDUM 2, B (R-50): one key, one sentence true of both kinds — born with its order's verdict, or with none.
    expect(DECIDE_REFUSALS["before-w1"]).toBe("before W1 — not a person's: the engine's where it carries a verdict, the operator's recovery where it carries none");
    // THE PAGE'S MAP TAKES THEM WHOLE, as it spreads the act's.
    expect(ACT_MESSAGES["engine-mediating"]).toBe(DECIDE_REFUSALS["engine-mediating"]);
    expect(Object.keys(ACT_MESSAGES)).not.toContain("cleared");
  });

  it("the case's sentence for a cleared case whose act is open — yours, until the engine affirms it", () => {
    expect(CASE_WORDS.clearedYours).toBe(
      "cleared by the engine — yours to take; the engine affirms it when both parties have affirmed, unless you act first",
    );
  });

  const clearedRow = (over: Partial<MediationRow> = {}) => queueRow({ referral: "cleared", verdict: verdict8({ action: "INVEST" }), ...over });
  it.each([
    ["nobody has touched it — the engine's, as today", clearedRow(), MEDIATOR, "cleared — the offering does not require a mediator", "plain"],
    [
      "held by a person — the holder, until when, why",
      clearedRow({ holder: { kind: "held", by: "Priya S.", until: AT_14, reasonCode: "HOLD_AWAITING_DOCUMENTS" } }),
      MEDIATOR,
      "cleared — held by Priya S. until 14:00 UTC — awaiting documents",
      "plain",
    ],
    [
      "affirmed by a person — the decider and the reason",
      clearedRow({ holder: { kind: "decided", act: "affirm", byAgent: false, by: "Priya S.", reasonCode: "DECISION_REVIEWED_NO_CONCERN" } }),
      MEDIATOR,
      "cleared — affirmed by Priya S. · reviewed — no concern",
      "plain",
    ],
    [
      "refused by a person",
      clearedRow({ state: "reverted", holder: { kind: "decided", act: "refuse", byAgent: false, by: "Priya S.", reasonCode: "DECISION_SOURCE_OF_FUNDS_UNCLEAR" } }),
      MEDIATOR,
      "cleared — refused by Priya S. · source of funds unclear",
      "plain",
    ],
    [
      "its hold lapsed — a mediator's still, amber: a laid hand is final and the engine never resumes",
      clearedRow({ holder: { kind: "hold-expired", by: "Priya S.", expiredAt: AT_14 } }),
      MEDIATOR,
      "cleared — hold expired 14:00 UTC — Priya S. · awaiting your decision",
      "amber",
    ],
    [
      "its hold lapsed — an auditor, plain",
      clearedRow({ holder: { kind: "hold-expired", by: "Priya S.", expiredAt: AT_14 } }),
      AUDITOR,
      "cleared — hold expired 14:00 UTC — Priya S. · awaiting a mediator's decision",
      "plain",
    ],
    [
      "a party's held case — the reason withheld",
      clearedRow({ party: true, holder: { kind: "held", by: "Priya S.", until: AT_14, reasonCode: null } }),
      MEDIATOR,
      "cleared — held by Priya S. until 14:00 UTC — the reason is not shown to a party",
      "plain",
    ],
  ] as const)("verdictCell — a cleared case: %s", (_, row, reader, text, tone) => {
    expect(verdictCell(row, reader)).toEqual({ text, tone });
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * SPEC-0005 W4 — THE DUTIES POLICY'S WORDS, BY NAME (the order's stops 3–6;
 * rulings 6.2, 6.4; addendum 1, E, F, G, I). Spelled here, the contract.
 * ══════════════════════════════════════════════════════════════════════════ */
describe("W4 — the duties policy's words, by name: the card, the page, the banner, the warning on three surfaces, the two refusals", () => {
  const v1 = { version: 1, duties: "permit" as const, since: 1, referral: { setting: "offering" as const, grounds: [], threshold: null, sample: null }, referralSince: 1, author: null, reason: "the default, written by migration 0064", recordedAt: utc(2026, 11, 1, 22, 0) };
  const v2 = { version: 2, duties: "forbid" as const, since: 2, referral: { setting: "offering" as const, grounds: [], threshold: null, sample: null }, referralSince: 1, author: "Martin H.", reason: "two firms now share this asset", recordedAt: utc(2026, 10, 27, 9, 12) };
  /** R2a: drawing 1's v3 — the policy's grounds, first-time and above 25,000 units. */
  const grounds = { setting: "grounds" as const, grounds: ["first-time", "threshold"] as const, threshold: 25_000n, sample: null };

  it("the one key's two words, and the card's and the page's words", () => {
    expect(DUTIES_WORDS).toEqual({ permit: "permit with warning", forbid: "forbid" });
    expect(POLICY_WORDS).toMatchObject({
      card: "Policy",
      change: "Change the policy",
      theDefault: "the default",
      thePlatform: "the platform",
      heading: "Change the policy",
      inForce: "In force",
      dutiesLegend: "Duties",
      reasonHelper: "Required. Shown in the Policy card's history with your name and the clock.",
      // R2a addendum 2, B (the founder's words): the word and its colon bold, then what it means.
      permitSentence: { strong: "permit with warning:", rest: " one person may hold the issuer and mediator seats on this asset" },
      forbidSentence: { strong: "forbid:", rest: " no person may hold both the issuer and mediator seats on this asset" },
      // R2a addendum 3: the card's top row says *in force* beneath its version; the card has no head of facts.
      inForceRow: "in force",
      reason: "Reason",
      button: "Record policy",
      cancel: "Cancel",
    });
    // R2a: THE REFERRAL BESIDE THE DUTIES — six columns (stop 2 (c)).
    expect(POLICY_COLUMNS).toEqual(["Version", "Duties", "Referral", "By", "Reason", "Recorded"]);
  });

  it("the policy page's five refusals, each by its key — never the case acts' map — and the three that keep what was typed", () => {
    expect(POLICY_WORDS).toMatchObject({
      policy_reason: "a reason is required — at least ten characters; nothing was recorded",
      policy_version: "someone recorded a policy since this page was drawn — the one in force is above; choose again",
      policy_invalid: "the form was not understood — choose permit with warning or forbid; nothing was recorded",
      // R2a (stop 2 (b)): grounds the act could not read — word for word the order's.
      policy_referral:
        "the conditions were not understood — tick at least one condition, give the threshold a whole number of units above zero and the sample a whole number of two or more; nothing was recorded",
      // W4's review: never "nothing was recorded" — the event follows the commit, and a fault there leaves the version.
      policy_failed: "the act did not finish — the policy in force is the one above; if it is not your choice, try again",
    });
    expect(POLICY_WORDS.policy_failed, "a fault after the commit leaves the version: the sentence must not deny it").not.toMatch(/nothing was/);
    expect(["policy_reason", "policy_version", "policy_invalid", "policy_referral", "policy_failed"].map((key) => policyMessageOf(key))).toEqual([
      "policy_reason",
      "policy_version",
      "policy_invalid",
      "policy_referral",
      "policy_failed",
    ]);
    // R2b: THE AGENT'S REFUSAL IS GONE — level 3 is recorded; its key answers nothing and its sentence is nowhere.
    expect(policyMessageOf("policy_agent"), "R2b records level 3: no refusal names it").toBeNull();
    expect(Object.values(POLICY_WORDS).join(" ")).not.toContain("arrives with R2b");
    // WHAT WAS TYPED, KEPT after the floor, the grounds and a fault; never after the version moved.
    expect(POLICY_KEEPS_DRAFT).toEqual(["policy_reason", "policy_referral", "policy_failed"]);
    expect(policyMessageOf("seat_held"), "a seat key is the seats page's").toBeNull();
    expect(policyMessageOf("constructor"), "an own key, never the prototype").toBeNull();
  });

  it("the Policy card's history (addendum 3: no head of facts): the row in force says so beneath its version, no other row does; both keys; the referral stacked; the reason in quotes; the clock the seats' tables'", () => {
    expect(policyCells(v2, 0, true)).toEqual([
      { lines: ["v2"], beneath: ["in force"] },
      "forbid",
      { lines: ["the offering decides"], beneath: ["level 1"] },
      "Martin H.",
      '"two firms now share this asset"',
      "27 Oct 2026, 09:12 UTC",
    ]);
    expect(policyCells(v1, 0, false)).toEqual([
      "v1",
      "permit with warning",
      { lines: ["the offering decides"], beneath: ["level 1"] },
      "the platform",
      '"the default, written by migration 0064"',
      clock(v1.recordedAt),
    ]);
    expect(policyCells(v1, 0, true)[0], "v1 in force, when it is").toEqual({ lines: ["v1"], beneath: ["in force"] });
  });

  it("the banner after the act, from the version the history holds — both keys — and the Seats card's aside", () => {
    expect(policyRecordedBanner(v2)).toBe("Policy recorded — v2: forbid · the offering decides.");
    expect(policyRecordedBanner({ ...v1, version: 3, referral: grounds })).toBe("Policy recorded — v3: permit with warning · conditions decide.");
    expect(seatsCardDuties("permit")).toBe("duties: permit with warning");
    expect(seatsCardDuties("forbid")).toBe("duties: forbid");
  });

  it("the warning: one line per person in the overlap — *you hold …* to that person — under permit and under forbid since its version; none where none", () => {
    const martin = { userId: "u-m", name: "Martin H.", you: false };
    expect(dutiesWarningLines(null)).toEqual([]);
    expect(dutiesWarningLines({ duties: "permit", since: 1, people: [{ ...martin, you: true }] })).toEqual([
      "you hold the issuer and mediator seats on this asset — this operator permits it; a real operator would not",
    ]);
    expect(dutiesWarningLines({ duties: "permit", since: 1, people: [martin, { userId: "u-k", name: "Kai K.", you: false }] })).toEqual([
      "Martin H. holds the issuer and mediator seats on this asset — this operator permits it; a real operator would not",
      "Kai K. holds the issuer and mediator seats on this asset — this operator permits it; a real operator would not",
    ]);
    expect(dutiesWarningLines({ duties: "forbid", since: 2, people: [martin] })).toEqual([
      "Martin H. holds the issuer and mediator seats on this asset — the policy forbids it since v2; revoke one",
    ]);
  });

  it("R-55's sentence (addendum 2, C; ruled 2 November): beside the requirement's own in the offerings' map — the issuer seat's publish page draws it, and the act refuses a crafted *not required* with it", () => {
    expect(BANNERS.offering_requires_mediator).toEqual({ tone: "refusal", text: "An issuer seat publishes with a mediator required — the operator may publish without." });
  });

  it("the refusals' two sentences: the invite form's, word for word the order's; the chooser's, naming no asset", () => {
    expect(SEAT_WORDS.seat_duties).toBe("The policy forbids one person holding the issuer and mediator seats on this asset.");
    expect(SEAT_WORDS.seat_forbidden).toBe("this invitation cannot be accepted — the asset's policy forbids one person holding its issuer and mediator seats");
  });

  it("the case page's *duties* row: amber, the decision card's second — under permit, under forbid (addendum 1, E) — and only for the reader whose act is open and who issues", () => {
    const PERMIT = "you hold the issuer seat on this asset — the operator's policy permits you to decide; a real operator would not";
    const FORBID = "you hold the issuer seat on this asset — the policy forbids it since v2, and the decision is still yours until the operator revokes one of the two";
    expect(caseDutiesLine({ issues: true, duties: "permit", since: 1 })).toEqual({ text: PERMIT, tone: "amber" });
    expect(caseDutiesLine({ issues: true, duties: "forbid", since: 2 })).toEqual({ text: FORBID, tone: "amber" });
    // THE ROW ITSELF, in its place: second, beneath the decision.
    expect(decisionCardRows(caseFile(), { issues: true, duties: "permit", since: 1 }).map((row) => row.key)).toEqual(["decision", "duties", "holds", "exceptions"]);
    expect(decisionCardRows(caseFile(), { issues: true, duties: "permit", since: 1 })[1]).toEqual({ key: "duties", lines: [{ text: PERMIT, tone: "amber" }] });
    // NOT THE ISSUER: no row. NO POLICY HANDED: no row. A CLOSED ACT: no row.
    expect(decisionCardRows(caseFile(), { issues: false, duties: "permit", since: 1 }).map((row) => row.key)).not.toContain("duties");
    expect(decisionCardRows(caseFile()).map((row) => row.key)).not.toContain("duties");
    expect(decisionCardRows(caseFile({ act: { kind: "closed", refusal: "decided" } }), { issues: true, duties: "permit", since: 1 }).map((row) => row.key)).not.toContain("duties");
    expect(decisionCardRows(caseFile({ act: { kind: "complete" } }), { issues: true, duties: "permit", since: 1 }).map((row) => row.key)).not.toContain("duties");
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * SPEC-0005 R2a — THE REFERRAL'S WORDS, BY NAME (stop 2 (b), (c); drawings 1
 * and 2; addendum 1, B). Spelled here, the contract.
 * ══════════════════════════════════════════════════════════════════════════ */
describe("R2a — the referral's words, by name: the four settings, the grounds, the page's boxes, the card's head and cell, the facts line", () => {
  const v3 = {
    version: 3,
    duties: "permit" as const,
    since: 1,
    referral: { setting: "grounds" as const, grounds: ["first-time", "threshold"] as const, threshold: 25_000n, sample: null },
    referralSince: 3,
    author: "Martin H.",
    reason: "First subscriptions and large ones to a person; the rest the rules can clear.",
    recordedAt: utc(2026, 11, 7, 17, 40),
  };

  it("each setting's word, level and sentence — the founder's words (addendum 2, B): the levels numbered 0 to 3, the charter's count; each radio its level and name bold, then its meaning", () => {
    expect(REFERRAL_WORDS.legend).toBe("Referral — who decides a subscription");
    expect(REFERRAL_WORDS.setting).toEqual({
      every: "a person decides",
      offering: "the offering decides",
      grounds: "conditions decide",
      agent: "an agent decides",
    });
    expect(REFERRAL_WORDS.level).toEqual({ every: "level 0", offering: "level 1", grounds: "level 2", agent: "level 3" });
    expect(REFERRAL_WORDS.sentence).toEqual({
      every: { strong: "Level 0 · A person decides", rest: " — every subscription is decided by a mediator" },
      offering: { strong: "Level 1 · The offering decides", rest: " — a subscription goes to a mediator only where its offering requires one · the default" },
      grounds: { strong: "Level 2 · Conditions decide", rest: " — those, and any subscription where a ticked condition holds:" },
      // R2b's addendum 3, B — the founder's words: the issuer's floor goes to a mediator at level 3 too.
      agent: {
        strong: "Level 3 · An agent decides",
        rest: " — a subscription where a ticked condition holds is decided first by an agent; what it will not decide goes to a mediator, and so does every subscription on an offering that requires one",
      },
    });
  });

  it("the conditions' words and the page's boxes — the finding named as addendum 2, B names it; the sample's mechanism off its label", () => {
    expect(REFERRAL_WORDS).toMatchObject({
      firstTime: "first-time counterparty",
      exception: "an open finding on this asset by an auditor",
      above: "above",
      units: "units",
      sampleOf: "a sample of one in",
      firstTimeBox: "a first-time counterparty — the investor's first subscription on this asset",
      sampleBox: "a sample — one in every",
      sampleBoxTail: " subscriptions",
      noneHeld: "none of the conditions held",
    });
  });

  it("the grounds in words, in REFERRAL_GROUNDS' order — the threshold through the one formatter at the asset's exponent, the sample grouped", () => {
    const all = { setting: "grounds" as const, grounds: ["first-time", "threshold", "sample", "exception"] as const, threshold: 25_000n, sample: 1_000 };
    expect(referralGroundWords(all, 0)).toEqual(["first-time counterparty", "above 25,000 units", "a sample of one in 1,000", "an open finding on this asset by an auditor"]);
    // THE EXPONENT IS READ, NEVER ASSUMED (I-13): the same minor units at two places print two places.
    expect(referralGroundWords({ ...all, grounds: ["threshold"] }, 2)).toEqual(["above 250.00 units"]);
    expect(referralGroundWords({ setting: "every", grounds: [], threshold: null, sample: null }, 0)).toEqual([]);
    // A BROKEN ROW FAILS LOUDLY: a ground without its number is what 0070's CHECK forbids.
    expect(() => referralGroundWords({ ...all, grounds: ["threshold"], threshold: null }, 0)).toThrow(/0070's CHECK/);
  });

  it("the history's cell, the facts line and the banner — drawing 1's v3 and drawing 2's facts; the level beneath a setting without conditions alone, as built", () => {
    expect(referralCell(v3.referral, 0)).toEqual({ lines: ["conditions decide"], beneath: ["first-time counterparty · above 25,000 units"] });
    expect(referralCell({ setting: "every", grounds: [], threshold: null, sample: null }, 0)).toEqual({ lines: ["a person decides"], beneath: ["level 0"] });
    expect(referralCell({ setting: "agent", grounds: ["first-time"], threshold: null, sample: null }, 0)).toEqual({ lines: ["an agent decides"], beneath: ["first-time counterparty"] });
    expect(policyFacts(v3)).toBe("In force: duties: permit with warning · referral: conditions decide · v3 · Martin H. · 7 Nov 2026, 17:40 UTC");
    expect(policyRecordedBanner(v3)).toBe("Policy recorded — v3: permit with warning · conditions decide.");
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * SPEC-0005 R2a — THE WORDS ON THE QUEUE AND THE CASE, BY NAME (stop 4;
 * drawings 3 and 4; addendum 1, D, F). Spelled here, the contract.
 * ══════════════════════════════════════════════════════════════════════════ */
describe("R2a — the words on the queue and the case, by name: what held and the version, the rules named as the author", () => {
  const grounds: ReferralRecord = { setting: "grounds", grounds: ["first-time", "threshold"], version: 3, threshold: 25_000n, sample: null, exponent: 0 };
  const noneHeld: ReferralRecord = { ...grounds, grounds: [] };
  const offering: ReferralRecord = { setting: "offering", grounds: ["offering"], version: 1, threshold: null, sample: null, exponent: 0 };
  const every: ReferralRecord = { setting: "every", grounds: ["every"], version: 2, threshold: null, sample: null, exponent: 0 };
  const clearedRow = (over: Partial<MediationRow> = {}) => queueRow({ referral: "cleared", verdict: verdict8({ action: "INVEST" }), ...over });

  it("the record's words — the order's five forms, word for word; the sample and the finding beside them", () => {
    expect(referralRecordWords("referred", grounds)).toBe("referred: first-time counterparty · above 25,000 units · policy v3");
    expect(referralRecordWords("cleared", noneHeld)).toBe("cleared: none of the conditions held · policy v3");
    expect(referralRecordWords("referred", offering)).toBe("referred: the offering requires a mediator · policy v1");
    expect(referralRecordWords("cleared", { ...offering, grounds: [] })).toBe("cleared: the offering does not require a mediator · policy v1");
    expect(referralRecordWords("referred", every)).toBe("referred: a person decides · policy v2");
    expect(referralRecordWords("referred", { ...grounds, grounds: ["sample", "exception"], sample: 20 })).toBe(
      "referred: a sample of one in 20 · an open finding on this asset by an auditor · policy v3",
    );
  });

  it("the issuer's floor under a version of conditions (addendum 2, A): the offering's requirement first, then what held — the rules never named, since the case is referred", () => {
    const v2 = { ...grounds, version: 2, threshold: 50n };
    expect(referralRecordWords("referred", { ...v2, grounds: ["offering", "threshold"] })).toBe("referred: the offering requires a mediator · above 50 units · policy v2");
    expect(referralRecordWords("referred", { ...v2, grounds: ["offering"] })).toBe("referred: the offering requires a mediator · policy v2");
  });

  it("the decision card's first line for a case the rules decided — who, then why (addendum 1, F's offering line)", () => {
    expect(clearedByTheRulesLine(noneHeld)).toBe("cleared by the rules — none of the conditions held (policy v3)");
    expect(clearedByTheRulesLine({ ...offering, grounds: [] })).toBe("cleared by the rules — the offering does not require a mediator (policy v1)");
  });

  it("the Inbox's grounds and holder: the row's own words where it records them, today's where it does not; the rules as the author", () => {
    expect(groundsWords(queueRow({ record: grounds }))).toBe("referred: first-time counterparty · above 25,000 units · policy v3");
    expect(groundsWords(clearedRow({ record: noneHeld }))).toBe("cleared: none of the conditions held · policy v3");
    expect(groundsWords(queueRow()), "a row from before R2a").toBe("referred: the offering requires a mediator");
    expect(holderWords({ kind: "rules" })).toBe("decided: affirmed by the rules");
  });

  it.each([
    ["referred, nobody has it, to its mediator — amber, led by what held", queueRow({ record: grounds }), MEDIATOR, "referred: first-time counterparty · above 25,000 units · policy v3 — awaiting your decision", "amber"],
    ["referred, its hold lapsed — the lead kept, where the row records it", queueRow({ record: grounds, holder: { kind: "hold-expired", by: "Priya S.", expiredAt: AT_14 } }), MEDIATOR, "referred: first-time counterparty · above 25,000 units · policy v3 — hold expired 14:00 UTC — Priya S. · awaiting your decision", "amber"],
    ["referred, its hold lapsed, from before R2a — the hold leads, as 8a wrote it", queueRow({ holder: { kind: "hold-expired", by: "Priya S.", expiredAt: AT_14 } }), MEDIATOR, "hold expired 14:00 UTC — Priya S. · awaiting your decision", "amber"],
    ["cleared, nobody took it, the engine not landed", clearedRow({ record: noneHeld }), MEDIATOR, "cleared: none of the conditions held · policy v3", "plain"],
    ["cleared, the engine's affirmation landed — the rules named", clearedRow({ record: noneHeld, holder: { kind: "rules" } }), MEDIATOR, "cleared: none of the conditions held · policy v3 — decided: affirmed by the rules", "plain"],
    ["cleared under the offering, landed", clearedRow({ record: { ...offering, grounds: [] }, holder: { kind: "rules" } }), AUDITOR, "cleared: the offering does not require a mediator · policy v1 — decided: affirmed by the rules", "plain"],
    ["cleared from before R2a, landed — today's words, the author after", clearedRow({ holder: { kind: "rules" } }), MEDIATOR, "cleared — the offering does not require a mediator — decided: affirmed by the rules", "plain"],
    ["cleared and taken by a person — the person's, under the row's lead", clearedRow({ record: noneHeld, holder: { kind: "held", by: "Priya S.", until: AT_14, reasonCode: "HOLD_AWAITING_DOCUMENTS" } }), MEDIATOR, "cleared: none of the conditions held · policy v3 — held by Priya S. until 14:00 UTC — awaiting documents", "plain"],
  ] as const)("the Settlements tab's Verdict cell: %s", (_, row, reader, text, tone) => {
    expect(verdictCell(row, reader)).toEqual({ text, tone });
  });

  it("the case file's line: the record's words — the issuer's pin kept where the offering decided, none under the grounds", () => {
    const referral = (record: ReferralRecord, kind: "referred" | "cleared" = "referred") =>
      caseCardRows(
        caseFile({
          referral: {
            kind,
            offering: "Walkthrough Series 2",
            requirement: { kind: "required", reason: "this offering's regime requires a review of every subscription", pin: { by: "Martin H.", at: utc(2026, 9, 29, 10, 39) } },
            record,
          },
        }),
      ).find((row) => row.key === "referral")?.lines;
    expect(referral(offering)).toEqual(["referred: the offering requires a mediator · policy v1 — pinned at publication by Martin H. (issuer), 29 Sep 2026, 10:39 UTC"]);
    expect(referral(grounds)).toEqual(["referred: first-time counterparty · above 25,000 units · policy v3"]);
    expect(referral(noneHeld, "cleared")).toEqual(["cleared: none of the conditions held · policy v3"]);
  });

  it("the decision card leads with the rules only for a cleared case nobody took that records what held — never with a hold, a person's decision, or a row from before R2a (F4)", () => {
    const cleared = (over: Partial<CaseFile> = {}) =>
      caseFile({
        referral: { kind: "cleared", offering: "Walkthrough Series 1", requirement: { kind: "not-required", reason: "no review", pin: null }, record: noneHeld },
        decision: verdict8({ action: "INVEST" }),
        ...over,
      });
    const first = (file: CaseFile) => { const line = decisionCardRows(file)[0]?.lines[0]; return typeof line === "string" ? line : line?.text; };
    expect(first(cleared())).toBe("cleared by the rules — none of the conditions held (policy v3)");
    expect(decisionCardRows(cleared())[0]?.lines.length, "the lines that were there follow").toBeGreaterThan(1);
    const hold = { by: "Priya S.", reasonCode: "HOLD_AWAITING_DOCUMENTS", note: null, from: AT_14, until: AT_14, status: "expired" as const, endedAt: null };
    expect(first(cleared({ holds: [hold] })), "a person took it by a hold").not.toMatch(/by the rules/);
    expect(first(cleared({ referral: { kind: "cleared", offering: "Walkthrough Series 1", requirement: { kind: "not-required", reason: "no review", pin: null }, record: null } })), "from before R2a").not.toMatch(
      /by the rules/,
    );
    expect(first(caseFile({ referral: { ...caseFile().referral, kind: "referred" } as CaseFile["referral"] })), "a referred case").not.toMatch(/by the rules/);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * DESK CHORE 10 — THE FOUR SENTENCES, BY NAME (stops 3–5; addendum 1, H):
 * publication on chain only, the reason's floor in the seats' and the
 * policy's words, and the seats' failure sentence made true. Spelled here,
 * the contract.
 * ══════════════════════════════════════════════════════════════════════════ */
describe("desk chore 10 — the four sentences, by name", () => {
  it("publication on chain only: the publish page's sentence and the act's refusal, beside the requirement's in the offerings' map, capitalised as its neighbours", () => {
    expect(BANNERS.offering_not_on_chain).toEqual({
      tone: "refusal",
      text: "Publish after the asset is tokenised — an order under this offering could not settle until it is.",
    });
  });

  it("the reason's floor, ten characters after trimming (ruling 3.4): the seats' sentence and the policy's", () => {
    expect(SEAT_WORDS.seat_reason).toBe("a reason is required — at least ten characters");
    expect(POLICY_WORDS.policy_reason).toBe("a reason is required — at least ten characters; nothing was recorded");
  });

  it("the seats' failure sentence made true (R-54, ruling 3.3) — the act may have committed before its event failed, so it never says nothing was", () => {
    expect(SEAT_WORDS.seat_failed).toBe("the act did not finish — the seats above are as they stand; if yours is not there, try again");
    expect(SEAT_WORDS.seat_failed, "a fault after the commit leaves the act done: the sentence must not deny it").not.toMatch(/nothing was/);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * R1a — THE CONSOLE'S SENTENCES, BY NAME (the order's stop 5; addendum 1, G):
 * its one refusal, the operator made, the form's refusals, the Operators
 * page's cells, the home's words, and the desk's two ways in — the profile
 * block's row and the chooser's third list. Spelled here, the contract.
 * ══════════════════════════════════════════════════════════════════════════ */
describe("R1a — the console's sentences, by name", () => {
  it("its one refusal, the same sentence whoever asks", () => {
    expect(NO_PLATFORM_SEAT).toBe("You hold no platform seat.");
  });

  it("the operator created — its name, and the owner's address that signs in and lands on its desk (R1b, stop 7)", () => {
    expect(operatorCreatedBanner("Cinecity Capital Ltd", "owner@cinecity.demo")).toBe(
      "Operator created — Cinecity Capital Ltd; owner@cinecity.demo signs in with this address and lands on its desk.",
    );
    expect(OPERATOR_FORM.submit).toBe("Create the operator");
  });

  it("the form's refusals, one sentence a code, each saying nothing was created — and the fault's, that nothing was written (R1b, stop 7; addendum 1, O)", () => {
    expect(CONSOLE_MESSAGES).toEqual({
      operator_name_required: "A name is required — at most 120 characters; nothing was created.",
      operator_slug_invalid: "The slug is lower-case letters, digits and hyphens, beginning and ending with a letter or a digit; nothing was created.",
      operator_slug_reserved: "That slug is one the platform's own pages use — choose another; nothing was created.",
      operator_slug_taken: "That slug is taken — the Operators page shows who holds it; nothing new was created.",
      operator_slug_invited: "A pending invitation holds that slug — the Invitations page shows it; withdraw it there or choose another; nothing was created.",
      operator_email_invalid: "The owner's address is not an e-mail address; nothing was created.",
      operator_note_too_long: "The note is at most 200 characters; nothing was created.",
      // One transaction (R-1): a failure wrote nothing, so the sentence may say so.
      operator_failed: "The operator was not created — nothing was written; try again.",
      // R1c (stop 3): the platform seats' two acts.
      platform_seat_email_invalid: "The address is not an e-mail address; no seat was granted.",
      platform_seat_reason_too_short: "A reason is required — at least ten characters; nothing was written.",
      platform_seat_already_seated: "That address already holds a live platform seat; no second seat was granted.",
      platform_seat_not_live: "That seat is not live — it is revoked already, or there is no such seat; nothing was written.",
      platform_seat_own_seat: "You cannot revoke your own seat from a page — another person who holds a platform seat revokes it.",
      platform_seat_failed: "The act did not finish — nothing was written; try again.",
      // R1c (stop 4): the operator invitation's acts.
      operator_invitation_slug_invited: "A pending invitation already holds that slug — the Invitations page shows it; no second invitation was created.",
      operator_invitation_not_pending: "That invitation is not pending — it was accepted or withdrawn already; nothing was written.",
      operator_invitation_reason_too_short: "A reason is required — at least ten characters; nothing was written.",
      operator_invitation_failed: "The invitation was not created — nothing was written; try again.",
      operator_invitation_created: "Invitation created — its link is below, shown once.",
      // CHAIN CHORE 5 (stop 4 (b); addendum 1, C): a stopped job's two acts — the order's sentences, each a sentence.
      job_act_not_stopped: "This job is not stopped, or was retried or retired since this page was drawn — nothing was changed.",
      job_act_reason: "A reason is required — at least ten characters; nothing was changed.",
      job_act_superseded: "A newer job for the same work already stands — nothing was changed; retire this one if it should not be retried.",
      job_act_failed: "The act did not finish — the jobs page says what stands; if it is not your act, try again.",
    });
    // Every code createOperator and the seat acts refuse by has its sentence, and no sentence names a code nothing refuses by.
    expect(Object.keys(CONSOLE_MESSAGES).sort()).toEqual(
      [
        ...OPERATOR_REFUSALS.map((code) => `operator_${code}`),
        "operator_failed",
        ...PLATFORM_SEAT_REFUSALS.map((code) => `platform_seat_${code}`),
        "platform_seat_failed",
        ...OPERATOR_INVITATION_REFUSALS.map((code) => `operator_invitation_${code}`),
        "operator_invitation_failed",
        "operator_invitation_created",
        ...JOB_ACT_REFUSALS.map((code) => `job_act_${code}`),
        "job_act_failed",
      ].sort(),
    );
    expect(messageHref("/console/seats", "platform_seat_not_live")).toBe("/console/seats?msg=platform_seat_not_live");
    // CONSOLE CHORE 1 (P3): the three banners retired — the pages name the person and the operator from the row.
    for (const retired of ["platform_seat_granted", "platform_seat_revoked", "operator_invitation_withdrawn"]) expect(Object.keys(CONSOLE_MESSAGES)).not.toContain(retired);
    // The verb follows the act everywhere (addendum 1, O): no sentence says *made*.
    for (const sentence of Object.values(CONSOLE_MESSAGES)) expect(sentence).not.toMatch(/\bmade\b/);
  });

  it("the console's words, and the profile block's two lines above the name — The platform, platform seat (addendum 1, G); the menu's third word, Jobs (R1b); its fourth, Custody (R1c)", () => {
    expect(CONSOLE_WORDS).toEqual({
      section: "Console",
      home: "Home",
      operators: "Operators",
      jobs: "Jobs",
      custody: "Custody",
      seats: "Seats",
      invitations: "Invitations",
      newOperator: "New operator",
      inviteOperator: "Invite an operator",
      platform: "The platform",
      role: "platform seat",
      gateway: "The gateway",
      queue: "The queue",
      platformCard: "The platform",
      // The card's own head where no worker ever reported — the Desk's words, read, never retyped (rule 9).
      noInstance: ON_CHAIN_WORDS.noWorker,
    });
  });

  it("custody's words (R1c, stop 2; console chore 1, stop 5): the tier-0 label and its sentence, one register's columns, its kinds and filters, the empties", () => {
    expect(CUSTODY_WORDS).toEqual({
      title: "Custody",
      tier0Label: "platform/tier0-mediator-auditor",
      tier0: "The platform's own key:",
      seed: "All of these keys come from one seed that only the gateway holds — the web app never sees it and can sign nothing.",
      keyOf: "The public key behind any label comes from the gateway's key-of command, run on the host.",
      columns: ["Operator", "Kind", "Holder", "Key", "Registered"],
      kinds: { issuer: "issuer account", investor: "investor account", seat: "the platform's seat" },
      filters: { all: "all", "not-registered": "not registered", issuers: "issuer accounts", investors: "investor accounts", seats: "the platform's seat" },
      searchPlaceholder: "search by operator, holder or key",
      participation: "participation",
      knownByKey: "known only by key",
      notRegistered: "not registered",
      roles: { both: "mediator and auditor", mediator: "mediator", auditor: "auditor" },
      noAccount: "no account yet",
      nothingHeld: "Nothing held yet.",
      noOperators: "No operators.",
    });
  });

  it("custody's sentence in plain English (console chore 1, stop 5; addendum 4, C): his database's, as the addendum quotes it — the lead bold, *not registered* amber where any is; the forms for one", () => {
    const his = custodySentence({ registered: 7, notRegistered: 1, seats: 5, holding: 4, operators: 14 });
    expect(his.lead.map((span) => span.text).join("")).toBe("The platform holds the keys to 8 accounts — 7 registered on the chain, 1 not registered.");
    expect(his.rest).toBe("It also sits on 5 assets as their mediator and auditor. 4 of the 14 operators hold anything on chain.");
    expect(his.lead.find((span) => span.text === "1 not registered")?.tone).toBe("amber");
    const one = custodySentence({ registered: 1, notRegistered: 0, seats: 1, holding: 1, operators: 14 });
    expect(one.lead.map((span) => span.text).join("")).toBe("The platform holds the keys to 1 account — 1 registered on the chain, 0 not registered.");
    expect(one.rest).toBe("It also sits on 1 asset as its mediator and auditor. 1 of the 14 operators hold anything on chain.");
    expect(one.lead.find((span) => span.text === "0 not registered")?.tone).toBe("plain");
  });

  it("the platform seats' words (R1c, stop 3; console chore 1, stop 6): four columns, former seats, the count line's and the banners' words, the bootstrap, *your seat*, and the two forms", () => {
    expect(SEATS_WORDS).toEqual({
      title: "Platform seats",
      grant: "Grant a seat",
      columns: ["Person", "Granted", "Revoked", ""],
      former: "Former seats",
      bootstrap: "the bootstrap, pnpm console:seat",
      revoke: "Revoke",
      yours: "your seat",
      live: "live",
      liveSeat: "live seat",
      formerWord: "former",
      noneFormer: "none former",
      grantedTo: "Seat granted to",
      revokedFrom: "Seat revoked from",
      none: "No platform seats.",
      form: {
        title: "Grant a seat",
        email: "Address",
        reason: "Reason",
        reasonHint: "at least ten characters — why this person holds the platform's seat",
        submit: "Grant the seat",
        cancel: "Cancel",
      },
      revokeForm: {
        title: "Revoke a platform seat",
        person: "Person",
        granted: "Granted",
        reason: "Reason",
        reasonHint: "at least ten characters — why the seat ends",
        submit: "Revoke the seat",
        cancel: "Cancel",
      },
      noSeat: "No platform seat has that address.",
    });
  });

  it("the operator invitation's words (R1c, stop 4; console chore 1, stop 7): its form, one register's columns and State filter, the stacked states' words, the link's mask, the withdrawn banner, the withdraw page, the pending line", () => {
    expect(INVITATIONS_WORDS).toEqual({
      title: "Operator invitations",
      form: {
        title: "Invite an operator",
        lead: "The owner signs in at the link with this address and makes the operator; the invitation lives seven days and is used once.",
        submit: "Create the invitation",
      },
      columns: ["Operator", "Owner", "Issued", "State", ""],
      filters: { all: "all", pending: "pending", accepted: "accepted", withdrawn: "withdrawn", expired: "expired" },
      pending: "pending",
      left: "left",
      expires: "expires",
      accepted: "accepted",
      byOwner: "by its owner, at sign-in",
      withdrawn: "withdrawn",
      expired: "expired",
      withdraw: "Withdraw",
      noneUnder: { pending: "None pending.", accepted: "None accepted.", withdrawn: "None withdrawn.", expired: "None expired." },
      mask: "The link, for",
      maskTail: "— shown once:",
      showLink: "show the link",
      none: "No invitations.",
      withdrawnBanner: "Invitation withdrawn —",
      pendingNoun: "invitation",
      pendingTail: "pending",
      withdrawForm: {
        title: "Withdraw an operator invitation",
        operator: "Operator",
        slug: "Slug",
        owner: "Owner's address",
        issued: "Issued",
        reason: "Reason",
        reasonHint: "at least ten characters — why the invitation ends",
        submit: "Withdraw the invitation",
        cancel: "Cancel",
      },
      noInvitation: "No invitation has that address.",
      linkGone: "This link was shown once. Create a new invitation to show another.",
    });
    // EACH FORM'S OWN REFUSALS (addendum 1, F), held to the module's live list (rule 15): New operator's every
    // OperatorRefusal and its fault; the invitation's the same fields', its own slug_invited, and its fault.
    const fieldsRefused = OPERATOR_REFUSALS.map((code) => `operator_${code}`);
    expect([...NEW_OPERATOR_REFUSED].sort()).toEqual([...fieldsRefused, "operator_failed"].sort());
    expect([...INVITE_OPERATOR_REFUSED].sort()).toEqual([...fieldsRefused, "operator_invitation_slug_invited", "operator_invitation_failed"].sort());
    // …and only those: a banner from another page reads no draft.
    expect(refusedBy(NEW_OPERATOR_REFUSED, "operator_slug_reserved")).toBe(true);
    expect(refusedBy(NEW_OPERATOR_REFUSED, "operator_invitation_created")).toBe(false);
    expect(refusedBy(INVITE_OPERATOR_REFUSED, "platform_seat_failed")).toBe(false);
    expect(refusedBy(INVITE_OPERATOR_REFUSED, null)).toBe(false);
    // CHAIN CHORE 5: the act pages' own — every JobActRefusal but `not_stopped`, which the jobs page says (a job not
    // stopped has no act page to come back to), and the fault's; held to the module's live list (rule 15).
    expect([...JOB_ACT_REFUSED].sort()).toEqual([...JOB_ACT_REFUSALS.filter((code) => code !== "not_stopped").map((code) => `job_act_${code}`), "job_act_failed"].sort());
    expect(refusedBy(JOB_ACT_REFUSED, "job_act_not_stopped")).toBe(false);
    // THE CHOOSER'S ANSWER TO EVERY REDEEM REFUSAL, by name — seven since addendum 1, C.
    expect(OPERATOR_REDEEM_REFUSALS).toEqual(["unknown", "accepted", "withdrawn", "expired", "address", "slug_taken", "issuer_revoked"]);
    expect(Object.fromEntries(Object.entries(SEAT_WORDS).filter(([key]) => key.startsWith("operator_link_")))).toEqual({
      operator_link_address: "this operator invitation is for another address — sign in with the address it was sent to",
      operator_link_accepted: "this operator invitation has already been used — its operator exists",
      operator_link_withdrawn: "this operator invitation was withdrawn",
      operator_link_expired: "this operator invitation has expired — ask the platform for a new one",
      operator_link_none: "no operator invitation is being redeemed",
      operator_link_taken: "the operator's address was taken before this invitation was used — ask the platform for a new one",
      operator_link_issuer_revoked: "the person who sent this operator invitation no longer acts for the platform — ask the platform for a new one",
    });
    expect(pendingInvitationsLine(1)).toBe("1 invitation pending");
    expect(pendingInvitationsLine(2)).toBe("2 invitations pending");
    // The mask's line, one string — the seat's `seatLinkMask` shape (commit 5: the smoke reads it whole).
    expect(invitationMaskLine("owner@example.com")).toBe("The link, for owner@example.com — shown once:");
  });

  it("the desk's two ways in: the profile block's Console row, and the chooser's third list with its one row", () => {
    expect(SHELL_WORDS.console).toBe("Console");
    expect(CHOOSER_WORDS.console).toBe("The console");
    expect(CHOOSER_WORDS.consoleRow).toBe("Console");
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * R1b — THE CONSOLE'S WORDS AND REGISTERS, BY NAME (the order's stops 1–7;
 * addendum 1): the exact duration and the clock with seconds; the gateway's
 * rows as the founder drew them, each form; the queue and platform cards; who
 * created an operator, four ways; the register's, the operator page's and the
 * jobs page's words. Spelled here, the contract — the founder's sentences,
 * verbatim where he gave them.
 * ══════════════════════════════════════════════════════════════════════════ */
describe("R1b — the exact duration and the clock with seconds (stop 1)", () => {
  it("exactDuration — hours, minutes and seconds, each only where it is not zero; never days, never rounded; 0 s for none", () => {
    const table: [number, string][] = [
      [0, "0 s"],
      [44, "44 s"],
      [60, "1 min"],
      [446, "7 min 26 s"],
      [3_600, "1 h"],
      [3_601, "1 h 1 s"],
      [3_790, "1 h 3 min 10 s"],
      [86_400, "24 h"],
      [172_800, "48 h"],
      [172_810, "48 h 10 s"],
      // Never days: a window past a day is still its hours.
      [180_000, "50 h"],
    ];
    for (const [seconds, words] of table) expect(exactDuration(seconds), String(seconds)).toBe(words);
    // NEVER ROUNDED UP: a fraction is truncated, as every age on the desk is (`secondsSince`).
    expect(exactDuration(59.9)).toBe("59 s");
    expect(exactDuration(3_599.99)).toBe("59 min 59 s");
    // Never below zero.
    expect(exactDuration(-5)).toBe("0 s");
    // durationWords stays coarse for its callers.
    expect(durationWords(446_000)).toBe("7 min");
  });

  it("clockSeconds — clock's form with the second: `1 Nov 2026, 16:13:00 UTC`; a millisecond never rounds the second up", () => {
    expect(clockSeconds(new Date("2026-11-01T16:13:00.000Z"))).toBe("1 Nov 2026, 16:13:00 UTC");
    expect(clockSeconds(new Date("2026-11-03T09:12:41.999Z"))).toBe("3 Nov 2026, 09:12:41 UTC");
    expect(clockSeconds(new Date("2026-01-09T00:00:05.000Z"))).toBe("9 Jan 2026, 00:00:05 UTC");
    // `clock` itself is unchanged: the body's clock has no second.
    expect(clock(new Date("2026-11-01T16:13:59.000Z"))).toBe("1 Nov 2026, 16:13 UTC");
  });
});

describe("R1b — the gateway card in the founder's sentences, each form he drew (stop 1; addendum 1, B, C, D)", () => {
  // THE FOUNDER'S DRAWING'S CLOCK: his case 1 — serve alive, everything in step.
  const NOW = new Date("2026-11-03T14:44:20.000Z");
  const before = (seconds: number) => new Date(NOW.getTime() - seconds * 1000);
  const drawn = (overrides: Partial<ServiceObservation> = {}) =>
    observation({
      runtimeSpecVersion: 8001030,
      vendoredSpecVersion: 8001030,
      dartRev: "76f766f7aa11bb22cc33dd44ee55ff6677889900",
      versionPairAt: new Date("2026-11-01T16:13:00.000Z"),
      versionPairBy: "serve",
      heartbeatAt: before(4),
      lastSyncedBlock: 26_553_134n,
      rootMatches: true,
      accountRootAgeSeconds: 442,
      assetRootAgeSeconds: 520,
      ...overrides,
    });
  const rows = (observed: ServiceObservation) => gatewayCard({ instance: "gateway", ...observed }, NOW).rows;
  const rowOf = (observed: ServiceObservation, key: string) => rows(observed).find((r) => r.key === key);

  it("the card is the instance and its rows ALONE — each finding amber in its own row, no list above them (addendum 1, B)", () => {
    const card = gatewayCard({ instance: "gateway", ...drawn() }, NOW);
    expect(Object.keys(card).sort()).toEqual(["instance", "rows"]);
    expect(card.rows.map((r) => r.key)).toEqual(["version pair", "worker heartbeat", "watcher", "registers", "accounts register age", "assets register age"]);
  });

  it("his case 1 — serve alive, everything in step — row for row as drawn", () => {
    expect(rows(drawn())).toEqual([
      row1("version pair", plain("chain: 8001030 · gateway: 8001030 · dart protocol 76f766f7 · at 1 Nov 2026, 16:13:00 UTC")),
      row1("worker heartbeat", plain("alive — last seen 4 s ago")),
      row1("watcher", muted("running")),
      row1("registers", plain("chain: matches · gateway's copy at block 26,553,134")),
      row1("accounts register age", plain("7 min 26 s of 48 h "), muted("(7 min 22 s at the last heartbeat, 4 s ago)")),
      row1("assets register age", plain("8 min 44 s of 24 h "), muted("(8 min 40 s at the last heartbeat, 4 s ago)")),
    ]);
  });

  it("his case 2 — the chain upgraded under a running serve: the MISMATCH sentence alone amber, the protocol and its clock on a second line beneath", () => {
    const observed = drawn({ runtimeSpecVersion: 8001040, versionPairAt: new Date("2026-11-03T09:12:41.000Z") });
    expect(rowOf(observed, "version pair")).toEqual({
      key: "version pair",
      lines: [
        [plain("chain: 8001040 · gateway: 8001030 — "), amber("MISMATCH: gateway halted. Contact technical support.")],
        [plain("dart protocol 76f766f7 · at 3 Nov 2026, 09:12:41 UTC")],
      ],
    });
    // THE SECOND LINE ONLY WITH A FINDING: in step, one line.
    expect(rowOf(drawn(), "version pair")?.lines).toHaveLength(1);
    // The pair's author leaves the display; *spec* and *vendored* leave the page.
    const words = JSON.stringify(rows(observed));
    for (const gone of ["serve at", "spec 80", "vendored", "by serve"]) expect(words, gone).not.toContain(gone);
  });

  it("his case 3 — the gateway's copy of the registers disagrees with the chain: the MISMATCH sentence alone amber", () => {
    expect(rowOf(drawn({ rootMatches: false }), "registers")).toEqual(
      row1("registers", plain("chain: does not match · gateway's copy at block 26,553,134 — "), amber("MISMATCH: settlements will fail. Contact technical support.")),
    );
  });

  it("his case 4 — serve stopped: the pulse the first finding, the watcher deferring to it, the registers 'as of the last report', the ages advanced by the pulse's own", () => {
    const stopped = drawn({ heartbeatAt: before(2_472) });
    expect(rows(stopped)).toEqual([
      row1("version pair", plain("chain: 8001030 · gateway: 8001030 · dart protocol 76f766f7 · at 1 Nov 2026, 16:13:00 UTC")),
      row1("worker heartbeat", amber("no pulse for 41 min 12 s — is chain-gateway serve running?")),
      row1("watcher", muted("no fresh pulse — see the heartbeat")),
      row1("registers", plain("chain: matches · gateway's copy at block 26,553,134 "), muted("(as of the last report, 41 min 12 s ago)")),
      row1("accounts register age", plain("48 min 34 s of 48 h "), muted("(7 min 22 s at the last heartbeat, 41 min 12 s ago)")),
      row1("assets register age", plain("49 min 52 s of 24 h "), muted("(8 min 40 s at the last heartbeat, 41 min 12 s ago)")),
    ]);
    // The registers' mismatch with a stale pulse: both — the sentence amber, the suffix muted.
    expect(rowOf(drawn({ heartbeatAt: before(2_472), rootMatches: false }), "registers")).toEqual(
      row1(
        "registers",
        plain("chain: does not match · gateway's copy at block 26,553,134 — "),
        amber("MISMATCH: settlements will fail. Contact technical support."),
        plain(" "),
        muted("(as of the last report, 41 min 12 s ago)"),
      ),
    );
    // A pulse at exactly 120 s is still fresh: no suffix.
    expect(rowOf(drawn({ heartbeatAt: before(120) }), "registers")).toEqual(row1("registers", plain("chain: matches · gateway's copy at block 26,553,134")));
  });

  it("a pair with a half missing — `gateway: not recorded`, no MISMATCH; no clock, no `· at …` (addendum 1, D)", () => {
    expect(rowOf(drawn({ vendoredSpecVersion: null }), "version pair")).toEqual(
      row1("version pair", plain("chain: 8001030 · gateway: not recorded · dart protocol 76f766f7 · at 1 Nov 2026, 16:13:00 UTC")),
    );
    expect(rowOf(drawn({ versionPairAt: null }), "version pair")).toEqual(row1("version pair", plain("chain: 8001030 · gateway: 8001030 · dart protocol 76f766f7")));
    expect(rowOf(drawn({ runtimeSpecVersion: 8001040, versionPairAt: null }), "version pair")?.lines[1]).toEqual([plain("dart protocol 76f766f7")]);
  });

  it("a root past its window — `48 h 10 s — EXPIRED, past its 48 h window (…)`, amber, its arithmetic muted (addendum 1, D)", () => {
    expect(rowOf(drawn({ accountRootAgeSeconds: 172_806, heartbeatAt: before(4) }), "accounts register age")).toEqual(
      row1("accounts register age", amber("48 h 10 s — EXPIRED, past its 48 h window "), muted("(48 h 6 s at the last heartbeat, 4 s ago)")),
    );
    expect(rowOf(drawn({ assetRootAgeSeconds: 86_396 }), "assets register age")).toEqual(
      row1("assets register age", plain("24 h of 24 h "), muted("(23 h 59 min 56 s at the last heartbeat, 4 s ago)")),
    );
  });

  it("the halt in the watcher's row, amber — the gateway's own text as written; only the clock's form is the web's (addendum 1, D)", () => {
    expect(rowOf(drawn({ ...halted(new Date("2026-11-03T09:12:41.000Z")), runtimeSpecVersion: 8001040 }), "watcher")).toEqual(
      row1("watcher", amber(`halted at block 26,495,435 since 3 Nov 2026, 09:12:41 UTC — ${HALT_TEXT}`)),
    );
  });
});

describe("R1b — the queue card's seven rows, as the founder drew them (stop 2; ruling 3; addendum 1, F, G, H; console chore 1, addendum 3, A)", () => {
  const NOW = new Date("2026-11-03T14:44:20.000Z");
  const queue = (overrides: Partial<QueueAcross> = {}): QueueAcross => ({
    queued: 0,
    running: 0,
    failed: 0,
    stopped: 0,
    awaitingMediator: 0,
    failuresLast24h: 0,
    oldestQueuedAt: null,
    nextRetryAt: null,
    ...overrides,
  });

  it("a quiet platform — his first drawing, word for word, and the stopped row at zero: *nothing stopped*, no link", () => {
    expect(queueCard(queue(), NOW)).toEqual([
      { label: "queued", number: "0", amber: false, says: "waiting for the gateway", link: null },
      { label: "running", number: "0", amber: false, says: "being processed now", link: null },
      { label: "failed", number: "0", amber: false, says: "will be retried automatically", link: null },
      { label: "stopped", number: "0", amber: false, says: "nothing stopped", link: null },
      { label: "awaiting a mediator", number: "0", amber: false, says: "the gateway is waiting for a person's decision", link: null },
      { label: "oldest queued", number: "—", amber: false, says: "nothing queued", link: null },
      { label: "failures, last 24 h", number: "0", amber: false, says: "jobs that failed at least once, retried or not", link: null },
    ]);
  });

  it("a busy morning with one thing wrong — his second drawing: the failing row amber with its next retry; the oldest queued's age and clock; the failures' link to exactly their list (addendum 1, G)", () => {
    const card = queueCard(
      queue({
        queued: 7,
        running: 1,
        failed: 2,
        awaitingMediator: 1,
        failuresLast24h: 3,
        oldestQueuedAt: new Date(NOW.getTime() - 192_000),
        nextRetryAt: new Date(NOW.getTime() + 290_000),
      }),
      NOW,
    );
    expect(card).toEqual([
      { label: "queued", number: "7", amber: false, says: "waiting for the gateway", link: null },
      { label: "running", number: "1", amber: false, says: "being processed now", link: null },
      { label: "failed", number: "2", amber: true, says: "will be retried automatically — next in 4 min 50 s", link: null },
      { label: "stopped", number: "0", amber: false, says: "nothing stopped", link: null },
      { label: "awaiting a mediator", number: "1", amber: false, says: "the gateway is waiting for a person's decision", link: null },
      { label: "oldest queued", number: "—", amber: false, says: "3 min 12 s ago, at 3 Nov 2026, 14:41:08 UTC", link: null },
      {
        label: "failures, last 24 h",
        number: "3",
        amber: false,
        says: "jobs that failed at least once, retried or not",
        link: { text: "see the jobs", href: "/console/jobs?failures=24h" },
      },
    ]);
  });

  it("the soonest retry already passed and not yet re-queued: `— next due now` (addendum 1, H)", () => {
    const failed = queueCard(queue({ failed: 1, nextRetryAt: new Date(NOW.getTime() - 5_000) }), NOW).find((row) => row.label === "failed");
    expect(failed).toEqual({ label: "failed", number: "1", amber: true, says: "will be retried automatically — next due now", link: null });
    // At the very second, due now.
    expect(queueCard(queue({ failed: 1, nextRetryAt: NOW }), NOW).find((row) => row.label === "failed")?.says).toBe("will be retried automatically — next due now");
    // Less than a second away is due now too — never `next in 0 s` (the review); a whole second away is a second.
    expect(queueCard(queue({ failed: 1, nextRetryAt: new Date(NOW.getTime() + 400) }), NOW).find((row) => row.label === "failed")?.says).toBe(
      "will be retried automatically — next due now",
    );
    expect(queueCard(queue({ failed: 1, nextRetryAt: new Date(NOW.getTime() + 1_000) }), NOW).find((row) => row.label === "failed")?.says).toBe(
      "will be retried automatically — next in 1 s",
    );
  });

  it("addendum 3, A: his database — the failed row R1b's, word for word, never a stopped job's; STOPPED a row of its own beneath it, amber, the way to exactly their list; with a retry failing too, each said in its own row", () => {
    const his = queueCard(queue({ stopped: 1 }), NOW);
    expect(his.slice(2, 4)).toEqual([
      { label: "failed", number: "0", amber: false, says: "will be retried automatically", link: null },
      {
        label: "stopped",
        number: "1",
        amber: true,
        says: "failed and will not be retried — needs a person",
        link: { text: "see the jobs", href: "/console/jobs?view=jobs&state=stopped" },
      },
    ]);
    const both = queueCard(queue({ stopped: 2, failed: 1, nextRetryAt: new Date(NOW.getTime() + 290_000) }), NOW);
    expect(both.slice(2, 4).map((row) => [row.label, row.number, row.amber, row.says])).toEqual([
      ["failed", "1", true, "will be retried automatically — next in 4 min 50 s"],
      ["stopped", "2", true, "failed and will not be retried — needs a person"],
    ]);
    // A FAILED ROW KNOWS NOTHING OF THE STOPPED: no aside, no clause, no link — the card row has no such field.
    expect(Object.keys(both[2] ?? {}).sort()).toEqual(["amber", "label", "link", "number", "says"]);
  });

  it("its words, by name", () => {
    expect(QUEUE_WORDS).toEqual({
      queued: "queued",
      queuedSays: "waiting for the gateway",
      running: "running",
      runningSays: "being processed now",
      failed: "failed",
      failedSays: "will be retried automatically",
      stopped: "stopped",
      stoppedSays: "failed and will not be retried — needs a person",
      nothingStopped: "nothing stopped",
      awaiting: "awaiting a mediator",
      awaitingSays: "the gateway is waiting for a person's decision",
      oldest: "oldest queued",
      nothingQueued: "nothing queued",
      failures: "failures, last 24 h",
      failuresSays: "jobs that failed at least once, retried or not",
      seeTheJobs: "see the jobs",
    });
  });
});

/** An operator row as the console reads it — the fields the words take. */
const operatorRow = (overrides: Partial<OperatorRow> = {}): OperatorRow => ({
  tenantId: "c0b1a0e0-0001-4000-8000-000000000001",
  name: "Cinecity Capital Ltd",
  slug: "cinecity",
  createdAt: new Date("2026-11-03T21:02:17.000Z"),
  owners: [{ name: null, email: "owner@cinecity.demo" }],
  created: { kind: "console", by: { name: null, email: "ops@fiamora.demo" } },
  assets: 0,
  onChain: 0,
  marketplaces: 0,
  people: 1,
  openJobs: 0,
  ...overrides,
});

describe("R1b — who created an operator, four ways, by the event's payload (stop 4; addendum 1, K, M)", () => {
  const OPS = { name: null, email: "ops@fiamora.demo" };
  const SAM = { name: "Sam F.", email: "sam@fiamora.demo" };
  const TOM = { name: "Tom R.", email: "tom@halford.demo" };

  it("createdBy — the console's `by ⟨actor⟩`; sign-in's `by its owner, at sign-in` or `by ⟨actor⟩, at sign-in`; none, `before the console`", () => {
    expect(createdBy({ kind: "console", by: OPS })).toBe("by ops@fiamora.demo");
    expect(createdBy({ kind: "console", by: SAM })).toBe("by Sam F.");
    expect(createdBy({ kind: "sign-in", by: TOM, byOwner: true })).toBe("by its owner, at sign-in");
    expect(createdBy({ kind: "sign-in", by: TOM, byOwner: false })).toBe("by Tom R., at sign-in");
    expect(createdBy({ kind: "none" })).toBe("before the console");
    // An actor in no `users` row: said so, never guessed.
    expect(createdBy({ kind: "console", by: null })).toBe("by an unknown person");
    expect(createdBy({ kind: "sign-in", by: null, byOwner: false })).toBe("by an unknown person, at sign-in");
    // R1c (stop 4): through an operator invitation — the issuer its author.
    expect(createdBy({ kind: "invitation", by: SAM })).toBe("by Sam F., through an invitation");
    expect(createdBy({ kind: "invitation", by: null })).toBe("by an unknown person, through an invitation");
    expect(CREATED_WORDS).toEqual({
      beforeConsole: "before the console",
      byItsOwner: "by its owner, at sign-in",
      atSignIn: "at sign-in",
      throughInvitation: "through an invitation",
      unknown: "an unknown person",
    });
  });

  it("createdByForFile — the CSV's four forms: the address, `its owner, at sign-in`, `⟨address⟩, at sign-in`, `before the console` (addendum 1, M)", () => {
    expect(createdByForFile({ kind: "console", by: SAM })).toBe("sam@fiamora.demo");
    expect(createdByForFile({ kind: "sign-in", by: TOM, byOwner: true })).toBe("its owner, at sign-in");
    expect(createdByForFile({ kind: "sign-in", by: TOM, byOwner: false })).toBe("tom@halford.demo, at sign-in");
    expect(createdByForFile({ kind: "none" })).toBe("before the console");
  });

  it("createdCell — the register's: the clock on one line, never wrapped, who beneath it; `before the console` alone where there is no event (addendum 1, L: no seconds in a register; the founder at the walk)", () => {
    expect(createdCell(operatorRow())).toEqual({ lines: ["3 Nov 2026, 21:02 UTC"], beneath: ["by ops@fiamora.demo"], oneLine: true });
    expect(createdCell(operatorRow({ created: { kind: "sign-in", by: TOM, byOwner: true } }))).toEqual({
      lines: ["3 Nov 2026, 21:02 UTC"],
      beneath: ["by its owner, at sign-in"],
      oneLine: true,
    });
    expect(createdCell(operatorRow({ created: { kind: "none" } }))).toEqual({ lines: [], beneath: ["before the console"] });
  });

  it("subjectCell — the name a person knows over what it is (R1c, stop 1 (a); console chore 1, addendum 3, C): an asset's name over *asset*; else the word and first eight over the word", () => {
    const id = "4835d184-0000-4000-8000-000000000001";
    expect(subjectCell({ kind: "asset", id, name: "Riverside Loan Notes" })).toEqual({ text: "Riverside Loan Notes", beneath: "asset" });
    expect(subjectCell({ kind: "asset", id, name: null })).toEqual({ text: "asset 4835d184…", beneath: "asset" });
    expect(subjectCell({ kind: "settlement", id, assetName: null })).toEqual({ text: "settlement 4835d184…", beneath: "settlement" });
    // ADDENDUM 3, D (0067): a settlement by the asset it names, its word and first eight beneath.
    expect(subjectCell({ kind: "settlement", id, assetName: "Riverside Loan Notes" })).toEqual({ text: "Riverside Loan Notes", beneath: "settlement 4835d184…" });
    expect(subjectCell({ kind: "order", id })).toEqual({ text: "order 4835d184…", beneath: "order" });
    expect(subjectCell({ kind: "participation", id })).toEqual({ text: "participation 4835d184…", beneath: "participation" });
  });

  it("jobsOnSettlements — the awaiting heading's two numbers (R1c, stop 1 (d))", () => {
    expect(jobsOnSettlements(3, 2)).toBe("3 jobs on 2 settlements");
    expect(jobsOnSettlements(2, 1)).toBe("2 jobs on 1 settlement");
  });

  it("shortReference — a job's reference, its first eight and `…`; a mediation's settlement:verdict, each half's first eight (the founder at the walk)", () => {
    const settlement = "4835d184-0e5b-4c1d-9a51-2f7e0c6b8d10";
    const verdict = "9b1e77a0-3c2d-4e8f-a6b5-0d1c2e3f4a5b";
    expect(shortReference("mediate", `${settlement}:${verdict}`)).toBe("4835d184…:9b1e77a0…");
    expect(shortReference("settle", settlement)).toBe("4835d184…");
    // Only a mediation is cut in halves: a revert's `⟨settlement⟩:sender` is cut once, like any reference.
    expect(shortReference("revert", `${settlement}:sender`)).toBe("4835d184…");
    // Eight or fewer is the reference whole — no ellipsis where nothing was cut; a mediation without its colon, once.
    expect(shortReference("tokenize", "abcd1234")).toBe("abcd1234");
    expect(shortReference("mediate", "abcd1234ef")).toBe("abcd1234…");
  });

  it("tokenisationWords — the chain row's burst_state in the founder's words; not started where there is no row, and at pending", () => {
    expect(["complete", "registering", "creating", "minting", "failed", "pending"].map(tokenisationWords)).toEqual([
      "complete",
      "registering",
      "creating accounts",
      "minting",
      "failed",
      "not started",
    ]);
    expect(tokenisationWords(null)).toBe("not started");
    // A name the prototype lends is not a state.
    expect(tokenisationWords("constructor")).toBe("constructor");
  });

  it("lastCreatedWords — the platform card's last row: `⟨name⟩ · ⟨by-line⟩ · ⟨the clock with seconds⟩`; none yet where there is none", () => {
    expect(lastCreatedWords(operatorRow())).toBe("Cinecity Capital Ltd · by ops@fiamora.demo · 3 Nov 2026, 21:02:17 UTC");
    expect(lastCreatedWords(operatorRow({ name: "Recovery — asset 36", created: { kind: "none" } }))).toBe(
      "Recovery — asset 36 · before the console · 3 Nov 2026, 21:02:17 UTC",
    );
    expect(lastCreatedWords(null)).toBe("none yet");
  });
});

describe("R1b — the platform card's six rows (stop 3; addendum 1, I)", () => {
  const home = (overrides: Partial<ConsoleHome> = {}): ConsoleHome => ({
    operators: 13,
    operatorsOnChain: 4,
    assets: 6,
    onChain: 5,
    marketplaces: 4,
    people: 14,
    platformSeats: 1,
    lastCreated: operatorRow(),
    ...overrides,
  });

  it("his drawing after Cinecity Capital was created — word for word, no Seats link (ruling 2: R1c's page)", () => {
    expect(platformCard(home())).toEqual([
      { label: "operators", number: "13", amber: false, says: "4 with something on chain", link: null },
      { label: "assets", number: "6", amber: false, says: "5 on chain", link: null },
      { label: "marketplaces", number: "4", amber: false, says: "", link: null },
      { label: "people", number: "14", amber: false, says: "holding a membership or a seat at an operator", link: null },
      { label: "platform seats", number: "1", amber: false, says: "live", link: null },
      { label: "last operator created", number: "—", amber: false, says: "Cinecity Capital Ltd · by ops@fiamora.demo · 3 Nov 2026, 21:02:17 UTC", link: null },
    ]);
  });

  it("an empty platform: every count zero, the last created none yet; figures grouped by num", () => {
    const empty = platformCard(home({ operators: 0, operatorsOnChain: 0, assets: 0, onChain: 0, marketplaces: 0, people: 0, platformSeats: 1, lastCreated: null }));
    expect(empty.map((row) => [row.label, row.number, row.says])).toEqual([
      ["operators", "0", "0 with something on chain"],
      ["assets", "0", "0 on chain"],
      ["marketplaces", "0", ""],
      ["people", "0", "holding a membership or a seat at an operator"],
      ["platform seats", "1", "live"],
      ["last operator created", "—", "none yet"],
    ]);
    expect(platformCard(home({ operators: 1_250, people: 12_000 }))[0]?.number).toBe("1,250");
  });

  it("its words, by name", () => {
    expect(PLATFORM_WORDS).toEqual({
      operators: "operators",
      assets: "assets",
      marketplaces: "marketplaces",
      people: "people",
      peopleSays: "holding a membership or a seat at an operator",
      platformSeats: "platform seats",
      live: "live",
      lastCreated: "last operator created",
      noneYet: "none yet",
    });
  });
});

describe("R1b — the register's, an operator's page's and the jobs page's words, by name (stops 4–7)", () => {
  it("the Operators register — its columns (Created, never Made), its controls, its filters as drawn", () => {
    expect(OPERATOR_COLUMNS).toEqual(["Operator", "Owner", "Created", "Assets", "On chain", "Marketplaces", "People", "Jobs"]);
    expect(OPERATOR_COLUMNS, "the founder's rule: a record's clock column is Created").not.toContain("Made");
    expect(REGISTER_WORDS).toEqual({
      search: "Search",
      searchPlaceholder: "search by name, slug or owner",
      show: "Show:",
      filters: { all: "all", "with-people": "with people", "with-assets": "with assets", "without-owner": "without an owner" },
      noOwner: "no owner",
      csv: "CSV",
      earlier: "earlier",
      later: "later",
      pageOf: "a page of",
    });
  });

  it("an operator's page — its keys, its four sections, the Issuer beside the asset (R1c), the chain half in three columns (the founder at the walk)", () => {
    expect(OPERATOR_PAGE_WORDS).toEqual({
      keys: { name: "name", slug: "slug", created: "created", owners: "owner", people: "people", openJobs: "open jobs" },
      assets: "Assets",
      marketplaces: "Marketplaces",
      people: "People",
      jobs: "Jobs",
      assetColumns: ["Asset", "Issuer", "Supply", "Currency", "Chain id", "Code", "Tokenisation"],
      marketplaceColumns: ["Marketplace", "Slug"],
      peopleColumns: ["Person", "Membership", "Seats"],
      tokenisation: {
        pending: "not started",
        registering: "registering",
        creating: "creating accounts",
        minting: "minting",
        complete: "complete",
        failed: "failed",
      },
      notStarted: "not started",
      noAssets: "No assets.",
      noMarketplaces: "No marketplaces.",
      noPeople: "No people.",
      noJobs: "No jobs.",
      noneOpen: "none open",
      open: "open",
      noOperator: "No operator has that address.",
    });
  });

  it("the jobs page (console chore 1; addendum 3) — its three views, its standing links' longer words, a state in one word, its three tables' columns, its three rows' words and its empty page", () => {
    expect(JOBS_WORDS).toEqual({
      title: "Jobs",
      state: "State:",
      kind: "Kind:",
      operator: "Operator:",
      everyKind: "every kind",
      everyOperator: "every operator",
      filter: "Filter",
      show: "Show:",
      views: { attention: "needs attention", subjects: "every subject", jobs: "every job" },
      standings: {
        queued: "queued",
        running: "running",
        failed: "failed, a retry scheduled",
        awaiting: "awaiting a mediator",
        done: "done",
        retired: "retired",
        retried: "retried",
      },
      stoppedLink: "stopped",
      // CHAIN CHORE 5: a stopped job a platform seat retired, or retried as a new row — one word each, never amber.
      stateWords: { queued: "queued", running: "running", failed: "failing", stopped: "stopped", awaiting: "waiting", decided: "decided", done: "done", retired: "retired", retried: "retried" },
      kinds: {
        tokenize: "tokenise",
        provision_investor_account: "investor account",
        settle: "settle",
        affirm: "affirm",
        mediate: "mediate",
        claim: "claim",
        counter_update: "counter update",
        revert: "revert",
        ingest: "ingest",
      },
      failures24h: "failures, last 24 h",
      columns: ["Operator", "Kind", "Subject", "State", "Last attempt", "Created"],
      subjectColumns: ["Subject", "Operator", "Chain", "State", "Last"],
      stepColumns: ["Step", "State", "Created", "Last attempt"],
      after: "after",
      attempts: "attempts",
      neverAttempted: "never attempted",
      since: "since",
      decidedMark: "— decided",
      subjectKinds: { settlement: "settlement", asset: "asset", order: "order", participation: "participation" },
      rows: { person: "needs a person", moving: "moving", done: "done" },
      nothingWaiting: "nothing is waiting on anyone",
      // CHAIN CHORE 5 (C-1): the act is the console's now, offered in the words — never *at the gateway*.
      givenUp: "the gateway has given up on it",
      mediatorDecides: "mediator to decide the case on their Desk",
      itsOperator: "its operator",
      retrying: "the gateway is retrying, the next at",
      keepsFailing: "if it keeps failing, open the subject for its error",
      retryWasDue: "a retry was due at",
      notPickedUp: "and the gateway has not picked it up",
      waitingForAMediator: "waiting for a mediator",
      nothingMoving: "nothing queued, running or failing",
      noneDone: "no job is done yet",
      everySubject: "← every subject",
      subject: "Subject:",
      search: "Search",
      searchPlaceholder: "search a subject or an asset",
      none: "No jobs.",
      nothingNeedsAttention: "Nothing needs attention.",
      earlier: "earlier",
      later: "later",
    });
  });

  it("chain chore 5 (stop 4) — a stopped job's two acts: the words that offer them, the two act pages, a retired or retried step's line, the banners", () => {
    expect(JOB_ACT_WORDS).toEqual({
      retry: "Retry",
      retire: "Retire",
      eachOffers: "each offers Retry or Retire on its page",
      retiredBy: "retired by",
      retriedBy: "retried by",
      newAttemptBelow: "the new attempt is below",
      // R2a (stop 6): WORD FOR WORD THE ORDER'S, the opening phrase bold.
      retryPage: {
        title: "Retry",
        lead: {
          strong: "This runs the job again from the start",
          rest: ", with a fresh count of attempts. The stopped job stays in the record, shown as retried. If the cause of the failure has not been fixed, the new attempt will stop in the same way — use Retire instead.",
        },
        reasonHint: "at least ten characters — why the job runs again",
        submit: "Retry",
      },
      retirePage: {
        title: "Retire",
        lead: {
          strong: "This sets the job aside for good.",
          rest: " The gateway will not run it again; the console shows it as retired and counts it with the finished jobs. Nothing changes on the chain — whatever this job was going to do there will not happen now, and what the chain already holds stays as it is. If the cause of the failure has been fixed, use Retry instead.",
        },
        reasonHint: "at least ten characters — why the job is set aside for good",
        submit: "Retire",
      },
      reason: "Reason",
      cancel: "Cancel",
      stoppedOn: "stopped on",
      notStopped: "This job is not stopped.",
      backToJobs: "← the jobs",
      retriedBanner: "Job retried —",
      newAttemptQueued: "the new attempt is queued.",
      retiredBanner: "Job retired —",
    });
  });

  /**
   * CONSOLE CHORE 1, STOP 3 — THE KINDS IN WORDS, HELD TO THE TABLE BOTH WAYS
   * (rule 15): the words' keys against `CHAIN_JOB_KINDS`, the schema's own enum
   * — the live list, never a second one typed here. A kind the table gains with
   * no words, or words for a kind it never declared, is red.
   */
  it("console chore 1 (stop 3): every kind the table declares has its words, and no words name a kind it does not — counter_update reads counter update, provision_investor_account investor account, tokenize tokenise", () => {
    expect(Object.keys(JOBS_WORDS.kinds).sort()).toEqual([...CHAIN_JOB_KINDS].sort());
    expect(jobKindWords("counter_update")).toBe("counter update");
    expect(jobKindWords("provision_investor_account")).toBe("investor account");
    expect(jobKindWords("tokenize")).toBe("tokenise");
    // A word the table never declared reads as it is — never a blank cell, never a borrowed word.
    expect(jobKindWords("not_a_kind")).toBe("not_a_kind");
    expect(jobKindWords("toString")).toBe("toString");
  });
});


/**
 * SPEC-0005 R2b, STOP 3 — THE AGENT'S WORDS, FROM THE ROW, NEVER RECOMPUTED: wherever a person's name stands the agent's
 * stands in its place, *the agent rules-mirror v1* — the case card's decision line, the queue's and the Settlements
 * tab's last cell, the coverage row (above), the report (policy-report.test.tsx) — and with no seat behind it, no
 * *(mediator)*; its note is the rules' codes, in brackets. A party reads who and never why, as for a person. And R2a's
 * walk's first words item: the issuer's pin wherever the offering's requirement is among the row's causes.
 */
describe("R2b — the agent's words, from the row (stop 3)", () => {
  const AGENT_BY = "the agent rules-mirror v1";
  const agentDecision = (over: Partial<CaseDecision> = {}): CaseDecision =>
    decided8({ by: AGENT_BY, byAgent: true, reasonCode: "DECISION_RULES_ALLOWED", note: null, ...over });
  const decisionLine = (decision: CaseDecision) =>
    decisionCardRows(caseFile({ personDecision: decision, act: { kind: "closed", refusal: "decided" } })).find((row) => row.key === "decision")?.lines[0];

  it("the case card's decision line: the agent named, no seat's role — and refused, the rules' codes in brackets; a person's line keeps both (rule 20)", () => {
    expect(decisionLine(agentDecision())).toBe(
      "affirmed by the agent rules-mirror v1 · the rules allowed at settlement time · 7 Oct 2026, 10:45 UTC · verdict dc8a0000-0004-4000-8000-000000000001",
    );
    expect(
      decisionLine(agentDecision({ act: "refuse", reasonCode: "DECISION_RULES_REFUSED", note: "SUBJECT_NOT_VERIFIED", money: { state: "posted", reference: "order.refused:x" } })),
    ).toBe(
      "refused by the agent rules-mirror v1 · the rules refused at settlement time (SUBJECT_NOT_VERIFIED) · 7 Oct 2026, 10:45 UTC · verdict dc8a0000-0004-4000-8000-000000000001",
    );
    // THE PAIR THAT DIVERGES MOST: a person's line — the same shape — keeps *(mediator)* and quotes its note.
    expect(decisionLine(decided8())).toBe(
      'affirmed by Priya S. (mediator) · reviewed — no concern · "checked against the register" · 7 Oct 2026, 10:45 UTC · verdict dc8a0000-0004-4000-8000-000000000001',
    );
  });

  it("the queue's and the Settlements tab's last cell: decided by the agent, its reason's words — and to a party, the agent and no grounds", () => {
    expect(holderWords({ kind: "decided", act: "affirm", by: AGENT_BY, byAgent: true, reasonCode: "DECISION_RULES_ALLOWED" })).toBe(
      "decided: affirmed by the agent rules-mirror v1 · the rules allowed at settlement time",
    );
    expect(holderWords({ kind: "decided", act: "refuse", by: AGENT_BY, byAgent: true, reasonCode: "DECISION_RULES_REFUSED" })).toBe(
      "decided: refused by the agent rules-mirror v1 · the rules refused at settlement time",
    );
    expect(holderWords({ kind: "decided", act: "affirm", by: AGENT_BY, byAgent: true, reasonCode: null })).toBe(
      "decided: affirmed by the agent rules-mirror v1 — the grounds are not shown to a party",
    );
  });

  it("R2a's walk (i): the issuer's pin on a FLOOR-referred case at level 2 — wherever the offering is among the row's causes — and never where it is not", () => {
    const pin = { by: "Martin H.", at: utc(2026, 11, 8, 18, 5) };
    const referral = (grounds: ReferralRecord["grounds"], setting: ReferralRecord["setting"] = "grounds") =>
      caseCardRows(
        caseFile({
          referral: {
            kind: "referred",
            offering: "Riverside Loan Notes — Series C",
            requirement: { kind: "required", reason: "the issuer reviews every subscription", pin },
            record: { setting, grounds, version: 2, threshold: 50n, sample: null, exponent: 0 },
          },
        }),
      ).find((row) => row.key === CASE_PAGE_WORDS.keys.referral)?.lines[0];
    const pinned = "— pinned at publication by Martin H. (issuer), 8 Nov 2026, 18:05 UTC";
    expect(referral(["offering", "threshold"]), "the floor at level 2").toContain(pinned);
    expect(referral(["offering"], "agent"), "the floor at level 3").toContain(pinned);
    expect(referral(["offering"], "offering"), "level 1, as before").toContain(pinned);
    // THE DECOY: the same offering's pin, the case referred by a condition alone — no pin, the offering did not refer it.
    expect(referral(["threshold"]), "a condition alone").not.toContain("pinned at publication");
  });
});
