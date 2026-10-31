/**
 * SPEC-0005 DESK CHORE 9 — THE HOLDERS TAB, RENDERED (`?tab=holders`; the
 * order §0.4, §0.5; addendum 1, A, H): the page itself, against the
 * mediation world planted with on-chain ids, read as a reader reads it —
 * the markup, never the payload (R-33):
 *
 *   the owner — Martin on D: one card titled *Holders*, its aside the block;
 *     the two native GET forms and the link; the six columns, every header a
 *     link that sorts by it, the sorted one carrying `aria-sort`; each row
 *     its holder over its key's short form, the full key the cell's title;
 *     the totals line; the label's count; no script;
 *   Tom — the auditor seat on D: the tab live for him, the same register;
 *   the mediator alone — Kai on A, the mediation world's (the fixture's Priya
 *     on A in the pictures): the ghost saying why, and `?tab=holders` opening
 *     the Overview;
 *   the two empty states — a search with no match, a block with no position;
 *   the refused block — the Audit's sentence as the aside, muted, the
 *     controls kept (addendum 1, H), no table and no CSV link;
 *   the state carried — each form's hidden inputs keep the other's value and
 *     the sort, and each header's link keeps the search and the block.
 *
 * COMMITTED RED (desk chore 9, commit 0): the tab is commit 2's.
 *
 * THREE THINGS ARE STOOD IN FOR, as on every desk page's test: the session,
 * `next/navigation` and the cookie store. The page and the database are real.
 * THE CURSOR IS HELD for the file at block 8,000,400 (the harness).
 *
 * This file's own namespace (rule 27): ids and key bytes `dc9b0d02-…`, slugs
 * `dc9-tab-…`, addresses `…@dc9-tab.invalid`, chain codes `DC9TAB…`, names
 * `DC9 Tab …`; its on-chain span from `0d02`.
 */
import type { Pool } from "pg";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ownerPool } from "@/db/__tests__/helpers";
import { cardOf, hrefsOf, tableOf } from "@/test/markup";
import { UNDER_GATE } from "@/test/gate";
import { type HeldCursor, holdCursor } from "@/test/interpreter-cursor";
import { mediationWorld, plantDeskWorld, plantInboxWorld, plantMediationWorld, sweepDeskWorld } from "@/test/mediation-world";
import { truncate } from "../_components/shared";
import { day } from "../_components/words";

const who = vi.hoisted(() => ({ userId: null as string | null, email: "" }));

vi.mock("@/auth", () => ({
  getSession: async () =>
    who.userId === null
      ? null
      : { userId: who.userId, subject: "dc9-tab", email: who.email, issuer: "urn:fiamora:test", absoluteExpiry: 0, issuedAt: 0 },
}));

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  redirect: (to: string) => {
    throw new Error(`NEXT_REDIRECT ${to}`);
  },
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, set: () => {} }),
}));

import AssetPage from "../[slug]/assets/[assetId]/page";

const W = mediationWorld({ prefix: "dc9b0d02", slug: "dc9-tab", domain: "dc9-tab.invalid", code: "DC9TAB", name: "DC9 Tab" }, Date.now() - 10 * 3_600_000);
type Person = keyof typeof W.people;
const H = W.tenants.halford;
const D = W.assets.d;
const CURSOR = 8_000_400n;
const hex = (bytes: Buffer) => `0x${bytes.toString("hex")}`;
const HERE = `/o/${H.slug}/assets/${D.id}`;

/** The brief's and the order's words, typed here once (the asset page's tests' rule). */
const SAID = {
  title: "Holders",
  atCursor: "at block 8,000,400 — the cursor",
  chosen: "at block 8,000,200 — chosen · the cursor is at 8,000,400",
  heads: ["Holder", "Held", "Of issued", "Since", "Last settled", "Settlements"],
  totals: `issued 65 of 1,000 · unissued 935 — with ${W.entities.walkthrough.name}`,
  noMatch: 'no holder matches "zzz"',
  noneAtBlock: "no holder at this block — issued 0 of 1,000",
  refused: "block 8,000,401 is above the projection's cursor, block 8,000,400 — the projection cannot answer past what it has read",
  ghost: "Holders · issuer, auditor or admin",
  download: "Download CSV",
};

let owner: Pool;
let held: HeldCursor;

async function open(person: Person, assetId: string, query: Record<string, string>): Promise<string> {
  who.userId = W.people[person].id;
  who.email = W.people[person].email;
  return renderToStaticMarkup(await AssetPage({ params: Promise.resolve({ slug: H.slug, assetId }), searchParams: Promise.resolve(query) }));
}

