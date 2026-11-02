/**
 * SPEC-0005 R1a — THE CONSOLE'S PAGES, RENDERED (the order's stop 5; addendum
 * 1, G, L): the shell, the home, the Operators page, New operator and its
 * action — for Sam, who holds a live platform seat, and for an operator's
 * owner who holds none.
 *
 * THE LAYOUT NEVER REFUSES (W3's Q1; `o/[slug]/layout.tsx` 23–31): a
 * `notFound()` thrown in a layout is caught by an ancestor's boundary, never
 * its own segment's, so the shell renders its page bare for a person with no
 * seat and each page asks the seat itself, its `not-found.tsx` saying the one
 * sentence. The pages are called as the functions they are and their markup
 * read (rule 15); the words come from `console/_components/words.ts`, their
 * one home.
 *
 * NO ROW OPENS A DESK (the charter's P-4, the old R-2): the console reads an
 * operator, it never enters one — asked of every anchor the Operators page
 * draws.
 *
 * THREE THINGS ARE STOOD IN FOR: the session, `next/navigation` (whose
 * `redirect()` and `notFound()` work by throwing) and `next/headers` (the
 * middleware's pathname). The module and the database are the real ones.
 *
 * This file's own namespace (rule 27): ids `c0a502e0-…`, slugs
 * `r1a-pages-…`, addresses `…@r1a-pages.invalid`.
 */
import type { Pool } from "pg";
import type { ReactElement, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ownerPool } from "@/db/__tests__/helpers";
import { NO_PLATFORM_SEAT } from "@/modules/platform";
import { SHELL_WORDS } from "@/app/o/_components/words";
import { CONSOLE_MESSAGES, CONSOLE_WORDS, OPERATOR_FORM, QUEUE_WORDS, madeCell, operatorMadeBanner } from "../_components/words";

const who = vi.hoisted(() => ({ userId: null as string | null, email: "", pathname: "" }));

