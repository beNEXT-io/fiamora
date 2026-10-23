/**
 * DESK CHORE 1 — THE OPERATOR'S OWN PAGES UNDER THE DESK, RENDERED: (a) the
 * issuance page, (b) an offering's orders and an order's evidence, (c) the
 * marketplaces page — each at `/o/[slug]/…`, its tenant bound from the slug
 * through `resolveDesk` and gated by the membership or the issuer seat — and
 * (g) an issuance action posted with an operator the person may not act for.
 *
 * THE GATES (the brief's decisions; the order §2): the issuance and
 * marketplaces pages admit the operator's OWNER or ADMIN; an offering's
 * orders and an order's evidence admit those two OR the live ISSUER seat on
 * that offering's asset. Everyone else — a member, a mediator or auditor
 * seat, an issuer seat on another asset, another operator's owner, a
 * stranger — and every slug, offering or order that does not read under the
 * desk, is the one refusal: `notFound()`, and the segment's page saying
 * `OWNER_OR_ADMIN_ONLY` and nothing else.
 *
 * REACHED AT THEIR FUTURE PATHS BY A RUNTIME `import()` (addendum 1, item
 * 15). Committed red before the pages move: each test fails by name on the
 * missing module, `typecheck` stays green with nothing at the destination,
 * and the move that turns them green is a true rename (`git log --follow`).
 *
 * THREE THINGS ARE STOOD IN FOR, and only these: the session (`@/auth` reads
 * a cookie, and there is no request here), `next/navigation` (whose
 * `redirect()` and `notFound()` work by throwing — the stand-ins throw too —
 * and whose `useSearchParams` the issuance page's flash-clearer asks for),
 * and the cookie store the issued-invitation read opens. `@/modules/*` and
 * the database are the real ones.
 *
 * THE PAIRS THAT DIVERGE (rules 16, 20): two operators, each with its own
 * issuer of record, asset, venue and offering, so a page that read under the
 * wrong tenant shows the other's names; two assets at this operator, an
 * issuer seat on each, so an admission that asked "an issuer seat" rather
 * than "the issuer seat on THIS asset" admits the wrong one; a live offering
 * with no orders beside one with orders, so an empty list that refused would
 * say so.
 *
 * (g) DRIVES A NESTED ACTION as `completion.test.tsx` drives sign-in's: the
 * section is called as the function it is, its form found in the tree, the
 * form's own hidden inputs read back from its markup. A forged operator is
 * the one field the test writes, and it is the attack under test. Its
 * regression WRITES (rule 10): the sweep below is broader than the delete —
 * every legal entity under this file's names, in any tenant.
 *
 * W3 (the order §4.1; decoy (a)): the pages' header is the SHELL's, drawn by
 * `app/o/[slug]/layout.tsx` and owned by `shell.test.tsx`, so each page here
 * begins at its crumbs and draws no Sign out of its own. And (g) of W3's
 * brief — R-26: the issued invitation link's mask and copy control render
 * only on the issuance page of the operator whose venue the link names; on
 * another operator's, in the same browser, nothing, the cookie left alone
 * (the order §4.11). The cookie store is stood in for by a jar for that.
 *
 * DESK CHORE 3 (the order §5, §7; addendum 1): each page's head is
 * `PageHeader` — its one `h1`, a status beside it where the page has one, its
 * facts beneath — and the crumb is the page's ANCESTORS below its section,
 * every step a link; the page's own name appears once, as its heading. So
 * Issuance and Marketplaces have no crumb and no body link to each other or to
 * the Desk (those are the menu's words); an offering's page has none for the
 * owner or an admin and *the asset* for the seat-only issuer; an order's page
 * has *the offering*, or *the asset › the offering*, above the order's own
 * words as its title and its status in a pill beside them. *← Issuance* and
 * *← Orders* go; the act-links stay.
 *
 * This file's own namespace (rule 27): ids `dc1a9e5e-…`, slugs `dc1-pages-…`,
 * addresses `…@dc1-pages.invalid`, names beginning `DC1 Pages`.
 */
import type { Pool } from "pg";
import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ownerPool } from "@/db/__tests__/helpers";
import { OWNER_OR_ADMIN_ONLY } from "@/modules/platform";
import { ASSET_WORDS, ISSUER_WORDS } from "../_components/words";
import { maskIssuedInviteLink } from "@/app/_lib/invite-link-display";
import { authEnv } from "@/auth/env";
import { INVITE_LINK_ROUTE } from "../[slug]/issuance/_components/copy-invite-link";

const who = vi.hoisted(() => ({ userId: null as string | null, email: "", jar: new Map<string, string>() }));

