/**
 * SPEC-0005 C3 — THE AUDIT TAB, RENDERED (`/o/[slug]/assets/[assetId]?tab=audit`).
 *
 * `modules/platform/__tests__/audit.test.ts` pins `readAudit`'s data. This
 * renders the page that shows it, against rows planted for it, and reads its
 * markup (RENDERED, NOT MAPPED — rule 15):
 *
 *   (f) the tab by seat — Tom, auditor on A, D and E, reads it; Martin on A
 *       holds no auditor seat and sees the ghost; B's exceptions never on A's
 *       tab (A's are pinned to the line); the forged route refused as C1c's
 *       decoy 1 refuses it;
 *   the words — the cap table as at the cursor and at a chosen block, refused
 *       above the cursor; the supply check's four figures and its verdict;
 *       coverage named for the decision; the refusals; the evidence counts
 *       and the six steps named once; the exceptions, newest first, with the
 *       list's shape;
 *   in codes — none of the investor's words (I-8); and, from W2, the tab's
 *       forms each posting the asset page's one action with an act it knows.
 *
 * W2 (commit 8, declared): the tab has hands. Its forms are W2's and pinned
 * by `audit-words.test.tsx`; this file reads the tab WITHOUT them and keeps
 * pinning C3's words — with W2's where they replaced C3's: no read-only line;
 * the diff's two words (none before the first attestation; at a chosen block,
 * shown at the cursor only — ruling 14); the empty list "none raised by the
 * checks · none recorded" and the count by status above a list; a
 * settlement's subject by its tokens and reference (§4.14); and the
 * attestations' section.
 *
 * TWO THINGS ARE STOOD IN FOR, as in the Mediate tab's test: the session and
 * `next/navigation`. `@/modules/platform`, `@/modules/chain` and the database
 * are the real ones. THE CURSOR IS HELD for the file (the harness): block
 * 8,000,400, moved two and a half minutes before the file renders.
 *
 * COMMITTED RED (C3 commit 1): the tab still renders C1c's one sentence;
 * commit 5 builds it and edits nothing here.
 *
 * DESK CHORE 8b (the brief §3.4, §4.6; rulings 6.5–6.7; addendum 1, A1–A5):
 * RE-AIMED AT THE CARDS. The same world and the same facts, read as the tab
 * now draws them: four cards that state their result in the head — *Cap
 * table*, *Supply check*, *Verdict coverage*, *Evidence* — each a record of
 * rows, with its tables behind native disclosures, closed; then *Exceptions*
 * and *Attestations* as tables, each act a link to its page. Amber on every
 * failing state and nowhere on the clean one; NO FORM on the tab (rule 2).
 * The attestation file's words are `auditLinesFor`'s and do not move — pinned
 * by `attestation-file.test.ts` and `audit-floor.test.ts`, unchanged.
 * COMMITTED RED (desk chore 8b commit 1): the tab still draws W2's lines;
 * commit 3 builds the cards, and corrects one expectation of commit 1's —
 * E's issuer, which the old line never named. Commit 4b adds the disclosures'
 * column widths, found at dc8-09.
 *
 * This file's own namespace (rule 27): ids and key bytes `c3a5e003-…`, slugs
 * `c3-audit-page-…`, addresses `…@c3-audit-page.invalid`, chain codes
 * `C3AUDT…`, names `C3 Audit Tab …`.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Pool } from "pg";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ownerPool } from "@/db/__tests__/helpers";
import { truncate } from "../_components/shared";
import { clock } from "../_components/words";
import { cardOf, recordOf, tableOf, hrefsOf, cellText } from "@/test/markup";
import { UNDER_GATE } from "@/test/gate";
import { type HeldCursor, holdCursor } from "@/test/interpreter-cursor";
import { code, SRC } from "@/test/source-scan";
import { mediationWorld, plantMediationWorld, sweepMediationWorld } from "@/test/mediation-world";

const who = vi.hoisted(() => ({ userId: null as string | null, email: "" }));

vi.mock("@/auth", () => ({
  getSession: async () =>
    who.userId === null
      ? null
      : { userId: who.userId, subject: "audit-tab", email: who.email, issuer: "urn:fiamora:test", absoluteExpiry: 0, issuedAt: 0 },
}));

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  redirect: (to: string) => {
    throw new Error(`NEXT_REDIRECT ${to}`);
  },
}));

import AssetPage from "../[slug]/assets/[assetId]/page";

const W = mediationWorld(
  { prefix: "c3a5e003", slug: "c3-audit-page", domain: "c3-audit-page.invalid", code: "C3AUDT", name: "C3 Audit Tab" },
  Date.now() - 10 * 3_600_000,
);
const S = W.settlements;
const CURSOR = 8_000_400n;
type Person = keyof typeof W.people;
const hex = (bytes: Buffer) => `0x${bytes.toString("hex")}`;

/** The cards' fixed words, as the brief and addendum 1 word them. */
const AT_CURSOR = "at block 8,000,400 — the cursor";
// DESK CHORE 8c (§3.5; ruling 6.6): the card's block through num's separators — the file keeps its own spelling.
const CHECKS_AT_CURSOR = "the checks below are at the cursor, block 8,000,400 — a settlement's state is current, not historical";
const NO_ATTESTATION = "no attestation yet — the diff begins with the first";
const DIFF_AT_CURSOR_ONLY = "diff: shown at the cursor only";
const SIX_STEPS = "create · sender · receiver · mediator · claim · counter";
const NO_EXCEPTIONS = "none raised by the checks · none recorded";
const CARDS = ["Cap table", "Supply check", "Verdict coverage", "Evidence", "Exceptions", "Attestations"] as const;
/** F's long gateway error as the tab quotes it: its first line, cut at 160 characters (addendum 2, ruling 6) — written out, not derived. */
const QUOTE_160 = "submit sender_revert_affirmation: the node answered 1010 (Invalid Transaction): the transaction is outdated — its mortal era passed before it was included, and ";
/** The cursor's own clock, held for the file — the supply exception's clock is the cursor's. */
const CURSOR_AT = new Date(Date.now() - 150 * 60_000);

