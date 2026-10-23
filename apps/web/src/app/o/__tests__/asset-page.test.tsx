/**
 * SPEC-0005 C1c — THE ASSET PAGE, RENDERED (`/o/[slug]/assets/[assetId]`).
 *
 * `modules/platform/__tests__/asset-page.test.ts` proves the resolver, the
 * strip's read, the offerings' read and the tab rule. This proves the page
 * that joins them: session → `resolveDesk` → `resolveAsset` → `notFound()`
 * on a refusal → the header, the crumbs, the strip, the tabs by seat with
 * ghosts, and the tab's body — the Issue tab reading the facts, the chain
 * panel when the asset is tokenised, the offerings and the one link; Mediate
 * and Audit their sentences; a member with no seat the sentence that says
 * why. The page is called as the function it is and its markup read
 * (RENDERED, NOT MAPPED — rule 15), against rows planted for it. The brief's
 * lines are asserted as the brief has them — the contract, verbatim.
 *
 * TWO THINGS ARE STOOD IN FOR, and only these two: the session (`@/auth`
 * reads a cookie, and there is no request here) and `next/navigation`, whose
 * `redirect()` and `notFound()` work by throwing — the stand-ins throw too, so
 * the page's control flow is the one Next gives it. `@/modules/platform`,
 * `@/modules/chain` and the database are the real ones.
 *
 * COMMITTED RED (commit 3): the route exists as a throwing stub, so every
 * test that renders it fails on "C1c: not built"; the refusal's component is
 * the desk's own and is green already. Commit 5 replaces the page and edits
 * nothing here.
 *
 * THE PAIRS THAT DIVERGE (rule 20): the issuer has no display name and the
 * mediator has one, so the header's and the strip's fallback to the address
 * are proven both ways; B is tokenised and A and C are not, so the chain
 * panel's presence and absence are both proven; A's offering is live and B's
 * a draft, so a list that read the sibling's row would say so.
 *
 * DESK CHORE 1 (its order's addendum 1, item 9): the issuance link renders
 * only for the operator's owner or an admin — Martin owns Halford Demo here,
 * as the fixture has him, and holds only his issuer seat at ABC, so C's Issue
 * tab is the seat-only reader's, with no link to a page that refuses him —
 * and points inside the desk; a live offering on the Issue tab is a link to
 * its orders, a draft is not.
 *
 * W3 (the order §4.1, §4.6; decoys (a), (d), (f)): the header is the SHELL's
 * — `app/o/[slug]/layout.tsx` draws it around every page under the slug, and
 * `shell.test.tsx` owns it — so this page's lines begin at its crumbs. The
 * strip grows: for the owner or an admin, each live seat with its revoke
 * form and the invite form beneath the live line; for anyone who can open
 * the page, the asset's invitations and its revoked seats as history —
 * nothing is hidden (the brief). Rex's seat on B, revoked before W3 and
 * carrying no reason, is that history here; it is still never on the live
 * line. The page reads the seat-link cookie for the owner or an admin, so
 * the cookie store is stood in for, empty.
 *
 * DESK CHORE 3 (the order §5): the page's head is `PageHeader` — the asset's
 * name its one `h1`, the card's line (`cardLine`, the Desk's own) its facts —
 * and the crumb goes: *Desk* is the menu's word now, and the asset sits one
 * level below its section, so no trail stands between them. The Issue tab's
 * facts line and its link to the issuance page stay as they were, so the
 * card's line reads twice for a reader on Issue — in the head and in the tab.
 *
 * This file's own namespace (rule 27): ids `a55e7a9e-…`, slugs
 * `c1c-asset-page-…`, addresses `…@c1c-asset-page.invalid`, the chain code
 * `C1CPAGE`, asset names with a `C1c Page ` prefix.
 */
import type { Pool } from "pg";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ownerPool } from "@/db/__tests__/helpers";
import { ASSET_WORDS, SEAT_WORDS } from "../_components/words";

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
}));

// W3: the owner's and an admin's page reads the seat-link cookie; there is none here.
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, set: () => {} }),
}));

import DeskNotFound from "../[slug]/desk/not-found";
import AssetNotFound from "../[slug]/assets/[assetId]/not-found";
import AssetPage from "../[slug]/assets/[assetId]/page";

const id = (group: string, n: string) => `a55e7a9e-${group}-4000-8000-0000000000${n}`;

