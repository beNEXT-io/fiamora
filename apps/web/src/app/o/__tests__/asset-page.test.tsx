/**
 * SPEC-0005 C1c — THE ASSET PAGE, RENDERED (`/o/[slug]/assets/[assetId]`).
 *
 * `modules/platform/__tests__/asset-page.test.ts` proves the resolver, the
 * strip's read, the offerings' read and the tab rule. This proves the page
 * that joins them: session → `resolveDesk` → `resolveAsset` → `notFound()`
 * on a refusal → the head, the strip, the tabs by standing with ghosts, and
 * the open tab's body. The page is called as the function it is and its
 * markup read (RENDERED, NOT MAPPED — rule 15), against rows planted for it.
 *
 * THREE THINGS ARE STOOD IN FOR, and only these: the session (`@/auth` reads
 * a cookie, and there is no request here), `next/navigation` (whose
 * `redirect()` and `notFound()` work by throwing — the stand-ins throw too —
 * and whose `useSearchParams` the flash-clearer asks for), and the cookie
 * store the seat link is read from, empty. `@/modules/platform`,
 * `@/modules/chain`, `@/modules/compliance` and the database are the real
 * ones.
 *
 * THE PAIRS THAT DIVERGE (rule 20): the issuer has no display name and the
 * mediator has one, so the strip's fallback to the address is proven both
 * ways; B is tokenised, A is not, and C's burst is in flight, so the chain
 * panel, the Tokenize form and *tokenizing — creating* are each proven where
 * the others are absent; A's offerings are live and pinned to two versions,
 * one labelled and one not, B's and C's are drafts, so a list that read a
 * sibling's row would say so.
 *
 * W3 (the order §4.1, §4.6) put a strip of seats above the tabs, its forms
 * inline; DESK CHORE 6 (§3.1, §3.2) retired it. The Overview opens with a
 * two-column row — the Seats card, one row per person, oldest grant first,
 * the roles joined in their order, *· you* on the reader's own row, *Manage
 * seats* or *All seats* by standing; beside it the panel, the Tokenize form
 * or the burst's word (5) — and the asset page carries no seat form and
 * answers no seat key (11). Rex's seat on B, revoked before W3, is never on
 * the card. D holds no seat: *No seats yet.*
 *
 * DESK CHORE 3: the page's head is `PageHeader` — the asset's name its one
 * `h1`, the card's line its facts.
 *
 * DESK CHORE 4 (the order §3; addendum 1): the head gains a crumb of its
 * ancestors for the owner or an admin — *Legal entities › the entity*, every
 * step a link — and none for a seat holder. The tabs are SIX, by STANDING:
 * Overview for anyone admitted; Offerings and Orders for the owner, an admin
 * or the issuer seat; Settlements for the owner or an admin; Mediate and Audit
 * by their seats — each ghost saying why. The Issue tab is retired: its panel
 * is the Overview's, its list the Offerings tab's, and its link to the long
 * issuance page is gone with the page and its word. Overview also carries the
 * Tokenize form for a holder of the operator where the asset is neither
 * tokenised nor in flight, and *Rulesets in use* for everyone — a link to the
 * library for a holder of the operator, the words alone for a seat, whom the
 * library would refuse. The Offerings tab carries the publish form on a draft
 * for a holder of the operator, never for the issuer seat. An old picture's
 * `?tab=issue` opens Overview and keeps the rest of its query (`tab` is a plain
 * string, addendum 1). The Orders and Settlements tabs' rows across offerings
 * and filtered to the asset are `asset-tabs.test.tsx`'s, on a world that has
 * orders and others' settlements.
 *
 * DESK CHORE 5 (the brief §3.5, §3.7; the order §3, §4, §6): the Offerings
 * tab is a TABLE — the stored word in a pill, the name a link for anything but
 * a draft, the price through the ledger, the tokens grouped, the pin, the
 * mediator cell without its reason — and writes nothing: a draft's last cell
 * is *Publish*, a link to the form's own page, for a holder of the operator
 * and empty for the issuer seat. A live list tab carries its count, read here
 * from the database rather than assumed — *Offerings · 2* on A, where B's
 * draft makes the operator's own count three, so a label that counted the
 * operator's offerings would say so — and the Orders tab says its zero.
 *
 * DESK CHORE 5, ADDENDUM 3 — THE GHOSTS ALWAYS STAND: the toggle is gone (the
 * drawing has none), and `?ghosts=hidden` is a query value the page ignores
 * as it ignores any other — nothing hidden, nothing refused, no link carrying
 * it (10). The row is the drawing's: one rule beneath it, the open tab over
 * its own, the other live tabs plain text links (3).
 *
 * This file's own namespace (rule 27): ids `a55e7a9e-…`, slugs
 * `c1c-asset-page-…`, addresses `…@c1c-asset-page.invalid`, the chain codes
 * `C1CPAGE…`, asset names with a `C1c Page ` prefix.
 */
import type { Pool } from "pg";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ownerPool } from "@/db/__tests__/helpers";
import { assertCurrency, formatMoney } from "@/modules/ledger";
import { tableOf } from "@/test/markup";
import { BANNERS } from "../_components/shared";
import { ASSET_WORDS, ISSUER_WORDS, SEAT_WORDS, TABLE_WORDS } from "../_components/words";

const who = vi.hoisted(() => ({ userId: null as string | null, email: "" }));

vi.mock("@/auth", () => ({
  getSession: async () =>
    who.userId === null
      ? null
      : {
          userId: who.userId,
          subject: "asset-page",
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
  // DESK CHORE 4: the page mounts the flash-clearer, which asks for the URL's query.
  useSearchParams: () => new URLSearchParams(),
}));

// W3: the owner's and an admin's page reads the seat-link cookie; there is none here.
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, set: () => {} }),
}));

import DeskNotFound from "../[slug]/desk/not-found";
import AssetNotFound from "../[slug]/assets/[assetId]/not-found";
import AssetPage from "../[slug]/assets/[assetId]/page";
import { publishDraft, refuseSettlement, tokenizeAsset } from "../[slug]/assets/[assetId]/actions";

const id = (group: string, n: string) => `a55e7a9e-${group}-4000-8000-0000000000${n}`;

