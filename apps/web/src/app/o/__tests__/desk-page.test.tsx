/**
 * SPEC-0005 C1a — THE DESK'S ROUTE, RENDERED (`/o/[slug]/desk`).
 *
 * `seats.test.ts` proves the resolver and the route's read. This proves the
 * page that joins them: session → `resolveDesk` → `listDeskLines` → the list,
 * and the two sentences. The page is called as the function it is and its
 * markup read (RENDERED, NOT MAPPED — rule 15), against rows planted for it.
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
 * This file's own namespace (rule 27): ids `de5cde5c-…`, slugs `desk-page-…`,
 * addresses `…@desk-page.invalid`.
 */
import type { Pool } from "pg";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ownerPool } from "@/db/__tests__/helpers";

const who = vi.hoisted(() => ({ userId: null as string | null }));

vi.mock("@/auth", () => ({
  getSession: async () =>
    who.userId === null
      ? null
      : {
          userId: who.userId,
          subject: "desk-page",
          email: "desk-page@desk-page.invalid",
          issuer: "urn:fiamora:test",
          absoluteExpiry: 0,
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
const PERSON = { holder: id("0002", "01"), member: id("0002", "02"), stranger: id("0002", "03") };
const ENTITY = { here: id("0003", "01"), elsewhere: id("0003", "02") };
const ASSET = { here: id("0004", "01"), elsewhere: id("0004", "02") };
const TENANTS = Object.values(TENANT);
const PEOPLE = Object.values(PERSON);

const REFUSAL = "You hold no seat here.";
const EMPTY_DESK = "You belong to this operator but hold no seat on any of its assets.";

let owner: Pool;

async function sweep(): Promise<void> {
  for (const table of ["seats", "assets", "legal_entities", "memberships"]) {
    await owner.query(`delete from ${table} where tenant_id = any($1::uuid[])`, [TENANTS]);
  }
  await owner.query(`delete from tenants where id = any($1::uuid[])`, [TENANTS]);
  await owner.query(`delete from users where id = any($1::uuid[])`, [PEOPLE]);
}

/** Opens the desk as `userId` — null is nobody — and returns its markup. */
async function open(userId: string | null, slug: string): Promise<string> {
  who.userId = userId;
  return renderToStaticMarkup(await DeskPage({ params: Promise.resolve({ slug }) }));
}

/** Everything a reader sees, tag by tag, with the markup taken away. */
const words = (html: string) =>
  html
    .replace(/<[^>]+>/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

describe("/o/[slug]/desk — a plain list by seats, and the two sentences (SPEC-0005 C1a)", () => {
  beforeAll(async () => {
    owner = ownerPool();
    await sweep();

    await owner.query(
      `insert into tenants (id, name, slug) values
         ($1, 'Desk Page Here Ltd', $2), ($3, 'Desk Page Elsewhere Ltd', $4)`,
      [TENANT.here, SLUG.here, TENANT.elsewhere, SLUG.elsewhere],
    );
    for (const [name, userId] of Object.entries(PERSON)) {
      await owner.query(`insert into users (id, email) values ($1, $2)`, [
        userId,
        `${name}@desk-page.invalid`,
      ]);
    }
    await owner.query(
      `insert into memberships (tenant_id, user_id, role) values ($1, $2, 'owner')`,
      [TENANT.here, PERSON.member],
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
    // THE HOLDER'S SEAT ELSEWHERE GOES FIRST — the same person, the other
    // tenant — and the auditor's seat before the mediator's, so a line that
    // reads its roles in grant order says "auditor, mediator".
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
                (select count(*) from users where email like '%@desk-page.invalid')::int as users`,
      );
      expect(rows, "this file leaves nothing behind").toEqual([{ tenants: 0, users: 0 }]);
    } finally {
      await owner.end();
    }
  });

  it("sends a visitor with no session to sign in, before anything about the slug is decided", async () => {
    await expect(open(null, SLUG.here)).rejects.toThrow("NEXT_REDIRECT /sign-in");
    await expect(open(null, SLUG.nowhere)).rejects.toThrow("NEXT_REDIRECT /sign-in");
  });

  it("lists the asset the person holds a seat on here, its roles beside it, and nothing else", async () => {
    const html = await open(PERSON.holder, SLUG.here);
    expect(words(html)).toEqual(["Desk Page Ordinaries · mediator, auditor"]);

    // THE NEGATIVE SWEEP. Her seat elsewhere is hers too: it is not on this
    // page, and neither is any id this file planted.
    expect(html).not.toContain("Elsewhere");
    expect(html).not.toContain("de5cde5c-");

    expect(words(await open(PERSON.holder, SLUG.elsewhere))).toEqual([
      "Desk Page Elsewhere Notes · mediator",
    ]);
  });

  it("opens for a member who holds no seat, lists nothing, and says why", async () => {
    const html = await open(PERSON.member, SLUG.here);
    expect(words(html)).toEqual([EMPTY_DESK]);
    expect(html).not.toContain("<li");
  });

  it("refuses an operator the person holds nothing in exactly as one that does not exist", async () => {
    await expect(open(PERSON.stranger, SLUG.here)).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(open(PERSON.stranger, SLUG.nowhere)).rejects.toThrow("NEXT_NOT_FOUND");
    // A member of one operator is a stranger at the other.
    await expect(open(PERSON.member, SLUG.elsewhere)).rejects.toThrow("NEXT_NOT_FOUND");

    // And what Next renders for it is the one sentence, with nothing beside it.
    expect(words(renderToStaticMarkup(<DeskNotFound />))).toEqual([REFUSAL]);
  });
});