vi.mock("@/auth", () => ({
  getSession: async () =>
    who.userId === null
      ? null
      : {
          userId: who.userId,
          subject: "dc1-pages",
          email: who.email,
          issuer: "urn:fiamora:test",
          absoluteExpiry: 0,
          issuedAt: 0,
        },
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
  // BY BASE NAME: over https the store is asked for `__Host-…`, over http for the bare name (W3, R-26).
  cookies: async () => ({
    get: (name: string) => {
      const value = who.jar.get(name.replace(/^__Host-/, ""));
      return value === undefined ? undefined : { name, value };
    },
    set: () => {},
  }),
}));

/** A moved module, at its future path under `app/o/[slug]/` (addendum 1, item 15). */
async function moved<M>(path: string): Promise<M> {
  const specifier = `@/app/o/[slug]/${path}`;
  return (await import(/* @vite-ignore */ specifier)) as M;
}

type Query = Record<string, string | string[] | undefined>;
type Page<P> = (props: { params: Promise<P>; searchParams: Promise<Query> }) => Promise<ReactElement>;

const id = (group: string, n: string) => `dc1a9e5e-${group}-4000-8000-0000000000${n}`;

const TENANT = { here: id("0001", "01"), elsewhere: id("0001", "02") };
const SLUG = { here: "dc1-pages-here", elsewhere: "dc1-pages-elsewhere", nowhere: "dc1-pages-nowhere" };
const NAME = { here: "DC1 Pages Here Ltd", elsewhere: "DC1 Pages Elsewhere Ltd" };
const PERSON = {
  owner: id("0002", "01"),
  admin: id("0002", "02"),
  member: id("0002", "03"),
  // The issuer seat on X, and nothing else here.
  issuer: id("0002", "04"),
  mediator: id("0002", "05"),
  auditor: id("0002", "06"),
  // The issuer seat on Y — the other asset.
  otherIssuer: id("0002", "07"),
  elsewhereOwner: id("0002", "08"),
  investor: id("0002", "09"),
  stranger: id("0002", "0a"),
};
type Person = keyof typeof PERSON;
const EMAIL = Object.fromEntries(Object.keys(PERSON).map((name) => [name, `${name.toLowerCase()}@dc1-pages.invalid`])) as Record<
  Person,
  string
>;
const ENTITY = { here: id("0003", "01"), elsewhere: id("0003", "02") };
const ENTITY_NAME = { here: "DC1 Pages Issuer Ltd", elsewhere: "DC1 Pages Elsewhere Holdings Ltd" };
const ASSET = { x: id("0004", "01"), y: id("0004", "02"), z: id("0004", "03") };
const ASSET_NAME = { x: "DC1 Pages X Ordinaries", y: "DC1 Pages Y Notes", z: "DC1 Pages Z Units" };
const VENUE = {
  here: { id: id("0005", "01"), slug: "dc1-pages-market", name: "DC1 Pages Market" },
  elsewhere: { id: id("0005", "02"), slug: "dc1-pages-elsewhere-market", name: "DC1 Pages Elsewhere Market" },
};
const OFFERING = { x: id("0006", "01"), quiet: id("0006", "02"), y: id("0006", "03"), z: id("0006", "04"), nobody: id("0006", "ee") };
const OFFERING_NAME = { x: "DC1 Pages X Tranche", quiet: "DC1 Pages X Quiet Tranche", y: "DC1 Pages Y Tranche", z: "DC1 Pages Z Tranche" };
const INVITATION = { here: id("0007", "01"), elsewhere: id("0007", "02") };
const PARTICIPATION = { here: id("0008", "01"), elsewhere: id("0008", "02") };
const ORDER = { x: id("0009", "01"), y: id("0009", "02"), z: id("0009", "03"), nobody: id("0009", "ee") };
const TENANTS = Object.values(TENANT);
const PEOPLE = Object.values(PERSON);

/** Every one the gates refuse at this operator, by the reason they are refused. */
const REFUSED_EVERYWHERE: readonly Person[] = ["member", "mediator", "auditor", "elsewhereOwner", "stranger"];

let owner: Pool;

async function sweep(): Promise<void> {
  for (const table of [
    "events",
    "orders",
    "participations",
    "invitations",
    "offerings",
    "marketplaces",
    "seats",
    "assets",
    "legal_entities",
    "memberships",
  ]) {
    await owner.query(`delete from ${table} where tenant_id = any($1::uuid[])`, [TENANTS]);
  }
  await owner.query(`delete from tenants where id = any($1::uuid[])`, [TENANTS]);
  await owner.query(`delete from users where id = any($1::uuid[])`, [PEOPLE]);
}

function as(person: Person | null): void {
  who.userId = person === null ? null : PERSON[person];
  who.email = person === null ? "" : EMAIL[person];
}