const TENANT = { halford: id("0001", "01"), abc: id("0001", "02") };
const SLUG = { halford: "c1c-asset-page-halford", abc: "c1c-asset-page-abc", nowhere: "c1c-asset-page-nowhere" };
const NAME = { halford: "C1c Page Halford Demo Ltd", abc: "C1c Page ABC Fintech Ltd" };
const PERSON = {
  // Mediator and auditor on B, mediator on C; has a display name.
  priya: id("0002", "01"),
  // Owner of Halford; issuer on A and B, mediator on A; at ABC only the issuer seat on C. NO display name.
  martin: id("0002", "02"),
  // Auditor on A only: a seat elsewhere in the operator.
  tom: id("0002", "03"),
  // Owner of ABC, no seat.
  ade: id("0002", "04"),
  // A revoked seat on B, older than every live one.
  rex: id("0002", "05"),
  stranger: id("0002", "06"),
  // DESK CHORE 4: a plain member of Halford — standing, no seat.
  mel: id("0002", "07"),
};
type Person = keyof typeof PERSON;
const DISPLAY: Record<Person, string | null> = {
  priya: "Priya P.",
  martin: null,
  tom: "Tom T.",
  ade: "Ade A.",
  rex: null,
  stranger: null,
  mel: null,
};
const EMAIL = Object.fromEntries(Object.keys(PERSON).map((name) => [name, `${name}@c1c-asset-page.invalid`])) as Record<Person, string>;
const ENTITY = { walkthrough: id("0003", "01"), riverside: id("0003", "02"), cinecity: id("0003", "03") };
const ENTITY_NAME = {
  walkthrough: "C1c Page Walkthrough Holdings Ltd",
  riverside: "C1c Page Riverside Developments Ltd",
  cinecity: "C1c Page Cinecity Fund LP",
};
// D (desk chore 6): Halford's, nobody's seat — the Seats card's one sentence.
const ASSET = { a: id("0004", "0a"), b: id("0004", "0b"), c: id("0004", "0c"), d: id("0004", "0d"), nobody: id("0004", "ee") };
const ASSET_NAME = {
  a: "C1c Page Walkthrough Ordinaries",
  b: "C1c Page Riverside Loan Notes",
  c: "C1c Page Cinecity Fund units",
  d: "C1c Page Quiet Units",
};
const VENUE = {
  halford: { id: id("0005", "01"), slug: "c1c-asset-page-market", name: "C1c Page Halford Market" },
  abc: { id: id("0005", "02"), slug: "c1c-asset-page-abc-market", name: "C1c Page ABC Market" },
};
const OFFERING = { a: id("0006", "0a"), b: id("0006", "0b"), a2: id("0006", "a2"), c: id("0006", "0c") };
const OFFERING_NAME = { a: "C1c Page A Tranche", a2: "C1c Page A Second Tranche", b: "C1c Page B Tranche", c: "C1c Page C Draft" };
const CHAIN = { b: id("0007", "01"), c: id("0007", "02"), code: "C1CPAGE", codeC: "C1CPAGEC", onChainAssetId: 44 };
/** Halford's ruleset library: one labelled, one not, one archived — the pinned pair and the shelved one. */
const RULESET = {
  professional: { version: "c1c.1", label: "C1c Page Professional" },
  unlabelled: { version: "c1c.2", label: null },
  archived: { version: "c1c.3", label: "C1c Page Archived" },
};
/** Each asset's card line, as the Desk writes it — the page's facts beneath its heading (desk chore 3). */
const CARD_LINE = {
  a: "C1c Page Walkthrough Holdings Ltd · ordinary shares · supply 5,000 · not yet tokenised",
  b: `C1c Page Riverside Developments Ltd · loan notes · supply 1,000 · chain asset #${CHAIN.onChainAssetId} · ${CHAIN.code}`,
  // C'S BURST IS IN FLIGHT: a chain row without its id is not yet tokenised.
  c: "C1c Page Cinecity Fund LP · fund units · supply 100,000 · not yet tokenised",
};
const TENANTS = Object.values(TENANT);
const PEOPLE = Object.values(PERSON);

const T0 = "2026-10-02T09:00:00.000Z";
const at = (hours: number) => new Date(Date.parse(T0) + hours * 3_600_000).toISOString();

/** The brief's lines, as the brief has them. */
const REFUSAL = "You hold no seat here.";
// THE MEDIATE TAB'S LEAD, ORDER AND COUNT (W1, W2) on an asset that holds no settlement — untouched by desk chore 4.
const MEDIATE_TAB = [
  "A case the offering's requirement referred to a person is yours to affirm, refuse or hold, from its case file; the rest are the engine's, or the operator's.",
  "open exceptions on this asset: 1",
  "Every settlement in this asset, oldest first — a case whose hold expired comes back to the top; nothing is hidden.",
  "No settlements in this asset yet.",
] as const;
const MEDIATE = MEDIATE_TAB[0];
// THE AUDIT TAB'S FIRST LINE (C3; W2): the cap table's heading.
const AUDIT = "Cap table";
/** The retired Issue tab's link (desk chore 1) — gone with the page it pointed at. */
const RETIRED_ISSUANCE_LINK = "Tokenize and manage offerings on the issuance page →";

/** THE TABS' WORDS (desk chore 4): the six names, read from their home. */
type TabName = keyof typeof ASSET_WORDS.tabs;
const TAB = ASSET_WORDS.tabs;
const ghost = (tab: TabName, reason: string) => `${TAB[tab]} · ${reason}`;
const GHOST = {
  offerings: () => ghost("offerings", ASSET_WORDS.issuerOrAdmin),
  orders: () => ghost("orders", ASSET_WORDS.issuerOrAdmin),
  settlements: () => ghost("settlements", ASSET_WORDS.ownerOrAdmin),
  mediate: () => ghost("mediate", ASSET_WORDS.noSeat),
  audit: () => ghost("audit", ASSET_WORDS.noSeat),
};

/**
 * THE OVERVIEW'S SEATS CARD (desk chore 6, §3.1), as a reader reads it: its
 * rows — the person, the roles — the link in its head, and its one sentence
 * where nobody holds a seat. Asked of the markup, never of a prop (R-33).
 */
function seatsCard(html: string): { rows: string[][]; link: [string, string] | undefined; empty: string | null } {
  const start = html.indexOf('<section aria-label="Seats"');
  expect(start, "the Seats card").toBeGreaterThan(-1);
  const card = html.slice(start, html.indexOf("</section>", start));
  const table = tableOf(card);
  return { rows: table ? table.rows.map((row) => row.cells) : [], link: anchors(card)[0], empty: table ? null : (words(card).at(-1) ?? null) };
}

/**
 * THE OVERVIEW'S ROW (desk chore 6, §3.1; the order §4; addendum 1, A4): a
 * two-column grid that opens the tab, the Seats card its first cell — and
 * what stands in its second, up to the denomination line beneath the row.
 * ALIGNED TO ITS TOP, each cell its own height (`items-start`): the drawing's
 * two cards share a top and not a bottom — the Seats card 198 px tall, On
 * chain 230 (`desk-chore-6-overview-seats.png`, measured) — where a stretched
 * row drew the Seats card the chain panel's full height.
 */
function overviewRow(html: string): { right: string } {
  const opening = '<div class="grid items-start gap-5 md:grid-cols-2">';
  const grid = html.indexOf(opening);
  expect(grid, "the Overview's row").toBeGreaterThan(-1);
  expect(html.indexOf('<section aria-label="Seats"', grid), "the Seats card opens the row").toBe(grid + opening.length);
  const cardEnd = html.indexOf("</section>", grid) + "</section>".length;
  const denomination = html.lastIndexOf("<p", html.indexOf(">Denominated in ", cardEnd));
  expect(denomination, "the denomination line, beneath the row").toBeGreaterThan(cardEnd);
  return { right: html.slice(cardEnd, denomination) };
}

let owner: Pool;

async function sweep(): Promise<void> {
  // EVENTS FIRST (desk chore 4): a regressed act — a publish that should have been refused — writes one, and must leave nothing behind (rule 10).
  for (const table of ["events", "chain_assets", "seats", "offerings", "rulesets", "marketplaces", "assets", "legal_entities", "memberships"]) {
    await owner.query(`delete from ${table} where tenant_id = any($1::uuid[])`, [TENANTS]);
  }
  await owner.query(`delete from tenants where id = any($1::uuid[])`, [TENANTS]);
  await owner.query(`delete from users where id = any($1::uuid[])`, [PEOPLE]);
}

