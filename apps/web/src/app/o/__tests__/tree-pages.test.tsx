/**
 * SPEC-0005 DESK CHORE 4 — THE TREE'S NEW PAGES, RENDERED, AND THEIR FORMS,
 * POSTED (the order §2, §5; addendum 1): the entities list and an entity's
 * page; the four form pages that were sections of the long issuance page —
 * a legal entity, an asset (its issuer fixed by the address), an offering
 * (its asset fixed by the address) and a ruleset — and the marketplace's and
 * the invitation's; the ruleset library with *pinned by*; the Invitations list
 * with the issued link's mask (W3's R-26, moved here with the mask).
 *
 * Every page is the owner's or an admin's: `deskAt`, then the role, and the
 * one refusal for everyone else — the segment saying the owner-or-admin
 * sentence. Every form carries the operator in its hidden field and its
 * action proves it from the form (`operatorFrom`): a refusal lands on the FORM
 * page, whose own gate answers; a success on the page that lists what was
 * made, each with its banner. A form posted with a forged operator acts
 * nowhere — the issuance page's (g), moved here with the entity's form.
 *
 * REACHED AT THEIR FUTURE PATHS BY A RUNTIME `import()`, as desk chore 1's
 * moved pages were: each test fails by name until its page exists, and
 * `typecheck` stays green with nothing at the destination.
 *
 * THREE THINGS ARE STOOD IN FOR, and only these: the session, `next/navigation`
 * (whose `redirect()` and `notFound()` throw, as Next's do, and whose
 * `useSearchParams` the flash-clearer asks for) and the cookie store — a jar,
 * so the invitation's link a post sets is the link the list then masks.
 * `@/modules/*` and the database are the real ones.
 *
 * THE PAIRS THAT DIVERGE (rules 16, 20): two operators, each with an entity,
 * an asset, a venue and a ruleset pinned at the SAME version string, so a page
 * that read under the wrong tenant shows the other's names; two entities here,
 * one with no asset; a ruleset pinned by two live offerings, one pinned by
 * none, one archived and still pinned — a shelf, not a bin; a draft pinned to
 * nothing; three invitations in three states, the expired one still stored
 * `pending`.
 *
 * Its regressions WRITE (rule 10): the sweep is broader than the delete —
 * every row under this file's names, in any tenant.
 *
 * DESK CHORE 5 (the brief §3.1, §3.3, §3.5; the order §3, §6): the
 * Invitations list's clocks are the body's (`clock`); the library's status
 * and an entity's verification are the one pill, the stored word as stored;
 * and the draft's publish form is a PAGE of its own beneath its offering —
 * the owner's or an admin's, the offering proved the address's asset's and a
 * draft, the one refusal for anyone and anything else; with nothing on the
 * shelf, the sentence and no form; a form refusal back to the page with its
 * banner, the asset proved before the form is judged, success to the
 * Offerings tab. That block runs LAST: its success publishes the draft that
 * the library's *pinned by* reads above.
 *
 * This file's own namespace (rule 27): ids `d4c4ee00-…`, slugs `dc4-pages-…`,
 * addresses `…@dc4-pages.invalid`, names beginning `DC4 Pages`, ruleset
 * versions `dc4p.…`.
 */
import type { Pool } from "pg";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ON_CHAIN_SPANS, ownerPool, plantChainHalf, plantDefaultPolicies } from "@/db/__tests__/helpers";
import { UNDER_GATE } from "@/test/gate";
import { maskIssuedInviteLink } from "@/app/_lib/invite-link-display";
import { authEnv } from "@/auth/env";
import { OWNER_OR_ADMIN_ONLY } from "@/modules/platform";
import { type W4Asset, type W4Person, leftOfW4World, plantW4ChainHalf, plantW4World, resetPolicies, sweepW4World, w4World } from "@/test/w4-world";
// THE COPY CONTROL'S ROUTE, read from the control (rule 15).
import { INVITE_LINK_ROUTE } from "../_components/copy-invite-link";
import { BANNERS } from "../_components/shared";
import { ASSET_WORDS, ISSUER_WORDS, MARKETPLACE_ERRORS, POLICY_WORDS, REFERRAL_WORDS, SEAT_WORDS, cardLine, clock } from "../_components/words";

const who = vi.hoisted(() => ({ userId: null as string | null, email: "", jar: new Map<string, string>() }));

vi.mock("@/auth", () => ({
  getSession: async () =>
    who.userId === null
      ? null
      : { userId: who.userId, subject: "dc4-pages", email: who.email, issuer: "urn:fiamora:test", absoluteExpiry: 0, issuedAt: 0 },
}));

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  redirect: (to: string) => {
    throw new Error(`NEXT_REDIRECT ${to}`);
  },
  permanentRedirect: (to: string) => {
    throw new Error(`NEXT_PERMANENT_REDIRECT ${to}`);
  },
  useSearchParams: () => new URLSearchParams(),
}));

/**
 * THE OPERATOR'S TWO LISTS, COUNTED (W4 commit 8b): `listAssets` and `listLegalEntities` read every asset and every entity
 * of the operator — the shell's tree, for the owner or an admin. Passed through untouched and counted, so a test can say
 * that a page the issuer seat opens never asked for them: under `next dev` what a page awaits reaches its source, and
 * Nadia's publish page carried A's entity there until 8b.
 */
const operatorLists = vi.hoisted(() => ({ assets: 0, entities: 0 }));
vi.mock("@/modules/platform", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/modules/platform")>();
  return {
    ...actual,
    listAssets: (...args: Parameters<typeof actual.listAssets>) => {
      operatorLists.assets += 1;
      return actual.listAssets(...args);
    },
    listLegalEntities: (...args: Parameters<typeof actual.listLegalEntities>) => {
      operatorLists.entities += 1;
      return actual.listLegalEntities(...args);
    },
  };
});

vi.mock("next/headers", () => ({
  // BY BASE NAME: over https the store is asked for `__Host-…`, over http for the bare name (W3, R-26).
  cookies: async () => ({
    get: (name: string) => {
      const value = who.jar.get(name.replace(/^__Host-/, ""));
      return value === undefined ? undefined : { name, value };
    },
    set: (name: string, value: string) => {
      who.jar.set(name.replace(/^__Host-/, ""), value);
    },
  }),
}));

/** A page, a not-found or an actions module, at its future path under `app/o/[slug]/`. */
async function moved<M>(path: string): Promise<M> {
  const specifier = `@/app/o/[slug]/${path}`;
  return (await import(/* @vite-ignore */ specifier)) as M;
}

type Query = Record<string, string | string[] | undefined>;
type Page<P> = (props: { params: Promise<P>; searchParams: Promise<Query> }) => Promise<ReactElement>;
type Action = (body: FormData) => Promise<void>;

const id = (group: string, n: string) => `d4c4ee00-${group}-4000-8000-0000000000${n}`;

const T0 = Date.parse("2026-10-20T09:00:00.000Z");
const at = (hours: number) => new Date(T0 + hours * 3_600_000);
/** The one pill (desk chore 5, §3.3): the stored word, lower-case as stored, in its one style. */
const pill = (word: string) => `<span class="rounded-full bg-neutral-100 px-2 py-0.5 text-xs text-neutral-900">${word}</span>`;

const TENANT = { here: id("0001", "01"), elsewhere: id("0001", "02") };
const SLUG = { here: "dc4-pages-here", elsewhere: "dc4-pages-elsewhere", nowhere: "dc4-pages-nowhere" };
const NAME = { here: "DC4 Pages Here Ltd", elsewhere: "DC4 Pages Elsewhere Operator Ltd" };
const PERSON = {
  owner: id("0002", "01"),
  admin: id("0002", "02"),
  member: id("0002", "03"),
  // The issuer seat on X, and nothing else here.
  issuer: id("0002", "04"),
  investor: id("0002", "05"),
  elsewhereOwner: id("0002", "06"),
  stranger: id("0002", "07"),
};
type Person = keyof typeof PERSON;
const EMAIL = Object.fromEntries(Object.keys(PERSON).map((name) => [name, `${name.toLowerCase()}@dc4-pages.invalid`])) as Record<Person, string>;
const DISPLAY: Record<Person, string | null> = {
  owner: "Olga O.",
  admin: null,
  member: null,
  issuer: null,
  investor: "Ivan I.",
  elsewhereOwner: null,
  stranger: null,
};
const ENTITY = { here: id("0003", "01"), empty: id("0003", "02"), elsewhere: id("0003", "03") };
const ENTITY_NAME = { here: "DC4 Pages Issuer Ltd", empty: "DC4 Pages Empty Holdings Ltd", elsewhere: "DC4 Pages Elsewhere Ltd" };
const ASSET = { x: id("0004", "01"), y: id("0004", "02"), z: id("0004", "03") };
const ASSET_NAME = { x: "DC4 Pages X Ordinaries", y: "DC4 Pages Y Notes", z: "DC4 Pages Z Units" };
const VENUE = {
  here: { id: id("0005", "01"), slug: "dc4-pages-market", name: "DC4 Pages Market" },
  elsewhere: { id: id("0005", "02"), slug: "dc4-pages-elsewhere-market", name: "DC4 Pages Elsewhere Market" },
};
const RULESET = {
  professional: { version: "dc4p.1", label: "DC4 Pages Professional" },
  unpinned: { version: "dc4p.2", label: null },
  shelved: { version: "dc4p.3", label: "DC4 Pages Shelved" },
};
const OFFERING = { x: id("0006", "01"), quiet: id("0006", "02"), draft: id("0006", "03"), y: id("0006", "04"), z: id("0006", "05") };
const OFFERING_NAME = {
  x: "DC4 Pages X Tranche",
  quiet: "DC4 Pages X Quiet Tranche",
  draft: "DC4 Pages X Draft",
  y: "DC4 Pages Y Tranche",
  z: "DC4 Pages Z Tranche",
};
const INVITATION = { redeemed: id("0007", "01"), expired: id("0007", "02"), pending: id("0007", "03"), elsewhere: id("0007", "04") };
const PARTICIPATION = { here: id("0008", "01"), elsewhere: id("0008", "02") };
const ORDER = { x1: id("0009", "01"), x2: id("0009", "02"), y1: id("0009", "03"), z1: id("0009", "04") };
const TENANTS = Object.values(TENANT);
const PEOPLE = Object.values(PERSON);

/** Every one the gates refuse at this operator. */
const REFUSED: readonly Person[] = ["member", "issuer", "elsewhereOwner", "stranger"];

/** The tabs' words — an entity's card counts each child in its tab's name. */
const TAB = ASSET_WORDS.tabs;

let owner: Pool;

async function sweep(): Promise<void> {
  for (const table of [
    "events",
    "orders",
    "participations",
    "invitations",
    "offerings",
    "rulesets",
    "marketplaces",
    "seats",
    "asset_policies",
    // DESK CHORE 10: the publish describe's chain half, before its asset.
    "chain_assets",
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

/** Renders a page at its future path as `person` and returns its markup. */
async function open<P>(path: string, person: Person | null, params: P, query: Query = {}): Promise<string> {
  const { default: render } = await moved<{ default: Page<P> }>(path);
  as(person);
  return renderToStaticMarkup(await render({ params: Promise.resolve(params), searchParams: Promise.resolve(query) }));
}

/** What a segment's `not-found.tsx` renders — the one sentence. */
async function refusal(path: string): Promise<string[]> {
  const { default: NotFound } = await moved<{ default: () => ReactElement }>(path);
  return words(renderToStaticMarkup(createElement(NotFound)));
}

/** Posts `fields` to an action as `person`, and returns where it sent them. */
async function post(person: Person, action: Action, fields: Record<string, string | string[]>): Promise<string> {
  as(person);
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) {
    for (const one of Array.isArray(value) ? value : [value]) body.append(name, one);
  }
  try {
    await action(body);
  } catch (cause) {
    const match = /^NEXT_REDIRECT (.+)$/.exec(cause instanceof Error ? cause.message : String(cause));
    if (match) return match[1] as string;
    throw cause;
  }
  throw new Error("the action returned instead of redirecting");
}

const words = (html: string) =>
  html
    .replace(/<script\b[\s\S]*?<\/script>/g, "")
    .replace(/<[^>]+>/g, "\n")
    .replaceAll("&#x27;", "'")
    .replaceAll("&quot;", '"')
    .replaceAll("&amp;", "&")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

const anchors = (html: string) =>
  [...html.matchAll(/<a\b[^>]*href="([^"]*)"[^>]*>([^<]*)<\/a>/g)].map((m): [string, string] => [
    (m[1] ?? "").replaceAll("&amp;", "&"),
    (m[2] ?? "").replaceAll("&#x27;", "'").replaceAll("&amp;", "&"),
  ]);

