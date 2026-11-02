/**
 * SPEC-0005 W3 — THE SHELL (decoy (a)); DESK CHORE 3 — THE SIDE MENU (the
 * brief §1–§4; the order §1–§4). One layout under `/o/[slug]/` draws a side
 * menu, `<nav aria-label="Menu">`, and the page beside it in the working pane.
 * The menu carries the person's standing at this operator: *Desk* with the
 * count of what awaits them (only above zero), for everyone; the sections
 * **Issuance** and **Marketplaces** for the owner or an admin; **Your
 * assets**, one word per asset they hold a seat on, for everyone else. On a
 * page the menu lists, its word is text with `aria-current="page"`; on a page
 * beneath a section, the section's word stays a link, `aria-current="true"`.
 * At the top, the profile block: a native `<details>` whose summary is the
 * operator above the person, and inside it the person's name and address,
 * their role here, the operators they stand in (oldest first, this one
 * ticked) and *Sign out*. The shell draws no `h1`: every page has its own.
 *
 * DESK CHORE 4 (the order §1; addendum 1): for the owner or an admin the
 * menu draws the issuance TREE — ISSUANCE holds *Legal entities*, each entity
 * by name with its assets by name beneath it, indented, then *Rulesets*;
 * MARKETPLACES holds *Marketplaces* and *Invitations*. The page's own word is
 * tinted and bold, as text; EVERY ANCESTOR's word is bold, a link, untinted:
 * *Legal entities* on an entity's page; the entity and *Legal entities* on an
 * asset's; the asset, its entity and *Legal entities* on an offering's or an
 * order's page beneath it, where nothing is tinted. A seat holder's menu is
 * as it was, save that their asset's word is bold on its nested pages — the
 * pathname carries the asset now. What a seat holder's menu does NOT draw is
 * asserted (no tree, no *Legal entities*, no *Rulesets*); that the two reads
 * do not run for them is the layout's guard, unobservable here (`cache` is a
 * passthrough in vitest — addendum 1, B7).
 *
 * THE LAYOUT NEVER REFUSES (the order §2; the Builder's Q1): a `notFound()`
 * thrown in a layout is caught by an ancestor's boundary, never its own
 * segment's. For no session, no standing, nobody's slug and another
 * operator's, it renders its page BARE — nothing of an operator is drawn —
 * and the page's own gate answers as it does today.
 *
 * THE PATHNAME COMES FROM THE MIDDLEWARE (§4.1; addendum 1, ruling 5): a
 * layout is handed `params` and nothing else, so the middleware SETS a
 * request header on every request it passes — set, never appended, so a
 * request that arrives carrying one is overruled — and the layout reads it
 * with `headers()`. Proven here by calling `middleware()` with a request and
 * reading Next's request-override from the response; and over HTTP by the
 * smoke, which reads the row's unlinked word.
 *
 * EVERY LINK UNDER THE DESK IS A PLAIN ANCHOR (§2): a `next/link` hop is a
 * soft navigation that never re-runs a matching layout, so the row's count
 * and word would go stale. Asked of git's own list (rule 15, rule 32), the
 * needle built from parts so this file does not match itself, the walk
 * pinned by a sentinel.
 *
 * THREE THINGS ARE STOOD IN FOR, and only these: the session (`@/auth`),
 * `next/navigation` (whose `redirect()` and `notFound()` throw, as Next's do)
 * and `next/headers` (the pathname header, and an empty cookie jar). The
 * layout is reached by a runtime `import()`; `@/modules/platform` and the
 * database are the real ones — the count is `countAwaiting`'s, over W3's
 * Inbox world (`plantInboxWorld`), pinned equal to the Desk's rows in
 * `inbox.test.ts`; the operators are `listStanding`'s.
 *
 * WHAT THIS DOES NOT SEE: `cache()`'s dedupe across the layout and the page
 * (a passthrough in vitest — the Builder's Q2), and the header over HTTP.
 * Both are the smoke's.
 *
 * This file's own namespace (rule 27): ids and key bytes `5e11de5c-…`, slugs
 * `w3-shell-…`, addresses `…@w3-shell.invalid`, chain codes `W3SHELL…`,
 * names `W3 Shell …`.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type { Pool } from "pg";
import type { ReactElement, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ownerPool } from "@/db/__tests__/helpers";
import { REPO_ROOT, SRC } from "@/test/source-scan";
import { mediationWorld, plantDeskWorld, plantInboxWorld, plantMediationWorld, sweepDeskWorld } from "@/test/mediation-world";
import { middleware } from "@/middleware";
import { listIngestedForRefusal } from "@/modules/platform";
import { ISSUER_WORDS, SHELL_WORDS } from "../_components/words";

const CHECK = "✓";

const who = vi.hoisted(() => ({ userId: null as string | null, email: "", pathname: "" }));

vi.mock("@/auth", () => ({
  getSession: async () =>
    who.userId === null
      ? null
      : { userId: who.userId, subject: "w3-shell", email: who.email, issuer: "urn:fiamora:test", absoluteExpiry: 0, issuedAt: 0 },
}));

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  redirect: (to: string) => {
    throw new Error(`NEXT_REDIRECT ${to}`);
  },
}));

vi.mock("next/headers", () => ({
  headers: async () => new Headers(who.pathname === "" ? {} : { "x-fiamora-pathname": who.pathname }),
  cookies: async () => ({ get: () => undefined, set: () => {} }),
}));

type Layout = (props: { children: ReactNode; params: Promise<{ slug: string }> }) => Promise<ReactElement>;

/** The shell, at its future path (W3 commit 2). */
async function layout(): Promise<Layout> {
  const specifier = "@/app/o/[slug]/layout";
  return ((await import(/* @vite-ignore */ specifier)) as { default: Layout }).default;
}

