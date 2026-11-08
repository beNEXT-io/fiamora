/**
 * SPEC-0005 C2 — THE MEDIATE TAB, RENDERED; DESK CHORE 8a — THE QUEUE A TABLE,
 * THE CASE A PAGE OF ITS OWN (the brief §3.1, §4.2; the order §2, §6; addendum
 * 1, A1); DESK CHORE 8c — THE ONE SETTLEMENTS TAB (`?tab=settlements`; the brief
 * §3.1–§3.2; the order §0.3, §0.4, §3; addendum 1, A1, A2). Moved here from
 * `mediate-tab.test.tsx` with the tab it renders: the Mediate tab's table is the
 * asset's one Settlements tab, and the operator's two tables are retired.
 *
 * `modules/platform/__tests__/mediation.test.ts` pins the queue's data. This
 * renders the page that shows it, against rows planted for it, and reads its
 * markup (RENDERED, NOT MAPPED — rule 15):
 *
 *   (b) the tab is ONE CARD titled *Settlements* — its aside the order, the
 *       expired holds and the open exceptions, muted while none is open; the
 *       lead for its three readers beneath its head (ruling 6.7); and a TABLE
 *       of seven columns (Raised · Settlement · Tokens · Amount · Verdict ·
 *       Status · Age), one row per settlement, the Settlement cell a link to the
 *       case's own page — for THE THREE READERS: the operator's owner or an
 *       admin, the mediator seat, the auditor seat (§0.3; ruling 6.1); a GHOST
 *       (`owner, mediator or auditor`) for anyone else, whose page carries no
 *       row of it, by address or not;
 *   (d) a reader of asset X sees no row of asset Y, on the page as in the read;
 *   (e) the rows are oldest first, nothing hidden;
 *   (g) R-11 (SPEC-0005 C3) — a case born under the order's INVEST reads so in
 *       its Verdict cell;
 *   (h) A1, on W1's desk: amber on the referred case nobody has decided and on
 *       a hold that expired — which leads the table — for a reader who MEDIATES
 *       and is no party, and nowhere else: not on a decided row, a held one,
 *       the engine's, never on a party's own row, and never for a reader
 *       without the mediator seat (desk chore 8c, addendum 1, A1); the aside
 *       amber where the asset's audit holds an open exception;
 *   (s) the STRANGER'S ROW by its reader (§0.4; addendum 1, A2): a settlement
 *       raised by others with no verdict of ours, amber for the operator — his
 *       to judge — and plain for a mediator or an auditor;
 *   (i) the empty card; and `?case=` retired — the tab opens no case,
 *       whatever the address asks: the case is a page of its own.
 *
 * NO FORM, NO BUTTON on the tab (rule 2), swept. CODES, NOT THE INVESTOR'S
 * WORDS: the investor page's own `SETTLEMENT_WORDS` are read from its source
 * (rule 30) and none of them appears here.
 *
 * TWO THINGS ARE STOOD IN FOR, as in the asset page's test: the session and
 * `next/navigation`. `@/modules/platform`, `@/modules/chain` and the database
 * are the real ones. THE AGES ARE THE PAGE'S OWN CLOCK against rows planted
 * ten hours before the file loads, so each reads a whole number of hours with
 * an hour to spare.
 *
 * COMMITTED RED (desk chore 8c commit 1): the tab is still the Mediate tab and
 * the Settlements tab the operator's two tables; commit 3 makes them one and
 * edits nothing here.
 *
 * This file's own namespaces (rule 27): ids and key bytes `c2a5e002-…` and
 * `c2a5e003-…`, slugs `c2-med-page-…` and `c2-med-desk-…`, addresses
 * `…@c2-med-page.invalid` and `…@c2-med-desk.invalid`, chain codes `C2MEDT…`
 * and `C2MEDD…`, names `C2 Tab …` and `C2 Desk …` — kept with the file it moved.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Pool } from "pg";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ownerPool } from "@/db/__tests__/helpers";
import type { CaseFile, CaseVerdict } from "@/modules/platform";
import { UNDER_GATE } from "@/test/gate";
import { type HeldCursor, holdCursor } from "@/test/interpreter-cursor";
import { cardOf as card, tableOf } from "@/test/markup";
import { code, SRC } from "@/test/source-scan";
import { mediationWorld, plantDeskWorld, plantMediationWorld, sweepDeskWorld, sweepMediationWorld } from "@/test/mediation-world";
import { caseCardRows, day, decisionCardRows, hhmm } from "../_components/words";

const who = vi.hoisted(() => ({ userId: null as string | null, email: "" }));

vi.mock("@/auth", () => ({
  getSession: async () =>
    who.userId === null
      ? null
      : { userId: who.userId, subject: "settlements-tab", email: who.email, issuer: "urn:fiamora:test", absoluteExpiry: 0, issuedAt: 0 },
}));

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  redirect: (to: string) => {
    throw new Error(`NEXT_REDIRECT ${to}`);
  },
}));

// W3: the owner's page reads the seat-link cookie (Ade owns ABC, and opens C below); there is none here.
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, set: () => {} }),
}));

import AssetPage from "../[slug]/assets/[assetId]/page";

/** C2'S WORLD, as C2 pinned it: A, B and ABC's C, and C3's D, E and F — no W1 desk, and no membership at Halford. */
const W = mediationWorld(
  { prefix: "c2a5e002", slug: "c2-med-page", domain: "c2-med-page.invalid", code: "C2MEDT", name: "C2 Tab" },
  Date.now() - 10 * 3_600_000,
);
const S = W.settlements;
type Person = keyof typeof W.people;

