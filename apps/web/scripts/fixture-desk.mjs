/**
 * THE DESK'S FIXTURE — two operators, three assets, four people and their
 * seats (SPEC-0005 C1a; `docs/specs/SPEC-0005-seat-model.md` §4, the brief's
 * list of people and e-mails).
 *
 *   FIXTURE_DATABASE=fiamora pnpm fixture:desk
 *
 * # Why this exists
 *
 * The desk is a person's view, so it cannot be looked at without people. This
 * plants the ones the walkthroughs are written against, so that every
 * walkthrough starts from the same place (charter I-11): sign in as one of
 * them through the stub, open `/o/halford-demo/desk` or `/o/abc-fintech/desk`.
 *
 * # DEV ONLY, BY CONSTRUCTION — four refusals, in this order, before anything
 * # is read or written
 *
 *   1. PRODUCTION. `NODE_ENV=production` is refused first and without looking
 *      at anything else — the stub identity provider's precedent: it refuses
 *      to CONSTRUCT, it does not carry a comment saying "dev only". A demo
 *      operator with four people who sign in by reading a console is not a
 *      degraded fixture in production; it is four open doors.
 *   2. NO OWNER URL. Seeding is the owner's (ADR-0010); there is no fallback.
 *   3. A HOST THAT IS NOT LOCAL. `db:replay`'s rail, and without its `--force`:
 *      there is no throwaway cloud cluster that needs a demo operator.
 *   4. A DATABASE THE SHELL DID NOT NAME. `FIXTURE_DATABASE` must be set ON
 *      THE SHELL and must equal the database the URL resolves to —
 *      `CHAIN_GATE_DATABASE`'s precedent (5(g)). It is read BEFORE `.env` is
 *      loaded, so a line in a file cannot stand in for the person typing it.
 *
 * The line it prints first names the database and where the URL came from,
 * never the URL: that carries a password.
 *
 * # What it writes
 *
 * As the owner, in ONE transaction, and BY NATURAL KEY — a tenant by its slug,
 * a person by their address, a seat by (tenant, asset, person, role) among the
 * live ones. A row that is already there is FOUND and left exactly as it is; a
 * row that is not is PLANTED with the fixture's fixed id and the fixture's
 * fixed clock. So a second run plants nothing and says so, and a person who
 * signed in before the fixture ran keeps the id they were given.
 *
 * IT ADDS, AND MAKES ONE DELETION. It revokes nothing and updates nothing;
 * the app's role could not delete a seat if it tried, and the owner does not
 * here. The one deletion is the tidy-up below (`unseat`, C1b): a membership
 * sign-in gave one of the fixture's people in an operator of their own,
 * before sign-in learned to land by standing. Putting the demo BACK is the
 * console's "Reset the demo" (R1), not this.
 *
 * # What it does not plant, and says so
 *
 * No event, no verdict, no ledger row, no chain row: these are the rows the
 * desk's list reads, not a history. Tom's participation is planted as a
 * redemption leaves it — joined, not yet verified — because standing has a KYC
 * case and a verdict behind it, and a fixture that wrote `verified_at` alone
 * would be standing with no evidence. The fuller fixture is C1d's.
 *
 * What prints at the end is READ BACK from the database, not recited from the
 * list below.
 */
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "pg";

import { databaseName, sourceOf, targetLine } from "./_gate-target.mjs";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", ""]);

/** The fixture's clock: fixed, so two databases planted a year apart agree. */
const T0 = Date.parse("2026-09-29T09:00:00.000Z");
const at = (minutes) => new Date(T0 + minutes * 60_000).toISOString();

/**
 * The fixture, under a namespace. With no argument it is the real one — the
 * names and addresses the brief fixes. The script's own test plants it under
 * other names, because a test that planted and then swept `halford-demo` would
 * sweep the founder's.
 */
