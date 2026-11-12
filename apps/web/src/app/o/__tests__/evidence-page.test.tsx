/**
 * SPEC-0005 DESK CHORE 7 — THE EVIDENCE PAGE, RENDERED
 * (`/o/[slug]/assets/[assetId]/evidence`; the brief §3.2, §4.3; the order
 * §0.1; addendum 1, A3, A7, §B).
 *
 * The chain panel left the Overview for the On chain card, and everything it
 * said went one step away, to a page of its own: the burst as a table, the
 * keys and the service as a record, the settlements as a table — the panel's
 * words with full precision. This proves the page that joins them:
 *
 *   THE GATE IS THE ASSET PAGE'S, AND THEN ON CHAIN (A3): the session, the
 *   desk, `resolveAsset` — a live seat on this asset or the membership — and
 *   the asset's on-chain id; anything else the one 404 with the desk's
 *   sentence: a stranger, a seat elsewhere, another operator's owner, an id
 *   that is not one, an asset with no chain row, and one whose burst is in
 *   flight.
 *
 *   THE HEAD names the asset (§B) — *The evidence for ⟨asset⟩* — beneath the
 *   owner's crumb, the asset's ancestors and the asset; a seat holder has
 *   none, and the heading is how they know whose evidence it is.
 *
 *   THE READS ARE THE ASSET'S, AND THE DECOYS PROVE IT (rule 16): a second
 *   tokenised asset of the same operator is planted FIRST — its chain row, its
 *   entity's issuer account, its seat, its evidence, its order's settlement —
 *   so an unordered pick would land on it, and the test asks that it would.
 *   And THE SETTLEMENTS ARE WHOLE (A7): fifty-one orders on one offering, the
 *   oldest the reverted one — the Orders tab's page of fifty would drop
 *   exactly that one, from the table and from the card's count alike.
 *
 * THREE THINGS ARE STOOD IN FOR, as the asset page's test stands them in: the
 * session, `next/navigation` (whose `redirect()` and `notFound()` throw), and
 * the cookie store, empty. `@/modules/platform`, `@/modules/chain` and the
 * database are the real ones. The service's pulse is this file's own row,
 * fresh when read and swept with the file (rule 17).
 *
 * This file's own namespace (rule 27): ids and keys `e71de9ce-…`, slugs
 * `dc7-evidence-…`, addresses `…@dc7-evidence.invalid`, chain codes `DC7EV…`,
 * the observation's instance `dc7-evidence`, and on-chain ids in
 * [4,250,000,000, 4,250,000,100) — above the worlds' 4,100,000,000 span and
 * the smoke's 4,200,000,000 — the partition asserted before the plant.
 */
import type { Pool } from "pg";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ownerPool, plantDefaultPolicy } from "@/db/__tests__/helpers";
import { cellText, hrefsOf, tableOf } from "@/test/markup";
import { EVIDENCE_WORDS, ISSUER_WORDS, ON_CHAIN_WORDS } from "../_components/words";

const who = vi.hoisted(() => ({ userId: null as string | null, email: "" }));