const W = mediationWorld(
  { prefix: "5e11de5c", slug: "w3-shell", domain: "w3-shell.invalid", code: "W3SHELL", name: "W3 Shell" },
  Date.now() - 10 * 3_600_000,
);
type Person = keyof typeof W.people;
const HALFORD = W.tenants.halford;

/** THE STRANGERS AWAITING AN OPERATOR'S VERDICT (desk chore 8c, addendum 1, A2): the act's own set — no verdict linked, no refusal recorded. */
const strangersAt = async (tenantId: string) => (await listIngestedForRefusal(tenantId)).filter((row) => !row.refusalRecorded).length;
const ABC = W.tenants.abc;
const NOBODY = "w3-shell-nobody";

/** What a page under the shell renders — its own `<main>`, which the pages keep (§4.1). */
const PAGE = <main>the page itself</main>;
const BARE = renderToStaticMarkup(PAGE);

let owner: Pool;

/** Renders the shell around `PAGE` as `person` (null is nobody) at `slug`, the middleware's pathname `at`. */
async function shell(person: Person | null, slug: string, at = `/o/${slug}/desk`): Promise<string> {
  who.userId = person === null ? null : W.people[person].id;
  who.email = person === null ? "" : W.people[person].email;
  who.pathname = at;
  const Shell = await layout();
  return renderToStaticMarkup(await Shell({ children: PAGE, params: Promise.resolve({ slug }) }));
}

/** Everything a reader sees, tag by tag, with the markup taken away. */
const words = (html: string) =>
  html
    .replace(/<[^>]+>/g, "\n")
    .replaceAll("&#x27;", "'")
    .replaceAll("&amp;", "&")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

/** Every anchor: its href and its text. */
const anchors = (html: string) =>
  [...html.matchAll(/<a\b[^>]*href="([^"]*)"[^>]*>([^<]*)<\/a>/g)].map((m): [string, string] => [(m[1] ?? "").replaceAll("&amp;", "&"), m[2] ?? ""]);

