import { spawnSync } from "node:child_process";
import path from "node:path";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * SPEC-0005 W1, ADDENDUM 3 #2 — THE HAND DOES NOT ACT ON A CASE REFERRED TO A
 * PERSON.
 *
 * Since chain chore 1 a platform settlement is born carrying its order's
 * INVEST, save W1's referred ones: so the population the two hand scripts can
 * still reach is exactly the one the offering's requirement reserves for a
 * mediator. `platform-affirm.mts` would sign it with no person's decision;
 * `platform-reject.mts` would refuse it with no decision row and no money
 * back. Both now ask ONE guard in `platform` (`assertNotReferred`, proved in
 * `decide.test.ts`) before anything is judged or raised.
 *
 * DRIVEN AS PROCESSES, the way the runbook drives them — `pnpm exec tsx` on the
 * real files — because the scripts sit outside `typecheck` (R-12): a guard
 * proved in the suite says nothing about whether a script calls it. Each must
 * exit 1 with the ruled sentence and write nothing: no verdict, no job.
 *
 * This file's own namespace (rule 27): tenant `4a4d4a4d-…`, slug `hand-referred`,
 * addresses `…@hand-referred.invalid`, chain code `ZZHAND…`.
 */
const WEB = path.resolve(import.meta.dirname, "..", "..");
const T = "4a4d4a4d-0000-4000-8000-000000000001";
const SENTENCE =
  "this settlement is referred to a person under its offering's requirement — the Mediate tab decides it (W1); the hand acts only on settlements born before W1 or raised by others";

function run(script, settlementId) {
  return spawnSync("pnpm", ["exec", "tsx", `scripts/${script}`, settlementId], {
    cwd: WEB,
    encoding: "utf8",
    env: process.env,
    timeout: 30_000,
  });
}

