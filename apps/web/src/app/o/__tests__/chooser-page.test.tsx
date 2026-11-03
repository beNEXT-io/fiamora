/**
 * SPEC-0005 C1b — THE CHOOSER, RENDERED (`/o`).
 *
 * `desk.test.ts` proves `listStanding`. This proves the page that renders it:
 * session → `listStanding` → the two lists, each row a link, under the header
 * and Sign out; a person with nothing in either list given the empty state.
 * The page is called as the function it is and its markup read (RENDERED,
 * NOT MAPPED — rule 15), against rows planted for it; the words are read from
 * `_components/words.ts`, their one home, never retyped.
 *
 * TWO THINGS ARE STOOD IN FOR, as in `desk-page.test.tsx`: the session and
 * `next/navigation`, whose `redirect()` works by throwing. `@/modules/platform`
 * and the database are the real ones.
 *
 * THE DECOYS ARE THE MODULE TEST'S, SEEN FROM THE PAGE: ABC's tenant carries
 * the lower id and the earlier name while Halford is the older, so a chooser
 * that lists by id or by name reads ABC first; Tom's participation is inside
 * ABC's tenant and must reach the page as a venue, never as a desk.
 *
 * DESK CHORE 1 (the order §2 and §4.4; addendum 1, item 3): a person with
 * nothing in either list is no longer sent to the legacy page. The chooser
 * renders its own empty state — one sentence, and, for an invitee holding the
 * hop cookie, the way back to that venue (the slug, never the token) — so no
 * two pages can redirect to each other. And `/` sends a session where
 * `landingFor` lands it. The hop is the third thing stood in for here.
 *
 * SPEC-0005 W3 (decoy (e); the order §2; addendum 1, rulings 4 and 19): the
 * redeem route draws no page, so a refused redemption lands here with its key
 * — `/o?msg=seat_…` — and the chooser says the one sentence for it above its
 * own content, read from `SEAT_WORDS`; a key it does not know says nothing.
 * The page takes `searchParams` from W3 on, so every render here passes them.
 *
 * This file's own namespace (rule 27): ids `c1bc005e-…`, slugs
 * `chooser-page-…`, addresses `…@chooser-page.invalid`.
 */
import type { Pool } from "pg";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ownerPool, plantDefaultPolicies } from "@/db/__tests__/helpers";
import { CHOOSER_WORDS, SEAT_WORDS } from "../_components/words";

const who = vi.hoisted(() => ({
  userId: null as string | null,
  email: "",
  hop: null as { slug: string; token: string } | null,
}));

vi.mock("@/auth", () => ({
  getSession: async () =>
    who.userId === null
      ? null
      : {
          userId: who.userId,
          subject: "chooser-page",
          email: who.email,
          issuer: "urn:fiamora:test",
          absoluteExpiry: 0,
          issuedAt: 0,
        },
}));

vi.mock("@/app/_lib/invite-cookie", () => ({
  readInviteHop: async () => who.hop,
}));

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  redirect: (to: string) => {
    throw new Error(`NEXT_REDIRECT ${to}`);
  },
}));

import Home from "../../page";
import ChooserPage from "../page";

const id = (group: string, n: string) => `c1bc005e-${group}-4000-8000-0000000000${n}`;

// ABC takes the lower id and the earlier name; Halford is the older operator.
const TENANT = { abc: id("0001", "01"), halford: id("0001", "02") };
const SLUG = { halford: "chooser-page-halford", abc: "chooser-page-abc" };
const NAME = { halford: "Chooser Page Halford Ltd", abc: "Chooser Page ABC Ltd" };
const PERSON = { priya: id("0002", "01"), tom: id("0002", "02"), ade: id("0002", "03"), nobody: id("0002", "04") };
const EMAIL = Object.fromEntries(Object.keys(PERSON).map((name) => [name, `${name}@chooser-page.invalid`])) as Record<
  keyof typeof PERSON,
  string
>;
const ENTITY = { halford: id("0003", "01"), abc: id("0003", "02") };
const ASSET = { a: id("0004", "01"), c: id("0004", "02") };
const VENUE = { id: id("0005", "01"), slug: "chooser-page-market", name: "Chooser Page Market" };
const INVITATION = id("0006", "01");
const PARTICIPATION = id("0007", "01");
const TENANTS = Object.values(TENANT);
const PEOPLE = Object.values(PERSON);

const T0 = "2026-10-01T09:00:00.000Z";
const at = (hours: number) => new Date(Date.parse(T0) + hours * 3_600_000).toISOString();