/** THE CARD'S OWN WORDS (the drawing; §3.1; ruling 6.7) — spelled here, the contract. */
const TITLE = "Settlements";
const ASIDE = (open: string) => `oldest first · a case whose hold expired comes back to the top · open exceptions: ${open}`;
const LEAD =
  "A case referred to a person is theirs to affirm, refuse or hold from its page; a settlement raised by others awaits the operator's verdict there; the rest are the engine's.";
const COLUMNS = ["Raised", "Settlement", "Tokens", "Amount", "Verdict", "Status", "Age"];
const EMPTY = "No settlements in this asset yet.";
const GHOST = "Settlements · owner, mediator or auditor";
const AMBER = "text-amber-800";
/** A STRANGER'S SETTLEMENT AWAITING OUR VERDICT, by its reader (§0.4): the operator's to judge — amber for him alone. */
const STRANGER_OPERATOR = "raised by others — awaiting your verdict";
const STRANGER_OTHERS = "raised by others — awaiting the operator's verdict";

/** The case's own page — spelled here, the contract, never computed by the paths under test. */
const caseAt = (slug: string, assetId: string, settlementId: string) => `/o/${slug}/assets/${assetId}/cases/${settlementId}`;

/** Each settlement's row, as the table prints it to a mediator: Raised · Settlement · Tokens · Amount · Verdict · Status · Age. */
const ROW = {
  sA1: [day(S.sA1.createdAt), "issuance → Tom T.", "100", "£150.00", "not yet judged at settlement time — before W1", "pending", "4 h"],
  sB2: [day(S.sB2.createdAt), "external · from Tom T. to someone not on your books", "25", "—", "refused · UNKNOWN_COUNTERPARTY", "rejected", "9 h"],
  sB5: [day(S.sB5.createdAt), "external · from Tom T. to someone not on your books", "3", "—", "refused · UNKNOWN_COUNTERPARTY", "reverted", "8 h"],
  sB1: [day(S.sB1.createdAt), `issuance → ${W.people.ivy.email}`, "40", "£100.00", "allowed at settlement time — before W1", "settled", "7 h"],
  sB3: [day(S.sB3.createdAt), "external · from Tom T. to someone not on your books", "7", "—", "refused · UNKNOWN_COUNTERPARTY", "pending", "6 h"],
  sB4: [day(S.sB4.createdAt), "external · parties not yet read back", "—", "—", STRANGER_OTHERS, "pending", "5 h"],
  sC1: [day(S.sC1.createdAt), "external · from someone not on your books to someone not on your books", "9", "—", STRANGER_OTHERS, "pending", "9 h"],
  // C3, R-11: born under the order's INVEST, and judged at settlement time — on E, where Martin mediates.
  sE8: [day(S.sE8.createdAt), "issuance → Tom T.", "9", "£18.00", "allowed at order time (level 1)", "pending", "5 h"],
  sE3: [day(S.sE3.createdAt), "issuance → Tom T.", "12", "£24.00", "allowed at settlement time — before W1", "settled", "7 h"],
} as const;

let owner: Pool;

async function open(person: Person, slug: string, assetId: string, query: Record<string, string> = {}): Promise<string> {
  who.userId = W.people[person].id;
  who.email = W.people[person].email;
  return renderToStaticMarkup(await AssetPage({ params: Promise.resolve({ slug, assetId }), searchParams: Promise.resolve(query) }));
}

const words = (html: string) =>
  html
    .replace(/<[^>]+>/g, "\n")
    // AS A READER SEES IT: React escapes an apostrophe in text as `&#x27;` (and `&`, `"`).
    .replaceAll("&#x27;", "'")
    .replaceAll("&quot;", '"')
    .replaceAll("&amp;", "&")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

/** The tab's one card: the section the Card component draws, labelled by its title. */
const cardOf = (html: string) => card(html, TITLE);

