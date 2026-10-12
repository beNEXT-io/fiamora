/**
 * SPEC-0005 C1a — THE DESK'S ROUTE, RENDERED (`/o/[slug]/desk`); C1b — AS CARDS.
 *
 * `seats.test.ts` proves the resolver and `desk.test.ts` the cards. This
 * proves the page that joins them: session → `resolveDesk` → `listDeskCards`
 * → the header, the charter's sentence and the cards, or the empty desk's
 * sentence. The page is called as the function it is and its markup read
 * (RENDERED, NOT MAPPED — rule 15), against rows planted for it; the words are
 * read from `_components/words.ts`, their one home.
 *
 * TWO THINGS ARE STOOD IN FOR, and only these two: the session (`@/auth`
 * reads a cookie, and there is no request here) and `next/navigation`, whose
 * `redirect()` and `notFound()` work by throwing — the stand-ins throw too, so
 * the page's control flow is the one Next gives it. `@/modules/platform` and
 * the database are the real ones.
 *
 * WHAT THIS DOES NOT SEE: the Flight payload, and the HTTP status. Static
 * markup is the page's pixels, not its source (rule 19), and a 404 is Next's
 * to send. Both are read over HTTP by `scripts/shots.mjs`, against the
 * fixture.
 *
 * THE PAIRS THAT DIVERGE (rule 20): the holder has no display name and the
 * member has one, so the header's fallback to the address is proven both
 * ways; the asset here is tokenised and the one elsewhere is not, so both of
 * a card's chain lines are proven.
 *
 * C1c (test 8 of its brief): a card's title is a link to the asset's page,
 * `/o/<slug>/assets/<id>`, and nothing else on a card is a link — asserted
 * as the page's anchors, all of them, so a second link anywhere fails it.
 *
 * DESK CHORE 1 (the order §4.5; addendum 1, item 21): the desk gains two
 * plain links after the cards — Issuance · Marketplaces — for the operator's
 * owner or an admin, and for nobody else: not a seat, not a plain member.
 * ("member" in this file is the owner, as C1a named her; `admin` and
 * `plainMember` are desk chore 1's.)
 *
 * This file's own namespace (rule 27): ids `de5cde5c-…`, slugs `desk-page-…`,
 * addresses `…@desk-page.invalid`, the chain code `DESKPAGE`.
 */
import type { Pool } from "pg";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ownerPool } from "@/db/__tests__/helpers";
import { CARD_WORDS, DESK_SENTENCE, ISSUER_WORDS } from "../_components/words";

const who = vi.hoisted(() => ({ userId: null as string | null, email: "" }));

