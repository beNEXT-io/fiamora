/**
 * SPEC-0005 C2 — THE MEDIATE TAB, RENDERED (`/o/[slug]/assets/[assetId]?tab=mediate`).
 *
 * `modules/platform/__tests__/mediation.test.ts` pins the queue's and the case
 * file's data. This renders the page that shows them, against rows planted for
 * it, and reads its markup (RENDERED, NOT MAPPED — rule 15):
 *
 *   (b) the tab renders the asset's queue — one row per settlement, the M-1
 *       fields in one line, oldest first, each a plain link to its case — for a
 *       viewer holding the mediator seat; and it is a GHOST (`no seat`) for
 *       anyone else, whose page carries no row of it, by address or not;
 *   (c) `?case=` opens the case file (M-2) on the same page — both verdicts with
 *       their codes and versions, the drift, the referral, the legs, the
 *       evidence, the decision that exists, no hold, no exception, and the line
 *       that says the mediator's own act arrives next — and, for a settlement
 *       raised by others, the chain's answer beside ours; a case id that is not
 *       this asset's opens nothing;
 *   (d) a mediator of asset X sees no row of asset Y, on the page as in the read;
 *   (e) the rows are oldest first, nothing hidden;
 *   (g) R-11 (SPEC-0005 C3) — a case born under the order's INVEST reads so:
 *       the queue's grounds "allowed at order time (level 1)", the
 *       settlement-time verdict not yet judged, no drift, and the decision
 *       line waiting on the mediator's leg; one judged under SETTLE as C2 had
 *       it.
 *
 * READ-ONLY, swept: no form and no button anywhere on the tab. CODES, NOT THE
 * INVESTOR'S WORDS: the investor page's own `SETTLEMENT_WORDS` are read from its
 * source (rule 30) and none of them appears here.
 *
 * TWO THINGS ARE STOOD IN FOR, as in the asset page's test: the session and
 * `next/navigation`. `@/modules/platform`, `@/modules/chain` and the database
 * are the real ones.
 *
 * THE AGES ARE THE PAGE'S OWN CLOCK against rows planted ten hours before the
 * file loads, so each reads a whole number of hours with an hour to spare.
 *
 * COMMITTED RED (C2 commit 1): the tab still renders C1c's one sentence; commits
 * 2 and 3 build the queue and the case file and edit nothing here.
 *
 * This file's own namespace (rule 27): ids and key bytes `c2a5e002-…`, slugs
 * `c2-med-page-…`, addresses `…@c2-med-page.invalid`, chain codes `C2MEDT…`,
 * names `C2 Tab …`.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Pool } from "pg";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ownerPool } from "@/db/__tests__/helpers";
import { truncate } from "../_components/shared";
import { code, SRC } from "@/test/source-scan";
import { mediationWorld, plantMediationWorld, sweepMediationWorld } from "@/test/mediation-world";
import type { CaseFile, CaseVerdict } from "@/modules/platform";
import { caseFileView, clock } from "../_components/words";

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

const W = mediationWorld(
  { prefix: "c2a5e002", slug: "c2-med-page", domain: "c2-med-page.invalid", code: "C2MEDT", name: "C2 Tab" },
  Date.now() - 10 * 3_600_000,
);
const S = W.settlements;
type Person = keyof typeof W.people;

/**
 * The tab's own lines — as W1 words them (commit 6, declared): the act has
 * arrived, on a referred case's file, and a case whose hold expired comes back
 * to the top. This world plants no referred case, so no form renders here.
 */
const LEAD =
  "A case the offering's requirement referred to a person is yours to affirm, refuse or hold, from its case file; the rest are the engine's, or the operator's.";
const QUEUE = "Every settlement in this asset, oldest first — a case whose hold expired comes back to the top; nothing is hidden.";