const actionForms = (html: string) =>
  html
    .split("<form")
    .slice(1)
    .map((rest) => rest.slice(0, rest.indexOf("</form>")));

const hidden = (form: string): Record<string, string> =>
  Object.fromEntries([...form.matchAll(/<input[^>]*type="hidden"[^>]*name="([^"]+)"[^>]*value="([^"]*)"/g)].map((m) => [m[1] ?? "", m[2] ?? ""]));

/** The crumb's anchors, and only the crumb's. */
const crumbOf = (html: string) => {
  const start = html.indexOf('<nav aria-label="Breadcrumb"');
  return start < 0 ? [] : anchors(html.slice(start, html.indexOf("</nav>", start)));
};

const path = (rest: string, slug: string = SLUG.here) => `/o/${slug}/${rest}`;
const banner = (code: keyof typeof BANNERS) => BANNERS[code].text;

async function rowsNamed(table: string, column: string, value: string): Promise<string[]> {
  const { rows } = await owner.query(`select tenant_id from ${table} where ${column} = $1`, [value]);
  return rows.map((row: { tenant_id: string }) => row.tenant_id);
}

describe("desk chore 4 — the tree's new pages and their forms", () => {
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
      await owner.query(`insert into users (id, email, display_name) values ($1, $2, $3)`, [userId, EMAIL[name], DISPLAY[name]]);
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
       values ($1, $2, $3, 'company', 'GB', 'DC4P0001'), ($4, $2, $5, 'fund', 'IE', 'DC4P0002'), ($6, $7, $8, 'company', 'GB', 'DC4P0003')`,
      [ENTITY.here, TENANT.here, ENTITY_NAME.here, ENTITY.empty, ENTITY_NAME.empty, ENTITY.elsewhere, TENANT.elsewhere, ENTITY_NAME.elsewhere],
    );
    await owner.query(
      `insert into assets (id, tenant_id, legal_entity_id, name, instrument_type, total_supply, created_at)
       values ($1, $2, $3, $4, 'equity_share', 5000, $5), ($6, $2, $3, $7, 'bond_note', 1000, $8), ($9, $10, $11, $12, 'fund_unit', 100, $13)`,
      [ASSET.x, TENANT.here, ENTITY.here, ASSET_NAME.x, at(0), ASSET.y, ASSET_NAME.y, at(1), ASSET.z, TENANT.elsewhere, ENTITY.elsewhere, ASSET_NAME.z, at(0)],
    );
    // W4 (addendum 1, A): each asset's v1, as 0064 would have written it — `permit`, the platform's.
    await plantDefaultPolicies(owner, [TENANT.here, TENANT.elsewhere]);
    await owner.query(`insert into seats (tenant_id, asset_id, user_id, role, granted_by) values ($1, $2, $3, 'issuer', $4)`, [
      TENANT.here,
      ASSET.x,
      PERSON.issuer,
      PERSON.owner,
    ]);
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
    const definition = JSON.stringify({
      allowedJurisdictions: ["GB"],
      investorCategories: ["professional"],
      minInvestment: { minor: "1", currency: "GBP" },
      maxInvestment: { minor: "100000000", currency: "GBP" },
    });
    for (const [tenantId, version, label, status, hours] of [
      [TENANT.here, RULESET.professional.version, RULESET.professional.label, "available", 10],
      [TENANT.here, RULESET.unpinned.version, RULESET.unpinned.label, "available", 11],
      [TENANT.here, RULESET.shelved.version, RULESET.shelved.label, "archived", 12],
      // THE SAME VERSION STRING ELSEWHERE, pinned there: a library that read across tenants would say so.
      [TENANT.elsewhere, RULESET.professional.version, "DC4 Pages Elsewhere Rules", "available", 9],
    ] as const) {
      await owner.query(`insert into rulesets (tenant_id, version, definition, status, label, created_at) values ($1, $2, $3::jsonb, $4, $5, $6)`, [
        tenantId,
        version,
        definition,
        status,
        label,
        at(hours),
      ]);
    }
    await owner.query(
      `insert into offerings (id, tenant_id, asset_id, marketplace_id, name, status, price_per_token_minor, currency, tokens_offered, ruleset_version, created_at)
       values ($1, $2, $3, $4, $5, 'live', 150, 'GBP', 1000, $6, $7),
              ($8, $2, $3, $4, $9, 'live', 150, 'GBP', 500, $6, $10),
              ($11, $2, $3, $4, $12, 'draft', 150, 'GBP', 10, null, $13),
              ($14, $2, $15, $4, $16, 'live', 250, 'GBP', 100, $17, $18),
              ($19, $20, $21, $22, $23, 'live', 100, 'GBP', 100, $6, $24)`,
      [
        OFFERING.x, TENANT.here, ASSET.x, VENUE.here.id, OFFERING_NAME.x, RULESET.professional.version, at(2),
        OFFERING.quiet, OFFERING_NAME.quiet, at(3),
        OFFERING.draft, OFFERING_NAME.draft, at(4),
        OFFERING.y, ASSET.y, OFFERING_NAME.y, RULESET.shelved.version, at(5),
        OFFERING.z, TENANT.elsewhere, ASSET.z, VENUE.elsewhere.id, OFFERING_NAME.z, at(1),
      ],
    );
    // THREE INVITATIONS HERE IN THREE STATES — the investor's redeemed, Otto's past its expiry and still stored pending, Nina's current —
    // and one elsewhere, the newest of all, redeemed by the same investor: a list read across tenants would show it first.
    for (const [invitationId, tenantId, venueId, email, expiresAt, invitedBy, status, redeemedAt, createdAt] of [
      [INVITATION.redeemed, TENANT.here, VENUE.here.id, EMAIL.investor, at(200), PERSON.owner, "redeemed", at(1.5), at(1)],
      [INVITATION.expired, TENANT.here, VENUE.here.id, "otto@dc4-pages.invalid", at(2.5), PERSON.admin, "pending", null, at(2)],
      [INVITATION.pending, TENANT.here, VENUE.here.id, "nina@dc4-pages.invalid", new Date(Date.now() + 7 * 86_400_000), PERSON.owner, "pending", null, at(3)],
      [INVITATION.elsewhere, TENANT.elsewhere, VENUE.elsewhere.id, EMAIL.investor, at(300), PERSON.elsewhereOwner, "redeemed", at(4.5), at(4)],
    ] as const) {
      await owner.query(
        `insert into invitations (id, tenant_id, marketplace_id, email, token_hash, expires_at, invited_by, status, redeemed_at, redeemed_by, created_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [invitationId, tenantId, venueId, email, `dc4-pages-${invitationId}`, expiresAt, invitedBy, status, redeemedAt, redeemedAt === null ? null : PERSON.investor, createdAt],
      );
    }
    for (const [participationId, tenantId, venueId, invitationId] of [
      [PARTICIPATION.here, TENANT.here, VENUE.here.id, INVITATION.redeemed],
      [PARTICIPATION.elsewhere, TENANT.elsewhere, VENUE.elsewhere.id, INVITATION.elsewhere],
    ] as const) {
      await owner.query(`insert into participations (id, tenant_id, marketplace_id, user_id, invitation_id) values ($1, $2, $3, $4, $5)`, [
        participationId,
        tenantId,
        venueId,
        PERSON.investor,
        invitationId,
      ]);
    }
    for (const [orderId, tenantId, offeringId, participationId, tokens, hours] of [
      [ORDER.x1, TENANT.here, OFFERING.x, PARTICIPATION.here, 100, 6],
      [ORDER.x2, TENANT.here, OFFERING.x, PARTICIPATION.here, 50, 7],
      [ORDER.y1, TENANT.here, OFFERING.y, PARTICIPATION.here, 7, 8],
      [ORDER.z1, TENANT.elsewhere, OFFERING.z, PARTICIPATION.elsewhere, 3, 9],
    ] as const) {
      await owner.query(
        `insert into orders (id, tenant_id, offering_id, participation_id, tokens, price_per_token_minor, currency, client_ref, created_at)
         values ($1, $2, $3, $4, $5, 150, 'GBP', $6, $7)`,
        [orderId, tenantId, offeringId, participationId, tokens, `dc4-pages-${orderId}`, at(hours)],
      );
    }
  });

  afterAll(async () => {
    try {
      await sweep();
      // Broader than the delete (rule 10): this file's names, in ANY tenant — what a regressed gate would have written elsewhere.
      const { rows } = await owner.query(
        `select (select count(*) from tenants where slug like 'dc4-pages-%' or id::text like 'd4c4ee00-%')::int as tenants,
                (select count(*) from users where email like '%@dc4-pages.invalid' or id::text like 'd4c4ee00-%')::int as users,
                (select count(*) from legal_entities where legal_name like 'DC4 Pages%' or registration_ref like 'DC4P%')::int as entities,
                (select count(*) from assets where name like 'DC4 Pages%')::int as assets,
                (select count(*) from offerings where name like 'DC4 Pages%')::int as offerings,
                (select count(*) from rulesets where version like 'dc4p.%' or label like 'DC4 Pages%')::int as rulesets,
                (select count(*) from marketplaces where slug like 'dc4-pages-%' or name like 'DC4 Pages%')::int as venues,
                (select count(*) from invitations where email like '%@dc4-pages.invalid')::int as invitations`,
      );
      expect(rows, "this file leaves nothing behind").toEqual([
        { tenants: 0, users: 0, entities: 0, assets: 0, offerings: 0, rulesets: 0, venues: 0, invitations: 0 },
      ]);
    } finally {
      await owner.end();
    }
  });

  describe("/o/[slug]/entities — the legal entities list", () => {
    const list = (person: Person | null, slug: string = SLUG.here, query: Query = {}) => open("entities/page", person, { slug }, query);

    it("sends a visitor with no session to sign in", async () => {
      await expect(list(null)).rejects.toThrow("NEXT_REDIRECT /sign-in");
    });

    it("lists the operator's entities by name — each a link to its page, its kind, jurisdiction and registration, its asset count and its verification as a plain label — with New legal entity in the head and no form on the page", async () => {
      for (const person of ["owner", "admin"] as const) {
        const html = await list(person);
        const said = words(html);
        expect(html, person).toMatch(new RegExp(`<h1[^>]*>${ISSUER_WORDS.legalEntities}</h1>`));
        expect(html, person).not.toContain("Breadcrumb");
        // BY NAME: Empty Holdings before Issuer.
        expect(said.indexOf(ENTITY_NAME.empty), person).toBeLessThan(said.indexOf(ENTITY_NAME.here));
        expect(anchors(html), person).toEqual(
          expect.arrayContaining([
            [path("entities/new"), ISSUER_WORDS.newEntity],
            [path(`entities/${ENTITY.empty}`), ENTITY_NAME.empty],
            [path(`entities/${ENTITY.here}`), ENTITY_NAME.here],
          ]),
        );
        expect(said, person).toEqual(expect.arrayContaining(["company", "GB · DC4P0001", `${ISSUER_WORDS.assets} · 2`, "fund", "IE · DC4P0002", `${ISSUER_WORDS.assets} · 0`, "unverified"]));
        // THE VERIFICATION IS THE ONE PILL (desk chore 5) — the stored word as `entityStatus` shows it.
        expect(html.split(pill("unverified")).length - 1, person).toBe(2);
        expect(actionForms(html), person).toEqual([]);
        expect(html, person).not.toContain(ENTITY_NAME.elsewhere);
      }
    });

    it("refuses a member, a seat holder, another operator's owner and a stranger in the owner-or-admin sentence — as a slug that is nobody's", async () => {
      for (const person of REFUSED) await expect(list(person), person).rejects.toThrow("NEXT_NOT_FOUND");
      await expect(list("owner", SLUG.nowhere)).rejects.toThrow("NEXT_NOT_FOUND");
      expect(await refusal("entities/not-found")).toEqual([OWNER_OR_ADMIN_ONLY]);
    });
  });

  describe("/o/[slug]/entities/[entityId] — an entity's page", () => {
    const entity = (person: Person | null, entityId: string, slug: string = SLUG.here) => open("entities/[entityId]/page", person, { slug, entityId });

    it("is headed by the legal name with Legal entities as its crumb, its facts beneath and New asset in its head; its assets as cards — the Desk's card line, and three counts each a link to the asset's tab", async () => {
      const html = await entity("owner", ENTITY.here);
      const said = words(html);
      expect(crumbOf(html)).toEqual([[path("entities"), ISSUER_WORDS.legalEntities]]);
      // THE HEAD'S ORDER (`PageHeader`): the crumb, the heading, the actions, then the facts — kind · jurisdiction · registration · status (the brief §2).
      expect(said.slice(0, 4)).toEqual([ISSUER_WORDS.legalEntities, ENTITY_NAME.here, ISSUER_WORDS.newAsset, "company · GB · DC4P0001 · unverified"]);
      expect(html).toMatch(new RegExp(`<h1[^>]*>${ENTITY_NAME.here}</h1>`));
      expect(anchors(html)).toContainEqual([path(`entities/${ENTITY.here}/assets/new`), ISSUER_WORDS.newAsset]);

      // THE CARDS, BY NAME, each the Desk's own line (rule 9 — read from its home, never retyped).
      const card = (assetId: string, name: string, supply: string, instrument: string) =>
        cardLine({ assetId, name, issuerOfRecord: ENTITY_NAME.here, instrument, supply, chain: null, roles: [] });
      expect(said).toEqual(
        expect.arrayContaining([ASSET_NAME.x, card(ASSET.x, ASSET_NAME.x, "5,000", "ordinary shares"), ASSET_NAME.y, card(ASSET.y, ASSET_NAME.y, "1,000", "loan notes")]),
      );
      // X: three offerings (two live, one draft), two orders, nothing awaiting; Y: one, one, none.
      expect(anchors(html)).toEqual(
        expect.arrayContaining([
          [path(`assets/${ASSET.x}`), ASSET_NAME.x],
          [path(`assets/${ASSET.x}?tab=offerings`), `${TAB.offerings} · 3`],
          [path(`assets/${ASSET.x}?tab=orders`), `${TAB.orders} · 2`],
          [path(`assets/${ASSET.x}?tab=settlements`), `${ISSUER_WORDS.settlementsAwaiting} · 0`],
          [path(`assets/${ASSET.y}`), ASSET_NAME.y],
          [path(`assets/${ASSET.y}?tab=offerings`), `${TAB.offerings} · 1`],
          [path(`assets/${ASSET.y}?tab=orders`), `${TAB.orders} · 1`],
          [path(`assets/${ASSET.y}?tab=settlements`), `${ISSUER_WORDS.settlementsAwaiting} · 0`],
        ]),
      );
      expect(html).not.toContain(ASSET_NAME.z);
      expect(actionForms(html)).toEqual([]);
    });

    it("says an entity with no assets has none", async () => {
      const said = words(await entity("admin", ENTITY.empty));
      expect(said).toContain(ENTITY_NAME.empty);
      expect(said).toContain(ISSUER_WORDS.noAssets);
    });

    it("refuses another operator's entity, an id that is nobody's and an id that is not one — and every reader the list refuses", async () => {
      for (const missing of [ENTITY.elsewhere, id("0003", "ee"), "not-an-id"]) {
        await expect(entity("owner", missing), missing).rejects.toThrow("NEXT_NOT_FOUND");
      }
      for (const person of REFUSED) await expect(entity(person, ENTITY.here), person).rejects.toThrow("NEXT_NOT_FOUND");
      expect(await refusal("entities/[entityId]/not-found")).toEqual([OWNER_OR_ADMIN_ONLY]);
    });
  });

  describe("/o/[slug]/entities/new — a legal entity's form page, and its action", () => {
    const form = (person: Person | null, query: Query = {}, slug: string = SLUG.here) => open("entities/new/page", person, { slug }, query);
    const action = async () => (await moved<{ recordEntity: Action }>("entities/new/actions")).recordEntity;
    const entity = (legalName: string, registrationRef: string, jurisdiction = "GB") => ({ legalName, entityKind: "company", jurisdiction, registrationRef });

    it("draws the form beneath its crumb — the operator hidden, four fields, Record legal entity, and Cancel back to the list", async () => {
      const html = await form("owner");
      expect(crumbOf(html)).toEqual([[path("entities"), ISSUER_WORDS.legalEntities]]);
      expect(html).toMatch(new RegExp(`<h1[^>]*>${ISSUER_WORDS.newEntity}</h1>`));
      const [only, ...rest] = actionForms(html);
      expect(rest).toEqual([]);
      expect(hidden(only as string)).toEqual({ slug: SLUG.here });
      for (const field of ["legalName", "entityKind", "jurisdiction", "registrationRef"]) expect(only, field).toMatch(new RegExp(`name="${field}"`));
      expect(anchors(html)).toContainEqual([path("entities"), ISSUER_WORDS.cancel]);
      for (const person of REFUSED) await expect(form(person), person).rejects.toThrow("NEXT_NOT_FOUND");
      expect(await refusal("entities/new/not-found")).toEqual([OWNER_OR_ADMIN_ONLY]);
    });

    it("records the entity under the operator the form names and lands on the list with its banner; the same again is a success that changed nothing", async () => {
      const recordEntity = await action();
      expect(await post("owner", recordEntity, { slug: SLUG.here, ...entity("DC4 Pages Forms Ltd", "DC4PF001") })).toBe(path("entities?msg=entity_created"));
      expect(await rowsNamed("legal_entities", "legal_name", "DC4 Pages Forms Ltd")).toEqual([TENANT.here]);
      expect(await post("admin", recordEntity, { slug: SLUG.here, ...entity("DC4 Pages Forms Ltd", "DC4PF001") })).toBe(path("entities?msg=entity_exists"));
      expect(words(await open("entities/page", "owner", { slug: SLUG.here }, { msg: "entity_created" }))).toContain(banner("entity_created"));
    });

    it("sends a refusal back to the FORM page with its banner — a conflicting registration, a jurisdiction that is not one", async () => {
      const recordEntity = await action();
      expect(await post("owner", recordEntity, { slug: SLUG.here, ...entity("DC4 Pages Imposter Ltd", "DC4P0001") })).toBe(path("entities/new?msg=entity_conflict"));
      expect(await post("owner", recordEntity, { slug: SLUG.here, ...entity("DC4 Pages Nowhere Ltd", "DC4PF002", "G1") })).toBe(path("entities/new?msg=entity_invalid"));
      expect(await rowsNamed("legal_entities", "legal_name", "DC4 Pages Imposter Ltd")).toEqual([]);
      expect(words(await form("owner", { msg: "entity_conflict" }))).toContain(banner("entity_conflict"));
    });

    it("refuses a forged operator, a member and a seat holder — sent to that operator's form page, whose own gate answers — and writes nothing anywhere (the issuance page's (g), moved)", async () => {
      const recordEntity = await action();
      expect(await post("owner", recordEntity, { slug: SLUG.elsewhere, ...entity("DC4 Pages Forged Ltd", "DC4PF003") })).toBe(
        path("entities/new?msg=no_tenant", SLUG.elsewhere),
      );
      for (const [person, ref] of [
        ["member", "DC4PF004"],
        ["issuer", "DC4PF005"],
      ] as const) {
        expect(await post(person, recordEntity, { slug: SLUG.here, ...entity(`DC4 Pages Member Ltd ${ref}`, ref) }), person).toBe(path("entities/new?msg=no_tenant"));
        expect(await rowsNamed("legal_entities", "legal_name", `DC4 Pages Member Ltd ${ref}`), person).toEqual([]);
      }
      expect(await rowsNamed("legal_entities", "legal_name", "DC4 Pages Forged Ltd")).toEqual([]);
      expect(words(await form("owner", { msg: "no_tenant" }))).toContain(banner("no_tenant"));
    });
  });

  describe("/o/[slug]/entities/[entityId]/assets/new — an asset's form page, its issuer fixed by the address", () => {
    const form = (person: Person | null, entityId: string, query: Query = {}) => open("entities/[entityId]/assets/new/page", person, { slug: SLUG.here, entityId }, query);
    const action = async () => (await moved<{ recordAsset: Action }>("entities/[entityId]/assets/new/actions")).recordAsset;
    const fields = (legalEntityId: string, name: string, totalSupply = "250") => ({ slug: SLUG.here, legalEntityId, name, instrumentType: "equity_share", totalSupply });

    it("names the issuer as text and carries it hidden — no picker, no code, no decimals — beneath Legal entities › the entity, with Cancel back to the entity", async () => {
      const html = await form("owner", ENTITY.here);
      expect(crumbOf(html)).toEqual([
        [path("entities"), ISSUER_WORDS.legalEntities],
        [path(`entities/${ENTITY.here}`), ENTITY_NAME.here],
      ]);
      expect(html).toMatch(new RegExp(`<h1[^>]*>${ISSUER_WORDS.newAsset}</h1>`));
      expect(words(html)).toContain(`${ISSUER_WORDS.issuedBy} ${ENTITY_NAME.here}`);
      const [only] = actionForms(html);
      expect(hidden(only as string)).toEqual({ slug: SLUG.here, legalEntityId: ENTITY.here });
      expect(only).not.toMatch(/<select[^>]*name="legalEntityId"/);
      for (const absent of ["code", "decimals"]) expect(only, absent).not.toMatch(new RegExp(`name="${absent}"`));
      expect(anchors(html)).toContainEqual([path(`entities/${ENTITY.here}`), ISSUER_WORDS.cancel]);
      await expect(form("owner", ENTITY.elsewhere)).rejects.toThrow("NEXT_NOT_FOUND");
      for (const person of REFUSED) await expect(form(person, ENTITY.here), person).rejects.toThrow("NEXT_NOT_FOUND");
      expect(await refusal("entities/[entityId]/assets/new/not-found")).toEqual([OWNER_OR_ADMIN_ONLY]);
    });

    it("records the asset under the entity and lands on the entity's page with its banner; a supply that is not one goes back to the form", async () => {
      const recordAsset = await action();
      expect(await post("owner", recordAsset, fields(ENTITY.here, "DC4 Pages New Shares"))).toBe(path(`entities/${ENTITY.here}?msg=asset_created`));
      expect(await rowsNamed("assets", "name", "DC4 Pages New Shares")).toEqual([TENANT.here]);
      expect(await post("owner", recordAsset, fields(ENTITY.here, "DC4 Pages Bad Supply", "0"))).toBe(path(`entities/${ENTITY.here}/assets/new?msg=asset_invalid`));
      expect(words(await open("entities/[entityId]/page", "owner", { slug: SLUG.here, entityId: ENTITY.here }, { msg: "asset_created" }))).toContain(
        banner("asset_created"),
      );
    });

    it("refuses an entity that is not this desk's — the other operator's — as asset_unknown_entity, on the list, writing nothing", async () => {
      const recordAsset = await action();
      expect(await post("owner", recordAsset, fields(ENTITY.elsewhere, "DC4 Pages Smuggled Shares"))).toBe(path("entities?msg=asset_unknown_entity"));
      expect(await rowsNamed("assets", "name", "DC4 Pages Smuggled Shares")).toEqual([]);
    });
  });

  describe("/o/[slug]/assets/[assetId]/offerings/new — an offering's form page, its asset fixed by the address", () => {
    const form = (person: Person | null, assetId: string, query: Query = {}) => open("assets/[assetId]/offerings/new/page", person, { slug: SLUG.here, assetId }, query);
    const action = async () => (await moved<{ draftOffering: Action }>("assets/[assetId]/offerings/new/actions")).draftOffering;
    const fields = (assetId: string, name: string, marketplaceId = VENUE.here.id, tokensOffered = "10") => ({
      slug: SLUG.here,
      assetId,
      marketplaceId,
      name,
      pricePerToken: "1.50",
      tokensOffered,
    });

    it("names the asset as text and carries it hidden beneath Legal entities › the entity › the asset; the marketplace a choice; Cancel back to the Offerings tab; the owner's or an admin's", async () => {
      const html = await form("admin", ASSET.x);
      expect(crumbOf(html)).toEqual([
        [path("entities"), ISSUER_WORDS.legalEntities],
        [path(`entities/${ENTITY.here}`), ENTITY_NAME.here],
        [path(`assets/${ASSET.x}`), ASSET_NAME.x],
      ]);
      expect(html).toMatch(new RegExp(`<h1[^>]*>${ISSUER_WORDS.newOffering}</h1>`));
      const [only] = actionForms(html);
      expect(hidden(only as string)).toEqual({ slug: SLUG.here, assetId: ASSET.x });
      expect(only).not.toMatch(/<select[^>]*name="assetId"/);
      expect(only).toMatch(/<select[^>]*name="marketplaceId"/);
      // THE FIELDS OPEN EMPTY (desk chore 6, §6.8; addendum 1, A8): no name, no price pre-filled — a default renders as `value=`.
      expect(only).toMatch(/<input(?=[^>]*\bname="name")(?![^>]*\bvalue=)[^>]*>/);
      expect(only).toMatch(/<input(?=[^>]*\bname="pricePerToken")(?![^>]*\bvalue=)[^>]*>/);
      expect(anchors(html)).toContainEqual([path(`assets/${ASSET.x}?tab=offerings`), ISSUER_WORDS.cancel]);
      // W4 (ruling 6.5): THE ISSUER SEAT'S OWN WRITE — the form page admits it on its own asset, its crumb the asset alone
      // (the seat's way in is the menu's; `offeringTrail`'s precedent); on another asset, the one refusal. The rest as before.
      const seat = await form("issuer", ASSET.x);
      expect(crumbOf(seat)).toEqual([[path(`assets/${ASSET.x}`), ASSET_NAME.x]]);
      expect(hidden(actionForms(seat)[0] as string)).toEqual({ slug: SLUG.here, assetId: ASSET.x });
      await expect(form("issuer", ASSET.y)).rejects.toThrow("NEXT_NOT_FOUND");
      for (const person of REFUSED.filter((p) => p !== "issuer")) await expect(form(person, ASSET.x), person).rejects.toThrow("NEXT_NOT_FOUND");
      await expect(form("owner", ASSET.z)).rejects.toThrow("NEXT_NOT_FOUND");
      expect(await refusal("assets/[assetId]/offerings/new/not-found")).toEqual([OWNER_OR_ADMIN_ONLY]);
    });

    it("drafts the offering on the asset and lands on its Offerings tab with the banner; a refusal goes back to the form", async () => {
      const draftOffering = await action();
      expect(await post("owner", draftOffering, fields(ASSET.y, "DC4 Pages Y Second"))).toBe(path(`assets/${ASSET.y}?tab=offerings&msg=offering_created`));
      expect(await rowsNamed("offerings", "name", "DC4 Pages Y Second")).toEqual([TENANT.here]);
      expect(await post("owner", draftOffering, fields(ASSET.y, "DC4 Pages Y Zero", VENUE.here.id, "0"))).toBe(path(`assets/${ASSET.y}/offerings/new?msg=offering_invalid`));
      expect(await post("owner", draftOffering, fields(ASSET.y, "DC4 Pages Y Abroad", VENUE.elsewhere.id))).toBe(
        path(`assets/${ASSET.y}/offerings/new?msg=offering_unknown_marketplace`),
      );
      expect(await rowsNamed("offerings", "name", "DC4 Pages Y Abroad")).toEqual([]);
      expect(words(await form("owner", ASSET.y, { msg: "offering_unknown_marketplace" }))).toContain(banner("offering_unknown_marketplace"));
      // W4 (ruling 6.5; addendum 1, B): THE ISSUER SEAT DRAFTS ON ITS OWN ASSET — no membership, its seat the standing —
      // and lands where the owner lands; on another asset it is answered on that form's page, whose gate then refuses it.
      expect(await post("issuer", draftOffering, fields(ASSET.x, "DC4 Pages X By The Seat"))).toBe(path(`assets/${ASSET.x}?tab=offerings&msg=offering_created`));
      expect(await rowsNamed("offerings", "name", "DC4 Pages X By The Seat")).toEqual([TENANT.here]);
      expect(await post("issuer", draftOffering, fields(ASSET.y, "DC4 Pages Y By The Seat"))).toBe(path(`assets/${ASSET.y}/offerings/new?msg=no_tenant`));
      expect(await rowsNamed("offerings", "name", "DC4 Pages Y By The Seat")).toEqual([]);
    });

    it("refuses an asset that is not this desk's — the other operator's — as offering_unknown_asset, on the entities list, writing nothing: its own form page would only say the page is not here", async () => {
      const draftOffering = await action();
      expect(await post("owner", draftOffering, fields(ASSET.z, "DC4 Pages Smuggled Tranche"))).toBe(path("entities?msg=offering_unknown_asset"));
      expect(await rowsNamed("offerings", "name", "DC4 Pages Smuggled Tranche")).toEqual([]);
      expect(words(await open("entities/page", "owner", { slug: SLUG.here }, { msg: "offering_unknown_asset" }))).toContain(banner("offering_unknown_asset"));
    });
  });

  describe("/o/[slug]/rulesets — the ruleset library, with pinned by", () => {
    const library = (person: Person | null, query: Query = {}) => open("rulesets/page", person, { slug: SLUG.here }, query);
    /** One version's entry: the `<li id="<version>">` and everything in it. */
    const entry = (html: string, version: string) => {
      const start = html.indexOf(`id="${version}"`);
      expect(start, `the entry for ${version}`).toBeGreaterThanOrEqual(0);
      return html.slice(start, html.indexOf("</li>", html.indexOf(`id="${version}"`)) + "</li>".length);
    };

    it("lists every version — each an anchor the asset's Overview can point at — with its status, label, definition and acts, and Compile a ruleset in the head", async () => {
      const html = await library("owner");
      expect(html).toMatch(new RegExp(`<h1[^>]*>${ISSUER_WORDS.rulesets}</h1>`));
      expect(anchors(html)).toContainEqual([path("rulesets/new"), ISSUER_WORDS.compileRuleset]);
      for (const version of Object.values(RULESET).map((ruleset) => ruleset.version)) expect(html, version).toMatch(new RegExp(`<li[^>]*id="${version}"`));
      expect(words(entry(html, RULESET.professional.version))).toEqual(expect.arrayContaining([RULESET.professional.label, RULESET.professional.version]));
      expect(words(entry(html, RULESET.unpinned.version))).toContain(ISSUER_WORDS.unlabelled);
      // THE STATUS IS THE ONE PILL, LOWER-CASE AS STORED (desk chore 5, §6.2) — *available* and *archived* alike, the word carrying the meaning.
      expect(entry(html, RULESET.professional.version)).toContain(pill("available"));
      expect(entry(html, RULESET.shelved.version)).toContain(pill("archived"));
      // ARCHIVE ON AN AVAILABLE VERSION, UNARCHIVE ON A SHELVED ONE — the operator and the version hidden.
      const forms = actionForms(html);
      expect(forms.map(hidden)).toEqual(
        expect.arrayContaining([
          { slug: SLUG.here, version: RULESET.professional.version },
          { slug: SLUG.here, version: RULESET.shelved.version },
        ]),
      );
      expect(html).not.toContain("DC4 Pages Elsewhere Rules");
    });

    it("says who uses each version — its live offerings, each named with its asset and a link to it beneath the asset — or that nothing pins it; an archived version still pinned says so too", async () => {
      const html = await library("admin");
      const professional = entry(html, RULESET.professional.version);
      expect(words(professional)).toContain(ISSUER_WORDS.pinnedBy);
      expect(anchors(professional)).toEqual([
        [path(`assets/${ASSET.x}/offerings/${OFFERING.x}`), `${OFFERING_NAME.x} · ${ASSET_NAME.x}`],
        [path(`assets/${ASSET.x}/offerings/${OFFERING.quiet}`), `${OFFERING_NAME.quiet} · ${ASSET_NAME.x}`],
      ]);
      // THE DRAFT pins nothing; ANOTHER OPERATOR's tranche at the same version string is not this library's.
      expect(professional).not.toContain(OFFERING_NAME.draft);
      expect(professional).not.toContain(OFFERING_NAME.z);
      expect(words(entry(html, RULESET.unpinned.version))).toContain(ISSUER_WORDS.notYetPinned);
      expect(anchors(entry(html, RULESET.shelved.version))).toEqual([[path(`assets/${ASSET.y}/offerings/${OFFERING.y}`), `${OFFERING_NAME.y} · ${ASSET_NAME.y}`]]);
    });

    it("archives and unarchives through its acts, landing back on the library with the banner", async () => {
      const { archiveVersion, unarchiveVersion } = await moved<{ archiveVersion: Action; unarchiveVersion: Action }>("rulesets/actions");
      expect(await post("owner", archiveVersion, { slug: SLUG.here, version: RULESET.unpinned.version })).toBe(path("rulesets?msg=ruleset_archived"));
      expect(await post("owner", unarchiveVersion, { slug: SLUG.here, version: RULESET.unpinned.version })).toBe(path("rulesets?msg=ruleset_unarchived"));
      expect(await post("member", archiveVersion, { slug: SLUG.here, version: RULESET.unpinned.version })).toBe(path("rulesets?msg=no_tenant"));
      expect(words(await library("owner", { msg: "ruleset_archived" }))).toContain(banner("ruleset_archived"));
    });

    it("refuses everyone but the owner or an admin", async () => {
      for (const person of REFUSED) await expect(library(person), person).rejects.toThrow("NEXT_NOT_FOUND");
      expect(await refusal("rulesets/not-found")).toEqual([OWNER_OR_ADMIN_ONLY]);
    });
  });

  describe("/o/[slug]/rulesets/new — the compiler's form page", () => {
    const form = (person: Person | null, query: Query = {}) => open("rulesets/new/page", person, { slug: SLUG.here }, query);
    const action = async () => (await moved<{ compileVersion: Action }>("rulesets/new/actions")).compileVersion;
    const choices = (label: string, jurisdictions: string[]) => ({
      slug: SLUG.here,
      label,
      allowedJurisdictions: jurisdictions,
      investorCategories: ["professional"],
      minInvestment: "500.00",
      maxInvestment: "100000.00",
    });

    it("draws the form beneath Rulesets, with Cancel back to the library", async () => {
      const html = await form("owner");
      expect(crumbOf(html)).toEqual([[path("rulesets"), ISSUER_WORDS.rulesets]]);
      expect(html).toMatch(new RegExp(`<h1[^>]*>${ISSUER_WORDS.compileRuleset}</h1>`));
      expect(hidden(actionForms(html)[0] as string)).toEqual({ slug: SLUG.here });
      expect(anchors(html)).toContainEqual([path("rulesets"), ISSUER_WORDS.cancel]);
      for (const person of REFUSED) await expect(form(person), person).rejects.toThrow("NEXT_NOT_FOUND");
      expect(await refusal("rulesets/new/not-found")).toEqual([OWNER_OR_ADMIN_ONLY]);
    });

    it("compiles a version into the library and lands there; the same choices again find it; a choice that is not one goes back to the form", async () => {
      const compileVersion = await action();
      expect(await post("owner", compileVersion, choices("DC4 Pages Irish", ["IE"]))).toBe(path("rulesets?msg=ruleset_compiled"));
      expect(await post("owner", compileVersion, choices("DC4 Pages Irish again", ["IE"]))).toBe(path("rulesets?msg=ruleset_exists"));
      expect(await post("owner", compileVersion, choices("DC4 Pages Nowhere", []))).toBe(path("rulesets/new?msg=ruleset_invalid"));
      expect(words(await form("owner", { msg: "ruleset_invalid" }))).toContain(banner("ruleset_invalid"));
    });
  });

  describe("/o/[slug]/marketplaces/new — the marketplace's form page", () => {
    const form = (person: Person | null, query: Query = {}) => open("marketplaces/new/page", person, { slug: SLUG.here }, query);
    const action = async () => (await moved<{ createVenue: Action }>("marketplaces/new/actions")).createVenue;
    const venue = (slug: string) => ({ slug: SLUG.here, name: "DC4 Pages Second Market", venue: slug, logoUrl: "https://cdn.example.com/logo.svg", primaryColor: "#0b6e4f" });

    it("draws the form beneath Marketplaces — the venue's address in its own field, the operator once, in the hidden one — with Cancel back to the list", async () => {
      const html = await form("owner");
      expect(crumbOf(html)).toEqual([[path("marketplaces"), ISSUER_WORDS.marketplaces]]);
      expect(html).toMatch(new RegExp(`<h1[^>]*>${ISSUER_WORDS.newMarketplace}</h1>`));
      const [only] = actionForms(html);
      expect(hidden(only as string)).toEqual({ slug: SLUG.here });
      expect(only).toMatch(/<input[^>]*name="venue"/);
      expect((only as string).match(/name="slug"/g) ?? []).toHaveLength(1);
      expect(anchors(html)).toContainEqual([path("marketplaces"), ISSUER_WORDS.cancel]);
      for (const person of REFUSED) await expect(form(person), person).rejects.toThrow("NEXT_NOT_FOUND");
    });

    it("creates the venue and lands on the list with ?created=1, said there; an address another operator holds goes back to the form with ?error=slug_taken, said there", async () => {
      const createVenue = await action();
      expect(await post("owner", createVenue, venue("dc4-pages-second"))).toBe(path("marketplaces?created=1"));
      expect(await rowsNamed("marketplaces", "slug", "dc4-pages-second")).toEqual([TENANT.here]);
      expect(words(await open("marketplaces/page", "owner", { slug: SLUG.here }, { created: "1" }))).toContain(ISSUER_WORDS.marketplaceCreated);
      expect(await post("owner", createVenue, venue(VENUE.elsewhere.slug))).toBe(path("marketplaces/new?error=slug_taken"));
      expect(await rowsNamed("marketplaces", "name", "DC4 Pages Second Market")).toEqual([TENANT.here]);
      // THE FORM PAGE SAYS ITS OWN ANSWERS — the list says none of them now.
      expect(words(await form("owner", { error: "slug_taken" }))).toContain(MARKETPLACE_ERRORS.slug_taken);
      expect(words(await open("marketplaces/page", "owner", { slug: SLUG.here }, { error: "slug_taken" }))).not.toContain(MARKETPLACE_ERRORS.slug_taken);
    });
  });

  describe("/o/[slug]/invitations — the investor invitations, listed, with the issued link's mask", () => {
    const list = (person: Person | null, slug: string = SLUG.here, query: Query = {}) => open("invitations/page", person, { slug }, query);
    /** A link as the invitation's action mints one: to a venue, with a token of the mint's shape. */
    const linkTo = (venueSlug: string) => `/m/${venueSlug}/join?invite=${"r26".padEnd(43, "Q")}`;
    const shows = (html: string, link: string) => html.includes(maskIssuedInviteLink(link, authEnv().AUTH_URL)) && html.includes(`href="${INVITE_LINK_ROUTE}"`);

    it("lists the operator's invitations newest first, each its venue, its address and what became of it — expired read against the clock, never stored — with New invitation in the head", async () => {
      const html = await list("owner");
      expect(html).toMatch(new RegExp(`<h1[^>]*>${ISSUER_WORDS.invitations}</h1>`));
      expect(anchors(html)).toContainEqual([path("invitations/new"), ISSUER_WORDS.newInvitation]);
      // IN THE SEAT INVITATIONS' WORDS (`SEAT_WORDS`' pending, expired, invited by, expires in): who invited and when — the body's clock (desk chore 5) — then how long a pending one has left.
      expect(words(html).filter((line) => line.startsWith(`${VENUE.here.name} · `))).toEqual([
        `${VENUE.here.name} · nina@dc4-pages.invalid · ${SEAT_WORDS.pending} · ${SEAT_WORDS.invitedBy} Olga O. · ${clock(at(3))} · ${SEAT_WORDS.expiresIn} 7 days`,
        `${VENUE.here.name} · otto@dc4-pages.invalid · ${SEAT_WORDS.expired} · ${SEAT_WORDS.invitedBy} ${EMAIL.admin} · ${clock(at(2))}`,
        `${VENUE.here.name} · ${EMAIL.investor} · ${ISSUER_WORDS.redeemedBy} Ivan I. · ${clock(at(1.5))}`,
      ]);
      expect(html).not.toContain(VENUE.elsewhere.name);
      expect(actionForms(html)).toEqual([]);
      for (const person of REFUSED) await expect(list(person), person).rejects.toThrow("NEXT_NOT_FOUND");
      expect(await refusal("invitations/not-found")).toEqual([OWNER_OR_ADMIN_ONLY]);
    });

    it("shows the mask and the copy control where the link's venue is this operator's — and nothing on another operator's page in the same browser, the cookie left alone (R-26, moved)", async () => {
      const ours = linkTo(VENUE.here.slug);
      try {
        who.jar.set("fiamora_invite_link", ours);
        const mine = await list("owner");
        expect(shows(mine, ours), "on the operator whose venue it names").toBe(true);
        expect(mine).not.toContain(ours);
        const theirs = await list("elsewhereOwner", SLUG.elsewhere);
        expect(shows(theirs, ours), "on another operator's page").toBe(false);
        expect(theirs).not.toContain(`href="${INVITE_LINK_ROUTE}"`);
        expect(who.jar.get("fiamora_invite_link")).toBe(ours);
        // THE POSITIVE CONTROL: the other operator's page does show a link to ITS venue.
        const elsewhere = linkTo(VENUE.elsewhere.slug);
        who.jar.set("fiamora_invite_link", elsewhere);
        expect(shows(await list("elsewhereOwner", SLUG.elsewhere), elsewhere)).toBe(true);
        expect(shows(await list("owner"), elsewhere)).toBe(false);
      } finally {
        who.jar.clear();
      }
    });
  });

  describe("/o/[slug]/invitations/new — the invitation's form page, and its action", () => {
    const form = (person: Person | null, query: Query = {}) => open("invitations/new/page", person, { slug: SLUG.here }, query);
    const action = async () => (await moved<{ inviteInvestor: Action }>("invitations/new/actions")).inviteInvestor;

    it("draws the two fields beneath Invitations, the operator hidden, with Cancel back to the list", async () => {
      const html = await form("owner");
      expect(crumbOf(html)).toEqual([[path("invitations"), ISSUER_WORDS.invitations]]);
      expect(html).toMatch(new RegExp(`<h1[^>]*>${ISSUER_WORDS.newInvitation}</h1>`));
      const [only] = actionForms(html);
      expect(hidden(only as string)).toEqual({ slug: SLUG.here });
      expect(only).toMatch(/name="email"/);
      expect(only).toMatch(/<select[^>]*name="marketplaceId"/);
      expect(anchors(html)).toContainEqual([path("invitations"), ISSUER_WORDS.cancel]);
      for (const person of REFUSED) await expect(form(person), person).rejects.toThrow("NEXT_NOT_FOUND");
      expect(await refusal("invitations/new/not-found")).toEqual([OWNER_OR_ADMIN_ONLY]);
    });

    it("mints the invitation, sets the link's cookie and lands on the list — which then shows the mask; a venue that is not this operator's goes back to the form", async () => {
      const inviteInvestor = await action();
      try {
        expect(await post("owner", inviteInvestor, { slug: SLUG.here, email: "nova@dc4-pages.invalid", marketplaceId: VENUE.here.id })).toBe(
          path("invitations?msg=invite_created"),
        );
        const minted = who.jar.get("fiamora_invite_link");
        expect(minted, "the link's cookie").toMatch(new RegExp(`^/m/${VENUE.here.slug}/join\\?invite=`));
        const listed = await open("invitations/page", "owner", { slug: SLUG.here }, { msg: "invite_created" });
        expect(listed).toContain(maskIssuedInviteLink(minted as string, authEnv().AUTH_URL));
        expect(words(listed)).toContain(banner("invite_created"));
        expect(await post("owner", inviteInvestor, { slug: SLUG.here, email: "nemo@dc4-pages.invalid", marketplaceId: VENUE.elsewhere.id })).toBe(
          path("invitations/new?msg=invite_unknown_marketplace"),
        );
      } finally {
        who.jar.clear();
      }
    });
  });

  // LAST — its success publishes X's draft, which the library's *pinned by* above reads as pinning nothing.
  // UNDER THE GATE ONLY (desk chore 10): X is given its complete chain half, so the page draws the form and the act
  // answers each refusal for its own reason — the shelf, the requirement, the address — and not for the asset's.
  describe.runIf(UNDER_GATE)("/o/[slug]/assets/[assetId]/offerings/[offeringId]/publish — a draft's publish form, a page of its own (desk chore 5) — under the gate only: X stands on chain, its id planted under the gate (desk chore 10)", () => {
    beforeAll(async () => {
      await plantChainHalf(owner, { tenantId: TENANT.here, assetId: ASSET.x, onChainAssetId: ON_CHAIN_SPANS.treePages.from });
    });
    afterAll(async () => {
      await owner.query(`delete from chain_assets where asset_id = $1`, [ASSET.x]);
    });

    const page = (person: Person | null, assetId: string, offeringId: string, query: Query = {}) =>
      open("assets/[assetId]/offerings/[offeringId]/publish/page", person, { slug: SLUG.here, assetId, offeringId }, query);
    const action = async () => (await moved<{ publishDraft: Action }>("assets/[assetId]/actions")).publishDraft;
    /** The draft's publish page, and the Offerings tab the act answers on. */
    const publishPage = (query = "") => path(`assets/${ASSET.x}/offerings/${OFFERING.draft}/publish${query}`);
    const offeringsTab = (assetId: string, msg: string) => path(`assets/${assetId}?tab=offerings&msg=${msg}`);
    const fields = (over: Record<string, string> = {}) => ({
      slug: SLUG.here,
      assetId: ASSET.x,
      offeringId: OFFERING.draft,
      rulesetVersion: RULESET.professional.version,
      mediatorRequired: "false",
      mediatorRequirementReason: "DC4 Pages: this offering's regime asks for no review of a subscription",
      ...over,
    });

    it("draws the form for the owner and an admin beneath Legal entities › the entity › the asset, headed Publish ⟨the draft⟩ — the operator, the offering and the asset hidden; the shelf's available versions only; the requirement's two choices and its reason; Publish; Cancel back to the Offerings tab", async () => {
      for (const person of ["owner", "admin"] as const) {
        const html = await page(person, ASSET.x, OFFERING.draft);
        expect(crumbOf(html), person).toEqual([
          [path("entities"), ISSUER_WORDS.legalEntities],
          [path(`entities/${ENTITY.here}`), ENTITY_NAME.here],
          [path(`assets/${ASSET.x}`), ASSET_NAME.x],
        ]);
        expect(html, person).toMatch(new RegExp(`<h1[^>]*>Publish ${OFFERING_NAME.draft}</h1>`));
        expect(html.match(/<h1\b/g), person).toHaveLength(1);
        const [only, ...rest] = actionForms(html);
        expect(rest, person).toEqual([]);
        expect(hidden(only as string), person).toEqual({ slug: SLUG.here, offeringId: OFFERING.draft, assetId: ASSET.x });
        // THE SHELF: the available versions, read from the database at this test's state — the compiler's block above adds one —
        // and never the archived one (ADR-0016).
        const { rows: shelf } = await owner.query<{ version: string }>(`select version from rulesets where tenant_id = $1 and status = 'available'`, [
          TENANT.here,
        ]);
        const offered = [...(only as string).matchAll(/<option[^>]*value="([^"]+)"/g)].map((m) => m[1]).sort();
        expect(offered, person).toEqual(shelf.map((row) => row.version).sort());
        expect(offered, person).toEqual(expect.arrayContaining([RULESET.professional.version, RULESET.unpinned.version]));
        expect(offered, person).not.toContain(RULESET.shelved.version);
        expect(only, person).toMatch(/<input[^>]*type="radio"[^>]*name="mediatorRequired"[^>]*value="true"/);
        expect(only, person).toMatch(/<input[^>]*type="radio"[^>]*name="mediatorRequired"[^>]*value="false"/);
        // THE REASON, BOUNDED — asked of its own tag, whatever the order React writes its attributes in.
        const reason = (only as string).match(/<input\b[^>]*name="mediatorRequirementReason"[^>]*>/)?.[0] ?? "";
        expect(reason, person).toMatch(/maxlength="500"/i);
        expect(only, person).toMatch(/<button[^>]*type="submit"[^>]*>Publish<\/button>/);
        expect(anchors(html), person).toContainEqual([path(`assets/${ASSET.x}?tab=offerings`), ISSUER_WORDS.cancel]);
      }
    });

    it("is the one refusal for everyone and everything else — a member, another operator's owner, a stranger, the issuer seat on another asset; the draft under another asset's address, a live offering, another operator's, nobody's, an id that is not one", async () => {
      await expect(page(null, ASSET.x, OFFERING.draft)).rejects.toThrow("NEXT_REDIRECT /sign-in");
      for (const person of REFUSED.filter((p) => p !== "issuer")) await expect(page(person, ASSET.x, OFFERING.draft), person).rejects.toThrow("NEXT_NOT_FOUND");
      // W4 (ruling 6.5): THE ISSUER SEAT PUBLISHES ITS OWN ASSET'S DRAFT — the page admits it on x, its crumb the asset
      // alone; the draft asked for under y, where it holds nothing, is the one refusal.
      const seat = await page("issuer", ASSET.x, OFFERING.draft);
      expect(crumbOf(seat)).toEqual([[path(`assets/${ASSET.x}`), ASSET_NAME.x]]);
      await expect(page("issuer", ASSET.y, OFFERING.draft)).rejects.toThrow("NEXT_NOT_FOUND");
      for (const [assetId, offeringId, why] of [
        [ASSET.y, OFFERING.draft, "the draft under another asset's address"],
        [ASSET.x, OFFERING.x, "a live offering"],
        [ASSET.z, OFFERING.z, "another operator's offering"],
        [ASSET.x, id("0006", "ee"), "an id that is nobody's"],
        [ASSET.x, "not-an-id", "an id that is not one"],
      ] as const) {
        await expect(page("owner", assetId, offeringId), why).rejects.toThrow("NEXT_NOT_FOUND");
      }
      // THE OPERATOR'S OWN PAGES' SENTENCE, as its neighbours say it — the issuer seat it refuses does hold a seat.
      expect(await refusal("assets/[assetId]/offerings/[offeringId]/publish/not-found")).toEqual([OWNER_OR_ADMIN_ONLY]);
    });

    it("with nothing on the shelf, says compile a ruleset first — with the way to it — and draws no form", async () => {
      const { rows } = await owner.query<{ version: string }>(
        `update rulesets set status = 'archived' where tenant_id = $1 and status = 'available' returning version`,
        [TENANT.here],
      );
      try {
        expect(rows.length, "the shelf held versions to take off").toBeGreaterThan(0);
        const html = await page("owner", ASSET.x, OFFERING.draft);
        expect(words(html).join("\n")).toContain("Compile a ruleset first");
        expect(anchors(html)).toContainEqual([path("rulesets/new"), ISSUER_WORDS.compileRuleset]);
        expect(actionForms(html)).toEqual([]);
      } finally {
        await owner.query(`update rulesets set status = 'available' where tenant_id = $1 and version = any($2::text[])`, [
          TENANT.here,
          rows.map((row) => row.version),
        ]);
      }
    });

    it("desk chore 10 (addendum 1, G): an asset not on chain, with nothing on the shelf either, draws the chain's sentence alone — the asset's fact before the operator's shelf", async () => {
      const { rows } = await owner.query<{ version: string }>(
        `update rulesets set status = 'archived' where tenant_id = $1 and status = 'available' returning version`,
        [TENANT.here],
      );
      await owner.query(`delete from chain_assets where asset_id = $1`, [ASSET.x]);
      try {
        expect(rows.length, "the shelf held versions to take off").toBeGreaterThan(0);
        const html = await page("owner", ASSET.x, OFFERING.draft);
        expect(words(html)).toContain(banner("offering_not_on_chain"));
        expect(words(html).join("\n")).not.toContain("Compile a ruleset first");
        expect(actionForms(html)).toEqual([]);
      } finally {
        await owner.query(`update rulesets set status = 'available' where tenant_id = $1 and version = any($2::text[])`, [
          TENANT.here,
          rows.map((row) => row.version),
        ]);
        await plantChainHalf(owner, { tenantId: TENANT.here, assetId: ASSET.x, onChainAssetId: ON_CHAIN_SPANS.treePages.from });
      }
    });

    it("sends a form refusal back to the page with its banner, the asset proved before the form is judged; publishes on success and lands on the Offerings tab — and a second press is the same answer, the page then the one refusal", async () => {
      const publishDraft = await action();
      // THE SHELF'S REFUSAL — an archived version — and the requirement unstated: back to the page, each said there.
      expect(await post("owner", publishDraft, fields({ rulesetVersion: RULESET.shelved.version }))).toBe(publishPage("?msg=offering_ruleset_archived"));
      expect(words(await page("owner", ASSET.x, OFFERING.draft, { msg: "offering_ruleset_archived" }))).toContain(banner("offering_ruleset_archived"));
      expect(await post("owner", publishDraft, fields({ mediatorRequirementReason: "" }))).toBe(publishPage("?msg=offering_no_requirement"));
      expect(words(await page("owner", ASSET.x, OFFERING.draft, { msg: "failed" }))).toContain(banner("failed"));
      // THE ASSET FIRST: the draft under Y's address, its requirement unstated, is refused as not Y's — on Y's tab, never on a publish page that would only 404.
      expect(await post("owner", publishDraft, fields({ assetId: ASSET.y, mediatorRequirementReason: "" }))).toBe(offeringsTab(ASSET.y, "offering_not_on_asset"));
      // A MEMBER: the operator's gate speaks first, on the tab.
      expect(await post("member", publishDraft, fields())).toBe(offeringsTab(ASSET.x, "no_tenant"));
      expect((await owner.query(`select status from offerings where id = $1`, [OFFERING.draft])).rows, "still a draft").toEqual([{ status: "draft" }]);

      // THE SUCCESS: published under the version chosen, and the Offerings tab says so.
      expect(await post("owner", publishDraft, fields())).toBe(offeringsTab(ASSET.x, "offering_published"));
      expect((await owner.query(`select status, ruleset_version from offerings where id = $1`, [OFFERING.draft])).rows).toEqual([
        { status: "live", ruleset_version: RULESET.professional.version },
      ]);
      // A SECOND PRESS — a double submit — is no refusal; and the page, the offering live, is the one refusal.
      expect(await post("owner", publishDraft, fields())).toBe(offeringsTab(ASSET.x, "offering_published"));
      await expect(page("owner", ASSET.x, OFFERING.draft)).rejects.toThrow("NEXT_NOT_FOUND");
      // …SO NOTHING IS ANSWERED THERE ANY MORE (the review's finding 1): a stale form with an archived version, or with the
      // requirement unstated, posted against the offering now live — each on the tab, the module's answer to a live one.
      expect(await post("owner", publishDraft, fields({ rulesetVersion: RULESET.shelved.version }))).toBe(offeringsTab(ASSET.x, "offering_published"));
      expect(await post("owner", publishDraft, fields({ mediatorRequirementReason: "" }))).toBe(offeringsTab(ASSET.x, "offering_published"));
    });
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * SPEC-0005 W4 — THE POLICY PAGE AND ITS ACT (the order's stop 3; ruling 6.4;
 * addendum 1, I — R2a, stop 2 (b): both keys, drawing 2's two columns).
 * `…/seats/policy`: the crumb, the heading, the policy in force, the duties'
 * two radios and the referral's four with the grounds' boxes, a reason,
 * *Record policy*, *Cancel*. Its act answers a refusal on the form — holding
 * what was typed — and a success on the seats page. The duties world under
 * `d07e4a04` (rule 27).
 * ══════════════════════════════════════════════════════════════════════════ */

/** A page's radios, as a browser reads them: each value, whether it is checked, and the sentence in its label (the policy page's; the publish page's, addendum 2). */
const radiosOf = (html: string): { value: string; checked: boolean; sentence: string }[] =>
  [...html.matchAll(/<label\b[^>]*>([\s\S]*?)<\/label>/g)]
    .map((m) => m[1] ?? "")
    .filter((label) => /type="radio"/.test(label))
    .map((label) => ({
      value: /value="([^"]*)"/.exec(label)?.[1] ?? "",
      checked: /<input[^>]*\schecked=""/.test(label),
      sentence: words(label).join(" "),
    }));

/** A page's checkboxes, as a browser reads them: each name, whether it is ticked (R2a's grounds). */
const boxesOf = (html: string): { name: string; checked: boolean }[] =>
  [...html.matchAll(/<input\b[^>]*type="checkbox"[^>]*>/g)].map((m) => ({
    name: /name="([^"]*)"/.exec(m[0])?.[1] ?? "",
    checked: /\schecked=""/.test(m[0]),
  }));