let owner: Pool;
let held: HeldCursor;

async function open(person: Person, slug: string, assetId: string, query: Record<string, string> = {}): Promise<string> {
  who.userId = W.people[person].id;
  who.email = W.people[person].email;
  return renderToStaticMarkup(await AssetPage({ params: Promise.resolve({ slug, assetId }), searchParams: Promise.resolve(query) }));
}

const words = (html: string) =>
  html
    .replace(/<[^>]+>/g, "\n")
    .replaceAll("&#x27;", "'")
    .replaceAll("&quot;", '"')
    .replaceAll("&amp;", "&")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

/** The Audit tab as drawn: everything from its first card to the page's end — the tab is the page's last part. */
const tabOf = (html: string) => {
  const start = html.indexOf('<section aria-label="Cap table"');
  return start < 0 ? "" : html.slice(start, html.indexOf("</main>", start));
};

/** A card's aside, as a reader reads it — the head's second part — and whether it is drawn amber. */
function asideOf(card: string): { text: string; amber: boolean } {
  const head = card.slice(0, card.indexOf("</h2>") >= 0 ? card.indexOf("</div>", card.indexOf("</h2>")) + 6 : 0);
  const aside = head.slice(head.indexOf("</h2>") + 5);
  return { text: cellText(aside.replace(/<a\b[\s\S]*?<\/a>/g, "")), amber: aside.includes("text-amber-800") };
}

/** A record row's lines with their tones: `amber:` where the line is drawn amber, as itself otherwise. */
function tonedRows(card: string): [string, string[]][] {
  return [...card.matchAll(/<dt\b[^>]*>([\s\S]*?)<\/dt>\s*<dd\b[^>]*>([\s\S]*?)<\/dd>/g)].map((m) => [
    cellText(m[1] ?? ""),
    (m[2] ?? "")
      .split(/<\/?(?:p|div|li|br)\b[^>]*>/)
      .filter((piece) => cellText(piece).length > 0)
      .map((piece) => (piece.includes("text-amber-800") ? `amber:${cellText(piece)}` : cellText(piece))),
  ]);
}

