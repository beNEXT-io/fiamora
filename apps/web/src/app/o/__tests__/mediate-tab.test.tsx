/**
 * SPEC-0005 C2 — THE MEDIATE TAB, RENDERED (`/o/[slug]/assets/[assetId]?tab=mediate`);
 * DESK CHORE 8a — THE QUEUE A TABLE, THE CASE A PAGE OF ITS OWN (the brief
 * §3.1, §4.2; the order §2, §6; addendum 1, A1).
 *
 * `modules/platform/__tests__/mediation.test.ts` pins the queue's data. This
 * renders the page that shows it, against rows planted for it, and reads its
 * markup (RENDERED, NOT MAPPED — rule 15):
 *
 *   (b) the tab is ONE CARD titled *Settlements* — its aside the order, the
 *       expired holds and the open exceptions, muted while none is open; the
 *       lead beneath its head; and a TABLE of seven columns (Raised ·
 *       Settlement · Tokens · Amount · Verdict · Status · Age), one row per
 *       settlement, the Settlement cell a link to the case's own page — for a
 *       viewer holding the mediator seat; a GHOST (`no seat`) for anyone else,
 *       whose page carries no row of it, by address or not;
 *   (d) a mediator of asset X sees no row of asset Y, on the page as in the read;
 *   (e) the rows are oldest first, nothing hidden;
 *   (g) R-11 (SPEC-0005 C3) — a case born under the order's INVEST reads so in
 *       its Verdict cell;
 *   (h) A1, on W1's desk: amber on the referred case nobody has decided and on
 *       a hold that expired — which leads the table — and nowhere else: not on
 *       a decided row, a held one, the engine's or the operator's, and never
 *       on a party's own row, whose grounds are withheld; the aside amber
 *       where the asset's audit holds an open exception;
 *   (i) the empty card; and `?case=` retired — the tab opens no case,
 *       whatever the address asks: the case is a page of its own.
 *
 * NO FORM, NO BUTTON on the tab (rule 2), swept. CODES, NOT THE INVESTOR'S
 * WORDS: the investor page's own `SETTLEMENT_WORDS` are read from its source
 * (rule 30) and none of them appears here.
 *
 * The case file's words, which this file pinned on the `?case=` panel since
 * C2, are the case page's now (`case-page.test.tsx`); the mapping's pure
 * checks moved with them to the cards' functions, below.
 *
 * TWO THINGS ARE STOOD IN FOR, as in the asset page's test: the session and
 * `next/navigation`. `@/modules/platform`, `@/modules/chain` and the database
 * are the real ones. THE AGES ARE THE PAGE'S OWN CLOCK against rows planted
 * ten hours before the file loads, so each reads a whole number of hours with
 * an hour to spare.
 *
 * COMMITTED RED (desk chore 8a commit 1): the tab still renders C2's list of
 * links; commit 3 builds the card and its table and edits nothing here.
 *
 * This file's own namespaces (rule 27): ids and key bytes `c2a5e002-…` and
 * `c2a5e003-…`, slugs `c2-med-page-…` and `c2-med-desk-…`, addresses
 * `…@c2-med-page.invalid` and `…@c2-med-desk.invalid`, chain codes `C2MEDT…`
 * and `C2MEDD…`, names `C2 Tab …` and `C2 Desk …`.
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
      : { userId: who.userId, subject: "mediate-tab", email: who.email, issuer: "urn:fiamora:test", absoluteExpiry: 0, issuedAt: 0 },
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

/** C2'S WORLD, as C2 pinned it: A, B and ABC's C, and C3's D, E and F — no W1 desk. */
const W = mediationWorld(
  { prefix: "c2a5e002", slug: "c2-med-page", domain: "c2-med-page.invalid", code: "C2MEDT", name: "C2 Tab" },
  Date.now() - 10 * 3_600_000,
);
const S = W.settlements;
type Person = keyof typeof W.people;

/** THE CARD'S OWN WORDS (the drawing; §3.1) — spelled here, the contract. */
const TITLE = "Settlements";
const ASIDE = (open: string) => `oldest first · a case whose hold expired comes back to the top · open exceptions: ${open}`;
const LEAD = "A case referred to a person is yours to affirm, refuse or hold from its case file; the rest are the engine's, or the operator's.";
const COLUMNS = ["Raised", "Settlement", "Tokens", "Amount", "Verdict", "Status", "Age"];
const EMPTY = "No settlements in this asset yet.";
const AMBER = "text-amber-800";