/** Opens an asset's page as `person` — null is nobody — with the query given, and returns its markup. */
async function open(person: Person | null, slug: string, assetId: string, query: Record<string, string> = {}): Promise<string> {
  who.userId = person === null ? null : PERSON[person];
  who.email = person === null ? "" : EMAIL[person];
  return renderToStaticMarkup(await AssetPage({ params: Promise.resolve({ slug, assetId }), searchParams: Promise.resolve(query) }));
}

/** Posts `fields` to an act as `person`, and returns where it sent them. */
async function post(person: Person, action: (body: FormData) => Promise<void>, fields: Record<string, string>): Promise<string> {
  who.userId = PERSON[person];
  who.email = EMAIL[person];
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) body.append(name, value);
  try {
    await action(body);
  } catch (cause) {
    const match = /^NEXT_REDIRECT (.+)$/.exec(cause instanceof Error ? cause.message : String(cause));
    if (match) return match[1] as string;
    throw cause;
  }
  throw new Error("the act returned instead of redirecting");
}

/** Everything a reader sees, tag by tag, with the markup taken away. */
const words = (html: string) =>
  html
    // AS A READER SEES IT: React writes its form-replay script inline beside the first action form.
    .replace(/<script\b[\s\S]*?<\/script>/g, "")
    .replace(/<[^>]+>/g, "\n")
    .replaceAll("&#x27;", "'")
    .replaceAll("&quot;", '"')
    .replaceAll("&amp;", "&")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

/** Every anchor on the page: its href, read as a browser reads it, and its text. */
const anchors = (html: string) =>
  [...html.matchAll(/<a\b[^>]*href="([^"]*)"[^>]*>([^<]*)<\/a>/g)].map((m): [string, string] => [
    (m[1] ?? "").replaceAll("&amp;", "&"),
    (m[2] ?? "").replaceAll("&#x27;", "'").replaceAll("&amp;", "&"),
  ]);

/** Every form on the page that posts to a server action. */
const actionForms = (html: string) =>
  html
    .split("<form")
    .slice(1)
    .map((rest) => rest.slice(0, rest.indexOf("</form>")));

/** The value of each hidden input in a form, by name. */
const hidden = (form: string): Record<string, string> =>
  Object.fromEntries([...form.matchAll(/<input[^>]*type="hidden"[^>]*name="([^"]+)"[^>]*value="([^"]*)"/g)].map((m) => [m[1] ?? "", m[2] ?? ""]));

/** The tab strip: the `<nav aria-label="Tabs">` and its words. */
function tabs(html: string): string[] {
  const start = html.indexOf('<nav aria-label="Tabs"');
  expect(start, "the tabs").toBeGreaterThanOrEqual(0);
  return words(html.slice(start, html.indexOf("</nav>", start)));
}
/** The open tab's body: everything after the tab strip. */
const body = (html: string) => {
  const start = html.indexOf('<nav aria-label="Tabs"');
  return html.slice(html.indexOf("</nav>", start) + "</nav>".length);
};

const here = (slug: string, assetId: string) => `/o/${slug}/assets/${assetId}`;