/** The card's head — its title, and the aside beside it: everything before the card's first paragraph, the lead. */
function headOf(card: string): { said: string[]; amber: boolean } {
  const cut = card.indexOf("<p");
  const head = cut >= 0 ? card.slice(0, cut) : card;
  return { said: words(head), amber: head.includes(AMBER) };
}

/** A row's Verdict cell, and whether it is amber. */
const verdictOf = (row: { cells: string[]; html: string }) => {
  const cell = row.html.match(/<td\b[^>]*>([\s\S]*?)<\/td>/g)?.[4] ?? "";
  return { text: row.cells[4], amber: cell.includes(AMBER) };
};

/** The investor page's own words for the four states — read from its source, never retyped (rule 30). */
async function investorWords(): Promise<string[]> {
  const src = code(await readFile(path.join(SRC, "app", "m", "[slug]", "invest", "page.tsx"), "utf8"));
  const block = src.match(/const SETTLEMENT_WORDS: Record<SettlementState, string> = \{([\s\S]*?)\};/);
  expect(block, "the investor page must hold SETTLEMENT_WORDS").not.toBeNull();
  const said = [...block![1]!.matchAll(/:\s*"([^"]+)"/g)].map((m) => m[1]!);
  expect(said.length, "a sweep over nothing agrees with everything").toBe(4);
  return said;
}

