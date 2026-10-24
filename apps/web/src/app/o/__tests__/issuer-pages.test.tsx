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
 * DESK CHORE 4 (the order §4; addendum 1): the issuance page is retired to a
 * permanent redirect to the entities list, after the session check and
 * nothing else; an offering's page and an order's move beneath their asset —
 * `/assets/<assetId>/offerings/<offeringId>`, `/assets/<assetId>/orders/<orderId>`
 * — the address's asset proved against the offering's own, the crumb the
 * page's ancestors (*Legal entities › the entity › the asset* for the owner or
 * an admin, *the asset* for the issuer seat), each segment refusing in the
 * owner-or-admin sentence; the old addresses RESOLVE AND ADMIT before they
 * redirect, so a stranger meets the one refusal exactly as before and a
 * redirect discloses nothing; the marketplaces list keeps its venues and
 * links its form page. The issuance page's (g) — an action proving the
 * operator from the form — and W3's R-26 mask moved with the forms and the
 * mask to `tree-pages.test.tsx`.
 *
 * This file's own namespace (rule 27): ids `dc1a9e5e-…`, slugs `dc1-pages-…`,
 * addresses `…@dc1-pages.invalid`, names beginning `DC1 Pages`.
 */
import type { Pool } from "pg";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ownerPool } from "@/db/__tests__/helpers";
import { OWNER_OR_ADMIN_ONLY } from "@/modules/platform";
import { ASSET_WORDS, ISSUER_WORDS } from "../_components/words";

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
  // DESK CHORE 4: the three retired addresses answer a permanent redirect.
  permanentRedirect: (to: string) => {
    throw new Error(`NEXT_PERMANENT_REDIRECT ${to}`);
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

  describe("(a) /o/[slug]/issuance — retired to a permanent redirect to the entities list (desk chore 4)", () => {
    const issuance = (person: Person | null, slug: string = SLUG.here) => open("issuance/page", person, { slug });

    it("(a) sends a visitor with no session to sign in, before anything else", async () => {
      await expect(issuance(null)).rejects.toThrow("NEXT_REDIRECT /sign-in");
      await expect(issuance(null, SLUG.nowhere)).rejects.toThrow("NEXT_REDIRECT /sign-in");
    });

    it("(a) sends anyone signed in to the entities list, permanently — the list decides the rest, so this address decides and discloses nothing", async () => {
      for (const person of ["owner", "admin", "member", "issuer", "elsewhereOwner", "stranger"] as const) {
        await expect(issuance(person), person).rejects.toThrow(`NEXT_PERMANENT_REDIRECT /o/${SLUG.here}/entities`);
      }
      await expect(issuance("owner", SLUG.nowhere)).rejects.toThrow(`NEXT_PERMANENT_REDIRECT /o/${SLUG.nowhere}/entities`);
      // The segment keeps its sentence (addendum 1 §1.3): a redirect page never calls `notFound()`, and the sentence stays one.
      expect(await refusal("issuance/not-found")).toEqual([OWNER_OR_ADMIN_ONLY]);
    });

    it("(a) is rendered on demand and never indexed, as every desk page", async () => {
      const page = await moved<{ dynamic: string }>("issuance/page");
      expect(page.dynamic).toBe("force-dynamic");
    });
  });

  describe("(b) an offering's orders and an order's evidence, beneath the asset — owner, admin, or the issuer seat on the offering's asset (desk chore 4)", () => {
    const offering = (person: Person | null, assetId: string, offeringId: string, slug: string = SLUG.here) =>
      open("assets/[assetId]/offerings/[offeringId]/page", person, { slug, assetId, offeringId });
    const order = (person: Person | null, assetId: string, orderId: string, slug: string = SLUG.here) =>
      open("assets/[assetId]/orders/[orderId]/page", person, { slug, assetId, orderId });
    const evidenceLine = `100 ${ISSUER_WORDS.tokens} · 2026-10-09`;
    const assetAt = (assetId: string) => `/o/${SLUG.here}/assets/${assetId}`;
    /** The crumb's anchors, and nothing else on the page. */
    const crumbOf = (html: string) => {
      const start = html.indexOf('<nav aria-label="Breadcrumb"');
      return start < 0 ? [] : anchors(html.slice(start, html.indexOf("</nav>", start)));
    };
    /** The owner's ancestors of an offering's page: Legal entities › the entity › the asset (desk chore 4). */
    const OWNERS_TRAIL: [string, string][] = [
      [`/o/${SLUG.here}/entities`, ISSUER_WORDS.legalEntities],
      [`/o/${SLUG.here}/entities/${ENTITY.here}`, ENTITY_NAME.here],
      [assetAt(ASSET.x), ASSET_NAME.x],
    ];

    it("(b) the owner's and an admin's offering page: its ancestors as its crumb — Legal entities › the entity › the asset, each a link — its name once as the h1, Orders beneath, each Evidence a link beneath the asset", async () => {
      for (const person of ["owner", "admin"] as const) {
        const html = await offering(person, ASSET.x, OFFERING.x);
        const said = words(html);
        expect(crumbOf(html), person).toEqual(OWNERS_TRAIL);
        expect(said.slice(0, 7), person).toEqual([
          ISSUER_WORDS.legalEntities,
          ASSET_WORDS.crumb,
          ENTITY_NAME.here,
          ASSET_WORDS.crumb,
          ASSET_NAME.x,
          OFFERING_NAME.x,
          "Orders",
        ]);
        expect(said.filter((line) => line === OFFERING_NAME.x), person).toHaveLength(1);
        expect(html, person).toMatch(new RegExp(`<h1[^>]*>${OFFERING_NAME.x}</h1>`));
        expect(html.match(/<h1\b/g), person).toHaveLength(1);
        expect(said, person).toContain(EMAIL.investor);
        const links = anchors(html);
        expect(links, person).toContainEqual([`${assetAt(ASSET.x)}/orders/${ORDER.x}`, "Evidence"]);
        expect(links.filter(([href]) => href.endsWith("/desk") || href.includes("/issuance")), person).toEqual([]);
        expect(html, person).not.toContain(OFFERING_NAME.y);
      }
    });

    it("(b) the issuer seat's offering page: the asset alone as its crumb, a link; the offering's name once; nothing on the page leads to a page that refuses the reader", async () => {
      const html = await offering("issuer", ASSET.x, OFFERING.x);
      const said = words(html);
      expect(crumbOf(html)).toEqual([[assetAt(ASSET.x), ASSET_NAME.x]]);
      expect(said.slice(0, 2)).toEqual([ASSET_NAME.x, OFFERING_NAME.x]);
      expect(said.filter((line) => line === OFFERING_NAME.x)).toHaveLength(1);
      expect(said).toContain(EMAIL.investor);
      const links = anchors(html);
      expect(links.filter(([href]) => href.endsWith("/desk") || href.includes("/issuance") || href.includes("/entities")), "a link to a page that refuses the reader").toEqual([]);
      expect(links).toContainEqual([`${assetAt(ASSET.x)}/orders/${ORDER.x}`, "Evidence"]);
    });

    it("(b) the issuer seat is the seat on THAT asset — the seat on Y opens Y's offering and Y's order, and neither of X's", async () => {
      expect(words(await offering("otherIssuer", ASSET.y, OFFERING.y))).toContain(OFFERING_NAME.y);
      expect(words(await order("otherIssuer", ASSET.y, ORDER.y))).toContain(OFFERING_NAME.y);
      await expect(offering("otherIssuer", ASSET.x, OFFERING.x)).rejects.toThrow("NEXT_NOT_FOUND");
      await expect(order("otherIssuer", ASSET.x, ORDER.x)).rejects.toThrow("NEXT_NOT_FOUND");
    });

    it("(b) the address's asset is proved against the offering's own — X's offering or order under Y's address, or under another operator's asset, is the one refusal, the owner's too", async () => {
      await expect(offering("owner", ASSET.y, OFFERING.x)).rejects.toThrow("NEXT_NOT_FOUND");
      await expect(order("owner", ASSET.y, ORDER.x)).rejects.toThrow("NEXT_NOT_FOUND");
      await expect(offering("owner", ASSET.z, OFFERING.x)).rejects.toThrow("NEXT_NOT_FOUND");
      await expect(order("owner", ASSET.z, ORDER.x)).rejects.toThrow("NEXT_NOT_FOUND");
      // THE SEAT ON Y, at Y's address, for X's offering: refused, though the address names an asset the seat holds.
      await expect(offering("otherIssuer", ASSET.y, OFFERING.x)).rejects.toThrow("NEXT_NOT_FOUND");
    });

    it("(b) a mediator seat and an auditor seat on the asset, a member, another operator's owner and a stranger are refused the one way, on both pages — in the owner-or-admin sentence, not the asset page's", async () => {
      for (const person of REFUSED_EVERYWHERE) {
        await expect(offering(person, ASSET.x, OFFERING.x), person).rejects.toThrow("NEXT_NOT_FOUND");
        await expect(order(person, ASSET.x, ORDER.x), person).rejects.toThrow("NEXT_NOT_FOUND");
      }
      expect(await refusal("assets/[assetId]/offerings/[offeringId]/not-found")).toEqual([OWNER_OR_ADMIN_ONLY]);
      expect(await refusal("assets/[assetId]/orders/[orderId]/not-found")).toEqual([OWNER_OR_ADMIN_ONLY]);
    });

    it("(b) an order's evidence admits the owner, an admin and the issuer seat — Verdict · Ledger · Events — titled by the order with its status beside it, under the ancestors its reader holds", async () => {
      for (const person of ["owner", "admin", "issuer"] as const) {
        const html = await order(person, ASSET.x, ORDER.x);
        const said = words(html);
        for (const heading of ["Verdict", "Ledger", "Events"]) expect(said, `${person}: ${heading}`).toContain(heading);
        // THE TRAIL BY WHO HOLDS WHAT, ANCESTORS ONLY: the owner's three and the offering; the seat's asset and the offering.
        const offeringStep: [string, string] = [`${assetAt(ASSET.x)}/offerings/${OFFERING.x}`, OFFERING_NAME.x];
        expect(crumbOf(html), person).toEqual(person === "issuer" ? [[assetAt(ASSET.x), ASSET_NAME.x], offeringStep] : [...OWNERS_TRAIL, offeringStep]);
        const trail =
          person === "issuer"
            ? [ASSET_NAME.x, ASSET_WORDS.crumb, OFFERING_NAME.x]
            : [ISSUER_WORDS.legalEntities, ASSET_WORDS.crumb, ENTITY_NAME.here, ASSET_WORDS.crumb, ASSET_NAME.x, ASSET_WORDS.crumb, OFFERING_NAME.x];
        expect(said.slice(0, trail.length + 2), person).toEqual([...trail, evidenceLine, "submitted"]);
        expect(said.filter((line) => line === evidenceLine), person).toHaveLength(1);
        expect(html, person).toMatch(new RegExp(`<h1[^>]*>${evidenceLine}</h1>`));
        expect(html.match(/<h1\b/g), person).toHaveLength(1);
        expect(html, person).toMatch(/<h1[^>]*>[^<]*<\/h1>\s*<span[^>]*rounded-full[^>]*>submitted<\/span>/);
        expect(anchors(html).filter(([href]) => href.endsWith("/desk") || href.includes("/issuance")), person).toEqual([]);
      }
    });

    it("(b) an admitted reader's offering with no orders is a page that says so — not a refusal", async () => {
      for (const person of ["owner", "issuer"] as const) {
        const said = words(await offering(person, ASSET.x, OFFERING.quiet));
        expect(said, person).toContain(OFFERING_NAME.quiet);
        expect(said, person).toContain(ISSUER_WORDS.noOrders);
      }
    });

    it("(b) an offering or an order that does not read under the desk is refused the one way — another operator's, an id that is nobody's, an id that is not one", async () => {
      for (const missing of [OFFERING.z, OFFERING.nobody, "not-an-id"]) {
        await expect(offering("owner", ASSET.x, missing), missing).rejects.toThrow("NEXT_NOT_FOUND");
      }
      for (const missing of [ORDER.z, ORDER.nobody, "not-an-id"]) {
        await expect(order("owner", ASSET.x, missing), missing).rejects.toThrow("NEXT_NOT_FOUND");
      }
      await expect(offering("elsewhereOwner", ASSET.x, OFFERING.x, SLUG.elsewhere)).rejects.toThrow("NEXT_NOT_FOUND");
      await expect(order("elsewhereOwner", ASSET.x, ORDER.x, SLUG.elsewhere)).rejects.toThrow("NEXT_NOT_FOUND");
    });
  });

  describe("(b′) the old addresses — a permanent redirect beneath the asset, for a reader the page would admit; the one refusal, unchanged, for everyone else (desk chore 4)", () => {
    const oldOffering = (person: Person | null, offeringId: string, slug: string = SLUG.here) =>
      open("offerings/[offeringId]/page", person, { slug, offeringId });
    const oldOrder = (person: Person | null, orderId: string, slug: string = SLUG.here) => open("orders/[orderId]/page", person, { slug, orderId });

    it("(b′) sends a visitor with no session to sign in, before anything is resolved", async () => {
      await expect(oldOffering(null, OFFERING.x)).rejects.toThrow("NEXT_REDIRECT /sign-in");
      await expect(oldOrder(null, ORDER.x)).rejects.toThrow("NEXT_REDIRECT /sign-in");
    });

    it("(b′) redirects an admitted reader to the same page beneath its asset, permanently — the owner, an admin, the issuer seat", async () => {
      for (const person of ["owner", "admin", "issuer"] as const) {
        await expect(oldOffering(person, OFFERING.x), person).rejects.toThrow(
          `NEXT_PERMANENT_REDIRECT /o/${SLUG.here}/assets/${ASSET.x}/offerings/${OFFERING.x}`,
        );
        await expect(oldOrder(person, ORDER.x), person).rejects.toThrow(`NEXT_PERMANENT_REDIRECT /o/${SLUG.here}/assets/${ASSET.x}/orders/${ORDER.x}`);
      }
      await expect(oldOffering("otherIssuer", OFFERING.y)).rejects.toThrow(`NEXT_PERMANENT_REDIRECT /o/${SLUG.here}/assets/${ASSET.y}/offerings/${OFFERING.y}`);
    });

    it("(b′) RESOLVES BEFORE IT REDIRECTS — a reader the page would refuse, and an id that is nobody's, meet the one refusal exactly as before: the redirect discloses nothing", async () => {
      for (const person of [...REFUSED_EVERYWHERE, "otherIssuer"] as const) {
        await expect(oldOffering(person, OFFERING.x), person).rejects.toThrow("NEXT_NOT_FOUND");
        await expect(oldOrder(person, ORDER.x), person).rejects.toThrow("NEXT_NOT_FOUND");
      }
      for (const missing of [OFFERING.z, OFFERING.nobody, "not-an-id"]) {
        await expect(oldOffering("owner", missing), missing).rejects.toThrow("NEXT_NOT_FOUND");
      }
      for (const missing of [ORDER.z, ORDER.nobody, "not-an-id"]) {
        await expect(oldOrder("owner", missing), missing).rejects.toThrow("NEXT_NOT_FOUND");
      }
      expect(await refusal("offerings/[offeringId]/not-found")).toEqual([OWNER_OR_ADMIN_ONLY]);
      expect(await refusal("orders/[orderId]/not-found")).toEqual([OWNER_OR_ADMIN_ONLY]);
    });
  });

  describe("(c) /o/[slug]/marketplaces — the owner's or an admin's", () => {
    const marketplaces = (person: Person | null, slug: string = SLUG.here) => open("marketplaces/page", person, { slug });

    it("(c) the owner reads the operator's marketplaces — the list, its heading, and New marketplace, a link to its own form page; no form here and no Sign out of its own (desk chore 4)", async () => {
      const html = await marketplaces("owner");
      const said = words(html);
      expect(said.slice(0, 1)).toEqual([ISSUER_WORDS.marketplaces]);
      expect(html).toMatch(new RegExp(`<h1[^>]*>${ISSUER_WORDS.marketplaces}</h1>`));
      expect(html).not.toContain("Breadcrumb");
      expect(said).toContain(VENUE.here.name);
      expect(html).not.toContain(VENUE.elsewhere.name);
      expect(anchors(html)).toContainEqual([`/o/${SLUG.here}/marketplaces/new`, ISSUER_WORDS.newMarketplace]);
      // THE FORM IS ITS PAGE'S NOW: nothing on the list posts.
      expect(actionForms(html)).toEqual([]);
      expect(anchors(html).filter(([href]) => href.endsWith("/desk") || href.endsWith("/issuance"))).toEqual([]);
      expect(html.match(/action="\/api\/auth\/sign-out"/g) ?? [], "the page's own Sign out").toHaveLength(0);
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
});
