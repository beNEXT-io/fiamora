/**
 * SPEC-0005 W3 — THE SHELL (decoy (a)): one layout under `/o/[slug]/` draws
 * the header — the operator, the person, *Sign out* — and the row beneath it,
 * *Desk · Inbox* for everyone with standing and *Issuance · Marketplaces*
 * after them for the owner or an admin, the current page's word as text and
 * the count after *Inbox* where it is above zero (the brief; the order §2,
 * §4.1–4.2).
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
 * layout is reached at its future path by a runtime `import()`, so each test
 * fails by name until commit 2 builds it; `@/modules/platform` and the
 * database are the real ones — the count is `countAwaiting`'s, over W3's
 * Inbox world (`plantInboxWorld`), pinned equal to the Inbox's rows in
 * `inbox.test.ts`.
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

/** The row's words as a reader sees them, `n` the count — none written at zero. */
const inbox = (n: number) => (n > 0 ? `${SHELL_WORDS.inbox} · ${n}` : SHELL_WORDS.inbox);
const at = (slug: string, page: string) => `/o/${slug}/${page}`;

describe("W3 (a) — the shell: one header and one row on every page under the slug", () => {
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

  it("draws the owner's header and row — the operator, the person, Sign out; Desk · Inbox · n · Issuance · Marketplaces — the current page's word as text", async () => {
    const html = await shell("martin", HALFORD.slug);
    // Martin mediates A, D and E: A's referred case and E's — two (`plantInboxWorld`).
    expect(words(html)).toEqual([
      HALFORD.name,
      // No display name: the address, as the pages' header read it.
      W.people.martin.email,
      "Sign out",
      SHELL_WORDS.desk,
      "·",
      inbox(2),
      "·",
      ISSUER_WORDS.issuance,
      "·",
      ISSUER_WORDS.marketplaces,
      "the page itself",
    ]);
    // ON THE DESK, DESK IS TEXT: the three others are links, and nothing else is.
    expect(anchors(html)).toEqual([
      [at(HALFORD.slug, "inbox"), inbox(2)],
      [at(HALFORD.slug, "issuance"), ISSUER_WORDS.issuance],
      [at(HALFORD.slug, "marketplaces"), ISSUER_WORDS.marketplaces],
    ]);
    expect(html).toContain('action="/api/auth/sign-out"');
    // ONE HEADER, ABOVE THE PAGE: the shell draws a <header>, the page keeps its <main>.
    expect(html.indexOf("<header")).toBeGreaterThanOrEqual(0);
    expect(html.indexOf("<header")).toBeLessThan(html.indexOf("<main>"));
    expect(html.match(/<main\b/g)).toHaveLength(1);
  });

  it("marks the current page on each of the row's four pages, and none elsewhere under the slug", async () => {
    const row = (n: number): [string, string][] => [
      [at(HALFORD.slug, "desk"), SHELL_WORDS.desk],
      [at(HALFORD.slug, "inbox"), inbox(n)],
      [at(HALFORD.slug, "issuance"), ISSUER_WORDS.issuance],
      [at(HALFORD.slug, "marketplaces"), ISSUER_WORDS.marketplaces],
    ];
    for (const [i, page] of ["desk", "inbox", "issuance", "marketplaces"].entries()) {
      const html = await shell("martin", HALFORD.slug, at(HALFORD.slug, page));
      expect(anchors(html), page).toEqual(row(2).filter((_, j) => j !== i));
      expect(html, page).toMatch(/aria-current="page"/);
    }
    // An asset's page, an offering's orders, an order's evidence: every word a link.
    for (const page of [`assets/${W.assets.a.id}`, `offerings/${W.offerings.a.id}`, `orders/${W.orders.oA1.id}`]) {
      const html = await shell("martin", HALFORD.slug, at(HALFORD.slug, page));
      expect(anchors(html), page).toEqual(row(2));
      expect(html, page).not.toMatch(/aria-current="page"/);
    }
  });

  it("gives an admin the owner's row; a seat holder and a plain member Desk · Inbox — the count only where it is above zero", async () => {
    // Rae administers Halford and mediates B: B's seven referred cases.
    const rae = await shell("rae", HALFORD.slug);
    expect(words(rae).slice(0, 10)).toEqual([
      HALFORD.name, "Rae R.", "Sign out", SHELL_WORDS.desk, "·", inbox(7), "·", ISSUER_WORDS.issuance, "·", ISSUER_WORDS.marketplaces,
    ]);

    // Priya mediates A and B: sA1 and B's seven. No Issuance, no Marketplaces.
    const priya = await shell("priya", HALFORD.slug, at(HALFORD.slug, `assets/${W.assets.b.id}`));
    expect(words(priya)).toEqual([HALFORD.name, "Priya P.", "Sign out", SHELL_WORDS.desk, "·", inbox(8), "the page itself"]);
    expect(anchors(priya)).toEqual([
      [at(HALFORD.slug, "desk"), SHELL_WORDS.desk],
      [at(HALFORD.slug, "inbox"), inbox(8)],
    ]);

    // Kai mediates A alone: one. Ivy audits B: nothing ever waits for an auditor.
    expect(words(await shell("kai", HALFORD.slug)).slice(3)).toEqual([SHELL_WORDS.desk, "·", inbox(1), "the page itself"]);
    expect(words(await shell("ivy", HALFORD.slug)).slice(3)).toEqual([SHELL_WORDS.desk, "·", SHELL_WORDS.inbox, "the page itself"]);

    // Lee is a plain member — standing, no seat: the row, no count, no operator's pages.
    const lee = await shell("lee", HALFORD.slug);
    expect(words(lee)).toEqual([HALFORD.name, "Lee L.", "Sign out", SHELL_WORDS.desk, "·", SHELL_WORDS.inbox, "the page itself"]);
    expect(lee).not.toContain(ISSUER_WORDS.issuance);
  });

  it("counts the person's own cases at the operator the slug names, and no other's", async () => {
    // At ABC Priya mediates C, whose one settlement is a stranger's: nothing waits for her there.
    const abc = await shell("priya", ABC.slug);
    expect(words(abc)).toEqual([ABC.name, "Priya P.", "Sign out", SHELL_WORDS.desk, "·", SHELL_WORDS.inbox, "the page itself"]);
    // Ade owns ABC: the owner's row there, and nothing waiting.
    expect(words(await shell("ade", ABC.slug)).slice(0, 10)).toEqual([
      ABC.name, "Ade A.", "Sign out", SHELL_WORDS.desk, "·", SHELL_WORDS.inbox, "·", ISSUER_WORDS.issuance, "·", ISSUER_WORDS.marketplaces,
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
