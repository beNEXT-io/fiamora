/**
 * SPEC-0005 C2 — THE MEDIATE TAB'S PLANTED WORLD, shared by the platform test
 * (`modules/platform/__tests__/mediation.test.ts`) and the page test
 * (`app/o/__tests__/mediate-tab.test.tsx`), each in its own namespace (rule 27):
 * the ids, slugs, addresses, chain codes, key bytes and settlement references
 * all start with what the caller names, and `sweepMediationWorld` checks by
 * those marks — broader than its delete, which goes by tenant.
 *
 * WHAT IT PLANTS. Two operators: Halford (assets A and B) and ABC (asset C).
 * Martin is issuer and mediator on A and issuer on B; Priya is mediator and
 * auditor on B and mediator on C; Tom is an auditor on A — a seat elsewhere —
 * and an investor; Ivy is an investor with no display name; Ade owns ABC and
 * holds no seat. Seven settlements:
 *
 *   A  sA1  issuance · pending  — Tom's order; both parties affirmed, no
 *           mediator affirmation, no settlement-time verdict (R-10's shape).
 *   B  sB1  issuance · settled  — Ivy's order; SETTLE allowed and linked, under
 *           a ruleset other than the order's (the drift that diverges, rule 20);
 *           two `create_settlement` rows, the second a correction.
 *      sB2  external · rejected — refused (linked), rejected on chain, our
 *           reject's evidence beside it.
 *      sB3  external · pending  — refused UNDER ITS REFERENCE ONLY: recorded,
 *           not yet linked by the runner (the pair a linked-only read gets wrong).
 *      sB4  external · pending  — not yet ingested: no legs, no verdict.
 *      sB5  external · reverted — refused (linked), rejected, the sender's
 *           revert affirmed.
 *   C  sC1  external · pending  — ABC's, and the oldest row of all.
 *
 * THE DECOYS ARE PLANTED TO WIN (rule 16). By age B reads sB2, sB5, sB1, sB3,
 * sB4; the rows are INSERTED sB4, sB1, sB3, sB5, sB2 and their ids order sB1,
 * sB3, sB4, sB2, sB5 — so neither the heap's order nor the id index reads
 * right. And sB2 is older than sA1, so a read scoped by tenant rather than by
 * asset would put B's row first on A's queue.
 *
 * NO ON-CHAIN ID ANYWHERE. Every `chain_assets` row leaves `on_chain_asset_id`
 * null, so a gateway's watcher — whose seat catalogue reads every id it finds
 * (R-6) — has nothing of this world to read, on whatever database the suite
 * runs; and no `chain_events` row is planted, so every row's "raised" reads
 * our own clock. Which clock wins when the chain has one is pinned without a
 * database, by `raisedClock` and `oldestFirst`.
 */
import type { Pool } from "pg";

/** One test file's marks (rule 27). */
export interface WorldNamespace {
  /** Eight hex digits: ids are `${prefix}-gggg-4000-8000-0000000000nn`; keys and references start with these four bytes. */
  readonly prefix: string;
  /** Slugs start with this. */
  readonly slug: string;
  /** Addresses end with `@${domain}`. */
  readonly domain: string;
  /** Chain codes start with this: upper-case letters and digits. */
  readonly code: string;
  /** Operator, entity, asset, venue and offering names start with this. */
  readonly name: string;
}

type Party = "walkthrough" | "riverside" | "tom" | "ivy" | "stranger";
type LegSpec = {
  from: Party;
  to: Party;
  amount: bigint;
  sender: string;
  receiver: string;
  mediator: string;
  senderRevertedAt?: Date;
};
type EvidenceSpec = { step: string; block: bigint; events: string; observedAt: Date };
type SettlementSpec = {
  id: string;
  ref: string;
  asset: "a" | "b" | "c";
  origin: "platform" | "external";
  state: "pending" | "settled" | "rejected" | "reverted";
  disposition: "recorded" | "unindexed" | "cleared" | null;
  order: "oA1" | "oB1" | null;
  /** The verdict LINKED on the row, if any. */
  linked: "vSettleB1" | "vRefuseB2" | "vRefuseB5" | null;
  createdAt: Date;
  settledAt?: Date;
  rejectedAt?: Date;
  revertedAt?: Date;
  leg: LegSpec | null;
  evidence: EvidenceSpec[];
};

