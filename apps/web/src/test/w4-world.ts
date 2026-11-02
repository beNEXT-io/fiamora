/**
 * SPEC-0005 W4 — THE DUTIES WORLD: the fixture's seats, planted under a file's
 * own namespace, for the tests of the duties policy, its warning, the refusal
 * under *forbid* and the issuer seat's own writes.
 *
 * WHY ONE WORLD (rule 9): five files ask the same question of the same shape —
 * the seats page, the Overview, the policy page, the routes, the issuer acts —
 * and a copy of the seats in each would be five places for one to drift. Each
 * file plants it under its own prefix (rule 27): ids `d07e4aNN-…`, slugs
 * `w4-NN-…`, addresses `…@w4-NN.invalid`, names `W4 NN …`; the world refuses a
 * prefix outside that span, so no two files meet.
 *
 * THE SHAPE IS THE FIXTURE'S SEATS (the order §0.5: "under the fixture's
 * seats"), the people by their fixture names:
 *
 *   Halford — Martin owner, Rae admin, Lee a plain member.
 *     A  Walkthrough Ordinaries: Martin issuer AND mediator (the overlap the
 *        warning names), Priya mediator, Tom auditor.
 *     B  Riverside Loan Notes:   Martin mediator, Priya mediator and auditor,
 *        Nadia issuer (W4, ruling 6.7: an issuer seat and nothing else —
 *        no membership, no other seat). No overlap on B.
 *   ABC — Ade owner.
 *     C  Cinecity Fund units:    Priya mediator. Another operator's asset, for
 *        the foreign-asset refusals.
 *   A stranger, with nothing anywhere.
 *
 * EVERY ASSET'S V1 (addendum 1, A), through the one helper. Halford's venue, an
 * available ruleset, and a DRAFT on each of A and B — the publish act's subject
 * — so the issuer seat's writes have something to write on.
 */
import type { Pool } from "pg";
import { plantChainHalf, plantDefaultPolicies } from "@/db/__tests__/helpers";
import { INVESTOR_CATEGORIES } from "@/modules/compliance";

/** The span every W4 world's prefix lies in (rule 27): `d07e4a01`…`d07e4aff`. */
const SPAN = /^d07e4a[0-9a-f]{2}$/;

export type W4Person = "martin" | "rae" | "lee" | "priya" | "tom" | "nadia" | "ade" | "stranger";
export type W4Asset = "a" | "b" | "c";

export function w4World(prefix: string) {
  if (!SPAN.test(prefix)) throw new Error(`a W4 world's prefix is d07e4aNN (rule 27): ${prefix}`);
  const nn = prefix.slice(-2);
  const id = (group: string, n: string) => `${prefix}-${group}-4000-8000-0000000000${n}`;
  const T0 = Date.parse("2026-10-30T09:00:00.000Z");
  const at = (hours: number) => new Date(T0 + hours * 3_600_000);
  const domain = `w4-${nn}.invalid`;
  const tenants = {
    halford: { id: id("0001", "01"), name: `W4 ${nn} Halford Demo Ltd`, slug: `w4-${nn}-halford` },
    abc: { id: id("0001", "02"), name: `W4 ${nn} ABC Fintech Ltd`, slug: `w4-${nn}-abc` },
  };
  const DISPLAY: Record<W4Person, string | null> = {
    martin: "Martin H.", rae: "Rae R.", lee: "Lee L.", priya: "Priya S.", tom: "Tom R.", nadia: "Nadia K.", ade: "Ade O.", stranger: null,
  };
  const ORDER: W4Person[] = ["martin", "rae", "lee", "priya", "tom", "nadia", "ade", "stranger"];
  const people = Object.fromEntries(
    ORDER.map((who, n) => [who, { id: id("0002", String(n + 1).padStart(2, "0")), email: `${who}@${domain}`, display: DISPLAY[who] }]),
  ) as Record<W4Person, { id: string; email: string; display: string | null }>;
  const entities = {
    walkthrough: { id: id("0003", "01"), tenant: "halford" as const, name: `W4 ${nn} Walkthrough Holdings Ltd` },
    riverside: { id: id("0003", "02"), tenant: "halford" as const, name: `W4 ${nn} Riverside Developments Ltd` },
    cinecity: { id: id("0003", "03"), tenant: "abc" as const, name: `W4 ${nn} Cinecity Fund LP` },
  };
  const assets: Record<W4Asset, { id: string; tenant: "halford" | "abc"; entity: keyof typeof entities; name: string; kind: string; supply: number }> = {
    a: { id: id("0004", "0a"), tenant: "halford", entity: "walkthrough", name: `W4 ${nn} Walkthrough Ordinaries`, kind: "equity_share", supply: 5000 },
    b: { id: id("0004", "0b"), tenant: "halford", entity: "riverside", name: `W4 ${nn} Riverside Loan Notes`, kind: "bond_note", supply: 1000 },
    c: { id: id("0004", "0c"), tenant: "abc", entity: "cinecity", name: `W4 ${nn} Cinecity Fund units`, kind: "fund_unit", supply: 100000 },
  };
  /** The fixture's seats on these three, by name, oldest grant first; Nadia's last, as the fixture's `0a`. */
  const seats: { key: string; asset: W4Asset; person: W4Person; role: "issuer" | "mediator" | "auditor" }[] = [
    { key: "martinIssuerA", asset: "a", person: "martin", role: "issuer" },
    { key: "martinMediatorA", asset: "a", person: "martin", role: "mediator" },
    { key: "martinMediatorB", asset: "b", person: "martin", role: "mediator" },
    { key: "priyaMediatorA", asset: "a", person: "priya", role: "mediator" },
    { key: "priyaMediatorB", asset: "b", person: "priya", role: "mediator" },
    { key: "priyaAuditorB", asset: "b", person: "priya", role: "auditor" },
    { key: "priyaMediatorC", asset: "c", person: "priya", role: "mediator" },
    { key: "tomAuditorA", asset: "a", person: "tom", role: "auditor" },
    { key: "nadiaIssuerB", asset: "b", person: "nadia", role: "issuer" },
  ];
  const seatIds = Object.fromEntries(seats.map((seat, n) => [seat.key, id("0005", String(n + 1).padStart(2, "0"))])) as Record<string, string>;
  const venue = { id: id("0006", "01"), name: `W4 ${nn} Halford Venue`, slug: `w4-${nn}-venue` };
  const ruleset = { version: `w4${nn}.1`, label: `W4 ${nn} professional investors in GB` };
  const drafts = {
    a: { id: id("0007", "0a"), asset: "a" as const, name: `W4 ${nn} Walkthrough Ordinaries — Draft`, tokens: 100, price: 150 },
    b: { id: id("0007", "0b"), asset: "b" as const, name: `W4 ${nn} Riverside Loan Notes — Tranche 1`, tokens: 500, price: 100 },
  };
  return { prefix, nn, id, at, domain, tenants, people, entities, assets, seats, seatIds, venue, ruleset, drafts };
}

