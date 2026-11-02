/**
 * SPEC-0005 DESK CHORE 7 — THE TOKENIZE PAGE, RENDERED AND POSTED
 * (`/o/[slug]/assets/[assetId]/tokenize`; the brief §3.4, §4.5; the order
 * §0.6; addendum 1, A2).
 *
 * The one-button form was the last act inline on a reading page; it is a page
 * of its own now, in the publish page's shape:
 *
 *   THE GATE, IN THE PUBLISH PAGE'S ORDER: the session; the desk; the owner or
 *   an admin; the asset among the desk's; and THE ASSET WITH NO CHAIN ROW —
 *   an asset in flight or on chain has no Tokenize page. Anything else is the
 *   one 404 with the operator's own pages' sentence: a seat holder, a
 *   stranger, another operator's asset, an asset on chain, one in flight.
 *
 *   THE PAGE: the crumb — the asset's ancestors and the asset — the heading
 *   naming the asset, the sentence that says what tokenizing does and that it
 *   cannot be undone (rule 3), the record in a card, and the form: its two
 *   hidden fields, the button with the supply in it, *Cancel* back to the
 *   asset.
 *
 *   POSTED from the page's own markup — the form's hidden fields read back,
 *   never supplied here (CLAUDE.md: a test may drive a form, not supply its
 *   parts). `tokenizeAsset` keeps its body: success on the Overview with its
 *   banner and one job queued — the act enqueues and returns (C25); the chain
 *   row is the gateway's, written when it takes the job. A second post before
 *   then converges on the one job. Once the row exists, a stale form answers
 *   `_already` ON THE OVERVIEW (A2: the Tokenize page 404s for the very state
 *   `_already` reports, and a page that is gone does not answer), writing no
 *   second row and no second job. `_ceiling` and
 *   `_supply` cannot come from this act — the schema holds every supply in
 *   (0, 100,000,000] — so the page is proven to say each `asset_tokenize_`
 *   sentence it is handed by address.
 *
 * THREE THINGS ARE STOOD IN FOR: the session, `next/navigation`, and the
 * cookie store, empty. The rest is real.
 *
 * Rows the act writes are swept with this file's tenants (rule 10: broader
 * than the delete). This file's own namespace (rule 27): ids `70ce1e5a-…`,
 * slugs `dc7-tokenize-…`, addresses `…@dc7-tokenize.invalid`, chain codes
 * `DC7TK…`, and on-chain ids in [4,250,000,100, 4,250,000,200).
 */
import type { Pool } from "pg";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ownerPool, plantDefaultPolicy } from "@/db/__tests__/helpers";
import { cellText } from "@/test/markup";
import { type W4Asset, type W4Person, leftOfW4World, plantW4World, sweepW4World, w4World } from "@/test/w4-world";
import { BANNERS } from "../_components/shared";
import { ISSUER_WORDS, TOKENIZE_WORDS } from "../_components/words";

const who = vi.hoisted(() => ({ userId: null as string | null, email: "" }));

vi.mock("@/auth", () => ({
  getSession: async () =>
    who.userId === null
      ? null
      : { userId: who.userId, subject: "dc7-tokenize", email: who.email, issuer: "urn:fiamora:test", absoluteExpiry: 0, issuedAt: 0 },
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
  cookies: async () => ({ get: () => undefined, set: () => {} }),
}));

import OwnerOrAdminOnly from "../_components/owner-or-admin-only";
import TokenizeNotFound from "../[slug]/assets/[assetId]/tokenize/not-found";
import TokenizePage from "../[slug]/assets/[assetId]/tokenize/page";
import { tokenizeAsset } from "../[slug]/assets/[assetId]/actions";