describe("/o/[slug]/assets/[assetId] — the Settlements tab: one card, a table of the asset's settlements for its three readers, each case a page of its own (SPEC-0005 C2; desk chores 8a, 8c)", () => {
  beforeAll(async () => {
    owner = ownerPool();
    await plantMediationWorld(owner, W);
    // THE EMPTY CARD'S MEDIATOR: G holds no settlement, and nobody mediates it — Martin does, for this file (swept with the tenant).
    await owner.query(`insert into seats (tenant_id, asset_id, user_id, role, granted_by) values ($1, $2, $3, 'mediator', $3)`, [
      W.tenants.halford.id,
      W.assets.g.id,
      W.people.martin.id,
    ]);
  });

  afterAll(async () => {
    try {
      const left = await sweepMediationWorld(owner, W);
      expect(left, "this file leaves nothing behind, counted by its marks").toEqual({
        tenants: 0, users: 0, chain_assets: 0, settlements: 0, investor_accounts: 0, issuer_accounts: 0, verdicts: 0, orders: 0, holdings: 0, jobs: 0,
      });
    } finally {
      await owner.end();
    }
  });

  it("(b) the mediator's card — Settlements, its aside muted while no exception is open, the lead, seven columns, and one row per settlement whose Settlement cell is a link to its case", async () => {
    const slug = W.tenants.halford.slug;
    const html = await open("martin", slug, W.assets.a.id, { tab: "settlements" });
    expect(html).toMatch(/<a [^>]*aria-current="page"[^>]*>Settlements<\/a>/);
    const card = cardOf(html);
    expect(card, "the tab is one card").not.toBe("");
    // A's world carries no on-chain id, so nothing is audited on it: none open, and the aside is muted.
    const head = headOf(card);
    expect(head.said).toEqual([TITLE, ASIDE("none")]);
    expect(head.amber, "silent in the normal state").toBe(false);
    expect(words(card)).toContain(LEAD);
    const table = tableOf(card);
    expect(table?.heads).toEqual(COLUMNS);
    expect(table?.rows.map((row) => row.cells)).toEqual([[...ROW.sA1]]);
    // THE CASE ONE STEP AWAY (rule 1): the Settlement cell, and only it, links to the case's own page.
    expect([...(table?.rows[0]?.html.matchAll(/<a\b[^>]*href="([^"]*)"[^>]*>([^<]*)<\/a>/g) ?? [])].map((m) => [m[1], m[2]])).toEqual([
      [caseAt(slug, W.assets.a.id, S.sA1.id), "issuance → Tom T."],
    ]);
    // The state is a pill — a stored word (rule 5) — and nothing else on the row is one.
    expect(table?.rows[0]?.html.match(/rounded-full/g)?.length).toBe(1);
  });

  it("(e) oldest first, nothing hidden — Priya on B: every state, both kinds, in age order, each row a link to its own case", async () => {
    const slug = W.tenants.halford.slug;
    const table = tableOf(cardOf(await open("priya", slug, W.assets.b.id, { tab: "settlements" })));
    expect(table?.rows.map((row) => row.cells)).toEqual(W.byAgeOnB.map((name) => [...ROW[name]]));
    for (const [i, name] of W.byAgeOnB.entries()) {
      expect(table?.rows[i]?.html, name).toContain(`href="${caseAt(slug, W.assets.b.id, S[name].id)}"`);
    }
  });

  it("(b) the three readers read it — the mediator, the auditor (ruling 6.1), the operator's owner with no seat — and a ghost for anyone else, whose page carries no row of it, asked for by address or not (desk chore 8c, §0.3)", async () => {
    const slug = W.tenants.halford.slug;
    // THE MEDIATOR, THE AUDITOR, THE OWNER: each reads its asset's rows.
    expect(tableOf(cardOf(await open("martin", slug, W.assets.a.id, { tab: "settlements" })))?.rows).toHaveLength(1);
    expect(tableOf(cardOf(await open("priya", slug, W.assets.b.id, { tab: "settlements" })))?.rows).toHaveLength(5);
    // TOM AUDITS A — and placed its one order: his own row, its grounds withheld as a party's are.
    const tom = tableOf(cardOf(await open("tom", slug, W.assets.a.id, { tab: "settlements" })))?.rows ?? [];
    expect(tom.map((row) => row.cells.slice(0, 2))).toEqual([ROW.sA1.slice(0, 2)]);
    // ADE OWNS ABC AND HOLDS NO SEAT ON C: the operator's reader.
    expect(tableOf(cardOf(await open("ade", W.tenants.abc.slug, W.assets.c.id, { tab: "settlements" })))?.rows.map((row) => row.cells.slice(0, 3))).toEqual([
      ROW.sC1.slice(0, 3),
    ]);

    // MARTIN IS B'S ISSUER, and nothing else here — no membership at Halford in C2's world (ruling 6.2).
    const own = W.byAgeOnB.map((name) => S[name]);
    for (const query of [{}, { tab: "settlements" }, { tab: "settlements", case: own[0]!.id }, { tab: "mediate" }, { tab: "settlements", ghosts: "hidden" }] as Record<
      string,
      string
    >[]) {
      const html = await open("martin", slug, W.assets.b.id, query);
      expect(words(html), JSON.stringify(query)).toContain(GHOST);
      expect(html).not.toMatch(/<a [^>]*>Settlements<\/a>/);
      expect(html).not.toContain(LEAD);
      expect(html).not.toContain("a case whose hold expired comes back to the top");
      expect(html).not.toContain("/cases/");
      for (const s of own) {
        expect(html).not.toContain(s.id);
        expect(html).not.toContain(s.ref.slice(2, 12));
      }
    }
  });

  it("(s) the stranger's row by its reader — amber for the operator, his to judge; plain for the mediator, the operator's to judge (desk chore 8c, §0.4)", async () => {
    // ABC's C holds one stranger's settlement awaiting a verdict: Ade owns ABC; Priya mediates C.
    const ade = tableOf(cardOf(await open("ade", W.tenants.abc.slug, W.assets.c.id, { tab: "settlements" })))?.rows ?? [];
    expect(ade.map(verdictOf)).toEqual([{ text: STRANGER_OPERATOR, amber: true }]);
    const priya = tableOf(cardOf(await open("priya", W.tenants.abc.slug, W.assets.c.id, { tab: "settlements" })))?.rows ?? [];
    expect(priya.map(verdictOf)).toEqual([{ text: STRANGER_OTHERS, amber: false }]);
    // AND ONE OF OURS RECORDED, NOT YET LINKED, IS NOT AWAITING: B's refused-under-its-reference row reads refused, for anyone.
    const b = tableOf(cardOf(await open("priya", W.tenants.halford.slug, W.assets.b.id, { tab: "settlements" })))?.rows ?? [];
    expect(verdictOf(b[W.byAgeOnB.indexOf("sB3")]!)).toEqual({ text: "refused · UNKNOWN_COUNTERPARTY", amber: false });
  });

  it("(d) a reader of asset X sees no row of asset Y — Martin's table on A carries nothing of B or of ABC", async () => {
    const html = await open("martin", W.tenants.halford.slug, W.assets.a.id, { tab: "settlements" });
    // THE POSITIVE CONTROL: A's own row is there.
    expect(tableOf(cardOf(html))?.rows.map((row) => row.cells)).toEqual([[...ROW.sA1]]);
    for (const name of [...W.byAgeOnB, "sC1"] as const) {
      expect(html).not.toContain(S[name].id);
      expect(html).not.toContain(S[name].ref.slice(2, 12));
    }
    expect(html).not.toContain("Riverside");
    expect(html).not.toContain("someone not on your books");
    expect(html).not.toContain(W.tenants.abc.name);
  });

  it("(g) R-11 — a case born under the order's INVEST reads so in its Verdict cell; one judged under SETTLE as C2 had it", async () => {
    const rows = tableOf(cardOf(await open("martin", W.tenants.halford.slug, W.assets.e.id, { tab: "settlements" })))?.rows.map((row) => row.cells) ?? [];
    expect(rows).toEqual(expect.arrayContaining([[...ROW.sE8], [...ROW.sE3]]));
  });

  it("(i) ?case= is retired: the tab opens no case, whatever the address names — the case is a page of its own (§6.1)", async () => {
    const slug = W.tenants.halford.slug;
    const plain = await open("priya", slug, W.assets.b.id, { tab: "settlements" });
    // THE COMPARISON IS OF SOMETHING (desk chore 8c commit 1, found red-first): two empty pages agree with each other.
    expect(tableOf(cardOf(plain))?.rows.length, "the tab draws its table").toBe(W.byAgeOnB.length);
    for (const asked of [S.sB1.id, S.sB2.id, S.sA1.id, S.sC1.id, "not-an-id"]) {
      const html = await open("priya", slug, W.assets.b.id, { tab: "settlements", case: asked });
      // THE SAME TAB as unasked: the table, row for row, and nothing of any case file.
      expect(tableOf(cardOf(html))?.rows.map((row) => row.cells)).toEqual(tableOf(cardOf(plain))?.rows.map((row) => row.cells));
      for (const gone of ["Case file", "Case · ", "The decision", "close the case file", "decision recorded:"]) expect(html, gone).not.toContain(gone);
      expect(html).not.toContain("case=");
    }
  });

  it("(i) the empty card — no table, its one sentence; the aside still says the order", async () => {
    const card = cardOf(await open("martin", W.tenants.halford.slug, W.assets.g.id, { tab: "settlements" }));
    expect(headOf(card).said).toEqual([TITLE, ASIDE("none")]);
    expect(words(card)).toEqual([TITLE, ASIDE("none"), LEAD, EMPTY]);
    expect(tableOf(card)).toBeNull();
  });

  it("read-only, and in codes — no form and no button in the card for any of its readers, and none of the investor's words on the tab", async () => {
    const forbidden = await investorWords();
    for (const [person, slug, assetId] of [
      ["priya", W.tenants.halford.slug, W.assets.b.id],
      ["martin", W.tenants.halford.slug, W.assets.a.id],
      ["martin", W.tenants.halford.slug, W.assets.e.id],
      ["tom", W.tenants.halford.slug, W.assets.a.id],
      ["ade", W.tenants.abc.slug, W.assets.c.id],
    ] as const) {
      const page = await open(person, slug, assetId, { tab: "settlements" });
      const card = cardOf(page);
      // AS A READER READS IT: the lead's apostrophes are `&#x27;` in the markup (desk chore 8a commit 3, a harness fix, declared).
      expect(words(card), "the card renders").toContain(LEAD);
      // RULE 2: an act lives on its own page — the tab mounts no form (the order §2).
      expect(card).not.toMatch(/<form\b/);
      expect(card).not.toMatch(/<button\b/);
      expect(page).not.toMatch(/name="act"/);
      for (const word of forbidden) expect(page, `the investor's "${word}"`).not.toContain(word);
    }
  });

  /** A case file built by hand for the cards' pure checks — no world plants a hand's refusal (chain chore 1 commit 3). */
  const handFile = (verdict: CaseVerdict): CaseFile => ({
    settlementId: "c2a5e002-00ee-4000-8000-000000000002",
    kind: "issuance",
    state: "rejected",
    settlementRef: null,
    raisedAt: new Date(0),
    clock: "ours",
    chainStatus: null,
    order: null,
    orderVerdict: null,
    settlementVerdict: verdict,
    decision: verdict,
    drift: null,
    legs: [],
    evidence: [],
    chainAnswer: null,
    referral: { kind: "before-w1" },
    holds: [],
    personDecision: null,
    act: null,
    party: false,
    completion: null,
    exceptions: [],
    provisional: null,
    recordedRunBinds: false,
  });

  it("(e) a refused issuance never reads as the platform affirming — only the operator's hand records one, and it reads as the operator's refusal", () => {
    // MAPPED, NOT RENDERED — declared (chain chore 1 commit 3), now on the decision card's rows (desk chore 8a).
    const refusal: CaseVerdict = {
      id: "c2a5e002-00ee-4000-8000-000000000001",
      action: "REFUSE_SETTLEMENT",
      allowed: false,
      reasons: ["GATE_HARNESS_PLATFORM_REJECTION"],
      rulesetVersion: null,
      recordedAt: new Date(0),
    };
    const decisionOf = (file: CaseFile) => decisionCardRows(file).find((row) => row.key === "decision")?.lines;
    expect(decisionOf(handFile(refusal))).toEqual(["REFUSE_SETTLEMENT · refused — the operator's refusal"]);
    // The control: the same file, allowed, is level 1's — under SETTLE, which nothing gates.
    const settle = { ...refusal, action: "SETTLE", allowed: true, reasons: [] };
    expect(decisionOf({ ...handFile(refusal), settlementVerdict: settle, decision: settle })).toEqual(["SETTLE · allowed — the platform affirmed against it (level 1)"]);
  });

  it("R-21's reading, unavailable: the card's own row, and the cause never crosses — the page logs it (W2 addendum 1, ruling 15(a))", () => {
    const refusal: CaseVerdict = {
      id: "c2a5e002-00ee-4000-8000-000000000003",
      action: "REFUSE_SETTLEMENT",
      allowed: false,
      reasons: ["GATE_HARNESS_PLATFORM_REJECTION"],
      rulesetVersion: null,
      recordedAt: new Date(0),
    };
    const cause = "the ruleset could not be read: c2a5e002 probe";
    const file = { ...handFile(refusal), provisional: { unavailable: true as const, cause } };
    const rows = [...caseCardRows(file), ...decisionCardRows(file)];
    expect(rows).toContainEqual({ key: "provisional", lines: ["provisional reading unavailable — the rules could not be read; the decision is unaffected"] });
    expect(JSON.stringify(rows), "the cause is the log's, not the reader's").not.toContain("c2a5e002 probe");
  });

  it("addendum 2, nit (a) — a dead attempt's binding run, to a party: that it is recorded, and nothing of it; to a mediator, ruling 8's line", () => {
    const run: CaseVerdict = {
      id: "c2a5e002-00ee-4000-8000-000000000004",
      action: "SETTLE",
      allowed: false,
      reasons: [],
      withheld: true,
      rulesetVersion: "c2.1",
      recordedAt: new Date(0),
    };
    const dead = { ...handFile(run), recordedRunBinds: true, decision: null };
    const party = caseCardRows({ ...dead, party: true });
    expect(party).toContainEqual({ key: "settlement-time verdict", lines: ["recorded — the grounds are not shown to a party"] });
    expect(JSON.stringify(party), "no word of the attempt, its run or its outcome").not.toMatch(/binds any decision|did not complete|refused|SETTLE/);
    // THE CONTROL: the mediator who is no party reads ruling 8's line — so its absence for the party is an absence of something that renders.
    const seen: CaseVerdict = { id: run.id, action: run.action, allowed: run.allowed, reasons: ["SUBJECT_NOT_VERIFIED"], rulesetVersion: run.rulesetVersion, recordedAt: run.recordedAt };
    const mediator = caseCardRows({ ...dead, party: false, settlementVerdict: seen }).find((row) => row.key === "settlement-time verdict")?.lines ?? [];
    expect(mediator.some((line) => typeof line === "string" && line.endsWith("by an attempt that did not complete — this run binds any decision (R-21)"))).toBe(true);
  });
});