/** A disclosure inside a card, by its summary's words: whether it is open, and its table read back. */
function disclosureOf(card: string, summary: string): { open: boolean; heads: string[]; rows: string[][] } | null {
  for (const m of card.matchAll(/<details\b([^>]*)>([\s\S]*?)<\/details>/g)) {
    const said = cellText((m[2] ?? "").match(/<summary\b[^>]*>([\s\S]*?)<\/summary>/)?.[1] ?? "");
    if (said !== summary) continue;
    const table = tableOf(m[2] ?? "");
    return { open: /\bopen\b/.test(m[1] ?? ""), heads: table?.heads ?? [], rows: table?.rows.map((row) => row.cells) ?? [] };
  }
  return null;
}

/** Every disclosure's summary in a card, in order. */
const summariesOf = (card: string) => [...card.matchAll(/<summary\b[^>]*>([\s\S]*?)<\/summary>/g)].map((m) => cellText(m[1] ?? ""));

/** The link in a card's head, by its words: its href — or null where the head draws none. */
function headLinkOf(card: string, text: string): string | null {
  const head = card.slice(0, card.indexOf("</div>", card.indexOf("</h2>")) + 6);
  const link = [...head.matchAll(/<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g)].find((m) => cellText(m[2] ?? "") === text);
  return link ? (link[1] ?? "").replaceAll("&amp;", "&") : null;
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

// UNDER THE GATE ONLY: the world gives A, B, D, E and F on-chain ids (tokenised, addendum 2, ruling 6), which R-6 allows only where no gateway watches.
describe.runIf(UNDER_GATE)("/o/[slug]/assets/[assetId] — the Audit tab: four cards that state their result, the exceptions and attestations as tables; no form (SPEC-0005 C3; desk chore 8b) — under the gate only: the world plants on-chain ids", () => {
  beforeAll(async () => {
    owner = ownerPool();
    await plantMediationWorld(owner, W, { onChainIds: true });
    held = await holdCursor({ interpreter: { block: CURSOR, at: CURSOR_AT } });
  });

  afterAll(async () => {
    try {
      await held?.release();
      const left = await sweepMediationWorld(owner, W);
      expect(left, "this file leaves nothing behind, counted by its marks").toEqual({
        tenants: 0, users: 0, chain_assets: 0, settlements: 0, investor_accounts: 0, issuer_accounts: 0, verdicts: 0, orders: 0, holdings: 0, jobs: 0,
      });
    } finally {
      await owner.end();
    }
  });

  const slug = () => W.tenants.halford.slug;
  const assetAt = (assetId: string) => `/o/${slug()}/assets/${assetId}`;
  const actAt = (assetId: string, key: string, act: string) => `${assetAt(assetId)}/exceptions/${encodeURIComponent(key)}/${act}`;
  /** A settlement's case, the page an Audit tab reference opens (desk chore 8c, §4) — spelled here, the contract. */
  const caseAt = (assetId: string, settlementId: string) => `${assetAt(assetId)}/cases/${settlementId}`;
  /** An absent side's words (desk chore 8c, §3.5). */
  const NOTHING = "nothing of ours";

  it("(f) the auditor reads the clean audit — Tom on D: six cards, each its result in its head, nothing amber; the tables closed behind their disclosures", async () => {
    const html = await open("tom", slug(), W.assets.d.id, { tab: "audit" });
    expect(html).toMatch(/<a [^>]*aria-current="page"[^>]*>Audit<\/a>/);
    const tab = tabOf(html);
    expect([...tab.matchAll(/<section aria-label="([^"]*)"/g)].map((m) => m[1]), "the six cards, in the drawing's order").toEqual([...CARDS]);
    expect(tab, "the clean audit: nothing amber").not.toContain("text-amber-800");

    const cap = cardOf(html, "Cap table");
    expect(asideOf(cap)).toEqual({ text: AT_CURSOR, amber: false });
    expect(tonedRows(cap)).toEqual([
      ["holders", ["2 holders"]],
      ["unissued", [`935 of 1,000 — with ${W.entities.walkthrough.name}`]],
      ["since attested", [NO_ATTESTATION]],
    ]);
    // A2: NATIVE, CLOSED, THE TABLE IN THE MARKUP WHETHER OPEN OR NOT.
    expect(disclosureOf(cap, "Show the holders")).toEqual({
      open: false,
      heads: ["Holder", "Tokens"],
      rows: [["Tom T.", "55"], [`a holder known only by key ${truncate(hex(W.keys.stranger))}`, "10"]],
    });

    const supply = cardOf(html, "Supply check");
    expect(asideOf(supply)).toEqual({ text: "the four agree", amber: false });
    expect(tonedRows(supply)).toEqual([
      ["declared", ["1,000 — the platform"]],
      ["chain-reported", ["1,000 — read back from the chain"]],
      ["settled", ["65"]],
      ["in positions", ["65"]],
    ]);

    const coverage = cardOf(html, "Verdict coverage");
    expect(asideOf(coverage)).toEqual({ text: "2 of 2 carry their decision", amber: false });
    expect(tonedRows(coverage)).toEqual([
      ["settled", ["2 — every one carries the decision that signed it"]],
      ["refusals", ["none, no revert owed"]],
    ]);
    expect(summariesOf(coverage), "no refusals: nothing to open").toEqual(["Show the 2 settled"]);
    // A5, §D'S LESSON (desk chore 8b commit 4b, found at dc8-09): the half card's columns at their widest — Tokens 52,
    // Reference 157, so the short form never wraps after its ellipsis; Decision the rest. Asked of the rendered <col>s.
    const settledCols = [...(coverage.match(/<details\b[\s\S]*?<\/details>/)?.[0] ?? "").matchAll(/<col\b([^>]*)\/>/g)].map(
      (m) => m[1]?.match(/width:calc\((\d+px) \+ 1rem\)/)?.[1] ?? "rest",
    );
    expect(settledCols).toEqual(["52px", "157px", "rest"]);
    expect(disclosureOf(coverage, "Show the 2 settled")).toEqual({
      open: false,
      heads: ["Tokens", "Reference", "Decision"],
      // DESK CHORE 8c (§3.5; ruling 6.6): THE DECISION STACKED — who and the verdict, the action and the reason beneath.
      rows: [
        ["40", truncate(S.sD1.ref), "at settlement time · allowed SETTLE — the operator's recovery"],
        ["25", truncate(S.sD2.ref), "level 1 · allowed INVEST — affirmed against the order-time verdict"],
      ],
    });
    // THE REFERENCE OPENS THE CASE (§4; ruling 6.1) — the auditor reads it, read-only; and the second line muted.
    const settledTable = tableOf(coverage.match(/<details\b[\s\S]*?<\/details>/)?.[0] ?? "");
    expect(settledTable?.rows.map((row) => hrefsOf(row.html))).toEqual([[caseAt(W.assets.d.id, S.sD1.id)], [caseAt(W.assets.d.id, S.sD2.id)]]);
    expect(settledTable?.rows[0]?.html).toMatch(/<span class="text-neutral-600">SETTLE — the operator&#x27;s recovery<\/span>/);

    const evidence = cardOf(html, "Evidence");
    expect(asideOf(evidence)).toEqual({ text: "nothing missing", amber: false });
    expect(tonedRows(evidence)).toEqual([
      ["settlements", ["2 · 12 steps expected · 12 present"]],
      ["the six steps", [SIX_STEPS]],
    ]);

    const exceptions = cardOf(html, "Exceptions");
    expect(asideOf(exceptions)).toEqual({ text: NO_EXCEPTIONS, amber: false });
    expect(tableOf(exceptions), "none raised: no table").toBeNull();
    expect(headLinkOf(exceptions, "Record an exception")).toBe(`${assetAt(W.assets.d.id)}/exceptions/new`);

    const attestations = cardOf(html, "Attestations");
    expect(asideOf(attestations)).toEqual({ text: "none yet", amber: false });
    expect(headLinkOf(attestations, "Attest")).toBe(`${assetAt(W.assets.d.id)}/attestations/new`);
  });

  // DESK CHORE 9 (the order §0.7; addendum 1, G): THE CARD'S FOOT a link to the Holders tab — live for the auditor (§0.4)
  // — and no disclosure of its own; the card's rows stand.
  it("the Cap table card's foot — Show the holders a link to the Holders tab, and no disclosure (desk chore 9)", async () => {
    const cap = cardOf(await open("tom", slug(), W.assets.d.id, { tab: "audit" }), "Cap table");
    expect(cap).toContain(`<a href="/o/${slug()}/assets/${W.assets.d.id}?tab=holders" class="text-neutral-900 underline underline-offset-4">Show the holders</a>`);
    expect(cap).not.toContain("<details");
    expect(tonedRows(cap).map(([key]) => key)).toEqual(["holders", "unissued", "since attested"]);
  });

  it("the cap table at a block — chosen below the cursor, before the first claim, refused above the cursor; *the checks* said where the card is not at the cursor, and the checks stay there", async () => {
    const middle = cardOf(await open("tom", slug(), W.assets.d.id, { tab: "audit", block: "8000200" }), "Cap table");
    expect(asideOf(middle)).toEqual({ text: "at block 8,000,200 — chosen", amber: false });
    expect(tonedRows(middle)).toEqual([
      ["holders", ["one — Tom T. · 65"]],
      ["unissued", [`935 of 1,000 — with ${W.entities.walkthrough.name}`]],
      ["since attested", [DIFF_AT_CURSOR_ONLY]],
      ["the checks", [CHECKS_AT_CURSOR]],
    ]);

    const beforeHtml = await open("tom", slug(), W.assets.d.id, { tab: "audit", block: "8000099" });
    const before = cardOf(beforeHtml, "Cap table");
    expect(tonedRows(before)).toEqual([
      ["holders", ["none yet"]],
      ["unissued", [`1,000 of 1,000 — with ${W.entities.walkthrough.name}`]],
      ["since attested", [DIFF_AT_CURSOR_ONLY]],
      ["the checks", [CHECKS_AT_CURSOR]],
    ]);
    expect(summariesOf(before), "no holders: nothing to open").toEqual([]);
    // THE CHECKS DO NOT FOLLOW THE BLOCK: still 65 in positions, at the cursor.
    expect(tonedRows(cardOf(beforeHtml, "Supply check"))).toContainEqual(["in positions", ["65"]]);

    // ABOVE THE CURSOR: the reader's own ask — muted, never amber (A1).
    const above = cardOf(await open("tom", slug(), W.assets.d.id, { tab: "audit", block: "9000000" }), "Cap table");
    expect(asideOf(above)).toEqual({
      text: "block 9,000,000 is above the projection's cursor, block 8,000,400 — the projection cannot answer past what it has read",
      amber: false,
    });
    expect(tonedRows(above)).toEqual([["the checks", [CHECKS_AT_CURSOR]]]);

    // NOT A BLOCK: ignored like any view state the page cannot use — the cursor, as if unasked.
    expect(asideOf(cardOf(await open("tom", slug(), W.assets.d.id, { tab: "audit", block: "8,000,200" }), "Cap table")).text).toBe(AT_CURSOR);
  });

  it("(f) the exceptions — Tom on E: amber on every failing check; the coverage and refusals behind their disclosures; the six exceptions a table, newest first, each open with Explain and Close", async () => {
    const html = await open("tom", slug(), W.assets.e.id, { tab: "audit" });
    const E = W.assets.e.id;

    const cap = cardOf(html, "Cap table");
    expect(asideOf(cap)).toEqual({ text: AT_CURSOR, amber: false });
    expect(tonedRows(cap)).toEqual([
      ["holders", ["none yet"]],
      // E IS RIVERSIDE'S (desk chore 8b commit 3, a decoy's own error, corrected): the line named no issuer with no holder, the card always does.
      ["unissued", [`500 of 500 — with ${W.entities.riverside.name}`]],
      ["since attested", [NO_ATTESTATION]],
    ]);

    const supply = cardOf(html, "Supply check");
    expect(asideOf(supply)).toEqual({ text: "the four do not agree", amber: true });
    expect(tonedRows(supply)).toEqual([
      ["declared", ["500 — the platform"]],
      ["chain-reported", ["500 — read back from the chain"]],
      ["settled", ["47"]],
      ["in positions", ["0"]],
    ]);

    const coverage = cardOf(html, "Verdict coverage");
    expect(asideOf(coverage)).toEqual({ text: "1 of 3 settled without a recorded decision", amber: true });
    expect(tonedRows(coverage)).toEqual([
      ["settled", ["3 — 2 carry the decision that signed them"]],
      ["refusals", ["amber:3 — 2 reverts completed, 1 not"]],
    ]);
    expect(disclosureOf(coverage, "Show the 3 settled")?.rows).toEqual([
      ["20", truncate(S.sE1.ref), "level 1 · allowed INVEST — affirmed against the order-time verdict"],
      ["15", truncate(S.sE2.ref), "settled without a recorded decision"],
      ["12", truncate(S.sE3.ref), "at settlement time · allowed SETTLE — the operator's recovery"],
    ]);
    // A3: THE UNCOVERED ROW AMBER, ONE LINE — the row that makes the aside amber; the covered rows plain.
    const eSettled = tableOf(coverage.match(/<details\b[\s\S]*?<\/details>/)?.[0] ?? "");
    expect(eSettled?.rows.map((row) => row.html.includes("text-amber-800"))).toEqual([false, true, false]);
    // A5: EACH SIDE IN ITS COLUMN, WITHOUT ITS NAME — the head says the side.
    expect(disclosureOf(coverage, "Show the refusals")).toEqual({
      open: false,
      heads: ["Tokens", "Reference", "Sender", "Receiver"],
      rows: [
        // DESK CHORE 8c (§3.5): AN ABSENT SIDE SAYS SO — never an empty cell.
        ["7", truncate(S.sE4.ref), `revert not completed — the revert job failed after 3 attempts: the job's last error: "no recorded mediator seat"`, NOTHING],
        ["6", truncate(S.sE5.ref), "revert completed", NOTHING],
        ["5", truncate(S.sE6.ref), "revert completed", NOTHING],
      ],
    });

    const evidence = cardOf(html, "Evidence");
    expect(asideOf(evidence)).toEqual({ text: "3 steps missing", amber: true });
    expect(tonedRows(evidence)).toEqual([
      ["settlements", ["8 · 29 steps expected · 26 present"]],
      ["the six steps", [SIX_STEPS]],
      [
        "missing",
        [
          `amber:${truncate(S.sE1.ref)} · missing receiver_claim`,
          `amber:${truncate(S.sE3.ref)} · missing mediator_affirmation`,
          // A REVERTED SIDE WAS AN AFFIRMED ONE (addendum 2, ruling 6).
          `amber:${truncate(S.sE5.ref)} · missing sender_affirmation`,
        ],
      ],
    ]);

    const exceptions = cardOf(html, "Exceptions");
    expect(asideOf(exceptions)).toEqual({ text: "6 open", amber: true });
    const table = tableOf(exceptions);
    expect(table?.heads).toEqual(["Finding", "Settlement", "State", "When", ""]);
    expect(table?.rows.map((row) => row.cells.slice(0, 3))).toEqual([
      ["supply · settled 47 · in positions 0 — the register is short of the settlements by 47", "the asset", "open"],
      ["evidence · evidence missing: sender_affirmation", `6 tokens ${truncate(S.sE5.ref)}`, "open"],
      [`revert · refusal without a completed revert — sender: the revert job failed after 3 attempts: the job's last error: "no recorded mediator seat"`, `7 tokens ${truncate(S.sE4.ref)}`, "open"],
      ["evidence · evidence missing: mediator_affirmation", `12 tokens ${truncate(S.sE3.ref)}`, "open"],
      ["coverage · settled without a recorded decision", `15 tokens ${truncate(S.sE2.ref)}`, "open"],
      ["evidence · evidence missing: receiver_claim", `20 tokens ${truncate(S.sE1.ref)}`, "open"],
    ]);
    // THE STATE A PILL (`PillWord`'s `ExceptionStatus`); THE SUPPLY'S CLOCK THE CURSOR'S; THE ACTS LINKS, the key encoded once.
    expect(table?.rows[0]?.html).toMatch(/<span class="rounded-full[^"]*">open<\/span>/);
    expect(table?.rows[0]?.cells[3]).toBe(clock(CURSOR_AT));
    const keys = [
      "supply:positions-vs-settled",
      `evidence:${S.sE5.id}:sender_affirmation`,
      `revert:${S.sE4.id}:sender`,
      `evidence:${S.sE3.id}:mediator_affirmation`,
      `coverage:${S.sE2.id}`,
      `evidence:${S.sE1.id}:receiver_claim`,
    ];
    expect(table?.rows.map((row) => row.cells[4])).toEqual(keys.map(() => "Explain Close"));
    // DESK CHORE 8c (§4; ruling 6.1): A SETTLEMENT'S SUBJECT OPENS ITS CASE — the asset's is no case, so no link.
    const subjects = [null, S.sE5.id, S.sE4.id, S.sE3.id, S.sE2.id, S.sE1.id];
    expect(table?.rows.map((row) => hrefsOf(row.html))).toEqual(
      keys.map((key, i) => [...(subjects[i] ? [caseAt(E, subjects[i]!)] : []), actAt(E, key, "explain"), actAt(E, key, "close")]),
    );

    const attestations = cardOf(html, "Attestations");
    expect(asideOf(attestations)).toEqual({ text: "none yet", amber: false });
  });

  it("the review's decoys, in cards — Tom on F: another entity a holder; each coverage gap named for its conjunct; every refusal state, its side in its column; the gateway's error quoted and bounded; G not tokenised, one card", async () => {
    const html = await open("tom", slug(), W.assets.f.id, { tab: "audit" });
    const cap = cardOf(html, "Cap table");
    expect(tonedRows(cap)).toEqual([
      ["holders", ["2 holders"]],
      ["unissued", [`970 of 1,000 — with ${W.entities.walkthrough.name}`]],
      ["since attested", [NO_ATTESTATION]],
    ]);
    expect(disclosureOf(cap, "Show the holders")?.rows).toEqual([["Tom T.", "20"], [W.entities.riverside.name, "10"]]);

    const supply = cardOf(html, "Supply check");
    expect(asideOf(supply)).toEqual({ text: "the four do not agree", amber: true });
    expect(tonedRows(supply)).toContainEqual(["chain-reported", ["900 — read back from the chain"]]);

    const coverage = cardOf(html, "Verdict coverage");
    expect(asideOf(coverage)).toEqual({ text: "3 of 3 settled without a recorded decision", amber: true });
    expect(tonedRows(coverage)).toEqual([
      ["settled", ["3 — none carries the decision that signed them"]],
      ["refusals", ["amber:6 — 1 revert completed, 1 in progress, 1 owed none, 3 not"]],
    ]);
    expect(disclosureOf(coverage, "Show the 3 settled")?.rows).toEqual([
      ["11", truncate(S.sF1.ref), "settled against a refusal (SETTLE · refused)"],
      ["12", truncate(S.sF2.ref), "settled without a recorded decision"],
      ["13", truncate(S.sF3.ref), "settled without the mediator's affirmation recorded"],
    ]);
    // A5: A REFUSAL THAT OWED NONE SAYS SO IN SENDER (ruling 36's shape); DESK CHORE 8c (§3.5): A SIDE NOT OURS SAYS
    // `nothing of ours`, muted — never an empty cell, the not-owed row's Receiver too.
    expect(disclosureOf(coverage, "Show the refusals")?.rows).toEqual([
      ["14", truncate(S.sF4.ref), `revert not completed — the revert job failed after 2 attempts: the job's last error: "${QUOTE_160}"…`, "revert completed"],
      ["15", truncate(S.sF5.ref), NOTHING, `revert not completed — the revert job failed after 3 attempts: the job's last error: "no recorded mediator seat"`],
      ["33", truncate(S.sF6.ref), "revert not completed — no revert job", NOTHING],
      ["18", truncate(S.sF7.ref), "revert in progress — the revert job is queued", NOTHING],
      ["19", truncate(S.sF8.ref), "no revert owed — nothing of ours was affirmed", NOTHING],
      ["21", truncate(S.sF9.ref), "revert completed", NOTHING],
    ]);
    // A3: THE THREE UNCOVERED, AMBER — each a line of its own, the card's amber found in its row.
    const fSettled = tableOf(coverage.match(/<details\b[\s\S]*?<\/details>/)?.[0] ?? "");
    expect(fSettled?.rows.map((row) => row.html.includes("text-amber-800"))).toEqual([true, true, true]);

    const exceptions = tableOf(cardOf(html, "Exceptions"));
    expect(exceptions?.rows.map((row) => row.cells[0])).toContain(
      `revert · refusal without a completed revert — sender: the revert job failed after 2 attempts: the job's last error: "${QUOTE_160}"…`,
    );
    // QUOTED, NEVER REWORDED — AND BOUNDED: the error's second line is nowhere on the page.
    expect(html).not.toContain("Caused by");

    // G: a chain row whose burst never gave it an id — the one sentence in the Cap table's card, and no other card.
    const g = await open("tom", slug(), W.assets.g.id, { tab: "audit" });
    expect([...tabOf(g).matchAll(/<section aria-label="([^"]*)"/g)].map((m) => m[1])).toEqual(["Cap table"]);
    expect(recordOf(cardOf(g, "Cap table"))).toEqual([]);
    expect(cellText(cardOf(g, "Cap table"))).toBe("Cap table Not tokenised — nothing on chain to audit.");
  });

  it("(f) by seat — Tom reads A's audit and nothing of B's; Martin on A sees the ghost; the forged route is refused as C1c's decoy 1 refuses it", async () => {
    // THE POSITIVE CONTROL: B's auditor reads B's own refusal — so its absence on A is an absence of something that renders.
    const b = tableOf(cardOf(await open("priya", slug(), W.assets.b.id, { tab: "audit" }), "Exceptions"));
    expect(b?.rows.map((row) => row.cells.slice(0, 2))).toContainEqual(["revert · refusal without a completed revert — sender: no revert job", `25 tokens ${truncate(S.sB2.ref)}`]);

    // A'S EXCEPTIONS, PINNED TO THE ROW: its own supply readback and nothing else.
    // ASKED FOR BY NAME: the page opens on Overview since desk chore 4, whatever seats are held.
    const aHtml = await open("tom", slug(), W.assets.a.id, { tab: "audit" });
    const a = cardOf(aHtml, "Exceptions");
    expect(asideOf(a)).toEqual({ text: "1 open", amber: true });
    expect(tableOf(a)?.rows.map((row) => row.cells.slice(0, 3))).toEqual([["supply · chain-reported not yet read back", "the asset", "open"]]);
    const supply = cardOf(aHtml, "Supply check");
    expect(asideOf(supply)).toEqual({ text: "not agreed — the chain's figure is not yet read back", amber: true });
    // A FACT THE RECORD DOES NOT HOLD, SAID SO: muted, never amber (the charter's §2a rule 5).
    expect(supply).toMatch(/<span class="text-neutral-600">not yet read back<\/span>/);
    expect(tonedRows(supply)).toEqual([
      ["declared", ["5,000 — the platform"]],
      ["chain-reported", ["not yet read back"]],
      ["settled", ["0"]],
      ["in positions", ["0"]],
    ]);

    // MARTIN ISSUES AND MEDIATES A, and audits nothing: the ghost, asked for by address or not — and standing
    // whatever the query asks (`ghosts: "hidden"`, desk chore 5, addendum 3).
    for (const query of [{}, { tab: "audit" }, { tab: "audit", block: "8000200" }, { tab: "audit", ghosts: "hidden" }] as Record<string, string>[]) {
      const html = await open("martin", slug(), W.assets.a.id, query);
      expect(words(html)).toContain("Audit · no seat");
      expect(html).not.toMatch(/<a [^>]*>Audit<\/a>/);
      for (const title of CARDS.slice(0, 4)) expect(html).not.toContain(`aria-label="${title}"`);
      expect(html).not.toContain("Cap table");
      expect(html).not.toContain("Supply check");
    }

    // THE FORGED ROUTE: another operator's address, an id that is nobody's, an id that is not one — and B, where Tom holds no seat.
    await expect(open("tom", W.tenants.abc.slug, W.assets.a.id, { tab: "audit" })).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(open("tom", slug(), "00000000-0000-4000-8000-000000000000", { tab: "audit" })).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(open("tom", slug(), "not-an-id", { tab: "audit" })).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(open("tom", slug(), W.assets.b.id, { tab: "audit" })).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("in codes — none of the investor's words; and NO FORM on the tab: every act a page of its own (rule 2)", async () => {
    const forbidden = await investorWords();
    for (const asset of [W.assets.d.id, W.assets.e.id]) {
      const tab = tabOf(await open("tom", slug(), asset, { tab: "audit" }));
      expect(tab, "the Audit tab renders").toContain("Cap table");
      for (const word of forbidden) expect(tab, `the investor's "${word}"`).not.toContain(word);
      expect(tab).not.toMatch(/<form\b/);
      expect(tab).not.toMatch(/<button\b/);
      expect(tab).not.toMatch(/<(?:input|select|textarea)\b/);
    }
  });
});