/** Everything the world plants, by name, for the tests to plant and to assert against. */
export function mediationWorld(ns: WorldNamespace, t0: number) {
  const id = (group: string, n: string) => `${ns.prefix}-${group}-4000-8000-0000000000${n}`;
  /** Thirty-two bytes: the namespace's four, a tag, and zeros. */
  const bytes = (tag: string) => Buffer.from(`${ns.prefix}${tag}${"0".repeat(64 - ns.prefix.length - tag.length)}`, "hex");
  const at = (hours: number) => new Date(t0 + hours * 3_600_000);

  const tenants = {
    halford: { id: id("0001", "01"), name: `${ns.name} Halford Demo Ltd`, slug: `${ns.slug}-halford` },
    abc: { id: id("0001", "02"), name: `${ns.name} ABC Fintech Ltd`, slug: `${ns.slug}-abc` },
  };
  const people = {
    martin: { id: id("0002", "01"), email: `martin@${ns.domain}`, display: null as string | null },
    priya: { id: id("0002", "02"), email: `priya@${ns.domain}`, display: "Priya P." as string | null },
    tom: { id: id("0002", "03"), email: `tom@${ns.domain}`, display: "Tom T." as string | null },
    ivy: { id: id("0002", "04"), email: `ivy@${ns.domain}`, display: null as string | null },
    ade: { id: id("0002", "05"), email: `ade@${ns.domain}`, display: "Ade A." as string | null },
  };
  const entities = {
    walkthrough: { id: id("0003", "01"), tenant: "halford" as const, name: `${ns.name} Walkthrough Holdings Ltd` },
    riverside: { id: id("0003", "02"), tenant: "halford" as const, name: `${ns.name} Riverside Developments Ltd` },
    cinecity: { id: id("0003", "03"), tenant: "abc" as const, name: `${ns.name} Cinecity Fund LP` },
  };
  const assets = {
    a: { id: id("0004", "0a"), tenant: "halford" as const, entity: "walkthrough" as const, name: `${ns.name} Walkthrough Ordinaries`, kind: "equity_share", supply: 5000n, chainId: id("0005", "0a"), code: `${ns.code}A` },
    b: { id: id("0004", "0b"), tenant: "halford" as const, entity: "riverside" as const, name: `${ns.name} Riverside Loan Notes`, kind: "bond_note", supply: 1000n, chainId: id("0005", "0b"), code: `${ns.code}B` },
    c: { id: id("0004", "0c"), tenant: "abc" as const, entity: "cinecity" as const, name: `${ns.name} Cinecity Fund units`, kind: "fund_unit", supply: 100000n, chainId: id("0005", "0c"), code: `${ns.code}C` },
  };
  const venue = { id: id("0006", "01"), name: `${ns.name} Halford Market`, slug: `${ns.slug}-market` };
  const participations = {
    tom: { id: id("0008", "01"), invitation: id("0007", "01"), person: "tom" as const },
    ivy: { id: id("0008", "02"), invitation: id("0007", "02"), person: "ivy" as const },
  };
  const offerings = {
    a: { id: id("0009", "0a"), asset: "a" as const, name: `${ns.name} A Tranche`, price: 150n },
    b: { id: id("0009", "0b"), asset: "b" as const, name: `${ns.name} B Tranche`, price: 250n },
  };
  const rulesets = { order: "c2.1", settlement: "c2.2" };
  const orders = {
    oA1: { id: id("000a", "01"), offering: "a" as const, participation: "tom" as const, tokens: 100n, createdAt: at(5.5), verdict: id("000b", "01") },
    oB1: { id: id("000a", "02"), offering: "b" as const, participation: "ivy" as const, tokens: 40n, createdAt: at(2.5), verdict: id("000b", "02") },
  };
  const verdicts = {
    vSettleB1: { id: id("000b", "03"), createdAt: at(3.2) },
    vRefuseB2: { id: id("000b", "04"), createdAt: at(1.2) },
    vRefuseB3: { id: id("000b", "05"), createdAt: at(4.2) },
    vRefuseB5: { id: id("000b", "06"), createdAt: at(2.1) },
  };
  const keys = {
    walkthrough: bytes("a1"),
    riverside: bytes("a2"),
    tom: bytes("b1"),
    ivy: bytes("b2"),
    stranger: bytes("ff"),
  };
  const encryption = { walkthrough: bytes("e1"), riverside: bytes("e2"), tom: bytes("e3"), ivy: bytes("e4") };
  const accounts = {
    walkthrough: id("000e", "01"),
    riverside: id("000e", "02"),
    tom: id("000f", "01"),
    ivy: id("000f", "02"),
  };
  const ref = (n: string) => `0x${bytes(`c2${n}`).toString("hex")}`;
  const settlements: Record<"sA1" | "sB1" | "sB2" | "sB3" | "sB4" | "sB5" | "sC1", SettlementSpec> = {
    sB1: {
      id: id("000c", "01"), ref: ref("01"), asset: "b", origin: "platform", state: "settled", disposition: null,
      order: "oB1", linked: "vSettleB1", createdAt: at(3), settledAt: at(3.5),
      leg: { from: "riverside", to: "ivy", amount: 40n, sender: "affirmed", receiver: "affirmed", mediator: "affirmed" },
      evidence: [
        { step: "create_settlement", block: 7_000_010n, events: "SettlementCreated", observedAt: at(3) },
        // THE CORRECTION: the same step, a later observation — shown once, the earlier counted.
        { step: "create_settlement", block: 7_000_010n, events: "SettlementCreated", observedAt: at(3.1) },
        { step: "mediator_affirmation", block: 7_000_011n, events: "SettlementStatusUpdated, ConfidentialAssets(MediatorAffirmed", observedAt: at(3.3) },
      ],
    },
    sB3: {
      id: id("000c", "02"), ref: ref("03"), asset: "b", origin: "external", state: "pending", disposition: "recorded",
      order: null, linked: null, createdAt: at(4),
      leg: { from: "tom", to: "stranger", amount: 7n, sender: "affirmed", receiver: "pending", mediator: "pending" },
      evidence: [],
    },
    sB4: {
      id: id("000c", "03"), ref: ref("04"), asset: "b", origin: "external", state: "pending", disposition: null,
      order: null, linked: null, createdAt: at(5), leg: null, evidence: [],
    },
    sB2: {
      id: id("000c", "04"), ref: ref("02"), asset: "b", origin: "external", state: "rejected", disposition: "recorded",
      order: null, linked: "vRefuseB2", createdAt: at(1), rejectedAt: at(1.5),
      leg: { from: "tom", to: "stranger", amount: 25n, sender: "affirmed", receiver: "pending", mediator: "rejected" },
      evidence: [
        { step: "mediator_affirmation", block: 7_000_020n, events: "SettlementStatusUpdated, ConfidentialAssets(MediatorRejected", observedAt: at(1.4) },
      ],
    },
    sB5: {
      id: id("000c", "05"), ref: ref("05"), asset: "b", origin: "external", state: "reverted", disposition: "cleared",
      order: null, linked: "vRefuseB5", createdAt: at(2), rejectedAt: at(2.2), revertedAt: at(2.5),
      leg: { from: "tom", to: "stranger", amount: 3n, sender: "pending", receiver: "pending", mediator: "rejected", senderRevertedAt: at(2.5) },
      evidence: [
        { step: "mediator_affirmation", block: 7_000_030n, events: "SettlementStatusUpdated, ConfidentialAssets(MediatorRejected", observedAt: at(2.1) },
        { step: "sender_revert_affirmation", block: 7_000_031n, events: "AccountStateLeafInserted, ConfidentialAssets(SenderAffirmationReverted", observedAt: at(2.5) },
      ],
    },
    sA1: {
      id: id("000c", "06"), ref: ref("06"), asset: "a", origin: "platform", state: "pending", disposition: null,
      order: "oA1", linked: null, createdAt: at(6),
      leg: { from: "walkthrough", to: "tom", amount: 100n, sender: "affirmed", receiver: "affirmed", mediator: "pending" },
      evidence: [
        { step: "create_settlement", block: 7_000_001n, events: "SettlementCreated", observedAt: at(6) },
        { step: "sender_affirmation", block: 7_000_002n, events: "SenderAffirmed", observedAt: at(6.2) },
        { step: "receiver_affirmation", block: 7_000_003n, events: "ReceiverAffirmed", observedAt: at(6.4) },
      ],
    },
    sC1: {
      id: id("000c", "07"), ref: ref("07"), asset: "c", origin: "external", state: "pending", disposition: "recorded",
      order: null, linked: null, createdAt: at(0.5),
      leg: { from: "stranger", to: "stranger", amount: 9n, sender: "affirmed", receiver: "pending", mediator: "pending" },
      evidence: [],
    },
  };
  /** The order the rows are INSERTED in — neither age nor id (rule 16). */
  const insertOrder = ["sB4", "sB1", "sB3", "sB5", "sB2", "sA1", "sC1"] as const;
  /** B's queue by age, oldest first: what the queue must read. */
  const byAgeOnB = ["sB2", "sB5", "sB1", "sB3", "sB4"] as const;
  const seats: [tenant: keyof typeof tenants, asset: keyof typeof assets, person: keyof typeof people, role: string, hours: number][] = [
    ["halford", "a", "martin", "issuer", 0.1],
    ["halford", "a", "martin", "mediator", 0.2],
    ["halford", "a", "tom", "auditor", 0.3],
    ["halford", "b", "martin", "issuer", 0.4],
    ["halford", "b", "priya", "mediator", 0.5],
    ["halford", "b", "priya", "auditor", 0.6],
    ["abc", "c", "priya", "mediator", 0.7],
  ];
  return {
    ns, at, tenants, people, entities, assets, venue, participations, offerings, rulesets, orders, verdicts,
    keys, encryption, accounts, settlements, insertOrder, byAgeOnB, seats,
  };
}