export function deskFixture({
  idPrefix = "de5cf1a7",
  slugPrefix = "",
  emailSuffix = "demo",
  tokenLabel = "desk-fixture",
} = {}) {
  const id = (group, n) => `${idPrefix}-${group}-4000-8000-0000000000${n}`;
  const operators = {
    halford: { id: id("0001", "01"), name: "Halford Demo Ltd", slug: `${slugPrefix}halford-demo`, createdAt: at(0) },
    abc: { id: id("0001", "02"), name: "ABC Fintech Ltd", slug: `${slugPrefix}abc-fintech`, createdAt: at(1) },
  };
  const people = {
    martin: { id: id("0002", "01"), email: `martin@halford.${emailSuffix}`, displayName: "Martin H." },
    priya: { id: id("0002", "02"), email: `priya@halford.${emailSuffix}`, displayName: "Priya S." },
    tom: { id: id("0002", "03"), email: `tom@halford.${emailSuffix}`, displayName: "Tom R." },
    ade: { id: id("0002", "04"), email: `ade@abc.${emailSuffix}`, displayName: "Ade O." },
  };
  const memberships = [
    { id: id("0003", "01"), operator: "halford", person: "martin", role: "owner", createdAt: at(2) },
    { id: id("0003", "02"), operator: "abc", person: "ade", role: "owner", createdAt: at(3) },
  ];
  // The issuers of record (ADR-0012): the operator runs the desk, a legal
  // entity issues the asset. One per asset, so no two assets share a name
  // under one issuer.
  const entities = {
    walkthrough: { id: id("0004", "01"), operator: "halford", legalName: "Walkthrough Holdings Ltd", kind: "company", ref: "DESK0001", createdAt: at(4) },
    riverside: { id: id("0004", "02"), operator: "halford", legalName: "Riverside Developments Ltd", kind: "company", ref: "DESK0002", createdAt: at(5) },
    cinecity: { id: id("0004", "03"), operator: "abc", legalName: "Cinecity Fund LP", kind: "fund", ref: "DESK0003", createdAt: at(6) },
  };
  const assets = {
    A: { id: id("0005", "0a"), operator: "halford", entity: "walkthrough", name: "Walkthrough Ordinaries", instrument: "equity_share", supply: "5000", createdAt: at(10) },
    B: { id: id("0005", "0b"), operator: "halford", entity: "riverside", name: "Riverside Loan Notes", instrument: "bond_note", supply: "1000", createdAt: at(11) },
    C: { id: id("0005", "0c"), operator: "abc", entity: "cinecity", name: "Cinecity Fund units", instrument: "fund_unit", supply: "100000", createdAt: at(12) },
  };
  // ABC's marketplace, and Tom's place on it. Not a seat — that is the point.
  const marketplace = { id: id("0006", "01"), operator: "abc", name: "ABC Fintech", slug: `${slugPrefix}abc-fintech`, createdAt: at(13) };
  const invitation = {
    id: id("0007", "01"),
    person: "tom",
    invitedBy: "ade",
    // The hash of a label, not of a token anybody holds: no link opens this.
    tokenHash: createHash("sha256").update(`${tokenLabel}:tom`).digest("hex"),
    createdAt: at(14),
    expiresAt: at(14 + 7 * 24 * 60),
    redeemedAt: at(20),
  };
  const participation = { id: id("0008", "01"), person: "tom", createdAt: at(20) };
  // Martin holds issuer AND mediator on A on purpose (the demo operator permits
  // it; nothing is said about it until W4). Priya holds seats in both
  // operators. Ade holds none.
  const seats = [
    ["01", "martin", "A", "issuer"],
    ["02", "martin", "A", "mediator"],
    ["03", "martin", "B", "mediator"],
    ["04", "priya", "A", "mediator"],
    ["05", "priya", "B", "mediator"],
    ["06", "priya", "B", "auditor"],
    ["07", "priya", "C", "mediator"],
    ["08", "tom", "A", "auditor"],
  ].map(([n, person, asset, role], index) => ({
    id: id("0009", n),
    person,
    asset,
    role,
    grantedAt: at(30 + index),
  }));
  return { operators, people, memberships, entities, assets, marketplace, invitation, participation, seats };
}