vi.mock("@/auth", () => ({
  getSession: async () =>
    who.userId === null
      ? null
      : { userId: who.userId, subject: "r1a-pages", email: who.email, issuer: "urn:fiamora:test", absoluteExpiry: 0, issuedAt: 0 },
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

import ConsoleShell from "../layout";
import ConsoleNotFound from "../not-found";
import ConsoleHomePage from "../page";
import ConsoleOperatorsPage from "../operators/page";
import NewOperatorPage from "../operators/new/page";
import { makeOperator } from "../operators/new/actions";

const id = (group: string, n: string) => `c0a502e0-${group}-4000-8000-0000000000${n}`;
const TENANT = { one: id("0001", "01"), two: id("0001", "02") };
const NAME = { one: "R1a Pages One Ltd", two: "R1a Pages Two Ltd" };
const SLUG = { one: "r1a-pages-one", two: "r1a-pages-two" };
const PERSON = { sam: id("0002", "01"), max: id("0002", "02"), tia: id("0002", "03") };
const EMAIL = { sam: "sam@r1a-pages.invalid", max: "max@r1a-pages.invalid", tia: "tia@r1a-pages.invalid" } as const;
const TWO_MADE_AT = new Date("2026-10-02T10:30:00.000Z");

let owner: Pool;
type Query = Record<string, string | string[] | undefined>;

async function sweep(): Promise<void> {
  const { rows } = await owner.query(`select id from tenants where slug like 'r1a-pages-%' or id = any($1::uuid[])`, [Object.values(TENANT)]);
  const all = rows.map((row: { id: string }) => row.id);
  for (const table of ["events", "memberships"]) await owner.query(`delete from ${table} where tenant_id = any($1::uuid[])`, [all]);
  await owner.query(`delete from tenants where id = any($1::uuid[])`, [all]);
  await owner.query(`delete from platform_seats where user_id in (select id from users where email like '%@r1a-pages.invalid')`);
  await owner.query(`delete from users where email like '%@r1a-pages.invalid'`);
  await owner.query(`delete from chain_service_status where instance = 'gateway' and dart_rev = 'r1apages'`);
}

/** Signs `person` in (null is nobody) at `pathname`. */
function as(person: keyof typeof PERSON | null, pathname = ""): void {
  who.userId = person === null ? null : PERSON[person];
  who.email = person === null ? "" : EMAIL[person];
  who.pathname = pathname;
}

/** The page's markup, or the thrown `NEXT_…` it answered with. */
async function render(page: () => Promise<ReactElement>): Promise<string> {
  try {
    return renderToStaticMarkup(await page());
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    if (message.startsWith("NEXT_")) return message;
    throw cause;
  }
}

const home = () => render(() => ConsoleHomePage());
const operators = (query: Query = {}) => render(() => ConsoleOperatorsPage({ searchParams: Promise.resolve(query) }));
const newOperator = (query: Query = {}) => render(() => NewOperatorPage({ searchParams: Promise.resolve(query) }));
const shellAround = (children: ReactNode) => render(() => ConsoleShell({ children }));

/** Posts the New operator form's fields as a browser would, and returns where the action sent it. */
async function post(fields: Record<string, string>): Promise<string> {
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) body.set(name, value);
  try {
    await makeOperator(body);
  } catch (cause) {
    const match = /^NEXT_REDIRECT (.+)$/.exec(cause instanceof Error ? cause.message : String(cause));
    if (match) return match[1] as string;
    throw cause;
  }
  throw new Error("the action returned instead of redirecting");
}

const words = (html: string) =>
  html
    .replace(/<[^>]+>/g, "\n")
    .replaceAll("&#x27;", "'")
    .replaceAll("&amp;", "&")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
const anchors = (html: string) =>
  [...html.matchAll(/<a\b[^>]*href="([^"]*)"[^>]*>([^<]*)<\/a>/g)].map((m): [string, string] => [(m[1] ?? "").replaceAll("&amp;", "&"), m[2] ?? ""]);
const tenantCount = async () => ((await owner.query(`select count(*)::int as n from tenants`)).rows[0] as { n: number }).n;

beforeAll(async () => {
  owner = ownerPool();
  await sweep();
  await owner.query(`insert into tenants (id, name, slug, created_at) values ($1, $2, $3, now() - interval '2 days'), ($4, $5, $6, $7)`, [
    TENANT.one, NAME.one, SLUG.one, TENANT.two, NAME.two, SLUG.two, TWO_MADE_AT,
  ]);
  await owner.query(`insert into users (id, email, display_name) values ($1, $2, 'Sam P.'), ($3, $4, null), ($5, $6, 'Tia P.')`, [
    PERSON.sam, EMAIL.sam, PERSON.max, EMAIL.max, PERSON.tia, EMAIL.tia,
  ]);
  await owner.query(`insert into memberships (tenant_id, user_id, role) values ($1, $2, 'owner'), ($3, $4, 'owner')`, [
    TENANT.one, PERSON.max, TENANT.two, PERSON.tia,
  ]);
  await owner.query(`insert into platform_seats (user_id, note) values ($1, 'the console pages test')`, [PERSON.sam]);
  await owner.query(
    `insert into events (tenant_id, stream, type, payload, actor_user_id, reference, created_at) values ($1, $2, 'TenantCreated', $3, $4, $5, $6)`,
    [TENANT.two, `tenant:${TENANT.two}`, JSON.stringify({ name: NAME.two, slug: SLUG.two, ownerEmail: EMAIL.tia, note: null }), PERSON.sam, `tenant.created:${TENANT.two}`, TWO_MADE_AT],
  );
});

afterAll(async () => {
  try {
    await sweep();
    const { rows } = await owner.query(
      `select (select count(*) from tenants where slug like 'r1a-pages-%')::int as tenants,
              (select count(*) from users where email like '%@r1a-pages.invalid')::int as users`,
    );
    expect(rows, "this file leaves nothing behind").toEqual([{ tenants: 0, users: 0 }]);
  } finally {
    await owner.end();
  }
});

describe("R1a — the console's pages, for a person who holds a live platform seat", () => {
  it("the shell: the menu's Console › Home, Operators — the page itself marked — and the profile: The platform above the name, platform seat, Sign out; no operators heading over nothing", async () => {
    as("sam", "/console");
    const html = await shellAround(<main>the page itself</main>);
    expect(html).toContain('<nav aria-label="Menu"');
    expect(html).toContain("<main>the page itself</main>");
    const menu = html.slice(html.indexOf("</details>"), html.indexOf("</nav>"));
    expect(words(menu)).toEqual([CONSOLE_WORDS.section, CONSOLE_WORDS.home, CONSOLE_WORDS.operators]);
    expect(menu).toMatch(new RegExp(`<span aria-current="page"[^>]*>${CONSOLE_WORDS.home}</span>`));
    expect(anchors(menu)).toEqual([["/console/operators", CONSOLE_WORDS.operators]]);
    const block = html.slice(html.indexOf("<details"), html.indexOf("</details>"));
    expect(words(block)).toEqual([CONSOLE_WORDS.platform, "Sam P.", "Sam P.", EMAIL.sam, CONSOLE_WORDS.role, SHELL_WORDS.signOut]);
    expect(block).not.toContain(SHELL_WORDS.operator);
    expect(block).toContain('action="/api/auth/sign-out"');
  });

  it("the home: the gateway per instance, the queue's numbers with the oldest, the operators' count and its link, the live platform seats' count", async () => {
    await owner.query(`delete from chain_service_status`);
    await owner.query(
      `insert into chain_service_status (instance, runtime_spec_version, vendored_spec_version, dart_rev, last_synced_block, root_matches, heartbeat_at, version_pair_at, version_pair_by)
       values ('gateway', 8001020, 8001020, 'r1apages', 4242, true, now() - interval '12 seconds', now() - interval '1 hour', 'serve')`,
    );
    try {
      as("sam");
      const html = await home();
      const seen = words(html);
      for (const word of [CONSOLE_WORDS.gateway, "gateway", CONSOLE_WORDS.queue, QUEUE_WORDS.queued, QUEUE_WORDS.running, QUEUE_WORDS.failedRetrying, QUEUE_WORDS.failedForHand, CONSOLE_WORDS.operatorsCard, CONSOLE_WORDS.platformSeats]) {
        expect(seen, word).toContain(word);
      }
      // The operators' count, as the request counts it, and the way to them.
      expect(html).toContain(`>${await tenantCount()}<`);
      expect(anchors(html)).toContainEqual(["/console/operators", CONSOLE_WORDS.operators]);
      // The gateway's card reads its row: the block, and no finding for a fresh pulse with the roots agreeing.
      expect(html).toContain("4,242");
    } finally {
      await owner.query(`delete from chain_service_status`);
    }
  });

  it("the Operators page: every operator, its owner, who made it and when — or before the console — and New operator; NO row opens a desk (P-4)", async () => {
    as("sam", "/console/operators");
    const html = await operators();
    const seen = words(html);
    expect(seen).toContain(NAME.one);
    expect(seen).toContain(NAME.two);
    expect(seen).toContain(EMAIL.max);
    expect(seen).toContain("Tia P.");
    expect(seen).toContain(CONSOLE_WORDS.beforeConsole);
    expect(seen).toContain(madeCell({ madeBy: { name: "Sam P.", email: EMAIL.sam }, madeAt: TWO_MADE_AT }));
    expect(anchors(html)).toContainEqual(["/console/operators/new", CONSOLE_WORDS.newOperator]);
    expect(anchors(html).filter(([href]) => href.startsWith("/o")), "the console reads an operator, it never enters one").toEqual([]);
  });

  it("New operator: the form — a name, a slug, the owner's address, a note — and Cancel back to the operators", async () => {
    as("sam", "/console/operators/new");
    const html = await newOperator();
    // Each control's own tag, whole, whatever order React writes its attributes in.
    const control = (element: "input" | "textarea", name: string) => {
      const found = [...html.matchAll(new RegExp(`<${element}\\b[^>]*>`, "g"))].map((m) => m[0]).find((tag) => tag.includes(`name="${name}"`));
      expect(found, `the form's ${name}`).toBeDefined();
      return found ?? "";
    };
    expect(control("input", "name")).toContain('required=""');
    expect(control("input", "name")).toContain('maxLength="120"');
    expect(control("input", "slug")).toContain('required=""');
    expect(control("input", "ownerEmail")).toContain('type="email"');
    expect(control("input", "ownerEmail")).toContain('required=""');
    expect(control("textarea", "note")).toContain('maxLength="200"');
    expect(control("textarea", "note"), "the note is optional").not.toContain("required");
    expect(anchors(html)).toContainEqual(["/console/operators", OPERATOR_FORM.cancel]);
    expect(words(html)).toContain(OPERATOR_FORM.submit);
  });

  it("the act: a refusal by its code, said on the form page; a make lands on the Operators page with its banner — the owner's address that signs in", async () => {
    as("sam");
    const before = await tenantCount();
    expect(await post({ name: "R1a Pages Three Ltd", slug: "Not A Slug", ownerEmail: "owner-three@r1a-pages.invalid", note: "" })).toBe(
      "/console/operators/new?msg=operator_slug_invalid",
    );
    expect(await post({ name: "R1a Pages Three Ltd", slug: SLUG.one, ownerEmail: "owner-three@r1a-pages.invalid", note: "" })).toBe(
      "/console/operators/new?msg=operator_slug_taken",
    );
    expect(await tenantCount(), "a refusal writes nothing").toBe(before);
    expect(words(await newOperator({ msg: "operator_slug_taken" }))).toContain(CONSOLE_MESSAGES.operator_slug_taken);
    // A key the page does not know says nothing.
    expect(words(await newOperator({ msg: "operator_bogus" }))).toEqual(words(await newOperator()));

    expect(await post({ name: "R1a Pages Three Ltd", slug: "r1a-pages-three", ownerEmail: "owner-three@r1a-pages.invalid", note: "the pages test" })).toBe(
      "/console/operators?made=r1a-pages-three",
    );
    expect(await tenantCount()).toBe(before + 1);
    expect(words(await operators({ made: "r1a-pages-three" }))).toContain(operatorMadeBanner("R1a Pages Three Ltd", "owner-three@r1a-pages.invalid"));
    // A slug nobody made says nothing.
    expect(words(await operators({ made: "r1a-pages-nobody" }))).toEqual(words(await operators()));
  });
});

describe("R1a — the console's pages, for a person with no platform seat", () => {
  it("the operator's owner reads the one sentence and a 404 on every console page — the shell drawn round nothing", async () => {
    as("max");
    expect(await home()).toBe("NEXT_NOT_FOUND");
    expect(await operators()).toBe("NEXT_NOT_FOUND");
    expect(await newOperator()).toBe("NEXT_NOT_FOUND");
    expect(words(await render(async () => ConsoleNotFound()))).toEqual([NO_PLATFORM_SEAT]);
    // THE LAYOUT NEVER REFUSES: the page bare, nothing of the console drawn.
    expect(await shellAround(<main>the page itself</main>)).toBe("<main>the page itself</main>");
  });

  it("nobody signed in is sent to sign in, before anything is read", async () => {
    as(null);
    expect(await home()).toBe("NEXT_REDIRECT /sign-in");
    expect(await operators()).toBe("NEXT_REDIRECT /sign-in");
  });

  it("a crafted post from an unseated session writes nothing and is sent back to the form, whose gate answers the one sentence", async () => {
    as("max");
    const before = await tenantCount();
    expect(await post({ name: "R1a Pages Crafted Ltd", slug: "r1a-pages-crafted", ownerEmail: "crafted@r1a-pages.invalid", note: "" })).toBe(
      "/console/operators/new",
    );
    expect(await tenantCount()).toBe(before);
    expect(await newOperator()).toBe("NEXT_NOT_FOUND");
  });
});
