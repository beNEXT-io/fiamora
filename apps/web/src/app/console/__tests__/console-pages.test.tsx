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
import { ON_CHAIN_SPANS, ownerPool, plantChainHalf, plantDefaultPolicies } from "@/db/__tests__/helpers";
import { UNDER_GATE } from "@/test/gate";
import { NO_PLATFORM_SEAT } from "@/modules/platform";
import { SHELL_WORDS } from "@/app/o/_components/words";
import {
  CONSOLE_MESSAGES,
  CONSOLE_WORDS,
  CREATED_WORDS,
  CUSTODY_WORDS,
  INVITATIONS_WORDS,
  JOBS_WORDS,
  OPERATOR_COLUMNS,
  OPERATOR_FORM,
  OPERATOR_PAGE_WORDS,
  PLATFORM_WORDS,
  QUEUE_WORDS,
  REGISTER_WORDS,
  SEATS_WORDS,
  operatorCreatedBanner,
  pendingInvitationsLine,
} from "../_components/words";

/** The signed-in person, the page's path, and the browser's cookies (R1c: the draft and the operator link live here). */
const who = vi.hoisted(() => ({ userId: null as string | null, email: "", pathname: "", jar: new Map<string, string>() }));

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
  // A JAR, the seats test's shape (R1c): an action's cookie is what the page it redirects to reads.
  cookies: async () => ({
    get: (name: string) => {
      const value = who.jar.get(name.replace(/^__Host-/, ""));
      return value === undefined || value === "" ? undefined : { name, value };
    },
    // As a browser applies it: a cookie set empty or with `maxAge: 0` (`clearCookie`'s shape) is gone, not held empty.
    set: (name: string, value: string, options?: { maxAge?: number }) => {
      if (value === "" || options?.maxAge === 0) who.jar.delete(name.replace(/^__Host-/, ""));
      else who.jar.set(name.replace(/^__Host-/, ""), value);
    },
    delete: (name: string) => {
      who.jar.delete(name.replace(/^__Host-/, ""));
    },
  }),
}));

import ConsoleShell from "../layout";
import ConsoleNotFound from "../not-found";
import ConsoleHomePage from "../page";
import ConsoleOperatorsPage from "../operators/page";
import NewOperatorPage from "../operators/new/page";
import { makeOperator } from "../operators/new/actions";
import ConsoleOperatorPage from "../operators/[slug]/page";
import ConsoleOperatorNotFound from "../operators/[slug]/not-found";
import ConsoleJobsPage from "../jobs/page";
import ConsoleCustodyPage from "../custody/page";
import ConsoleSeatsPage from "../seats/page";
import GrantSeatPage from "../seats/new/page";
import RevokeSeatPage from "../seats/[seatId]/revoke/page";
import RevokeSeatNotFound from "../seats/[seatId]/revoke/not-found";
import { grantSeat, revokeSeat } from "../seats/actions";
import InviteOperatorPage from "../operators/invite/page";
import { issueInvitation } from "../operators/invite/actions";
import ConsoleInvitationsPage from "../invitations/page";
import WithdrawInvitationPage from "../invitations/[invitationId]/withdraw/page";
import { withdrawInvitation } from "../invitations/actions";
import { GET as operatorLink } from "../operator-link/route";
import { GET as operatorJoin } from "../../o/join/operator/route";
import { GET as operatorRedeem } from "../../o/join/operator/redeem/route";
import { NextRequest } from "next/server";
import { GET as operatorsFile } from "../operators.csv/route";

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
  // BY MEMBER AS WELL AS BY SLUG (R1c): every operator this file can make has its owner in this file's own domain —
  // so a refusal that regresses and makes `new` or `join` is swept with the rest, not left to hold its owner's row.
  const { rows } = await owner.query(
    `select id from tenants where slug like 'r1a-pages-%' or id = any($1::uuid[])
        or id in (select m.tenant_id from memberships m join users u on u.id = m.user_id where u.email like '%@r1a-pages.invalid')`,
    [Object.values(TENANT)],
  );
  const all = rows.map((row: { id: string }) => row.id);
  // R1c: this file's operator invitations, before the tenants an accepted one names and the people it names.
  await owner.query(`delete from operator_invitations where slug like 'r1a-pages-%' or owner_email like '%@r1a-pages.invalid' or slug in ('new', 'join')`);
  // R1b: the register's, the operator page's and the jobs page's rows too, child tables before their parents.
  for (const table of [
    "events",
    "chain_mediation_hands",
    "chain_jobs",
    "chain_settlements",
    "chain_assets",
    "seats",
    "verdicts",
    "marketplaces",
    "asset_policies",
    "assets",
    "legal_entities",
    "memberships",
  ]) {
    await owner.query(`delete from ${table} where tenant_id = any($1::uuid[])`, [all]);
  }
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
const operatorPage = (slug: string) => render(() => ConsoleOperatorPage({ params: Promise.resolve({ slug }) }));
const jobs = (query: Query = {}) => render(() => ConsoleJobsPage({ searchParams: Promise.resolve(query) }));
const newOperator = (query: Query = {}) => render(() => NewOperatorPage({ searchParams: Promise.resolve(query) }));
const custody = (query: Query = {}) => render(() => ConsoleCustodyPage({ searchParams: Promise.resolve(query) }));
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
/** One table row's cells as a person reads them — the row found by its first cell's words, each cell's words joined. */
const assetRow = (html: string, first: string): string[] => {
  const row = [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map((m) => m[1] ?? "").find((tr) => words(tr)[0] === first);
  return row === undefined ? [] : [...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)].map((m) => words(m[1] ?? "").join(" "));
};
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
  it("the shell: the menu's Console › Home, Operators, Jobs — the page itself marked — and the profile: The platform above the name, platform seat, Sign out; no operators heading over nothing", async () => {
    as("sam", "/console");
    const html = await shellAround(<main>the page itself</main>);
    expect(html).toContain('<nav aria-label="Menu"');
    expect(html).toContain("<main>the page itself</main>");
    const menu = html.slice(html.indexOf("</details>"), html.indexOf("</nav>"));
    // R1b (stop 6): the jobs page, the menu's third word; R1c: custody (stop 2), the seats (stop 3), the invitations (stop 4).
    expect(words(menu)).toEqual([
      CONSOLE_WORDS.section,
      CONSOLE_WORDS.home,
      CONSOLE_WORDS.operators,
      CONSOLE_WORDS.jobs,
      CONSOLE_WORDS.custody,
      CONSOLE_WORDS.seats,
      CONSOLE_WORDS.invitations,
    ]);
    expect(menu).toMatch(new RegExp(`<span aria-current="page"[^>]*>${CONSOLE_WORDS.home}</span>`));
    expect(anchors(menu)).toEqual([
      ["/console/operators", CONSOLE_WORDS.operators],
      ["/console/jobs", CONSOLE_WORDS.jobs],
      ["/console/custody", CONSOLE_WORDS.custody],
      ["/console/seats", CONSOLE_WORDS.seats],
      ["/console/invitations", CONSOLE_WORDS.invitations],
    ]);
    const block = html.slice(html.indexOf("<details"), html.indexOf("</details>"));
    expect(words(block)).toEqual([CONSOLE_WORDS.platform, "Sam P.", "Sam P.", EMAIL.sam, CONSOLE_WORDS.role, SHELL_WORDS.signOut]);
    expect(block).not.toContain(SHELL_WORDS.operator);
    expect(block).toContain('action="/api/auth/sign-out"');
  });

  it("custody as one register (console chore 1, stop 5; addendum 4, C): the sentence first, the key line and the paragraph — each led in bold — the search, the five filters with their counts; an operator that holds nothing no row (R1c, stop 2; ruling 3.4)", async () => {
    as("sam", "/console/custody");
    const html = await custody();
    const seen = words(html);
    expect(html).toMatch(new RegExp(`<h1[^>]*>${CUSTODY_WORDS.title}</h1>`));
    // THE SENTENCE FIRST — counted over every operator in the database the suite shares, so read by its shape; its first
    // sentence bold (addendum 4, C).
    const first = seen[seen.indexOf(CUSTODY_WORDS.title) + 1] ?? "";
    expect(first === `The platform holds the keys to ${CUSTODY_WORDS.noAccount}.` || /^The platform holds the keys to \d+ accounts? — \d+ registered on the chain, $/.test(first), first).toBe(true);
    expect(html).toMatch(/<p class="text-sm"><strong>The platform holds the keys to /);
    expect(seen.join(" ")).toMatch(/It also sits on (no|\d+) assets? as (its|their) mediator and auditor\. \d+ of the (no|\d+) operators? hold anything on chain\./);
    expect(html).toContain(`<strong>${CUSTODY_WORDS.tier0.replace("'", "&#x27;")}</strong> <code>${CUSTODY_WORDS.tier0Label}</code>`);
    expect(html).toContain(`<strong>${CUSTODY_WORDS.seed}</strong> ${CUSTODY_WORDS.keyOf.replace("'", "&#x27;")}`);
    expect(html).toContain(`placeholder="${CUSTODY_WORDS.searchPlaceholder}"`);
    for (const filter of Object.values(CUSTODY_WORDS.filters)) expect(seen, filter).toContain(filter);
    // This file's operators hold no account and no seat: none of them is a row.
    for (const slug of [SLUG.one, SLUG.two]) expect(anchors(html).map(([href]) => href), slug).not.toContain(`/console/operators/${slug}`);
    expect(await custody({ q: "r1a-pages" })).toContain("nothing matches &quot;r1a-pages&quot;");
    expect(anchors(html).filter(([href]) => href.startsWith("/o")), "the console reads an operator, it never enters one").toEqual([]);
  });

  it("the home: three cards — the gateway per instance in its rows, the queue's seven rows (stopped its own: addendum 3, A), the platform's six with the way to the Operators register (R1b, stops 1–3)", async () => {
    await owner.query(`delete from chain_service_status`);
    await owner.query(
      `insert into chain_service_status (instance, runtime_spec_version, vendored_spec_version, dart_rev, last_synced_block, root_matches, heartbeat_at, version_pair_at, version_pair_by)
       values ('gateway', 8001020, 8001020, 'r1apages', 4242, true, now() - interval '12 seconds', now() - interval '1 hour', 'serve')`,
    );
    try {
      as("sam");
      const html = await home();
      const seen = words(html);
      for (const word of [CONSOLE_WORDS.gateway, "gateway", CONSOLE_WORDS.queue, CONSOLE_WORDS.platformCard]) expect(seen, word).toContain(word);
      for (const label of [QUEUE_WORDS.queued, QUEUE_WORDS.running, QUEUE_WORDS.failed, QUEUE_WORDS.stopped, QUEUE_WORDS.awaiting, QUEUE_WORDS.oldest, QUEUE_WORDS.failures]) {
        expect(seen, label).toContain(label);
      }
      // THE STOPPED ROW BENEATH THE FAILED, in that order (addendum 3, A) — the card's labels as the page draws them.
      expect(seen.indexOf(QUEUE_WORDS.stopped), "stopped beneath failed").toBe(seen.indexOf(QUEUE_WORDS.failed) + 3);
      for (const label of [PLATFORM_WORDS.operators, PLATFORM_WORDS.assets, PLATFORM_WORDS.marketplaces, PLATFORM_WORDS.people, PLATFORM_WORDS.platformSeats, PLATFORM_WORDS.lastCreated]) {
        expect(seen, label).toContain(label);
      }
      // The operators' count, as the request counts it, and the way to them.
      expect(html).toContain(`>${await tenantCount()}<`);
      expect(anchors(html)).toContainEqual(["/console/operators", CONSOLE_WORDS.operators]);
      // The gateway's card reads its row: the registers' block, the pair in the founder's words, and nothing amber.
      expect(seen).toContain("chain: matches · gateway's copy at block 4,242");
      expect(seen.some((line) => line.startsWith("chain: 8001020 · gateway: 8001020 · dart protocol r1apages · at ")), "the pair in step, one line").toBe(true);
      // NOTHING AMBER IN THE GATEWAY'S CARD — the card this test planted, and only it (rule 17; the review): the queue
      // card reads every operator's jobs, so a failing job any other file left would turn the whole page amber.
      const [from, to] = [html.indexOf(`aria-label="${CONSOLE_WORDS.gateway}"`), html.indexOf(`aria-label="${CONSOLE_WORDS.queue}"`)];
      expect(from, "the gateway's card is on the page").toBeGreaterThan(-1);
      expect(to, "the queue's card follows it").toBeGreaterThan(from);
      expect(html.slice(from, to)).not.toContain("text-amber-800");
      // R1a's two tiles are gone: one platform card in their place.
      expect(seen).not.toContain("Platform seats");
    } finally {
      await owner.query(`delete from chain_service_status`);
    }
  });

  it("the Operators register: every operator, its owner, who created it and when — or before the console — and New operator; each name its page in the console, NO row opens a desk (P-4)", async () => {
    as("sam", "/console/operators");
    const html = await operators({ q: "r1a-pages" });
    const seen = words(html);
    expect(seen).toContain(NAME.one);
    expect(seen).toContain(NAME.two);
    expect(seen).toContain(EMAIL.max);
    expect(seen).toContain("Tia P.");
    expect(seen).toContain(CREATED_WORDS.beforeConsole);
    // The console's event: its clock, and by whom beneath it.
    expect(seen).toContain("2 Oct 2026, 10:30 UTC");
    expect(seen).toContain("by Sam P.");
    // THE CLOCK ON ONE LINE, never wrapped; the by-line beneath it may (the founder at the walk).
    expect(html).toContain('<span class="whitespace-nowrap">2 Oct 2026, 10:30 UTC</span>');
    expect(html).toContain('<span class="text-neutral-600">by Sam P.</span>');
    expect(anchors(html)).toContainEqual(["/console/operators/new", CONSOLE_WORDS.newOperator]);
    expect(anchors(html)).toContainEqual([`/console/operators/${SLUG.one}`, NAME.one]);
    expect(anchors(html)).toContainEqual([`/console/operators/${SLUG.two}`, NAME.two]);
    expect(anchors(html).filter(([href]) => href.startsWith("/o")), "the console reads an operator, it never enters one").toEqual([]);
    void TWO_MADE_AT;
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

    // R1b (stop 7; addendum 1, O): the code follows the act — `?created=`.
    expect(await post({ name: "R1a Pages Three Ltd", slug: "r1a-pages-three", ownerEmail: "owner-three@r1a-pages.invalid", note: "the pages test" })).toBe(
      "/console/operators?created=r1a-pages-three",
    );
    expect(await tenantCount()).toBe(before + 1);
    expect(words(await operators({ created: "r1a-pages-three" }))).toContain(operatorCreatedBanner("R1a Pages Three Ltd", "owner-three@r1a-pages.invalid"));
    // A slug nobody created says nothing.
    expect(words(await operators({ created: "r1a-pages-nobody" }))).toEqual(words(await operators()));
    // The old code is no code: `?made=` says nothing either.
    expect(words(await operators({ made: "r1a-pages-three" }))).toEqual(words(await operators()));
  });
});