/** A named input's value as the page fills it — the threshold, the sample — or the textarea's. */
const valueOf = (html: string, name: string): string | null => {
  const input = new RegExp(`<input(?=[^>]*\\bname="${name}")[^>]*>`).exec(html)?.[0];
  if (input) return /\bvalue="([^"]*)"/.exec(input)?.[1] ?? "";
  const area = new RegExp(`<textarea(?=[^>]*\\bname="${name}")[^>]*>([\\s\\S]*?)</textarea>`).exec(html);
  return area ? (area[1] ?? "") : null;
};

describe("W4 — the policy page: read, and its act posted from its own form", () => {
  const W = w4World("d07e4a04");
  let w4owner: Pool;
  const slug = W.tenants.halford.slug;
  const assetUrl = `/o/${slug}/assets/${W.assets.a.id}`;
  const seatsUrl = `${assetUrl}/seats`;
  const policyUrl = `${seatsUrl}/policy`;
  const PAGE = "assets/[assetId]/seats/policy/page";

  async function openPolicy(person: W4Person, assetId: string = W.assets.a.id, query: Query = {}): Promise<string> {
    const { default: render } = await moved<{ default: Page<{ slug: string; assetId: string }> }>(PAGE);
    who.userId = W.people[person].id;
    who.email = W.people[person].email;
    return renderToStaticMarkup(await render({ params: Promise.resolve({ slug, assetId }), searchParams: Promise.resolve(query) }));
  }

  async function postPolicy(person: W4Person, fields: Record<string, string>): Promise<string> {
    const { recordAssetPolicy } = await moved<{ recordAssetPolicy: Action }>("assets/[assetId]/actions");
    who.userId = W.people[person].id;
    who.email = W.people[person].email;
    const body = new FormData();
    for (const [name, value] of Object.entries(fields)) body.append(name, value);
    try {
      await recordAssetPolicy(body);
    } catch (cause) {
      const match = /^NEXT_REDIRECT (.+)$/.exec(cause instanceof Error ? cause.message : String(cause));
      if (match) return match[1] as string;
      throw cause;
    }
    throw new Error("the action returned instead of redirecting");
  }

  /** The one form on the page, its hidden fields as a browser carries them. */
  const formOf = (html: string): Record<string, string> => {
    const found = actionForms(html).filter((form) => /name="duties"/.test(form));
    expect(found, "the policy form").toHaveLength(1);
    return hidden(found[0] as string);
  };

  const versions = async () =>
    (await w4owner.query(`select version, duties, reason from asset_policies where asset_id = $1 order by version`, [W.assets.a.id])).rows;

  beforeAll(async () => {
    w4owner = ownerPool();
    await plantW4World(w4owner, W);
  });

  afterAll(async () => {
    await sweepW4World(w4owner, W);
    expect(await leftOfW4World(w4owner, W)).toEqual({ tenants: 0, users: 0, policies: 0 });
    await w4owner.end();
  });

  it("the owner reads it: the crumb to the seats page, the heading, the policy in force, both columns' radios with their sentences — what is in force checked — the four boxes, a reason required, *Record policy*, *Cancel*", async () => {
    const html = await openPolicy("martin");
    expect(crumbOf(html)).toEqual([
      [`/o/${slug}/entities`, ISSUER_WORDS.legalEntities],
      [`/o/${slug}/entities/${W.entities.walkthrough.id}`, W.entities.walkthrough.name],
      [assetUrl, W.assets.a.name],
      [seatsUrl, "Seats"],
    ]);
    expect(html).toMatch(/<h1[^>]*>Change the policy<\/h1>/);
    expect(words(html).join("\n")).toMatch(/^In force: duties: permit with warning · referral: the offering decides · v1 · the default · \d+ \w+ \d+, \d+:\d+ UTC$/m);
    // R2a ADDENDUM 2, B — THE FOUNDER'S WORDS: each radio's lead bold, then what it means, read as one sentence.
    const said = (sentence: { strong: string; rest: string }) => `${sentence.strong}${sentence.rest}`;
    expect(radiosOf(html)).toEqual([
      { value: "permit", checked: true, sentence: "permit with warning: one person may hold the issuer and mediator seats on this asset" },
      { value: "forbid", checked: false, sentence: "forbid: no person may hold both the issuer and mediator seats on this asset" },
      // R2a: THE REFERRAL'S COLUMN — the four levels, *the offering decides* in force, the agent's drawn last (R2b: like the others).
      { value: "every", checked: false, sentence: "Level 0 · A person decides — every subscription is decided by a mediator" },
      { value: "offering", checked: true, sentence: said(REFERRAL_WORDS.sentence.offering) },
      { value: "grounds", checked: false, sentence: said(REFERRAL_WORDS.sentence.grounds) },
      { value: "agent", checked: false, sentence: said(REFERRAL_WORDS.sentence.agent) },
    ]);
    // R2b: THE AGENT'S RADIO DRAWN LIKE THE OTHERS — its label the plain one, never muted (R2a drew it muted and refused).
    expect(html).toMatch(/<label class="flex items-start gap-2"><input type="radio"[^>]*name="referral"[^>]*value="agent"/);
    expect(html, "no radio's label is muted").not.toMatch(/<label class="[^"]*text-neutral-600[^"]*"><input type="radio"/);
    // THE LEADS BOLD, each its own element — the six, in the page's order.
    expect([...html.matchAll(/<strong class="font-semibold">([^<]*)<\/strong>/g)].map((m) => m[1])).toEqual([
      "permit with warning:",
      "forbid:",
      "Level 0 · A person decides",
      "Level 1 · The offering decides",
      "Level 2 · Conditions decide",
      "Level 3 · An agent decides",
    ]);
    // THE GROUNDS' BOXES, each by its own name, none ticked under the offering; their numbers empty.
    expect(boxesOf(html)).toEqual(["first-time", "threshold", "sample", "exception"].map((ground) => ({ name: `ground-${ground}`, checked: false })));
    expect([valueOf(html, "threshold"), valueOf(html, "sample")]).toEqual(["", ""]);
    expect(html).toMatch(/<textarea[^>]*name="reason"[^>]*required=""/);
    // THE FLOOR'S COURTESY (desk chore 10, ruling 3.4): ten characters at least — the platform is the gate.
    expect(html).toMatch(/<textarea(?=[^>]*\bname="reason")(?=[^>]*\bminLength="10")[^>]*>/);
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*>Record policy<\/button>/);
    expect(anchors(html)).toContainEqual([seatsUrl, "Cancel"]);
    // THE VERSION THE PAGE SHOWS rides hidden (W4's review): the act refuses a press made after someone else recorded.
    expect(formOf(html)).toEqual({ slug, assetId: W.assets.a.id, basedOn: "1" });
  });

  it("a page drawn before someone else recorded: its press goes back to the form with the version sentence, and nothing is recorded over the newer policy (W4's review)", async () => {
    const stale = formOf(await openPolicy("rae"));
    const fresh = formOf(await openPolicy("martin"));
    try {
      expect(await postPolicy("martin", { ...fresh, referral: "offering", duties: "forbid", reason: "recorded first" })).toBe(`${seatsUrl}?msg=policy_recorded&version=2`);
      // Rae's page still shows v1: her press is refused, never recorded as v3 over a forbid she never saw.
      expect(await postPolicy("rae", { ...stale, referral: "offering", duties: "permit", reason: "a page drawn at v1" })).toBe(`${policyUrl}?msg=policy_version`);
      expect(words(await openPolicy("rae", W.assets.a.id, { msg: "policy_version" }))).toContain(
        "someone recorded a policy since this page was drawn — the one in force is above; choose again",
      );
      // A CRAFTED POST that names no version, or a version that is not one, is not understood.
      const unversioned = Object.fromEntries(Object.entries(stale).filter(([name]) => name !== "basedOn"));
      expect(await postPolicy("martin", { ...unversioned, referral: "offering", duties: "permit", reason: "a reason" })).toBe(`${policyUrl}?msg=policy_invalid`);
      expect(await postPolicy("martin", { ...stale, basedOn: "two", referral: "offering", duties: "permit", reason: "a reason" })).toBe(`${policyUrl}?msg=policy_invalid`);
      expect(await versions()).toEqual([
        { version: 1, duties: "permit", reason: "the default, written by a test" },
        { version: 2, duties: "forbid", reason: "recorded first" },
      ]);
    } finally {
      await resetPolicies(w4owner, W);
    }
  });

  it("a blank reason goes back to the form with its sentence, and nothing is recorded; a word that is neither goes back too", async () => {
    const carried = formOf(await openPolicy("martin"));
    // A REGRESSION HERE WRITES (rule 10): a reason the floor should refuse would record a version — so whatever this
    // test reaches, it leaves A at v1 for the next.
    try {
      expect(await postPolicy("martin", { ...carried, referral: "offering", duties: "forbid", reason: "   " })).toBe(`${policyUrl}?msg=policy_reason`);
      expect(words(await openPolicy("martin", W.assets.a.id, { msg: "policy_reason" }))).toContain(
        "a reason is required — at least ten characters; nothing was recorded",
      );
      // NINE CHARACTERS, THE SAME ANSWER (desk chore 10, ruling 3.4): the platform's floor, said by the same sentence.
      expect(await postPolicy("martin", { ...carried, referral: "offering", duties: "forbid", reason: "ninechars" })).toBe(`${policyUrl}?msg=policy_reason`);
      expect(await postPolicy("martin", { ...carried, referral: "offering", duties: "allow", reason: "a reason" })).toBe(`${policyUrl}?msg=policy_invalid`);
      expect(await versions()).toEqual([{ version: 1, duties: "permit", reason: "the default, written by a test" }]);
    } finally {
      await resetPolicies(w4owner, W);
    }
  });

  it("success lands on the seats page with the banner's code and the version — the record is the act's, the recorder the session's", async () => {
    const carried = formOf(await openPolicy("martin"));
    try {
      expect(await postPolicy("martin", { ...carried, referral: "offering", duties: "forbid", reason: "two firms now share this asset" })).toBe(`${seatsUrl}?msg=policy_recorded&version=2`);
      expect(await versions()).toEqual([
        { version: 1, duties: "permit", reason: "the default, written by a test" },
        { version: 2, duties: "forbid", reason: "two firms now share this asset" },
      ]);
      // THE CURRENT ONE CHECKED, the next time the page is read.
      expect(radiosOf(await openPolicy("rae")).map((radio) => [radio.value, radio.checked])).toEqual([
        ["permit", false],
        ["forbid", true],
        ["every", false],
        ["offering", true],
        ["grounds", false],
        ["agent", false],
      ]);
    } finally {
      await resetPolicies(w4owner, W);
    }
  });

  it("R2a: conditions decide (level 2), recorded through the form — first-time and above 25,000 units — both keys in one version; the page reads them back ticked and filled", async () => {
    const carried = formOf(await openPolicy("martin"));
    try {
      expect(
        await postPolicy("martin", {
          ...carried,
          duties: "permit",
          referral: "grounds",
          "ground-first-time": "on",
          "ground-threshold": "on",
          threshold: "25000",
          // A NUMBER BESIDE AN UNTICKED BOX is not a ground: the sample is typed and left unticked.
          sample: "20",
          reason: "first subscriptions and large ones to a person",
        }),
      ).toBe(`${seatsUrl}?msg=policy_recorded&version=2`);
      const { rows } = await w4owner.query(
        `select referral, referral_grounds, referral_threshold::text as threshold, referral_sample from asset_policies where asset_id = $1 and version = 2`,
        [W.assets.a.id],
      );
      expect(rows).toEqual([{ referral: "grounds", referral_grounds: ["first-time", "threshold"], threshold: "25000", referral_sample: null }]);
      const html = await openPolicy("martin");
      expect(radiosOf(html).find((radio) => radio.value === "grounds")?.checked).toBe(true);
      expect(boxesOf(html).filter((box) => box.checked).map((box) => box.name)).toEqual(["ground-first-time", "ground-threshold"]);
      expect([valueOf(html, "threshold"), valueOf(html, "sample")]).toEqual(["25000", ""]);
      expect(words(html).join(" ")).toContain("In force: duties: permit with warning · referral: conditions decide · v2 · ");
    } finally {
      await resetPolicies(w4owner, W);
    }
  });

  it("R2a: a box the chosen setting does not read is not a ground — *every* recorded with first-time left ticked records no grounds", async () => {
    const carried = formOf(await openPolicy("martin"));
    try {
      expect(await postPolicy("martin", { ...carried, duties: "permit", referral: "every", "ground-first-time": "on", threshold: "", sample: "", reason: "manual until the first month's cases are read" })).toBe(
        `${seatsUrl}?msg=policy_recorded&version=2`,
      );
      expect((await w4owner.query(`select referral, referral_grounds from asset_policies where asset_id = $1 and version = 2`, [W.assets.a.id])).rows).toEqual([
        { referral: "every", referral_grounds: [] },
      ]);
    } finally {
      await resetPolicies(w4owner, W);
    }
  });

  it("R2a: the grounds refused with their sentence — the threshold ticked with no number, a sample of one, no ground at all — the form holding what was typed, and nothing recorded", async () => {
    const carried = formOf(await openPolicy("martin"));
    // A REGRESSION HERE WRITES (rule 10): whatever this test reaches, it leaves A at v1 for the next.
    try {
      const typed = { ...carried, duties: "forbid", referral: "grounds", "ground-first-time": "on", "ground-threshold": "on", threshold: "", sample: "", reason: "first ones and large ones to a person" };
      expect(await postPolicy("martin", typed)).toBe(`${policyUrl}?msg=policy_referral`);
      const refused = await openPolicy("martin", W.assets.a.id, { msg: "policy_referral" });
      expect(words(refused)).toContain(POLICY_WORDS.policy_referral);
      // THE FORM HOLDING WHAT WAS TYPED (R1c's draft): the duties, the setting, the two boxes, the reason — not v1's.
      expect(radiosOf(refused).filter((radio) => radio.checked).map((radio) => radio.value)).toEqual(["forbid", "grounds"]);
      expect(boxesOf(refused).filter((box) => box.checked).map((box) => box.name)).toEqual(["ground-first-time", "ground-threshold"]);
      expect(valueOf(refused, "reason")).toBe("first ones and large ones to a person");
      // A FRESH VISIT opens on what is in force, draft or no draft.
      expect(radiosOf(await openPolicy("martin")).filter((radio) => radio.checked).map((radio) => radio.value)).toEqual(["permit", "offering"]);
      // THE DRAFT IS A's: B's page, under the same `?msg=`, opens on B's own policy — another asset's choices are not its.
      const onB = await openPolicy("martin", W.assets.b.id, { msg: "policy_referral" });
      expect(radiosOf(onB).filter((radio) => radio.checked).map((radio) => radio.value), "B under A's draft").toEqual(["permit", "offering"]);
      expect(valueOf(onB, "reason"), "B's reason empty").toBe("");
      expect(await postPolicy("martin", { ...typed, threshold: "0" }), "a threshold of nothing").toBe(`${policyUrl}?msg=policy_referral`);
      expect(await postPolicy("martin", { ...typed, threshold: "1.5" }), "a fraction of a unit").toBe(`${policyUrl}?msg=policy_referral`);
      const sampled = Object.fromEntries(Object.entries(typed).filter(([name]) => name !== "ground-threshold"));
      expect(await postPolicy("martin", { ...sampled, "ground-sample": "on", sample: "1" }), "a sample of one in one").toBe(`${policyUrl}?msg=policy_referral`);
      const none = Object.fromEntries(Object.entries(typed).filter(([name]) => !name.startsWith("ground-")));
      expect(await postPolicy("martin", none), "conditions decide with none ticked").toBe(`${policyUrl}?msg=policy_referral`);
      expect(await versions()).toEqual([{ version: 1, duties: "permit", reason: "the default, written by a test" }]);
    } finally {
      await resetPolicies(w4owner, W);
    }
  });

  it("R2b: LEVEL 3 RECORDED through the page — the conditions' refusals as at level 2 first, the form holding what was typed; a setting that is none is not understood", async () => {
    const carried = formOf(await openPolicy("martin"));
    try {
      // THE DECOYS FIRST: level 3 with a ticked threshold and no number, and with no condition at all — the
      // conditions' refusal, as at level 2, the form holding what was typed and nothing recorded.
      expect(await postPolicy("martin", { ...carried, duties: "permit", referral: "agent", "ground-threshold": "on", threshold: "", sample: "", reason: "let the agent take the first ones" })).toBe(
        `${policyUrl}?msg=policy_referral`,
      );
      const refused = await openPolicy("martin", W.assets.a.id, { msg: "policy_referral" });
      expect(words(refused)).toContain(POLICY_WORDS.policy_referral);
      expect(radiosOf(refused).filter((radio) => radio.checked).map((radio) => radio.value)).toEqual(["permit", "agent"]);
      const none = Object.fromEntries(Object.entries(carried).filter(([name]) => !name.startsWith("ground-")));
      expect(await postPolicy("martin", { ...none, duties: "permit", referral: "agent", threshold: "", sample: "", reason: "let the agent take the first ones" }), "level 3 with no condition").toBe(
        `${policyUrl}?msg=policy_referral`,
      );
      expect(await postPolicy("martin", { ...carried, duties: "permit", referral: "lottery", threshold: "", sample: "", reason: "a setting nobody declared" })).toBe(`${policyUrl}?msg=policy_invalid`);
      expect(await postPolicy("martin", { ...carried, duties: "permit", reason: "no referral posted at all" }), "a post that chooses no setting").toBe(`${policyUrl}?msg=policy_invalid`);
      expect(await versions()).toEqual([{ version: 1, duties: "permit", reason: "the default, written by a test" }]);
      // THEN LEVEL 3 WITH ITS CONDITION — recorded, v2, and checked the next time the page is read.
      expect(await postPolicy("martin", { ...carried, duties: "permit", referral: "agent", "ground-first-time": "on", threshold: "", sample: "", reason: "let the agent take the first ones" })).toBe(
        `${seatsUrl}?msg=policy_recorded&version=2`,
      );
      expect(radiosOf(await openPolicy("martin")).filter((radio) => radio.checked).map((radio) => radio.value)).toEqual(["permit", "agent"]);
    } finally {
      await resetPolicies(w4owner, W);
    }
  });

  it("a seat holder's crafted post is answered on the seats page with the owner-only sentence, and nothing is recorded", async () => {
    const carried = formOf(await openPolicy("martin"));
    for (const person of ["priya", "nadia", "tom"] as const) {
      expect(await postPolicy(person, { ...carried, referral: "offering", duties: "forbid", reason: "a reason" }), person).toBe(`${seatsUrl}?msg=seat_owner_only`);
    }
    expect(await versions()).toEqual([{ version: 1, duties: "permit", reason: "the default, written by a test" }]);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * SPEC-0005 W4 — PUBLISHING A DRAFT AND A NEW OFFERING, THE ISSUER SEAT'S OWN
 * WRITES (the order's stop 7; ruling 6.5; addendum 1, B, K): through
 * `issuerOrAdminFrom`, the platform's half through `assertMemberOrIssuer`. The
 * duties world under `d07e4a06` (rule 27): Nadia B's issuer seat and nothing
 * else; Priya B's mediator; Lee a plain member.
 * ══════════════════════════════════════════════════════════════════════════ */
describe.runIf(UNDER_GATE)("W4 — Publish and New offering for the issuer seat on its own asset: Nadia admitted on B and refused on A; a mediator's seat and a plain member refused — under the gate only: A and B go on chain mid-describe, their ids planted under the gate (desk chore 10)", () => {
  const W = w4World("d07e4a06");
  let w4owner: Pool;
  const slug = W.tenants.halford.slug;
  const tab = (asset: W4Asset) => `/o/${slug}/assets/${W.assets[asset].id}?tab=offerings`;

  async function postW(person: W4Person, actionPath: string, name: string, fields: Record<string, string>): Promise<string> {
    const action = (await moved<Record<string, Action>>(actionPath))[name] as Action;
    who.userId = W.people[person].id;
    who.email = W.people[person].email;
    const body = new FormData();
    for (const [key, value] of Object.entries(fields)) body.append(key, value);
    try {
      await action(body);
    } catch (cause) {
      const match = /^NEXT_REDIRECT (.+)$/.exec(cause instanceof Error ? cause.message : String(cause));
      if (match) return match[1] as string;
      throw cause;
    }
    throw new Error("the action returned instead of redirecting");
  }

  const publish = (person: W4Person, asset: "a" | "b", over: Record<string, string> = {}) =>
    postW(person, "assets/[assetId]/actions", "publishDraft", {
      slug,
      assetId: W.assets[asset].id,
      offeringId: W.drafts[asset].id,
      rulesetVersion: W.ruleset.version,
      mediatorRequired: "true",
      mediatorRequirementReason: "this offering's regime requires a review of every subscription",
      ...over,
    });
  /** A draft's publish page, as a W4 person reads it. */
  const publishPageOf = (asset: "a" | "b") => `/o/${slug}/assets/${W.assets[asset].id}/offerings/${W.drafts[asset].id}/publish`;
  /** A page under the operator, as a W4 person reads it. */
  async function openAs(person: W4Person, pagePath: string, params: Record<string, string>): Promise<string> {
    const { default: render } = await moved<{ default: Page<Record<string, string>> }>(pagePath);
    who.userId = W.people[person].id;
    who.email = W.people[person].email;
    return renderToStaticMarkup(await render({ params: Promise.resolve({ slug, ...params }), searchParams: Promise.resolve({}) }));
  }
  const openPublish = (person: W4Person, asset: "a" | "b") =>
    openAs(person, "assets/[assetId]/offerings/[offeringId]/publish/page", { assetId: W.assets[asset].id, offeringId: W.drafts[asset].id });
  const draft = (person: W4Person, asset: W4Asset, name: string) =>
    postW(person, "assets/[assetId]/offerings/new/actions", "draftOffering", {
      slug,
      assetId: W.assets[asset].id,
      marketplaceId: W.venue.id,
      name,
      pricePerToken: "1.00",
      tokensOffered: "10",
    });
  const statusOf = async (offeringId: string) => (await w4owner.query(`select status from offerings where id = $1`, [offeringId])).rows[0]?.status;
  const named = async (name: string) => (await w4owner.query(`select asset_id from offerings where name = $1`, [name])).rows.map((row) => row.asset_id);
  /**
   * AN ASSET ON CHAIN, ASKED FOR BY THE TEST THAT STANDS ON IT (desk chore 10): memoised, so a run by name (`-t`) still
   * finds it; the world is planted without, so the sentence's tests — first in the file — read A and B off chain.
   */
  const halves: Partial<Record<"a" | "b", Promise<void>>> = {};
  const onChain = (asset: "a" | "b"): Promise<void> => (halves[asset] ??= plantW4ChainHalf(w4owner, W, asset));

  beforeAll(async () => {
    w4owner = ownerPool();
    await plantW4World(w4owner, W);
  });

  afterAll(async () => {
    try {
      await sweepW4World(w4owner, W);
      expect(await leftOfW4World(w4owner, W)).toEqual({ tenants: 0, users: 0, policies: 0 });
    } finally {
      await w4owner.end();
    }
  });

  it("New offering: refused on A for Nadia, on B for B's mediator and for a plain member — each to the form's page, nothing written; admitted for Nadia on B, landing on its Offerings tab", async () => {
    expect(await draft("nadia", "a", "W4 06 A by Nadia")).toBe(`/o/${slug}/assets/${W.assets.a.id}/offerings/new?msg=no_tenant`);
    expect(await draft("priya", "b", "W4 06 B by Priya")).toBe(`/o/${slug}/assets/${W.assets.b.id}/offerings/new?msg=no_tenant`);
    expect(await draft("lee", "b", "W4 06 B by Lee")).toBe(`/o/${slug}/assets/${W.assets.b.id}/offerings/new?msg=no_tenant`);
    for (const name of ["W4 06 A by Nadia", "W4 06 B by Priya", "W4 06 B by Lee"]) expect(await named(name), name).toEqual([]);
    expect(await draft("nadia", "b", "W4 06 B by Nadia")).toBe(`${tab("b")}&msg=offering_created`);
    expect(await named("W4 06 B by Nadia")).toEqual([W.assets.b.id]);
  });

  it("desk chore 10: on an asset not on chain the publish page draws the sentence in place of the form — for Martin on A and for Nadia on B — with Cancel back to the tab; no ruleset, no requirement, no Publish", async () => {
    for (const [person, asset] of [["martin", "a"], ["nadia", "b"]] as const) {
      const html = await openPublish(person, asset);
      expect(words(html), `${person} on ${asset}`).toContain(banner("offering_not_on_chain"));
      expect(actionForms(html), `${person} on ${asset}: no form`).toEqual([]);
      expect(radiosOf(html), `${person} on ${asset}: no requirement`).toEqual([]);
      expect(html, `${person} on ${asset}: no ruleset`).not.toMatch(/name="rulesetVersion"/);
      expect(anchors(html), `${person} on ${asset}`).toContainEqual([tab(asset), ISSUER_WORDS.cancel]);
    }
  });

  it("desk chore 10: a crafted post to publish on an asset not on chain goes back to its publish page with the code — the draft still a draft, nothing published", async () => {
    // A DRAFT OF ITS OWN on A, so a regression publishes nothing another test stands on.
    const crafted = W.id("0007", "1a");
    await w4owner.query(
      `insert into offerings (id, tenant_id, asset_id, marketplace_id, name, status, price_per_token_minor, currency, tokens_offered)
       values ($1, $2, $3, $4, $5, 'draft', 100, 'GBP', 10)`,
      [crafted, W.tenants.halford.id, W.assets.a.id, W.venue.id, `W4 ${W.nn} A crafted`],
    );
    try {
      const posted = await postW("martin", "assets/[assetId]/actions", "publishDraft", {
        slug,
        assetId: W.assets.a.id,
        offeringId: crafted,
        rulesetVersion: W.ruleset.version,
        mediatorRequired: "false",
        mediatorRequirementReason: "a crafted post, the page drew no form",
      });
      expect(posted).toBe(`/o/${slug}/assets/${W.assets.a.id}/offerings/${crafted}/publish?msg=offering_not_on_chain`);
      expect(await statusOf(crafted)).toBe("draft");
      expect((await w4owner.query(`select 1 from events where stream = $1 and type = 'OfferingPublished'`, [`offering:${crafted}`])).rows).toEqual([]);
    } finally {
      await w4owner.query(`delete from events where stream = $1`, [`offering:${crafted}`]);
      await w4owner.query(`delete from offerings where id = $1`, [crafted]);
    }
  });

  it("W4 commit 8b: the issuer seat's three pages — New offering, Publish, Tokenize — read its asset alone, never the operator's lists of assets and entities; the owner's entities page asks for them, the counter's control", async () => {
    operatorLists.assets = 0;
    operatorLists.entities = 0;
    const pages = [
      await openAs("nadia", "assets/[assetId]/offerings/new/page", { assetId: W.assets.b.id }),
      await openPublish("nadia", "b"),
      await openAs("nadia", "assets/[assetId]/tokenize/page", { assetId: W.assets.b.id }),
    ];
    // EACH PAGE DREW, its asset named — the count below is of pages that rendered, not of refusals.
    for (const html of pages) expect(html).toContain(W.assets.b.name);
    expect({ ...operatorLists }, "a page the issuer seat opens asked for the operator's every asset or entity").toEqual({ assets: 0, entities: 0 });
    // THE CONTROL: the counter sees a call where one is made — the owner's entities list reads both.
    await openAs("martin", "entities/page", {});
    expect(operatorLists.assets, "the counter saw the entities page's asset read").toBeGreaterThan(0);
    expect(operatorLists.entities, "the counter saw the entities page's entity read").toBeGreaterThan(0);
  });

  it("R-55 (addendum 2, C): Nadia's publish page draws the one choice, checked, and the sentence beneath it; Martin's — the owner, and A's issuer — draws the two, neither checked, and no sentence", async () => {
    // ON CHAIN NOW (desk chore 10): the form, not the chain's sentence.
    await onChain("a");
    await onChain("b");
    const seat = await openPublish("nadia", "b");
    expect(words(seat), "an asset on chain draws the form").not.toContain(banner("offering_not_on_chain"));
    expect(radiosOf(seat)).toEqual([{ value: "true", checked: true, sentence: "a mediator is required" }]);
    expect(words(seat)).toContain(banner("offering_requires_mediator"));
    const owner = await openPublish("martin", "a");
    expect(radiosOf(owner)).toEqual([
      { value: "true", checked: false, sentence: "a mediator is required" },
      { value: "false", checked: false, sentence: "not required" },
    ]);
    expect(words(owner)).not.toContain(banner("offering_requires_mediator"));
  });

  it("R-55: a crafted *not required* from Nadia's session goes back to her publish page with the ruling's code — never read as *required*; the draft still a draft", async () => {
    await onChain("b");
    expect(await publish("nadia", "b", { mediatorRequired: "false", mediatorRequirementReason: "a crafted post asks for no review" })).toBe(
      `${publishPageOf("b")}?msg=offering_requires_mediator`,
    );
    expect(await statusOf(W.drafts.b.id)).toBe("draft");
  });

  it("Publish: refused on A's draft for Nadia, on B's for B's mediator and for a plain member — each on the tab, the drafts still drafts; admitted for Nadia on B's, live", async () => {
    await onChain("b");
    expect(await publish("nadia", "a")).toBe(`${tab("a")}&msg=no_tenant`);
    expect(await publish("priya", "b")).toBe(`${tab("b")}&msg=no_tenant`);
    expect(await publish("lee", "b")).toBe(`${tab("b")}&msg=no_tenant`);
    expect(await statusOf(W.drafts.a.id)).toBe("draft");
    expect(await statusOf(W.drafts.b.id)).toBe("draft");
    expect(await publish("nadia", "b")).toBe(`${tab("b")}&msg=offering_published`);
    expect(await statusOf(W.drafts.b.id)).toBe("live");
  });
});