/** The menu's *Desk*, `n` the count — none written at zero. */
const desk = (n: number) => (n > 0 ? `${SHELL_WORDS.desk} · ${n}` : SHELL_WORDS.desk);
const at = (slug: string, page: string) => `/o/${slug}/${page}`;

/** The menu: the `<nav aria-label="Menu">` and everything in it. */
function nav(html: string): string {
  const start = html.indexOf('<nav aria-label="Menu"');
  expect(start, "the menu").toBeGreaterThanOrEqual(0);
  return html.slice(start, html.indexOf("</nav>", start) + "</nav>".length);
}
/** The profile block: the menu's `<details>`, summary and all. */
function profile(html: string): string {
  const menu = nav(html);
  const start = menu.indexOf("<details");
  expect(start, "the profile block").toBeGreaterThanOrEqual(0);
  return menu.slice(start, menu.indexOf("</details>") + "</details>".length);
}
/** The menu's words and sections — the menu with its profile block taken out. */
const menu = (html: string) => nav(html).replace(profile(html), "");
/** The class tokens of the first element the pattern opens — a mark's look, read off the markup. */
const looks = (html: string, opening: RegExp): string[] => (opening.exec(html)?.[1] ?? "").split(/\s+/).filter(Boolean);
/** A ground of its own: an unprefixed background token (`bg-…`), not a hover's (`hover:bg-…`). */
const tinted = (tokens: readonly string[]) => tokens.some((token) => token.startsWith("bg-"));
/** What the menu marks: the page's own words (tinted, text) and the ancestors' (bold, links) — in the menu's order. */
const marked = (html: string) => ({
  page: [...menu(html).matchAll(/<span aria-current="page"[^>]*>([^<]*)<\/span>/g)].map((m) => m[1]),
  back: [...menu(html).matchAll(/<a[^>]*aria-current="true"[^>]*>([^<]*)<\/a>/g)].map((m) => m[1]),
});
/** The working pane: everything after the menu. */
const pane = (html: string) => html.slice(html.indexOf("</nav>") + "</nav>".length);
/** An asset's seats page and its two act pages (desk chore 6), as addresses beneath the slug — the ids any of the right shape. */
const SEATS_PAGES = (assetId: string) => [
  `assets/${assetId}/seats`,
  `assets/${assetId}/seats/00000000-0000-4000-8000-000000000000/revoke`,
  `assets/${assetId}/seats/invitations/00000000-0000-4000-8000-000000000000/withdraw`,
];

/**
 * THE OWNER'S TREE AT HALFORD (desk chore 4), spelled out in the order a
 * reader meets it — never computed by the sort under test: the entities by
 * name (Riverside before Walkthrough), each with its assets by name beneath it
 * (Riverside: Audit Notes, Riverside Loan Notes; Walkthrough: Audit Decoys,
 * Audit Ordinaries, Mid-burst Ordinaries, Walkthrough Ordinaries), then
 * Rulesets; Marketplaces and Invitations under their own label. Each step is
 * the page's address beneath the slug and its word.
 */
const TREE: readonly [string, string][] = [
  ["entities", ISSUER_WORDS.legalEntities],
  [`entities/${W.entities.riverside.id}`, W.entities.riverside.name],
  [`assets/${W.assets.e.id}`, W.assets.e.name],
  [`assets/${W.assets.b.id}`, W.assets.b.name],
  [`entities/${W.entities.walkthrough.id}`, W.entities.walkthrough.name],
  [`assets/${W.assets.f.id}`, W.assets.f.name],
  [`assets/${W.assets.d.id}`, W.assets.d.name],
  [`assets/${W.assets.g.id}`, W.assets.g.name],
  [`assets/${W.assets.a.id}`, W.assets.a.name],
  ["rulesets", ISSUER_WORDS.rulesets],
];
const MARKETS: readonly [string, string][] = [
  ["marketplaces", ISSUER_WORDS.marketplaces],
  ["invitations", ISSUER_WORDS.invitations],
];
/** The owner's or an admin's menu at Halford, as words: Desk with its count, then the two sections. */
const ownersMenu = (n: number) => [
  desk(n),
  SHELL_WORDS.issuanceSection,
  ...TREE.map(([, word]) => word),
  SHELL_WORDS.marketplacesSection,
  ...MARKETS.map(([, word]) => word),
];