const TENANT = { halford: id("0001", "01"), abc: id("0001", "02") };
const SLUG = { halford: "c1c-asset-page-halford", abc: "c1c-asset-page-abc", nowhere: "c1c-asset-page-nowhere" };
const NAME = { halford: "C1c Page Halford Demo Ltd", abc: "C1c Page ABC Fintech Ltd" };
const PERSON = {
  // Mediator and auditor on B, mediator on C; has a display name.
  priya: id("0002", "01"),
  // Issuer on A, B and C, mediator on A; NO display name — the address shows.
  martin: id("0002", "02"),
  // Auditor on A only: a seat elsewhere in the operator.
  tom: id("0002", "03"),
  // Owner of ABC, no seat.
  ade: id("0002", "04"),
  // A revoked seat on B, older than every live one.
  rex: id("0002", "05"),
  stranger: id("0002", "06"),
};
const DISPLAY: Record<keyof typeof PERSON, string | null> = {
  priya: "Priya P.",
  martin: null,
  tom: "Tom T.",
  ade: "Ade A.",
  rex: null,
  stranger: null,
};
const EMAIL = Object.fromEntries(
  Object.keys(PERSON).map((name) => [name, `${name}@c1c-asset-page.invalid`]),
) as Record<keyof typeof PERSON, string>;
const ENTITY = { walkthrough: id("0003", "01"), riverside: id("0003", "02"), cinecity: id("0003", "03") };
const ASSET = { a: id("0004", "0a"), b: id("0004", "0b"), c: id("0004", "0c"), nobody: id("0004", "ee") };
const ASSET_NAME = { a: "C1c Page Walkthrough Ordinaries", b: "C1c Page Riverside Loan Notes", c: "C1c Page Cinecity Fund units" };
const VENUE = { id: id("0005", "01"), slug: "c1c-asset-page-market", name: "C1c Page Halford Market" };
const OFFERING = { a: id("0006", "0a"), b: id("0006", "0b") };
const CHAIN = { b: id("0007", "01"), code: "C1CPAGE", onChainAssetId: 44 };
/** Each asset's card line, as the Desk writes it — the page's facts beneath its heading (desk chore 3). */
const CARD_LINE = {
  a: "C1c Page Walkthrough Holdings Ltd · ordinary shares · supply 5,000 · not yet tokenised",
  b: `C1c Page Riverside Developments Ltd · loan notes · supply 1,000 · chain asset #${CHAIN.onChainAssetId} · ${CHAIN.code}`,
  c: "C1c Page Cinecity Fund LP · fund units · supply 100,000 · not yet tokenised",
};
const TENANTS = Object.values(TENANT);
const PEOPLE = Object.values(PERSON);

const T0 = "2026-10-02T09:00:00.000Z";
const at = (hours: number) => new Date(Date.parse(T0) + hours * 3_600_000).toISOString();

/** The brief's lines, as the brief has them. */
const REFUSAL = "You hold no seat here.";
const NO_SEAT_ON_ASSET = "You belong to this operator but hold no seat on this asset.";
/**
 * The Mediate tab as C2 renders it where the asset holds no settlement — this
 * file plants none: the read-only line, the order, and the empty queue. Its
 * first line stands for the whole tab in the "not on this page" checks.
 * (C2 commit 1: C1c's one sentence, "Mediation arrives in C2 — the queue and
 * the case file.", is what the tab replaces.)
 */
// THE MEDIATE TAB'S LEAD AND ORDER AS W1 WORDS THEM (SPEC-0005 W1 commit 6 —
// declared): the act arrived, and a case whose hold expired comes back to the top.
// AND W2's COUNT BESIDE THE QUEUE (W2 commit 7 — declared; ruling 13): on B the
// supply check's one — the chain's figure not yet read back, on the asset.
const MEDIATE_TAB = [
  "A case the offering's requirement referred to a person is yours to affirm, refuse or hold, from its case file; the rest are the engine's, or the operator's.",
  "open exceptions on this asset: 1",
  "Every settlement in this asset, oldest first — a case whose hold expired comes back to the top; nothing is hidden.",
  "No settlements in this asset yet.",
] as const;
const MEDIATE = MEDIATE_TAB[0];
// THE AUDIT TAB'S OWN FIRST LINE (SPEC-0005 C3, commit 5 — declared): C1c
// pinned the placeholder sentence C3 replaces. W2 (commit 8, declared) retires
// C3's read-only line: what renders whenever the tab is open, tokenised or
// not, is now its cap table's heading.
const AUDIT = "Cap table";
const ISSUANCE_LINK = "Tokenize and manage offerings on the issuance page →";