/**
 * A1 ON W1'S DESK — the referred cases, their holds and their decisions, planted
 * on B of a world of this file's own (rule 27), with on-chain ids so the
 * asset's audit has exceptions to count: the aside's second state. Martin owns
 * Halford here (desk chore 8c): an owner with no mediator seat on B, beside
 * Ivy, who audits B and holds nothing else there. UNDER THE GATE ONLY, as
 * `decision-words.test.tsx` is: the plant of on-chain ids refuses anywhere else.
 */
const V = mediationWorld(
  { prefix: "c2a5e003", slug: "c2-med-desk", domain: "c2-med-desk.invalid", code: "C2MEDD", name: "C2 Desk" },
  Date.now() - 10 * 3_600_000,
);
const D = V.desk;

describe.runIf(UNDER_GATE)("the Settlements table on W1's desk — amber where the case needs THIS reader, and nowhere else (desk chore 8a, addendum 1, A1; desk chore 8c, addendum 1, A1, A2) — under the gate only", () => {
  let desk: Pool;
  let held: HeldCursor | undefined;

  beforeAll(async () => {
    desk = ownerPool();
    await plantMediationWorld(desk, V, { onChainIds: true });
    await plantDeskWorld(desk, V);
    // AN OWNER WITHOUT THE MEDIATOR SEAT ON B (desk chore 8c): Martin, B's issuer, owns Halford for this world (swept with the tenant).
    await desk.query(`insert into memberships (tenant_id, user_id, role) values ($1, $2, 'owner')`, [V.tenants.halford.id, V.people.martin.id]);
    // THE AUDIT READS THE INTERPRETER'S CURSOR: held for the file, two and a half hours back.
    held = await holdCursor({ interpreter: { block: 8_400_000n, at: new Date(Date.now() - 150 * 60_000) } });
  });

  afterAll(async () => {
    try {
      await held?.release();
      const left = await sweepDeskWorld(desk, V);
      expect(Object.entries(left).filter(([, n]) => n !== 0), "this world leaves nothing behind, counted by its marks").toEqual([]);
    } finally {
      await desk.end();
    }
  });

  async function table(person: keyof typeof V.people): Promise<{ html: string; rows: { cells: string[]; html: string }[] }> {
    who.userId = V.people[person].id;
    who.email = V.people[person].email;
    const html = renderToStaticMarkup(
      await AssetPage({ params: Promise.resolve({ slug: V.tenants.halford.slug, assetId: V.assets.b.id }), searchParams: Promise.resolve({ tab: "settlements" }) }),
    );
    return { html, rows: tableOf(cardOf(html))?.rows ?? [] };
  }

  /** The one row whose Settlement and Tokens cells read so. */
  function rowOf(rows: { cells: string[]; html: string }[], settlement: string, tokens: string) {
    const found = rows.filter((row) => row.cells[1] === settlement && row.cells[2] === tokens);
    expect(found, `one row for ${settlement} · ${tokens}`).toHaveLength(1);
    return found[0]!;
  }

  const tomCase = "issuance → Tom T.";
  const ivyCase = () => `issuance → ${V.people.ivy.email}`;
  const external = "external · from Tom T. to someone not on your books";

  it("as Priya: the referred case nobody has decided, amber; the expired hold, amber and first; the held, decided, cleared and pre-W1 rows plain", async () => {
    const { rows } = await table("priya");
    expect(verdictOf(rowOf(rows, tomCase, "100"))).toEqual({ text: "referred — awaiting your decision", amber: true });
    expect(verdictOf(rowOf(rows, tomCase, "20"))).toEqual({ text: `referred — held by Priya P. until ${hhmm(D.holds.live.expiresAt)} UTC — awaiting documents`, amber: false });
    expect(verdictOf(rowOf(rows, ivyCase(), "30"))).toEqual({ text: `hold expired ${hhmm(D.holds.expired.expiresAt)} UTC — Priya P. · awaiting your decision`, amber: true });
    expect(verdictOf(rowOf(rows, tomCase, "40"))).toEqual({ text: "referred — affirmed by Priya P. · reviewed — no concern", amber: false });
    expect(verdictOf(rowOf(rows, ivyCase(), "60"))).toEqual({ text: "referred — refused by Priya P. · source of funds unclear", amber: false });
    expect(verdictOf(rowOf(rows, tomCase, "10"))).toEqual({ text: "cleared — the offering does not require a mediator", amber: false });
    expect(verdictOf(rowOf(rows, tomCase, "15"))).toEqual({ text: "allowed at order time (level 1)", amber: false });
    // A STRANGER'S SETTLEMENT AWAITING OUR VERDICT: the operator's to judge, not Priya's — plain.
    expect(verdictOf(rowOf(rows, external, "5"))).toEqual({ text: STRANGER_OTHERS, amber: false });
    // A HELD-AND-EXPIRED CASE COMES BACK TO THE TOP: nobody has it any more.
    expect(rows[0]?.cells.slice(1, 3), "the expired hold leads the table").toEqual([ivyCase(), "30"]);
    // THE STATUS IS THE SETTLEMENT'S STORED WORD, a pill: a decided-and-refused case reads reverted.
    expect(rowOf(rows, ivyCase(), "60").cells[5]).toBe("reverted");
  });

  it("as Tom, a mediator who is the investor behind his own cases (I-6): his rows never amber, their grounds withheld; another's expired hold still amber", async () => {
    const { rows } = await table("tom");
    expect(verdictOf(rowOf(rows, tomCase, "100"))).toEqual({ text: "referred — awaiting a mediator's decision", amber: false });
    expect(verdictOf(rowOf(rows, tomCase, "20"))).toEqual({
      text: `referred — held by Priya P. until ${hhmm(D.holds.live.expiresAt)} UTC — the reason is not shown to a party`,
      amber: false,
    });
    expect(verdictOf(rowOf(rows, tomCase, "40"))).toEqual({ text: "decision: recorded — the grounds are not shown to a party", amber: false });
    // NOT HIS CASE: Ivy's expired hold is his to take up, as any mediator's.
    expect(verdictOf(rowOf(rows, ivyCase(), "30")).amber).toBe(true);
  });

  it("as Martin, the owner without the mediator seat on B: the referred case and the expired hold plain — a mediator's to decide; the stranger's settlement amber — his (desk chore 8c, A1, §0.4)", async () => {
    const { rows } = await table("martin");
    expect(verdictOf(rowOf(rows, tomCase, "100"))).toEqual({ text: "referred — awaiting a mediator's decision", amber: false });
    expect(verdictOf(rowOf(rows, ivyCase(), "30"))).toEqual({
      text: `hold expired ${hhmm(D.holds.expired.expiresAt)} UTC — Priya P. · awaiting a mediator's decision`,
      amber: false,
    });
    expect(verdictOf(rowOf(rows, external, "5"))).toEqual({ text: STRANGER_OPERATOR, amber: true });
  });

  it("as Ivy, B's auditor and nothing else there (ruling 6.1): nothing amber on a case — the referred case, the expired hold and the stranger's settlement plain", async () => {
    const { rows } = await table("ivy");
    expect(rows.length, "the auditor reads every row").toBeGreaterThan(5);
    expect(verdictOf(rowOf(rows, tomCase, "100"))).toEqual({ text: "referred — awaiting a mediator's decision", amber: false });
    expect(verdictOf(rowOf(rows, external, "5"))).toEqual({ text: STRANGER_OTHERS, amber: false });
    // IVY'S OWN EXPIRED HOLD — hers as the investor: a party's words, never amber.
    expect(verdictOf(rowOf(rows, ivyCase(), "30")).amber).toBe(false);
  });

  it("the aside amber where the asset's audit holds an open exception — the count said, the order beside it", async () => {
    const { html } = await table("priya");
    const head = headOf(cardOf(html));
    expect(head.said[0]).toBe(TITLE);
    expect(head.said[1]).toMatch(/^oldest first · a case whose hold expired comes back to the top · open exceptions: [1-9]\d*$/);
    expect(head.amber, "an open exception needs a person").toBe(true);
  });

  it("R2a (stop 4 (a), (c); F11): the cleared case the engine affirmed names the rules; a row that records what held leads with it — and Tom, its party, reads neither, markup or payload", async () => {
    const B = V.assets.b.id;
    const halford = V.tenants.halford.id;
    const cleared = D.settlements.sCleared.id;
    const { rows: born } = await desk.query<{ verdict_id: string }>(`select verdict_id from chain_settlements where id = $1`, [cleared]);
    const birth = born[0]!.verdict_id;
    // THE ENGINE'S AFFIRMATION LANDED: a done `mediate` under the case's own `<settlement>:<birth verdict>`.
    const { rows: job } = await desk.query<{ id: string }>(
      `insert into chain_jobs (tenant_id, kind, domain_ref, params, state, settlement_id, attempts, last_attempt_at)
       values ($1, 'mediate', $2, $3::jsonb, 'done', $4, 1, now()) returning id`,
      [halford, `${cleared}:${birth}`, JSON.stringify({ verdictId: birth, outcome: "approved" }), cleared],
    );
    await desk.query(
      `insert into asset_policies (tenant_id, asset_id, version, duties, referral, referral_grounds, referral_threshold, reason)
       values ($1, $2, 2, 'permit', 'grounds', array['first-time', 'threshold']::text[], 50, 'an R2a tab test''s version')`,
      [halford, B],
    );
    try {
      // BEFORE R2a'S RECORD: the row's words as they were, and the rules named after them.
      let { rows } = await table("priya");
      expect(verdictOf(rowOf(rows, tomCase, "10"))).toEqual({ text: "cleared — the offering does not require a mediator — decided: affirmed by the rules", amber: false });

      // R2a'S RECORD ON BOTH ROWS: the referred case first-time and above 50 units; the cleared one, none held.
      await desk.query(`update referrals set grounds = array['first-time', 'threshold']::text[], policy_asset_id = $2, policy_version = 2 where order_id = $1`, [D.orders.oReferred.id, B]);
      await desk.query(`update referrals set grounds = '{}', policy_asset_id = $2, policy_version = 2 where order_id = $1`, [D.orders.oCleared.id, B]);
      ({ rows } = await table("priya"));
      expect(verdictOf(rowOf(rows, tomCase, "100"))).toEqual({ text: "referred: first-time counterparty · above 50 units · policy v2 — awaiting your decision", amber: true });
      expect(verdictOf(rowOf(rows, tomCase, "10"))).toEqual({ text: "cleared: none of the conditions held · policy v2 — decided: affirmed by the rules", amber: false });

      // TOM, THE PARTY (I-6): his rows read as they did — no grounds, no version, no author kind — and nothing of them is in the page.
      const tom = await table("tom");
      expect(verdictOf(rowOf(tom.rows, tomCase, "100"))).toEqual({ text: "referred — awaiting a mediator's decision", amber: false });
      expect(verdictOf(rowOf(tom.rows, tomCase, "10"))).toEqual({ text: "cleared — the offering does not require a mediator", amber: false });
      for (const word of ["first-time counterparty", "above 50 units", "policy v2", "by the rules"]) expect(tom.html, word).not.toContain(word);
    } finally {
      await desk.query(`update referrals set grounds = '{}', policy_asset_id = null, policy_version = null where order_id = any($1::uuid[])`, [
        [D.orders.oReferred.id, D.orders.oCleared.id],
      ]);
      await desk.query(`delete from asset_policies where tenant_id = $1 and asset_id = $2 and version = 2`, [halford, B]);
      await desk.query(`delete from chain_jobs where id = $1`, [job[0]!.id]);
    }
  });
});