export type W4World = ReturnType<typeof w4World>;

/** Every tenant-scoped table a W4 world or its acts write, children first (rule 10: the sweep broader than any one act). */
const TABLES = [
  "events", "orders", "verdicts", "offerings", "rulesets", "marketplaces",
  "chain_jobs", "chain_assets",
  "seat_invitations", "seats", "asset_policies", "assets", "legal_entities", "memberships",
];

/** Deletes the world by its tenants, its people and its domain. */
export async function sweepW4World(owner: Pool, w: W4World): Promise<void> {
  const tenantIds = Object.values(w.tenants).map((t) => t.id);
  for (const table of TABLES) {
    await owner.query(`delete from ${table} where tenant_id = any($1::uuid[])`, [tenantIds]);
  }
  await owner.query(`delete from tenants where id = any($1::uuid[]) or slug like $2`, [tenantIds, `w4-${w.nn}-%`]);
  await owner.query(`delete from users where id = any($1::uuid[]) or email like $2`, [Object.values(w.people).map((p) => p.id), `%@${w.domain}`]);
}

/** What a sweep must leave: nothing of the world's, asked BROADER than the delete — by prefix, slug and domain. */
export async function leftOfW4World(owner: Pool, w: W4World): Promise<{ tenants: number; users: number; policies: number }> {
  const { rows } = await owner.query<{ tenants: number; users: number; policies: number }>(
    `select (select count(*) from tenants where slug like $1 or id::text like $2)::int as tenants,
            (select count(*) from users where email like $3 or id::text like $2)::int as users,
            (select count(*) from asset_policies where id::text like $2 or asset_id::text like $2)::int as policies`,
    [`w4-${w.nn}-%`, `${w.prefix}-%`, `%@${w.domain}`],
  );
  return rows[0]!;
}

