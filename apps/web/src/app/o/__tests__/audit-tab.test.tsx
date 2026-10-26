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

/** The tab's fixed lines, as the brief words them where it does. */
// TWO AND A HALF HOURS BACK, read as "2 h": half an hour of slack before a slow run reads "3 h" (the C3 review, nit 11).
const AT_CURSOR = "as at block 8000400 — the projection's cursor, 2 h ago";
const CHECKS_AT_CURSOR = "the checks below are at the cursor, block 8000400 — a settlement's state is current, not historical";
const NO_ATTESTATION = "no attestation yet — the diff begins with the first";
const DIFF_AT_CURSOR_ONLY = "diff: shown at the cursor only";
const SIX_STEPS = "the six steps: create · sender · receiver · mediator · claim · counter";
const NO_EXCEPTIONS = "none raised by the checks · none recorded";
const NO_ATTESTATIONS = ["Attestations", "attestations: none yet"] as const;
/** F's long gateway error as the tab quotes it: its first line, cut at 160 characters (addendum 2, ruling 6) — written out, not derived. */
const QUOTE_160 = "submit sender_revert_affirmation: the node answered 1010 (Invalid Transaction): the transaction is outdated — its mortal era passed before it was included, and ";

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

/** The Audit tab's own lines — the section, not the page around it — without its forms, which are W2's (audit-words.test.tsx). */
const auditOf = (html: string) =>
  words((html.match(/<section aria-label="Audit"[\s\S]*<\/section>/)?.[0] ?? "").replace(/<form\b[\s\S]*?<\/form>/g, "\n"));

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
describe.runIf(UNDER_GATE)("/o/[slug]/assets/[assetId] — the Audit tab: the cap table at a block, the four checks, the exceptions; read-only (SPEC-0005 C3) — under the gate only: the world plants on-chain ids", () => {
  beforeAll(async () => {
    owner = ownerPool();
    await plantMediationWorld(owner, W, { onChainIds: true });
    held = await holdCursor({ interpreter: { block: CURSOR, at: new Date(Date.now() - 150 * 60_000) } });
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

  it("(f) the auditor reads the clean audit — Tom on D at the cursor: the cap table, the four agreeing, coverage named, every step evidenced, no exception", async () => {
    const html = await open("tom", slug(), W.assets.d.id, { tab: "audit" });
    expect(html).toMatch(/<a [^>]*aria-current="page"[^>]*>Audit<\/a>/);
    expect(auditOf(html)).toEqual([
      "Cap table",
      AT_CURSOR,
      CHECKS_AT_CURSOR,
      "2 holders",
      "Tom T. · 55",
      `a holder known only by key ${truncate(hex(W.keys.stranger))} · 10`,
      `unissued 935 of 1,000 — with ${W.entities.walkthrough.name}`,
      NO_ATTESTATION,
      "Supply check",
      "declared 1,000 (the platform) · chain-reported 1,000 (read back from the chain) · settled 65 (the asset's settled platform settlements) · in positions 65 · the four agree",
      "Verdict coverage",
      "2 settled · 2 carry the decision that signed them",
      `40 tokens · ${truncate(S.sD1.ref)} · judged at settlement time (SETTLE · allowed, the operator's recovery)`,
      `25 tokens · ${truncate(S.sD2.ref)} · level 1 — affirmed against the order-time verdict (INVEST · allowed)`,
      "refusals: none, no revert owed",
      "Evidence completeness",
      "2 settlements · 12 steps expected · 12 present with block hashes",
      SIX_STEPS,
      "Nothing missing.",
      "Exceptions",
      NO_EXCEPTIONS,
      ...NO_ATTESTATIONS,
    ]);
  });

  it("the cap table at a block — chosen below the cursor, before the first claim, and refused above the cursor; the checks stay at the cursor", async () => {
    const middle = auditOf(await open("tom", slug(), W.assets.d.id, { tab: "audit", block: "8000200" }));
    expect(middle.slice(0, 7)).toEqual([
      "Cap table",
      "as at block 8000200 — chosen",
      CHECKS_AT_CURSOR,
      "one holder — Tom T. · 65",
      `unissued 935 of 1,000 — with ${W.entities.walkthrough.name}`,
      DIFF_AT_CURSOR_ONLY,
      "Supply check",
    ]);

    const before = auditOf(await open("tom", slug(), W.assets.d.id, { tab: "audit", block: "8000099" }));
    expect(before.slice(0, 6)).toEqual([
      "Cap table", "as at block 8000099 — chosen", CHECKS_AT_CURSOR, "no holders yet — 1,000 unissued", DIFF_AT_CURSOR_ONLY, "Supply check",
    ]);
    // THE CHECKS DO NOT FOLLOW THE BLOCK: still 65 in positions, at the cursor.
    expect(before).toContain(
      "declared 1,000 (the platform) · chain-reported 1,000 (read back from the chain) · settled 65 (the asset's settled platform settlements) · in positions 65 · the four agree",
    );

    const above = auditOf(await open("tom", slug(), W.assets.d.id, { tab: "audit", block: "9000000" }));
    expect(above.slice(0, 4)).toEqual([
      "Cap table",
      "block 9000000 is above the projection's cursor, block 8000400 — the projection cannot answer past what it has read",
      CHECKS_AT_CURSOR,
      "Supply check",
    ]);

    // NOT A BLOCK: ignored like any view state the page cannot use — the cursor, as if unasked.
    const junk = auditOf(await open("tom", slug(), W.assets.d.id, { tab: "audit", block: "8,000,200" }));
    expect(junk[1]).toBe(AT_CURSOR);
  });

  it("(f) the exceptions — Tom on E: the register short, coverage's gap, the failed revert, the missing steps; newest first, each open", async () => {
    expect(auditOf(await open("tom", slug(), W.assets.e.id, { tab: "audit" }))).toEqual([
      "Cap table",
      AT_CURSOR,
      CHECKS_AT_CURSOR,
      "no holders yet — 500 unissued",
      NO_ATTESTATION,
      "Supply check",
      "declared 500 (the platform) · chain-reported 500 (read back from the chain) · settled 47 (the asset's settled platform settlements) · in positions 0 · the four do not agree",
      "Verdict coverage",
      "3 settled · 2 carry the decision that signed them",
      `20 tokens · ${truncate(S.sE1.ref)} · level 1 — affirmed against the order-time verdict (INVEST · allowed)`,
      `15 tokens · ${truncate(S.sE2.ref)} · settled without a recorded decision`,
      `12 tokens · ${truncate(S.sE3.ref)} · judged at settlement time (SETTLE · allowed, the operator's recovery)`,
      "refusals: 3 — 2 reverts completed, 1 not",
      `7 tokens · ${truncate(S.sE4.ref)} · sender: revert not completed — the revert job failed after 3 attempts: the job's last error: "no recorded mediator seat"`,
      `6 tokens · ${truncate(S.sE5.ref)} · sender: revert completed`,
      `5 tokens · ${truncate(S.sE6.ref)} · sender: revert completed`,
      "Evidence completeness",
      "8 settlements · 29 steps expected · 26 present with block hashes",
      SIX_STEPS,
      `${truncate(S.sE1.ref)} · missing receiver_claim`,
      `${truncate(S.sE3.ref)} · missing mediator_affirmation`,
      // A REVERTED SIDE WAS AN AFFIRMED ONE (addendum 2, ruling 6).
      `${truncate(S.sE5.ref)} · missing sender_affirmation`,
      "Exceptions",
      "6 open",
      "supply · the asset · block 8000400 · settled 47 · in positions 0 — the register is short of the settlements by 47 · open",
      `evidence · 6 tokens · ${truncate(S.sE5.ref)} · block 8000400 · evidence missing: sender_affirmation · open`,
      `revert · 7 tokens · ${truncate(S.sE4.ref)} · block 8000400 · refusal without a completed revert — sender: the revert job failed after 3 attempts: the job's last error: "no recorded mediator seat" · open`,
      `evidence · 12 tokens · ${truncate(S.sE3.ref)} · block 8000400 · evidence missing: mediator_affirmation · open`,
      `coverage · 15 tokens · ${truncate(S.sE2.ref)} · block 8000400 · settled without a recorded decision · open`,
      `evidence · 20 tokens · ${truncate(S.sE1.ref)} · block 8000400 · evidence missing: receiver_claim · open`,
      ...NO_ATTESTATIONS,
    ]);
  });

  it("the review's decoys, in words — Tom on F: another entity a holder, the declared remainder; each coverage gap named for its conjunct; every refusal state, side by side; the gateway's error quoted and bounded; G not tokenised", async () => {
    const lines = auditOf(await open("tom", slug(), W.assets.f.id, { tab: "audit" }));
    const between = (from: string, to: string) => lines.slice(lines.indexOf(from), lines.indexOf(to));
    expect(between("Cap table", "Supply check")).toEqual([
      "Cap table",
      AT_CURSOR,
      CHECKS_AT_CURSOR,
      "2 holders",
      "Tom T. · 20",
      `${W.entities.riverside.name} · 10`,
      `unissued 970 of 1,000 — with ${W.entities.walkthrough.name}`,
      NO_ATTESTATION,
    ]);
    expect(lines).toContain(
      "declared 1,000 (the platform) · chain-reported 900 (read back from the chain) · settled 36 (the asset's settled platform settlements) · in positions 30 · the four do not agree",
    );
    expect(between("Verdict coverage", "Evidence completeness")).toEqual([
      "Verdict coverage",
      "3 settled · 0 carry the decision that signed them",
      `11 tokens · ${truncate(S.sF1.ref)} · settled against a refusal (SETTLE · refused)`,
      `12 tokens · ${truncate(S.sF2.ref)} · settled without a recorded decision`,
      `13 tokens · ${truncate(S.sF3.ref)} · settled without the mediator's affirmation recorded`,
      "refusals: 6 — 1 revert completed, 1 in progress, 1 owed none, 3 not",
      `14 tokens · ${truncate(S.sF4.ref)} · sender: revert not completed — the revert job failed after 2 attempts: the job's last error: "${QUOTE_160}"… · receiver: revert completed`,
      `15 tokens · ${truncate(S.sF5.ref)} · receiver: revert not completed — the revert job failed after 3 attempts: the job's last error: "no recorded mediator seat"`,
      `33 tokens · ${truncate(S.sF6.ref)} · sender: revert not completed — no revert job`,
      `18 tokens · ${truncate(S.sF7.ref)} · sender: revert in progress — the revert job is queued`,
      `19 tokens · ${truncate(S.sF8.ref)} · no revert owed — nothing of ours was affirmed`,
      `21 tokens · ${truncate(S.sF9.ref)} · sender: revert completed`,
    ]);
    expect(lines).toContain(
      `revert · 14 tokens · ${truncate(S.sF4.ref)} · block 8000400 · refusal without a completed revert — sender: the revert job failed after 2 attempts: the job's last error: "${QUOTE_160}"… · open`,
    );
    // QUOTED, NEVER REWORDED — AND BOUNDED: the error's second line is nowhere on the page.
    expect(await open("tom", slug(), W.assets.f.id, { tab: "audit" })).not.toContain("Caused by");
    // G: a chain row whose burst never gave it an id — "Not tokenised", as its card says "not yet tokenised".
    expect(auditOf(await open("tom", slug(), W.assets.g.id, { tab: "audit" }))).toEqual(["Cap table", "Not tokenised — nothing on chain to audit."]);
  });

  it("(f) by seat — Tom reads A's audit and nothing of B's; Martin on A sees the ghost; the forged route is refused as C1c's decoy 1 refuses it", async () => {
    // THE POSITIVE CONTROL: B's auditor reads B's own refusal — so its absence on A is an absence of something that renders.
    const b = auditOf(await open("priya", slug(), W.assets.b.id, { tab: "audit" }));
    expect(b).toContain(`revert · 25 tokens · ${truncate(S.sB2.ref)} · block 8000400 · refusal without a completed revert — sender: no revert job · open`);

    // A'S EXCEPTIONS, PINNED TO THE LINE: its own supply readback and nothing else.
    // ASKED FOR BY NAME: the page opens on Overview since desk chore 4, whatever seats are held.
    const a = auditOf(await open("tom", slug(), W.assets.a.id, { tab: "audit" }));
    expect(a.slice(a.indexOf("Exceptions"))).toEqual([
      "Exceptions",
      "1 open",
      "supply · the asset · block 8000400 · chain-reported not yet read back · open",
      ...NO_ATTESTATIONS,
    ]);
    expect(a).toContain(
      "declared 5,000 (the platform) · chain-reported not yet read back · settled 0 (the asset's settled platform settlements) · in positions 0 · not agreed — the chain's figure is not yet read back",
    );

    // MARTIN ISSUES AND MEDIATES A, and audits nothing: the ghost, asked for by address or not — and standing
    // whatever the query asks (`ghosts: "hidden"`, desk chore 5, addendum 3).
    for (const query of [{}, { tab: "audit" }, { tab: "audit", block: "8000200" }, { tab: "audit", ghosts: "hidden" }] as Record<string, string>[]) {
      const html = await open("martin", slug(), W.assets.a.id, query);
      expect(words(html)).toContain("Audit · no seat");
      expect(html).not.toMatch(/<a [^>]*>Audit<\/a>/);
      expect(html).not.toContain('aria-label="Audit"');
      expect(html).not.toContain("Cap table");
      expect(html).not.toContain("Supply check");
    }

    // THE FORGED ROUTE: another operator's address, an id that is nobody's, an id that is not one — and B, where Tom holds no seat.
    await expect(open("tom", W.tenants.abc.slug, W.assets.a.id, { tab: "audit" })).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(open("tom", slug(), "00000000-0000-4000-8000-000000000000", { tab: "audit" })).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(open("tom", slug(), "not-an-id", { tab: "audit" })).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(open("tom", slug(), W.assets.b.id, { tab: "audit" })).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("in codes — none of the investor's words; and from W2, every form an act the one action knows", async () => {
    const forbidden = await investorWords();
    for (const asset of [W.assets.d.id, W.assets.e.id]) {
      const page = await open("tom", slug(), asset, { tab: "audit" });
      const tab = page.match(/<section aria-label="Audit"[\s\S]*<\/section>/)?.[0] ?? "";
      expect(tab, "the Audit tab renders").toContain("Cap table");
      for (const word of forbidden) expect(tab, `the investor's "${word}"`).not.toContain(word);
      // W2 (commit 8, declared): the tab has hands — each form one of the auditor's acts, and nothing else.
      const acts = [...tab.matchAll(/<input[^>]*name="act"[^>]*value="([^"]*)"/g)].map((m) => m[1]);
      expect(acts.length, "a form for each act the tab offers").toBe([...tab.matchAll(/<form\b/g)].length);
      expect(new Set(acts)).toEqual(new Set(asset === W.assets.d.id ? ["record", "attest"] : ["explain", "close", "record", "attest"]));
    }
  });
});