vi.mock("@/auth", () => ({
  getSession: async () =>
    who.userId === null
      ? null
      : { userId: who.userId, subject: "dc7-evidence", email: who.email, issuer: "urn:fiamora:test", absoluteExpiry: 0, issuedAt: 0 },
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

import DeskNotFound from "../[slug]/desk/not-found";
import EvidenceNotFound from "../[slug]/assets/[assetId]/evidence/not-found";
import EvidencePage from "../[slug]/assets/[assetId]/evidence/page";
import AssetPage from "../[slug]/assets/[assetId]/page";

const id = (group: string, n: string) => `e71de9ce-${group}-4000-8000-0000000000${n}`;
/** A 32-byte value in this file's namespace, as hex: its prefix, zeros, its tag. */
const bytes32 = (tag: string) => `e71de9ce${"0".repeat(56 - tag.length)}${tag}`;
/** As the desk abbreviates a key or a hash: `0x` and eight hex digits, `…`, the last six. */
const short = (hex: string) => `0x${hex.slice(0, 8)}…${hex.slice(-6)}`;

const TENANT = { halford: id("0001", "01"), abc: id("0001", "02") };
const SLUG = { halford: "dc7-evidence-halford", abc: "dc7-evidence-abc" };
const PERSON = {
  // Owner of Halford, no seat.
  martin: id("0002", "01"),
  // Mediator on B — a seat holder, no membership.
  priya: id("0002", "02"),
  // Auditor on A alone — a seat elsewhere in the operator.
  tom: id("0002", "03"),
  // Owner of ABC — another operator's owner.
  ade: id("0002", "04"),
  stranger: id("0002", "05"),
  // The investor whose orders B's settlements are.
  ivy: id("0002", "06"),
} as const;
type Person = keyof typeof PERSON;
const DISPLAY: Record<Person, string | null> = { martin: "Martin H.", priya: "Priya S.", tom: "Tom R.", ade: "Ade O.", stranger: null, ivy: "Ivy I." };
const EMAIL = Object.fromEntries(Object.keys(PERSON).map((name) => [name, `${name}@dc7-evidence.invalid`])) as Record<Person, string>;
const ENTITY = { walkthrough: id("0003", "01"), riverside: id("0003", "02"), quiet: id("0003", "03"), cinecity: id("0003", "04") };
const ENTITY_NAME = {
  walkthrough: "DC7 Evidence Walkthrough Holdings Ltd",
  riverside: "DC7 Evidence Riverside Developments Ltd",
  quiet: "DC7 Evidence Quiet Holdings Ltd",
  cinecity: "DC7 Evidence Cinecity Fund LP",
};
/**
 * B is on chain with everything; DECOY is on chain too, Halford's, planted first;
 * E is on chain with nothing recorded beyond its id; A has no chain row; C's
 * burst is in flight (a row, no id).
 */
const ASSET = { b: id("0004", "0b"), decoy: id("0004", "0d"), e: id("0004", "0e"), a: id("0004", "0a"), c: id("0004", "0c") };
const ASSET_NAME = {
  b: "DC7 Evidence Walkthrough Ordinaries",
  decoy: "DC7 Evidence Riverside Loan Notes",
  e: "DC7 Evidence Quiet Revenue Share",
  a: "DC7 Evidence Quiet Units",
  c: "DC7 Evidence Cinecity Fund units",
};
const CHAIN = { b: id("0005", "0b"), decoy: id("0005", "0d"), e: id("0005", "0e"), c: id("0005", "0c") };
/** THE PARTITION (rule 27): this file's on-chain ids, and the span no other world or the smoke plants in. */
const ON_CHAIN_SPAN = [4_250_000_000, 4_250_000_100] as const;
const ON_CHAIN_ID = { decoy: 4_250_000_001, b: 4_250_000_002, e: 4_250_000_003 };
const KEY = {
  decoyAccount: bytes32("d1"),
  decoyEncryption: bytes32("d2"),
  decoySeat: bytes32("d3"),
  account: bytes32("a1"),
  encryption: bytes32("a2"),
  seat: bytes32("a3"),
};
const PULSE = { instance: "dc7-evidence", block: 26_419_755n } as const;

/** B's burst, as the gateway records it: four steps, the third corrected once, the mint with no extrinsic hash reported. */
const BURST = [
  { step: "register_accounts", block: 26_112_598n, extrinsic: bytes32("e1"), hash: bytes32("b1"), at: "2026-10-02T20:17:56.686Z", events: "Balances(Withdraw, ConfidentialAssets(AccountRegistered" },
  { step: "create_asset", block: 26_112_601n, extrinsic: bytes32("e2"), hash: bytes32("b2"), at: "2026-10-02T20:18:13.000Z", events: "ConfidentialAssets(AssetCreated" },
  // THE STALE FIRST ROW, superseded by the correction below: same step, a later observation.
  { step: "register_account_assets", block: 26_112_604n, extrinsic: bytes32("e3"), hash: bytes32("b3"), at: "2026-10-02T20:18:32.000Z", events: "ConfidentialAssets(AccountAssetRegistered" },
  { step: "register_account_assets", block: 26_112_604n, extrinsic: bytes32("e3"), hash: bytes32("b4"), at: "2026-10-02T20:19:40.000Z", events: "ConfidentialAssets(AccountAssetRegistered" },
  { step: "mint_asset", block: 26_112_612n, extrinsic: null, hash: bytes32("b5"), at: "2026-10-02T20:19:20.000Z", events: "ConfidentialAssets(AssetMinted" },
] as const;

/** THE ORDERS TAB'S PAGE IS FIFTY (ORDER_PAGE_SIZE): fifty-one orders on B's offering, the OLDEST the reverted one — the one a page would drop. */
const ORDERS_ON_B = 51;
const orderId = (n: number) => `e71de9ce-0006-4000-8000-${(1_000_000_000_000 + n).toString().slice(1)}`;
const T0 = Date.parse("2026-10-02T21:00:00.000Z");

let owner: Pool;

function as(person: Person | null): void {
  who.userId = person === null ? null : PERSON[person];
  who.email = person === null ? "" : EMAIL[person];
}

const render = async (page: Promise<unknown>) => renderToStaticMarkup((await page) as ReactElement);

/** The evidence page, as `person` — null is nobody. */
async function open(person: Person | null, slug: string, assetId: string): Promise<string> {
  as(person);
  return render(EvidencePage({ params: Promise.resolve({ slug, assetId }) }));
}

/** The asset page's Overview, as `person`. */
async function overview(person: Person, slug: string, assetId: string): Promise<string> {
  as(person);
  return render(AssetPage({ params: Promise.resolve({ slug, assetId }), searchParams: Promise.resolve({}) }));
}

/** THE ADDRESSES — spelled here, the contract, never computed by the paths under test. */
const assetUrl = (slug: string, assetId: string) => `/o/${slug}/assets/${assetId}`;
const evidenceUrl = (slug: string, assetId: string) => `${assetUrl(slug, assetId)}/evidence`;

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

/** One card of a page, by its title — `<section aria-label=…>` to its close. Null where it is not drawn. */
function card(html: string, title: string): string | null {
  const start = html.indexOf(`<section aria-label="${title}"`);
  return start < 0 ? null : html.slice(start, html.indexOf("</section>", start) + "</section>".length);
}

/** A record card's rows: each `dt` and its `dd`, as text. */
const recordOf = (markup: string): [string, string][] =>
  [...markup.matchAll(/<dt\b[^>]*>([\s\S]*?)<\/dt>\s*<dd\b[^>]*>([\s\S]*?)<\/dd>/g)].map((m) => [cellText(m[1] ?? ""), cellText(m[2] ?? "")]);

/** The crumb: every step a link — or none at all. */
function crumbOf(html: string): [string, string][] {
  const start = html.indexOf('<nav aria-label="Breadcrumb"');
  return start < 0 ? [] : anchors(html.slice(start, html.indexOf("</nav>", start)));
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

async function freshPulse(): Promise<void> {
  await owner.query(`update chain_service_status set heartbeat_at = now() where instance = $1`, [PULSE.instance]);
}

async function sweep(): Promise<void> {
  const tenants = Object.values(TENANT);
  for (const table of [
    "chain_evidence",
    "chain_asset_seats",
    "chain_settlements",
    "orders",
    "verdicts",
    "offerings",
    "participations",
    "invitations",
    "marketplaces",
    "chain_issuer_accounts",
    "chain_assets",
    "seats",
    "asset_policies",
    "assets",
    "legal_entities",
    "memberships",
  ]) {
    await owner.query(`delete from ${table} where tenant_id = any($1::uuid[])`, [tenants]);
  }
  await owner.query(`delete from tenants where id = any($1::uuid[])`, [tenants]);
  await owner.query(`delete from users where id = any($1::uuid[]) or email like '%@dc7-evidence.invalid'`, [Object.values(PERSON)]);
  await owner.query(`delete from chain_service_status where instance = $1`, [PULSE.instance]);
}

describe("desk chore 7 — the evidence page: the gate, the head, the burst, the keys and the service, the settlements", () => {
  beforeAll(async () => {
    owner = ownerPool();
    await sweep();

    // THE PARTITION, ASSERTED (rule 27): nothing else holds an on-chain id in this file's span.
    const { rows: span } = await owner.query(
      `select count(*)::int as n from chain_assets where on_chain_asset_id >= $1 and on_chain_asset_id < $2`,
      [...ON_CHAIN_SPAN],
    );
    expect(span, "the on-chain span is this file's alone").toEqual([{ n: 0 }]);

    await owner.query(`insert into tenants (id, name, slug) values ($1, 'DC7 Evidence Halford Demo Ltd', $2), ($3, 'DC7 Evidence ABC Fintech Ltd', $4)`, [
      TENANT.halford,
      SLUG.halford,
      TENANT.abc,
      SLUG.abc,
    ]);
    for (const [name, userId] of Object.entries(PERSON) as [Person, string][]) {
      await owner.query(`insert into users (id, email, display_name) values ($1, $2, $3)`, [userId, EMAIL[name], DISPLAY[name]]);
    }
    await owner.query(`insert into memberships (tenant_id, user_id, role) values ($1, $2, 'owner'), ($3, $4, 'owner')`, [
      TENANT.halford,
      PERSON.martin,
      TENANT.abc,
      PERSON.ade,
    ]);
    await owner.query(
      `insert into legal_entities (id, tenant_id, legal_name, entity_kind, jurisdiction, registration_ref)
       values ($1, $2, $3, 'company', 'GB', 'DC7E0001'), ($4, $2, $5, 'company', 'GB', 'DC7E0002'),
              ($6, $2, $7, 'company', 'GB', 'DC7E0003'), ($8, $9, $10, 'fund', 'GB', 'DC7E0004')`,
      [
        ENTITY.walkthrough, TENANT.halford, ENTITY_NAME.walkthrough,
        ENTITY.riverside, ENTITY_NAME.riverside,
        ENTITY.quiet, ENTITY_NAME.quiet,
        ENTITY.cinecity, TENANT.abc, ENTITY_NAME.cinecity,
      ],
    );
    // THE DECOY FIRST, planted before B — though nothing here relies on the heap's order: the decoys' test asks what
    // stands under the tenant, never which row comes first (chain chore 6).
    for (const [assetId, tenantId, entityId, name, supply] of [
      [ASSET.decoy, TENANT.halford, ENTITY.riverside, ASSET_NAME.decoy, 1000],
      [ASSET.b, TENANT.halford, ENTITY.walkthrough, ASSET_NAME.b, 5000],
      [ASSET.e, TENANT.halford, ENTITY.quiet, ASSET_NAME.e, 300],
      [ASSET.a, TENANT.halford, ENTITY.quiet, ASSET_NAME.a, 300],
      [ASSET.c, TENANT.abc, ENTITY.cinecity, ASSET_NAME.c, 100000],
    ] as const) {
      await owner.query(
        `insert into assets (id, tenant_id, legal_entity_id, name, instrument_type, total_supply) values ($1, $2, $3, $4, 'equity_share', $5)`,
        [assetId, tenantId, entityId, name, supply],
      );
      // W4 (addendum 1, A): each asset's v1, as 0064 would have written it — `permit`, the platform's.
      await plantDefaultPolicy(owner, { tenantId, assetId });
    }
    await owner.query(
      `insert into seats (tenant_id, asset_id, user_id, role, granted_by) values ($1, $2, $3, 'mediator', $4), ($1, $5, $6, 'auditor', $4)`,
      [TENANT.halford, ASSET.b, PERSON.priya, PERSON.martin, ASSET.a, PERSON.tom],
    );

    // THE CHAIN ROWS — the decoy's first; C's in flight, a row with no id.
    await owner.query(
      `insert into chain_assets (id, tenant_id, asset_id, on_chain_asset_id, code, decimals, supply, chain_total_supply, max_seats, burst_state, completed_at)
       values ($1, $2, $3, $4, 'DC7EVDECOY', 0, 1000, 1000, 2, 'complete', $5)`,
      [CHAIN.decoy, TENANT.halford, ASSET.decoy, ON_CHAIN_ID.decoy, "2026-09-30T10:00:00Z"],
    );
    await owner.query(
      `insert into chain_assets (id, tenant_id, asset_id, on_chain_asset_id, code, decimals, supply, chain_total_supply, max_seats, burst_state, completed_at)
       values ($1, $2, $3, $4, 'DC7EVB', 0, 5000, 5000, 2, 'complete', $5)`,
      [CHAIN.b, TENANT.halford, ASSET.b, ON_CHAIN_ID.b, "2026-10-02T20:19:20Z"],
    );
    await owner.query(
      `insert into chain_assets (id, tenant_id, asset_id, on_chain_asset_id, code, decimals, supply, burst_state) values ($1, $2, $3, $4, 'DC7EVE', 0, 300, 'complete')`,
      [CHAIN.e, TENANT.halford, ASSET.e, ON_CHAIN_ID.e],
    );
    await owner.query(`insert into chain_assets (id, tenant_id, asset_id, code, decimals, supply, burst_state) values ($1, $2, $3, 'DC7EVC', 0, 100000, 'creating')`, [
      CHAIN.c,
      TENANT.abc,
      ASSET.c,
    ]);

    // THE ISSUER ACCOUNTS — the decoy entity's FIRST; E's entity has none.
    for (const [entityId, account, encryption] of [
      [ENTITY.riverside, KEY.decoyAccount, KEY.decoyEncryption],
      [ENTITY.walkthrough, KEY.account, KEY.encryption],
    ] as const) {
      await owner.query(
        `insert into chain_issuer_accounts (tenant_id, legal_entity_id, account_public_key, encryption_public_key, derivation_label)
         values ($1, $2, decode($3, 'hex'), decode($4, 'hex'), 'issuer/dc7-evidence')`,
        [TENANT.halford, entityId, account, encryption],
      );
    }

    // THE SEATS THE CHAIN ENFORCES — the decoy's first.
    for (const [chainAssetId, key] of [
      [CHAIN.decoy, KEY.decoySeat],
      [CHAIN.b, KEY.seat],
    ] as const) {
      await owner.query(
        `insert into chain_asset_seats (tenant_id, chain_asset_id, seat_index, encryption_key, is_mediator, is_auditor, observed_at)
         values ($1, $2, 0, decode($3, 'hex'), true, true, now())`,
        [TENANT.halford, chainAssetId, key],
      );
    }

    // THE EVIDENCE — the decoy's one row first, then B's burst.
    await owner.query(
      `insert into chain_evidence (tenant_id, chain_asset_id, step, extrinsic_hash, block_number, block_hash, events, observed_at)
       values ($1, $2, 'register_accounts', decode($3, 'hex'), 25000001, decode($4, 'hex'), 'DecoyEvents(Withdraw', '2026-09-30T09:00:00Z')`,
      [TENANT.halford, CHAIN.decoy, bytes32("de"), bytes32("df")],
    );
    for (const row of BURST) {
      await owner.query(
        `insert into chain_evidence (tenant_id, chain_asset_id, step, extrinsic_hash, block_number, block_hash, events, observed_at)
         values ($1, $2, $3, $4, $5, decode($6, 'hex'), $7, $8)`,
        [TENANT.halford, CHAIN.b, row.step, row.extrinsic === null ? null : Buffer.from(row.extrinsic, "hex"), row.block.toString(), row.hash, row.events, row.at],
      );
    }

    // THE ORDERS AND THEIR SETTLEMENTS — Ivy's, through Halford's venue: the decoy's one first, then B's fifty-one.
    const venue = id("0007", "01");
    const invitation = id("0007", "02");
    const participation = id("0007", "03");
    const offering = { b: id("0007", "0b"), decoy: id("0007", "0d") };
    await owner.query(`insert into marketplaces (id, tenant_id, name, slug) values ($1, $2, 'DC7 Evidence Market', 'dc7-evidence-market')`, [venue, TENANT.halford]);
    await owner.query(
      `insert into invitations (id, tenant_id, marketplace_id, email, token_hash, expires_at, invited_by)
       values ($1, $2, $3, $4, 'dc7-evidence-hash', now() + interval '30 days', $5)`,
      [invitation, TENANT.halford, venue, EMAIL.ivy, PERSON.martin],
    );
    await owner.query(`insert into participations (id, tenant_id, marketplace_id, user_id, invitation_id) values ($1, $2, $3, $4, $5)`, [
      participation,
      TENANT.halford,
      venue,
      PERSON.ivy,
      invitation,
    ]);
    for (const [offeringId, assetId, name] of [
      [offering.decoy, ASSET.decoy, "DC7 Evidence Decoy Tranche"],
      [offering.b, ASSET.b, "DC7 Evidence Tranche"],
    ] as const) {
      await owner.query(
        `insert into offerings (id, tenant_id, marketplace_id, asset_id, name, status, price_per_token_minor, currency, tokens_offered)
         values ($1, $2, $3, $4, $5, 'live', 100, 'GBP', 1000)`,
        [offeringId, TENANT.halford, venue, assetId, name],
      );
    }
    const accepted = async (orderIdValue: string, offeringId: string, n: number, state: "pending" | "settled" | "reverted", chainAssetId: string) => {
      const { rows } = await owner.query(
        `insert into verdicts (tenant_id, subject_id, action, allowed, reasons, ruleset_version, context)
         values ($1, $2, 'INVEST', true, '[]'::jsonb, 'dc7.1', '{}'::jsonb) returning id`,
        [TENANT.halford, PERSON.ivy],
      );
      await owner.query(
        `insert into orders (id, tenant_id, participation_id, offering_id, status, tokens, price_per_token_minor, currency, client_ref, verdict_id, decided_at, created_at)
         values ($1, $2, $3, $4, 'accepted', 1, 100, 'GBP', $5, $6, $7, $7)`,
        [orderIdValue, TENANT.halford, participation, offeringId, `dc7-evidence-${n}`, rows[0].id, new Date(T0 + n * 60_000).toISOString()],
      );
      await owner.query(
        `insert into chain_settlements (tenant_id, origin, order_id, domain_state, settlement_ref, chain_asset_id)
         values ($1, 'platform', $2, $3, decode($4, 'hex'), $5)`,
        [TENANT.halford, orderIdValue, state, bytes32(`5e${n.toString(16)}`), chainAssetId],
      );
    };
    await accepted(id("0008", "01"), offering.decoy, 900, "pending", CHAIN.decoy);
    for (let n = 0; n < ORDERS_ON_B; n += 1) {
      // THE OLDEST IS THE REVERTED ONE: newest-first paging would cut exactly it.
      await accepted(orderId(n), offering.b, n, n === 0 ? "reverted" : "settled", CHAIN.b);
    }

    // THE SERVICE'S PULSE, this file's own (rule 17).
    await owner.query(
      `insert into chain_service_status
         (instance, runtime_spec_version, dart_rev, vendored_spec_version, version_pair_at, version_pair_by,
          last_synced_block, root_matches, account_root_age_seconds, asset_root_age_seconds, heartbeat_at)
       values ($1, 8001020, '76f766f7aa11bb22cc33dd44ee55ff6677889900', 8001020, '2026-10-13T16:23:58Z', 'serve', $2, true, 112, 532, now())`,
      [PULSE.instance, PULSE.block.toString()],
    );
  });

  afterAll(async () => {
    try {
      await sweep();
      const { rows } = await owner.query(
        `select (select count(*) from tenants where slug like 'dc7-evidence-%' or id::text like 'e71de9ce-%')::int as tenants,
                (select count(*) from users where email like '%@dc7-evidence.invalid' or id::text like 'e71de9ce-%')::int as users,
                (select count(*) from chain_assets where code like 'DC7EV%' or (on_chain_asset_id >= $1 and on_chain_asset_id < $2))::int as chain,
                (select count(*) from chain_issuer_accounts where encode(account_public_key, 'hex') like 'e71de9ce%')::int as accounts,
                (select count(*) from chain_service_status where instance = 'dc7-evidence')::int as pulse`,
        [...ON_CHAIN_SPAN],
      );
      expect(rows, "this file leaves nothing behind").toEqual([{ tenants: 0, users: 0, chain: 0, accounts: 0, pulse: 0 }]);
    } finally {
      await owner.end();
    }
  });

  it("sends a visitor with no session to sign in, before anything about the route is decided", async () => {
    await expect(open(null, SLUG.halford, ASSET.b)).rejects.toThrow("NEXT_REDIRECT /sign-in");
  });

  it("the gate — a stranger, a seat elsewhere, another operator's owner, an id that is not one, an asset with no chain row and one in flight: each the one 404, the desk's sentence (A3)", async () => {
    for (const [person, slug, assetId, why] of [
      ["stranger", SLUG.halford, ASSET.b, "a stranger"],
      ["tom", SLUG.halford, ASSET.b, "a seat elsewhere in the operator"],
      ["ade", SLUG.halford, ASSET.b, "another operator's owner, at this operator's address"],
      ["ade", SLUG.abc, ASSET.b, "another operator's owner, this asset under its own"],
      ["martin", SLUG.halford, "not-an-id", "an id that is not one"],
      ["martin", SLUG.halford, ASSET.a, "an asset with no chain row"],
      ["ade", SLUG.abc, ASSET.c, "an asset whose burst is in flight — a row, no id"],
    ] as const) {
      expect(await refused(person, slug, assetId), why).toBe("NEXT_NOT_FOUND");
    }
    // THE ONE SENTENCE, the desk's — re-exported, never copied.
    expect(renderToStaticMarkup(EvidenceNotFound())).toBe(renderToStaticMarkup(DeskNotFound()));
  });

  it("the head — the owner's crumb ends at the asset; the heading names the asset, the sentence beneath it; a seat holder has no crumb (§3.2; addendum 1, §B)", async () => {
    await freshPulse();
    const html = await open("martin", SLUG.halford, ASSET.b);
    expect(crumbOf(html)).toEqual([
      [`/o/${SLUG.halford}/entities`, ISSUER_WORDS.legalEntities],
      [`/o/${SLUG.halford}/entities/${ENTITY.walkthrough}`, ENTITY_NAME.walkthrough],
      [assetUrl(SLUG.halford, ASSET.b), ASSET_NAME.b],
    ]);
    expect(html).toMatch(new RegExp(`<h1[^>]*>The evidence for ${ASSET_NAME.b}</h1>`));
    expect(words(html)).toContain(EVIDENCE_WORDS.sentence);

    const seat = await open("priya", SLUG.halford, ASSET.b);
    expect(crumbOf(seat)).toEqual([]);
    expect(seat).toMatch(new RegExp(`<h1[^>]*>The evidence for ${ASSET_NAME.b}</h1>`));
    expect(words(seat)).toContain(EVIDENCE_WORDS.sentence);
    // A READING PAGE CARRIES NO FORM.
    expect(html).not.toContain("<form");
  });

  it("the burst — the steps in the chain's order, the block through num with the stored hash beneath, the first observation in the clock with seconds with a correction beneath it, the extrinsic, the link by number; the events beneath; the decoy's evidence nowhere (rule 16)", async () => {
    const burst = card(await open("martin", SLUG.halford, ASSET.b), EVIDENCE_WORDS.burst);
    expect(burst, "the burst's card").not.toBeNull();
    const table = tableOf(burst as string);
    expect(table?.heads).toEqual([...EVIDENCE_WORDS.burstColumns]);
    // R1b (stop 1; addendum 1, E): the evidence page's rows take the clock with seconds — §2a rule 6 as amended.
    expect(table?.rows.map((row) => row.cells)).toEqual([
      ["register_accounts", `26,112,598 block hash ${short(BURST[0].hash)}`, "2 Oct 2026, 20:17:56 UTC", short(BURST[0].extrinsic), EVIDENCE_WORDS.subscan],
      ["create_asset", `26,112,601 block hash ${short(BURST[1].hash)}`, "2 Oct 2026, 20:18:13 UTC", short(BURST[1].extrinsic), EVIDENCE_WORDS.subscan],
      // THE CORRECTION: the latest row's hash, the first observation leading, the correction beneath it.
      [
        "register_account_assets",
        `26,112,604 block hash ${short(BURST[3].hash)}`,
        "2 Oct 2026, 20:18:32 UTC corrected 2 Oct 2026, 20:19:40 UTC · 1 earlier row superseded",
        short(BURST[3].extrinsic),
        EVIDENCE_WORDS.subscan,
      ],
      ["mint_asset", `26,112,612 block hash ${short(BURST[4].hash)}`, "2 Oct 2026, 20:19:20 UTC", EVIDENCE_WORDS.extrinsicNotRecorded, EVIDENCE_WORDS.subscan],
    ]);
    // THE INDEPENDENT WITNESS, BY NUMBER — never by the stored hash.
    expect(table?.rows.map((row) => hrefsOf(row.html))).toEqual(
      [26_112_598, 26_112_601, 26_112_604, 26_112_612].map((n) => [`https://polymesh-testnet.subscan.io/block/${n}`]),
    );
    // THE EVENTS, one muted line per step beneath the table — the fact no column holds.
    const events = words((burst as string).slice((burst as string).indexOf("</table>")));
    expect(events).toEqual([
      `register_accounts · ${BURST[0].events}`,
      `create_asset · ${BURST[1].events}`,
      `register_account_assets · ${BURST[3].events}`,
      `mint_asset · ${BURST[4].events}`,
    ]);
    expect(burst).not.toContain("DecoyEvents");
    expect(burst).not.toContain("25,000,001");
    // THE COLUMNS AS DRAWN (desk chore 8b, addendum 1, §D): each its content's widest and 8 px — the Extrinsic's widest
    // an all-digit short form, `0x88888888…888888`, 149 px; the link the rest. Asked of the rendered `<col>`s.
    expect([...(burst as string).matchAll(/<col\b([^>]*)\/>/g)].map((m) => m[1]?.match(/width:calc\((\d+px) \+ 1rem\)/)?.[1] ?? "rest")).toEqual([
      "184px",
      "232px",
      "180px",
      "157px",
      "rest",
    ]);
  });

  it("the keys and the service — this asset's entity's keys though the decoy's were planted first, this asset's seat, the free seats, the worker, the replica, the roots, the jobs in the operator's queue (rule 16)", async () => {
    await freshPulse();
    const keys = card(await open("priya", SLUG.halford, ASSET.b), EVIDENCE_WORDS.keys);
    expect(keys, "the keys' card").not.toBeNull();
    const record = recordOf(keys as string);
    expect(record.map(([key]) => key)).toEqual([
      "version pair",
      "issuer account",
      "issuer encryption",
      "seat 0",
      "free seats",
      "worker heartbeat",
      // CHAIN CHORE 3 (the order §0.7): the watcher, beside the pulse.
      "watcher",
      // R1b (stop 1): the founder's names for the replica's root and its two ages.
      "registers",
      "accounts register age",
      "assets register age",
      "jobs",
    ]);
    const value = (key: string) => record.find(([k]) => k === key)?.[1];
    /** An exact duration as the page writes one: hours, minutes and seconds, each where it is not zero. */
    const exact = String.raw`(?:\d+ h )?(?:\d+ min )?\d+ s|(?:\d+ h )?\d+ min|\d+ h`;
    expect(value("watcher"), "a fresh pulse and no halt").toBe("running");
    expect(value("version pair")).toBe("chain: 8001020 · gateway: 8001020 · dart protocol 76f766f7 · at 13 Oct 2026, 16:23:58 UTC");
    expect(value("issuer account")).toBe(short(KEY.account));
    expect(value("issuer encryption")).toBe(short(KEY.encryption));
    expect(value("seat 0")).toBe(`mediator + auditor · ${short(KEY.seat)}`);
    expect(value("free seats")).toBe("1 of 2 free (bring-your-own auditor or regulator)");
    expect(value("worker heartbeat")).toMatch(new RegExp(`^alive — last seen (?:${exact}) ago$`));
    expect(value("registers")).toBe("chain: matches · gateway's copy at block 26,419,755");
    expect(value("accounts register age")).toMatch(new RegExp(`^(?:${exact}) of 48 h \\(1 min 52 s at the last heartbeat, (?:${exact}) ago\\)$`));
    expect(value("assets register age")).toMatch(new RegExp(`^(?:${exact}) of 24 h \\(8 min 52 s at the last heartbeat, (?:${exact}) ago\\)$`));
    expect(value("jobs")).toBe("0 queued · 0 failing · nothing queued");
    for (const decoy of [KEY.decoyAccount, KEY.decoyEncryption, KEY.decoySeat]) expect(keys).not.toContain(short(decoy));
  });

  it("an asset on chain with nothing recorded beyond its id — the burst's one sentence, the keys not recorded and why, no Settlements card (rule 7)", async () => {
    const html = await open("martin", SLUG.halford, ASSET.e);
    const burst = card(html, EVIDENCE_WORDS.burst) as string;
    expect(tableOf(burst)).toBeNull();
    expect(words(burst)).toContain(EVIDENCE_WORDS.noExtrinsics);
    const record = recordOf(card(html, EVIDENCE_WORDS.keys) as string);
    expect(record.find(([key]) => key === "issuer account")?.[1]).toBe("not recorded — provisioning has not run for this asset yet");
    expect(record.find(([key]) => key === "seats")?.[1]).toBe("not recorded — not yet read back from the chain");
    expect(card(html, EVIDENCE_WORDS.settlements), "no Settlements card where there are none").toBeNull();
  });

  it("the settlements — every one of the asset's orders' settlements, past the Orders tab's page of fifty (A7); the decoy's nowhere; the stored word in its pill; the Chain column empty before a status", async () => {
    const settlements = card(await open("martin", SLUG.halford, ASSET.b), EVIDENCE_WORDS.settlements);
    expect(settlements, "the Settlements card").not.toBeNull();
    const table = tableOf(settlements as string);
    expect(table?.heads).toEqual([...EVIDENCE_WORDS.settlementColumns]);
    expect(table?.rows).toHaveLength(ORDERS_ON_B);
    // THE OLDEST — the one a page of fifty would drop — is there: the one reverted settlement, by its reference.
    const reverted = table?.rows.filter((row) => row.cells[0] === "reverted") ?? [];
    expect(reverted.map((row) => row.cells[3]), "the oldest order's settlement, reverted").toEqual([short(bytes32("5e0"))]);
    expect(table?.rows.filter((row) => row.cells[0] === "settled")).toHaveLength(ORDERS_ON_B - 1);
    expect(table?.rows.every((row) => row.cells[1] === ""), "nothing in the Chain column before a status").toBe(true);
    // THE ORDER'S EIGHT CHARACTERS — this file's ids all open the same, as an id's first eight may.
    expect(new Set(table?.rows.map((row) => row.cells[2]))).toEqual(new Set([orderId(0).slice(0, 8)]));
    expect(settlements).toContain(">reverted</span>");
    // THE DECOY'S SETTLEMENT, planted first under the same operator, is not this asset's.
    expect(settlements).not.toContain(short(bytes32("5e384")));
  });

  it("the On chain card on the Overview counts the same settlements, whole — and links here (A7, A3)", async () => {
    await freshPulse();
    const html = await overview("martin", SLUG.halford, ASSET.b);
    const onChain = card(html, ON_CHAIN_WORDS.title);
    expect(onChain, "the On chain card").not.toBeNull();
    expect(recordOf(onChain as string).find(([key]) => key === ON_CHAIN_WORDS.keys.settlements)?.[1]).toBe(
      `${ORDERS_ON_B} · ${ORDERS_ON_B - 1} settled · 1 reverted`,
    );
    expect(anchors(onChain as string)).toContainEqual([evidenceUrl(SLUG.halford, ASSET.b), ON_CHAIN_WORDS.evidence]);
  });

  it("the decoys would reach a read that kept the tenant alone — so the reads' own conditions are what keep them out (rule 16)", async () => {
    // FREE OF THE HEAP'S ORDER (chain chore 6; its order's addendum 1, C). This asked `order by ctid limit 1` — which
    // row the heap gives first — and Postgres promises no such order once another file's sweep has freed space in an
    // earlier page: it failed at R2a's commit 7 gate and on main's push run 43109636006, the decoy's row second. What
    // the test is FOR is that each decoy is potent: under the tenant alone, the decoy's rows stand beside this asset's,
    // so a read that dropped its own condition would reach the decoy. That is asked of the set, never of an order.
    const holds = async (table: string, column: string, decoy: string, own: string) => {
      const { rows } = await owner.query(`select ${column}::text as v from ${table} where tenant_id = $1`, [TENANT.halford]);
      const under = new Set(rows.map((row) => String(row.v)));
      return { decoy: under.has(decoy), own: under.has(own) };
    };
    expect(
      {
        chain_assets: await holds("chain_assets", "id", CHAIN.decoy, CHAIN.b),
        chain_issuer_accounts: await holds("chain_issuer_accounts", "legal_entity_id", ENTITY.riverside, ENTITY.walkthrough),
        chain_asset_seats: await holds("chain_asset_seats", "chain_asset_id", CHAIN.decoy, CHAIN.b),
        chain_evidence: await holds("chain_evidence", "chain_asset_id", CHAIN.decoy, CHAIN.b),
      },
      "under the tenant alone, each table holds the decoy's rows beside this asset's",
    ).toEqual({
      chain_assets: { decoy: true, own: true },
      chain_issuer_accounts: { decoy: true, own: true },
      chain_asset_seats: { decoy: true, own: true },
      chain_evidence: { decoy: true, own: true },
    });
  });
});
