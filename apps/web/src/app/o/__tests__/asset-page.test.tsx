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
 * ways; B is tokenised, A is not, and C's burst is in flight, so the On
 * chain card's three states — on chain, *Tokenize*, *tokenizing — creating* —
 * are each proven where the others are absent; A's offerings are live and pinned to two versions,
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
 * for a holder of the operator and, since W4 (ruling 6.5), for the issuer seat
 * on its own asset. An old picture's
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
 * DESK CHORE 7 (the brief §3.1, §3.3, §4.2, §4.4; addendum 1, A3, A4, A6):
 * the chain panel, the Tokenize form, the burst's word, the denomination line
 * and *Rulesets in use* leave the Overview. The row's second cell is the ON
 * CHAIN CARD for everyone the page admits — on chain, four rows, its aside
 * silent in the normal state and *The evidence ›* beneath; not tokenised, one
 * row and, for a holder of the operator, *Tokenize* in its head, a link to the
 * act's own page; in flight, the burst's own word for everyone (5). Beneath
 * the row, the TERMS CARD — *denominated in*, *rules*, *units* — for everyone
 * (6, 14). The card's silence is asked of a planted observation the file owns
 * for its run: `chain_service_status` is global, and a test that left it to
 * whatever another file wrote would be asserting a wish (rule 17). The card
 * speaking is asked of the unit at the end, on planted views.
 *
 * This file's own namespace (rule 27): ids `a55e7a9e-…`, slugs
 * `c1c-asset-page-…`, addresses `…@c1c-asset-page.invalid`, the chain codes
 * `C1CPAGE…`, asset names with a `C1c Page ` prefix, the observation's
 * instance `c1c-asset-page`.
 */
import type { Pool } from "pg";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ownerPool, plantDefaultPolicies } from "@/db/__tests__/helpers";
import { assertCurrency, formatMoney } from "@/modules/ledger";
import type { ChainPanelView, ServiceObservation } from "@/modules/chain";
import { cellText, tableOf } from "@/test/markup";
import { type W4Asset, type W4Person, leftOfW4World, plantW4World, recordAsOwner, resetPolicies, sweepW4World, w4World } from "@/test/w4-world";
import { OnChainCard } from "../_components/on-chain-card";
import { BANNERS } from "../_components/shared";
import { ASSET_WORDS, ISSUER_WORDS, ON_CHAIN_WORDS, SEAT_WORDS, TABLE_WORDS, TERMS_WORDS, onChainCardView } from "../_components/words";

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
// THE SETTLEMENTS TAB'S CARD (desk chore 8a, §3.1; the drawing; desk chore 8c, the one tab, ruling 6.7) on an asset that
// holds no settlement: its title, its aside — the order, the expired holds, the open exceptions (W2) — its lead for its
// three readers, and its empty sentence.
const MEDIATE_TAB = [
  "Settlements",
  "oldest first · a case whose hold expired comes back to the top · open exceptions: 1",
  "A case referred to a person is theirs to affirm, refuse or hold from its page; a settlement raised by others awaits the operator's verdict there; the rest are the engine's.",
  "No settlements in this asset yet.",
] as const;
const MEDIATE = MEDIATE_TAB[2];
// THE AUDIT TAB'S FIRST LINE (C3; W2): the cap table's heading.
const AUDIT = "Cap table";
/** The retired Issue tab's link (desk chore 1) — gone with the page it pointed at. */
const RETIRED_ISSUANCE_LINK = "Tokenize and manage offerings on the issuance page →";
/** The Overview's retired heading (desk chore 7, §3.3) — its word gone with its list into the Terms card. */
const RETIRED_RULESETS_IN_USE = "Rulesets in use";

/**
 * THE SERVICE'S PULSE, THIS FILE'S OWN (desk chore 7; addendum 1, §0.4): a
 * `chain_service_status` row under its own instance, fresh when a case reads
 * the card, swept with the file. The table is global — what the card says
 * about the service is whatever row is freshest — so the silent state is
 * asserted only over a row this file wrote (rule 17).
 */
const PULSE = { instance: "c1c-asset-page", block: 26_419_755n, words: "26,419,755" } as const;
async function freshPulse(): Promise<void> {
  await owner.query(`update chain_service_status set heartbeat_at = now() where instance = $1`, [PULSE.instance]);
}