/**
 * Why this run may not proceed, or null. Pure: it reads nothing but what it is
 * handed, so every refusal is tested without a database.
 */
export function refusal({ nodeEnv, url, named, source }) {
  if (nodeEnv === "production") {
    return (
      "NODE_ENV is production. The desk's fixture is four people who sign in through the stub " +
      "provider and a demo operator for them to sit in; it is not planted in production, whatever " +
      "else is set."
    );
  }
  if (!url) {
    return "MIGRATION_DATABASE_URL is not set. The fixture is planted as the owner role (ADR-0010); there is no fallback.";
  }
  const host = new URL(url).hostname.replace(/^\[|\]$/g, "");
  if (!LOCAL_HOSTS.has(host)) {
    return `the target host is \`${host}\`, which is not local. The fixture is for a developer's own database.`;
  }
  const resolved = databaseName(url);
  const name = (named ?? "").trim();
  if (!name) {
    return (
      `the shell has not named the database. MIGRATION_DATABASE_URL resolves to ${resolved} (${source}); ` +
      `if that is the database you mean, say so:\n\n    FIXTURE_DATABASE=${resolved} pnpm fixture:desk\n`
    );
  }
  if (name !== resolved) {
    return (
      `the shell named FIXTURE_DATABASE=${name}, but MIGRATION_DATABASE_URL resolves to ${resolved} ` +
      `(${source}). Nothing was touched. Name the database you mean, or point the URL at ${name}.`
    );
  }
  return null;
}

/**
 * Plants what is missing and finds what is there, inside the caller's
 * transaction. Returns what it did, row by row. Ids it FINDS replace the
 * fixture's own in `fixture`, so every later row points at the row that exists.
 */