/** `2026-10-02 09:00` — the strip's stamp, as every stamp on the desk. */
const stamp = (iso: string) => iso.slice(0, 16).replace("T", " ");
/**
 * W3 — A LIVE SEAT AS THE OWNER OR AN ADMIN READS IT ON THE STRIP: who, the
 * role, who granted it and when — then its revoke form's two words, the
 * reason's label and the button (§4.6).
 */
const revocable = (name: string, role: string, by: string, hours: number) => [
  `${name} · ${role} · ${SEAT_WORDS.grantedBy} ${by} · ${stamp(at(hours))} UTC`,
  SEAT_WORDS.reason,
  SEAT_WORDS.revoke,
];
/** W3 — the invite form's words, the owner's or an admin's: its title, the address, the role with its three choices, the button. */
const INVITE_FORM = [SEAT_WORDS.inviteTitle, SEAT_WORDS.address, SEAT_WORDS.role, "issuer", "mediator", "auditor", SEAT_WORDS.invite];
/** W3 — Rex's seat on B, revoked before W3 by Martin, with no reason recorded: history, under its heading. */
const REX_HISTORY = [SEAT_WORDS.revoked, `${EMAIL.rex} · auditor · ${SEAT_WORDS.revokedBy} ${EMAIL.martin} · ${stamp(at(59))} UTC`];

let owner: Pool;

async function sweep(): Promise<void> {
  for (const table of ["chain_assets", "seats", "offerings", "marketplaces", "assets", "legal_entities", "memberships"]) {
    await owner.query(`delete from ${table} where tenant_id = any($1::uuid[])`, [TENANTS]);
  }
  await owner.query(`delete from tenants where id = any($1::uuid[])`, [TENANTS]);
  await owner.query(`delete from users where id = any($1::uuid[])`, [PEOPLE]);
}

/** Opens an asset's page as `person` — null is nobody — with the query given, and returns its markup. */
async function open(
  person: keyof typeof PERSON | null,
  slug: string,
  assetId: string,
  query: Record<string, string> = {},
): Promise<string> {
  who.userId = person === null ? null : PERSON[person];
  who.email = person === null ? "" : EMAIL[person];
  return renderToStaticMarkup(
    await AssetPage({ params: Promise.resolve({ slug, assetId }), searchParams: Promise.resolve(query) }),
  );
}

/** Everything a reader sees, tag by tag, with the markup taken away. */
const words = (html: string) =>
  html
    // AS A READER SEES IT, TOO: React writes its form-replay script inline
    // beside the first action form a page renders, and a script's text is no
    // reader's line. From W3 an owner's page carries the strip's forms (W3
    // commit 3, declared harness fix).
    .replace(/<script\b[\s\S]*?<\/script>/g, "")
    .replace(/<[^>]+>/g, "\n")
    // AS A READER SEES IT: React escapes an apostrophe in text as `&#x27;`
    // (and `&`, `"`), so a line compared raw is a line compared against the
    // escaping (C2 commit 2, declared).
    .replaceAll("&#x27;", "'")
    .replaceAll("&quot;", '"')
    .replaceAll("&amp;", "&")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

/**
 * Every anchor on the page: its href and its text. The href is read as a
 * browser reads it — React escapes `&` as `&amp;` inside an attribute, which
 * is the HTML the page must emit, and a comparison against the raw attribute
 * would be a comparison against the escaping rather than the address.
 */
const anchors = (html: string) =>
  [...html.matchAll(/<a\b[^>]*href="([^"]*)"[^>]*>([^<]*)<\/a>/g)].map((m): [string, string] => [
    (m[1] ?? "").replaceAll("&amp;", "&"),
    m[2] ?? "",
  ]);

const here = (slug: string, assetId: string) => `/o/${slug}/assets/${assetId}`;