let owner: Pool;

async function sweep(): Promise<void> {
  for (const table of ["seats", "participations", "invitations", "marketplaces", "asset_policies", "assets", "legal_entities", "memberships"]) {
    await owner.query(`delete from ${table} where tenant_id = any($1::uuid[])`, [TENANTS]);
  }
  await owner.query(`delete from tenants where id = any($1::uuid[])`, [TENANTS]);
  await owner.query(`delete from users where id = any($1::uuid[])`, [PEOPLE]);
}

type Query = Record<string, string | string[] | undefined>;
/** The chooser as W3 shapes it: it reads `?msg=` (the order §2). Called through this type so the page's own may widen. */
const chooser = ChooserPage as unknown as (props: { searchParams: Promise<Query> }) => Promise<ReactElement>;

/** Opens the chooser as `person` — null is nobody signed in — with the query given, and returns its markup. */
async function open(person: keyof typeof PERSON | null, query: Query = {}): Promise<string> {
  who.userId = person === null ? null : PERSON[person];
  who.email = person === null ? "" : EMAIL[person];
  return renderToStaticMarkup(await chooser({ searchParams: Promise.resolve(query) }));
}

/** Where `/` sends `person` — null is nobody signed in. */
async function root(person: keyof typeof PERSON | null): Promise<string> {
  who.userId = person === null ? null : PERSON[person];
  who.email = person === null ? "" : EMAIL[person];
  try {
    await Home();
  } catch (cause) {
    const match = /^NEXT_REDIRECT (.+)$/.exec(cause instanceof Error ? cause.message : String(cause));
    if (match) return match[1] as string;
    throw cause;
  }
  throw new Error("/ rendered instead of redirecting");
}

/** Every anchor on the page: its href and its text. */
const anchors = (html: string) =>
  [...html.matchAll(/<a\b[^>]*href="([^"]*)"[^>]*>([^<]*)<\/a>/g)].map((m): [string, string] => [m[1] ?? "", m[2] ?? ""]);