export async function plant(client, fixture) {
  const report = { planted: [], found: [] };
  const one = async (text, values) => (await client.query(text, values)).rows[0];
  const settle = (row, existing, label) => {
    if (existing) {
      row.id = existing.id;
      report.found.push(label);
    } else {
      report.planted.push(label);
    }
    return !existing;
  };
  const { operators, people, entities, assets, marketplace, invitation, participation } = fixture;

  for (const operator of Object.values(operators)) {
    const existing = await one(`select id from tenants where slug = $1`, [operator.slug]);
    if (settle(operator, existing, `operator ${operator.slug}`)) {
      await client.query(`insert into tenants (id, name, slug, created_at) values ($1, $2, $3, $4)`, [
        operator.id,
        operator.name,
        operator.slug,
        operator.createdAt,
      ]);
    }
  }

  for (const person of Object.values(people)) {
    const existing = await one(`select id from users where email = $1`, [person.email]);
    if (settle(person, existing, `person ${person.email}`)) {
      await client.query(`insert into users (id, email, display_name, created_at) values ($1, $2, $3, $4)`, [
        person.id,
        person.email,
        person.displayName,
        at(1),
      ]);
    }
  }

  for (const membership of fixture.memberships) {
    const tenantId = operators[membership.operator].id;
    const userId = people[membership.person].id;
    const existing = await one(
      `select id from memberships where tenant_id = $1 and user_id = $2 and role = $3 order by created_at, id limit 1`,
      [tenantId, userId, membership.role],
    );
    const label = `membership ${people[membership.person].email} ${membership.role} of ${operators[membership.operator].slug}`;
    if (settle(membership, existing, label)) {
      await client.query(
        `insert into memberships (id, tenant_id, user_id, role, created_at) values ($1, $2, $3, $4, $5)`,
        [membership.id, tenantId, userId, membership.role, membership.createdAt],
      );
    }
  }

  for (const entity of Object.values(entities)) {
    const tenantId = operators[entity.operator].id;
    const existing = await one(
      `select id from legal_entities where tenant_id = $1 and jurisdiction = 'GB' and registration_ref = $2`,
      [tenantId, entity.ref],
    );
    if (settle(entity, existing, `issuer ${entity.legalName}`)) {
      await client.query(
        `insert into legal_entities (id, tenant_id, legal_name, entity_kind, jurisdiction, registration_ref, created_at)
         values ($1, $2, $3, $4, 'GB', $5, $6)`,
        [entity.id, tenantId, entity.legalName, entity.kind, entity.ref, entity.createdAt],
      );
    }
  }

  for (const asset of Object.values(assets)) {
    const tenantId = operators[asset.operator].id;
    const entityId = entities[asset.entity].id;
    const existing = await one(
      `select id from assets where tenant_id = $1 and legal_entity_id = $2 and lower(name) = lower($3)`,
      [tenantId, entityId, asset.name],
    );
    if (settle(asset, existing, `asset ${asset.name}`)) {
      await client.query(
        `insert into assets (id, tenant_id, legal_entity_id, name, instrument_type, total_supply, created_at)
         values ($1, $2, $3, $4, $5, $6, $7)`,
        [asset.id, tenantId, entityId, asset.name, asset.instrument, asset.supply, asset.createdAt],
      );
    }
  }

  {
    const tenantId = operators[marketplace.operator].id;
    const existing = await one(`select id, tenant_id from marketplaces where slug = $1`, [marketplace.slug]);
    if (existing && existing.tenant_id !== tenantId) {
      throw new Error(
        `the marketplace address ${marketplace.slug} is already held by another operator — the fixture will not share it`,
      );
    }
    if (settle(marketplace, existing, `marketplace /m/${marketplace.slug}`)) {
      await client.query(
        `insert into marketplaces (id, tenant_id, name, slug, created_at) values ($1, $2, $3, $4, $5)`,
        [marketplace.id, tenantId, marketplace.name, marketplace.slug, marketplace.createdAt],
      );
    }

    const invited = people[invitation.person];
    const found = await one(`select id from invitations where token_hash = $1`, [invitation.tokenHash]);
    if (settle(invitation, found, `invitation to ${invited.email}`)) {
      await client.query(
        `insert into invitations
           (id, tenant_id, marketplace_id, email, token_hash, expires_at, status, invited_by, redeemed_at, redeemed_by, created_at)
         values ($1, $2, $3, $4, $5, $6, 'redeemed', $7, $8, $9, $10)`,
        [
          invitation.id,
          tenantId,
          marketplace.id,
          invited.email,
          invitation.tokenHash,
          invitation.expiresAt,
          people[invitation.invitedBy].id,
          invitation.redeemedAt,
          invited.id,
          invitation.createdAt,
        ],
      );
    }

    const joined = await one(
      `select id from participations where tenant_id = $1 and marketplace_id = $2 and user_id = $3`,
      [tenantId, marketplace.id, people[participation.person].id],
    );
    if (settle(participation, joined, `participation of ${people[participation.person].email} on /m/${marketplace.slug}`)) {
      await client.query(
        `insert into participations (id, tenant_id, marketplace_id, user_id, invitation_id, created_at)
         values ($1, $2, $3, $4, $5, $6)`,
        [participation.id, tenantId, marketplace.id, people[participation.person].id, invitation.id, participation.createdAt],
      );
    }
  }

  for (const seat of fixture.seats) {
    const asset = assets[seat.asset];
    const tenantId = operators[asset.operator].id;
    const userId = people[seat.person].id;
    const existing = await one(
      `select id from seats
        where tenant_id = $1 and asset_id = $2 and user_id = $3 and role = $4 and revoked_at is null`,
      [tenantId, asset.id, userId, seat.role],
    );
    if (settle(seat, existing, `seat ${people[seat.person].email} ${seat.role} on ${asset.name}`)) {
      // Granted by the operator's owner — the one membership each operator has.
      const owner = fixture.memberships.find((m) => m.operator === asset.operator && m.role === "owner");
      // THE FIXTURE'S ID, UNLESS HISTORY HOLDS IT. A seat that was revoked is
      // still a row, and it still carries the id it was planted with; the seat
      // granted AGAIN is a new row beside it, so it takes an id of its own and
      // the clock of the day it is granted rather than the fixture's.
      const taken = await one(`select id from seats where id = $1`, [seat.id]);
      await client.query(
        `insert into seats (id, tenant_id, asset_id, user_id, role, granted_by, granted_at, note)
         values (coalesce($1, gen_random_uuid()), $2, $3, $4, $5, $6, coalesce($7, now()),
                 'the desk''s fixture (pnpm fixture:desk)')`,
        [
          taken ? null : seat.id,
          tenantId,
          asset.id,
          userId,
          seat.role,
          people[owner.person].id,
          taken ? null : seat.grantedAt,
        ],
      );
    }
  }

  return report;
}