/** THE TABS' WORDS (desk chore 4): the six names since desk chore 9, read from their home — Mediate folded into Settlements (8c), Holders between Orders and Settlements (9). */
type TabName = Exclude<keyof typeof ASSET_WORDS.tabs, "mediate">;
const TAB = ASSET_WORDS.tabs;
const ghost = (tab: TabName, reason: string) => `${TAB[tab]} · ${reason}`;
const GHOST = {
  offerings: () => ghost("offerings", ASSET_WORDS.issuerOrAdmin),
  orders: () => ghost("orders", ASSET_WORDS.issuerOrAdmin),
  // DESK CHORE 9 (ruling 9.1, 9.3): the owner or an admin, the issuer seat, the auditor seat.
  holders: () => ghost("holders", "issuer, auditor or admin"),
  // DESK CHORE 8c (§0.3): the owner or an admin, the mediator seat, the auditor seat.
  settlements: () => ghost("settlements", "owner, mediator or auditor"),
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
 * THE OVERVIEW AS DRAWN (desk chore 6, §3.1; desk chore 7, §6.9): a row of two
 * that opens the tab — the Seats card its first cell, the On chain card its
 * second, for everyone the page admits — and the Terms card beneath it.
 * ALIGNED TO ITS TOP, each cell its own height (`items-start`): the drawing's
 * two cards share a top and not a bottom.
 */
function overview(html: string): { right: string; terms: string } {
  const opening = '<div class="grid items-start gap-5 md:grid-cols-2">';
  const grid = html.indexOf(opening);
  expect(grid, "the Overview's row").toBeGreaterThan(-1);
  expect(html.indexOf('<section aria-label="Seats"', grid), "the Seats card opens the row").toBe(grid + opening.length);
  const seatsEnd = html.indexOf("</section>", grid) + "</section>".length;
  const terms = html.indexOf('<section aria-label="Terms"', seatsEnd);
  expect(terms, "the Terms card, beneath the row").toBeGreaterThan(seatsEnd);
  return { right: html.slice(seatsEnd, terms), terms: html.slice(terms, html.indexOf("</section>", terms) + "</section>".length) };
}

/** A record card's rows, each `dt` and its `dd` as a reader reads them. */
const recordRows = (markup: string): [string, string][] =>
  [...markup.matchAll(/<dt\b[^>]*>([\s\S]*?)<\/dt>\s*<dd\b[^>]*>([\s\S]*?)<\/dd>/g)].map((m) => [cellText(m[1] ?? ""), cellText(m[2] ?? "")]);

/**
 * THE ON CHAIN CARD (desk chore 7, §3.1), as a reader reads it: the aside in
 * its head after the title — its words and its links — its rows, and the
 * link beneath them. Asked of the markup, never of a prop (R-33).
 */
function onChainCard(html: string): { aside: string; asideLinks: [string, string][]; rows: [string, string][]; after: [string, string][]; markup: string } {
  const start = html.indexOf('<section aria-label="On chain"');
  expect(start, "the On chain card").toBeGreaterThan(-1);
  const markup = html.slice(start, html.indexOf("</section>", start) + "</section>".length);
  const list = markup.indexOf("<dl");
  expect(list, "the On chain card's rows").toBeGreaterThan(-1);
  const head = markup.slice(markup.indexOf("</h2>") + "</h2>".length, list);
  return {
    aside: words(head).join(" "),
    asideLinks: anchors(head),
    rows: recordRows(markup),
    after: anchors(markup.slice(markup.indexOf("</dl>"))),
    markup,
  };
}

/** THE TERMS CARD (desk chore 7, §3.3), as a reader reads it: its rows, the *rules* row's lines word by word, and its links. */
function termsCard(html: string): { rows: [string, string][]; rules: string[]; links: [string, string][] } {
  const start = html.indexOf('<section aria-label="Terms"');
  expect(start, "the Terms card").toBeGreaterThan(-1);
  const markup = html.slice(start, html.indexOf("</section>", start) + "</section>".length);
  const rules = [...markup.matchAll(/<dt\b[^>]*>([\s\S]*?)<\/dt>\s*<dd\b[^>]*>([\s\S]*?)<\/dd>/g)].find((m) => cellText(m[1] ?? "") === TERMS_WORDS.keys.rules);
  expect(rules, "the Terms card's rules row").toBeDefined();
  return { rows: recordRows(markup), rules: words((rules as RegExpMatchArray)[2] ?? ""), links: anchors(markup) };
}

let owner: Pool;

async function sweep(): Promise<void> {
  // EVENTS FIRST (desk chore 4): a regressed act — a publish that should have been refused — writes one, and must leave nothing behind (rule 10).
  for (const table of ["events", "chain_assets", "seats", "offerings", "rulesets", "marketplaces", "asset_policies", "assets", "legal_entities", "memberships"]) {
    await owner.query(`delete from ${table} where tenant_id = any($1::uuid[])`, [TENANTS]);
  }
  await owner.query(`delete from tenants where id = any($1::uuid[])`, [TENANTS]);
  await owner.query(`delete from users where id = any($1::uuid[])`, [PEOPLE]);
  await owner.query(`delete from chain_service_status where instance = $1`, [PULSE.instance]);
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
    // W4 (addendum 1, A): each asset's v1, as 0064 would have written it — `permit`, the platform's.
    await plantDefaultPolicies(owner, [TENANT.halford, TENANT.abc]);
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
    // THE PULSE (desk chore 7): a live worker's row, synced to a block, its roots matched and young — the card's normal state.
    await owner.query(
      `insert into chain_service_status
         (instance, runtime_spec_version, dart_rev, vendored_spec_version, version_pair_at, version_pair_by,
          last_synced_block, root_matches, account_root_age_seconds, asset_root_age_seconds, heartbeat_at)
       values ($1, 8001020, '76f766f7aa11bb22cc33dd44ee55ff6677889900', 8001020, now(), 'serve', $2, true, 112, 532, now())`,
      [PULSE.instance, PULSE.block.toString()],
    );
  });

  afterAll(async () => {
    try {
      await sweep();
      const { rows } = await owner.query(
        `select (select count(*) from tenants where slug like 'c1c-asset-page-%' or id::text like 'a55e7a9e-%')::int as tenants,
                (select count(*) from users where email like '%@c1c-asset-page.invalid' or id::text like 'a55e7a9e-%')::int as users,
                (select count(*) from chain_assets where code like 'C1CPAGE%' or id::text like 'a55e7a9e-%')::int as chain,
                (select count(*) from rulesets where label like 'C1c Page%' or version like 'c1c.%')::int as rulesets,
                (select count(*) from chain_service_status where instance = 'c1c-asset-page')::int as pulse`,
      );
      expect(rows, "this file leaves nothing behind").toEqual([{ tenants: 0, users: 0, chain: 0, rulesets: 0, pulse: 0 }]);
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
    // DESK CHORE 9: SIX — Holders between Orders and Settlements, for the owner or an admin, the issuer seat or the
    // auditor seat; no asset of this world carries a register, so a live Holders carries no count (addendum 1, A).
    // THE OWNER WITH NO SEAT — Ade on C: Overview, Offerings, Orders, Holders and Settlements; Audit, a seat's, a ghost.
    expect(tabs(await open("ade", SLUG.abc, ASSET.c))).toEqual([
      live("overview"),
      offeringsTab(c.offerings),
      ordersTab(c.orders),
      live("holders"),
      live("settlements"),
      GHOST.audit(),
    ]);
    // THE ISSUER SEAT — Martin on C at ABC, where he owns nothing: Overview, Offerings, Orders, Holders; no reader of the settlements (ruling 6.2).
    expect(tabs(await open("martin", SLUG.abc, ASSET.c))).toEqual([
      live("overview"),
      offeringsTab(c.offerings),
      ordersTab(c.orders),
      live("holders"),
      GHOST.settlements(),
      GHOST.audit(),
    ]);
    // A MEDIATOR — Priya on C: Overview and Settlements (desk chore 8c); the register is no mediator's (ruling 9.1).
    expect(tabs(await open("priya", SLUG.abc, ASSET.c))).toEqual([
      live("overview"),
      GHOST.offerings(),
      GHOST.orders(),
      GHOST.holders(),
      live("settlements"),
      GHOST.audit(),
    ]);
    // AN AUDITOR — Tom on A: Overview, Holders (ruling 9.1), Settlements (ruling 6.1) and Audit.
    expect(tabs(await open("tom", SLUG.halford, ASSET.a))).toEqual([
      live("overview"),
      GHOST.offerings(),
      GHOST.orders(),
      live("holders"),
      live("settlements"),
      live("audit"),
    ]);
    // A PLAIN MEMBER — Mel on A: Overview alone.
    expect(tabs(await open("mel", SLUG.halford, ASSET.a))).toEqual([
      live("overview"),
      GHOST.offerings(),
      GHOST.orders(),
      GHOST.holders(),
      GHOST.settlements(),
      GHOST.audit(),
    ]);
    // THE OWNER WHO HOLDS SEATS — Martin on A: all but Audit.
    const martin = await open("martin", SLUG.halford, ASSET.a);
    expect(tabs(martin)).toEqual([
      live("overview"),
      offeringsTab(a.offerings),
      ordersTab(a.orders),
      live("holders"),
      live("settlements"),
      GHOST.audit(),
    ]);
    // OVERVIEW OPENS: it is the page's own link, marked; every other live tab a link by its name; a ghost no link.
    const nav = martin.slice(martin.indexOf('<nav aria-label="Tabs"'), martin.indexOf("</nav>", martin.indexOf('<nav aria-label="Tabs"')));
    expect(nav).toMatch(new RegExp(`<a [^>]*aria-current="page"[^>]*>${live("overview")}</a>`));
    expect(anchors(nav)).toEqual([
      [`${here(SLUG.halford, ASSET.a)}?tab=overview`, live("overview")],
      [`${here(SLUG.halford, ASSET.a)}?tab=offerings`, offeringsTab(a.offerings)],
      [`${here(SLUG.halford, ASSET.a)}?tab=orders`, ordersTab(a.orders)],
      [`${here(SLUG.halford, ASSET.a)}?tab=holders`, live("holders")],
      [`${here(SLUG.halford, ASSET.a)}?tab=settlements`, live("settlements")],
    ]);
    // THE ROW AS THE DRAWING (desk chore 5, addendum 3): one rule beneath the whole row; the open tab over its
    // own; every label a block padded to sit on the rule, link and ghost alike; no underline anywhere in the row.
    expect(nav).toMatch(/<ul class="[^"]*\bborder-b border-neutral-300\b[^"]*">/);
    expect(nav).toMatch(new RegExp(`<a [^>]*aria-current="page" class="[^"]*\\bborder-b-2 border-neutral-900\\b[^"]*">${live("overview")}</a>`));
    const labels = [...nav.matchAll(/<(?:a|span)\b[^>]*class="([^"]*)"/g)].map((match) => match[1] ?? "");
    expect(labels, "five links and the Audit ghost (desk chore 9: Holders among the links)").toHaveLength(6);
    for (const label of labels) expect(label.split(" ")).toEqual(expect.arrayContaining(["block", "pb-2"]));
    expect(nav).not.toContain("underline");
  });

  it("4 · the Issue tab is retired — its link and its word gone; an old picture's ?tab=issue opens Overview and keeps the rest of its query (desk chore 4)", async () => {
    expect(Object.keys(ASSET_WORDS), "the retired link's word").not.toContain("issuance");
    // ?tab=issue&msg=failed: Overview opens and says the page-wide banner — `tab` fails alone, not the whole
    // query. (The ghosts' toggle proved it until desk chore 5's addendum 3 took the toggle; the message proves it now.)
    const old = await open("priya", SLUG.halford, ASSET.b, { tab: "issue", msg: "failed" });
    expect(tabs(old)).toEqual([TAB.overview, GHOST.offerings(), GHOST.orders(), TAB.holders, TAB.settlements, TAB.audit]);
    expect(old).toMatch(new RegExp(`<a [^>]*aria-current="page"[^>]*>${TAB.overview}</a>`));
    expect(words(body(old))).toContain(BANNERS.failed.text);
    for (const person of ["martin", "priya", "tom", "mel"] as const) {
      const html = await open(person, SLUG.halford, person === "priya" ? ASSET.b : ASSET.a, { tab: "issue" });
      expect(html, person).not.toContain(RETIRED_ISSUANCE_LINK);
      expect(anchors(html).filter(([href]) => href.endsWith("/issuance")), person).toEqual([]);
    }
  });

  it("5 · the Overview's On chain card — on chain, four rows, the aside silent and the link to the evidence, for the owner and a seat alike; not tokenised, the holder's Tokenize link and a seat's nothing; in flight, the burst's word for everyone; no Tokenize form on the Overview, and the right cell never empty (desk chore 7, §3.1; addendum 1, A3, A6)", async () => {
    await freshPulse();
    const evidenceUrl = (slug: string, assetId: string) => `${here(slug, assetId)}/evidence`;
    const tokenizeUrl = (slug: string, assetId: string) => `${here(slug, assetId)}/tokenize`;
    const notTokenised: [string, string][] = [[ON_CHAIN_WORDS.keys.chainAsset, ON_CHAIN_WORDS.notTokenised]];

    // B, ON CHAIN — the owner and a seat alike: the four rows, the aside silent, the link to the evidence, no form.
    for (const person of ["martin", "priya"] as const) {
      const b = await open(person, SLUG.halford, ASSET.b);
      const card = onChainCard(b);
      expect(card.rows, person).toEqual([
        [ON_CHAIN_WORDS.keys.chainAsset, `#${CHAIN.onChainAssetId} · ${CHAIN.code}`],
        // NOT YET READ BACK: B's row records no chain-reported supply — the second source, never assumed to agree.
        [ON_CHAIN_WORDS.keys.supply, "1,000 tokens · not yet read back from the chain"],
        // THE STATE WORD ALONE: B's row was written without its completion clock (addendum 1, §0.10).
        [ON_CHAIN_WORDS.keys.burst, "complete"],
        [ON_CHAIN_WORDS.keys.settlements, ON_CHAIN_WORDS.noneYet],
      ]);
      expect(card.aside, person).toBe(`as of block ${PULSE.words} · under a minute ago`);
      expect(card.after, person).toEqual([[evidenceUrl(SLUG.halford, ASSET.b), ON_CHAIN_WORDS.evidence]]);
      // SILENT IN THE NORMAL STATE (rule 7), asked of the markup: no amber anywhere on B's Overview.
      expect(body(b), person).not.toMatch(/\bamber-/);
      expect(b, person).not.toContain('name="tokenizeAssetId"');
      expect(overview(b).right, person).toContain('<section aria-label="On chain"');
    }

    // A, NOT TOKENISED, NOTHING IN FLIGHT — the owner: one row, *Tokenize* in the card's head, a link to the act's own page.
    const a = await open("martin", SLUG.halford, ASSET.a);
    expect(onChainCard(a).rows).toEqual(notTokenised);
    expect(onChainCard(a).asideLinks).toEqual([[tokenizeUrl(SLUG.halford, ASSET.a), ON_CHAIN_WORDS.tokenize]]);
    expect(onChainCard(a).after, "no evidence where nothing is on chain").toEqual([]);
    // NO FORM POSTING tokenizeAsset ON THE OVERVIEW ANY MORE (the brief §4.2): the act is a page of its own.
    expect(actionForms(a).filter((form) => form.includes('name="tokenizeAssetId"'))).toEqual([]);
    expect(a).not.toContain('name="tokenizeAssetId"');

    // A SEAT, AND A PLAIN MEMBER, ON AN UNTOKENISED ASSET — Tom and Mel on A: the row, nothing in the head, no link to the act.
    for (const person of ["tom", "mel"] as const) {
      const html = await open(person, SLUG.halford, ASSET.a);
      expect(onChainCard(html).rows, person).toEqual(notTokenised);
      expect(onChainCard(html).aside, person).toBe("");
      expect(anchors(html).filter(([href]) => href === tokenizeUrl(SLUG.halford, ASSET.a)), person).toEqual([]);
    }

    // C, IN FLIGHT — the owner and a seat alike (A6): the burst's own word in the head, no link, never a Tokenize mid-burst.
    for (const person of ["ade", "martin"] as const) {
      const c = await open(person, SLUG.abc, ASSET.c);
      const card = onChainCard(c);
      expect(card.rows, person).toEqual(notTokenised);
      expect(card.aside, person).toBe("tokenizing — creating");
      expect(card.asideLinks, person).toEqual([]);
      expect(card.after, person).toEqual([]);
      expect(c, person).not.toContain('name="tokenizeAssetId"');
    }

    // THE RIGHT CELL IS NEVER EMPTY (chore 6's addendum 1, A4, closed): D, nobody's seat, as its owner.
    expect(overview(await open("martin", SLUG.halford, ASSET.d)).right).toContain('<section aria-label="On chain"');
  });

  it("6 · the Terms card's rules — one line per version this asset's live offerings pin: its label, a link to the library for a holder of the operator and words for a seat, its version, and what it applies to; none yet where nothing is pinned (desk chore 7, §3.3)", async () => {
    const line = (label: string, version: string, offerings: string[]) => [
      label,
      `version ${version}`,
      `applies to ${offerings.join(", ")} — who may invest, and how much, on every subscription`,
    ];
    const professional = line(RULESET.professional.label, RULESET.professional.version, [OFFERING_NAME.a]);
    const unlabelled = line(ISSUER_WORDS.unlabelled, RULESET.unlabelled.version, [OFFERING_NAME.a2]);

    const ownerHtml = await open("martin", SLUG.halford, ASSET.a);
    const owner = termsCard(ownerHtml);
    expect(owner.rules).toEqual([...professional, ...unlabelled]);
    expect(owner.links).toEqual([
      [`/o/${SLUG.halford}/rulesets#${RULESET.professional.version}`, RULESET.professional.label],
      [`/o/${SLUG.halford}/rulesets#${RULESET.unlabelled.version}`, ISSUER_WORDS.unlabelled],
    ]);
    // The shelved version, pinned by nothing here, is not "in use".
    expect(ownerHtml).not.toContain(RULESET.archived.label);

    // A SEAT — Tom on A: the same lines, no link (the library would refuse him).
    const tom = termsCard(await open("tom", SLUG.halford, ASSET.a));
    expect(tom.rules).toEqual([...professional, ...unlabelled]);
    expect(tom.links).toEqual([]);

    // B's one offering is a draft: nothing pinned, said so.
    expect(termsCard(await open("martin", SLUG.halford, ASSET.b)).rules).toEqual([TERMS_WORDS.nonePinned]);
  });

  it("14 · the Terms card for everyone the page admits — denominated in the asset's own currency, rules, units the one sentence; the denomination paragraph and Rulesets in use retired from the Overview (desk chore 7, §3.3, §6.9)", async () => {
    const keys = [TERMS_WORDS.keys.denominatedIn, TERMS_WORDS.keys.rules, TERMS_WORDS.keys.units];
    for (const [person, slug, assetId, denominated] of [
      ["martin", SLUG.halford, ASSET.a, "GBP (£)"],
      ["tom", SLUG.halford, ASSET.a, "GBP (£)"],
      ["priya", SLUG.halford, ASSET.b, "GBP (£)"],
      // THE ASSET'S OWN CURRENCY, NEVER THE DEFAULT: C is denominated in EUR — Ade, its owner, and Priya, its mediator.
      ["ade", SLUG.abc, ASSET.c, "EUR (€)"],
      ["priya", SLUG.abc, ASSET.c, "EUR (€)"],
    ] as const) {
      const html = await open(person, slug, assetId);
      const terms = termsCard(html);
      expect(terms.rows.map(([key]) => key), person).toEqual(keys);
      expect(terms.rows[0]?.[1], person).toBe(denominated);
      expect(terms.rows[2]?.[1], person).toBe("whole tokens — no fractions");
      // RETIRED FROM THE OVERVIEW (the brief §4.4): no `>Denominated in` paragraph, no *Rulesets in use* heading.
      expect(html, person).not.toMatch(/>Denominated in /);
      expect(html, person).not.toContain(RETIRED_RULESETS_IN_USE);
      // THE ROW, THEN TERMS (§6.9): the Terms card beneath the row.
      expect(overview(html).terms, person).toContain(`>${TERMS_WORDS.title}</h2>`);
    }
  });

  it("7 · the Offerings tab — a table, one row per offering of this asset: the stored word, the name a link beneath the asset for anything but a draft, the price through the ledger, the tokens, the pin, the mediator cell; a draft's Publish a link to its own page for a holder of the operator and, since W4, for the issuer seat; no form on the tab (desk chore 4; desk chore 5)", async () => {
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

    // C, THE ISSUER SEAT — Martin at ABC, no membership there: the draft row in its own currency. SINCE W4 (ruling 6.5)
    // THE SEAT'S OWN WRITES ARE DRAWN — Publish on its draft and New offering in the head — and the operator's other ways
    // are not: no ruleset at ABC, and the compiler's link stays the owner's (Ade's, below); the seat reads the sentence.
    const seat = await open("martin", SLUG.abc, ASSET.c, { tab: "offerings" });
    expect(tableOf(body(seat))?.rows.map((row) => row.cells)).toEqual([["draft", OFFERING_NAME.c, VENUE.abc.name, price(300n, "EUR"), "20", "—", "—", TABLE_WORDS.publish]]);
    expect(anchors(body(seat))).toEqual(
      expect.arrayContaining([
        [`${offeringAt(SLUG.abc, ASSET.c, OFFERING.c)}/publish`, TABLE_WORDS.publish],
        [`/o/${SLUG.abc}/assets/${ASSET.c}/offerings/new`, ISSUER_WORDS.newOffering],
      ]),
    );
    expect(anchors(seat).some(([href]) => href.endsWith("/rulesets/new")), "the compiler is the operator's").toBe(false);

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
    // DESK CHORE 8c (§3.1): ONE CARD for its three readers — the two tables of 8a retired, their words with them; the
    // sweep names the sentences it retired.
    for (const retired of [
      "Settlements from this asset's own orders are reached from their orders; this is the queue of settlements others raised in it.",
      "Awaiting your verdict",
      "raised by others in this asset · they cannot proceed without your mediator's affirmation",
      "None awaiting a verdict.",
      "Refused",
      "No refused settlements recorded.",
    ]) {
      expect(settlements, retired).not.toContain(retired);
    }
    expect(settlements).toEqual(expect.arrayContaining([MEDIATE_TAB[0], MEDIATE_TAB[2], MEDIATE_TAB[3]]));
    // THE AUDITOR READS IT TOO (ruling 6.1): Tom on A, the tab open and the card drawn.
    const tom = await open("tom", SLUG.halford, ASSET.a, { tab: "settlements" });
    expect(tom).toMatch(new RegExp(`<a [^>]*aria-current="page"[^>]*>${TAB.settlements}</a>`));
    expect(words(body(tom))).toContain(MEDIATE);
    // A PLAIN MEMBER IS NO READER: asked for by name, Overview opens instead.
    const mel = await open("mel", SLUG.halford, ASSET.a, { tab: "settlements" });
    expect(mel).toMatch(new RegExp(`<a [^>]*aria-current="page"[^>]*>${TAB.overview}</a>`));
    expect(words(body(mel))).not.toContain(MEDIATE);
  });

  it("9 · Settlements and Audit — Priya on B: the queue by its link, Audit by its; the open tab marked, the ghost no link; ?tab=mediate retired, Overview opens (desk chore 8c)", async () => {
    const mediate = await open("priya", SLUG.halford, ASSET.b, { tab: "settlements" });
    expect(words(body(mediate)).slice(0, MEDIATE_TAB.length)).toEqual([...MEDIATE_TAB]);
    // AN OPEN EXCEPTION NEEDS A PERSON (desk chore 8a, A1): the aside amber — its head, before the lead.
    expect(body(mediate).slice(0, body(mediate).indexOf(MEDIATE))).toContain("text-amber-800");
    expect(mediate).toMatch(new RegExp(`<a [^>]*aria-current="page"[^>]*>${TAB.settlements}</a>`));
    // THE RETIRED NAME, as `?tab=issue` is: Overview, and nothing of the queue.
    const retired = await open("priya", SLUG.halford, ASSET.b, { tab: "mediate" });
    expect(retired).toMatch(new RegExp(`<a [^>]*aria-current="page"[^>]*>${TAB.overview}</a>`));
    expect(retired).not.toContain(MEDIATE);
    expect(tabs(retired)).not.toContain("Mediate");
    const audit = await open("priya", SLUG.halford, ASSET.b, { tab: "audit" });
    expect(words(body(audit))).toContain(AUDIT);
    expect(audit).not.toContain(MEDIATE);
    expect(audit).toMatch(new RegExp(`<a [^>]*aria-current="page"[^>]*>${TAB.audit}</a>`));
  });

  it("10 · the ghosts always stand — ?ghosts=hidden is a query value the page ignores as it ignores any other: nothing hidden, nothing refused, no link carrying it, no toggle (desk chore 5, addendum 3)", async () => {
    // Priya on B: Overview, Settlements and Audit live; the issuer's tabs ghosts, saying why (desk chore 8c).
    const row = [TAB.overview, GHOST.offerings(), GHOST.orders(), TAB.holders, TAB.settlements, TAB.audit];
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
    for (const tab of ["overview", "offerings", "orders", "settlements"] as const) {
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

/**
 * DESK CHORE 7 — THE ON CHAIN CARD WHEN SOMETHING NEEDS A PERSON (the brief
 * §3.1, §4.2; addendum 1, A4, A6), a unit on planted views: what the card
 * draws for each finding, asked of its markup — the aside amber and naming the
 * fact after the block, the supply row amber where the chain disagrees, and
 * nothing else coloured; and no amber at all in the normal state.
 */
describe("desk chore 7 — the On chain card speaks only when something needs a person", () => {
  const NOW = new Date("2026-10-02T20:30:00.000Z");
  const ago = (seconds: number) => new Date(NOW.getTime() - seconds * 1000);
  const AMBER = "text-amber-800";

  function observation(overrides: Partial<ServiceObservation> = {}): ServiceObservation {
    return {
      runtimeSpecVersion: 8001020,
      dartRev: "76f766f7aa11bb22cc33dd44ee55ff6677889900",
      lastSyncedBlock: 26_419_601n,
      rootMatches: true,
      accountRootAgeSeconds: 112,
      assetRootAgeSeconds: 532,
      heartbeatAt: ago(30),
      vendoredSpecVersion: 8001020,
      versionPairAt: null,
      versionPairBy: null,
      watchHaltedAt: null,
      watchHaltBlock: null,
      watchHaltText: null,
      ...overrides,
    };
  }

  function planted(overrides: { failed?: number; observed?: ServiceObservation | null; chainReportedSupply?: bigint | null } = {}): ChainPanelView {
    return {
      identity: {
        id: "a55e7a9e-0007-4000-8000-000000000001",
        code: "AHP2HVRLZR",
        onChainAssetId: 40,
        supply: 5000n,
        decimals: 0,
        chainTotalSupply: overrides.chainReportedSupply === undefined ? 5000n : overrides.chainReportedSupply,
        maxSeats: 2,
        burstState: "complete",
        completedAt: new Date("2026-10-02T20:19:20.000Z"),
      },
      domainSupply: 5000n,
      chainReportedSupply: overrides.chainReportedSupply === undefined ? 5000n : overrides.chainReportedSupply,
      evidence: [],
      settlements: [],
      issuerKeys: null,
      seats: [],
      maxSeats: 2,
      health: { queued: 0, failed: overrides.failed ?? 0, oldestQueuedAgeSeconds: null, observed: overrides.observed === undefined ? observation() : overrides.observed },
    };
  }

  const draw = (view: ChainPanelView) =>
    renderToStaticMarkup(
      <OnChainCard view={onChainCardView({ panel: view, inFlight: null, holdsOperator: true, tokenizeHref: "/tokenize", evidenceHref: "/evidence", now: NOW })} />,
    );

  /** The card's head (its title and aside) and each record row's value markup, by key. */
  function parts(html: string): { head: string; row: (key: string) => string } {
    const list = html.indexOf("<dl");
    return {
      head: html.slice(0, list),
      row: (key: string) => {
        const m = [...html.matchAll(/<dt\b[^>]*>([\s\S]*?)<\/dt>\s*<dd\b[^>]*>([\s\S]*?)<\/dd>/g)].find((pair) => cellText(pair[1] ?? "") === key);
        expect(m, `the ${key} row`).toBeDefined();
        return (m as RegExpMatchArray)[2] ?? "";
      },
    };
  }

  it("silent in the normal state — the block and the age, muted; no amber anywhere on the card", () => {
    const html = draw(planted());
    expect(cellText(parts(html).head)).toBe(`${ON_CHAIN_WORDS.title} as of block 26,419,601 · under a minute ago`);
    expect(html).not.toContain(AMBER);
  });

  it.each([
    ["jobs failing in the operator's queue", { failed: 2 }, "2 jobs failing in the operator's queue"],
    ["no pulse past 120 s", { observed: observation({ heartbeatAt: ago(180) }) }, "no pulse for 3 min — is chain-gateway serve running?"],
    ["no worker has reported", { observed: null }, "no worker has reported yet"],
    ["the replica's root mismatched", { observed: observation({ rootMatches: false }) }, "the replica root does not match the chain's — the service refuses to prove"],
    ["a root past its window", { observed: observation({ accountRootAgeSeconds: 48 * 3600 + 7_200 - 30 }) }, "the account root is 2 h past its window"],
  ] as const)("%s — the aside speaks in amber, naming the fact; nothing else is coloured", (_, overrides, finding) => {
    const html = draw(planted(overrides));
    const { head, row } = parts(html);
    expect(cellText(head)).toContain(finding);
    expect(head).toContain(AMBER);
    for (const key of Object.values(ON_CHAIN_WORDS.keys)) expect(row(key), key).not.toContain(AMBER);
  });

  it("a supply the chain disagrees with — the supply row in amber with the finding; the aside stays silent", () => {
    const html = draw(planted({ chainReportedSupply: 4900n }));
    const { head, row } = parts(html);
    expect(cellText(row(ON_CHAIN_WORDS.keys.supply))).toBe("5,000 — the chain reports 4,900 · a finding: investigate before relying on either number");
    expect(row(ON_CHAIN_WORDS.keys.supply)).toContain(AMBER);
    expect(head).not.toContain(AMBER);
  });

  it("everything at once — the aside names each fact after the block, in the aside's order; the supply row amber", () => {
    const html = draw(
      planted({
        failed: 2,
        chainReportedSupply: 4900n,
        observed: observation({ heartbeatAt: ago(180), rootMatches: false, accountRootAgeSeconds: 48 * 3600 + 7_200 - 180 }),
      }),
    );
    expect(cellText(parts(html).head)).toBe(
      `${ON_CHAIN_WORDS.title} as of block 26,419,601 · 2 jobs failing in the operator's queue · no pulse for 3 min — is chain-gateway serve running? · the replica root does not match the chain's — the service refuses to prove · the account root is 2 h past its window`,
    );
    expect(parts(html).row(ON_CHAIN_WORDS.keys.supply)).toContain(AMBER);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * SPEC-0005 W4 — THE SEATS CARD'S ASIDE AND ITS WARNING; THE ISSUER SEAT'S
 * THREE ACTS DRAWN (the order's stops 4, 5, 7; addendum 1, G and K). The
 * duties world under this file's prefix, `d07e4a03` (rule 27): Martin issuer
 * and mediator on A, Nadia B's issuer and nothing else. Asked of the markup.
 * ══════════════════════════════════════════════════════════════════════════ */
describe("W4 — the Overview's Seats card says the policy's word and the overlap; the issuer seat's Tokenize, Publish and New offering are drawn for it", () => {
  const W = w4World("d07e4a03");
  let w4owner: Pool;
  const slug = W.tenants.halford.slug;
  const url = (asset: W4Asset) => `/o/${slug}/assets/${W.assets[asset].id}`;

  async function openW(person: W4Person, asset: W4Asset, query: Record<string, string> = {}): Promise<string> {
    who.userId = W.people[person].id;
    who.email = W.people[person].email;
    return renderToStaticMarkup(await AssetPage({ params: Promise.resolve({ slug, assetId: W.assets[asset].id }), searchParams: Promise.resolve(query) }));
  }

  /** The Seats card's head — its aside, word by word — and the lines beneath its rows, each with its markup. */
  function seatsCardW(html: string): { aside: string; beneath: string[]; amber: string[] } {
    const start = html.indexOf('<section aria-label="Seats"');
    expect(start, "the Seats card").toBeGreaterThan(-1);
    const card = html.slice(start, html.indexOf("</section>", start));
    const head = card.slice(card.indexOf("</h2>") + "</h2>".length, card.indexOf("<table"));
    const after = card.slice(card.indexOf("</table>") + "</table>".length);
    return {
      aside: words(head).join(" "),
      beneath: words(after),
      amber: [...after.matchAll(/<[a-z]+ class="[^"]*text-amber-800[^"]*"[^>]*>([^<]*)</g)].map((m) => (m[1] ?? "").replaceAll("&#x27;", "'")),
    };
  }

  const PERMIT_YOU = "you hold the issuer and mediator seats on this asset — this operator permits it; a real operator would not";
  const PERMIT_MARTIN = "Martin H. holds the issuer and mediator seats on this asset — this operator permits it; a real operator would not";
  const FORBID_MARTIN = "Martin H. holds the issuer and mediator seats on this asset — the policy forbids it since v2; revoke one";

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

  it("the aside reads the policy's word, then the link — *Manage seats* for the owner, *All seats* for Tom and Priya (stop 4; addendum 1, G)", async () => {
    expect(seatsCardW(await openW("martin", "a")).aside).toBe("duties: permit with warning · Manage seats");
    for (const person of ["tom", "priya"] as const) {
      expect(seatsCardW(await openW(person, "a")).aside, person).toBe("duties: permit with warning · All seats");
    }
  });

  it("beneath the rows on A, the overlap in amber — *you hold …* to Martin, *Martin H. holds …* to Tom and Priya; nothing on B (stop 5)", async () => {
    const martin = seatsCardW(await openW("martin", "a"));
    expect(martin.amber).toEqual([PERMIT_YOU]);
    for (const person of ["tom", "priya"] as const) {
      expect(seatsCardW(await openW(person, "a")).amber, person).toEqual([PERMIT_MARTIN]);
    }
    const onB = await openW("martin", "b");
    expect(seatsCardW(onB).amber).toEqual([]);
    expect(words(onB).some((line) => line.includes("the issuer and mediator seats")), "no overlap on B, no sentence").toBe(false);
    expect(seatsCardW(onB).aside).toBe("duties: permit with warning · Manage seats");
  });

  it("under forbid with the overlap in place, the card says so — the version it has held since, and *revoke one* — and the aside the word", async () => {
    await recordAsOwner(w4owner, W, "a", "forbid", "two firms now share this asset");
    try {
      const tom = seatsCardW(await openW("tom", "a"));
      expect(tom.amber).toEqual([FORBID_MARTIN]);
      expect(tom.aside).toBe("duties: forbid · All seats");
    } finally {
      await resetPolicies(w4owner, W);
    }
  });

  it("Nadia, B's issuer seat and nothing else: Tokenize on the Overview, *Publish* on B's draft and *New offering* on the Offerings tab — and A is no page of hers (stop 7)", async () => {
    const overviewB = await openW("nadia", "b");
    expect(onChainCard(overviewB).asideLinks).toEqual([[`${url("b")}/tokenize`, ON_CHAIN_WORDS.tokenize]]);
    const offeringsB = await openW("nadia", "b", { tab: "offerings" });
    const links = anchors(body(offeringsB));
    expect(links).toContainEqual([`${url("b")}/offerings/${W.drafts.b.id}/publish`, TABLE_WORDS.publish]);
    expect(links).toContainEqual([`${url("b")}/offerings/new`, ISSUER_WORDS.newOffering]);
    await expect(openW("nadia", "a")).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("Priya, B's mediator and auditor: no Tokenize, no *Publish*, no *New offering* — the issuer seat's acts are the issuer's", async () => {
    expect(onChainCard(await openW("priya", "b")).asideLinks).toEqual([]);
    const links = anchors(await openW("priya", "b", { tab: "offerings" }));
    expect(links.some(([href]) => href.endsWith("/publish") || href.endsWith("/offerings/new"))).toBe(false);
  });
});