describe("/o/[slug]/assets/[assetId] — the head, the strip, the six tabs by standing, the Overview and the Offerings tab (SPEC-0005 C1c; desk chore 4)", () => {
  beforeAll(async () => {
    owner = ownerPool();
    await sweep();

    await owner.query(`insert into tenants (id, name, slug, created_at) values ($1, $2, $3, $4), ($5, $6, $7, $8)`, [
      TENANT.halford,
      NAME.halford,
      SLUG.halford,
      at(0),
      TENANT.abc,
      NAME.abc,
      SLUG.abc,
      at(1),
    ]);
    for (const [name, userId] of Object.entries(PERSON) as [Person, string][]) {
      await owner.query(`insert into users (id, email, display_name) values ($1, $2, $3)`, [userId, EMAIL[name], DISPLAY[name]]);
    }
    // Ade owns ABC; Martin owns Halford Demo and is only a seat at ABC; Mel is a plain member of Halford.
    await owner.query(`insert into memberships (tenant_id, user_id, role) values ($1, $2, 'owner'), ($3, $4, 'owner'), ($3, $5, 'member')`, [
      TENANT.abc,
      PERSON.ade,
      TENANT.halford,
      PERSON.martin,
      PERSON.mel,
    ]);
    await owner.query(
      `insert into legal_entities (id, tenant_id, legal_name, entity_kind, jurisdiction, registration_ref)
       values ($1, $2, $3, 'company', 'GB', 'C1CP0001'),
              ($4, $2, $5, 'company', 'GB', 'C1CP0002'),
              ($6, $7, $8, 'fund', 'GB', 'C1CP0003')`,
      [ENTITY.walkthrough, TENANT.halford, ENTITY_NAME.walkthrough, ENTITY.riverside, ENTITY_NAME.riverside, ENTITY.cinecity, TENANT.abc, ENTITY_NAME.cinecity],
    );
    // THE DENOMINATIONS DIVERGE (desk chore 4, addendum 3; rule 20): A and B in
    // the default, C in EUR — and C's draft priced in it, as the app would
    // have made it — so the Overview's line proves the asset's own column.
    await owner.query(
      `insert into assets (id, tenant_id, legal_entity_id, name, instrument_type, total_supply, denomination_currency, created_at)
       values ($1, $2, $3, $4, 'equity_share', 5000, 'GBP', $5),
              ($6, $2, $7, $8, 'bond_note', 1000, 'GBP', $9),
              ($10, $11, $12, $13, 'fund_unit', 100000, 'EUR', $14),
              ($15, $2, $3, $16, 'equity_share', 300, 'GBP', $17)`,
      [
        ASSET.a, TENANT.halford, ENTITY.walkthrough, ASSET_NAME.a, at(0),
        ASSET.b, ENTITY.riverside, ASSET_NAME.b, at(1),
        ASSET.c, TENANT.abc, ENTITY.cinecity, ASSET_NAME.c, at(2),
        ASSET.d, ASSET_NAME.d, at(3),
      ],
    );
    // B is on the chain; C's burst is in flight (a row, no id — R-6: nothing a gateway could read); A has none.
    await owner.query(
      `insert into chain_assets (id, tenant_id, asset_id, on_chain_asset_id, code, decimals, supply, burst_state)
       values ($1, $2, $3, $4, $5, 0, 1000, 'complete'), ($6, $7, $8, null, $9, 0, 100000, 'creating')`,
      [CHAIN.b, TENANT.halford, ASSET.b, CHAIN.onChainAssetId, CHAIN.code, CHAIN.c, TENANT.abc, ASSET.c, CHAIN.codeC],
    );
    await owner.query(`insert into marketplaces (id, tenant_id, name, slug) values ($1, $2, $3, $4), ($5, $6, $7, $8)`, [
      VENUE.halford.id,
      TENANT.halford,
      VENUE.halford.name,
      VENUE.halford.slug,
      VENUE.abc.id,
      TENANT.abc,
      VENUE.abc.name,
      VENUE.abc.slug,
    ]);
    // HALFORD'S LIBRARY: the two A pins, one labelled and one not, and a shelved version nobody pins.
    const definition = JSON.stringify({
      allowedJurisdictions: ["GB"],
      investorCategories: ["professional"],
      minInvestment: { minor: "1", currency: "GBP" },
      maxInvestment: { minor: "100000000", currency: "GBP" },
    });
    for (const [version, label, status, hours] of [
      [RULESET.professional.version, RULESET.professional.label, "available", 10],
      [RULESET.unlabelled.version, RULESET.unlabelled.label, "available", 11],
      [RULESET.archived.version, RULESET.archived.label, "archived", 12],
    ] as const) {
      await owner.query(`insert into rulesets (tenant_id, version, definition, status, label, created_at) values ($1, $2, $3::jsonb, $4, $5, $6)`, [
        TENANT.halford,
        version,
        definition,
        status,
        label,
        at(hours),
      ]);
    }
    // A's two offerings are live, pinned to the two versions; B's and C's are drafts.
    await owner.query(
      `insert into offerings (id, tenant_id, asset_id, marketplace_id, name, status, price_per_token_minor, currency, tokens_offered, ruleset_version, created_at)
       values ($1, $2, $3, $4, $5, 'live', 150, 'GBP', 100, $6, $7),
              ($8, $2, $3, $4, $9, 'live', 175, 'GBP', 50, $10, $11),
              ($12, $2, $13, $4, $14, 'draft', 250, 'GBP', 10, null, $15),
              ($16, $17, $18, $19, $20, 'draft', 300, 'EUR', 20, null, $21)`,
      [
        OFFERING.a, TENANT.halford, ASSET.a, VENUE.halford.id, OFFERING_NAME.a, RULESET.professional.version, at(15),
        OFFERING.a2, OFFERING_NAME.a2, RULESET.unlabelled.version, at(17),
        OFFERING.b, ASSET.b, OFFERING_NAME.b, at(16),
        OFFERING.c, TENANT.abc, ASSET.c, VENUE.abc.id, OFFERING_NAME.c, at(18),
      ],
    );
    // THE SEATS, inserted newest-first on B so the heap's order is not the
    // grant order: Martin's issuer seat on B is the oldest live grant, Rex's
    // revoked one older still. On A, Martin's mediator seat precedes his
    // issuer seat.
    for (const [tenantId, assetId, userId, role, grantedBy, hours, revoked] of [
      [TENANT.halford, ASSET.b, PERSON.priya, "auditor", PERSON.martin, 12, false],
      [TENANT.halford, ASSET.b, PERSON.priya, "mediator", PERSON.martin, 11, false],
      [TENANT.halford, ASSET.b, PERSON.martin, "issuer", PERSON.martin, 10, false],
      [TENANT.halford, ASSET.b, PERSON.rex, "auditor", PERSON.martin, 9, true],
      [TENANT.halford, ASSET.a, PERSON.martin, "mediator", PERSON.martin, 1, false],
      [TENANT.halford, ASSET.a, PERSON.martin, "issuer", PERSON.martin, 2, false],
      [TENANT.halford, ASSET.a, PERSON.tom, "auditor", PERSON.martin, 3, false],
      [TENANT.abc, ASSET.c, PERSON.priya, "mediator", PERSON.ade, 20, false],
      [TENANT.abc, ASSET.c, PERSON.martin, "issuer", PERSON.ade, 21, false],
    ] as const) {
      await owner.query(
        `insert into seats (tenant_id, asset_id, user_id, role, granted_by, granted_at, revoked_at, revoked_by)
         values ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [tenantId, assetId, userId, role, grantedBy, at(hours), revoked ? at(50 + hours) : null, revoked ? grantedBy : null],
      );
    }
  });

  afterAll(async () => {
    try {
      await sweep();
      const { rows } = await owner.query(
        `select (select count(*) from tenants where slug like 'c1c-asset-page-%' or id::text like 'a55e7a9e-%')::int as tenants,
                (select count(*) from users where email like '%@c1c-asset-page.invalid' or id::text like 'a55e7a9e-%')::int as users,
                (select count(*) from chain_assets where code like 'C1CPAGE%' or id::text like 'a55e7a9e-%')::int as chain,
                (select count(*) from rulesets where label like 'C1c Page%' or version like 'c1c.%')::int as rulesets`,
      );
      expect(rows, "this file leaves nothing behind").toEqual([{ tenants: 0, users: 0, chain: 0, rulesets: 0 }]);
    } finally {
      await owner.end();
    }
  });

  it("sends a visitor with no session to sign in, before anything about the route is decided", async () => {
    await expect(open(null, SLUG.halford, ASSET.a)).rejects.toThrow("NEXT_REDIRECT /sign-in");
    await expect(open(null, SLUG.nowhere, ASSET.nobody)).rejects.toThrow("NEXT_REDIRECT /sign-in");
  });

  it("1 · the forged route — another operator's asset, an id that is nobody's, an id that is not one and a slug that is nobody's are the one refusal, the desk's own", async () => {
    await expect(open("priya", SLUG.abc, ASSET.a)).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(open("priya", SLUG.halford, ASSET.nobody)).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(open("priya", SLUG.halford, "not-an-id")).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(open("priya", SLUG.nowhere, ASSET.a)).rejects.toThrow("NEXT_NOT_FOUND");
    // A stranger, anywhere; a seat elsewhere in the operator is not admission either.
    await expect(open("stranger", SLUG.halford, ASSET.a)).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(open("tom", SLUG.halford, ASSET.b)).rejects.toThrow("NEXT_NOT_FOUND");

    // And what Next renders for it is the desk's refusal, to the byte.
    const refusal = renderToStaticMarkup(<AssetNotFound />);
    expect(words(refusal)).toEqual([REFUSAL]);
    expect(refusal).toBe(renderToStaticMarkup(<DeskNotFound />));
  });

  it("2 · the head — the owner's crumb is the asset's ancestors, every step a link, then the name once as the h1 and the card's line; a seat holder has no crumb (desk chore 4)", async () => {
    const martin = await open("martin", SLUG.halford, ASSET.a);
    expect(words(martin).slice(0, 5)).toEqual([ISSUER_WORDS.legalEntities, ASSET_WORDS.crumb, ENTITY_NAME.walkthrough, ASSET_NAME.a, CARD_LINE.a]);
    const crumb = martin.slice(martin.indexOf('<nav aria-label="Breadcrumb"'), martin.indexOf("</nav>", martin.indexOf('<nav aria-label="Breadcrumb"')));
    expect(anchors(crumb)).toEqual([
      [`/o/${SLUG.halford}/entities`, ISSUER_WORDS.legalEntities],
      [`/o/${SLUG.halford}/entities/${ENTITY.walkthrough}`, ENTITY_NAME.walkthrough],
    ]);
    expect(martin).toMatch(new RegExp(`<h1[^>]*>${ASSET_NAME.a}</h1>`));
    expect(martin.match(/<h1\b/g)).toHaveLength(1);
    // Ade at ABC: ABC's own entity.
    expect(words(await open("ade", SLUG.abc, ASSET.c)).slice(0, 5)).toEqual([
      ISSUER_WORDS.legalEntities,
      ASSET_WORDS.crumb,
      ENTITY_NAME.cinecity,
      ASSET_NAME.c,
      CARD_LINE.c,
    ]);

    // A SEAT HOLDER — no crumb: their way in is the menu's YOUR ASSETS.
    const priya = await open("priya", SLUG.halford, ASSET.b);
    expect(priya).not.toContain("Breadcrumb");
    expect(words(priya).slice(0, 2)).toEqual([ASSET_NAME.b, CARD_LINE.b]);
    // And a seat at ABC — Martin's issuer seat on C — is a seat holder there, whatever he owns at Halford.
    expect(await open("martin", SLUG.abc, ASSET.c)).not.toContain("Breadcrumb");
  });

  it("3 · the six tabs by standing — each live by its rule, each ghost saying why, a live list tab its count from the database and a ghost none; the page opens on Overview (desk chore 4; desk chore 5)", async () => {
    const live = (tab: TabName) => TAB[tab];
    // THE COUNTS, READ FROM THE DATABASE (desk chore 5, §3.7) — never assumed: the asset's offerings, and its orders across them.
    const counted = async (assetId: string) => {
      const { rows } = await owner.query<{ offerings: number; orders: number }>(
        `select (select count(*) from offerings where asset_id = $1)::int as offerings,
                (select count(*) from orders o join offerings f on f.id = o.offering_id where f.asset_id = $1)::int as orders`,
        [assetId],
      );
      return rows[0]!;
    };
    const [a, c] = [await counted(ASSET.a), await counted(ASSET.c)];
    // THE DECOY WINS FOR A COUNT OF THE OPERATOR'S OFFERINGS: B's draft is Halford's too, so A's label would say one more.
    const { rows: halford } = await owner.query<{ n: number }>(`select count(*)::int as n from offerings where tenant_id = $1`, [TENANT.halford]);
    expect(halford[0]!.n, "the operator's offerings outnumber A's").toBeGreaterThan(a.offerings);
    const offeringsTab = (n: number) => `${TAB.offerings} · ${n}`;
    const ordersTab = (n: number) => `${TAB.orders} · ${n}`;
    // THE OWNER WITH NO SEAT — Ade on C: Overview, Offerings, Orders and Settlements; the two seats' tabs ghosts.
    expect(tabs(await open("ade", SLUG.abc, ASSET.c))).toEqual([
      live("overview"),
      offeringsTab(c.offerings),
      ordersTab(c.orders),
      live("settlements"),
      GHOST.mediate(),
      GHOST.audit(),
    ]);
    // THE ISSUER SEAT — Martin on C at ABC, where he owns nothing: Overview, Offerings, Orders.
    expect(tabs(await open("martin", SLUG.abc, ASSET.c))).toEqual([
      live("overview"),
      offeringsTab(c.offerings),
      ordersTab(c.orders),
      GHOST.settlements(),
      GHOST.mediate(),
      GHOST.audit(),
    ]);
    // A MEDIATOR — Priya on C: Overview and Mediate.
    expect(tabs(await open("priya", SLUG.abc, ASSET.c))).toEqual([
      live("overview"),
      GHOST.offerings(),
      GHOST.orders(),
      GHOST.settlements(),
      live("mediate"),
      GHOST.audit(),
    ]);
    // AN AUDITOR — Tom on A: Overview and Audit.
    expect(tabs(await open("tom", SLUG.halford, ASSET.a))).toEqual([
      live("overview"),
      GHOST.offerings(),
      GHOST.orders(),
      GHOST.settlements(),
      GHOST.mediate(),
      live("audit"),
    ]);
    // A PLAIN MEMBER — Mel on A: Overview alone.
    expect(tabs(await open("mel", SLUG.halford, ASSET.a))).toEqual([
      live("overview"),
      GHOST.offerings(),
      GHOST.orders(),
      GHOST.settlements(),
      GHOST.mediate(),
      GHOST.audit(),
    ]);
    // THE OWNER WHO HOLDS SEATS — Martin on A: all but Audit.
    const martin = await open("martin", SLUG.halford, ASSET.a);
    expect(tabs(martin)).toEqual([
      live("overview"),
      offeringsTab(a.offerings),
      ordersTab(a.orders),
      live("settlements"),
      live("mediate"),
      GHOST.audit(),
    ]);
    // OVERVIEW OPENS: it is the page's own link, marked; every other live tab a link by its name; a ghost no link.
    const nav = martin.slice(martin.indexOf('<nav aria-label="Tabs"'), martin.indexOf("</nav>", martin.indexOf('<nav aria-label="Tabs"')));
    expect(nav).toMatch(new RegExp(`<a [^>]*aria-current="page"[^>]*>${live("overview")}</a>`));
    expect(anchors(nav)).toEqual([
      [`${here(SLUG.halford, ASSET.a)}?tab=overview`, live("overview")],
      [`${here(SLUG.halford, ASSET.a)}?tab=offerings`, offeringsTab(a.offerings)],
      [`${here(SLUG.halford, ASSET.a)}?tab=orders`, ordersTab(a.orders)],
      [`${here(SLUG.halford, ASSET.a)}?tab=settlements`, live("settlements")],
      [`${here(SLUG.halford, ASSET.a)}?tab=mediate`, live("mediate")],
    ]);
    // THE ROW AS THE DRAWING (desk chore 5, addendum 3): one rule beneath the whole row; the open tab over its
    // own; every label a block padded to sit on the rule, link and ghost alike; no underline anywhere in the row.
    expect(nav).toMatch(/<ul class="[^"]*\bborder-b border-neutral-300\b[^"]*">/);
    expect(nav).toMatch(new RegExp(`<a [^>]*aria-current="page" class="[^"]*\\bborder-b-2 border-neutral-900\\b[^"]*">${live("overview")}</a>`));
    const labels = [...nav.matchAll(/<(?:a|span)\b[^>]*class="([^"]*)"/g)].map((match) => match[1] ?? "");
    expect(labels, "five links and the Audit ghost").toHaveLength(6);
    for (const label of labels) expect(label.split(" ")).toEqual(expect.arrayContaining(["block", "pb-2"]));
    expect(nav).not.toContain("underline");
  });

  it("4 · the Issue tab is retired — its link and its word gone; an old picture's ?tab=issue opens Overview and keeps the rest of its query (desk chore 4)", async () => {
    expect(Object.keys(ASSET_WORDS), "the retired link's word").not.toContain("issuance");
    // ?tab=issue&msg=failed: Overview opens and says the page-wide banner — `tab` fails alone, not the whole
    // query. (The ghosts' toggle proved it until desk chore 5's addendum 3 took the toggle; the message proves it now.)
    const old = await open("priya", SLUG.halford, ASSET.b, { tab: "issue", msg: "failed" });
    expect(tabs(old)).toEqual([TAB.overview, GHOST.offerings(), GHOST.orders(), GHOST.settlements(), TAB.mediate, TAB.audit]);
    expect(old).toMatch(new RegExp(`<a [^>]*aria-current="page"[^>]*>${TAB.overview}</a>`));
    expect(words(body(old))).toContain(BANNERS.failed.text);
    for (const person of ["martin", "priya", "tom", "mel"] as const) {
      const html = await open(person, SLUG.halford, person === "priya" ? ASSET.b : ASSET.a, { tab: "issue" });
      expect(html, person).not.toContain(RETIRED_ISSUANCE_LINK);
      expect(anchors(html).filter(([href]) => href.endsWith("/issuance")), person).toEqual([]);
    }
  });

  it("5 · the Overview — the chain panel where tokenised; for a holder of the operator, Tokenize where nothing is in flight and the burst's own word where it is; for a seat, neither form nor in-flight word (desk chore 4)", async () => {
    // A, NOT TOKENISED, NOTHING IN FLIGHT — the owner: the Tokenize form, the whole supply shown and not typed.
    const a = await open("martin", SLUG.halford, ASSET.a);
    const tokenize = actionForms(a).filter((form) => form.includes('name="tokenizeAssetId"'));
    expect(tokenize, "the Tokenize form").toHaveLength(1);
    expect(hidden(tokenize[0] as string)).toEqual({ slug: SLUG.halford, tokenizeAssetId: ASSET.a });
    expect(tokenize[0]).not.toMatch(/name="tokenizeSupply"/);
    expect(words(body(a))).toContain("5,000");
    expect(a).not.toContain("Chain asset id");
    // THE ROW (desk chore 6, §3.1, §6.1): the Seats card first, the Tokenize form in the right cell, as the tab drew it.
    expect(overviewRow(a).right).toMatch(/name="tokenizeAssetId"/);

    // B, TOKENISED — the owner and a seat alike: the panel, no form.
    for (const person of ["martin", "priya"] as const) {
      const b = await open(person, SLUG.halford, ASSET.b);
      expect(words(body(b)), person).toContain("Chain asset id");
      expect(words(body(b)), person).toContain(String(CHAIN.onChainAssetId));
      expect(b, person).not.toContain('name="tokenizeAssetId"');
      expect(words(overviewRow(b).right), person).toContain("Chain asset id");
    }

    // C, IN FLIGHT — the owner: the burst's own word, no form (addendum 1, B3: never Tokenize mid-burst).
    const c = await open("ade", SLUG.abc, ASSET.c);
    expect(words(body(c))).toContain("tokenizing — creating");
    expect(c).not.toContain('name="tokenizeAssetId"');
    expect(c).not.toContain("Chain asset id");
    expect(words(overviewRow(c).right)).toEqual(["tokenizing — creating"]);

    // A SEAT ON AN UNTOKENISED ASSET — Tom on A, Martin's seat on C: no form, no in-flight word; the head says "not yet tokenised".
    for (const [person, slug, assetId] of [
      ["tom", SLUG.halford, ASSET.a],
      ["martin", SLUG.abc, ASSET.c],
    ] as const) {
      const seat = await open(person, slug, assetId);
      expect(seat, person).not.toContain('name="tokenizeAssetId"');
      expect(words(body(seat)).join("\n"), person).not.toContain("tokenizing");
      // THE RIGHT CELL EMPTY, the two columns kept (addendum 1, A4): the card the same width for every reader.
      expect(words(overviewRow(seat).right), person).toEqual([]);
    }
  });

  it("6 · the Overview's Rulesets in use — each version this asset's live offerings pin, its label and the offerings under it; a link to the library for a holder of the operator, the words alone for a seat (desk chore 4)", async () => {
    const line = (label: string, version: string, offerings: string[]) => `${label} · ${version} — ${offerings.join(", ")}`;
    const professional = line(RULESET.professional.label, RULESET.professional.version, [OFFERING_NAME.a]);
    const unlabelled = line(ISSUER_WORDS.unlabelled, RULESET.unlabelled.version, [OFFERING_NAME.a2]);

    const owner = await open("martin", SLUG.halford, ASSET.a);
    const said = words(body(owner));
    expect(said.slice(said.indexOf(ISSUER_WORDS.rulesetsInUse))).toEqual([ISSUER_WORDS.rulesetsInUse, professional, unlabelled]);
    expect(anchors(body(owner))).toEqual(
      expect.arrayContaining([
        [`/o/${SLUG.halford}/rulesets#${RULESET.professional.version}`, professional],
        [`/o/${SLUG.halford}/rulesets#${RULESET.unlabelled.version}`, unlabelled],
      ]),
    );
    // The shelved version, pinned by nothing here, is not "in use".
    expect(owner).not.toContain(RULESET.archived.label);

    // A SEAT — Tom on A: the same lines, no link (the library would refuse him).
    const tom = await open("tom", SLUG.halford, ASSET.a);
    const tomSaid = words(body(tom));
    expect(tomSaid.slice(tomSaid.indexOf(ISSUER_WORDS.rulesetsInUse))).toEqual([ISSUER_WORDS.rulesetsInUse, professional, unlabelled]);
    expect(anchors(tom).filter(([href]) => href.includes("/rulesets"))).toEqual([]);

    // B's one offering is a draft: nothing in use, said so.
    const b = words(body(await open("martin", SLUG.halford, ASSET.b)));
    expect(b.slice(b.indexOf(ISSUER_WORDS.rulesetsInUse))).toEqual([ISSUER_WORDS.rulesetsInUse, ASSET_WORDS.noOfferings]);
  });

  it("14 · the Overview's denomination — one line for everyone the page admits, in the asset's own currency, beneath the panel or the Tokenize form and above Rulesets in use (desk chore 4, addendum 3)", async () => {
    const denominated = (code: string, symbol: string) =>
      `Denominated in ${code} (${symbol}) — the currency every offering of this asset must be priced in`;
    const beforeRulesets = (said: string[]) => said[said.indexOf(ISSUER_WORDS.rulesetsInUse) - 1];

    // THE OWNER ON A — beneath the Tokenize form — and TOM, A's auditor, who sees no form.
    const martin = words(body(await open("martin", SLUG.halford, ASSET.a)));
    expect(beforeRulesets(martin)).toBe(denominated("GBP", "£"));
    expect(martin.lastIndexOf("Tokenize")).toBeLessThan(martin.indexOf(denominated("GBP", "£")));
    expect(beforeRulesets(words(body(await open("tom", SLUG.halford, ASSET.a)))), "tom").toBe(denominated("GBP", "£"));

    // PRIYA ON B, TOKENISED — beneath the chain panel.
    const priya = words(body(await open("priya", SLUG.halford, ASSET.b)));
    expect(beforeRulesets(priya)).toBe(denominated("GBP", "£"));
    expect(priya.indexOf("Chain asset id")).toBeLessThan(priya.indexOf(denominated("GBP", "£")));

    // THE ASSET'S OWN CURRENCY, NEVER THE DEFAULT: C is denominated in EUR — Ade, its owner, and Priya, its mediator.
    for (const person of ["ade", "priya"] as const) {
      const html = await open(person, SLUG.abc, ASSET.c);
      expect(beforeRulesets(words(body(html))), person).toBe(denominated("EUR", "€"));
      expect(html, person).not.toContain("Denominated in GBP");
    }
  });

  it("7 · the Offerings tab — a table, one row per offering of this asset: the stored word, the name a link beneath the asset for anything but a draft, the price through the ledger, the tokens, the pin, the mediator cell; a draft's Publish a link to its own page for a holder of the operator, never for the issuer seat; no form on the tab (desk chore 4; desk chore 5)", async () => {
    const price = (minor: bigint, currency: string) => formatMoney({ amount: minor, currency: assertCurrency(currency) });
    const offeringAt = (slug: string, assetId: string, offeringId: string) => `/o/${slug}/assets/${assetId}/offerings/${offeringId}`;

    // A, THE OWNER: the eight columns, the last unlabelled; two live rows, oldest first, each name a link to its page beneath the asset.
    const a = await open("martin", SLUG.halford, ASSET.a, { tab: "offerings" });
    const tableA = tableOf(body(a));
    expect(tableA?.heads, "the Offerings table's columns").toEqual([...TABLE_WORDS.offerings]);
    expect(tableA?.rows.map((row) => row.cells)).toEqual([
      ["live", OFFERING_NAME.a, VENUE.halford.name, price(150n, "GBP"), "100", RULESET.professional.version, "not required (before W1)", ""],
      ["live", OFFERING_NAME.a2, VENUE.halford.name, price(175n, "GBP"), "50", RULESET.unlabelled.version, "not required (before W1)", ""],
    ]);
    expect(anchors(body(a))).toEqual(
      expect.arrayContaining([
        [offeringAt(SLUG.halford, ASSET.a, OFFERING.a), OFFERING_NAME.a],
        [offeringAt(SLUG.halford, ASSET.a, OFFERING.a2), OFFERING_NAME.a2],
        // NEW OFFERING — a page of its own, beneath the asset; the owner's, in the card's head above the table.
        [`/o/${SLUG.halford}/assets/${ASSET.a}/offerings/new`, ISSUER_WORDS.newOffering],
      ]),
    );
    expect(body(a).indexOf(`>${ISSUER_WORDS.newOffering}</a>`), "New offering in the head").toBeLessThan(body(a).indexOf("<table"));
    // THE TAB WRITES NOTHING (the charter's §2a rule 2): an act lives on its own page.
    expect(body(a)).not.toMatch(/<form\b/);
    expect(a, "nothing of B on A's tab").not.toContain(OFFERING_NAME.b);

    // B, THE OWNER: the draft — its name no link (a draft has no orders), "—" for its pin and its mediator, and Publish to its own page.
    const b = await open("martin", SLUG.halford, ASSET.b, { tab: "offerings" });
    expect(tableOf(body(b))?.rows.map((row) => row.cells)).toEqual([
      ["draft", OFFERING_NAME.b, VENUE.halford.name, price(250n, "GBP"), "10", "—", "—", TABLE_WORDS.publish],
    ]);
    expect(anchors(b).filter(([, text]) => text === OFFERING_NAME.b)).toEqual([]);
    expect(anchors(body(b))).toContainEqual([`${offeringAt(SLUG.halford, ASSET.b, OFFERING.b)}/publish`, TABLE_WORDS.publish]);
    expect(body(b)).not.toMatch(/<form\b/);

    // C, THE ISSUER SEAT — Martin at ABC: the draft row in its own currency, its last cell empty; no Publish and no New offering — the seat reads, it does not write.
    const seat = await open("martin", SLUG.abc, ASSET.c, { tab: "offerings" });
    expect(tableOf(body(seat))?.rows.map((row) => row.cells)).toEqual([["draft", OFFERING_NAME.c, VENUE.abc.name, price(300n, "EUR"), "20", "—", "—", ""]]);
    expect(anchors(seat).filter(([href]) => href.endsWith("/publish") || href.endsWith("/offerings/new"))).toEqual([]);

    // C, ABC'S OWNER: Publish — and, no ruleset to pin at ABC, the sentence beneath the table that sends him to compile one.
    const ade = await open("ade", SLUG.abc, ASSET.c, { tab: "offerings" });
    expect(anchors(body(ade))).toContainEqual([`${offeringAt(SLUG.abc, ASSET.c, OFFERING.c)}/publish`, TABLE_WORDS.publish]);
    expect(words(body(ade)).join("\n")).toContain("Compile a ruleset first");
    expect(body(ade).indexOf("Compile a ruleset first")).toBeGreaterThan(body(ade).indexOf("</table>"));
    expect(anchors(ade)).toContainEqual([`/o/${SLUG.abc}/rulesets/new`, ISSUER_WORDS.compileRuleset]);
  });

  it("8 · the Orders and Settlements tabs where this asset has neither — said so, the Orders tab its zero and no table; Settlements its explainer and the queue's own empty line (desk chore 4; desk chore 5)", async () => {
    const ordersPage = await open("martin", SLUG.halford, ASSET.a, { tab: "orders" });
    const orders = words(body(ordersPage));
    expect(orders).toContain(ISSUER_WORDS.noOrders);
    expect(tableOf(body(ordersPage)), "no table where there are no orders").toBeNull();
    expect(tabs(ordersPage)).toContain(`${TAB.orders} · 0`);
    const settlements = words(body(await open("martin", SLUG.halford, ASSET.a, { tab: "settlements" })));
    expect(settlements).toContain(ISSUER_WORDS.settlementsExplainer);
    expect(settlements).toContain("None awaiting a verdict.");
    // Settlements is the operator's: asked for by a seat holder, Overview opens instead.
    const tom = await open("tom", SLUG.halford, ASSET.a, { tab: "settlements" });
    expect(tom).toMatch(new RegExp(`<a [^>]*aria-current="page"[^>]*>${TAB.overview}</a>`));
    expect(words(body(tom))).not.toContain(ISSUER_WORDS.settlementsExplainer);
  });

  it("9 · Mediate and Audit, untouched — Priya on B: the queue by its link, Audit by its; the open tab marked, the ghost no link", async () => {
    const mediate = await open("priya", SLUG.halford, ASSET.b, { tab: "mediate" });
    expect(words(body(mediate)).slice(0, MEDIATE_TAB.length)).toEqual([...MEDIATE_TAB]);
    expect(mediate).toMatch(new RegExp(`<a [^>]*aria-current="page"[^>]*>${TAB.mediate}</a>`));
    const audit = await open("priya", SLUG.halford, ASSET.b, { tab: "audit" });
    expect(words(body(audit))).toContain(AUDIT);
    expect(audit).not.toContain(MEDIATE);
    expect(audit).toMatch(new RegExp(`<a [^>]*aria-current="page"[^>]*>${TAB.audit}</a>`));
  });

  it("10 · the ghosts always stand — ?ghosts=hidden is a query value the page ignores as it ignores any other: nothing hidden, nothing refused, no link carrying it, no toggle (desk chore 5, addendum 3)", async () => {
    // Priya on B: Overview, Mediate and Audit live; the issuer's and the operator's tabs ghosts, saying why.
    const row = [TAB.overview, GHOST.offerings(), GHOST.orders(), GHOST.settlements(), TAB.mediate, TAB.audit];
    // The query an old picture's toggle wrote, beside none and nonsense: the same row each time — and a
    // refusal or a redirect would have thrown here, so reaching the markup is the page answering.
    for (const query of [{}, { ghosts: "hidden" }, { ghosts: "shown" }] as Record<string, string>[]) {
      const html = await open("priya", SLUG.halford, ASSET.b, query);
      expect(tabs(html), JSON.stringify(query)).toEqual(row);
      expect(html, JSON.stringify(query)).not.toContain("ghosts=");
      expect(html, JSON.stringify(query)).not.toMatch(/(hide|show) ghosts/);
    }
    // On the Audit tab: the tab stays open, the ghosts stand, no link carries the value.
    const audit = await open("priya", SLUG.halford, ASSET.b, { tab: "audit", ghosts: "hidden" });
    expect(words(body(audit))).toContain(AUDIT);
    expect(tabs(audit)).toEqual(row);
    expect(audit).toMatch(new RegExp(`<a [^>]*aria-current="page"[^>]*>${TAB.audit}</a>`));
    expect(anchors(audit).filter(([href]) => href.includes("ghosts"))).toEqual([]);
  });

  it("11 · the Overview's Seats card — one row per person, oldest grant first, the roles in their order, · you on the reader's own row and nowhere else, the link's word by standing; No seats yet. where nobody holds one; a revoked seat never on it; and nothing of the old strip left on the page (desk chore 6, §3.1, §3.2)", async () => {
    const seatsPage = (slug: string, assetId: string) => `${here(slug, assetId)}/seats`;
    // A SEAT HOLDER — Priya on B: her own row marked, All seats; Rex's revoked seat nowhere on the page.
    const b = await open("priya", SLUG.halford, ASSET.b);
    expect(seatsCard(b)).toEqual({
      rows: [[EMAIL.martin, "issuer"], ["Priya P. · you", "mediator · auditor"]],
      link: [seatsPage(SLUG.halford, ASSET.b), SEAT_WORDS.allSeats],
      empty: null,
    });
    expect(b).not.toContain(EMAIL.rex);
    // TOM ON A: Martin's mediator seat was granted before his issuer seat — the roles still read issuer · mediator.
    expect(seatsCard(await open("tom", SLUG.halford, ASSET.a))).toEqual({
      rows: [[EMAIL.martin, "issuer · mediator"], ["Tom T. · you", "auditor"]],
      link: [seatsPage(SLUG.halford, ASSET.a), SEAT_WORDS.allSeats],
      empty: null,
    });
    // THE OWNER WHO HOLDS SEATS — Martin on A: his own row marked; Manage seats.
    expect(seatsCard(await open("martin", SLUG.halford, ASSET.a))).toEqual({
      rows: [[`${EMAIL.martin} · you`, "issuer · mediator"], ["Tom T.", "auditor"]],
      link: [seatsPage(SLUG.halford, ASSET.a), SEAT_WORDS.manageSeats],
      empty: null,
    });
    // THE OWNER WITH NO SEAT — Ade on C: nobody marked.
    expect(seatsCard(await open("ade", SLUG.abc, ASSET.c))).toEqual({
      rows: [["Priya P.", "mediator"], [EMAIL.martin, "issuer"]],
      link: [seatsPage(SLUG.abc, ASSET.c), SEAT_WORDS.manageSeats],
      empty: null,
    });
    // D HOLDS NO SEAT: the one sentence and no table, the link still in the head.
    expect(seatsCard(await open("martin", SLUG.halford, ASSET.d))).toEqual({
      rows: [],
      link: [seatsPage(SLUG.halford, ASSET.d), SEAT_WORDS.manageSeats],
      empty: SEAT_WORDS.noSeats,
    });

    // NOTHING OF THE STRIP (§3.2): no seat form on any tab, no live line — and a seat key is answered by nobody here.
    for (const tab of ["overview", "offerings", "orders", "settlements", "mediate"] as const) {
      const html = await open("martin", SLUG.halford, ASSET.a, { tab });
      expect(html, tab).not.toMatch(/name="act" value="(invite|withdraw|revoke)"/);
      expect(html, tab).not.toMatch(/name="(seatId|invitationId)"/);
      expect(words(html).join("\n"), tab).not.toMatch(/^(Your seats|Seats on this asset):/m);
    }
    for (const key of ["seat_pending", "seat_held", "seat_reason", "seat_not_live", "seat_not_pending", "seat_owner_only", "seat_invalid", "seat_failed"] as const) {
      expect(words(await open("martin", SLUG.halford, ASSET.a, { msg: key })), key).not.toContain(SEAT_WORDS[key]);
    }
  });

  it("12 · the negative sweep — nothing of the other operator on a page, and no id planted here but the page's own and its links' own", async () => {
    const a = await open("martin", SLUG.halford, ASSET.a, { tab: "offerings" });
    expect(a).not.toContain("Cinecity");
    expect(a).not.toContain(NAME.abc);
    // A's own, its entity in the crumb, its offerings in their links.
    expect([ASSET.a, ENTITY.walkthrough, OFFERING.a, OFFERING.a2].reduce((rest, ownId) => rest.replaceAll(ownId, ""), a)).not.toContain(
      "a55e7a9e-",
    );
    const c = await open("ade", SLUG.abc, ASSET.c);
    expect(c).not.toContain("Walkthrough");
    expect(c).not.toContain("Riverside");
    expect(c).not.toContain(NAME.halford);
  });

  it("13 · the tabs' acts refuse what is not this asset's before anything is written, and a person the forms do not admit — answered on the tab the form was on (desk chore 4, the order §11)", async () => {
    const tabOf = (tab: string) => `${here(SLUG.halford, ASSET.a)}?tab=${tab}`;
    const publish = (offeringId: string) => ({
      slug: SLUG.halford,
      assetId: ASSET.a,
      offeringId,
      rulesetVersion: RULESET.professional.version,
      mediatorRequired: "false",
      mediatorRequirementReason: "desk chore 4's decoy",
    });
    // B'S DRAFT POSTED FROM A'S TAB — another asset's, in the same operator, with a version on the shelf: refused, never published.
    expect(await post("martin", publishDraft, publish(OFFERING.b))).toBe(`${tabOf("offerings")}&msg=offering_not_on_asset`);
    // ABC'S DRAFT — another operator's: the same refusal; nothing of ABC's is a row under Halford's desk.
    expect(await post("martin", publishDraft, publish(OFFERING.c))).toBe(`${tabOf("offerings")}&msg=offering_not_on_asset`);
    const drafts = await owner.query(`select id, status from offerings where id = any($1::uuid[]) order by id`, [[OFFERING.b, OFFERING.c]]);
    expect(drafts.rows, "both still drafts").toEqual([
      { id: OFFERING.b, status: "draft" },
      { id: OFFERING.c, status: "draft" },
    ]);

    // TOKENIZE ABC'S C FROM HALFORD — not this desk's asset: the entities list says so, and nothing is enqueued.
    expect(await post("martin", tokenizeAsset, { slug: SLUG.halford, tokenizeAssetId: ASSET.c })).toBe(
      `/o/${SLUG.halford}/entities?msg=asset_tokenize_unknown`,
    );
    const jobs = await owner.query(`select count(*)::int as n from chain_jobs where tenant_id = any($1::uuid[])`, [TENANTS]);
    expect(jobs.rows, "no chain job").toEqual([{ n: 0 }]);

    // A PERSON THE FORMS DO NOT ADMIT — Mel, a plain member; Tom, a seat — answered on the form's own tab, whose gate speaks first.
    expect(await post("mel", tokenizeAsset, { slug: SLUG.halford, tokenizeAssetId: ASSET.a })).toBe(`${tabOf("overview")}&msg=no_tenant`);
    expect(await post("tom", publishDraft, publish(OFFERING.b))).toBe(`${tabOf("offerings")}&msg=no_tenant`);
    expect(await post("tom", refuseSettlement, { slug: SLUG.halford, assetId: ASSET.a, refuseSettlementId: OFFERING.a })).toBe(
      `${tabOf("settlements")}&msg=no_tenant`,
    );
    // A REFUSAL THAT NAMES NO SETTLEMENT: its own sentence, on the tab.
    expect(await post("martin", refuseSettlement, { slug: SLUG.halford, assetId: ASSET.a, refuseSettlementId: "" })).toBe(
      `${tabOf("settlements")}&msg=settlement_refuse_invalid`,
    );
  });
});