/**
 * THE TIDY-UP — the one deletion the fixture makes, narrow and printed
 * (SPEC-0005 C1b, the brief's decisions). Until C1b, signing one of the
 * fixture's people in through `/sign-in` handed them an operator tenant of
 * their own (M3 log row 31: `priya-…` and `tom-…` on the founder's database),
 * and that tenant would now sit on their chooser as a desk they hold nothing
 * at. For each of the fixture's people, every membership in a tenant that is
 * NOT one of the fixture's operators AND holds nothing but that one
 * membership is deleted, and the line printed says so.
 *
 * "NOTHING" IS ASKED OF THE LIVE SCHEMA, NOT OF A LIST (rule 15): every table
 * carrying a `tenant_id` column is counted for that tenant — `memberships`
 * must hold exactly this one row; `events` is left out, because the
 * TenantCreated event stays (append-only, iron rule 3); everything else must
 * hold zero. A tenant holding anything else is LEFT, and the line names what
 * it holds. The tenant row itself stays either way: an empty, memberless
 * tenant is harmless, and R1's Reset the demo will drop it.
 *
 * Runs inside the fixture's transaction, after the fixture settles, under
 * the same four refusals. A second run finds nothing and says so.
 */
export async function unseat(client, fixture) {
  const operatorIds = Object.values(fixture.operators).map((operator) => operator.id);
  const lines = [];

  const { rows: scoped } = await client.query(
    `select table_name from information_schema.columns
      where table_schema = 'public' and column_name = 'tenant_id' order by table_name`,
  );
  const tables = scoped.map((row) => row.table_name).filter((table) => table !== "memberships" && table !== "events");
  if (tables.length === 0) throw new Error("the schema names no tenant-scoped table — the tidy-up cannot know what a tenant holds");

  for (const person of Object.values(fixture.people)) {
    const { rows: strays } = await client.query(
      `select m.id, m.tenant_id, t.slug from memberships m join tenants t on t.id = m.tenant_id
        where m.user_id = $1 and not (m.tenant_id = any($2::uuid[]))
        order by t.created_at, t.id`,
      [person.id, operatorIds],
    );
    for (const stray of strays) {
      const holds = [];
      const others = (
        await client.query(`select count(*)::int as n from memberships where tenant_id = $1 and id <> $2`, [
          stray.tenant_id,
          stray.id,
        ])
      ).rows[0].n;
      if (others > 0) holds.push(`${others} other membership${others === 1 ? "" : "s"}`);
      for (const table of tables) {
        const n = (await client.query(`select count(*)::int as n from "${table}" where tenant_id = $1`, [stray.tenant_id]))
          .rows[0].n;
        if (n > 0) holds.push(`${n} ${table}`);
      }
      if (holds.length > 0) {
        lines.push(`left ${person.email} in ${stray.slug}: it holds ${holds.join(", ")}`);
        continue;
      }
      await client.query(`delete from memberships where id = $1`, [stray.id]);
      lines.push(`unseated ${person.email} from ${stray.slug} (one membership, nothing else; the tenant row and its event stay)`);
    }
  }

  if (lines.length === 0) lines.push("nothing to unseat");
  return lines;
}

const ROLE_ORDER = ["issuer", "mediator", "auditor"];