describe("/o/[slug]/assets/[assetId] — the heading, the strip, the tabs by seat, the Issue tab's reads (SPEC-0005 C1c)", () => {
  beforeAll(async () => {
    owner = ownerPool();
    await sweep();

    await owner.query(
      `insert into tenants (id, name, slug, created_at) values ($1, $2, $3, $4), ($5, $6, $7, $8)`,
      [TENANT.halford, NAME.halford, SLUG.halford, at(0), TENANT.abc, NAME.abc, SLUG.abc, at(1)],
    );
    for (const [name, userId] of Object.entries(PERSON) as [keyof typeof PERSON, string][]) {
      await owner.query(`insert into users (id, email, display_name) values ($1, $2, $3)`, [userId, EMAIL[name], DISPLAY[name]]);
    }
    // Ade owns ABC; Martin owns Halford Demo (desk chore 1 — the fixture's shape) and is only a seat at ABC.
    await owner.query(`insert into memberships (tenant_id, user_id, role) values ($1, $2, 'owner'), ($3, $4, 'owner')`, [
      TENANT.abc,
      PERSON.ade,
      TENANT.halford,
      PERSON.martin,
    ]);
    await owner.query(
      `insert into legal_entities (id, tenant_id, legal_name, entity_kind, jurisdiction, registration_ref)
       values ($1, $2, 'C1c Page Walkthrough Holdings Ltd', 'company', 'GB', 'C1CP0001'),
              ($3, $2, 'C1c Page Riverside Developments Ltd', 'company', 'GB', 'C1CP0002'),
              ($4, $5, 'C1c Page Cinecity Fund LP', 'fund', 'GB', 'C1CP0003')`,
      [ENTITY.walkthrough, TENANT.halford, ENTITY.riverside, ENTITY.cinecity, TENANT.abc],
    );
    await owner.query(
      `insert into assets (id, tenant_id, legal_entity_id, name, instrument_type, total_supply, created_at)
       values ($1, $2, $3, $4, 'equity_share', 5000, $5),
              ($6, $2, $7, $8, 'bond_note', 1000, $9),
              ($10, $11, $12, $13, 'fund_unit', 100000, $14)`,
      [
        ASSET.a, TENANT.halford, ENTITY.walkthrough, ASSET_NAME.a, at(0),
        ASSET.b, ENTITY.riverside, ASSET_NAME.b, at(1),
        ASSET.c, TENANT.abc, ENTITY.cinecity, ASSET_NAME.c, at(2),
      ],
    );
    // B is on the chain; A and C are not.
    await owner.query(
      `insert into chain_assets (id, tenant_id, asset_id, on_chain_asset_id, code, decimals, supply, burst_state)
       values ($1, $2, $3, $4, $5, 0, 1000, 'complete')`,
      [CHAIN.b, TENANT.halford, ASSET.b, CHAIN.onChainAssetId, CHAIN.code],
    );
    await owner.query(`insert into marketplaces (id, tenant_id, name, slug) values ($1, $2, $3, $4)`, [
      VENUE.id,
      TENANT.halford,
      VENUE.name,
      VENUE.slug,
    ]);
    // A's offering is live, B's a draft; C has none.
    await owner.query(
      `insert into offerings (id, tenant_id, asset_id, marketplace_id, name, status, price_per_token_minor, currency, tokens_offered, ruleset_version, created_at)
       values ($1, $2, $3, $4, 'C1c Page A Tranche', 'live', 150, 'GBP', 100, 'c1c.1', $5),
              ($6, $2, $7, $4, 'C1c Page B Tranche', 'draft', 250, 'GBP', 10, null, $8)`,
      [OFFERING.a, TENANT.halford, ASSET.a, VENUE.id, at(15), OFFERING.b, ASSET.b, at(16)],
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
                (select count(*) from chain_assets where code = $1 or id::text like 'a55e7a9e-%')::int as chain`,
        [CHAIN.code],
      );
      expect(rows, "this file leaves nothing behind").toEqual([{ tenants: 0, users: 0, chain: 0 }]);
    } finally {
      await owner.end();
    }
  });

  it("sends a visitor with no session to sign in, before anything about the route is decided", async () => {
    await expect(open(null, SLUG.halford, ASSET.b)).rejects.toThrow("NEXT_REDIRECT /sign-in");
    await expect(open(null, SLUG.nowhere, ASSET.nobody)).rejects.toThrow("NEXT_REDIRECT /sign-in");
  });

  it("1 · the forged route — another operator's asset, an id that is nobody's, an id that is not one and a slug that is nobody's are the one refusal, the desk's own", async () => {
    await expect(open("priya", SLUG.abc, ASSET.a)).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(open("priya", SLUG.halford, ASSET.nobody)).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(open("priya", SLUG.halford, "not-an-id")).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(open("priya", SLUG.nowhere, ASSET.a)).rejects.toThrow("NEXT_NOT_FOUND");
    // A stranger, anywhere.
    await expect(open("stranger", SLUG.halford, ASSET.a)).rejects.toThrow("NEXT_NOT_FOUND");

    // And what Next renders for it is the desk's refusal, to the byte.
    const refusal = renderToStaticMarkup(<AssetNotFound />);
    expect(words(refusal)).toEqual([REFUSAL]);
    expect(refusal).toBe(renderToStaticMarkup(<DeskNotFound />));
  });

  it("2 · a seat elsewhere in the operator does not open the page — Tom is refused on B and opens A by his auditor's seat", async () => {
    await expect(open("tom", SLUG.halford, ASSET.b)).rejects.toThrow("NEXT_NOT_FOUND");

    const html = await open("tom", SLUG.halford, ASSET.a);
    const said = words(html);
    expect(said).toContain("Your seats: auditor");
    expect(said).toContain("Issue · no seat");
    expect(said).toContain("Mediate · no seat");
    expect(said).toContain(AUDIT);
    expect(said).not.toContain(MEDIATE);
    // Audit is the one live tab, so it is the one tab that is a link; the
    // other anchor is the ghost toggle, which carries the open tab so the view
    // does not jump. No crumb: the way back is the menu's (desk chore 3).
    expect(anchors(html)).toEqual([
      [`${here(SLUG.halford, ASSET.a)}?tab=audit`, "Audit"],
      [`${here(SLUG.halford, ASSET.a)}?tab=audit&ghosts=hidden`, "hide ghosts"],
    ]);
  });

  it("3 · a membership opens the page with no seat — Ade on C: no seats of his own, three ghosts, and the sentence", async () => {
    const html = await open("ade", SLUG.abc, ASSET.c);
    expect(words(html)).toEqual([
      ASSET_NAME.c,
      CARD_LINE.c,
      "Your seats: none",
      `Seats on this asset: Priya P. · mediator · ${EMAIL.martin} · issuer`,
      // W3: Ade OWNS ABC — each live seat with its revoke form, then the invite form.
      ...revocable("Priya P.", "mediator", "Ade A.", 20),
      ...revocable(EMAIL.martin, "issuer", "Ade A.", 21),
      ...INVITE_FORM,
      "Issue · no seat",
      "Mediate · no seat",
      "Audit · no seat",
      "hide ghosts",
      NO_SEAT_ON_ASSET,
    ]);
    // No tab is live, so no tab is a link, and no tab's body is on the page.
    expect(anchors(html)).toEqual([[`${here(SLUG.abc, ASSET.c)}?ghosts=hidden`, "hide ghosts"]]);
    expect(html).not.toContain(MEDIATE);
    expect(html).not.toContain(AUDIT);
    expect(html).not.toContain(ISSUANCE_LINK);
  });

  it("4 · tabs by seats — Priya on B opens on Mediate with Issue a ghost; Audit by its link; Martin on A opens on Issue with Audit a ghost", async () => {
    const html = await open("priya", SLUG.halford, ASSET.b);
    // THE PAGE'S HEAD (desk chore 3): the asset's name its one h1, the card's line beneath; no crumb.
    expect(html).toMatch(new RegExp(`<h1[^>]*>${ASSET_NAME.b}</h1>`));
    expect(html.match(/<h1\b/g)).toHaveLength(1);
    expect(html).not.toContain("Breadcrumb");
    expect(words(html)).toEqual([
      ASSET_NAME.b,
      CARD_LINE.b,
      "Your seats: mediator · auditor",
      `Seats on this asset: ${EMAIL.martin} · issuer · Priya P. · mediator, auditor`,
      // W3: no acts for a seat holder; the history beneath, for anyone.
      ...REX_HISTORY,
      "Issue · no seat",
      "Mediate",
      "Audit",
      "hide ghosts",
      ...MEDIATE_TAB,
    ]);
    expect(anchors(html)).toEqual([
      [`${here(SLUG.halford, ASSET.b)}?tab=mediate`, "Mediate"],
      [`${here(SLUG.halford, ASSET.b)}?tab=audit`, "Audit"],
      [`${here(SLUG.halford, ASSET.b)}?tab=mediate&ghosts=hidden`, "hide ghosts"],
    ]);
    // The open tab says so; the ghost is not a link.
    expect(html).toMatch(/<a [^>]*aria-current="page"[^>]*>Mediate<\/a>/);
    expect(html).not.toMatch(/<a [^>]*>Issue/);

    // Click Audit.
    const audit = await open("priya", SLUG.halford, ASSET.b, { tab: "audit" });
    expect(words(audit)).toContain(AUDIT);
    expect(audit).not.toContain(MEDIATE);
    expect(audit).toMatch(/<a [^>]*aria-current="page"[^>]*>Audit<\/a>/);

    // A ghost asked for by name opens the first live tab instead.
    const ghostAsked = await open("priya", SLUG.halford, ASSET.b, { tab: "issue" });
    expect(words(ghostAsked).slice(-MEDIATE_TAB.length)).toEqual([...MEDIATE_TAB]);
    expect(ghostAsked).not.toContain(ISSUANCE_LINK);

    // Martin on A: the first live tab is Issue.
    const martin = await open("martin", SLUG.halford, ASSET.a);
    const said = words(martin);
    // The page begins at its own head — the shell's menu is the layout's (W3; desk chore 3).
    expect(said.slice(0, 2)).toEqual([ASSET_NAME.a, CARD_LINE.a]);
    expect(said).not.toContain(ASSET_WORDS.desk);
    expect(said).not.toContain(ASSET_WORDS.crumb);
    expect(said).not.toContain(NAME.halford);
    expect(said).toContain("Your seats: issuer · mediator");
    expect(said).toContain("Issue");
    expect(said).toContain("Mediate");
    expect(said).toContain("Audit · no seat");
    expect(martin).toMatch(/<a [^>]*aria-current="page"[^>]*>Issue<\/a>/);
    expect(said).toContain(ISSUANCE_LINK);
    expect(said).not.toContain(MEDIATE);
  });

  it("5 · ?ghosts=hidden removes the ghosts and leaves the live tabs; the link back shows them again", async () => {
    const hidden = await open("priya", SLUG.halford, ASSET.b, { ghosts: "hidden" });
    const said = words(hidden);
    expect(said).not.toContain("Issue · no seat");
    expect(said.some((line) => line.includes("no seat"))).toBe(false);
    expect(said).toContain("Mediate");
    expect(said).toContain("Audit");
    for (const line of MEDIATE_TAB) expect(said).toContain(line);
    expect(anchors(hidden)).toEqual([
      [`${here(SLUG.halford, ASSET.b)}?tab=mediate&ghosts=hidden`, "Mediate"],
      [`${here(SLUG.halford, ASSET.b)}?tab=audit&ghosts=hidden`, "Audit"],
      [`${here(SLUG.halford, ASSET.b)}?tab=mediate`, "show ghosts"],
    ]);

    // Hidden on the Audit tab: the tab stays open and the toggle keeps it.
    const auditHidden = await open("priya", SLUG.halford, ASSET.b, { tab: "audit", ghosts: "hidden" });
    expect(words(auditHidden)).toContain(AUDIT);
    expect(anchors(auditHidden)).toContainEqual([`${here(SLUG.halford, ASSET.b)}?tab=audit`, "show ghosts"]);

    // A member with no seat and the ghosts hidden: no tabs at all, the sentence stays.
    const ade = await open("ade", SLUG.abc, ASSET.c, { ghosts: "hidden" });
    expect(words(ade)).toEqual([
      ASSET_NAME.c,
      CARD_LINE.c,
      "Your seats: none",
      `Seats on this asset: Priya P. · mediator · ${EMAIL.martin} · issuer`,
      ...revocable("Priya P.", "mediator", "Ade A.", 20),
      ...revocable(EMAIL.martin, "issuer", "Ade A.", 21),
      ...INVITE_FORM,
      "show ghosts",
      NO_SEAT_ON_ASSET,
    ]);
    expect(anchors(ade)).toContainEqual([here(SLUG.abc, ASSET.c), "show ghosts"]);
  });

  it("6 · the strip — the person's own seats first, then every live seat on the asset oldest grant first, by name else address; a revoked seat never on the live line but as history beneath it (W3), never one on another asset", async () => {
    const b = words(await open("priya", SLUG.halford, ASSET.b));
    expect(b).toContain("Your seats: mediator · auditor");
    expect(b).toContain(`Seats on this asset: ${EMAIL.martin} · issuer · Priya P. · mediator, auditor`);
    // Rex's revoked seat is not on the live line — it is B's history, said once; Tom's seat on A is nowhere on B.
    expect(b.filter((line) => line.startsWith(ASSET_WORDS.seatsOnAsset)).join("\n")).not.toContain(EMAIL.rex);
    expect(b.filter((line) => line.includes(EMAIL.rex))).toEqual([REX_HISTORY[1]]);
    expect(b.join("\n")).not.toContain("Tom T.");

    const a = words(await open("tom", SLUG.halford, ASSET.a));
    expect(a).toContain("Your seats: auditor");
    // Martin's mediator seat was granted before his issuer seat: the roles
    // still read issuer, mediator.
    expect(a).toContain(`Seats on this asset: ${EMAIL.martin} · issuer, mediator · Tom T. · auditor`);
  });

  it("7 · the Issue tab reads the facts, the chain panel only when tokenised, the offerings of this asset only — a live one a link to its orders — and, for the owner, the one link to the issuance page inside the desk", async () => {
    // B, tokenised: the facts line, the panel, B's offering and not A's.
    const b = await open("martin", SLUG.halford, ASSET.b);
    const saidB = words(b);
    // The card's line twice: the page's facts beneath its heading, and the Issue tab's own (desk chore 3).
    expect(saidB.filter((line) => line === CARD_LINE.b)).toHaveLength(2);
    expect(saidB).toContain("Chain asset id");
    expect(saidB).toContain(String(CHAIN.onChainAssetId));
    expect(saidB).toContain("Offerings");
    expect(saidB).toContain(`C1c Page B Tranche · ${VENUE.name} · draft`);
    expect(b).not.toContain("C1c Page A Tranche");
    expect(saidB).toContain(ISSUANCE_LINK);
    expect(anchors(b)).toContainEqual([`/o/${SLUG.halford}/issuance`, ISSUANCE_LINK]);
    // A draft has no orders: its line is not a link.
    expect(anchors(b).filter(([, text]) => text.startsWith("C1c Page B Tranche"))).toEqual([]);

    // A, not tokenised: no panel; A's offering and not B's.
    const a = await open("martin", SLUG.halford, ASSET.a);
    const saidA = words(a);
    expect(saidA.filter((line) => line === CARD_LINE.a)).toHaveLength(2);
    expect(a).not.toContain("Chain asset id");
    // PLANTED WITHOUT W1's COLUMNS, as every offering stood when 0058 ran: "not required (before W1)".
    expect(saidA).toContain(`C1c Page A Tranche · ${VENUE.name} · live · mediator: not required (before W1)`);
    expect(a).not.toContain("C1c Page B Tranche");
    // A LIVE OFFERING IS A LINK TO ITS ORDERS (addendum 1, item 9): the issuer seat's way to the page that admits it.
    expect(anchors(a)).toContainEqual([
      `/o/${SLUG.halford}/offerings/${OFFERING.a}`,
      `C1c Page A Tranche · ${VENUE.name} · live · mediator: not required (before W1)`,
    ]);

    // C, under ABC's desk: no offerings yet, said so; no panel.
    const c = await open("martin", SLUG.abc, ASSET.c);
    const saidC = words(c);
    expect(saidC.filter((line) => line === CARD_LINE.c)).toHaveLength(2);
    expect(saidC).toContain("Offerings: none yet");
    expect(c).not.toContain("Chain asset id");
    expect(c).not.toContain("Tranche");
    // Martin holds only his issuer seat at ABC: no link to an issuance page that would refuse him.
    expect(saidC).not.toContain(ISSUANCE_LINK);
    expect(anchors(c).filter(([href]) => href.includes("/issuance"))).toEqual([]);

    // THE NEGATIVE SWEEP: nothing of the other operator, and no id this file
    // planted but the page's own asset in its own address.
    // A's own live offering is in its own link (desk chore 1).
    for (const [html, own] of [
      [b, [ASSET.b]],
      [a, [ASSET.a, OFFERING.a]],
    ] as const) {
      expect(html).not.toContain("Cinecity");
      expect(html).not.toContain(NAME.abc);
      expect(own.reduce((rest, ownId) => rest.replaceAll(ownId, ""), html)).not.toContain("a55e7a9e-");
    }
    expect(c).not.toContain("Walkthrough");
    expect(c).not.toContain("Riverside");
    expect(c).not.toContain(NAME.halford);
    expect(c.replaceAll(ASSET.c, "")).not.toContain("a55e7a9e-");
  });
});