/** The case's own page — spelled here, the contract, never computed by the paths under test. */
const caseAt = (slug: string, assetId: string, settlementId: string) => `/o/${slug}/assets/${assetId}/cases/${settlementId}`;

/** Each settlement's row, as the table prints it: Raised · Settlement · Tokens · Amount · Verdict · Status · Age. */
const ROW = {
  sA1: [day(S.sA1.createdAt), "issuance → Tom T.", "100", "£150.00", "not yet judged at settlement time — before W1", "pending", "4 h"],
  sB2: [day(S.sB2.createdAt), "external · from Tom T. to someone not on your books", "25", "—", "refused · UNKNOWN_COUNTERPARTY", "rejected", "9 h"],
  sB5: [day(S.sB5.createdAt), "external · from Tom T. to someone not on your books", "3", "—", "refused · UNKNOWN_COUNTERPARTY", "reverted", "8 h"],
  sB1: [day(S.sB1.createdAt), `issuance → ${W.people.ivy.email}`, "40", "£100.00", "allowed at settlement time — before W1", "settled", "7 h"],
  sB3: [day(S.sB3.createdAt), "external · from Tom T. to someone not on your books", "7", "—", "refused · UNKNOWN_COUNTERPARTY", "pending", "6 h"],
  sB4: [day(S.sB4.createdAt), "external · parties not yet read back", "—", "—", "awaiting a verdict", "pending", "5 h"],
  sC1: [day(S.sC1.createdAt), "external · from someone not on your books to someone not on your books", "9", "—", "awaiting a verdict", "pending", "9 h"],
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

/** The investor page's own words for the four states — read from its source, never retyped (rule 30). */
async function investorWords(): Promise<string[]> {
  const src = code(await readFile(path.join(SRC, "app", "m", "[slug]", "invest", "page.tsx"), "utf8"));
  const block = src.match(/const SETTLEMENT_WORDS: Record<SettlementState, string> = \{([\s\S]*?)\};/);
  expect(block, "the investor page must hold SETTLEMENT_WORDS").not.toBeNull();
  const said = [...block![1]!.matchAll(/:\s*"([^"]+)"/g)].map((m) => m[1]!);
  expect(said.length, "a sweep over nothing agrees with everything").toBe(4);
  return said;
}

describe("/o/[slug]/assets/[assetId] — the Mediate tab: one card, a table of the asset's settlements, each case a page of its own (SPEC-0005 C2; desk chore 8a)", () => {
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
    const html = await open("martin", slug, W.assets.a.id, { tab: "mediate" });
    expect(html).toMatch(/<a [^>]*aria-current="page"[^>]*>Mediate<\/a>/);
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
    const table = tableOf(cardOf(await open("priya", slug, W.assets.b.id, { tab: "mediate" })));
    expect(table?.rows.map((row) => row.cells)).toEqual(W.byAgeOnB.map((name) => [...ROW[name]]));
    for (const [i, name] of W.byAgeOnB.entries()) {
      expect(table?.rows[i]?.html, name).toContain(`href="${caseAt(slug, W.assets.b.id, S[name].id)}"`);
    }
  });

  it("(b) a ghost for anyone without the mediator seat — and no row of the queue on their page, asked for by address or not", async () => {
    // THE POSITIVE CONTROL FIRST: each asset's mediator does see its rows, so
    // the absences below are absences of something that renders.
    expect(tableOf(cardOf(await open("martin", W.tenants.halford.slug, W.assets.a.id, { tab: "mediate" })))?.rows).toHaveLength(1);
    expect(tableOf(cardOf(await open("priya", W.tenants.halford.slug, W.assets.b.id, { tab: "mediate" })))?.rows).toHaveLength(5);
    expect(tableOf(cardOf(await open("priya", W.tenants.abc.slug, W.assets.c.id, { tab: "mediate" })))?.rows.map((row) => row.cells)).toEqual([[...ROW.sC1]]);

    // Tom is A's auditor; Martin is B's issuer; Ade is ABC's owner with no seat.
    for (const [person, slug, asset, own] of [
      ["tom", W.tenants.halford.slug, W.assets.a.id, [S.sA1]],
      ["martin", W.tenants.halford.slug, W.assets.b.id, W.byAgeOnB.map((name) => S[name])],
      ["ade", W.tenants.abc.slug, W.assets.c.id, [S.sC1]],
    ] as const) {
      for (const query of [{}, { tab: "mediate" }, { tab: "mediate", case: own[0]!.id }, { tab: "mediate", ghosts: "hidden" }] as Record<string, string>[]) {
        const html = await open(person, slug, asset, query);
        expect(words(html)).toContain("Mediate · no seat");
        expect(html).not.toMatch(/<a [^>]*>Mediate<\/a>/);
        expect(html).not.toContain(LEAD);
        expect(html).not.toContain("a case whose hold expired comes back to the top");
        expect(html).not.toContain("/cases/");
        for (const s of own) {
          expect(html).not.toContain(s.id);
          expect(html).not.toContain(s.ref.slice(2, 12));
        }
      }
    }
  });

  it("(d) a mediator of asset X sees no row of asset Y — Martin's table on A carries nothing of B or of ABC", async () => {
    const html = await open("martin", W.tenants.halford.slug, W.assets.a.id, { tab: "mediate" });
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
    const rows = tableOf(cardOf(await open("martin", W.tenants.halford.slug, W.assets.e.id, { tab: "mediate" })))?.rows.map((row) => row.cells) ?? [];
    expect(rows).toEqual(expect.arrayContaining([[...ROW.sE8], [...ROW.sE3]]));
  });

  it("(i) ?case= is retired: the tab opens no case, whatever the address names — the case is a page of its own (§6.1)", async () => {
    const slug = W.tenants.halford.slug;
    const plain = await open("priya", slug, W.assets.b.id, { tab: "mediate" });
    for (const asked of [S.sB1.id, S.sB2.id, S.sA1.id, S.sC1.id, "not-an-id"]) {
      const html = await open("priya", slug, W.assets.b.id, { tab: "mediate", case: asked });
      // THE SAME TAB as unasked: the table, row for row, and nothing of any case file.
      expect(tableOf(cardOf(html))?.rows.map((row) => row.cells)).toEqual(tableOf(cardOf(plain))?.rows.map((row) => row.cells));
      for (const gone of ["Case file", "Case · ", "The decision", "close the case file", "decision recorded:"]) expect(html, gone).not.toContain(gone);
      expect(html).not.toContain("case=");
    }
  });

  it("(i) the empty card — no table, its one sentence; the aside still says the order", async () => {
    const card = cardOf(await open("martin", W.tenants.halford.slug, W.assets.g.id, { tab: "mediate" }));
    expect(headOf(card).said).toEqual([TITLE, ASIDE("none")]);
    expect(words(card)).toEqual([TITLE, ASIDE("none"), LEAD, EMPTY]);
    expect(tableOf(card)).toBeNull();
  });

  it("read-only, and in codes — no form and no button in the card, and none of the investor's words on the tab", async () => {
    const forbidden = await investorWords();
    for (const [person, assetId] of [["priya", W.assets.b.id], ["martin", W.assets.a.id], ["martin", W.assets.e.id]] as const) {
      const page = await open(person, W.tenants.halford.slug, assetId, { tab: "mediate" });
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
    expect(mediator.some((line) => line.endsWith("by an attempt that did not complete — this run binds any decision (R-21)"))).toBe(true);
  });
});