/** The fixture as the DATABASE holds it — what the last lines print. */
export async function readBack(client, fixture) {
  const tenantIds = Object.values(fixture.operators).map((o) => o.id);
  const userIds = Object.values(fixture.people).map((p) => p.id);
  const operators = (
    await client.query(`select id, name, slug from tenants where id = any($1::uuid[]) order by created_at, id`, [tenantIds])
  ).rows;
  const assets = (
    await client.query(
      `select a.id, a.name, t.name as operator, e.legal_name as issuer
         from assets a join tenants t on t.id = a.tenant_id join legal_entities e on e.id = a.legal_entity_id
        where a.tenant_id = any($1::uuid[]) order by a.created_at, a.id`,
      [tenantIds],
    )
  ).rows;
  const people = (
    await client.query(`select id, email, display_name from users where id = any($1::uuid[]) order by email`, [userIds])
  ).rows;
  const memberships = (
    await client.query(
      `select m.user_id, m.role, t.name as operator from memberships m join tenants t on t.id = m.tenant_id
        where m.user_id = any($1::uuid[]) and m.tenant_id = any($2::uuid[])`,
      [userIds, tenantIds],
    )
  ).rows;
  const participations = (
    await client.query(
      `select p.user_id, m.slug from participations p join marketplaces m on m.id = p.marketplace_id
        where p.user_id = any($1::uuid[]) and p.tenant_id = any($2::uuid[])`,
      [userIds, tenantIds],
    )
  ).rows;
  const seats = (
    await client.query(
      `select s.user_id, s.role, a.name as asset, t.slug as operator
         from seats s join assets a on a.id = s.asset_id join tenants t on t.id = s.tenant_id
        where s.user_id = any($1::uuid[]) and s.tenant_id = any($2::uuid[]) and s.revoked_at is null
        order by a.created_at, a.id`,
      [userIds, tenantIds],
    )
  ).rows;
  return { operators, assets, people, memberships, participations, seats };
}

/** The lines the founder reads, from `readBack`'s rows. */
export function describeFixture({ operators, assets, people, memberships, participations, seats }) {
  const lines = [];
  const pad = (text, width) => String(text).padEnd(width);
  lines.push("  operators");
  for (const o of operators) lines.push(`    ${pad(o.name, 20)} /o/${o.slug}/desk`);
  lines.push("  assets");
  for (const a of assets) lines.push(`    ${pad(a.name, 26)} ${pad(a.operator, 20)} issuer of record: ${a.issuer}`);
  lines.push("  people, and the seats each holds");
  for (const p of people) {
    const held = new Map();
    for (const s of seats.filter((row) => row.user_id === p.id)) {
      const key = `${s.asset} (${s.operator})`;
      held.set(key, [...(held.get(key) ?? []), s.role]);
    }
    const belongs = memberships.filter((m) => m.user_id === p.id).map((m) => `${m.role} of ${m.operator}`);
    const invests = participations.filter((x) => x.user_id === p.id).map((x) => `a participation on /m/${x.slug} — not a seat`);
    lines.push(`    ${pad(p.display_name ?? "", 10)} ${pad(p.email, 22)} ${[...belongs, ...invests].join("; ")}`);
    if (held.size === 0) lines.push(`      ${pad("", 10)} holds no seat`);
    for (const [asset, roles] of held) {
      const ordered = ROLE_ORDER.filter((role) => roles.includes(role));
      lines.push(`      ${pad("", 10)} ${asset} · ${ordered.join(", ")}`);
    }
  }
  return lines;
}

/* ------------------------------------------------------------------ */
/* C1d — the platform layer and the chain layer                        */
/* ------------------------------------------------------------------ */

/**
 * THROWING STUBS — C1d's commit 1. Every name the fixture's C1d tests import
 * exists with its real signature and throws, so `typecheck`, `lint` and the
 * chain stay green while the only red is the tests' own (the order's ground
 * rule). Commits 2 and 3 replace the bodies and edit nothing in the tests.
 */
function notBuilt(name, ...args) {
  throw new Error(`C1d: not built — ${name}/${args.length}`);
}

/** What `FIXTURE_CHAIN` asks for: "off" (unset), "plant" (1), "sweep" — or null, which is not a mode. */
export function chainMode(value) {
  return notBuilt("chainMode", value);
}