/** Plants the world, after clearing anything a crashed run left under the same marks. */
export async function plantW4World(owner: Pool, w: W4World): Promise<void> {
  await sweepW4World(owner, w);
  const { tenants, people, entities, assets, at } = w;
  for (const tenant of Object.values(tenants)) {
    await owner.query(`insert into tenants (id, name, slug, created_at) values ($1, $2, $3, $4)`, [tenant.id, tenant.name, tenant.slug, at(0)]);
  }
  for (const person of Object.values(people)) {
    await owner.query(`insert into users (id, email, display_name) values ($1, $2, $3)`, [person.id, person.email, person.display]);
  }
  for (const [tenant, person, role] of [
    ["halford", "martin", "owner"],
    ["halford", "rae", "admin"],
    ["halford", "lee", "member"],
    ["abc", "ade", "owner"],
  ] as const) {
    await owner.query(`insert into memberships (tenant_id, user_id, role) values ($1, $2, $3)`, [tenants[tenant].id, people[person].id, role]);
  }
  for (const [n, entity] of Object.values(entities).entries()) {
    await owner.query(
      `insert into legal_entities (id, tenant_id, legal_name, entity_kind, jurisdiction, registration_ref) values ($1, $2, $3, 'company', 'GB', $4)`,
      [entity.id, tenants[entity.tenant].id, entity.name, `W4${w.nn}${n}`],
    );
  }
  for (const [n, asset] of Object.values(assets).entries()) {
    await owner.query(
      `insert into assets (id, tenant_id, legal_entity_id, name, instrument_type, total_supply, created_at) values ($1, $2, $3, $4, $5, $6, $7)`,
      [asset.id, tenants[asset.tenant].id, entities[asset.entity].id, asset.name, asset.kind, asset.supply, at(1 + n)],
    );
  }
  // EVERY ASSET'S V1 (addendum 1, A), through the one helper.
  await plantDefaultPolicies(owner, Object.values(tenants).map((t) => t.id));
  for (const [n, seat] of w.seats.entries()) {
    const tenant = tenants[assets[seat.asset].tenant];
    const grantor = assets[seat.asset].tenant === "abc" ? people.ade : people.martin;
    await owner.query(
      `insert into seats (id, tenant_id, asset_id, user_id, role, granted_by, granted_at) values ($1, $2, $3, $4, $5, $6, $7)`,
      [w.seatIds[seat.key], tenant.id, assets[seat.asset].id, people[seat.person].id, seat.role, grantor.id, at(4 + n * 0.1)],
    );
  }
  const H = tenants.halford.id;
  await owner.query(`insert into marketplaces (id, tenant_id, name, slug) values ($1, $2, $3, $4)`, [w.venue.id, H, w.venue.name, w.venue.slug]);
  await owner.query(
    `insert into rulesets (tenant_id, version, definition, status, label, created_at) values ($1, $2, $3::jsonb, 'available', $4, $5)`,
    [
      H,
      w.ruleset.version,
      JSON.stringify({
        allowedJurisdictions: ["GB"],
        // THE WORLD PLANTS NO INVESTOR: every category of `compliance`'s one vocabulary, read and never retyped (B19a).
        investorCategories: [...INVESTOR_CATEGORIES],
        minInvestment: { minor: "1", currency: "GBP" },
        maxInvestment: { minor: "100000000", currency: "GBP" },
      }),
      w.ruleset.label,
      at(5),
    ],
  );
  for (const draft of Object.values(w.drafts)) {
    await owner.query(
      `insert into offerings (id, tenant_id, asset_id, marketplace_id, name, status, price_per_token_minor, currency, tokens_offered, created_at)
       values ($1, $2, $3, $4, $5, 'draft', $6, 'GBP', $7, $8)`,
      [draft.id, H, assets[draft.asset].id, w.venue.id, draft.name, draft.price, draft.tokens, at(6)],
    );
  }
}

/**
 * AN ASSET OF THE WORLD ON CHAIN (desk chore 10, addendum 1, D): its complete chain half, through the one helper and
 * under the gate only (R-6), its on-chain id by the mediation world's formula — 4,100,000,000 + 8 × the prefix's last
 * four hex digits, A + 1 and B + 2. A W4 prefix's last four are 0x4a01–0x4aff, which no mediation prefix shares, so the
 * span is this world's (`ON_CHAIN_SPANS`' note). C, ABC's, is never given one.
 */
export function w4OnChainId(w: W4World, asset: "a" | "b"): number {
  return 4_100_000_000 + Number.parseInt(w.prefix.slice(-4), 16) * 8 + (asset === "a" ? 1 : 2);
}
export async function plantW4ChainHalf(owner: Pool, w: W4World, asset: "a" | "b"): Promise<void> {
  await plantChainHalf(owner, { tenantId: w.tenants[w.assets[asset].tenant].id, assetId: w.assets[asset].id, onChainAssetId: w4OnChainId(w, asset) });
}

/** Records a policy version by the owner's hand, as a test's setup — the next version, `forbid` or `permit`, with its reason. */
export async function recordAsOwner(owner: Pool, w: W4World, asset: W4Asset, duties: "permit" | "forbid", reason: string): Promise<number> {
  const tenantId = w.tenants[w.assets[asset].tenant].id;
  const { rows } = await owner.query<{ version: number }>(
    `insert into asset_policies (tenant_id, asset_id, version, duties, author_user_id, reason)
     select $1, $2, coalesce(max(version), 0) + 1, $3, $4, $5 from asset_policies where tenant_id = $1 and asset_id = $2
     returning version`,
    [tenantId, w.assets[asset].id, duties, w.people.martin.id, reason],
  );
  return rows[0]!.version;
}

/** Back to v1 alone — each test that records a version leaves the world as it found it. */
export async function resetPolicies(owner: Pool, w: W4World): Promise<void> {
  const tenantIds = Object.values(w.tenants).map((t) => t.id);
  await owner.query(`delete from asset_policies where tenant_id = any($1::uuid[]) and version > 1`, [tenantIds]);
}