describe("W3 (a), desk chores 3 and 4 — the shell: a side menu and the page beside it, on every page under the slug", () => {
  beforeAll(async () => {
    owner = ownerPool();
    await plantMediationWorld(owner, W);
    await plantDeskWorld(owner, W);
    await plantInboxWorld(owner, W);
  });

  afterAll(async () => {
    try {
      const left = await sweepDeskWorld(owner, W);
      expect(Object.entries(left).filter(([, n]) => n !== 0), "this file leaves nothing behind, counted by its marks").toEqual([]);
    } finally {
      await owner.end();
    }
  });

  it("with no session, renders the page bare — the page's own gate sends the visitor to sign in, as today", async () => {
    expect(await shell(null, HALFORD.slug)).toBe(BARE);
    expect(await shell(null, NOBODY)).toBe(BARE);
  });

  it("with no standing — a stranger, a slug that is nobody's, another operator's — renders the page bare: nothing of an operator is drawn", async () => {
    // Ade owns ABC and holds nothing at Halford: a stranger there.
    expect(await shell("ade", HALFORD.slug)).toBe(BARE);
    expect(await shell("priya", NOBODY)).toBe(BARE);
    expect(await shell("ade", "not a slug")).toBe(BARE);
  });

  it("draws the owner's menu — Desk · n, then the tree under ISSUANCE and Marketplaces and Invitations under MARKETPLACES — and no header and no h1 of its own (desk chore 4)", async () => {
    const html = await shell("martin", HALFORD.slug);
    // Martin mediates A, D and E: A's referred case and E's — two (`plantInboxWorld`); and he owns Halford, so the
    // strangers awaiting his verdict count too (desk chore 8c, addendum 1, A2) — the Desk's one list, one number.
    const n = 2 + (await strangersAt(HALFORD.id));
    expect(words(menu(html))).toEqual(ownersMenu(n));
    // ON THE DESK, DESK IS TEXT: every word of the tree a link, to its page.
    expect(anchors(menu(html))).toEqual([...TREE, ...MARKETS].map(([page, word]) => [at(HALFORD.slug, page), word]));
    // AN ASSET'S WORD IS INDENTED UNDER ITS ENTITY: a left padding of its own (`pl-…`), which the entity's word does not carry.
    const padding = (word: string) =>
      looks(menu(html), new RegExp(`<a[^>]*class="([^"]*)"[^>]*>${word}</a>`)).filter((token) => token.startsWith("pl-"));
    expect(padding(W.assets.b.name), "an asset's word is indented").not.toEqual([]);
    expect(padding(W.entities.riverside.name), "an entity's word is not").toEqual([]);
    expect(menu(html)).toMatch(new RegExp(`<span[^>]*aria-current="page"[^>]*>${desk(n)}</span>`));
    // THE PAGE IN THE WORKING PANE, BESIDE THE MENU: one <main>, the page's; no header and no h1 drawn by the shell.
    expect(words(pane(html))).toEqual(["the page itself"]);
    expect(html.match(/<main\b/g)).toHaveLength(1);
    expect(html).not.toMatch(/<h1\b/);
    expect(html).not.toMatch(/<header\b/);
  });

  it("marks the page itself tinted, as text, and every ancestor bold, a link — one level at a time down the tree (desk chore 4)", async () => {
    const marks = async (page: string) => marked(await shell("martin", HALFORD.slug, at(HALFORD.slug, page)));
    const { legalEntities, rulesets, marketplaces, invitations } = ISSUER_WORDS;
    const riverside = W.entities.riverside.name;
    const walkthrough = W.entities.walkthrough.name;
    // THE PAGES THE MENU LISTS: the word itself, and every ancestor of it.
    expect(await marks("desk")).toEqual({ page: [desk(2 + (await strangersAt(HALFORD.id)))], back: [] });
    expect(await marks("entities")).toEqual({ page: [legalEntities], back: [] });
    expect(await marks(`entities/${W.entities.riverside.id}`)).toEqual({ page: [riverside], back: [legalEntities] });
    expect(await marks(`assets/${W.assets.b.id}`)).toEqual({ page: [W.assets.b.name], back: [legalEntities, riverside] });
    expect(await marks("rulesets")).toEqual({ page: [rulesets], back: [] });
    expect(await marks("marketplaces")).toEqual({ page: [marketplaces], back: [] });
    expect(await marks("invitations")).toEqual({ page: [invitations], back: [] });
    // THE PAGES BENEATH THEM: nothing tinted, every ancestor bold.
    expect(await marks(`assets/${W.assets.a.id}/offerings/${W.offerings.a.id}`)).toEqual({
      page: [],
      back: [legalEntities, walkthrough, W.assets.a.name],
    });
    expect(await marks(`assets/${W.assets.a.id}/orders/${W.orders.oA1.id}`)).toEqual({
      page: [],
      back: [legalEntities, walkthrough, W.assets.a.name],
    });
    expect(await marks(`assets/${W.assets.a.id}/offerings/new`)).toEqual({ page: [], back: [legalEntities, walkthrough, W.assets.a.name] });
    // THE SEATS PAGE AND ITS TWO ACT PAGES (desk chore 6, the order §0.3), beneath the asset's address: the asset bold, a link.
    for (const page of SEATS_PAGES(W.assets.a.id)) {
      expect(await marks(page), page).toEqual({ page: [], back: [legalEntities, walkthrough, W.assets.a.name] });
    }
    expect(await marks("entities/new")).toEqual({ page: [], back: [legalEntities] });
    expect(await marks(`entities/${W.entities.riverside.id}/assets/new`)).toEqual({ page: [], back: [legalEntities, riverside] });
    expect(await marks("rulesets/new")).toEqual({ page: [], back: [rulesets] });
    expect(await marks("marketplaces/new")).toEqual({ page: [], back: [marketplaces] });
    expect(await marks("invitations/new")).toEqual({ page: [], back: [invitations] });

    // THE TWO LOOKS (desk chore 3's addendum 2, now at every level): where you are, tinted and bold; the way back, bold and untinted.
    const onAsset = await shell("martin", HALFORD.slug, at(HALFORD.slug, `assets/${W.assets.b.id}`));
    const here = looks(menu(onAsset), /<span aria-current="page"[^>]*class="([^"]*)"/);
    expect(here).toContain("font-semibold");
    expect(tinted(here), "the page's word carries a ground of its own").toBe(true);
    const onOrder = await shell("martin", HALFORD.slug, at(HALFORD.slug, `assets/${W.assets.a.id}/orders/${W.orders.oA1.id}`));
    const ancestors = [...menu(onOrder).matchAll(/<a[^>]*aria-current="true"[^>]*class="([^"]*)"/g)].map((m) => (m[1] ?? "").split(/\s+/));
    expect(ancestors).toHaveLength(3);
    for (const back of ancestors) {
      expect(back).toContain("font-semibold");
      expect(tinted(back), "an ancestor is tinted as if it were the page").toBe(false);
    }
  });

  it("gives a seat holder Desk · n and Your assets — the assets they hold a seat on, oldest first, the open one marked; beneath it, the asset bold (desk chore 4)", async () => {
    // Priya mediates A (`plantInboxWorld`) and mediates and audits B: sA1 and B's seven.
    const onB = await shell("priya", HALFORD.slug, at(HALFORD.slug, `assets/${W.assets.b.id}`));
    expect(words(menu(onB))).toEqual([desk(8), SHELL_WORDS.yourAssets, W.assets.a.name, W.assets.b.name]);
    expect(anchors(menu(onB))).toEqual([
      [at(HALFORD.slug, "desk"), desk(8)],
      [at(HALFORD.slug, `assets/${W.assets.a.id}`), W.assets.a.name],
    ]);
    expect(menu(onB)).toMatch(new RegExp(`<span[^>]*aria-current="page"[^>]*>${W.assets.b.name}</span>`));
    expect(menu(onB)).not.toContain(ISSUER_WORDS.issuance);
    // NO TREE FOR A SEAT HOLDER (desk chore 4): none of the operator's pages, and no entity.
    for (const word of [ISSUER_WORDS.legalEntities, ISSUER_WORDS.rulesets, ISSUER_WORDS.invitations, W.entities.riverside.name]) {
      expect(menu(onB), word).not.toContain(word);
    }

    // BENEATH HER ASSET — an offering's page and an order's, under the asset's address now — her asset's word is bold, a link;
    // the seats page and its act pages too (desk chore 6), read as beneath the asset by the pathname alone.
    for (const page of [`assets/${W.assets.a.id}/offerings/${W.offerings.a.id}`, `assets/${W.assets.a.id}/orders/${W.orders.oA1.id}`, ...SEATS_PAGES(W.assets.a.id)]) {
      const priya = await shell("priya", HALFORD.slug, at(HALFORD.slug, page));
      expect(marked(priya), page).toEqual({ page: [], back: [W.assets.a.name] });
    }

    // Tom audits A, D, E, F and G and mediates B: six assets, in the cards' order.
    const tom = await shell("tom", HALFORD.slug, at(HALFORD.slug, "desk"));
    expect(words(menu(tom)).slice(1)).toEqual([
      SHELL_WORDS.yourAssets,
      ...(["a", "b", "d", "e", "f", "g"] as const).map((key) => W.assets[key].name),
    ]);
  });

  it("gives an admin the owner's menu; a plain member Desk alone — and the count only where it is above zero", async () => {
    // Rae administers Halford and mediates B: B's seven referred cases — and Halford's strangers awaiting her verdict (desk chore 8c).
    expect(words(menu(await shell("rae", HALFORD.slug)))).toEqual(ownersMenu(7 + (await strangersAt(HALFORD.id))));
    // Kai mediates A alone: one. Ivy audits B: nothing ever waits for an auditor.
    expect(words(menu(await shell("kai", HALFORD.slug)))).toEqual([desk(1), SHELL_WORDS.yourAssets, W.assets.a.name]);
    expect(words(menu(await shell("ivy", HALFORD.slug)))).toEqual([desk(0), SHELL_WORDS.yourAssets, W.assets.b.name]);
    // Lee is a plain member — standing, no seat: Desk, and nothing beneath it.
    const lee = await shell("lee", HALFORD.slug);
    expect(words(menu(lee))).toEqual([desk(0)]);
    expect(menu(lee)).not.toContain(SHELL_WORDS.yourAssets);
    expect(menu(lee)).not.toContain(ISSUER_WORDS.legalEntities);
  });

  it("draws the profile block at the top: the operator above the person; inside, who they are, their role here, the operators they stand in oldest first with this one ticked, and Sign out", async () => {
    // Priya stands at Halford (her seats on A and B) and at ABC (her seat on C): two operators.
    const priya = await shell("priya", HALFORD.slug);
    const block = profile(priya);
    expect(block).toMatch(/<summary[^>]*aria-label="Profile"/);
    expect(nav(priya).indexOf("<details")).toBeLessThan(nav(priya).indexOf(desk(8)));
    expect(words(block)).toEqual([
      HALFORD.name,
      "Priya P.",
      "Priya P.",
      W.people.priya.email,
      "mediator · auditor",
      SHELL_WORDS.operator,
      `${HALFORD.name} ${CHECK}`,
      "mediator on 2 · auditor on 1",
      ABC.name,
      "mediator on 1",
      SHELL_WORDS.signOut,
    ]);
    // THIS OPERATOR IS TEXT AND TICKED; THE OTHER A PLAIN ANCHOR TO ITS DESK — the switch is a navigation.
    expect(anchors(block)).toEqual([[at(ABC.slug, "desk"), ABC.name]]);
    expect(block).toMatch(new RegExp(`aria-current="true"[^>]*>${HALFORD.name} ${CHECK}<`));
    expect(block).toContain('action="/api/auth/sign-out"');

    // At ABC the same two, ABC ticked — and her role there is her seat there.
    const atAbc = profile(await shell("priya", ABC.slug));
    expect(words(atAbc).slice(0, 5)).toEqual([ABC.name, "Priya P.", "Priya P.", W.people.priya.email, "mediator"]);
    expect(anchors(atAbc)).toEqual([[at(HALFORD.slug, "desk"), HALFORD.name]]);

    // The owner, with no display name: the address, once in the summary and once inside; the role from the membership.
    expect(words(profile(await shell("martin", HALFORD.slug)))).toEqual([
      HALFORD.name,
      W.people.martin.email,
      W.people.martin.email,
      "owner",
      SHELL_WORDS.operator,
      `${HALFORD.name} ${CHECK}`,
      "owner · issuer on 4 · mediator on 3",
      SHELL_WORDS.signOut,
    ]);
    // An admin's role is the membership's; a plain member's is the membership's when no seat is held.
    expect(words(profile(await shell("rae", HALFORD.slug))).slice(2, 5)).toEqual(["Rae R.", W.people.rae.email, "admin"]);
    expect(words(profile(await shell("lee", HALFORD.slug))).slice(2, 5)).toEqual(["Lee L.", W.people.lee.email, "member"]);
  });

  it("R1a — the profile block draws a Console row above Sign out, a plain anchor to /console, for a session holding a LIVE platform seat; none for a revoked one, none without (ruling 3.2's combined case)", async () => {
    const without = profile(await shell("martin", HALFORD.slug));
    expect(anchors(without).map(([href]) => href), "no platform seat, no Console row").not.toContain("/console");
    expect(words(without)).not.toContain(SHELL_WORDS.console || "Console");

    // THE COMBINED CASE: the operator's owner who is also platform staff — his desk as always, the console a click away.
    const { rows } = await owner.query(`insert into platform_seats (user_id, note) values ($1, 'the shell test') returning id`, [W.people.martin.id]);
    const seatId = (rows[0] as { id: string }).id;
    try {
      const seated = profile(await shell("martin", HALFORD.slug));
      expect(anchors(seated)).toContainEqual(["/console", SHELL_WORDS.console]);
      expect(SHELL_WORDS.console).toBe("Console");
      // Above Sign out, below the operators: the block's last row before the form.
      const order = words(seated);
      expect(order.slice(-2)).toEqual([SHELL_WORDS.console, SHELL_WORDS.signOut]);

      // REVOKED IS NOT HELD: the row goes with the seat.
      await owner.query(
        `update platform_seats set revoked_at = now(), revoked_by = $2, revoke_note = 'the shell test, revoked' where id = $1`,
        [seatId, W.people.martin.id],
      );
      expect(anchors(profile(await shell("martin", HALFORD.slug))).map(([href]) => href)).not.toContain("/console");
    } finally {
      await owner.query(`delete from platform_seats where id = $1`, [seatId]);
    }
  });

  it("counts the person's own cases at the operator the slug names, and no other's — nothing on screen is another operator's", async () => {
    // At ABC Priya mediates C, whose one settlement is a stranger's: nothing waits for her there.
    const abc = await shell("priya", ABC.slug);
    expect(words(menu(abc))).toEqual([desk(0), SHELL_WORDS.yourAssets, W.assets.c.name]);
    expect(menu(abc)).not.toContain(W.assets.a.name);
    // Ade owns ABC: the owner's tree there — ABC's one entity and its one asset — and C's stranger awaiting his verdict (desk chore 8c).
    const ade = await shell("ade", ABC.slug);
    const abcStrangers = await strangersAt(ABC.id);
    expect(abcStrangers, "ABC holds a stranger's settlement awaiting a verdict — a zero proves nothing").toBeGreaterThan(0);
    expect(words(menu(ade))).toEqual([
      desk(abcStrangers),
      SHELL_WORDS.issuanceSection,
      ISSUER_WORDS.legalEntities,
      W.entities.cinecity.name,
      W.assets.c.name,
      ISSUER_WORDS.rulesets,
      SHELL_WORDS.marketplacesSection,
      ISSUER_WORDS.marketplaces,
      ISSUER_WORDS.invitations,
    ]);
    // NOTHING OF HALFORD'S in ABC's tree.
    for (const name of [W.entities.riverside.name, W.entities.walkthrough.name, W.assets.a.name, W.assets.b.name]) {
      expect(menu(ade), name).not.toContain(name);
    }
  });

  it("is handed the pathname by the middleware — set on every request it passes, never appended to one the request carried", async () => {
    const OVERRIDE = "x-middleware-override-headers";
    const PATHNAME = "x-middleware-request-x-fiamora-pathname";
    const passed = await middleware(new NextRequest(`http://localhost:3000/o/${HALFORD.slug}/inbox?msg=x`));
    expect((passed.headers.get(OVERRIDE) ?? "").split(","), "the headers the middleware overrides").toContain("x-fiamora-pathname");
    expect(passed.headers.get(PATHNAME)).toBe(`/o/${HALFORD.slug}/inbox`);

    // A REQUEST CARRYING ITS OWN: the middleware's word is the only one the layout reads.
    const forged = await middleware(
      new NextRequest(`http://localhost:3000/o/${HALFORD.slug}/desk`, { headers: { "x-fiamora-pathname": `/o/${HALFORD.slug}/issuance` } }),
    );
    expect(forged.headers.get(PATHNAME)).toBe(`/o/${HALFORD.slug}/desk`);
  });

  it("leaves no next/link under app/o — every hop between the desk's pages a plain anchor, so the layout runs on each", () => {
    const files = execFileSync("git", ["ls-files", "-z", "--", "apps/web/src/app/o"], { cwd: REPO_ROOT, encoding: "utf8" })
      .split("\0")
      .filter((file) => file.length > 0);
    // THE WALK IS PINNED: a walk that found nothing would pass.
    expect(files, "the walk's sentinel").toContain("apps/web/src/app/o/[slug]/desk/page.tsx");
    const needle = ["next", "link"].join("/");
    const importing = files.filter((file) => readFileSync(path.join(REPO_ROOT, file), "utf8").includes(`"${needle}"`));
    expect(importing, "files under app/o importing the soft-navigating link").toEqual([]);
  });

  it("is the slug's layout and nothing above it — the chooser and the desk's root routes sit outside the shell", () => {
    const app = path.join(SRC, "app", "o");
    expect(existsSync(path.join(app, "[slug]", "layout.tsx")), "the shell").toBe(true);
    expect(existsSync(path.join(app, "layout.tsx")), "a layout above the slug").toBe(false);
    for (const route of ["invite-link", "join", path.join("join", "redeem"), "seat-link"]) {
      expect(existsSync(path.join(app, route, "route.ts")), route).toBe(true);
    }
    expect(existsSync(path.join(app, "page.tsx")), "the chooser").toBe(true);
  });
});