export type MediationWorld = ReturnType<typeof mediationWorld>;

const TENANT_TABLES = [
  "chain_evidence",
  "chain_jobs",
  "chain_settlement_legs",
  "chain_settlements",
  "chain_investor_accounts",
  "chain_issuer_accounts",
  "chain_assets",
  "orders",
  "verdicts",
  "offerings",
  "participations",
  "invitations",
  "marketplaces",
  "seats",
  "assets",
  "legal_entities",
  "memberships",
];

/** Deletes the world by its tenants and its people. */
async function deleteWorld(owner: Pool, w: MediationWorld): Promise<void> {
  const tenantIds = Object.values(w.tenants).map((t) => t.id);
  for (const table of TENANT_TABLES) {
    await owner.query(`delete from ${table} where tenant_id = any($1::uuid[])`, [tenantIds]);
  }
  await owner.query(`delete from tenants where id = any($1::uuid[])`, [tenantIds]);
  await owner.query(`delete from users where id = any($1::uuid[])`, [Object.values(w.people).map((p) => p.id)]);
}

/** Plants the world, after clearing anything a crashed run left under the same marks. */
export async function plantMediationWorld(owner: Pool, w: MediationWorld): Promise<void> {
  await deleteWorld(owner, w);
  const { tenants, people, entities, assets, venue, participations, offerings, orders, verdicts, keys, encryption, accounts, settlements, rulesets, at } = w;
  const H = tenants.halford.id;

  await owner.query(`insert into tenants (id, name, slug, created_at) values ($1, $2, $3, $4), ($5, $6, $7, $8)`, [
    H, tenants.halford.name, tenants.halford.slug, at(0),
    tenants.abc.id, tenants.abc.name, tenants.abc.slug, at(0),
  ]);
  for (const person of Object.values(people)) {
    await owner.query(`insert into users (id, email, display_name) values ($1, $2, $3)`, [person.id, person.email, person.display]);
  }
  await owner.query(`insert into memberships (tenant_id, user_id, role) values ($1, $2, 'owner')`, [tenants.abc.id, people.ade.id]);
  for (const [n, entity] of Object.values(entities).entries()) {
    await owner.query(
      `insert into legal_entities (id, tenant_id, legal_name, entity_kind, jurisdiction, registration_ref)
       values ($1, $2, $3, 'company', 'GB', $4)`,
      [entity.id, tenants[entity.tenant].id, entity.name, `${w.ns.code}${n}`],
    );
  }
  for (const asset of Object.values(assets)) {
    const tenant = tenants[asset.tenant].id;
    await owner.query(
      `insert into assets (id, tenant_id, legal_entity_id, name, instrument_type, total_supply, created_at)
       values ($1, $2, $3, $4, $5, $6, $7)`,
      [asset.id, tenant, entities[asset.entity].id, asset.name, asset.kind, asset.supply.toString(), at(0)],
    );
    // NO ON-CHAIN ID: nothing here a watcher could read (R-6).
    await owner.query(
      `insert into chain_assets (id, tenant_id, asset_id, on_chain_asset_id, code, decimals, supply, burst_state, created_at)
       values ($1, $2, $3, null, $4, 0, $5, 'complete', $6)`,
      [asset.chainId, tenant, asset.id, asset.code, asset.supply.toString(), at(0)],
    );
  }
  for (const [tenant, asset, person, role, hours] of w.seats) {
    await owner.query(
      `insert into seats (tenant_id, asset_id, user_id, role, granted_by, granted_at) values ($1, $2, $3, $4, $5, $6)`,
      [tenants[tenant].id, assets[asset].id, people[person].id, role, tenant === "abc" ? people.ade.id : people.martin.id, at(hours)],
    );
  }
  await owner.query(`insert into marketplaces (id, tenant_id, name, slug) values ($1, $2, $3, $4)`, [venue.id, H, venue.name, venue.slug]);
  for (const p of Object.values(participations)) {
    const person = people[p.person];
    await owner.query(
      `insert into invitations (id, tenant_id, marketplace_id, email, token_hash, expires_at, status, invited_by, redeemed_at, redeemed_by, created_at)
       values ($1, $2, $3, $4, $5, $6, 'redeemed', $7, $8, $9, $8)`,
      [p.invitation, H, venue.id, person.email, `${w.ns.slug}-token-${p.person}`, at(720), people.martin.id, at(0.8), person.id],
    );
    await owner.query(
      `insert into participations (id, tenant_id, marketplace_id, user_id, invitation_id, investor_category, jurisdiction, verified_at, created_at)
       values ($1, $2, $3, $4, $5, 'professional', 'GB', $6, $6)`,
      [p.id, H, venue.id, person.id, p.invitation, at(0.9)],
    );
  }
  for (const [party, entity] of [["walkthrough", entities.walkthrough], ["riverside", entities.riverside]] as const) {
    await owner.query(
      `insert into chain_issuer_accounts (id, tenant_id, legal_entity_id, account_public_key, encryption_public_key, derivation_label, registered_at, created_at)
       values ($1, $2, $3, $4, $5, $6, $7, $7)`,
      [accounts[party], H, entity.id, keys[party], encryption[party], `issuer/${entity.id}`, at(0.9)],
    );
  }
  for (const party of ["tom", "ivy"] as const) {
    const p = participations[party];
    await owner.query(
      `insert into chain_investor_accounts (id, tenant_id, participation_id, account_public_key, encryption_public_key, derivation_label, registered_at, created_at)
       values ($1, $2, $3, $4, $5, $6, $7, $7)`,
      [accounts[party], H, p.id, keys[party], encryption[party], `investor/${p.id}`, at(0.9)],
    );
  }
  for (const offering of Object.values(offerings)) {
    await owner.query(
      `insert into offerings (id, tenant_id, asset_id, marketplace_id, name, status, price_per_token_minor, currency, tokens_offered, ruleset_version, created_at)
       values ($1, $2, $3, $4, $5, 'live', $6, 'GBP', 500, $7, $8)`,
      [offering.id, H, assets[offering.asset].id, venue.id, offering.name, offering.price.toString(), rulesets.order, at(1)],
    );
  }

  const verdict = async (v: { id: string; createdAt: Date }, values: { subject: string | null; action: string; allowed: boolean; reasons: string[]; ruleset: string | null; reference: string }) =>
    owner.query(
      `insert into verdicts (id, tenant_id, subject_id, action, allowed, reasons, ruleset_version, context, reference, created_at)
       values ($1, $2, $3, $4, $5, $6::jsonb, $7, '{}'::jsonb, $8, $9)`,
      [v.id, H, values.subject, values.action, values.allowed, JSON.stringify(values.reasons), values.ruleset, values.reference, v.createdAt],
    );
  for (const order of Object.values(orders)) {
    const offering = offerings[order.offering];
    const participation = participations[order.participation];
    await verdict(
      { id: order.verdict, createdAt: order.createdAt },
      { subject: people[participation.person].id, action: "INVEST", allowed: true, reasons: [], ruleset: rulesets.order, reference: `order.evaluated:${order.id}` },
    );
    await owner.query(
      `insert into orders (id, tenant_id, participation_id, offering_id, verdict_id, status, tokens, price_per_token_minor, currency, client_ref, created_at, decided_at)
       values ($1, $2, $3, $4, $5, 'accepted', $6, $7, 'GBP', $8, $9, $9)`,
      [order.id, H, participation.id, offering.id, order.verdict, order.tokens.toString(), offering.price.toString(), `${w.ns.slug}-${order.id}`, order.createdAt],
    );
  }
  await verdict(verdicts.vSettleB1, {
    subject: people.ivy.id, action: "SETTLE", allowed: true, reasons: [], ruleset: rulesets.settlement,
    reference: `settlement.judged:${settlements.sB1.id}`,
  });
  for (const [key, s] of [["vRefuseB2", settlements.sB2], ["vRefuseB3", settlements.sB3], ["vRefuseB5", settlements.sB5]] as const) {
    await verdict(verdicts[key], {
      subject: null, action: "REFUSE_SETTLEMENT", allowed: false, reasons: ["UNKNOWN_COUNTERPARTY"], ruleset: null,
      reference: `settlement.refused:${s.id}`,
    });
  }

  for (const name of w.insertOrder) {
    const s = settlements[name];
    const asset = assets[s.asset];
    const tenant = tenants[asset.tenant].id;
    const linked = s.linked === null ? null : verdicts[s.linked];
    await owner.query(
      `insert into chain_settlements (id, tenant_id, origin, order_id, chain_asset_id, settlement_ref, domain_state, verdict_id, verdict_allowed,
                                      ingest_disposition, created_at, settled_at, rejected_at, reverted_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
      [
        s.id, tenant, s.origin, s.order === null ? null : orders[s.order].id, asset.chainId, Buffer.from(s.ref.slice(2), "hex"), s.state,
        linked?.id ?? null, linked === null ? null : s.linked === "vSettleB1", s.disposition,
        s.createdAt, s.settledAt ?? null, s.rejectedAt ?? null, s.revertedAt ?? null,
      ],
    );
    if (s.leg) {
      await owner.query(
        `insert into chain_settlement_legs (tenant_id, settlement_id, leg_id, sender_account_key, receiver_account_key, amount,
                                            sender_status, receiver_status, mediator_status, sender_reverted_at, created_at)
         values ($1, $2, 0, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [tenant, s.id, keys[s.leg.from], keys[s.leg.to], s.leg.amount.toString(), s.leg.sender, s.leg.receiver, s.leg.mediator, s.leg.senderRevertedAt ?? null, s.createdAt],
      );
    }
    for (const [n, row] of s.evidence.entries()) {
      const hash = Buffer.from(`${s.ref.slice(2, 58)}${n}${"0".repeat(7)}`, "hex");
      await owner.query(
        `insert into chain_evidence (tenant_id, settlement_id, step, extrinsic_hash, block_number, block_hash, events, observed_at, created_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $8)`,
        [tenant, s.id, row.step, hash, row.block.toString(), hash, row.events, row.observedAt],
      );
    }
  }
}