/** Renders a moved page as `person` and returns its markup. */
async function open<P>(path: string, person: Person | null, params: P, query: Query = {}): Promise<string> {
  const { default: render } = await moved<{ default: Page<P> }>(path);
  as(person);
  return renderToStaticMarkup(await render({ params: Promise.resolve(params), searchParams: Promise.resolve(query) }));
}

/** What the segment's `not-found.tsx` renders — the one sentence. */
async function refusal(path: string): Promise<string[]> {
  const { default: NotFound } = await moved<{ default: () => ReactElement }>(path);
  return words(renderToStaticMarkup(createElement(NotFound)));
}

/** Everything a reader sees, tag by tag, with the markup taken away. */
const words = (html: string) =>
  html
    .replace(/<[^>]+>/g, "\n")
    .split("\n")
    .map((line) => line.trim().replaceAll("&amp;", "&").replaceAll("&#x27;", "'"))
    .filter((line) => line.length > 0);

/** Every anchor on the page: its href and its text. */
const anchors = (html: string) =>
  [...html.matchAll(/<a\b[^>]*href="([^"]*)"[^>]*>([^<]*)<\/a>/g)].map((m): [string, string] => [
    (m[1] ?? "").replaceAll("&amp;", "&"),
    (m[2] ?? "").replaceAll("&amp;", "&"),
  ]);

/** Every form on the page that posts to a server action — the sign-out form names a route, and is not one. */
const actionForms = (html: string) =>
  html
    .split("<form")
    .slice(1)
    .map((rest) => rest.slice(0, rest.indexOf("</form>")))
    .filter((form) => !form.includes('action="/api/auth/sign-out"'));

/** The value of each hidden input in a form, by name. */
const hidden = (form: string): Record<string, string> =>
  Object.fromEntries(
    [...form.matchAll(/<input[^>]*type="hidden"[^>]*name="([^"]+)"[^>]*value="([^"]*)"/g)].map((m) => [m[1] ?? "", m[2] ?? ""]),
  );