const decode = (text: string) => text.replaceAll("&#x27;", "'").replaceAll("&quot;", '"').replaceAll("&amp;", "&");
const words = (html: string) =>
  decode(html.replace(/<script\b[\s\S]*?<\/script>/g, "").replace(/<[^>]+>/g, "\n"))
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

/** The tab row's labels, in order. */
const tabRow = (html: string) => {
  const start = html.indexOf('<nav aria-label="Tabs"');
  return words(html.slice(start, html.indexOf("</nav>", start)));
};

/** A card's head: its title and its aside. */
const headOf = (card: string) => words(card.slice(0, card.indexOf("</div>", card.indexOf("</h2>"))));

/** Each GET form on the card: its hidden inputs, in order, and its visible field's name and value. */
function formsOf(card: string): { hidden: [string, string][]; field: [string, string] | null }[] {
  return [...card.matchAll(/<form\b[^>]*method="get"[^>]*>([\s\S]*?)<\/form>/g)].map((m) => {
    const body = m[1] ?? "";
    const inputs = [...body.matchAll(/<input\b([^>]*)\/?>/g)].map((i) => i[1] ?? "");
    const attr = (input: string, name: string) => decode(input.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1] ?? "");
    const hidden = inputs.filter((i) => /type="hidden"/.test(i)).map((i): [string, string] => [attr(i, "name"), attr(i, "value")]);
    const visible = inputs.find((i) => !/type="hidden"/.test(i));
    return { hidden, field: visible ? [attr(visible, "name"), attr(visible, "value")] : null };
  });
}