/**
 * Sweeps the world and checks, BY ITS MARKS, that nothing of it remains — the
 * check broader than the delete (CLAUDE.md rule 3): a row this file planted
 * under a tenant the delete did not name still bears the prefix, the slug,
 * the address, the code or the reference bytes, and is counted.
 */
export async function sweepMediationWorld(owner: Pool, w: MediationWorld): Promise<Record<string, number>> {
  await deleteWorld(owner, w);
  const like = `${w.ns.prefix}-%`;
  const { rows } = await owner.query(
    `select (select count(*) from tenants where id::text like $1 or slug like $2)::int as tenants,
            (select count(*) from users where id::text like $1 or email like $3)::int as users,
            (select count(*) from chain_assets where id::text like $1 or code like $4)::int as chain_assets,
            (select count(*) from chain_settlements where id::text like $1 or encode(settlement_ref, 'hex') like $5)::int as settlements,
            (select count(*) from chain_investor_accounts where id::text like $1 or encode(account_public_key, 'hex') like $5)::int as investor_accounts,
            (select count(*) from chain_issuer_accounts where id::text like $1 or encode(account_public_key, 'hex') like $5)::int as issuer_accounts,
            (select count(*) from verdicts where id::text like $1)::int as verdicts,
            (select count(*) from orders where id::text like $1)::int as orders`,
    [like, `${w.ns.slug}-%`, `%@${w.ns.domain}`, `${w.ns.code}%`, `${w.ns.prefix}%`],
  );
  return rows[0] as Record<string, number>;
}