describe("R1a — the console's pages, for a person with no platform seat", () => {
  it("the operator's owner reads the one sentence and a 404 on every console page — the shell drawn round nothing", async () => {
    as("max");
    expect(await home()).toBe("NEXT_NOT_FOUND");
    expect(await operators()).toBe("NEXT_NOT_FOUND");
    expect(await newOperator()).toBe("NEXT_NOT_FOUND");
    // R1b: the operator's page and the jobs page, the same one answer; an operator's page's not-found the console's one sentence for him.
    expect(await operatorPage(SLUG.one)).toBe("NEXT_NOT_FOUND");
    expect(await jobs()).toBe("NEXT_NOT_FOUND");
    // R1c (stop 2): custody, the same one answer.
    expect(await custody()).toBe("NEXT_NOT_FOUND");
    expect(words(await render(async () => ConsoleOperatorNotFound()))).toEqual([NO_PLATFORM_SEAT]);
    expect(words(await render(async () => ConsoleNotFound()))).toEqual([NO_PLATFORM_SEAT]);
    // THE LAYOUT NEVER REFUSES: the page bare, nothing of the console drawn.
    expect(await shellAround(<main>the page itself</main>)).toBe("<main>the page itself</main>");
  });

  it("nobody signed in is sent to sign in, before anything is read", async () => {
    as(null);
    expect(await home()).toBe("NEXT_REDIRECT /sign-in");
    expect(await operators()).toBe("NEXT_REDIRECT /sign-in");
    expect(await operatorPage(SLUG.one)).toBe("NEXT_REDIRECT /sign-in");
    expect(await jobs()).toBe("NEXT_REDIRECT /sign-in");
    expect(await custody()).toBe("NEXT_REDIRECT /sign-in");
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

/* ══════════════════════════════════════════════════════════════════════════
 * R1b — THE CONSOLE'S PAGES IN THE FOUNDER'S WORDS AND REGISTERS (the order's
 * stops 1–7; addendum 1): the home's gateway card in its mismatch forms, the
 * Operators register — search, filters, sort, a hundred a page, its file — an
 * operator's own page, and the jobs page with its four filters.
 *
 * THIS DESCRIBE'S OWN ROWS: an owned operator with an asset, a marketplace, a
 * person with a seat, and a job of every standing the jobs page names; an
 * ownerless one beside it, so *without an owner* has a row it must refuse; a
 * hundred and one more, so the register's cut is reached; two gateway
 * instances, one in each mismatch form. Every check asks the markup a person
 * reads.
 * ══════════════════════════════════════════════════════════════════════════ */
describe("R1b — the console's pages in the founder's words and registers", () => {
  const OWNED = id("0001", "03");
  const OWNERLESS = id("0001", "04");
  const ENTITY = id("0003", "01");
  const ASSET = id("0004", "01");
  const MARKET = id("0005", "01");
  const SLUG_R1B = { owned: "r1a-pages-r1b-owned", ownerless: "r1a-pages-r1b-ownerless" };
  const NAME_R1B = { owned: "R1b Pages Owned Ltd", ownerless: "R1b Pages Ownerless Ltd" };
  /** Settlement-shaped references, as the gateway keys a `mediate` job. */
  const SETTLE = { held: id("0006", "01"), decided: id("0006", "02") };
  const VERDICT = { engine: id("0007", "01"), person: id("0007", "02") };
  const BULK = 101;

  /** A job, keyed on its settlement where one is planted (under the gate) — as both writers fill `settlement_id`. */
  const job = (domainRef: string, kind: string, state: string, extra: string, error: string | null, createdAgo: string, settlement: string | null = null) =>
    owner.query(
      `insert into chain_jobs (tenant_id, kind, domain_ref, state, attempts, last_attempt_at, next_attempt_at, last_error, created_at, settlement_id)
       values ($1, $2, $3, $4, ${extra}, $5, now() - $6::interval, $7)`,
      [OWNED, kind, domainRef, state, error, createdAgo, settlement],
    );

  beforeAll(async () => {
    await owner.query(`insert into tenants (id, name, slug, created_at) values ($1, $2, $3, now() - interval '1 day'), ($4, $5, $6, now() - interval '2 days')`, [
      OWNED, NAME_R1B.owned, SLUG_R1B.owned, OWNERLESS, NAME_R1B.ownerless, SLUG_R1B.ownerless,
    ]);
    await owner.query(`insert into memberships (tenant_id, user_id, role) values ($1, $2, 'owner'), ($1, $3, 'member')`, [OWNED, PERSON.tia, PERSON.max]);
    await owner.query(
      `insert into legal_entities (id, tenant_id, legal_name, entity_kind, jurisdiction, registration_ref) values ($1, $2, 'R1b Pages Issuer Ltd', 'company', 'GB', 'C0A502E1')`,
      [ENTITY, OWNED],
    );
    await owner.query(`insert into assets (id, tenant_id, legal_entity_id, name, instrument_type, total_supply) values ($1, $2, $3, 'R1b Pages Ordinaries', 'equity_share', 5000)`, [
      ASSET, OWNED, ENTITY,
    ]);
    await plantDefaultPolicies(owner, [OWNED]);
    await owner.query(`insert into marketplaces (id, tenant_id, name, slug) values ($1, $2, 'R1b Pages Market', 'r1a-pages-r1b-market')`, [MARKET, OWNED]);
    await owner.query(`insert into seats (tenant_id, asset_id, user_id, role, granted_by) values ($1, $2, $3, 'issuer', $4)`, [OWNED, ASSET, PERSON.max, PERSON.tia]);
    if (UNDER_GATE) await plantChainHalf(owner, { tenantId: OWNED, assetId: ASSET, onChainAssetId: ON_CHAIN_SPANS.consolePages.from + 1 });
    // REAL SETTLEMENTS AND HANDS (addendum 1, A), under the gate, where the chain half exists: both cases pending, a
    // hold on the held one, a person's decision on the decided one — laid FIRST, the decoy a predicate that lost
    // `settlement_id` would read for the held case too (rule 16). Off the gate, the jobs alone: no settlement to key.
    const keyed = UNDER_GATE;
    if (keyed) {
      const { rows: chain } = await owner.query<{ id: string }>(`select id from chain_assets where tenant_id = $1 and asset_id = $2`, [OWNED, ASSET]);
      await owner.query(
        `insert into chain_settlements (id, tenant_id, origin, chain_asset_id, domain_state) values ($1, $3, 'external', $4, 'pending'), ($2, $3, 'external', $4, 'pending')`,
        [SETTLE.decided, SETTLE.held, OWNED, chain[0]!.id],
      );
      const { rows: mediator } = await owner.query<{ id: string }>(
        `insert into seats (tenant_id, asset_id, user_id, role, granted_by) values ($1, $2, $3, 'mediator', $3) returning id`,
        [OWNED, ASSET, PERSON.tia],
      );
      await owner.query(
        `insert into verdicts (id, tenant_id, subject_id, action, allowed, reasons, ruleset_version, context, reference)
         values ($1, $2, $3, 'INVEST', true, '[]'::jsonb, 'r1a-pages-r1b.1', '{}'::jsonb, 'r1a-pages-r1b:decision')`,
        [VERDICT.person, OWNED, PERSON.tia],
      );
      await owner.query(
        `insert into chain_mediation_hands (tenant_id, settlement_id, kind, verdict_id, until, seat_id, user_id)
         values ($1, $2, 'decision', $3, null, $4, $5), ($1, $6, 'hold', null, now() + interval '1 day', $4, $5)`,
        [OWNED, SETTLE.decided, VERDICT.person, mediator[0]!.id, PERSON.tia, SETTLE.held],
      );
    }
    // A job of every standing the page names — the decided case's yield FIRST, so a reader counting every yield finds it.
    const on = (settlement: string) => (keyed ? settlement : null);
    await job(`${SETTLE.decided}:${VERDICT.engine}`, "mediate", "failed", "1, now() - interval '3 hours', null", "mediate job yields — a person's hand", "4 hours", on(SETTLE.decided));
    await job(`${SETTLE.held}:${VERDICT.engine}`, "mediate", "failed", "1, now() - interval '2 hours', null", "mediate job yields — a person's hand", "3 hours", on(SETTLE.held));
    await job(`${SETTLE.decided}:${VERDICT.person}`, "mediate", "done", "1, now() - interval '1 hour', null", null, "2 hours", on(SETTLE.decided));
    await job("r1a-pages-r1b:failing", "tokenize", "failed", "2, now() - interval '10 minutes', now() + interval '5 minutes'", "NodeUnreachable", "90 minutes");
    await job("r1a-pages-r1b:waiting", "settle", "queued", "0, null, now() + interval '30 seconds'", "the investor's account is not provisioned yet", "30 minutes");
    await owner.query(
      `insert into tenants (id, name, slug, created_at)
       select gen_random_uuid(), 'R1b Bulk ' || lpad(n::text, 3, '0'), 'r1a-pages-bulk-' || lpad(n::text, 3, '0'), now() - (n || ' minutes')::interval
         from generate_series(1, $1::int) n`,
      [BULK],
    );
  });

  /** One section of the home's gateway card, by its instance. */
  const instanceOf = (html: string, instance: string) => {
    const start = html.indexOf(`<section aria-label="${instance}"`);
    return start < 0 ? "" : html.slice(start, html.indexOf("</section>", start));
  };

  it("the home's gateway card in the founder's two mismatch forms, both in one frame: the pair's MISMATCH amber alone with its second line; the registers' MISMATCH amber alone (addendum 1, C)", async () => {
    await owner.query(`delete from chain_service_status`);
    await owner.query(
      `insert into chain_service_status (instance, runtime_spec_version, vendored_spec_version, dart_rev, last_synced_block, root_matches, heartbeat_at, version_pair_at, version_pair_by,
                                         watch_halted_at, watch_halt_block, watch_halt_text)
       values ('gateway', 8001040, 8001030, '76f766f7aa', 26560117, true, now() - interval '2 seconds', '2026-11-03T09:12:41Z', 'serve',
               '2026-11-03T09:12:41Z', 26560118, 'HALTED: the runtime moved under this build'),
              ('gateway-b', 8001030, 8001030, '76f766f7aa', 26553134, false, now() - interval '3 seconds', '2026-11-01T16:13:00Z', 'serve', null, null, null)`,
    );
    try {
      as("sam");
      const html = await home();
      const halted = instanceOf(html, "gateway");
      expect(words(halted)).toContain("chain: 8001040 · gateway: 8001030 —");
      expect(halted).toMatch(/<span class="text-amber-800">MISMATCH: gateway halted\. Contact technical support\.<\/span>/);
      expect(words(halted), "the second line beneath it").toContain("dart protocol 76f766f7 · at 3 Nov 2026, 09:12:41 UTC");
      expect(halted).toMatch(/<span class="text-amber-800">halted at block 26,560,118 since 3 Nov 2026, 09:12:41 UTC — HALTED: the runtime moved under this build<\/span>/);
      const unmatched = instanceOf(html, "gateway-b");
      expect(words(unmatched)).toContain("chain: does not match · gateway's copy at block 26,553,134 —");
      expect(unmatched).toMatch(/<span class="text-amber-800">MISMATCH: settlements will fail\. Contact technical support\.<\/span>/);
      expect(words(unmatched), "a pair in step is one line").toContain("chain: 8001030 · gateway: 8001030 · dart protocol 76f766f7 · at 1 Nov 2026, 16:13:00 UTC");
      // NO FINDINGS LIST ABOVE THE ROWS: each finding is said in its own row, once.
      expect(halted.match(/MISMATCH: gateway halted/g)).toHaveLength(1);
      expect(html).not.toContain("the replica root does not match");
    } finally {
      await owner.query(`delete from chain_service_status`);
    }
  });

  it("the register: newest first, Created as the heading, the search, the filters with their counts as links, no owner amber, every heading a link that sorts, the CSV (stop 4)", async () => {
    as("sam", "/console/operators");
    const html = await operators({ q: "r1a-pages-r1b" });
    const heads = [...html.matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/g)].map((m) => words(m[1] ?? "").join(" "));
    expect(heads.map((head) => head.replace(/ [↑↓]$/, ""))).toEqual([...OPERATOR_COLUMNS]);
    expect(heads, "Created, never Made").not.toContain("Made");
    // The search's own form, its field carrying the search, its placeholder the founder's.
    const field = [...html.matchAll(/<input\b[^>]*>/g)].map((m) => m[0]).find((tag) => tag.includes('name="q"')) ?? "";
    expect(field).toContain('value="r1a-pages-r1b"');
    expect(field).toContain(`placeholder="${REGISTER_WORDS.searchPlaceholder}"`);
    expect(words(html)).toContain(REGISTER_WORDS.show);
    // Newest first: the owned operator (a day old) before the ownerless (two days).
    const names = anchors(html).filter(([href]) => href.startsWith("/console/operators/r1a-pages-r1b")).map(([, text]) => text);
    expect(names).toEqual([NAME_R1B.owned, NAME_R1B.ownerless]);
    // The filters, each a link carrying `?show=` — all's without — the search and the sort kept, each with its count.
    const filterLink = (show: string) => anchors(html).find(([href]) => href === `/console/operators?q=r1a-pages-r1b${show === "all" ? "" : `&show=${show}`}&sort=created&dir=desc`);
    for (const show of ["all", "with-people", "with-assets", "without-owner"] as const) {
      expect(filterLink(show)?.[1], show).toMatch(new RegExp(`^${REGISTER_WORDS.filters[show]} \\d[\\d,]*$`));
    }
    // The heading sorts: Operator's link, A–Z first.
    expect(anchors(html).map(([href]) => href)).toContain("/console/operators?q=r1a-pages-r1b&sort=operator&dir=asc");
    // The file, with the view's search and sort.
    expect(anchors(html)).toContainEqual(["/console/operators.csv?q=r1a-pages-r1b&sort=created&dir=desc", REGISTER_WORDS.csv]);

    const ownerless = await operators({ q: "r1a-pages-r1b", show: "without-owner" });
    expect(anchors(ownerless).filter(([href]) => href.startsWith("/console/operators/r1a-pages")).map(([, text]) => text)).toEqual([NAME_R1B.ownerless]);
    expect(ownerless).toMatch(new RegExp(`<span class="text-amber-800">${REGISTER_WORDS.noOwner}</span>`));
    // Zeros greyed: the ownerless operator's figures.
    expect(ownerless).toMatch(/<span class="text-neutral-400">0<\/span>/);
  });

  it("the register's cut — twenty-five a page (console chore 1, ruling 3.7), the cut said, earlier and later as links, the size choice keeping the search", async () => {
    as("sam");
    const first = await operators({ q: "r1a-pages-bulk" });
    const listed = (html: string) => anchors(html).filter(([href]) => href.startsWith("/console/operators/r1a-pages-bulk"));
    expect(listed(first)).toHaveLength(25);
    expect(words(first)).toContain(`operators 1–25 of ${BULK}`);
    expect(anchors(first)).toContainEqual(["/console/operators?q=r1a-pages-bulk&sort=created&dir=desc&page=2", REGISTER_WORDS.later]);
    expect(anchors(first)).toContainEqual(["/console/operators?q=r1a-pages-bulk&sort=created&dir=desc&size=100", "100"]);
    // The current size bold and no link.
    expect(first).toContain('<span aria-current="true" class="font-semibold text-neutral-900">25</span>');
    const hundred = await operators({ q: "r1a-pages-bulk", size: "100" });
    expect(listed(hundred)).toHaveLength(100);
    expect(anchors(hundred)).toContainEqual(["/console/operators?q=r1a-pages-bulk&sort=created&dir=desc&size=100&page=2", REGISTER_WORDS.later]);
    const last = await operators({ q: "r1a-pages-bulk", page: "5" });
    expect(listed(last).map(([, text]) => text)).toEqual(["R1b Bulk 101"]);
    expect(anchors(last)).toContainEqual(["/console/operators?q=r1a-pages-bulk&sort=created&dir=desc&page=4", REGISTER_WORDS.earlier]);
  });

  it("the register as a file — the view's rows unpaged, as the CSV; nobody signed in is 401, a person with no seat 404 (addendum 1, M)", async () => {
    as("sam");
    const file = await operatorsFile(new Request("http://localhost/console/operators.csv?q=r1a-pages-r1b&sort=created&dir=desc"));
    expect(file.status).toBe(200);
    expect(file.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(file.headers.get("cache-control")).toBe("private, no-store");
    expect(file.headers.get("x-content-type-options")).toBe("nosniff");
    expect(file.headers.get("content-disposition")).toMatch(/^attachment; filename="operators-\d{4}-\d{2}-\d{2}\.csv"$/);
    const lines = (await file.text()).split("\r\n");
    expect(lines[0]).toBe("operator,slug,owners,created_at,created_by,assets,on_chain,marketplaces,people,jobs");
    expect(lines.slice(1, -1).map((line) => line.split(",")[1])).toEqual([SLUG_R1B.owned, SLUG_R1B.ownerless]);
    const bulk = await operatorsFile(new Request("http://localhost/console/operators.csv?q=r1a-pages-bulk"));
    expect((await bulk.text()).split("\r\n").length - 2, "the file is the view unpaged").toBe(BULK);

    as(null);
    expect((await operatorsFile(new Request("http://localhost/console/operators.csv"))).status).toBe(401);
    as("max");
    expect((await operatorsFile(new Request("http://localhost/console/operators.csv"))).status).toBe(404);
  });

  it("an operator's own page: its facts, its asset with its issuer (R1c), supply, denomination and chain half, its marketplace, its people with their roles and seats, its jobs — and no way into its desk (stop 5; P-4)", async () => {
    as("sam", `/console/operators/${SLUG_R1B.owned}`);
    const html = await operatorPage(SLUG_R1B.owned);
    const seen = words(html);
    expect(html).toMatch(new RegExp(`<h1[^>]*>${NAME_R1B.owned}</h1>`));
    for (const key of Object.values(OPERATOR_PAGE_WORDS.keys)) expect(seen, key).toContain(key);
    expect(seen).toContain(SLUG_R1B.owned);
    expect(seen).toContain("Tia P.");
    for (const section of [OPERATOR_PAGE_WORDS.assets, OPERATOR_PAGE_WORDS.marketplaces, OPERATOR_PAGE_WORDS.people, OPERATOR_PAGE_WORDS.jobs]) expect(seen, section).toContain(section);
    expect(seen).toContain("R1b Pages Ordinaries");
    expect(seen).toContain("5,000");
    expect(seen).toContain("GBP");
    // THE ISSUER BESIDE ITS ASSET (R1c, stop 1 (c): 0066's console read on `legal_entities`), then the chain half in
    // three columns (the founder at R1b's walk): Chain id, Code, Tokenisation — the asset's row, cell by cell.
    for (const column of OPERATOR_PAGE_WORDS.assetColumns) expect(seen, column).toContain(column);
    const asset = assetRow(html, "R1b Pages Ordinaries");
    expect(asset).toEqual(
      UNDER_GATE
        ? ["R1b Pages Ordinaries", "R1b Pages Issuer Ltd", "5,000", "GBP", `#${ON_CHAIN_SPANS.consolePages.from + 1}`, `ZZ${ON_CHAIN_SPANS.consolePages.from + 1}`, "complete"]
        : ["R1b Pages Ordinaries", "R1b Pages Issuer Ltd", "5,000", "GBP", "—", "—", "not started"],
    );
    expect(seen).not.toContain("not tokenised");
    expect(seen).not.toContain("issuers not shown yet");
    expect(seen).toContain("R1b Pages Market");
    expect(seen).toContain("issuer on R1b Pages Ordinaries");
    // A job's SUBJECT short, the whole reference in its hover title, a link to the jobs about it (R1c, stop 1 (a)).
    // ITS JOBS IN ONE SENTENCE AND A LINK (console chore 1, stop 4): five jobs on three subjects, two open — the failing
    // tokenise and the waiting settle — the held case said apart, amber; the way to them on the jobs page. No table.
    expect(html).toMatch(/5 jobs on 3 subjects, 2 open · <span class="text-amber-800">\d awaiting a mediator since \d/);
    expect(anchors(html), "addendum 2, A: the card opens on the operator's subjects").toContainEqual([`/console/jobs?operator=${SLUG_R1B.owned}&view=subjects`, "see the jobs"]);
    expect(seen, "the jobs table is gone").not.toContain("Last attempt");
    expect(seen[seen.indexOf("open jobs") + 1], "the open jobs key, the card's count").toBe("2");
    expect(anchors(html).filter(([href]) => href.startsWith("/o")), "the console reads an operator, it never enters one").toEqual([]);
  });

  it("an operator's page for a slug nobody holds: the 404, and its not-found says so to a seated reader — never the console's refusal", async () => {
    as("sam");
    expect(await operatorPage("r1a-pages-nobody")).toBe("NEXT_NOT_FOUND");
    expect(await operatorPage("Not A Slug")).toBe("NEXT_NOT_FOUND");
    expect(words(await render(async () => ConsoleOperatorNotFound()))).toEqual([OPERATOR_PAGE_WORDS.noOperator]);
  });

  /** Each subject row's whole id, from its Subject link's hover title, in the page's order — the first eights are shared. */
  const subjects = (html: string) =>
    [...html.matchAll(/<a href="\/console\/jobs\?subject=[^"]*" title="([^"]+)" class="underline underline-offset-4">/g)]
      .map((match) => match[1] ?? "")
      .filter((title) => title === SETTLE.held || title === SETTLE.decided || title === "r1a-pages-r1b");

  it("console chore 1 — the jobs page as it opens: the three rows first (addendum 3, B), the Show row and the standing links each with its count beside it, the subjects that need attention — stacked, the chain on a line, the State one word, the Last no seconds (stops 1, 2 (b)–(c); addendum 3, C)", async () => {
    as("sam", "/console/jobs");
    const page = await jobs({ operator: SLUG_R1B.owned });
    const seen = words(page);
    // THE THREE ROWS, first after the title, each label · number · what it means: the held case waits for a mediator —
    // off the gate the decided case's yield too, no settlement to key; the failing tokenise and the waiting settle move,
    // the retry the FAILING job's (the waiting settle's 30-second clock is the decoy); the decision's own job is done.
    const top = seen.indexOf(JOBS_WORDS.title);
    const day = "\\d+ [A-Z][a-z]{2} \\d{4}";
    expect(seen.slice(top + 1, top + 10)).toEqual([
      JOBS_WORDS.rows.person,
      UNDER_GATE ? "1" : "2",
      expect.stringMatching(
        // ADDENDUM 3, D (0067): under the gate the held case is a real settlement on R1b Pages Ordinaries — named by it.
        UNDER_GATE
          ? new RegExp(`^a mediate on a settlement of R1b Pages Ordinaries at R1b Pages Owned Ltd, waiting since ${day} for R1b Pages Owned Ltd's mediator to decide the case on their Desk$`)
          : new RegExp(`^2 waiting for a mediator, 0 stopped — the oldest since ${day} \\(less than a day\\)$`),
      ),
      JOBS_WORDS.rows.moving,
      "2",
      expect.stringMatching(new RegExp(`^1 queued, 0 running, 1 failing — the gateway is retrying, the next at (${day}, )?\\d{2}:\\d{2} UTC; if it keeps failing, open the subject for its error$`)),
      JOBS_WORDS.rows.done,
      "1",
      expect.stringMatching(new RegExp(`^on 1 subject; the last on ${day} at \\d{2}:\\d{2} UTC$`)),
    ]);
    expect(page, "the first row amber, its number with it").toMatch(/<span class="whitespace-nowrap font-semibold tabular-nums text-amber-800">\d<\/span>/);
    expect(page).not.toMatch(/subjects? needs? a person/);
    // THE SHOW ROW AND THE STANDINGS, each its count beside its link — outside it, so the smoke's `>awaiting a mediator</a>` stands.
    expect(page).toContain(`>awaiting a mediator</a> <span class="tabular-nums">${UNDER_GATE ? 1 : 2}</span>`);
    expect(page).toContain('>failures, last 24 h</a> <span class="tabular-nums">1</span>');
    expect(page).toContain('>stopped</a> <span class="tabular-nums">0</span>');
    // The held case and the failing subject under the gate; off it the decided case's yield awaits too (the review, #10).
    expect(page).toMatch(new RegExp(`aria-current="page" class="[^"]*font-semibold">needs attention</a> <span class="tabular-nums">${UNDER_GATE ? 2 : 3}</span>`));
    expect(page).toContain('>every subject</a> <span class="tabular-nums">3</span>');
    expect(page).toContain('>every job</a> <span class="tabular-nums">5</span>');
    expect(anchors(page).map(([href]) => href)).toContain(`/console/jobs?operator=${SLUG_R1B.owned}&view=jobs&state=awaiting`);
    expect(anchors(page).map(([href]) => href)).toContain(`/console/jobs?operator=${SLUG_R1B.owned}&view=jobs&failures=24h`);
    expect(seen).not.toContain("all");
    // THE SUBJECTS THAT NEED ATTENTION, the worst first, then the last clock: the held case's yield awaits; the subject
    // of the failing tokenise and the waiting settle is failing. The decided case — its decision's job done — is not here.
    expect(subjects(page)).toEqual(UNDER_GATE ? [SETTLE.held, "r1a-pages-r1b"] : [SETTLE.decided, SETTLE.held, "r1a-pages-r1b"]);
    for (const column of JOBS_WORDS.subjectColumns) expect(seen, column).toContain(column);
    // THE CHAIN ON A LINE, in words: the failing step its retry's clock and its attempts; the awaiting step amber.
    expect(page).toMatch(/tokenise retry at \d{2}:\d{2}:\d{2} UTC<span class="text-neutral-600"> 2 attempts<\/span> · settle queued</);
    expect(page).toContain('<span class="text-amber-800">mediate —</span>');
    // THE STATE IN ONE WORD (addendum 3, C): the held case *waiting*, amber; the failing subject *failing*, plain — nothing beneath either.
    expect(page).toContain('<span class="text-amber-800">waiting</span>');
    expect(seen).toContain(JOBS_WORDS.stateWords.failed);
    expect(page).not.toContain("failing — retry at");
    // STACKED: the name a person knows over what it is — the run's subject an asset the console cannot name.
    expect(page).toMatch(/title="r1a-pages-r1b" class="underline underline-offset-4">asset r1a-page…<\/a><span class="text-neutral-600">asset<\/span>/);
    // ADDENDUM 3, D (0067): the held case, a real settlement under the gate — its asset's name over *settlement ⟨first eight⟩*.
    if (UNDER_GATE) {
      expect(page).toContain(`title="${SETTLE.held}" class="underline underline-offset-4">R1b Pages Ordinaries</a><span class="text-neutral-600">settlement ${SETTLE.held.slice(0, 8)}…</span>`);
    }
    // THE ONE CLOCK, NO SECONDS; and the founder's widths on the five `<col>`s — 200 · 150 · 330 · 90 · 150, each the
    // content's width and the cell's own 16 px.
    expect(page).toMatch(/<span class="whitespace-nowrap">\d+ [A-Z][a-z]{2} \d{4}, \d{2}:\d{2} UTC<\/span>/);
    expect(page).not.toMatch(/<span class="whitespace-nowrap">\d+ [A-Z][a-z]{2} \d{4}, \d{2}:\d{2}:\d{2} UTC<\/span>/);
    // The rows' card table draws two widths of its own first; the subjects table's are the last five.
    expect([...page.matchAll(/<col style="width:(calc\(\d+px \+ 1rem\))"\/>/g)].map((match) => match[1]).slice(-5)).toEqual([
      "calc(184px + 1rem)",
      "calc(134px + 1rem)",
      "calc(314px + 1rem)",
      "calc(74px + 1rem)",
      "calc(134px + 1rem)",
    ]);
    // The Kind select is every job's alone; the search and the operator apply here.
    expect(page).not.toContain('name="kind"');
    expect(page).toContain('name="q"');
    expect(anchors(page).filter(([href]) => href.startsWith("/o")), "the console never enters an operator").toEqual([]);
  });

  it("every subject: the decided case's chain — *mediate — decided*, muted, beside its decision's own done — reads with the done, after the attention; the cut with the size choice", async () => {
    as("sam", "/console/jobs");
    const page = await jobs({ operator: SLUG_R1B.owned, view: "subjects" });
    expect(subjects(page)).toEqual(UNDER_GATE ? [SETTLE.held, "r1a-pages-r1b", SETTLE.decided] : [SETTLE.decided, SETTLE.held, "r1a-pages-r1b"]);
    if (UNDER_GATE) expect(page).toContain('<span class="text-neutral-600">mediate — decided</span> · mediate ✓');
    expect(words(page)).toContain("subjects 1–3 of 3");
    expect(anchors(page)).toContainEqual([`/console/jobs?operator=${SLUG_R1B.owned}&view=subjects&size=50`, "50"]);
    // The search (addendum 1, D): a subject's id from its start.
    expect(subjects(await jobs({ operator: SLUG_R1B.owned, view: "subjects", q: "R1A-PAGES" }))).toEqual(["r1a-pages-r1b"]);
    expect(await jobs({ operator: SLUG_R1B.owned, view: "subjects", q: "zz-nothing" })).toContain("<p class=\"text-neutral-600\">no subject matches &quot;zz-nothing&quot;</p>");
  });

  it("every job (stop 2 (e); addendum 3, C): six columns, newest first — the kind in words, the State one word with the attempts and the error beneath it, each clock a date over a time, *never attempted*; every filter its own list", async () => {
    as("sam", "/console/jobs");
    const mine = await jobs({ operator: SLUG_R1B.owned, view: "jobs" });
    // EACH ROW'S REFERENCE, WHOLE, FROM ITS SUBJECT'S HOVER TITLE — the cell shows the subject short (R1c).
    const refs = (html: string) =>
      [...html.matchAll(/ title="([^"]+)" class="underline underline-offset-4"/g)]
        .map((match) => match[1] ?? "")
        .filter((title) => title.startsWith(SETTLE.held) || title.startsWith(SETTLE.decided) || title.startsWith("r1a-pages-r1b:"));
    expect(refs(mine)).toEqual([
      "r1a-pages-r1b:waiting",
      "r1a-pages-r1b:failing",
      `${SETTLE.decided}:${VERDICT.person}`,
      `${SETTLE.held}:${VERDICT.engine}`,
      `${SETTLE.decided}:${VERDICT.engine}`,
    ]);
    const seen = words(mine);
    for (const column of JOBS_WORDS.columns) expect(seen, column).toContain(column);
    for (const gone of ["Attempts", "Error", "Next attempt", "Reference"]) expect(seen, gone).not.toContain(gone);
    // THE KINDS IN WORDS (stop 3), the cell and the select alike — the select's values the enum.
    expect(seen).toContain("tokenise");
    expect(seen).not.toContain("tokenize");
    expect(mine).toContain('<option value="counter_update">counter update</option>');
    expect(mine).toContain('<option value="provision_investor_account">investor account</option>');
    // EACH CLOCK A DATE OVER A TIME, NEVER WRAPPED: five created, four last attempts — the waiting settle has none, and
    // says so: *never attempted*, never `—` (addendum 3, E).
    const clocks = [...mine.matchAll(/<span class="whitespace-nowrap">\d\d? [A-Z][a-z]{2} \d{4}<\/span><span class="whitespace-nowrap">\d{2}:\d{2}:\d{2} UTC<\/span>/g)];
    expect(clocks.length, "nine clocks").toBe(9);
    expect(seen.filter((word) => word === JOBS_WORDS.neverAttempted)).toEqual([JOBS_WORDS.neverAttempted]);
    // THE STATE IN ONE WORD: the failing tokenise *failing*, plain; *after 2 attempts* beneath, muted; the gateway's error beneath that.
    expect(mine).toMatch(
      /<span class="flex flex-col">failing<span class="\[overflow-wrap:anywhere\] text-neutral-600">after 2 attempts<\/span><span class="\[overflow-wrap:anywhere\]">NodeUnreachable<\/span><\/span>/,
    );
    expect(mine, "the retry's clock is level three's detail, not every job's").not.toContain(">retry at ");
    expect(mine).toMatch(/<span class="\[overflow-wrap:anywhere\] text-neutral-600">waiting — the investor&#x27;s account is not provisioned yet<\/span>/);
    expect(mine).toContain(`<span class="text-amber-800">${JOBS_WORDS.stateWords.awaiting}</span>`);
    if (UNDER_GATE) expect(seen).toContain(JOBS_WORDS.stateWords.decided);
    else expect(seen).not.toContain(JOBS_WORDS.stateWords.decided);
    expect(anchors(mine)).toContainEqual([`/console/operators/${SLUG_R1B.owned}`, NAME_R1B.owned]);
    expect(mine).toContain('class="whitespace-nowrap underline underline-offset-4">R1b Pages Owned Ltd</a>');
    expect(anchors(mine).filter(([href]) => href.startsWith("/o")), "the console never enters an operator").toEqual([]);

    expect(refs(await jobs({ operator: SLUG_R1B.owned, state: "awaiting" }))).toEqual(
      UNDER_GATE ? [`${SETTLE.held}:${VERDICT.engine}`] : [`${SETTLE.held}:${VERDICT.engine}`, `${SETTLE.decided}:${VERDICT.engine}`],
    );
    expect(refs(await jobs({ operator: SLUG_R1B.owned, state: "failed" })), "a yield is not a failing job").toEqual(["r1a-pages-r1b:failing"]);
    expect(refs(await jobs({ operator: SLUG_R1B.owned, state: "stopped" })), "nothing stopped here").toEqual([]);
    expect(refs(await jobs({ operator: SLUG_R1B.owned, kind: "settle" }))).toEqual(["r1a-pages-r1b:waiting"]);
    expect(refs(await jobs({ operator: SLUG_R1B.owned, failures: "24h" }))).toEqual(["r1a-pages-r1b:failing"]);
    expect(refs(await jobs({ operator: SLUG_R1B.owned, view: "jobs", q: "r1a-pages" }))).toEqual(["r1a-pages-r1b:waiting", "r1a-pages-r1b:failing"]);
    // An operator nobody holds lists nothing — never every job; the operator with no job says so in every view (F7).
    expect(words(await jobs({ operator: "r1a-pages-nobody" }))).toContain(JOBS_WORDS.none);
    for (const view of ["attention", "subjects", "jobs"]) expect(words(await jobs({ operator: SLUG_R1B.ownerless, view })), view).toContain(JOBS_WORDS.none);
  });

  it("one subject opened (stop 2 (d); addendum 3, C): its own sentence in the rows' words and no rows, its jobs first to last — Step, State, Created, Last attempt — each State one word, the waiting step's clock and meaning beneath; the way back; from any view", async () => {
    as("sam", "/console/jobs");
    // A STANDING BESIDE THE SUBJECT IS NOT LEVEL THREE'S FILTER (the review, #4): both steps listed, the sentence over both.
    const page = await jobs({ subject: SETTLE.decided, view: "jobs", state: "done" });
    const seen = words(page);
    const first = seen[seen.indexOf(JOBS_WORDS.title) + 1] ?? "";
    // ADDENDUM 3, D (0067): under the gate the settlement is real, so its head names its asset; off it, its first eight alone.
    expect(first).toMatch(
      UNDER_GATE
        ? /^Settlement c0a502e0… of R1b Pages Ordinaries at R1b Pages Owned Ltd — 2 jobs, all done; the last on \d+ [A-Z][a-z]{2} \d{4} at \d{2}:\d{2} UTC\.$/
        : /^Settlement c0a502e0… of R1b Pages Owned Ltd — 2 jobs;?$/,
    );
    if (!UNDER_GATE) {
      // Off the gate the engine's yield waits: *1 needs a person*, said as the rows say it, amber — and its step beneath, amber.
      expect(page).toMatch(/<span class="text-amber-800">1 needs a person: a mediate, waiting since \d+ [A-Z][a-z]{2} \d{4} for R1b Pages Owned Ltd&#x27;s mediator to decide the case on their Desk<\/span>/);
      expect(page).toMatch(/<span class="\[overflow-wrap:anywhere\] text-amber-800">since \d+ [A-Z][a-z]{2} \d{4}, \d{2}:\d{2} UTC — waiting for R1b Pages Owned Ltd&#x27;s mediator to decide the case on their Desk<\/span>/);
    }
    expect(seen, "level three draws no rows").not.toContain(JOBS_WORDS.rows.moving);
    for (const column of JOBS_WORDS.stepColumns) expect(seen, column).toContain(column);
    // FIRST TO LAST: the engine's yield, raised four hours ago, before the decision's own job of two.
    const { done, decided, awaiting } = JOBS_WORDS.stateWords;
    const states = seen.filter((word) => word === done || word === decided || word === awaiting);
    expect(states).toEqual(UNDER_GATE ? [decided, done] : [awaiting, done]);
    expect(anchors(page)).toContainEqual(["/console/jobs?view=subjects", JOBS_WORDS.everySubject]);
    expect(page).toContain(`name="subject" value="${SETTLE.decided}"`);
    for (const absent of [JOBS_WORDS.show, JOBS_WORDS.state]) expect(seen, absent).not.toContain(absent);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * R1c — THE PLATFORM SEATS' PAGES (the order's stop 3; the brief's 2.1, 2.3):
 * the register, *Grant a seat* and *Revoke*, each act driven through its own
 * form — the revoke form's hidden seat read from the page's own markup, never
 * supplied by the test (CLAUDE.md workflow 3) — and each refusal found on the
 * page it lands on. Sam holds this file's one seat; Tia, an operator's owner,
 * is granted one and has it revoked; Max holds none. Everything written here
 * is this file's (`…@r1a-pages.invalid`), swept with it.
 * ══════════════════════════════════════════════════════════════════════════ */
describe("R1c — the platform seats' pages: the register, Grant a seat, Revoke — each act through its own form", () => {
  const seatsPage = (query: Query = {}) => render(() => ConsoleSeatsPage({ searchParams: Promise.resolve(query) }));
  const grantPage = (query: Query = {}) => render(() => GrantSeatPage({ searchParams: Promise.resolve(query) }));
  const revokePage = (seatId: string, query: Query = {}) =>
    render(() => RevokeSeatPage({ params: Promise.resolve({ seatId }), searchParams: Promise.resolve(query) }));
  /** An action driven with a form's fields, as a browser posts them — where it sent the person. */
  async function act(action: (form: FormData) => Promise<void>, fields: Record<string, string>): Promise<string> {
    const body = new FormData();
    for (const [name, value] of Object.entries(fields)) body.set(name, value);
    try {
      await action(body);
    } catch (cause) {
      const match = /^NEXT_REDIRECT (.+)$/.exec(cause instanceof Error ? cause.message : String(cause));
      if (match) return match[1] as string;
      throw cause;
    }
    throw new Error("the action returned instead of redirecting");
  }
  /** A hidden field's value, read from the rendered form — the form's own part, never the test's. */
  const hidden = (html: string, name: string): string => {
    const match = new RegExp(`<input type="hidden" name="${name}" value="([^"]*)"`).exec(html);
    if (!match) throw new Error(`the form carries no hidden ${name}`);
    return match[1] as string;
  };
  const seatOf = async (userId: string) =>
    (await owner.query<{ id: string; revoked_at: Date | null; revoked_by: string | null; revoke_note: string | null; granted_by: string | null; note: string }>(
      `select id, revoked_at, revoked_by, revoke_note, granted_by, note from platform_seats where user_id = $1 order by granted_at desc, id`,
      [userId],
    )).rows;
  const REASON = "the R1c pages test grants it";

  it("the register as Sam reads it: his own seat live — *your seat*, no Revoke — and the way to grant one; the menu's fifth word", async () => {
    as("sam", "/console/seats");
    const html = await seatsPage();
    expect(html).toMatch(new RegExp(`<h1[^>]*>${SEATS_WORDS.title}</h1>`));
    expect(anchors(html)).toContainEqual(["/console/seats/new", SEATS_WORDS.grant]);
    for (const column of SEATS_WORDS.columns.filter((label) => label !== "")) expect(words(html), column).toContain(column);
    expect(words(html)).toContain(SEATS_WORDS.yours);
    // THE COUNT LINE (console chore 1, stop 6): Sam's live seat — and before Tia's grant and revocation, none former.
    expect(words(html).some((line) => /^\d+ live seats? · (none former|\d+ former)$/.test(line))).toBe(true);
    const [mine] = await seatOf(PERSON.sam);
    expect(anchors(html).map(([href]) => href)).not.toContain(`/console/seats/${mine!.id}/revoke`);
    // The menu's fifth word, marked as the page the reader is on.
    const menu = (await shellAround(<main>the page</main>)).split("</details>")[1] ?? "";
    expect(menu).toMatch(new RegExp(`<span aria-current="page"[^>]*>${CONSOLE_WORDS.seats}</span>`));
  });

  it("Grant a seat: each refusal by name, on the form it came from, writing nothing — then the grant, its banner, the seat live with its granter and its reason, and a second grant refused", async () => {
    as("sam", "/console/seats/new");
    expect(words(await grantPage())).toContain(SEATS_WORDS.form.submit);
    const before = await seatOf(PERSON.tia);
    expect(await act(grantSeat, { email: "not an address", reason: REASON })).toBe("/console/seats/new?msg=platform_seat_email_invalid");
    expect(await act(grantSeat, { email: EMAIL.tia, reason: "too short" })).toBe("/console/seats/new?msg=platform_seat_reason_too_short");
    expect(words(await grantPage({ msg: "platform_seat_reason_too_short" }))).toContain(CONSOLE_MESSAGES.platform_seat_reason_too_short);
    expect(await seatOf(PERSON.tia), "a refusal writes nothing").toEqual(before);

    const grantedTo = await act(grantSeat, { email: ` ${EMAIL.tia.toUpperCase()} `, reason: `  ${REASON}  ` });
    const [granted] = await seatOf(PERSON.tia);
    expect(granted).toMatchObject({ granted_by: PERSON.sam, note: REASON, revoked_at: null });
    // THE BANNER NAMES THE PERSON (console chore 1, stop 6; P3): the seat's id in the address, the address from the row.
    expect(grantedTo).toBe(`/console/seats?granted=${granted!.id}`);
    const html = await seatsPage({ granted: granted!.id });
    expect(words(html)).toContain(`Seat granted to ${EMAIL.tia}.`);
    expect(html).not.toContain(EMAIL.tia.toUpperCase());
    // An id nobody has says nothing.
    expect(words(await seatsPage({ granted: "c0a502e0-00ff-4000-8000-000000000000" })).some((line) => line.startsWith(SEATS_WORDS.grantedTo))).toBe(false);
    expect(anchors(html)).toContainEqual([`/console/seats/${granted!.id}/revoke`, SEATS_WORDS.revoke]);
    // The grant's clock over who and why — one cell, two lines.
    expect(words(html).join(" ")).toContain(`by Sam P. — ${REASON}`);
    expect(await act(grantSeat, { email: EMAIL.tia, reason: REASON })).toBe("/console/seats/new?msg=platform_seat_already_seated");
  });

  it("Revoke, through the page's own form: the reason's floor refused on the act page; the revocation, its banner, its person, clock and reason on the row; the same post again *not live*", async () => {
    as("sam");
    const [live] = await seatOf(PERSON.tia);
    const page = await revokePage(live!.id);
    expect(words(page)).toContain(SEATS_WORDS.revokeForm.submit);
    const seatId = hidden(page, "seatId");
    expect(await act(revokeSeat, { seatId, reason: "short" })).toBe(`/console/seats/${seatId}/revoke?msg=platform_seat_reason_too_short`);
    expect((await seatOf(PERSON.tia))[0]?.revoked_at, "nothing written").toBeNull();
    expect(await act(revokeSeat, { seatId, reason: "the R1c pages test revokes it" })).toBe(`/console/seats?revoked=${seatId}`);
    expect((await seatOf(PERSON.tia))[0]).toMatchObject({ revoked_by: PERSON.sam, revoke_note: "the R1c pages test revokes it" });
    const html = await seatsPage({ revoked: seatId });
    expect(words(html)).toContain(`Seat revoked from ${EMAIL.tia}.`);
    expect(anchors(html).map(([href]) => href)).not.toContain(`/console/seats/${seatId}/revoke`);
    // FORMER SEATS, a table of their own under their heading: Tia's, its revocation's clock over who and why.
    const former = html.slice(html.indexOf(`aria-label="${SEATS_WORDS.former}"`));
    expect(former.startsWith(`aria-label="${SEATS_WORDS.former}"`)).toBe(true);
    expect(words(former).join(" ")).toContain("by Sam P. — the R1c pages test revokes it");
    expect(await act(revokeSeat, { seatId, reason: "the R1c pages test revokes it" })).toBe("/console/seats?msg=platform_seat_not_live");
    // A revoked seat's act page sends the reader to the register, saying why.
    expect(await revokePage(seatId)).toBe("NEXT_REDIRECT /console/seats?msg=platform_seat_not_live");
  });

  it("Sam's own seat: its act page says why there is no form — and a crafted post is refused by name, writing nothing (own_seat)", async () => {
    as("sam");
    const [mine] = await seatOf(PERSON.sam);
    const page = await revokePage(mine!.id);
    expect(words(page)).toContain(CONSOLE_MESSAGES.platform_seat_own_seat);
    expect(page).not.toContain('name="seatId"');
    expect(await act(revokeSeat, { seatId: mine!.id, reason: "a crafted post of my own" })).toBe(`/console/seats/${mine!.id}/revoke?msg=platform_seat_own_seat`);
    expect((await seatOf(PERSON.sam))[0]?.revoked_at).toBeNull();
    expect(await revokePage("c0a502e0-00ff-4000-8000-000000000000")).toBe("NEXT_NOT_FOUND");
    expect(words(await render(async () => RevokeSeatNotFound()))).toEqual([SEATS_WORDS.noSeat]);
  });

  it("Max, with no seat: every seats page the one 404, and a crafted grant writes nothing", async () => {
    as("max");
    expect(await seatsPage()).toBe("NEXT_NOT_FOUND");
    expect(await grantPage()).toBe("NEXT_NOT_FOUND");
    const [mine] = await seatOf(PERSON.sam);
    expect(await revokePage(mine!.id)).toBe("NEXT_NOT_FOUND");
    expect(await act(grantSeat, { email: EMAIL.max, reason: REASON })).toBe("/console/seats/new");
    expect(await seatOf(PERSON.max)).toEqual([]);
    expect(words(await render(async () => RevokeSeatNotFound()))).toEqual([NO_PLATFORM_SEAT]);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * R1c — THE OPERATOR INVITATION'S PAGES AND ROUTES (the order's stops 4 and
 * 8): Invite an operator and its refusals; A REFUSED FORM KEEPS WHAT WAS
 * TYPED, New operator's and the invitation's, from the draft cookie and
 * never the URL — a fresh visit opening empty with a draft held (the decoy);
 * the invitations page and the link's mask, the token in no markup; the
 * one-shot link route; withdraw through its own form; and the invitee's two
 * routes. Each act driven through its own form, a hidden field read from the
 * page's own markup. Everything written here is this file's
 * (`r1a-pages-…`, `…@r1a-pages.invalid`), swept with it.
 * ══════════════════════════════════════════════════════════════════════════ */
describe("R1c — the operator invitation's pages and routes, and the forms that keep what was typed", () => {
  const invitePage = (query: Query = {}) => render(() => InviteOperatorPage({ searchParams: Promise.resolve(query) }));
  const invitationsPage = (query: Query = {}) => render(() => ConsoleInvitationsPage({ searchParams: Promise.resolve(query) }));
  const withdrawPage = (invitationId: string, query: Query = {}) =>
    render(() => WithdrawInvitationPage({ params: Promise.resolve({ invitationId }), searchParams: Promise.resolve(query) }));
  async function act(action: (form: FormData) => Promise<void>, fields: Record<string, string>): Promise<string> {
    const body = new FormData();
    for (const [name, value] of Object.entries(fields)) body.set(name, value);
    try {
      await action(body);
    } catch (cause) {
      const match = /^NEXT_REDIRECT (.+)$/.exec(cause instanceof Error ? cause.message : String(cause));
      if (match) return match[1] as string;
      throw cause;
    }
    throw new Error("the action returned instead of redirecting");
  }
  /** A route's Set-Cookie headers applied to the jar, as a browser applies them: a value stored, an emptied one gone. */
  function applySetCookies(response: Response): void {
    for (const header of response.headers.getSetCookie()) {
      const [pair] = header.split(";");
      const at = (pair ?? "").indexOf("=");
      const name = (pair ?? "").slice(0, at).replace(/^__Host-/, "");
      const value = (pair ?? "").slice(at + 1);
      if (value === "" || /max-age=0/i.test(header)) who.jar.delete(name);
      else who.jar.set(name, value);
    }
  }
  /**
   * Every input's value and every textarea's text the form renders — what the person sees in each field. An input is
   * found by its `name` wherever it sits in the tag: React renders `name` and `value` last, after the attributes written
   * before them, so a pattern that expects `name` first finds nothing and reads every field as empty.
   */
  const inputValue = (html: string, name: string): string => {
    const tag = (html.match(/<input\b[^>]*>/g) ?? []).find((t) => t.includes(` name="${name}"`));
    return (tag && / value="([^"]*)"/.exec(tag)?.[1]) ?? "";
  };
  const textareaText = (html: string, name: string): string =>
    [...html.matchAll(/<textarea\b([^>]*)>([^<]*)<\/textarea>/g)].find((m) => (m[1] ?? "").includes(`name="${name}"`))?.[2] ?? "";
  const fieldValues = (html: string) => ({
    name: inputValue(html, "name"),
    slug: inputValue(html, "slug"),
    ownerEmail: inputValue(html, "ownerEmail"),
    note: textareaText(html, "note"),
  });
  const TYPED = { name: "R1c Pages Typed Ltd", slug: "new", ownerEmail: "typed-owner@r1a-pages.invalid", note: "what the founder typed" };
  const EMPTY = { name: "", slug: "", ownerEmail: "", note: "" };

  it("New operator, refused: the slug `new` refused by name — and the form holds what was typed; a fresh visit, the draft still held, opens empty; a success clears it", async () => {
    who.jar.clear();
    as("sam", "/console/operators/new");
    expect(await post(TYPED)).toBe("/console/operators/new?msg=operator_slug_reserved");
    const refused = await newOperator({ msg: "operator_slug_reserved" });
    expect(words(refused)).toContain(CONSOLE_MESSAGES.operator_slug_reserved);
    expect(fieldValues(refused)).toEqual(TYPED);
    // THE DECOY: the draft is still in the jar; a visit with no message opens every field empty — and so does a visit
    // whose message is another page's banner, not this form's refusal (addendum 1, F).
    expect(who.jar.has("fiamora_form_draft")).toBe(true);
    expect(fieldValues(await newOperator())).toEqual(EMPTY);
    expect(fieldValues(await newOperator({ msg: "operator_invitation_created" }))).toEqual(EMPTY);
    // NO VALUE TRAVELS IN A URL: the address the action sent the person to carries the code alone.
    expect(await post(TYPED)).not.toContain("typed-owner");
    // A success clears the draft for a later visit.
    expect(await post({ ...TYPED, slug: "r1a-pages-typed" })).toBe("/console/operators?created=r1a-pages-typed");
    expect(who.jar.has("fiamora_form_draft")).toBe(false);
  });

  it("Invite an operator: the operators page's way to it; its refusals by name with the form kept — a reserved slug, a slug an operator holds — writing nothing", async () => {
    who.jar.clear();
    as("sam", "/console/operators");
    expect(anchors(await operators())).toContainEqual(["/console/operators/invite", CONSOLE_WORDS.inviteOperator]);
    as("sam", "/console/operators/invite");
    expect(words(await invitePage())).toContain(INVITATIONS_WORDS.form.submit);
    const before = (await owner.query(`select count(*)::int as n from operator_invitations where slug like 'r1a-pages-%' or slug = 'new'`)).rows[0].n;
    expect(await act(issueInvitation, { ...TYPED, slug: "join" })).toBe("/console/operators/invite?msg=operator_slug_reserved");
    expect(fieldValues(await invitePage({ msg: "operator_slug_reserved" }))).toEqual({ ...TYPED, slug: "join" });
    expect(await act(issueInvitation, { ...TYPED, slug: SLUG.one })).toBe("/console/operators/invite?msg=operator_slug_taken");
    expect(words(await invitePage({ msg: "operator_slug_taken" }))).toContain(CONSOLE_MESSAGES.operator_slug_taken);
    expect((await owner.query(`select count(*)::int as n from operator_invitations where slug like 'r1a-pages-%' or slug = 'new'`)).rows[0].n).toBe(before);
    // THE DECOY again, for this form: a draft held, no message — or another page's banner — every field empty.
    expect(fieldValues(await invitePage())).toEqual(EMPTY);
    expect(fieldValues(await invitePage({ msg: "platform_seat_failed" }))).toEqual(EMPTY);
  });

  it("issued: the invitations page with its banner, the link's MASK and the way to the route — the token in no markup; the route shows it once, then never again; the operators page counts it pending", async () => {
    who.jar.clear();
    as("sam", "/console/operators/invite");
    const landed = await act(issueInvitation, { name: "R1c Pages Invited Ltd", slug: "r1a-pages-invited", ownerEmail: "invited-owner@r1a-pages.invalid", note: "" });
    expect(landed).toBe("/console/invitations?msg=operator_invitation_created");
    const link = who.jar.get("fiamora_operator_link") ?? "";
    const token = link.split(":")[1] ?? "";
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const html = await invitationsPage({ msg: "operator_invitation_created" });
    expect(words(html)).toContain(CONSOLE_MESSAGES.operator_invitation_created);
    expect(words(html).join(" ")).toContain(`${INVITATIONS_WORDS.mask} invited-owner@r1a-pages.invalid ${INVITATIONS_WORDS.maskTail}`);
    expect(anchors(html)).toContainEqual(["/console/operator-link", INVITATIONS_WORDS.showLink]);
    expect(html, "the page holds no token").not.toContain(token);
    expect(words(html)).toContain("r1a-pages-invited");
    as("sam", "/console/operators");
    expect(words(await operators())).toContain(pendingInvitationsLine(1));

    // THE ROUTE: once — the owner's address and the link — then the cookie cleared, and asked again, gone.
    const first = await operatorLink(new NextRequest("http://localhost:3000/console/operator-link"));
    const shown = await first.text();
    expect(shown).toContain("invited-owner@r1a-pages.invalid");
    expect(shown).toContain(`/o/join/operator?invite=${token}`);
    expect(first.headers.get("cache-control")).toBe("no-store");
    applySetCookies(first);
    expect(who.jar.has("fiamora_operator_link")).toBe(false);
    const again = await (await operatorLink(new NextRequest("http://localhost:3000/console/operator-link"))).text();
    expect(again).toContain(INVITATIONS_WORDS.linkGone);
    expect(again).not.toContain(token);
  });

  it("the invitee's routes: the link stores the hop and sends on to the redeem; signed out, to sign-in marked operator; signed in as another address, refused on the chooser and the hop spent; as the owner, the operator made and the desk landed on", async () => {
    who.jar.clear();
    as("sam");
    await act(issueInvitation, { name: "R1c Pages Redeemed Ltd", slug: "r1a-pages-redeemed", ownerEmail: EMAIL.tia, note: "" });
    const token = (who.jar.get("fiamora_operator_link") ?? "").split(":")[1] ?? "";
    who.jar.clear();
    as(null);
    const landing = await operatorJoin(new NextRequest(`http://localhost:3000/o/join/operator?invite=${token}`));
    expect([landing.status, landing.headers.get("location")]).toEqual([303, "http://localhost:3000/o/join/operator/redeem"]);
    applySetCookies(landing);
    expect(who.jar.get("fiamora_operator_hop")).toBe(token);
    const signedOut = await operatorRedeem(new NextRequest("http://localhost:3000/o/join/operator/redeem"));
    expect(signedOut.headers.get("location")).toBe("http://localhost:3000/sign-in?flow=operator");
    // Another address: the chooser's sentence, nothing made, the hop spent.
    as("max");
    const refused = await operatorRedeem(new NextRequest("http://localhost:3000/o/join/operator/redeem"));
    expect(refused.headers.get("location")).toBe("http://localhost:3000/o?msg=operator_link_address");
    applySetCookies(refused);
    expect(who.jar.has("fiamora_operator_hop")).toBe(false);
    expect((await owner.query(`select count(*)::int as n from tenants where slug = 'r1a-pages-redeemed'`)).rows[0].n).toBe(0);
    // No hop: no invitation being redeemed.
    expect((await operatorRedeem(new NextRequest("http://localhost:3000/o/join/operator/redeem"))).headers.get("location")).toBe(
      "http://localhost:3000/o?msg=operator_link_none",
    );
    // The owner, through the link again: the operator made, its desk.
    applySetCookies(await operatorJoin(new NextRequest(`http://localhost:3000/o/join/operator?invite=${token}`)));
    as("tia");
    const made = await operatorRedeem(new NextRequest("http://localhost:3000/o/join/operator/redeem"));
    expect(made.headers.get("location")).toBe("http://localhost:3000/o/r1a-pages-redeemed/desk");
    // The operators page lists it, made by Sam through an invitation.
    as("sam", "/console/operators");
    expect(words(await operators({ q: "r1a-pages-redeemed" })).join(" ")).toContain(`by Sam P., ${CREATED_WORDS.throughInvitation}`);
  });

  it("withdraw, through its own form: the reason's floor on the act page; the withdrawal and its banner; the row under Withdrawn; the same post again not_pending", async () => {
    who.jar.clear();
    as("sam");
    await act(issueInvitation, { name: "R1c Pages Withdrawn Ltd", slug: "r1a-pages-withdrawn", ownerEmail: "withdrawn-owner@r1a-pages.invalid", note: "" });
    const { rows } = await owner.query<{ id: string }>(`select id from operator_invitations where slug = 'r1a-pages-withdrawn'`);
    const page = await withdrawPage(rows[0]!.id);
    expect(words(page)).toContain(INVITATIONS_WORDS.withdrawForm.submit);
    const invitationId = /<input type="hidden" name="invitationId" value="([^"]*)"/.exec(page)?.[1] ?? "";
    expect(invitationId).toBe(rows[0]!.id);
    expect(await act(withdrawInvitation, { invitationId, reason: "short" })).toBe(`/console/invitations/${invitationId}/withdraw?msg=operator_invitation_reason_too_short`);
    // THE BANNER NAMES THE OPERATOR (console chore 1, stop 7; P3): the invitation's id in the address, the name from the row.
    expect(await act(withdrawInvitation, { invitationId, reason: "the firm chose another platform" })).toBe(`/console/invitations?withdrawn=${invitationId}`);
    expect(words(await invitationsPage({ withdrawn: invitationId }))).toContain("Invitation withdrawn — R1c Pages Withdrawn Ltd.");
    expect(words(await invitationsPage({ withdrawn: "c0a502e0-00ee-4000-8000-000000000000" })).some((line) => line.startsWith(INVITATIONS_WORDS.withdrawnBanner))).toBe(false);
    // ITS LINK, STILL IN THE COOKIE FROM THE ISSUE, IS SHOWN NO MORE (the review pass): a withdrawn invitation opens nothing.
    expect(who.jar.has("fiamora_operator_link")).toBe(true);
    expect(await (await operatorLink(new NextRequest("http://localhost:3000/console/operator-link"))).text()).toContain(INVITATIONS_WORDS.linkGone);
    // ONE REGISTER, THE STATE FILTER (stop 7): the row under *withdrawn*, its clock over who and why.
    const withdrawn = await invitationsPage({ show: "withdrawn" });
    expect(words(withdrawn).join(" ")).toContain("by Sam P. — the firm chose another platform");
    expect(withdrawn).toMatch(/aria-current="page" class="[^"]*font-semibold">withdrawn<\/a> <span class="tabular-nums">\d+<\/span>/);
    expect(await act(withdrawInvitation, { invitationId, reason: "the firm chose another platform" })).toBe("/console/invitations?msg=operator_invitation_not_pending");
    expect(await withdrawPage(invitationId)).toBe("NEXT_REDIRECT /console/invitations?msg=operator_invitation_not_pending");
    expect(await withdrawPage("c0a502e0-00ee-4000-8000-000000000000")).toBe("NEXT_NOT_FOUND");
  });

  it("Max, with no seat: the invite page, the invitations page and the withdraw page the one 404; a crafted issue writes nothing; the link route shows nothing", async () => {
    who.jar.clear();
    as("max");
    expect(await invitePage()).toBe("NEXT_NOT_FOUND");
    expect(await invitationsPage()).toBe("NEXT_NOT_FOUND");
    // A real pending invitation's own act page — the 404 is the seat's, not the address's.
    const pending = (await owner.query<{ id: string }>(`select id from operator_invitations where slug = 'r1a-pages-invited' and state = 'pending'`)).rows[0]!.id;
    expect(await withdrawPage(pending)).toBe("NEXT_NOT_FOUND");
    const before = (await owner.query(`select count(*)::int as n from operator_invitations where slug like 'r1a-pages-%'`)).rows[0].n;
    expect(await act(issueInvitation, { name: "R1c Pages Crafted Ltd", slug: "r1a-pages-crafted-invite", ownerEmail: EMAIL.max, note: "" })).toBe("/console/operators/invite");
    expect((await owner.query(`select count(*)::int as n from operator_invitations where slug like 'r1a-pages-%'`)).rows[0].n).toBe(before);
    expect(await (await operatorLink(new NextRequest("http://localhost:3000/console/operator-link"))).text()).toContain(INVITATIONS_WORDS.linkGone);
  });
});