/**
 * THE FIFTH REFUSAL, pure: why the chain layer may not be planted or swept on
 * this database, or null. A function of the mode, the freshest heartbeat's age
 * in whole seconds (null when no gateway has ever reported), the instance that
 * wrote it, and the database's name.
 */
export function chainRefusal({ mode, heartbeatAgeSeconds, instance, database }) {
  return notBuilt("chainRefusal", mode, heartbeatAgeSeconds, instance, database);
}

/**
 * THE FIXTURE'S ON-CHAIN ID, pure: below the largest id already in the table
 * and not in use, from the ids `chain_assets` holds; 1 when it holds none.
 */
export function chooseOnChainId(ids) {
  return notBuilt("chooseOnChainId", ids);
}

/** The platform layer, inside the caller's transaction: what it planted and what it found. */
export async function plantPlatformLayer(client, fixture) {
  return notBuilt("plantPlatformLayer", client, fixture);
}

/** The chain layer for B, inside the caller's transaction: what it planted and found, and B's on-chain id. */
export async function plantChainLayer(client, fixture) {
  return notBuilt("plantChainLayer", client, fixture);
}

/** The chain layer's own sweep, inside the caller's transaction: what it removed, and what its broader check found left. */
export async function sweepChainLayer(client, fixture) {
  return notBuilt("sweepChainLayer", client, fixture);
}

/**
 * The whole run on one client: the fifth refusal BEFORE any write, then one
 * transaction — the desk's rows, the platform layer, the chain layer when
 * asked, the read-back and the tidy-up. Returns the lines `main` prints.
 */
export async function runFixture(client, fixture, { chain, database }) {
  return notBuilt("runFixture", client, fixture, chain, database);
}

async function main() {
  // READ BEFORE `.env` IS LOADED: only the shell can name the database, and
  // only a value present now came from the shell (`loadEnvFile` sets absent
  // keys alone).
  const fromShell = process.env.MIGRATION_DATABASE_URL;
  const named = process.env.FIXTURE_DATABASE;
  if (process.env.NODE_ENV !== "production" && existsSync(".env")) process.loadEnvFile(".env");

  const dryRun = process.argv.includes("--dry-run");
  const url = process.env.MIGRATION_DATABASE_URL;
  const source = sourceOf(fromShell, url);

  const refused = refusal({ nodeEnv: process.env.NODE_ENV, url, named, source });
  if (refused) {
    console.error(`\n✗ FIXTURE REFUSED: ${refused}\n`);
    process.exit(1);
  }

  console.error(`\n  ${targetLine("fixture", url, source)} — named by the shell`);
  if (dryRun) {
    console.log(`  dry run: would plant the desk's fixture on ${databaseName(url)} — nothing done`);
    return;
  }

  const fixture = deskFixture();
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    await client.query("begin");
    const { rows } = await client.query(`select to_regclass('public.seats') is not null as present`);
    if (!rows[0].present) {
      throw new Error(
        `there is no \`seats\` table on ${databaseName(url)} — migration 0056 is not applied. Run pnpm db:migrate, then this again.`,
      );
    }
    const report = await plant(client, fixture);
    const held = await readBack(client, fixture);
    const unseated = await unseat(client, fixture);
    await client.query("commit");

    console.log("");
    for (const line of describeFixture(held)) console.log(line);
    console.log("");
    if (report.planted.length === 0) {
      console.log(`  nothing changed: all ${report.found.length} rows were already there.`);
    } else {
      console.log(`  planted ${report.planted.length} rows, found ${report.found.length} already there:`);
      for (const label of report.planted) console.log(`    + ${label}`);
    }
    for (const line of unseated) console.log(`  ${line}`);
    console.log("");
  } catch (cause) {
    await client.query("rollback").catch(() => {});
    console.error(`\n✗ FIXTURE FAILED, and nothing was kept: ${cause instanceof Error ? cause.message : cause}\n`);
    process.exitCode = 1;
  } finally {
    await client.end();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