/**
 * A1 ON W1'S DESK — the referred cases, their holds and their decisions, planted
 * on B of a world of this file's own (rule 27), with on-chain ids so the
 * asset's audit has exceptions to count: the aside's second state. UNDER THE
 * GATE ONLY, as `decision-words.test.tsx` is: the plant of on-chain ids
 * refuses anywhere else.
 */
const V = mediationWorld(
  { prefix: "c2a5e003", slug: "c2-med-desk", domain: "c2-med-desk.invalid", code: "C2MEDD", name: "C2 Desk" },
  Date.now() - 10 * 3_600_000,
);
const D = V.desk;

describe.runIf(UNDER_GATE)("the Mediate table on W1's desk — amber where the case needs the mediator, and nowhere else (desk chore 8a, addendum 1, A1) — under the gate only", () => {
  let desk: Pool;
  let held: HeldCursor | undefined;

  beforeAll(async () => {
    desk = ownerPool();
    await plantMediationWorld(desk, V, { onChainIds: true });
    await plantDeskWorld(desk, V);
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
      await AssetPage({ params: Promise.resolve({ slug: V.tenants.halford.slug, assetId: V.assets.b.id }), searchParams: Promise.resolve({ tab: "mediate" }) }),
    );
    return { html, rows: tableOf(cardOf(html))?.rows ?? [] };
  }

  /** The one row whose Settlement and Tokens cells read so. */
  function rowOf(rows: { cells: string[]; html: string }[], settlement: string, tokens: string) {
    const found = rows.filter((row) => row.cells[1] === settlement && row.cells[2] === tokens);
    expect(found, `one row for ${settlement} · ${tokens}`).toHaveLength(1);
    return found[0]!;
  }

  /** A row's Verdict cell, and whether it is amber. */
  const verdictOf = (row: { cells: string[]; html: string }) => {
    const cell = row.html.match(/<td\b[^>]*>([\s\S]*?)<\/td>/g)?.[4] ?? "";
    return { text: row.cells[4], amber: cell.includes(AMBER) };
  };

  it("as Priya: the referred case nobody has decided, amber; the expired hold, amber and first; the held, decided, cleared and pre-W1 rows plain", async () => {
    const { rows } = await table("priya");
    const tom = "issuance → Tom T.";
    const ivy = `issuance → ${V.people.ivy.email}`;
    expect(verdictOf(rowOf(rows, tom, "100"))).toEqual({ text: "referred — awaiting your decision", amber: true });
    expect(verdictOf(rowOf(rows, tom, "20"))).toEqual({ text: `referred — held by Priya P. until ${hhmm(D.holds.live.expiresAt)} UTC — awaiting documents`, amber: false });
    expect(verdictOf(rowOf(rows, ivy, "30"))).toEqual({ text: `hold expired ${hhmm(D.holds.expired.expiresAt)} UTC — Priya P. · awaiting your decision`, amber: true });
    expect(verdictOf(rowOf(rows, tom, "40"))).toEqual({ text: "referred — affirmed by Priya P. · reviewed — no concern", amber: false });
    expect(verdictOf(rowOf(rows, ivy, "60"))).toEqual({ text: "referred — refused by Priya P. · source of funds unclear", amber: false });
    expect(verdictOf(rowOf(rows, tom, "10"))).toEqual({ text: "cleared — the offering does not require a mediator", amber: false });
    expect(verdictOf(rowOf(rows, tom, "15"))).toEqual({ text: "allowed at order time (level 1)", amber: false });
    // A HELD-AND-EXPIRED CASE COMES BACK TO THE TOP: nobody has it any more.
    expect(rows[0]?.cells.slice(1, 3), "the expired hold leads the table").toEqual([ivy, "30"]);
    // THE STATUS IS THE SETTLEMENT'S STORED WORD, a pill: a decided-and-refused case reads reverted.
    expect(rowOf(rows, ivy, "60").cells[5]).toBe("reverted");
  });

  it("as Tom, a mediator who is the investor behind his own cases (I-6): his rows never amber, their grounds withheld; another's expired hold still amber", async () => {
    const { rows } = await table("tom");
    const tom = "issuance → Tom T.";
    expect(verdictOf(rowOf(rows, tom, "100"))).toEqual({ text: "referred — awaiting a mediator's decision", amber: false });
    expect(verdictOf(rowOf(rows, tom, "20"))).toEqual({
      text: `referred — held by Priya P. until ${hhmm(D.holds.live.expiresAt)} UTC — the reason is not shown to a party`,
      amber: false,
    });
    expect(verdictOf(rowOf(rows, tom, "40"))).toEqual({ text: "decision: recorded — the grounds are not shown to a party", amber: false });
    // NOT HIS CASE: Ivy's expired hold is his to take up, as any mediator's.
    expect(verdictOf(rowOf(rows, `issuance → ${V.people.ivy.email}`, "30")).amber).toBe(true);
  });

  it("the aside amber where the asset's audit holds an open exception — the count said, the order beside it", async () => {
    const { html } = await table("priya");
    const head = headOf(cardOf(html));
    expect(head.said[0]).toBe(TITLE);
    expect(head.said[1]).toMatch(/^oldest first · a case whose hold expired comes back to the top · open exceptions: [1-9]\d*$/);
    expect(head.amber, "an open exception needs a person").toBe(true);
  });
});