describe("the hand scripts refuse a settlement referred to a person (addendum 3, #2)", () => {
  /** @type {Client} */
  let owner;
  let settlementId;
  const q = async (sql, params = []) => (await owner.query(sql, params)).rows;

  async function teardown() {
    for (const t of [
      "referrals",
      "chain_jobs",
      "chain_settlements",
      "chain_assets",
      "events",
      "orders",
      "verdicts",
      "offerings",
      "rulesets",
      "participations",
      "invitations",
      "marketplaces",
      "assets",
      "legal_entities",
      "tenants",
    ]) {
      const col = t === "tenants" ? "id" : "tenant_id";
      await owner.query(`delete from ${t} where ${col} = $1`, [T]);
    }
    await owner.query(`delete from users where email like '%@hand-referred.invalid'`);
  }

  beforeAll(async () => {
    owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
    await owner.connect();
    await teardown();

    await q(`insert into tenants (id, name, slug) values ($1, 'Hand Referred', 'hand-referred')`, [T]);
    const [e] = await q(
      `insert into legal_entities (tenant_id, legal_name, entity_kind, jurisdiction, registration_ref)
       values ($1, 'Hand Referred Ltd', 'company', 'GB', 'HANDREF1') returning id`,
      [T],
    );
    const [a] = await q(
      `insert into assets (tenant_id, legal_entity_id, name, instrument_type, total_supply)
       values ($1, $2, 'Hand Referred Notes', 'bond_note', 1000) returning id`,
      [T, e.id],
    );
    const [m] = await q(`insert into marketplaces (tenant_id, name, slug) values ($1, 'Hand', 'hand-referred-venue') returning id`, [T]);
    const [u] = await q(`insert into users (email) values ('investor@hand-referred.invalid') returning id`);
    const [inv] = await q(
      `insert into invitations (tenant_id, marketplace_id, email, token_hash, expires_at, invited_by)
       values ($1, $2, 'investor@hand-referred.invalid', 'hand-referred-hash', now() + interval '30 days', $3) returning id`,
      [T, m.id, u.id],
    );
    const [p] = await q(
      `insert into participations (tenant_id, marketplace_id, user_id, invitation_id, investor_category, jurisdiction, verified_at)
       values ($1, $2, $3, $4, 'retail', 'GB', now()) returning id`,
      [T, m.id, u.id, inv.id],
    );
    await q(`insert into rulesets (tenant_id, version, definition, status) values ($1, 'hand.1', $2::jsonb, 'available')`, [
      T,
      JSON.stringify({
        allowedJurisdictions: ["GB"],
        investorCategories: ["retail"],
        minInvestment: { minor: "0", currency: "GBP" },
        maxInvestment: { minor: "1000000", currency: "GBP" },
      }),
    ]);
    // THE OFFERING REQUIRES A MEDIATOR, as published under W1.
    const [o] = await q(
      `insert into offerings
         (tenant_id, marketplace_id, asset_id, name, status, tokens_offered, price_per_token_minor, currency, ruleset_version,
          mediator_required, mediator_requirement_reason)
       values ($1, $2, $3, 'Hand Referred Series', 'live', 100, 1000, 'GBP', 'hand.1', true, 'every subscription is reviewed') returning id`,
      [T, m.id, a.id],
    );
    // THE ORDER, ACCEPTED under its INVEST — and REFERRED, as `submitOrder` records it.
    const [v] = await q(
      `insert into verdicts (tenant_id, subject_id, action, allowed, reasons, ruleset_version, context)
       values ($1, $2, 'INVEST', true, '[]'::jsonb, 'hand.1', '{}'::jsonb) returning id`,
      [T, u.id],
    );
    const [ord] = await q(
      `insert into orders (tenant_id, participation_id, offering_id, verdict_id, status, tokens, price_per_token_minor, currency, client_ref, decided_at)
       values ($1, $2, $3, $4, 'accepted', 10, 1000, 'GBP', 'hand-referred', now()) returning id`,
      [T, p.id, o.id, v.id],
    );
    await q(
      `insert into referrals (tenant_id, order_id, offering_id, outcome, detail) values ($1, $2, $3, 'referred', $4::jsonb)`,
      [T, ord.id, o.id, JSON.stringify({ mediatorRequired: true, mediatorRequirementReason: "every subscription is reviewed", verdictId: v.id })],
    );
    const [ca] = await q(
      `insert into chain_assets (tenant_id, asset_id, code, supply, burst_state, on_chain_asset_id)
       values ($1, $2, 'ZZHAND0001', 1000, 'complete', 9301) returning id`,
      [T, a.id],
    );
    // BORN WITHOUT A VERDICT, as a referred birth is.
    [{ id: settlementId }] = await q(
      `insert into chain_settlements (tenant_id, origin, chain_asset_id, order_id, settlement_ref)
       values ($1, 'platform', $2, $3, decode(repeat('c3', 32), 'hex')) returning id`,
      [T, ca.id, ord.id],
    );
  });

  afterAll(async () => {
    await teardown();
    await owner.end();
  });

  for (const script of ["platform-affirm.mts", "platform-reject.mts"]) {
    it(`${script}: exit 1, the ruled sentence, and nothing judged or raised`, { timeout: 40_000 }, async () => {
      const r = run(script, settlementId);
      expect(r.status, `stdout:\n${r.stdout}\nstderr:\n${r.stderr}`).toBe(1);
      expect(r.stderr).toContain(SENTENCE);
      const [{ n: verdicts }] = await q(
        `select count(*)::int as n from verdicts where tenant_id = $1 and action in ('SETTLE', 'REFUSE_SETTLEMENT')`,
        [T],
      );
      const [{ n: jobs }] = await q(`select count(*)::int as n from chain_jobs where tenant_id = $1`, [T]);
      expect(verdicts, "a refused hand records no verdict").toBe(0);
      expect(jobs, "a refused hand raises no job").toBe(0);
    });
  }
});