/** Each settlement's row, as the queue prints it. */
const ROW = {
  sA1: `issuance · pending · from ${W.entities.walkthrough.name} to Tom T. · 100 tokens · £150.00 · before W1 · not yet judged at settlement time · age 4 h · not held`,
  sB2: "external · rejected · from Tom T. to someone not on your books · 25 tokens · refused · UNKNOWN_COUNTERPARTY · age 9 h · not held",
  sB5: "external · reverted · from Tom T. to someone not on your books · 3 tokens · refused · UNKNOWN_COUNTERPARTY · age 8 h · not held",
  sB1: `issuance · settled · from ${W.entities.riverside.name} to ${W.people.ivy.email} · 40 tokens · £100.00 · before W1 · allowed at settlement time · age 7 h · not held`,
  sB3: "external · pending · from Tom T. to someone not on your books · 7 tokens · refused · UNKNOWN_COUNTERPARTY · age 6 h · not held",
  sB4: "external · pending · parties not yet read back · amount not yet read back · awaiting a verdict · age 5 h · not held",
  sC1: "external · pending · from someone not on your books to someone not on your books · 9 tokens · awaiting a verdict · age 9 h · not held",
  // C3, R-11: born under the order's INVEST, and judged at settlement time — on E, where Martin mediates.
  sE8: `issuance · pending · from ${W.entities.riverside.name} to Tom T. · 9 tokens · £18.00 · before W1 · allowed at order time (level 1) · age 5 h · not held`,
  sE3: `issuance · settled · from ${W.entities.riverside.name} to Tom T. · 12 tokens · £24.00 · before W1 · allowed at settlement time · age 7 h · not held`,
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
    // AS A READER SEES IT: React escapes an apostrophe in text as `&#x27;`
    // (and `&`, `"`), so a line compared raw is a line compared against the
    // escaping (C2 commit 2, declared).
    .replaceAll("&#x27;", "'")
    .replaceAll("&quot;", '"')
    .replaceAll("&amp;", "&")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

const anchors = (html: string) =>
  [...html.matchAll(/<a\b[^>]*href="([^"]*)"[^>]*>([^<]*)<\/a>/g)].map((m): [string, string] => [
    (m[1] ?? "").replaceAll("&amp;", "&"),
    m[2] ?? "",
  ]);

const here = (slug: string, assetId: string) => `/o/${slug}/assets/${assetId}`;
const caseHref = (slug: string, assetId: string, settlementId: string) => `${here(slug, assetId)}?tab=mediate&case=${settlementId}`;
/** `2026-09-08 21:04`, the panels' stamp. */
const stamp = (d: Date) => d.toISOString().slice(0, 16).replace("T", " ");
/** The planted evidence's extrinsic hash, as the world builds it. */
const hashOf = (ref: string, n: number) => `0x${ref.slice(2, 58)}${n}0000000`;

/** The investor page's own words for the four states — read from its source, never retyped (rule 30). */
async function investorWords(): Promise<string[]> {
  const src = code(await readFile(path.join(SRC, "app", "m", "[slug]", "invest", "page.tsx"), "utf8"));
  const block = src.match(/const SETTLEMENT_WORDS: Record<SettlementState, string> = \{([\s\S]*?)\};/);
  expect(block, "the investor page must hold SETTLEMENT_WORDS").not.toBeNull();
  const said = [...block![1]!.matchAll(/:\s*"([^"]+)"/g)].map((m) => m[1]!);
  expect(said.length, "a sweep over nothing agrees with everything").toBe(4);
  return said;
}

/** A case file built by hand for the mapping's pure checks — no world plants a hand's refusal (chain chore 1 commit 3). */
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
  // W1 (commit 6, declared): the hand's refusal predates the requirement; no hold, no person, no viewer.
  referral: { kind: "before-w1" },
  holds: [],
  personDecision: null,
  act: null,
  // ADDENDUM 3 (declared): no viewer, so no party; nothing decided, so nothing to complete.
  party: false,
  completion: null,
  // W2 (commit 7, declared): no exception on it, no provisional reading — it is no referred case.
  exceptions: [],
  provisional: null,
  recordedRunBinds: false,
});