const id = (group: string, n: string) => `70ce1e5a-${group}-4000-8000-0000000000${n}`;
const TENANT = { halford: id("0001", "01"), abc: id("0001", "02") };
const SLUG = { halford: "dc7-tokenize-halford", abc: "dc7-tokenize-abc" };
const PERSON = {
  martin: id("0002", "01"),
  // An admin of Halford.
  rae: id("0002", "02"),
  // The issuer seat on A — a seat holder, no membership: the act is the operator's.
  priya: id("0002", "03"),
  stranger: id("0002", "04"),
  ade: id("0002", "05"),
} as const;
type Person = keyof typeof PERSON;
const EMAIL = Object.fromEntries(Object.keys(PERSON).map((name) => [name, `${name}@dc7-tokenize.invalid`])) as Record<Person, string>;
const ENTITY = { riverside: id("0003", "01"), cinecity: id("0003", "02") };
const ENTITY_NAME = { riverside: "DC7 Tokenize Riverside Developments Ltd", cinecity: "DC7 Tokenize Cinecity Fund LP" };
/** A and E have no chain row; B is on chain; C's burst is in flight; D is ABC's. */
const ASSET = { a: id("0004", "0a"), e: id("0004", "0e"), b: id("0004", "0b"), c: id("0004", "0c"), d: id("0004", "0d") };
const ASSET_NAME = {
  a: "DC7 Tokenize Riverside Loan Notes",
  e: "DC7 Tokenize Riverside Bonds",
  b: "DC7 Tokenize Walkthrough Ordinaries",
  c: "DC7 Tokenize Quiet Units",
  d: "DC7 Tokenize Cinecity Fund units",
};
/** THE PARTITION (rule 27): this file's on-chain ids — beside the evidence page's [4,250,000,000, 4,250,000,100), never inside it. */
const ON_CHAIN_SPAN = [4_250_000_100, 4_250_000_200] as const;

let owner: Pool;

function as(person: Person | null): void {
  who.userId = person === null ? null : PERSON[person];
  who.email = person === null ? "" : EMAIL[person];
}

const render = async (page: Promise<unknown>) => renderToStaticMarkup((await page) as ReactElement);

/** The Tokenize page, as `person` — null is nobody. */
async function open(person: Person | null, slug: string, assetId: string, query: Record<string, string> = {}): Promise<string> {
  as(person);
  return render(TokenizePage({ params: Promise.resolve({ slug, assetId }), searchParams: Promise.resolve(query) }));
}

/** A page's refusal, read as the one 404. */
async function refused(person: Person | null, slug: string, assetId: string): Promise<string> {
  try {
    await open(person, slug, assetId);
  } catch (cause) {
    return cause instanceof Error ? cause.message : String(cause);
  }
  return "rendered";
}

/** THE ADDRESSES — spelled here, the contract, never computed by the paths under test. */
const assetUrl = (slug: string, assetId: string) => `/o/${slug}/assets/${assetId}`;

const words = (html: string) =>
  html
    .replace(/<[^>]+>/g, "\n")
    .replaceAll("&#x27;", "'")
    .replaceAll("&quot;", '"')
    .replaceAll("&amp;", "&")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

const anchors = (html: string) =>
  [...html.matchAll(/<a\b[^>]*href="([^"]*)"[^>]*>([^<]*)<\/a>/g)].map((m): [string, string] => [(m[1] ?? "").replaceAll("&amp;", "&"), m[2] ?? ""]);

/** The crumb: every step a link — or none at all. */
function crumbOf(html: string): [string, string][] {
  const start = html.indexOf('<nav aria-label="Breadcrumb"');
  return start < 0 ? [] : anchors(html.slice(start, html.indexOf("</nav>", start)));
}

/** Every form on the page, as markup. */
const forms = (html: string) =>
  html
    .split("<form")
    .slice(1)
    .map((rest) => rest.slice(0, rest.indexOf("</form>")));

/** A form's hidden inputs, as a browser carries them. */
const hidden = (form: string): Record<string, string> =>
  Object.fromEntries([...form.matchAll(/<input[^>]*type="hidden"[^>]*name="([^"]+)"[^>]*value="([^"]*)"/g)].map((m) => [m[1] ?? "", m[2] ?? ""]));

/** Posts a form's own fields as `person`, and returns where the act sent them. */
async function post(person: Person, fields: Record<string, string>): Promise<string> {
  as(person);
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) body.set(name, value);
  try {
    await tokenizeAsset(body);
  } catch (cause) {
    const match = /^NEXT_REDIRECT (.+)$/.exec(cause instanceof Error ? cause.message : String(cause));
    if (match) return match[1] as string;
    throw cause;
  }
  throw new Error("the act returned instead of redirecting");
}