describe.runIf(UNDER_GATE)("desk chore 9 — the Holders tab, rendered (under the gate only: the world plants on-chain ids)", () => {
  beforeAll(async () => {
    owner = ownerPool();
    await plantMediationWorld(owner, W, { onChainIds: true });
    await plantDeskWorld(owner, W);
    // THE INBOX WORLD'S MEMBERSHIPS make Martin the operator's owner.
    await plantInboxWorld(owner, W);
    held = await holdCursor({ interpreter: { block: CURSOR, at: W.at(7) } });
  });

  afterAll(async () => {
    try {
      await held?.release();
      const left = await sweepDeskWorld(owner, W);
      expect(Object.entries(left).filter(([, n]) => n !== 0), "this file leaves nothing behind, counted by its marks").toEqual([]);
    } finally {
      await owner.end();
    }
  });

  it("the owner — one card, its aside the block; two GET forms and the link; the six columns, each a link that sorts, the sorted one aria-sort; each holder over its key; the totals; the count on the label; no script", async () => {
    const html = await open("martin", D.id, { tab: "holders" });
    expect(tabRow(html)).toContain("Holders · 2");
    expect(html).toMatch(new RegExp(`<a [^>]*aria-current="page"[^>]*>Holders · 2</a>`));
    const card = cardOf(html, SAID.title);
    expect(headOf(card)).toEqual([SAID.title, SAID.atCursor]);

    // THE CONTROLS: two native GET forms to the page itself and one link — no action, no script.
    // (NO SCRIPT: the house's no-client-JavaScript test reads every component, this one among them.)
    expect(card).not.toMatch(/<form\b[^>]*action=/);
    expect(formsOf(card)).toEqual([
      { hidden: [["tab", "holders"], ["sort", "held"], ["dir", "desc"]], field: ["q", ""] },
      { hidden: [["tab", "holders"], ["sort", "held"], ["dir", "desc"]], field: ["block", ""] },
    ]);
    expect(words(card)).toEqual(expect.arrayContaining(["Search", "as at block", "Read", SAID.download]));
    expect(hrefsOf(card)).toContain(`${HERE}/holders.csv?block=8000400&sort=held&dir=desc`);

    // THE TABLE: six heads, each a link that sorts by it — the sorted one again reverses, and says so.
    const table = tableOf(card);
    expect(table?.heads.map((head) => head.replace(/\s*[↑↓]$/, ""))).toEqual(SAID.heads);
    const heads = [...card.matchAll(/<th\b([^>]*)>([\s\S]*?)<\/th>/g)];
    expect(heads.map(([, attrs]) => (attrs ?? "").match(/aria-sort="([^"]+)"/)?.[1] ?? null)).toEqual([null, "descending", null, null, null, null]);
    expect(heads.map(([, , inner]) => hrefsOf(inner ?? "")[0])).toEqual([
      `${HERE}?tab=holders&sort=holder&dir=asc`,
      `${HERE}?tab=holders&sort=held&dir=asc`,
      `${HERE}?tab=holders&sort=of-issued&dir=desc`,
      `${HERE}?tab=holders&sort=since&dir=desc`,
      `${HERE}?tab=holders&sort=last-settled&dir=desc`,
      `${HERE}?tab=holders&sort=settlements&dir=desc`,
    ]);

    // THE ROWS, LARGEST FIRST: the name over the key's short form, the full key the cell's title.
    const tom = hex(W.keys.tom);
    const stranger = hex(W.keys.stranger);
    expect(table?.rows.map((row) => row.cells)).toEqual([
      [`Tom T. ${truncate(tom)}`, "55", "84.6%", day(W.at(1.2)), day(W.at(1.8)), "2"],
      [`a holder known only by key ${truncate(stranger)} ${truncate(stranger)}`, "10", "15.4%", day(W.at(1.8)), day(W.at(1.8)), "0"],
    ]);
    expect(table?.rows[0]?.html).toContain(`title="${tom}"`);
    expect(words(card)).toContain(SAID.totals);
    // TWO HOLDERS, ONE PAGE: no cut is said.
    expect(words(card).some((line) => line.startsWith("holders 1–"))).toBe(false);
  });

  it("Tom — the auditor seat on D: the tab live for him, the same register", async () => {
    const html = await open("tom", D.id, { tab: "holders" });
    const table = tableOf(cardOf(html, SAID.title));
    expect(table?.rows.map((row) => row.cells[1])).toEqual(["55", "10"]);
    expect(tabRow(html)).toContain("Holders · 2");
  });

  it("the mediator alone — Kai on A: the ghost saying why, and ?tab=holders opening the Overview", async () => {
    const html = await open("kai", W.assets.a.id, { tab: "holders" });
    expect(tabRow(html)).toContain(SAID.ghost);
    expect(html).toContain(`<span class="block pb-2 text-neutral-400">${SAID.ghost}</span>`);
    expect(html).toMatch(/<a [^>]*aria-current="page"[^>]*>Overview<\/a>/);
    expect(cardOf(html, SAID.title)).toBe("");
  });

  it("the two empty states — a search with no match, said in place of the table; a block with no position yet, with the totals' figures", async () => {
    const none = cardOf(await open("martin", D.id, { tab: "holders", q: "zzz" }), SAID.title);
    expect(tableOf(none)).toBeNull();
    expect(words(none)).toContain(SAID.noMatch);

    const before = cardOf(await open("martin", D.id, { tab: "holders", block: String(W.blocks.first - 1n) }), SAID.title);
    expect(tableOf(before)).toBeNull();
    expect(words(before)).toContain(SAID.noneAtBlock);
  });

  it("the refused block — the Audit's sentence as the aside, muted; the controls kept; no table and no CSV link", async () => {
    const card = cardOf(await open("martin", D.id, { tab: "holders", block: "8000401" }), SAID.title);
    expect(headOf(card)).toEqual([SAID.title, SAID.refused]);
    expect(card).toContain(`<span class="text-neutral-600">${SAID.refused.replaceAll("'", "&#x27;")}</span>`);
    expect(formsOf(card)).toHaveLength(2);
    expect(tableOf(card)).toBeNull();
    expect(words(card)).not.toContain(SAID.download);
  });

  it("the state carried — each form keeps the other's value and the sort; each header keeps the search and the block; a chosen block said beside the cursor", async () => {
    const card = cardOf(await open("martin", D.id, { tab: "holders", q: "tom", block: "8000200", sort: "holder", dir: "asc" }), SAID.title);
    expect(headOf(card)).toEqual([SAID.title, SAID.chosen]);
    expect(formsOf(card)).toEqual([
      { hidden: [["tab", "holders"], ["block", "8000200"], ["sort", "holder"], ["dir", "asc"]], field: ["q", "tom"] },
      { hidden: [["tab", "holders"], ["q", "tom"], ["sort", "holder"], ["dir", "asc"]], field: ["block", "8000200"] },
    ]);
    const heads = [...card.matchAll(/<th\b([^>]*)>([\s\S]*?)<\/th>/g)];
    expect(heads.map(([, attrs]) => (attrs ?? "").match(/aria-sort="([^"]+)"/)?.[1] ?? null)).toEqual(["ascending", null, null, null, null, null]);
    expect(hrefsOf(heads[0]?.[2] ?? "")[0]).toBe(`${HERE}?tab=holders&q=tom&block=8000200&sort=holder&dir=desc`);
    expect(hrefsOf(card)).toContain(`${HERE}/holders.csv?block=8000200&q=tom&sort=holder&dir=asc`);
    expect(tableOf(card)?.rows.map((row) => row.cells[1])).toEqual(["65"]);
  });
});