describe("/o/[slug]/assets/[assetId] — the Mediate tab: the queue (M-1) and the case file (M-2), read-only (SPEC-0005 C2)", () => {
  beforeAll(async () => {
    owner = ownerPool();
    await plantMediationWorld(owner, W);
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

  it("(b) the mediator sees the asset's queue — the read-only line, the order, and one row per settlement, each a link to its case", async () => {
    const html = await open("martin", W.tenants.halford.slug, W.assets.a.id, { tab: "mediate" });
    const said = words(html);
    expect(html).toMatch(/<a [^>]*aria-current="page"[^>]*>Mediate<\/a>/);
    // W2 (commit 7, declared): the asset's open exceptions, counted, follow the lead — none on this world's A,
    // which carries no on-chain id here, so nothing is audited on it.
    expect(said.slice(-4)).toEqual([LEAD, "open exceptions on this asset: none", QUEUE, ROW.sA1]);
    expect(anchors(html)).toContainEqual([caseHref(W.tenants.halford.slug, W.assets.a.id, S.sA1.id), ROW.sA1]);
  });

  it("(e) oldest first, nothing hidden — Priya on B's Mediate tab: every state, both kinds, in age order", async () => {
    // ASKED FOR BY NAME: the page opens on Overview since desk chore 4, whatever seats are held.
    const html = await open("priya", W.tenants.halford.slug, W.assets.b.id, { tab: "mediate" });
    const rows = anchors(html).filter(([href]) => href.includes("case="));
    expect(rows).toEqual(
      W.byAgeOnB.map((name) => [caseHref(W.tenants.halford.slug, W.assets.b.id, S[name].id), ROW[name]] as [string, string]),
    );
  });

  it("(b) a ghost for anyone without the mediator seat — and no row of the queue on their page, asked for by address or not", async () => {
    // THE POSITIVE CONTROL FIRST: each asset's mediator does see its rows, so
    // the absences below are absences of something that renders (a sweep over
    // an empty page agrees with everything).
    expect(words(await open("martin", W.tenants.halford.slug, W.assets.a.id, { tab: "mediate" }))).toContain(ROW.sA1);
    expect(words(await open("priya", W.tenants.halford.slug, W.assets.b.id, { tab: "mediate" }))).toContain(ROW.sB2);
    expect(words(await open("priya", W.tenants.abc.slug, W.assets.c.id, { tab: "mediate" }))).toContain(ROW.sC1);

    // Tom is A's auditor; Martin is B's issuer; Ade is ABC's owner with no seat.
    for (const [person, slug, asset, own] of [
      ["tom", W.tenants.halford.slug, W.assets.a.id, [S.sA1]],
      ["martin", W.tenants.halford.slug, W.assets.b.id, W.byAgeOnB.map((name) => S[name])],
      ["ade", W.tenants.abc.slug, W.assets.c.id, [S.sC1]],
    ] as const) {
      // `ghosts: "hidden"` beside them (desk chore 5, addendum 3): the ghost stands whatever the query asks.
      for (const query of [{}, { tab: "mediate" }, { tab: "mediate", case: own[0]!.id }, { tab: "mediate", ghosts: "hidden" }] as Record<string, string>[]) {
        const html = await open(person, slug, asset, query);
        expect(words(html)).toContain("Mediate · no seat");
        expect(html).not.toMatch(/<a [^>]*>Mediate<\/a>/);
        expect(html).not.toContain("not held");
        expect(html).not.toContain(QUEUE);
        expect(html).not.toContain("Case file");
        for (const s of own) {
          expect(html).not.toContain(s.id);
          expect(html).not.toContain(s.ref.slice(2, 12));
        }
      }
    }
  });

  it("(d) a mediator of asset X sees no row of asset Y — Martin's queue on A carries nothing of B or of ABC", async () => {
    const html = await open("martin", W.tenants.halford.slug, W.assets.a.id, { tab: "mediate" });
    // THE POSITIVE CONTROL: A's own row is there.
    expect(words(html)).toContain(ROW.sA1);
    for (const name of [...W.byAgeOnB, "sC1"] as const) {
      expect(html).not.toContain(S[name].id);
      expect(html).not.toContain(S[name].ref.slice(2, 12));
    }
    expect(html).not.toContain("Riverside");
    expect(html).not.toContain("someone not on your books");
    expect(html).not.toContain(W.tenants.abc.name);
  });

  it("(c) ?case= opens the case file — an issuance: both verdicts, the drift, the referral, the legs, the evidence, the decision that exists, no hold, no exception", async () => {
    const slug = W.tenants.halford.slug;
    const html = await open("priya", slug, W.assets.b.id, { tab: "mediate", case: S.sB1.id });
    const said = words(html);
    const ev = (n: number) => truncate(hashOf(S.sB1.ref, n));
    const panel = said.slice(said.indexOf("Case file · issuance · settled"));
    expect(panel).toEqual([
      "Case file · issuance · settled",
      `reference ${truncate(S.sB1.ref)}`,
      `raised ${clock(S.sB1.createdAt)} (our clock — no block time on this row)`,
      "chain status: none published yet",
      `order: 40 tokens · £100.00 · by ${W.people.ivy.email} · placed ${clock(W.orders.oB1.createdAt)}`,
      "order-time verdict: INVEST · allowed · reasons: none · ruleset c2.1",
      "settlement-time verdict: SETTLE · allowed · reasons: none · ruleset c2.2",
      "drift: the ruleset changed, c2.1 to c2.2",
      // W1: accepted before W1 — no evaluation, so no referral.
      "referral: none — the order was accepted before W1",
      "legs",
      `leg 0 · 40 tokens · from ${W.entities.riverside.name} to ${W.people.ivy.email} · sender affirmed · receiver affirmed · mediator affirmed`,
      "evidence",
      `create_settlement · block 7000010 · extrinsic ${ev(1)} · SettlementCreated · observed ${stamp(W.at(3))} UTC · 1 earlier row superseded`,
      "open on subscan",
      `mediator_affirmation · block 7000011 · extrinsic ${ev(2)} · SettlementStatusUpdated, ConfidentialAssets(MediatorAffirmed · observed ${stamp(W.at(3.3))} UTC`,
      "open on subscan",
      "decision recorded: SETTLE · allowed — the platform affirmed against it (level 1)",
      "holds: none",
      // W2 (commit 7, declared): the placeholder retires; the case file's own section stands in its place.
      "exceptions on this settlement: none",
      // W1: no act here — the gate's own sentence in its place.
      "before W1 — the engine's",
      "close the case file",
    ]);
    // CHAIN CHORE 1, decoy (e)'s case-file half: the issuance's decision is
    // the platform affirming against a verdict (level 1), never "the
    // settlement-time verdict" — R-10's raise signs against the order's.
    expect(said.filter((line) => line.startsWith("decision recorded:"))).toEqual([
      "decision recorded: SETTLE · allowed — the platform affirmed against it (level 1)",
    ]);
    expect(said.some((line) => line.endsWith("— the settlement-time verdict"))).toBe(false);
    expect(anchors(html)).toContainEqual(["https://polymesh-testnet.subscan.io/block/7000010", "open on subscan"]);
    expect(anchors(html)).toContainEqual([`${here(slug, W.assets.b.id)}?tab=mediate`, "close the case file"]);
    // The queue stays above the case: opening one hides nothing.
    expect(said).toContain(ROW.sB2);
  });

  it("(e) a refused issuance never reads as the platform affirming — only the operator's hand records one, and it reads as the operator's refusal", () => {
    // MAPPED, NOT RENDERED — declared (chain chore 1 commit 3). No production
    // path refuses an issuance at mediation (the ratchet: a refused order never
    // reaches settle), so no world here plants one; `platform-reject.mts` is
    // the one hand that does. The branch is the pair that diverges most
    // (rule 20), so it is pinned on the mapping the page renders.
    const refusal: CaseVerdict = {
      id: "c2a5e002-00ee-4000-8000-000000000001",
      action: "REFUSE_SETTLEMENT",
      allowed: false,
      reasons: ["GATE_HARNESS_PLATFORM_REJECTION"],
      rulesetVersion: null,
      recordedAt: new Date(0),
    };
    const file = handFile(refusal);
    expect(caseFileView(file).closing[0]).toBe("decision recorded: REFUSE_SETTLEMENT · refused — the operator's refusal");
    // The control: the same file, allowed, is level 1's — under SETTLE, which
    // nothing gates; an INVEST decision waits for the mediator's leg (R-11, C3
    // commit 2, declared), and (g) pins that on the rendered page.
    const settle = { ...refusal, action: "SETTLE", allowed: true, reasons: [] };
    expect(caseFileView({ ...file, settlementVerdict: settle, decision: settle }).closing[0]).toBe(
      "decision recorded: SETTLE · allowed — the platform affirmed against it (level 1)",
    );
  });

  it("R-21's reading, unavailable: the page's own line, and the cause never crosses — the page logs it (W2 addendum 1, ruling 15(a))", () => {
    const refusal: CaseVerdict = {
      id: "c2a5e002-00ee-4000-8000-000000000003",
      action: "REFUSE_SETTLEMENT",
      allowed: false,
      reasons: ["GATE_HARNESS_PLATFORM_REJECTION"],
      rulesetVersion: null,
      recordedAt: new Date(0),
    };
    const cause = "the ruleset could not be read: c2a5e002 probe";
    const view = caseFileView({ ...handFile(refusal), provisional: { unavailable: true, cause } });
    const said = [...view.facts, ...view.closing];
    expect(said).toContain("provisional reading unavailable — the rules could not be read; the decision is unaffected");
    expect(JSON.stringify(view), "the cause is the log's, not the reader's").not.toContain("c2a5e002 probe");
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
    const party = caseFileView({ ...dead, party: true }).facts;
    expect(party).toContain("settlement-time verdict: recorded — the grounds are not shown to a party");
    expect(party.join("\n"), "no word of the attempt, its run or its outcome").not.toMatch(/binds any decision|did not complete|refused|SETTLE/);
    // THE CONTROL: the mediator who is no party reads ruling 8's line — so its absence for the party is an absence of something that renders.
    const seen: CaseVerdict = { id: run.id, action: run.action, allowed: run.allowed, reasons: ["SUBJECT_NOT_VERIFIED"], rulesetVersion: run.rulesetVersion, recordedAt: run.recordedAt };
    const mediator = caseFileView({ ...dead, party: false, settlementVerdict: seen }).facts;
    expect(mediator.some((line) => line.endsWith("by an attempt that did not complete — this run binds any decision (R-21)"))).toBe(true);
  });

  it("(c) a settlement raised by others — one verdict, no order, and the chain's answer beside ours; the refused one still reads as the operator's panel says it", async () => {
    const html = await open("priya", W.tenants.halford.slug, W.assets.b.id, { tab: "mediate", case: S.sB2.id });
    const said = words(html);
    for (const line of [
      "Case file · external · rejected",
      "order: none — raised by others",
      "order-time verdict: none — raised by others",
      "the operator's verdict: REFUSE_SETTLEMENT · refused · reasons: UNKNOWN_COUNTERPARTY · no ruleset",
      "drift: not applicable — raised by others, one verdict",
      "leg 0 · 25 tokens · from Tom T. to someone not on your books · sender affirmed · receiver pending · mediator rejected",
      "the chain's answer beside ours",
      "ours: unauthorized settlement attempted — refused",
      "decision recorded: REFUSE_SETTLEMENT · refused — the operator's refusal",
      // W1: the stranger's stays the operator's queue, refuse-only (D-3).
      "raised by others — the operator's to refuse",
    ]) {
      expect(said, line).toContain(line);
    }
    expect(anchors(html)).toContainEqual(["https://polymesh-testnet.subscan.io/block/7000020", "open on subscan"]);
    // THE CHAIN'S VERB, then the link to where OUR reject landed — as one run of
    // text: static markup merges adjacent text with no separator, so the verb
    // is read with its link rather than as a word of its own (C2 commit 3, declared).
    expect(html).toMatch(/rejected on chain · <a [^>]*href="https:\/\/polymesh-testnet\.subscan\.io\/block\/7000020"/);

    // RECORDED, NOT YET ON CHAIN: ours stands, the chain has not answered.
    const recorded = words(await open("priya", W.tenants.halford.slug, W.assets.b.id, { tab: "mediate", case: S.sB3.id }));
    expect(recorded).toContain("ours: unauthorized settlement attempted — refused");
    expect(recorded).toContain("refused · reject not yet on chain");
    expect(recorded).toContain("evidence: none yet");

    // NOT YET INGESTED: nothing decided, nothing to compare.
    const fresh = words(await open("priya", W.tenants.halford.slug, W.assets.b.id, { tab: "mediate", case: S.sB4.id }));
    expect(fresh).toContain("the operator's verdict: none yet — awaiting a verdict");
    expect(fresh).toContain("legs: not yet read back");
    expect(fresh).toContain("no decision recorded yet");
  });

  it("(c) R-10's case as it stands — Martin's pending issuance on A: both parties affirmed, nothing judged at settlement time", async () => {
    const said = words(await open("martin", W.tenants.halford.slug, W.assets.a.id, { tab: "mediate", case: S.sA1.id }));
    expect(said).toContain("settlement-time verdict: not yet judged");
    expect(said).toContain("drift: not assessable — no settlement-time verdict yet");
    expect(said).toContain(
      `leg 0 · 100 tokens · from ${W.entities.walkthrough.name} to Tom T. · sender affirmed · receiver affirmed · mediator pending`,
    );
    expect(said).toContain("no decision recorded yet");
  });

  it("(c) a case id that is not this asset's opens nothing — another asset's, another operator's, not an id — and the queue stands", async () => {
    for (const asked of [S.sA1.id, S.sC1.id, "not-an-id"]) {
      const html = await open("priya", W.tenants.halford.slug, W.assets.b.id, { tab: "mediate", case: asked });
      expect(html).not.toContain("Case file");
      expect(words(html)).toContain(ROW.sB2);
      expect(html).not.toContain("Walkthrough");
      expect(html).not.toContain(S.sC1.ref.slice(2, 12));
    }
  });

  it("(g) R-11's words — born under INVEST: the queue's grounds, the settlement-time verdict not yet judged, no drift, and the decision line waiting on the mediator's leg; under SETTLE, as today", async () => {
    const slug = W.tenants.halford.slug;
    const queue = words(await open("martin", slug, W.assets.e.id, { tab: "mediate" }));
    expect(queue).toContain(ROW.sE8);
    expect(queue).toContain(ROW.sE3);

    const PENDING = "decision pending — level 1 affirms against the order-time verdict once both parties have affirmed";
    const RECORDED = "decision recorded: INVEST · allowed — the platform affirmed against it (level 1)";
    const pending = words(await open("martin", slug, W.assets.e.id, { tab: "mediate", case: S.sE8.id }));
    expect(pending).toContain("order-time verdict: INVEST · allowed · reasons: none · ruleset c2.1");
    expect(pending).toContain("settlement-time verdict: not yet judged — level 1 judges by the order-time verdict");
    expect(pending).toContain("drift: not assessable — no settlement-time verdict");
    expect(pending).toContain(PENDING);
    expect(pending).not.toContain(RECORDED);

    // THE PAIR THAT DIVERGES MOST (rule 20): the SAME case, its mediator's leg now affirmed — only the decision line moves.
    await owner.query(`update chain_settlement_legs set mediator_status = 'affirmed' where settlement_id = $1`, [S.sE8.id]);
    try {
      const affirmed = words(await open("martin", slug, W.assets.e.id, { tab: "mediate", case: S.sE8.id }));
      expect(affirmed).toContain(RECORDED);
      expect(affirmed).not.toContain(PENDING);
      expect(affirmed).toContain("settlement-time verdict: not yet judged — level 1 judges by the order-time verdict");
      expect(affirmed).toContain("drift: not assessable — no settlement-time verdict");
    } finally {
      await owner.query(`update chain_settlement_legs set mediator_status = 'pending' where settlement_id = $1`, [S.sE8.id]);
    }

    // JUDGED AT SETTLEMENT TIME: every line as C2 wrote it.
    const settle = words(await open("martin", slug, W.assets.e.id, { tab: "mediate", case: S.sE3.id }));
    expect(settle).toContain("settlement-time verdict: SETTLE · allowed · reasons: none · ruleset c2.2");
    expect(settle).toContain("drift: the ruleset changed, c2.1 to c2.2");
    expect(settle).toContain("decision recorded: SETTLE · allowed — the platform affirmed against it (level 1)");
  });

  it("read-only, and in codes — no form, no button, and none of the investor's words on the tab or in a case", async () => {
    const forbidden = await investorWords();
    for (const query of [{ tab: "mediate" }, { tab: "mediate", case: S.sB1.id }, { tab: "mediate", case: S.sB5.id }] as Record<string, string>[]) {
      const page = await open("priya", W.tenants.halford.slug, W.assets.b.id, query);
      // THE TAB, NOT THE PAGE: the header's sign-out is a form, and it is not
      // on the tab (C2 commit 2, declared). Greedy to the last `</section>`,
      // so a case file nested in the tab is inside what is swept.
      const tab = page.match(/<section aria-label="Mediate"[\s\S]*<\/section>/)?.[0] ?? "";
      expect(tab, "the Mediate tab renders").toContain(QUEUE);
      expect(tab).not.toMatch(/<form\b/);
      expect(tab).not.toMatch(/<button\b/);
      for (const word of forbidden) expect(page, `the investor's "${word}"`).not.toContain(word);
    }
  });
});