async function written(assetId: string): Promise<{ rows: { burst_state: string }[]; jobs: number }> {
  const { rows } = await owner.query(`select burst_state from chain_assets where asset_id = $1`, [assetId]);
  const { rows: jobs } = await owner.query(`select count(*)::int as n from chain_jobs where kind = 'tokenize' and domain_ref = $1`, [assetId]);
  return { rows, jobs: jobs[0].n as number };
}

async function sweep(): Promise<void> {
  const tenants = Object.values(TENANT);
  for (const table of ["chain_jobs", "chain_assets", "seats", "asset_policies", "assets", "legal_entities", "memberships"]) {
    await owner.query(`delete from ${table} where tenant_id = any($1::uuid[])`, [tenants]);
  }
  await owner.query(`delete from tenants where id = any($1::uuid[])`, [tenants]);
  await owner.query(`delete from users where id = any($1::uuid[]) or email like '%@dc7-tokenize.invalid'`, [Object.values(PERSON)]);
}

describe("desk chore 7 — the Tokenize page: the gate, the record, the act posted from it, its answers", () => {
  beforeAll(async () => {
    owner = ownerPool();
    await sweep();
    const { rows: span } = await owner.query(
      `select count(*)::int as n from chain_assets where on_chain_asset_id >= $1 and on_chain_asset_id < $2`,
      [...ON_CHAIN_SPAN],
    );
    expect(span, "the on-chain span is this file's alone").toEqual([{ n: 0 }]);

    await owner.query(`insert into tenants (id, name, slug) values ($1, 'DC7 Tokenize Halford Demo Ltd', $2), ($3, 'DC7 Tokenize ABC Fintech Ltd', $4)`, [
      TENANT.halford,
      SLUG.halford,
      TENANT.abc,
      SLUG.abc,
    ]);
    for (const [name, userId] of Object.entries(PERSON) as [Person, string][]) {
      await owner.query(`insert into users (id, email) values ($1, $2)`, [userId, EMAIL[name]]);
    }
    await owner.query(`insert into memberships (tenant_id, user_id, role) values ($1, $2, 'owner'), ($1, $3, 'admin'), ($4, $5, 'owner')`, [
      TENANT.halford,
      PERSON.martin,
      PERSON.rae,
      TENANT.abc,
      PERSON.ade,
    ]);
    await owner.query(
      `insert into legal_entities (id, tenant_id, legal_name, entity_kind, jurisdiction, registration_ref)
       values ($1, $2, $3, 'company', 'GB', 'DC7T0001'), ($4, $5, $6, 'fund', 'GB', 'DC7T0002')`,
      [ENTITY.riverside, TENANT.halford, ENTITY_NAME.riverside, ENTITY.cinecity, TENANT.abc, ENTITY_NAME.cinecity],
    );
    for (const [assetId, tenantId, entityId, name, supply, currency] of [
      [ASSET.a, TENANT.halford, ENTITY.riverside, ASSET_NAME.a, 1000, "GBP"],
      [ASSET.e, TENANT.halford, ENTITY.riverside, ASSET_NAME.e, 250, "EUR"],
      [ASSET.b, TENANT.halford, ENTITY.riverside, ASSET_NAME.b, 5000, "GBP"],
      [ASSET.c, TENANT.halford, ENTITY.riverside, ASSET_NAME.c, 300, "GBP"],
      [ASSET.d, TENANT.abc, ENTITY.cinecity, ASSET_NAME.d, 100000, "GBP"],
    ] as const) {
      await owner.query(
        `insert into assets (id, tenant_id, legal_entity_id, name, instrument_type, total_supply, denomination_currency)
         values ($1, $2, $3, $4, 'bond_note', $5, $6)`,
        [assetId, tenantId, entityId, name, supply, currency],
      );
      // W4 (addendum 1, A): each asset's v1, as 0064 would have written it — `permit`, the platform's.
      await plantDefaultPolicy(owner, { tenantId, assetId });
    }
    await owner.query(`insert into seats (tenant_id, asset_id, user_id, role, granted_by) values ($1, $2, $3, 'issuer', $4)`, [
      TENANT.halford,
      ASSET.a,
      PERSON.priya,
      PERSON.martin,
    ]);
    // B ON CHAIN; C IN FLIGHT — a row, no id.
    await owner.query(
      `insert into chain_assets (tenant_id, asset_id, on_chain_asset_id, code, decimals, supply, burst_state)
       values ($1, $2, $3, 'DC7TKB', 0, 5000, 'complete'), ($1, $4, null, 'DC7TKC', 0, 300, 'pending')`,
      [TENANT.halford, ASSET.b, ON_CHAIN_SPAN[0] + 1, ASSET.c],
    );
  });

  afterAll(async () => {
    try {
      await sweep();
      const { rows } = await owner.query(
        `select (select count(*) from tenants where slug like 'dc7-tokenize-%' or id::text like '70ce1e5a-%')::int as tenants,
                (select count(*) from users where email like '%@dc7-tokenize.invalid' or id::text like '70ce1e5a-%')::int as users,
                (select count(*) from chain_assets where code like 'DC7TK%' or asset_id::text like '70ce1e5a-%')::int as chain,
                (select count(*) from chain_jobs where domain_ref like '70ce1e5a-%')::int as jobs`,
      );
      expect(rows, "this file leaves nothing behind").toEqual([{ tenants: 0, users: 0, chain: 0, jobs: 0 }]);
    } finally {
      await owner.end();
    }
  });

  it("sends a visitor with no session to sign in, before anything about the route is decided", async () => {
    await expect(open(null, SLUG.halford, ASSET.a)).rejects.toThrow("NEXT_REDIRECT /sign-in");
  });

  it("the owner and an admin — the crumb to the asset, the heading naming it, the sentence, the record, the form with its two hidden fields, the button with the supply in it, Cancel back to the asset (§3.4)", async () => {
    for (const person of ["martin", "rae"] as const) {
      const html = await open(person, SLUG.halford, ASSET.a);
      expect(crumbOf(html), person).toEqual([
        [`/o/${SLUG.halford}/entities`, ISSUER_WORDS.legalEntities],
        [`/o/${SLUG.halford}/entities/${ENTITY.riverside}`, ENTITY_NAME.riverside],
        [assetUrl(SLUG.halford, ASSET.a), ASSET_NAME.a],
      ]);
      expect(html, person).toMatch(new RegExp(`<h1[^>]*>Tokenize ${ASSET_NAME.a}</h1>`));
      expect(words(html), person).toContain(
        `Tokenizing creates ${ASSET_NAME.a} on the chain with its whole supply of 1,000 tokens — four extrinsics in one burst, each recorded as evidence as it confirms. It cannot be undone.`,
      );
      // THE RECORD, in its card: the asset, its entity, the supply, the denomination.
      const start = html.indexOf(`<section aria-label="${TOKENIZE_WORDS.record}"`);
      expect(start, `${person}: the record's card`).toBeGreaterThan(-1);
      const record = html.slice(start, html.indexOf("</section>", start));
      expect(
        [...record.matchAll(/<dt\b[^>]*>([\s\S]*?)<\/dt>\s*<dd\b[^>]*>([\s\S]*?)<\/dd>/g)].map((m) => [cellText(m[1] ?? ""), cellText(m[2] ?? "")]),
        person,
      ).toEqual([
        [TOKENIZE_WORDS.keys.asset, ASSET_NAME.a],
        [TOKENIZE_WORDS.keys.entity, ENTITY_NAME.riverside],
        [TOKENIZE_WORDS.keys.supply, "1,000 tokens"],
        [TOKENIZE_WORDS.keys.denominatedIn, "GBP (£)"],
      ]);
      // THE FORM: ONE, its hidden fields the operator and the asset — NAMED `tokenizeAssetId`, the harness selects by it — and no supply typed (ruling 21).
      expect(forms(html), person).toHaveLength(1);
      expect(hidden(forms(html)[0] as string), person).toEqual({ slug: SLUG.halford, tokenizeAssetId: ASSET.a });
      expect(html, person).not.toContain('name="tokenizeSupply"');
      expect(words(forms(html)[0] as string), person).toEqual(expect.arrayContaining(["Tokenize 1,000 tokens", ISSUER_WORDS.cancel]));
      expect(anchors(forms(html)[0] as string), person).toEqual([[assetUrl(SLUG.halford, ASSET.a), ISSUER_WORDS.cancel]]);
    }
  });

  it("the asset's own denomination, never the default", async () => {
    const html = await open("martin", SLUG.halford, ASSET.e);
    expect(words(html)).toContain("EUR (€)");
    expect(words(html)).toContain("Tokenize 250 tokens");
  });

  it("the gate — the issuer seat on another asset, a stranger, another operator's owner, another operator's asset, an asset on chain and one in flight: each the one 404, the operator's own pages' sentence", async () => {
    // W4 (ruling 6.5): THE ISSUER SEAT'S OWN WRITE — Priya, A's issuer seat and no membership, reads A's Tokenize page,
    // its crumb the asset alone (the seat's way in is the menu's); on E, where she holds nothing, the one 404.
    const seat = await open("priya", SLUG.halford, ASSET.a);
    expect(crumbOf(seat)).toEqual([[assetUrl(SLUG.halford, ASSET.a), ASSET_NAME.a]]);
    for (const [person, slug, assetId, why] of [
      ["priya", SLUG.halford, ASSET.e, "the issuer seat on another asset"],
      ["stranger", SLUG.halford, ASSET.a, "a stranger"],
      ["ade", SLUG.halford, ASSET.a, "another operator's owner, at this operator's address"],
      ["martin", SLUG.halford, ASSET.d, "another operator's asset, at this operator's address"],
      ["martin", SLUG.halford, ASSET.b, "an asset on chain"],
      ["martin", SLUG.halford, ASSET.c, "an asset whose burst is in flight"],
      ["martin", SLUG.halford, "not-an-id", "an id that is not one"],
    ] as const) {
      expect(await refused(person, slug, assetId), why).toBe("NEXT_NOT_FOUND");
    }
    expect(renderToStaticMarkup(TokenizeNotFound())).toBe(renderToStaticMarkup(OwnerOrAdminOnly()));
  });

  it("posted from the page — the burst queued, one job, the answer on the Overview; a second post converges on the same job; once the gateway has written the chain row, a stale form answers already on the Overview and the page is gone (A2)", async () => {
    const page = await open("martin", SLUG.halford, ASSET.a);
    const fields = hidden(forms(page)[0] as string);
    expect(await written(ASSET.a)).toEqual({ rows: [], jobs: 0 });

    // THE ACT ENQUEUES AND RETURNS (C25): one job — the chain row is the gateway's to write, when it takes the job
    // (`reconcile.rs`), not the act's.
    expect(await post("martin", fields)).toBe(`${assetUrl(SLUG.halford, ASSET.a)}?tab=overview&msg=asset_tokenize_queued`);
    expect(await written(ASSET.a)).toEqual({ rows: [], jobs: 1 });

    // A SECOND TAB BEFORE THE GATEWAY HAS TAKEN IT: the enqueue's idempotency converges on the one job — queued, again,
    // and nothing written twice.
    expect(await post("martin", fields)).toBe(`${assetUrl(SLUG.halford, ASSET.a)}?tab=overview&msg=asset_tokenize_queued`);
    expect(await written(ASSET.a), "no second job").toEqual({ rows: [], jobs: 1 });

    // THE GATEWAY'S FIRST WRITE, stood in for: the chain row, pending, no id — as `reconcile.rs` inserts it.
    await owner.query(`insert into chain_assets (tenant_id, asset_id, code, decimals, supply, burst_state) values ($1, $2, 'DC7TKA', 0, 1000, 'pending')`, [
      TENANT.halford,
      ASSET.a,
    ]);
    // A STALE FORM NOW: already, ON THE OVERVIEW — this page is gone for the very state `_already` reports (A2).
    expect(await post("martin", fields)).toBe(`${assetUrl(SLUG.halford, ASSET.a)}?tab=overview&msg=asset_tokenize_already`);
    expect(await written(ASSET.a), "no second row, no second job").toEqual({ rows: [{ burst_state: "pending" }], jobs: 1 });
    expect(await refused("martin", SLUG.halford, ASSET.a), "the page, gone with the burst in flight").toBe("NEXT_NOT_FOUND");
  });

  it("a person the form does not admit is answered on the Overview, as before — the Tokenize page would 404 the very person it refuses", async () => {
    expect(await post("priya", { slug: SLUG.halford, tokenizeAssetId: ASSET.e })).toBe(`${assetUrl(SLUG.halford, ASSET.e)}?tab=overview&msg=no_tenant`);
    expect(await written(ASSET.e)).toEqual({ rows: [], jobs: 0 });
  });

  it("the page says each asset_tokenize_ sentence it is handed by address — the two the schema keeps unreachable among them — and no other banner", async () => {
    for (const code of ["asset_tokenize_ceiling", "asset_tokenize_supply"] as const) {
      expect(words(await open("martin", SLUG.halford, ASSET.e, { msg: code })), code).toContain(BANNERS[code].text);
    }
    // ANOTHER FORM'S KEY IS NOT THIS PAGE'S: said nowhere here.
    expect(words(await open("martin", SLUG.halford, ASSET.e, { msg: "offering_currency_mismatch" }))).not.toContain(BANNERS.offering_currency_mismatch.text);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * SPEC-0005 W4 — TOKENISE, THE ISSUER SEAT'S OWN WRITE (the order's stop 7;
 * ruling 6.5; addendum 1, K): through `issuerOrAdminFrom`. The duties world
 * under this file's prefix, `d07e4a07` (rule 27): Nadia B's issuer seat and
 * nothing else; Priya A's mediator; Lee a plain member.
 * ══════════════════════════════════════════════════════════════════════════ */
describe("W4 — Tokenize for the issuer seat on its own asset: Nadia admitted on B and refused on A; a mediator's seat and a plain member refused", () => {
  const W = w4World("d07e4a07");
  let w4owner: Pool;
  const slug = W.tenants.halford.slug;
  const overview = (asset: W4Asset) => `/o/${slug}/assets/${W.assets[asset].id}?tab=overview`;

  async function postW(person: W4Person, asset: W4Asset): Promise<string> {
    who.userId = W.people[person].id;
    who.email = W.people[person].email;
    const body = new FormData();
    body.set("slug", slug);
    body.set("tokenizeAssetId", W.assets[asset].id);
    try {
      await tokenizeAsset(body);
    } catch (cause) {
      const match = /^NEXT_REDIRECT (.+)$/.exec(cause instanceof Error ? cause.message : String(cause));
      if (match) return match[1] as string;
      throw cause;
    }
    throw new Error("the act returned instead of redirecting");
  }

  const jobsOn = async (asset: W4Asset) =>
    (await w4owner.query<{ n: number }>(`select count(*)::int as n from chain_jobs where kind = 'tokenize' and domain_ref = $1`, [W.assets[asset].id])).rows[0]!.n;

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

  it("refuses A for Nadia, and B for B's mediator and for a plain member — each answered on the Overview, nothing queued", async () => {
    expect(await postW("nadia", "a")).toBe(`${overview("a")}&msg=no_tenant`);
    expect(await postW("priya", "b")).toBe(`${overview("b")}&msg=no_tenant`);
    expect(await postW("lee", "b")).toBe(`${overview("b")}&msg=no_tenant`);
    expect(await jobsOn("a")).toBe(0);
    expect(await jobsOn("b")).toBe(0);
  });

  it("admits Nadia on B: the burst queued, one job, the answer on the Overview — the owner's act, by the seat that is the asset's own", async () => {
    expect(await postW("nadia", "b")).toBe(`${overview("b")}&msg=asset_tokenize_queued`);
    expect(await jobsOn("b")).toBe(1);
  });
});