vi.mock("@/auth", () => ({
  getSession: async () =>
    who.userId === null
      ? null
      : {
          userId: who.userId,
          subject: "desk-page",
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

import DeskNotFound from "../[slug]/desk/not-found";
import DeskPage from "../[slug]/desk/page";

const id = (group: string, n: string) => `de5cde5c-${group}-4000-8000-0000000000${n}`;

const TENANT = { here: id("0001", "01"), elsewhere: id("0001", "02") };
const SLUG = { here: "desk-page-here", elsewhere: "desk-page-elsewhere", nowhere: "desk-page-nowhere" };
const NAME = { here: "Desk Page Here Ltd", elsewhere: "Desk Page Elsewhere Ltd" };
const PERSON = {
  holder: id("0002", "01"),
  member: id("0002", "02"),
  stranger: id("0002", "03"),
  admin: id("0002", "04"),
  plainMember: id("0002", "05"),
};
const EMAIL = {
  holder: "holder@desk-page.invalid",
  member: "member@desk-page.invalid",
  stranger: "stranger@desk-page.invalid",
  admin: "admin@desk-page.invalid",
  plainMember: "plain-member@desk-page.invalid",
};
const ENTITY = { here: id("0003", "01"), elsewhere: id("0003", "02") };
const ASSET = { here: id("0004", "01"), elsewhere: id("0004", "02") };
const CHAIN = { here: id("0005", "01"), code: "DESKPAGE", onChainAssetId: 7 };
const TENANTS = Object.values(TENANT);
const PEOPLE = Object.values(PERSON);

const REFUSAL = "You hold no seat here.";
/** The operator's two links, as the desk renders them for its owner or an admin (desk chore 1). */
const OPERATOR_LINKS: [string, string][] = [
  [`/o/${SLUG.here}/issuance`, ISSUER_WORDS.issuance],
  [`/o/${SLUG.here}/marketplaces`, ISSUER_WORDS.marketplaces],
];
const EMPTY_DESK = "You belong to this operator but hold no seat on any of its assets.";

let owner: Pool;

async function sweep(): Promise<void> {
  for (const table of ["chain_assets", "seats", "assets", "legal_entities", "memberships"]) {
    await owner.query(`delete from ${table} where tenant_id = any($1::uuid[])`, [TENANTS]);
  }
  await owner.query(`delete from tenants where id = any($1::uuid[])`, [TENANTS]);
  await owner.query(`delete from users where id = any($1::uuid[])`, [PEOPLE]);
}

/** Opens the desk as `person` — null is nobody — and returns its markup. */
async function open(person: keyof typeof PERSON | null, slug: string): Promise<string> {
  who.userId = person === null ? null : PERSON[person];
  who.email = person === null ? "" : EMAIL[person];
  return renderToStaticMarkup(await DeskPage({ params: Promise.resolve({ slug }) }));
}

/** Everything a reader sees, tag by tag, with the markup taken away. */
const words = (html: string) =>
  html
    .replace(/<[^>]+>/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

/** Every anchor on the page: its href and its text. */
const anchors = (html: string) =>
  [...html.matchAll(/<a\b[^>]*href="([^"]*)"[^>]*>([^<]*)<\/a>/g)].map((m): [string, string] => [
    (m[1] ?? "").replaceAll("&amp;", "&"),
    m[2] ?? "",
  ]);

describe("/o/[slug]/desk — the header, the sentence, the cards (SPEC-0005 C1a, C1b)", () => {
  beforeAll(async () => {
    owner = ownerPool();
    await sweep();

    await owner.query(
      `insert into tenants (id, name, slug) values ($1, $2, $3), ($4, $5, $6)`,
      [TENANT.here, NAME.here, SLUG.here, TENANT.elsewhere, NAME.elsewhere, SLUG.elsewhere],
    );
    for (const [name, userId] of Object.entries(PERSON)) {
      await owner.query(`insert into users (id, email, display_name) values ($1, $2, $3)`, [
        userId,
        EMAIL[name as keyof typeof PERSON],
        name === "member" ? "Member M." : null,
      ]);
    }
    await owner.query(
      `insert into memberships (tenant_id, user_id, role) values ($1, $2, 'owner'), ($1, $3, 'admin'), ($1, $4, 'member')`,
      [TENANT.here, PERSON.member, PERSON.admin, PERSON.plainMember],
    );
    await owner.query(
      `insert into legal_entities (id, tenant_id, legal_name, entity_kind, jurisdiction, registration_ref)
       values ($1, $2, 'Desk Page Issuer Ltd', 'company', 'GB', 'DE5C0001'),
              ($3, $4, 'Desk Page Other Issuer Ltd', 'company', 'GB', 'DE5C0002')`,
      [ENTITY.here, TENANT.here, ENTITY.elsewhere, TENANT.elsewhere],
    );
    await owner.query(
      `insert into assets (id, tenant_id, legal_entity_id, name, instrument_type, total_supply)
       values ($1, $2, $3, 'Desk Page Ordinaries', 'equity_share', 1000),
              ($4, $5, $6, 'Desk Page Elsewhere Notes', 'bond_note', 1000)`,
      [ASSET.here, TENANT.here, ENTITY.here, ASSET.elsewhere, TENANT.elsewhere, ENTITY.elsewhere],
    );
    // The asset here is on the chain; the one elsewhere is not.
    await owner.query(
      `insert into chain_assets (id, tenant_id, asset_id, on_chain_asset_id, code, decimals, supply, burst_state)
       values ($1, $2, $3, $4, $5, 0, 1000, 'complete')`,
      [CHAIN.here, TENANT.here, ASSET.here, CHAIN.onChainAssetId, CHAIN.code],
    );
    // THE HOLDER'S SEAT ELSEWHERE GOES FIRST — the same person, the other
    // tenant — and the auditor's seat before the mediator's, so a card that
    // reads its roles in grant order says "auditor · mediator".
    for (const [tenantId, assetId, role] of [
      [TENANT.elsewhere, ASSET.elsewhere, "mediator"],
      [TENANT.here, ASSET.here, "auditor"],
      [TENANT.here, ASSET.here, "mediator"],
    ] as const) {
      await owner.query(
        `insert into seats (tenant_id, asset_id, user_id, role, granted_by) values ($1, $2, $3, $4, $5)`,
        [tenantId, assetId, PERSON.holder, role, PERSON.member],
      );
    }
  });

  afterAll(async () => {
    try {
      await sweep();
      const { rows } = await owner.query(
        `select (select count(*) from tenants where slug like 'desk-page-%')::int as tenants,
                (select count(*) from users where email like '%@desk-page.invalid')::int as users,
                (select count(*) from chain_assets where code = $1)::int as chain`,
        [CHAIN.code],
      );
      expect(rows, "this file leaves nothing behind").toEqual([{ tenants: 0, users: 0, chain: 0 }]);
    } finally {
      await owner.end();
    }
  });

  it("sends a visitor with no session to sign in, before anything about the slug is decided", async () => {
    await expect(open(null, SLUG.here)).rejects.toThrow("NEXT_REDIRECT /sign-in");
    await expect(open(null, SLUG.nowhere)).rejects.toThrow("NEXT_REDIRECT /sign-in");
  });

  it("renders the header, the sentence and one card per asset held here — issuer of record, instrument, supply, the chain, the pills — and nothing else", async () => {
    const html = await open("holder", SLUG.here);
    expect(words(html)).toEqual([
      NAME.here,
      // No display name: the address.
      EMAIL.holder,
      "Sign out",
      DESK_SENTENCE,
      "Desk Page Ordinaries",
      `Desk Page Issuer Ltd · ordinary shares · ${CARD_WORDS.supply} 1,000 · ${CARD_WORDS.chainAsset} #${CHAIN.onChainAssetId} · ${CHAIN.code}`,
      "mediator",
      "·",
      "auditor",
    ]);
    expect(html).toContain('action="/api/auth/sign-out"');
    expect(html).toContain('method="post"');
    // THE CARD'S TITLE IS A LINK TO THE ASSET'S PAGE, AND NOTHING ELSE ON A
    // CARD IS (SPEC-0005 C1c, test 8): one anchor on the whole page, around
    // the name, to this operator's route for this asset.
    expect(anchors(html)).toEqual([[`/o/${SLUG.here}/assets/${ASSET.here}`, "Desk Page Ordinaries"]]);

    // THE NEGATIVE SWEEP. Her seat elsewhere is hers too: it is not on this
    // page, and neither is any id this file planted — save the asset's own,
    // in its link.
    expect(html).not.toContain("Elsewhere");
    expect(html.replaceAll(ASSET.here, "")).not.toContain("de5cde5c-");

    // Elsewhere: the other issuer of record, loan notes, not yet tokenised —
    // and nothing of the chain row that belongs to the asset here.
    const elsewhere = await open("holder", SLUG.elsewhere);
    expect(words(elsewhere)).toEqual([
      NAME.elsewhere,
      EMAIL.holder,
      "Sign out",
      DESK_SENTENCE,
      "Desk Page Elsewhere Notes",
      `Desk Page Other Issuer Ltd · loan notes · ${CARD_WORDS.supply} 1,000 · ${CARD_WORDS.notYetTokenised}`,
      "mediator",
    ]);
    expect(elsewhere).not.toContain(CHAIN.code);
    expect(elsewhere).not.toContain(CARD_WORDS.chainAsset);
    expect(anchors(elsewhere)).toEqual([
      [`/o/${SLUG.elsewhere}/assets/${ASSET.elsewhere}`, "Desk Page Elsewhere Notes"],
    ]);
  });

  it("opens for a member who holds no seat — her display name in the header, no cards, and why; she owns it, so the two links follow", async () => {
    const html = await open("member", SLUG.here);
    expect(words(html)).toEqual([
      NAME.here,
      "Member M.",
      "Sign out",
      DESK_SENTENCE,
      EMPTY_DESK,
      ISSUER_WORDS.issuance,
      "·",
      ISSUER_WORDS.marketplaces,
    ]);
    expect(html).not.toContain("<li");
    // No cards, so the only links are the operator's two (desk chore 1): Sign out is a form, not an anchor.
    expect(anchors(html)).toEqual(OPERATOR_LINKS);
    expect(html).not.toContain(EMAIL.member);
  });

  it("the desk's two links — Issuance · Marketplaces, after the cards — are the owner's and an admin's, and nobody else's (desk chore 1)", async () => {
    const admin = await open("admin", SLUG.here);
    expect(words(admin).slice(-3)).toEqual([ISSUER_WORDS.issuance, "·", ISSUER_WORDS.marketplaces]);
    expect(anchors(admin)).toEqual(OPERATOR_LINKS);

    // A plain member opens the desk and is offered neither: both pages would refuse her.
    const plain = await open("plainMember", SLUG.here);
    expect(words(plain)).toEqual([NAME.here, EMAIL.plainMember, "Sign out", DESK_SENTENCE, EMPTY_DESK]);
    expect(plain).not.toContain("<a ");

    // A seat holder: the card's link and nothing else (the card test asserts the whole list).
    expect(anchors(await open("holder", SLUG.here)).filter(([href]) => !href.includes("/assets/"))).toEqual([]);
  });

  it("refuses an operator the person holds nothing in exactly as one that does not exist", async () => {
    await expect(open("stranger", SLUG.here)).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(open("stranger", SLUG.nowhere)).rejects.toThrow("NEXT_NOT_FOUND");
    // A member of one operator is a stranger at the other.
    await expect(open("member", SLUG.elsewhere)).rejects.toThrow("NEXT_NOT_FOUND");

    // And what Next renders for it is the one sentence, with nothing beside it.
    expect(words(renderToStaticMarkup(<DeskNotFound />))).toEqual([REFUSAL]);
  });
});