describe("the operator's own pages under the desk (desk chore 1)", () => {
  beforeAll(async () => {
    owner = ownerPool();
    await sweep();

    await owner.query(`insert into tenants (id, name, slug) values ($1, $2, $3), ($4, $5, $6)`, [
      TENANT.here,
      NAME.here,
      SLUG.here,
      TENANT.elsewhere,
      NAME.elsewhere,
      SLUG.elsewhere,
    ]);
    for (const [name, userId] of Object.entries(PERSON) as [Person, string][]) {
      await owner.query(`insert into users (id, email) values ($1, $2)`, [userId, EMAIL[name]]);
    }
    for (const [tenantId, userId, role] of [
      [TENANT.here, PERSON.owner, "owner"],
      [TENANT.here, PERSON.admin, "admin"],
      [TENANT.here, PERSON.member, "member"],
      [TENANT.elsewhere, PERSON.elsewhereOwner, "owner"],
    ] as const) {
      await owner.query(`insert into memberships (tenant_id, user_id, role) values ($1, $2, $3)`, [tenantId, userId, role]);
    }
    await owner.query(
      `insert into legal_entities (id, tenant_id, legal_name, entity_kind, jurisdiction, registration_ref)
       values ($1, $2, $3, 'company', 'GB', 'DC1P0001'), ($4, $5, $6, 'company', 'GB', 'DC1P0002')`,
      [ENTITY.here, TENANT.here, ENTITY_NAME.here, ENTITY.elsewhere, TENANT.elsewhere, ENTITY_NAME.elsewhere],
    );
    await owner.query(
      `insert into assets (id, tenant_id, legal_entity_id, name, instrument_type, total_supply)
       values ($1, $2, $3, $4, 'equity_share', 5000),
              ($5, $2, $3, $6, 'bond_note', 1000),
              ($7, $8, $9, $10, 'fund_unit', 100000)`,
      [ASSET.x, TENANT.here, ENTITY.here, ASSET_NAME.x, ASSET.y, ASSET_NAME.y, ASSET.z, TENANT.elsewhere, ENTITY.elsewhere, ASSET_NAME.z],
    );
    for (const [assetId, userId, role] of [
      [ASSET.x, PERSON.issuer, "issuer"],
      [ASSET.x, PERSON.mediator, "mediator"],
      [ASSET.x, PERSON.auditor, "auditor"],
      [ASSET.y, PERSON.otherIssuer, "issuer"],
    ] as const) {
      await owner.query(`insert into seats (tenant_id, asset_id, user_id, role, granted_by) values ($1, $2, $3, $4, $5)`, [
        TENANT.here,
        assetId,
        userId,
        role,
        PERSON.owner,
      ]);
    }
    await owner.query(`insert into marketplaces (id, tenant_id, name, slug) values ($1, $2, $3, $4), ($5, $6, $7, $8)`, [
      VENUE.here.id,
      TENANT.here,
      VENUE.here.name,
      VENUE.here.slug,
      VENUE.elsewhere.id,
      TENANT.elsewhere,
      VENUE.elsewhere.name,
      VENUE.elsewhere.slug,
    ]);
    await owner.query(
      `insert into offerings (id, tenant_id, asset_id, marketplace_id, name, status, price_per_token_minor, currency, tokens_offered, ruleset_version)
       values ($1, $2, $3, $4, $5, 'live', 150, 'GBP', 1000, 'dc1.1'),
              ($6, $2, $3, $4, $7, 'live', 150, 'GBP', 1000, 'dc1.1'),
              ($8, $2, $9, $4, $10, 'live', 250, 'GBP', 100, 'dc1.1'),
              ($11, $12, $13, $14, $15, 'live', 100, 'GBP', 100, 'dc1.1')`,
      [
        OFFERING.x, TENANT.here, ASSET.x, VENUE.here.id, OFFERING_NAME.x,
        OFFERING.quiet, OFFERING_NAME.quiet,
        OFFERING.y, ASSET.y, OFFERING_NAME.y,
        OFFERING.z, TENANT.elsewhere, ASSET.z, VENUE.elsewhere.id, OFFERING_NAME.z,
      ],
    );
    for (const [venue, tenantId, invitation, participation, invitedBy] of [
      ["here", TENANT.here, INVITATION.here, PARTICIPATION.here, PERSON.owner],
      ["elsewhere", TENANT.elsewhere, INVITATION.elsewhere, PARTICIPATION.elsewhere, PERSON.elsewhereOwner],
    ] as const) {
      await owner.query(
        `insert into invitations
           (id, tenant_id, marketplace_id, email, token_hash, expires_at, invited_by, status, redeemed_at, redeemed_by)
         values ($1, $2, $3, $4, $5, now() + interval '7 days', $6, 'redeemed', now(), $7)`,
        [invitation, tenantId, VENUE[venue].id, EMAIL.investor, `dc1-pages-${venue}`, invitedBy, PERSON.investor],
      );
      await owner.query(
        `insert into participations (id, tenant_id, marketplace_id, user_id, invitation_id) values ($1, $2, $3, $4, $5)`,
        [participation, tenantId, VENUE[venue].id, PERSON.investor, invitation],
      );
    }
    for (const [orderId, tenantId, offeringId, participationId, tokens, ref] of [
      [ORDER.x, TENANT.here, OFFERING.x, PARTICIPATION.here, 100, "dc1-pages-x"],
      [ORDER.y, TENANT.here, OFFERING.y, PARTICIPATION.here, 7, "dc1-pages-y"],
      [ORDER.z, TENANT.elsewhere, OFFERING.z, PARTICIPATION.elsewhere, 3, "dc1-pages-z"],
    ] as const) {
      await owner.query(
        `insert into orders (id, tenant_id, offering_id, participation_id, tokens, price_per_token_minor, currency, client_ref, created_at)
         values ($1, $2, $3, $4, $5, 150, 'GBP', $6, '2026-10-09T10:00:00Z')`,
        [orderId, tenantId, offeringId, participationId, tokens, ref],
      );
    }
  });

  afterAll(async () => {
    try {
      await sweep();
      // Broader than the delete (rule 10): this file's names, in ANY tenant —
      // the entity a regressed gate would have written under another operator.
      const { rows } = await owner.query(
        `select (select count(*) from tenants where slug like 'dc1-pages-%' or id::text like 'dc1a9e5e-%')::int as tenants,
                (select count(*) from users where email like '%@dc1-pages.invalid' or id::text like 'dc1a9e5e-%')::int as users,
                (select count(*) from legal_entities where legal_name like 'DC1 Pages%' or registration_ref like 'DC1%')::int as entities`,
      );
      expect(rows, "this file leaves nothing behind").toEqual([{ tenants: 0, users: 0, entities: 0 }]);
    } finally {
      await owner.end();
    }
  });

  describe("(a) /o/[slug]/issuance — the owner's or an admin's, under the slug's operator", () => {
    const issuance = (person: Person | null, slug: string = SLUG.here) => open("issuance/page", person, { slug });

    it("(a) sends a visitor with no session to sign in, before anything about the slug is decided", async () => {
      await expect(issuance(null)).rejects.toThrow("NEXT_REDIRECT /sign-in");
      await expect(issuance(null, SLUG.nowhere)).rejects.toThrow("NEXT_REDIRECT /sign-in");
    });

    it("(a) the owner reads the issuance page of the operator the slug names — from its heading, no crumb, the menu the shell's (W3; desk chore 3) — and nothing of another operator's", async () => {
      const html = await issuance("owner");
      const said = words(html);
      expect(said.slice(0, 1)).toEqual([ISSUER_WORDS.issuance]);
      expect(html).toMatch(new RegExp(`<h1[^>]*>${ISSUER_WORDS.issuance}</h1>`));
      expect(html.match(/<h1\b/g)).toHaveLength(1);
      expect(html).not.toContain("Breadcrumb");
      expect(html).not.toContain('action="/api/auth/sign-out"');
      for (const mine of [ENTITY_NAME.here, ASSET_NAME.x, ASSET_NAME.y, OFFERING_NAME.x, OFFERING_NAME.quiet, VENUE.here.name]) {
        expect(html, `the page names ${mine}`).toContain(mine);
      }
      for (const theirs of [NAME.elsewhere, ENTITY_NAME.elsewhere, ASSET_NAME.z, OFFERING_NAME.z, VENUE.elsewhere.name]) {
        expect(html, `another operator's ${theirs} is not on the page`).not.toContain(theirs);
      }
      const links = anchors(html);
      // NO WAYFINDING IN THE BODY (desk chore 3): the Desk and Marketplaces are the menu's words.
      expect(links.filter(([href]) => href.endsWith("/desk"))).toEqual([]);
      expect(links).not.toContainEqual([`/o/${SLUG.here}/marketplaces`, ISSUER_WORDS.marketplaces]);
      expect(links).toContainEqual([`/o/${SLUG.here}/offerings/${OFFERING.x}`, "Orders"]);
      expect(links).toContainEqual([`/o/${SLUG.here}/offerings/${OFFERING.y}`, "Orders"]);
    });

    it("(a) every form on the page carries the operator it was rendered for, in the hidden field the actions read", async () => {
      const forms = actionForms(await issuance("owner"));
      // A floor, so a page that rendered no forms cannot pass by having none.
      expect(forms.length, "the issuance page's forms").toBeGreaterThan(3);
      for (const form of forms) expect(hidden(form).slug, form.slice(0, 120)).toBe(SLUG.here);
    });

    it("(a) an admin is admitted as the owner is", async () => {
      const said = words(await issuance("admin"));
      expect(said.slice(0, 1)).toEqual([ISSUER_WORDS.issuance]);
      expect(said).toContain(ENTITY_NAME.here);
    });

    it("(a) a member, a seat on an asset, another operator's owner and a stranger are each refused with the one sentence — as is a slug that is nobody's", async () => {
      for (const person of [...REFUSED_EVERYWHERE, "issuer", "otherIssuer"] as const) {
        await expect(issuance(person), person).rejects.toThrow("NEXT_NOT_FOUND");
      }
      await expect(issuance("owner", SLUG.nowhere)).rejects.toThrow("NEXT_NOT_FOUND");
      await expect(issuance("owner", SLUG.elsewhere)).rejects.toThrow("NEXT_NOT_FOUND");
      expect(await refusal("issuance/not-found")).toEqual([OWNER_OR_ADMIN_ONLY]);
    });
  });

  describe("(b) /o/[slug]/offerings/[offeringId] and /o/[slug]/orders/[orderId] — owner, admin, or the issuer seat on the offering's asset", () => {
    const offering = (person: Person | null, offeringId: string, slug: string = SLUG.here) =>
      open("offerings/[offeringId]/page", person, { slug, offeringId });
    const order = (person: Person | null, orderId: string, slug: string = SLUG.here) =>
      open("orders/[orderId]/page", person, { slug, orderId });
    const evidenceLine = `100 ${ISSUER_WORDS.tokens} · 2026-10-09`;

    it("(b) an offering's orders admit the owner and an admin, titled by the offering with no crumb — it sits one level below Issuance (desk chore 3)", async () => {
      for (const person of ["owner", "admin"] as const) {
        const html = await offering(person, OFFERING.x);
        const said = words(html);
        expect(said.slice(0, 1), person).toEqual([OFFERING_NAME.x]);
        expect(html, person).toMatch(new RegExp(`<h1[^>]*>${OFFERING_NAME.x}</h1>`));
        expect(html, person).toMatch(/<h2[^>]*>Orders<\/h2>/);
        expect(html.match(/<h1\b/g), person).toHaveLength(1);
        expect(html, person).not.toContain("Breadcrumb");
        expect(said, person).not.toContain(`← ${ISSUER_WORDS.issuance}`);
        expect(said, person).toContain(EMAIL.investor);
        const links = anchors(html);
        expect(links.filter(([href]) => href.endsWith("/desk") || href.endsWith("/issuance")), person).toEqual([]);
        expect(links, person).toContainEqual([`/o/${SLUG.here}/orders/${ORDER.x}`, "Evidence"]);
        expect(html, person).not.toContain(OFFERING_NAME.y);
      }
    });

    it("(b) the issuer seat on the offering's asset is admitted — its crumb is the asset, a link; the offering's name once, as its heading; nothing on the page leads to the issuance page", async () => {
      const html = await offering("issuer", OFFERING.x);
      const said = words(html);
      // THE CRUMB IS THE ANCESTORS (addendum 1): the asset, then the heading — the page never names itself twice.
      expect(said.slice(0, 2)).toEqual([ASSET_NAME.x, OFFERING_NAME.x]);
      expect(said.filter((line) => line === OFFERING_NAME.x)).toHaveLength(1);
      expect(html).toMatch(new RegExp(`<h1[^>]*>${OFFERING_NAME.x}</h1>`));
      expect(said).toContain(EMAIL.investor);
      const links = anchors(html);
      expect(links.filter(([href]) => href.endsWith("/desk"))).toEqual([]);
      expect(links).toContainEqual([`/o/${SLUG.here}/assets/${ASSET.x}`, ASSET_NAME.x]);
      expect(links.filter(([href]) => href.includes("/issuance")), "a link to a page that refuses the reader").toEqual([]);
    });

    it("(b) the issuer seat is the seat on THAT asset — the seat on Y opens Y's offering and Y's order, and neither of X's", async () => {
      expect(words(await offering("otherIssuer", OFFERING.y))).toContain(OFFERING_NAME.y);
      expect(words(await order("otherIssuer", ORDER.y))).toContain(OFFERING_NAME.y);
      await expect(offering("otherIssuer", OFFERING.x)).rejects.toThrow("NEXT_NOT_FOUND");
      await expect(order("otherIssuer", ORDER.x)).rejects.toThrow("NEXT_NOT_FOUND");
    });

    it("(b) a mediator seat and an auditor seat on the asset, a member, another operator's owner and a stranger are refused the one way, on both pages", async () => {
      for (const person of REFUSED_EVERYWHERE) {
        await expect(offering(person, OFFERING.x), person).rejects.toThrow("NEXT_NOT_FOUND");
        await expect(order(person, ORDER.x), person).rejects.toThrow("NEXT_NOT_FOUND");
      }
      expect(await refusal("offerings/[offeringId]/not-found")).toEqual([OWNER_OR_ADMIN_ONLY]);
      expect(await refusal("orders/[orderId]/not-found")).toEqual([OWNER_OR_ADMIN_ONLY]);
    });

    it("(b) an order's evidence admits the owner, an admin and the issuer seat — Verdict · Ledger · Events — titled by the order with its status beside it, under the trail its reader holds (desk chore 3)", async () => {
      for (const person of ["owner", "admin", "issuer"] as const) {
        const html = await order(person, ORDER.x);
        const said = words(html);
        for (const heading of ["Verdict", "Ledger", "Events"]) expect(said, `${person}: ${heading}`).toContain(heading);
        // THE TRAIL BY WHO HOLDS WHAT, ANCESTORS ONLY (addendum 1): the offering, or the asset › the offering —
        // each a link — then the order's own words once, as the title, its status beside them.
        const trail = person === "issuer" ? [ASSET_NAME.x, ASSET_WORDS.crumb, OFFERING_NAME.x] : [OFFERING_NAME.x];
        expect(said.slice(0, trail.length + 2), person).toEqual([...trail, evidenceLine, "submitted"]);
        expect(said.filter((line) => line === evidenceLine), person).toHaveLength(1);
        expect(html, person).toMatch(new RegExp(`<h1[^>]*>${evidenceLine}</h1>`));
        expect(html.match(/<h1\b/g), person).toHaveLength(1);
        // THE STATUS IN A PILL BESIDE THE TITLE, after the h1 and before the facts.
        expect(html, person).toMatch(/<h1[^>]*>[^<]*<\/h1>\s*<span[^>]*rounded-full[^>]*>submitted<\/span>/);
        expect(said, person).not.toContain("← Orders");
        const links = anchors(html);
        expect(links.filter(([href]) => href.endsWith("/desk") || href.includes("/issuance")), person).toEqual([]);
        expect(links, person).toContainEqual([`/o/${SLUG.here}/offerings/${OFFERING.x}`, OFFERING_NAME.x]);
        expect(links.filter(([href]) => href.includes("/assets/")), person).toEqual(
          person === "issuer" ? [[`/o/${SLUG.here}/assets/${ASSET.x}`, ASSET_NAME.x]] : [],
        );
      }
    });

    it("(b) an admitted reader's offering with no orders is a page that says so — not a refusal", async () => {
      for (const person of ["owner", "issuer"] as const) {
        const said = words(await offering(person, OFFERING.quiet));
        expect(said, person).toContain(OFFERING_NAME.quiet);
        expect(said, person).toContain(ISSUER_WORDS.noOrders);
      }
    });

    it("(b) an offering or an order that does not read under the desk is refused the one way — another operator's, an id that is nobody's, an id that is not one", async () => {
      for (const missing of [OFFERING.z, OFFERING.nobody, "not-an-id"]) {
        await expect(offering("owner", missing), missing).rejects.toThrow("NEXT_NOT_FOUND");
      }
      for (const missing of [ORDER.z, ORDER.nobody, "not-an-id"]) {
        await expect(order("owner", missing), missing).rejects.toThrow("NEXT_NOT_FOUND");
      }
      // And another operator's owner, under their own slug, cannot reach this operator's offering through it.
      await expect(offering("elsewhereOwner", OFFERING.x, SLUG.elsewhere)).rejects.toThrow("NEXT_NOT_FOUND");
      await expect(order("elsewhereOwner", ORDER.x, SLUG.elsewhere)).rejects.toThrow("NEXT_NOT_FOUND");
    });
  });

  describe("(c) /o/[slug]/marketplaces — the owner's or an admin's", () => {
    const marketplaces = (person: Person | null, slug: string = SLUG.here) => open("marketplaces/page", person, { slug });

    it("(c) the owner reads the operator's marketplaces and the form that creates one — the venue's address in its own field, the operator in the hidden one, no Sign out of its own", async () => {
      const html = await marketplaces("owner");
      const said = words(html);
      expect(said.slice(0, 1)).toEqual([ISSUER_WORDS.marketplaces]);
      expect(html).toMatch(new RegExp(`<h1[^>]*>${ISSUER_WORDS.marketplaces}</h1>`));
      expect(html).not.toContain("Breadcrumb");
      expect(said).toContain(VENUE.here.name);
      expect(html).not.toContain(VENUE.elsewhere.name);
      // NO WAYFINDING IN THE BODY (desk chore 3): Issuance and the Desk are the menu's words.
      expect(anchors(html).filter(([href]) => href.endsWith("/desk") || href.endsWith("/issuance"))).toEqual([]);
      // THE SHELL DRAWS THE ONE SIGN OUT (W3): the page draws none.
      expect(html.match(/action="\/api\/auth\/sign-out"/g) ?? [], "the page's own Sign out").toHaveLength(0);

      const [create] = actionForms(html);
      expect(create, "the creation form").toBeDefined();
      expect(hidden(create as string)).toEqual({ slug: SLUG.here });
      // ONE NAME, ONE MEANING (addendum 1, item 4): the venue's address is `venue`; `slug` is the operator, once.
      expect(create).toMatch(/<input[^>]*name="venue"/);
      expect((create as string).match(/name="slug"/g) ?? []).toHaveLength(1);
    });

    it("(c) an admin is admitted as the owner is", async () => {
      expect(words(await marketplaces("admin"))).toContain(VENUE.here.name);
    });

    it("(c) a member, a seat on an asset, another operator's owner and a stranger are refused the one way — as is a slug that is nobody's", async () => {
      await expect(marketplaces(null)).rejects.toThrow("NEXT_REDIRECT /sign-in");
      for (const person of [...REFUSED_EVERYWHERE, "issuer"] as const) {
        await expect(marketplaces(person), person).rejects.toThrow("NEXT_NOT_FOUND");
      }
      await expect(marketplaces("owner", SLUG.nowhere)).rejects.toThrow("NEXT_NOT_FOUND");
      expect(await refusal("marketplaces/not-found")).toEqual([OWNER_OR_ADMIN_ONLY]);
    });
  });

  describe("(g) an issuance action takes its operator from the form and re-resolves it — a forged one acts nowhere", () => {
    type Section = (props: { entities: []; msg: undefined; slug: string }) => ReactElement;

    /** The legal-entity form as rendered for `slug`: its action, and its own hidden inputs read from its markup. */
    async function legalEntityForm(slug: string) {
      const { LegalEntitySection } = await moved<{ LegalEntitySection: Section }>("issuance/_components/legal-entity-section");
      const tree = LegalEntitySection({ entities: [], msg: undefined, slug });
      const [form] = actionForms(renderToStaticMarkup(tree));
      return { action: findAction(tree), carried: hidden(form ?? "") };
    }

    /** Posts the form as `person` with `fields`, and returns where it sent them. */
    async function post(person: Person, action: (body: FormData) => Promise<void>, fields: Record<string, string>): Promise<string> {
      as(person);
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

    const entity = (legalName: string, registrationRef: string) => ({
      legalName,
      entityKind: "company",
      jurisdiction: "GB",
      registrationRef,
    });

    async function entitiesNamed(legalName: string): Promise<string[]> {
      const { rows } = await owner.query(`select tenant_id from legal_entities where legal_name = $1`, [legalName]);
      return rows.map((row: { tenant_id: string }) => row.tenant_id);
    }

    it("(g) the form carries the operator it was rendered for, and posted as rendered by the owner it records the entity there", async () => {
      const { action, carried } = await legalEntityForm(SLUG.here);
      expect(carried).toEqual({ slug: SLUG.here });
      const landed = await post("owner", action, { ...carried, ...entity("DC1 Pages Forms Ltd", "DC1G0001") });
      expect(landed).toBe(`/o/${SLUG.here}/issuance?msg=entity_created`);
      expect(await entitiesNamed("DC1 Pages Forms Ltd")).toEqual([TENANT.here]);
    });

    it("(g) a forged operator the person holds no standing at is refused — sent to that slug's page, whose own gate answers — and nothing is written anywhere", async () => {
      const { action } = await legalEntityForm(SLUG.here);
      const landed = await post("owner", action, { slug: SLUG.elsewhere, ...entity("DC1 Pages Forged Ltd", "DC1G0002") });
      expect(landed).toBe(`/o/${SLUG.elsewhere}/issuance?msg=no_tenant`);
      expect(await entitiesNamed("DC1 Pages Forged Ltd")).toEqual([]);
    });

    it("(g) an operator the person is only a member of, or holds only a seat at, is refused the same way — and nothing is written", async () => {
      const { action, carried } = await legalEntityForm(SLUG.here);
      for (const [person, ref] of [
        ["member", "DC1G0003"],
        ["issuer", "DC1G0004"],
      ] as const) {
        const landed = await post(person, action, { ...carried, ...entity(`DC1 Pages Member Ltd ${ref}`, ref) });
        expect(landed, person).toBe(`/o/${SLUG.here}/issuance?msg=no_tenant`);
        expect(await entitiesNamed(`DC1 Pages Member Ltd ${ref}`), person).toEqual([]);
      }
    });
  });
  describe("W3 (g) — R-26: the issued invitation link is shown on its own operator's issuance page, and on no other's", () => {
    /** A link as the invitation section mints one: to a venue, with a token of the mint's shape. */
    const linkTo = (venueSlug: string) => `/m/${venueSlug}/join?invite=${"r26".padEnd(43, "Q")}`;
    const issuance = (person: Person | null, slug: string = SLUG.here) => open("issuance/page", person, { slug });
    const shows = (html: string, link: string) => html.includes(maskIssuedInviteLink(link, authEnv().AUTH_URL)) && html.includes(`href="${INVITE_LINK_ROUTE}"`);

    it("shows the mask and the copy control where the link's venue is this operator's — and nothing on another operator's page in the same browser, the cookie left alone", async () => {
      const ours = linkTo(VENUE.here.slug);
      try {
        who.jar.set("fiamora_invite_link", ours);
        const mine = await issuance("owner");
        expect(shows(mine, ours), "on the operator whose venue it names").toBe(true);
        // MASKED (P43): the token is in no markup.
        expect(mine).not.toContain(ours);

        const theirs = await issuance("elsewhereOwner", SLUG.elsewhere);
        expect(shows(theirs, ours), "on another operator's page").toBe(false);
        expect(theirs).not.toContain(`href="${INVITE_LINK_ROUTE}"`);
        expect(theirs).not.toContain(maskIssuedInviteLink(ours, authEnv().AUTH_URL));
        // Left alone: the page cannot write a cookie, and does not need to.
        expect(who.jar.get("fiamora_invite_link")).toBe(ours);

        // THE POSITIVE CONTROL: the other operator's page does show a link to ITS venue.
        const elsewhere = linkTo(VENUE.elsewhere.slug);
        who.jar.set("fiamora_invite_link", elsewhere);
        expect(shows(await issuance("elsewhereOwner", SLUG.elsewhere), elsewhere)).toBe(true);
        expect(shows(await issuance("owner"), elsewhere)).toBe(false);
      } finally {
        who.jar.clear();
      }
    });
  });
});

/** The first form's action in a section's tree — reached through its children, as Next would render them. */
function findAction(node: ReactNode): (body: FormData) => Promise<void> {
  const found = searchAction(node);
  if (!found) throw new Error("the section rendered no form with an action");
  return found;
}

function searchAction(node: ReactNode): ((body: FormData) => Promise<void>) | null {
  if (Array.isArray(node)) {
    for (const child of node) {
      const hit = searchAction(child);
      if (hit) return hit;
    }
    return null;
  }
  if (!isValidElement(node)) return null;
  const element = node as ReactElement<{ children?: ReactNode; action?: unknown }>;
  if (element.type === "form" && typeof element.props.action === "function") {
    return element.props.action as (body: FormData) => Promise<void>;
  }
  return searchAction(element.props.children ?? null);
}
