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
/** The working pane: everything after the menu. */
const pane = (html: string) => html.slice(html.indexOf("</nav>") + "</nav>".length);

describe("W3 (a), desk chore 3 — the shell: a side menu and the page beside it, on every page under the slug", () => {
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

  it("draws the owner's menu — Desk · n, then Issuance and Marketplaces, each under its section — and no header and no h1 of its own", async () => {
    const html = await shell("martin", HALFORD.slug);
    // Martin mediates A, D and E: A's referred case and E's — two (`plantInboxWorld`).
    expect(words(menu(html))).toEqual([
      desk(2),
      SHELL_WORDS.issuanceSection,
      ISSUER_WORDS.issuance,
      SHELL_WORDS.marketplacesSection,
      ISSUER_WORDS.marketplaces,
    ]);
    // ON THE DESK, DESK IS TEXT: the two others are links, and nothing else in the menu's words is.
    expect(anchors(menu(html))).toEqual([
      [at(HALFORD.slug, "issuance"), ISSUER_WORDS.issuance],
      [at(HALFORD.slug, "marketplaces"), ISSUER_WORDS.marketplaces],
    ]);
    expect(menu(html)).toMatch(new RegExp(`<span[^>]*aria-current="page"[^>]*>${desk(2)}</span>`));
    // THE PAGE IN THE WORKING PANE, BESIDE THE MENU: one <main>, the page's; no header and no h1 drawn by the shell.
    expect(words(pane(html))).toEqual(["the page itself"]);
    expect(html.match(/<main\b/g)).toHaveLength(1);
    expect(html).not.toMatch(/<h1\b/);
    expect(html).not.toMatch(/<header\b/);
  });

  it("marks the page the menu lists as text, and on a page beneath Issuance keeps Issuance a link marked as the way back", async () => {
    const words4 = (n: number): [string, string][] => [
      [at(HALFORD.slug, "desk"), desk(n)],
      [at(HALFORD.slug, "issuance"), ISSUER_WORDS.issuance],
      [at(HALFORD.slug, "marketplaces"), ISSUER_WORDS.marketplaces],
    ];
    for (const [i, page] of ["desk", "issuance", "marketplaces"].entries()) {
      const html = await shell("martin", HALFORD.slug, at(HALFORD.slug, page));
      expect(anchors(menu(html)), page).toEqual(words4(2).filter((_, j) => j !== i));
      expect(menu(html), page).toMatch(/aria-current="page"/);
      expect(menu(html), page).not.toMatch(/aria-current="true"/);
      // WHERE YOU ARE (addendum 2): the page's word tinted and bold.
      const here = looks(menu(html), /<span aria-current="page"[^>]*class="([^"]*)"/);
      expect(here, page).toContain("font-semibold");
      expect(tinted(here), `${page}: the page's word carries a ground of its own`).toBe(true);
    }
    // An asset, an offering, an order: beneath Issuance for the owner — every word a link, Issuance marked.
    for (const page of [`assets/${W.assets.a.id}`, `offerings/${W.offerings.a.id}`, `orders/${W.orders.oA1.id}`]) {
      const html = await shell("martin", HALFORD.slug, at(HALFORD.slug, page));
      expect(anchors(menu(html)), page).toEqual(words4(2));
      expect(menu(html), page).not.toMatch(/aria-current="page"/);
      expect(menu(html), page).toMatch(new RegExp(`<a[^>]*href="${at(HALFORD.slug, "issuance")}"[^>]*aria-current="true"[^>]*>|<a[^>]*aria-current="true"[^>]*href="${at(HALFORD.slug, "issuance")}"`));
      // THE WAY BACK, NOT WHERE YOU ARE (addendum 2): the section's word bold, with no ground of its own —
      // two marks, not one, so a page beneath Issuance never reads as the issuance page.
      const back = looks(menu(html), /<a[^>]*aria-current="true"[^>]*class="([^"]*)"/);
      expect(back, page).toContain("font-semibold");
      expect(tinted(back), `${page}: Issuance beneath a page is tinted as if it were the page`).toBe(false);
    }
  });

  it("gives a seat holder Desk · n and Your assets — the assets they hold a seat on, oldest first, the open one marked; an offering or an order marks nothing", async () => {
    // Priya mediates A (`plantInboxWorld`) and mediates and audits B: sA1 and B's seven.
    const onB = await shell("priya", HALFORD.slug, at(HALFORD.slug, `assets/${W.assets.b.id}`));
    expect(words(menu(onB))).toEqual([desk(8), SHELL_WORDS.yourAssets, W.assets.a.name, W.assets.b.name]);
    expect(anchors(menu(onB))).toEqual([
      [at(HALFORD.slug, "desk"), desk(8)],
      [at(HALFORD.slug, `assets/${W.assets.a.id}`), W.assets.a.name],
    ]);
    expect(menu(onB)).toMatch(new RegExp(`<span[^>]*aria-current="page"[^>]*>${W.assets.b.name}</span>`));
    expect(menu(onB)).not.toContain(ISSUER_WORDS.issuance);

    // Tom audits A, D, E, F and G and mediates B: six assets, in the cards' order. On an offering
    // or an order the layout knows no offering's asset, so nothing in the menu is marked.
    for (const page of [`offerings/${W.offerings.a.id}`, `orders/${W.orders.oA1.id}`]) {
      const tom = await shell("tom", HALFORD.slug, at(HALFORD.slug, page));
      expect(words(menu(tom)).slice(1), page).toEqual([
        SHELL_WORDS.yourAssets,
        ...(["a", "b", "d", "e", "f", "g"] as const).map((key) => W.assets[key].name),
      ]);
      expect(menu(tom), page).not.toMatch(/aria-current=/);
    }
  });

  it("gives an admin the owner's menu; a plain member Desk alone — and the count only where it is above zero", async () => {
    // Rae administers Halford and mediates B: B's seven referred cases.
    expect(words(menu(await shell("rae", HALFORD.slug)))).toEqual([
      desk(7), SHELL_WORDS.issuanceSection, ISSUER_WORDS.issuance, SHELL_WORDS.marketplacesSection, ISSUER_WORDS.marketplaces,
    ]);
    // Kai mediates A alone: one. Ivy audits B: nothing ever waits for an auditor.
    expect(words(menu(await shell("kai", HALFORD.slug)))).toEqual([desk(1), SHELL_WORDS.yourAssets, W.assets.a.name]);
    expect(words(menu(await shell("ivy", HALFORD.slug)))).toEqual([desk(0), SHELL_WORDS.yourAssets, W.assets.b.name]);
    // Lee is a plain member — standing, no seat: Desk, and nothing beneath it.
    const lee = await shell("lee", HALFORD.slug);
    expect(words(menu(lee))).toEqual([desk(0)]);
    expect(menu(lee)).not.toContain(SHELL_WORDS.yourAssets);
    expect(menu(lee)).not.toContain(ISSUER_WORDS.issuance);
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

  it("counts the person's own cases at the operator the slug names, and no other's — nothing on screen is another operator's", async () => {
    // At ABC Priya mediates C, whose one settlement is a stranger's: nothing waits for her there.
    const abc = await shell("priya", ABC.slug);
    expect(words(menu(abc))).toEqual([desk(0), SHELL_WORDS.yourAssets, W.assets.c.name]);
    expect(menu(abc)).not.toContain(W.assets.a.name);
    // Ade owns ABC: the owner's menu there, and nothing waiting.
    expect(words(menu(await shell("ade", ABC.slug)))).toEqual([
      desk(0), SHELL_WORDS.issuanceSection, ISSUER_WORDS.issuance, SHELL_WORDS.marketplacesSection, ISSUER_WORDS.marketplaces,
    ]);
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