/** Everything a reader sees, tag by tag, with the markup taken away. */
const words = (html: string) =>
  html
    .replace(/<[^>]+>/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

describe("/o — the chooser: where you hold seats, where you invest (SPEC-0005 C1b)", () => {
  beforeAll(async () => {
    owner = ownerPool();
    await sweep();

    await owner.query(
      `insert into tenants (id, name, slug, created_at) values ($1, $2, $3, $4), ($5, $6, $7, $8)`,
      [TENANT.halford, NAME.halford, SLUG.halford, at(0), TENANT.abc, NAME.abc, SLUG.abc, at(1)],
    );
    for (const [name, userId] of Object.entries(PERSON)) {
      await owner.query(`insert into users (id, email, display_name) values ($1, $2, $3)`, [
        userId,
        EMAIL[name as keyof typeof PERSON],
        // The pair that diverges: Priya has a display name, nobody else does.
        name === "priya" ? "Priya C." : null,
      ]);
    }
    await owner.query(`insert into memberships (tenant_id, user_id, role) values ($1, $2, 'owner')`, [
      TENANT.abc,
      PERSON.ade,
    ]);
    await owner.query(
      `insert into legal_entities (id, tenant_id, legal_name, entity_kind, jurisdiction, registration_ref)
       values ($1, $2, 'Chooser Page Issuer Ltd', 'company', 'GB', 'C1BC0001'),
              ($3, $4, 'Chooser Page Fund LP', 'fund', 'GB', 'C1BC0002')`,
      [ENTITY.halford, TENANT.halford, ENTITY.abc, TENANT.abc],
    );
    await owner.query(
      `insert into assets (id, tenant_id, legal_entity_id, name, instrument_type, total_supply)
       values ($1, $2, $3, 'Chooser Page Ordinaries', 'equity_share', 5000),
              ($4, $5, $6, 'Chooser Page Fund units', 'fund_unit', 100000)`,
      [ASSET.a, TENANT.halford, ENTITY.halford, ASSET.c, TENANT.abc, ENTITY.abc],
    );
    // W4 (addendum 1, A): each asset's v1, as 0064 would have written it — `permit`, the platform's.
    await plantDefaultPolicies(owner, [TENANT.halford, TENANT.abc]);
    for (const [tenantId, assetId, userId, role, grantedBy] of [
      [TENANT.abc, ASSET.c, PERSON.priya, "mediator", PERSON.ade],
      [TENANT.halford, ASSET.a, PERSON.priya, "mediator", PERSON.priya],
      [TENANT.halford, ASSET.a, PERSON.priya, "auditor", PERSON.priya],
      [TENANT.halford, ASSET.a, PERSON.tom, "auditor", PERSON.priya],
    ] as const) {
      await owner.query(
        `insert into seats (tenant_id, asset_id, user_id, role, granted_by) values ($1, $2, $3, $4, $5)`,
        [tenantId, assetId, userId, role, grantedBy],
      );
    }
    // Tom's participation on ABC's venue — inside ABC's tenant, and not a seat.
    await owner.query(`insert into marketplaces (id, tenant_id, name, slug) values ($1, $2, $3, $4)`, [
      VENUE.id,
      TENANT.abc,
      VENUE.name,
      VENUE.slug,
    ]);
    await owner.query(
      `insert into invitations
         (id, tenant_id, marketplace_id, email, token_hash, expires_at, invited_by, status, redeemed_at, redeemed_by)
       values ($1, $2, $3, $4, 'chooser-page-tom', $5, $6, 'redeemed', $7, $8)`,
      [INVITATION, TENANT.abc, VENUE.id, EMAIL.tom, at(240), PERSON.ade, at(3), PERSON.tom],
    );
    await owner.query(
      `insert into participations (id, tenant_id, marketplace_id, user_id, invitation_id) values ($1, $2, $3, $4, $5)`,
      [PARTICIPATION, TENANT.abc, VENUE.id, PERSON.tom, INVITATION],
    );
  });

  afterAll(async () => {
    try {
      await sweep();
      const { rows } = await owner.query(
        `select (select count(*) from tenants where slug like 'chooser-page-%' or id::text like 'c1bc005e-%')::int as tenants,
                (select count(*) from marketplaces where slug like 'chooser-page-%')::int as marketplaces,
                (select count(*) from users where email like '%@chooser-page.invalid' or id::text like 'c1bc005e-%')::int as users`,
      );
      expect(rows, "this file leaves nothing behind").toEqual([{ tenants: 0, marketplaces: 0, users: 0 }]);
    } finally {
      await owner.end();
    }
  });

  it("sends a visitor with no session to sign in, before anything is read", async () => {
    await expect(open(null)).rejects.toThrow("NEXT_REDIRECT /sign-in");
  });

  it("lists Priya's two operators oldest first with what she holds at each, her name over her address, and no venue", async () => {
    const html = await open("priya");
    expect(words(html)).toEqual([
      "Priya C.",
      EMAIL.priya,
      "Sign out",
      CHOOSER_WORDS.seats,
      NAME.halford,
      "· mediator on 1 · auditor on 1",
      NAME.abc,
      "· mediator on 1",
      CHOOSER_WORDS.invest,
      CHOOSER_WORDS.none,
    ]);
    // Each row is a link to its desk, and the way out posts to the route.
    expect(html).toContain(`href="/o/${SLUG.halford}/desk"`);
    expect(html).toContain(`href="/o/${SLUG.abc}/desk"`);
    expect(html).toContain('action="/api/auth/sign-out"');
    expect(html).toContain('method="post"');
    // THE NEGATIVE SWEEP: no id this file planted is on the page.
    expect(html).not.toContain("c1bc005e-");
  });

  it("lists Tom's venue under where he invests and never under where he holds seats", async () => {
    const html = await open("tom");
    expect(words(html)).toEqual([
      EMAIL.tom,
      "Sign out",
      CHOOSER_WORDS.seats,
      NAME.halford,
      "· auditor on 1",
      CHOOSER_WORDS.invest,
      VENUE.name,
    ]);
    expect(html).toContain(`href="/m/${VENUE.slug}"`);
    expect(html).not.toContain(`href="/o/${SLUG.abc}/desk"`);
    expect(html).not.toContain(NAME.abc);
  });

  it("names a membership without a seat as owner · no seat", async () => {
    expect(words(await open("ade"))).toEqual([
      EMAIL.ade,
      "Sign out",
      CHOOSER_WORDS.seats,
      NAME.abc,
      "· owner · no seat",
      CHOOSER_WORDS.invest,
      CHOOSER_WORDS.none,
    ]);
  });

  it("gives a person with nothing in either list the chooser's empty state — one sentence, a page and not a redirect (desk chore 1)", async () => {
    who.hop = null;
    const html = await open("nobody");
    expect(words(html)).toEqual([EMAIL.nobody, "Sign out", CHOOSER_WORDS.nothing]);
    expect(anchors(html)).toEqual([]);
  });

  it("offers an invitee holding the hop the way back to the venue — the slug, never the token (desk chore 1, addendum 1 item 3)", async () => {
    who.hop = { slug: VENUE.slug, token: "chooser-page-hop-token" };
    try {
      const html = await open("nobody");
      const back = `${CHOOSER_WORDS.continueTo} /m/${VENUE.slug}`;
      expect(words(html)).toEqual([EMAIL.nobody, "Sign out", CHOOSER_WORDS.nothing, back]);
      expect(anchors(html)).toEqual([[`/m/${VENUE.slug}/invest`, back]]);
      expect(html).not.toContain("chooser-page-hop-token");
      // A person WITH standing is listed as before: the hop does not replace their lists.
      expect(words(await open("ade"))).not.toContain(back);
    } finally {
      who.hop = null;
    }
  });

  it("/ sends a session where its standing lands it, and no session to sign in (desk chore 1)", async () => {
    expect(await root(null)).toBe("/sign-in");
    expect(await root("priya")).toBe("/o");
    expect(await root("tom")).toBe(`/o/${SLUG.halford}/desk`);
    expect(await root("ade")).toBe(`/o/${SLUG.abc}/desk`);
    // Nothing at all: the chooser, which renders its empty state rather than sending them on.
    expect(await root("nobody")).toBe("/o");
  });

  it("W3 — says a refused redemption's sentence above its own content, one for each of the redeem's five keys, and nothing for a key it does not know", async () => {
    const REDEEM = ["seat_address", "seat_accepted", "seat_withdrawn", "seat_expired", "seat_none"] as const;
    for (const person of ["priya", "nobody"] as const) {
      const plain = words(await open(person));
      // THE SENTENCE GOES AFTER THE CHOOSER'S OWN HEADER, before its content.
      const cut = plain.indexOf("Sign out") + 1;
      expect(cut, person).toBeGreaterThan(0);
      for (const key of REDEEM) {
        expect(words(await open(person, { msg: key })), `${person} ${key}`).toEqual([...plain.slice(0, cut), SEAT_WORDS[key], ...plain.slice(cut)]);
      }
      // A KEY THE CHOOSER DOES NOT RENDER: an unknown one, the strip's own, the prototype's — and a key repeated.
      for (const msg of ["seat_bogus", "seat_pending", "__proto__", ["seat_none", "seat_none"]]) {
        expect(words(await open(person, { msg })), `${person} ${String(msg)}`).toEqual(plain);
      }
    }
  });

  /** A live platform seat for `person` while `body` runs — taken back after, whatever it did (rule 10's shape). */
  async function seated<T>(person: keyof typeof PERSON, body: () => Promise<T>): Promise<T> {
    const { rows } = await owner.query(`insert into platform_seats (user_id, note) values ($1, 'the chooser test') returning id`, [PERSON[person]]);
    try {
      return await body();
    } finally {
      await owner.query(`delete from platform_seats where id = $1`, [(rows[0] as { id: string }).id]);
    }
  }

  it("R1a — a session holding a live platform seat reads a THIRD list, The console, its one row a plain anchor to /console, after the two", async () => {
    const plain = await open("priya");
    expect(anchors(plain).map(([href]) => href), "no seat, no third list").not.toContain("/console");
    await seated("priya", async () => {
      const html = await open("priya");
      expect(words(html)).toEqual([...words(plain), CHOOSER_WORDS.console, CHOOSER_WORDS.consoleRow]);
      expect(anchors(html)).toContainEqual(["/console", CHOOSER_WORDS.consoleRow]);
      expect([CHOOSER_WORDS.console, CHOOSER_WORDS.consoleRow]).toEqual(["The console", "Console"]);
    });
  });

  it("R1a — a person with a platform seat and nothing else never reads the nothing sentence, even at /o — the console's list instead; and / sends them to /console", async () => {
    expect(await open("nobody")).toContain(CHOOSER_WORDS.nothing);
    await seated("nobody", async () => {
      const html = await open("nobody");
      expect(html).not.toContain(CHOOSER_WORDS.nothing);
      expect(anchors(html)).toContainEqual(["/console", CHOOSER_WORDS.consoleRow]);
      expect(await root("nobody")).toBe("/console");
    });
    // The seat taken back: the sentence again — nothing else changed.
    expect(await open("nobody")).toContain(CHOOSER_WORDS.nothing);
  });
});
