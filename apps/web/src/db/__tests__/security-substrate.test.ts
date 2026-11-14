import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Pool, PoolClient } from "pg";
import { holdCursor } from "@/test/interpreter-cursor";
import { appPool, ownerPool, plantDefaultPolicy } from "./helpers";

/**
 * SPEC-0001 A15/A16 and the drift guard — properties of the substrate itself.
 *
 * The isolation tests prove RLS works today. These prove it cannot be quietly
 * turned off: that the runtime role stays unprivileged, that append-only is a
 * grant rather than a convention, and that no future table joins the schema
 * without a policy.
 */
describe("security substrate", () => {
  let app: Pool;
  let owner: Pool;

  beforeAll(() => {
    app = appPool();
    owner = ownerPool();
  });

  afterAll(async () => {
    await app.end();
    await owner.end();
  });

  /**
   * Runs `body` against a dedicated connection inside `begin … rollback`.
   *
   * The rollback is in `finally`, so it happens whether the body refused as
   * expected, succeeded when it should not have, or threw for some third
   * reason. A test that only rolls back on the happy path rolls back exactly
   * when it did not need to.
   */
  async function rolledBack<T>(body: (tx: PoolClient) => Promise<T>): Promise<T> {
    const client = await owner.connect();
    try {
      await client.query("begin");
      return await body(client);
    } finally {
      await client.query("rollback").catch(() => {});
      client.release();
    }
  }

  /** Tenant → marketplace → user → invitation, the chain a participation needs. */
  async function seed(client: PoolClient, tag: string) {
    const t = await client.query<{ id: string }>(
      `insert into tenants (name, slug) values ($1, $1) returning id`,
      [`a8-${tag}`],
    );
    const tenantId = (t.rows[0] as { id: string }).id;
    const m = await client.query<{ id: string }>(
      `insert into marketplaces (tenant_id, name, slug) values ($1, $2, $2) returning id`,
      [tenantId, `a8-${tag}`],
    );
    const u = await client.query<{ id: string }>(
      `insert into users (email) values ($1) returning id`,
      [`a8-${tag}@example.invalid`],
    );
    const userId = (u.rows[0] as { id: string }).id;
    const i = await client.query<{ id: string }>(
      `insert into invitations (tenant_id, marketplace_id, email, token_hash, expires_at, invited_by)
       values ($1, $2, $3, $4, now() + interval '1 day', $5) returning id`,
      [tenantId, (m.rows[0] as { id: string }).id, `a8-${tag}@example.invalid`, `a8-${tag}`, userId],
    );
    return {
      tenantId,
      marketplaceId: (m.rows[0] as { id: string }).id,
      userId,
      invitationId: (i.rows[0] as { id: string }).id,
    };
  }

  /** `seed`, plus the legal entity and asset an offering must point at. */
  async function seedOffering(client: PoolClient, tag: string) {
    const base = await seed(client, tag);
    const e = await client.query<{ id: string }>(
      `insert into legal_entities (tenant_id, legal_name, entity_kind, jurisdiction)
       values ($1, $2, 'company', 'GB') returning id`,
      [base.tenantId, `a8-${tag} Ltd`],
    );
    const a = await client.query<{ id: string }>(
      `insert into assets (tenant_id, legal_entity_id, name, instrument_type, total_supply)
       values ($1, $2, $3, 'equity_share', 1000000) returning id`,
      [base.tenantId, (e.rows[0] as { id: string }).id, `a8-${tag} Shares`],
    );
    // W4 (addendum 1, A): each asset's v1, as 0064 would have written it — `permit`, the platform's.
    await plantDefaultPolicy(client, { tenantId: base.tenantId, assetId: (a.rows[0] as { id: string }).id });
    return { ...base, assetId: (a.rows[0] as { id: string }).id };
  }



  describe("A15/A16: the runtime role is not privileged", () => {
    it("is neither a superuser nor granted BYPASSRLS", async () => {
      const { rows } = await app.query(
        `select current_user, rolsuper, rolbypassrls from pg_roles where rolname = current_user`,
      );
      expect(rows[0].current_user).toBe("fiamora_app");
      expect(rows[0].rolsuper).toBe(false);
      expect(rows[0].rolbypassrls).toBe(false);
    });

    it("does not own the tables it queries (owners bypass RLS without FORCE)", async () => {
      const { rows } = await app.query(
        `select count(*)::int as owned
           from pg_class c join pg_roles r on r.oid = c.relowner
          where c.relnamespace = 'public'::regnamespace
            and c.relkind = 'r' and r.rolname = current_user`,
      );
      expect(rows[0].owned).toBe(0);
    });

    it("holds no CREATE privilege on the public schema", async () => {
      // Asserted via has_schema_privilege rather than by attempting a CREATE
      // TABLE: if this property ever regresses, the attempt would SUCCEED and
      // leave a stray table behind in the database it was meant to protect.
      // A test whose failure mutates the system is not one you want in a
      // security substrate.
      const { rows } = await app.query(
        `select has_schema_privilege(current_user, 'public', 'CREATE') as can_create`,
      );
      expect(rows[0].can_create).toBe(false);
    });
  });

  /**
   * The append-only tables that EXIST. `verdicts` and `ledger_entries` were
   * dropped by ADR-0014 — nothing wrote to either — and return with their first
   * writers in SPEC-0003, born complete under ADR-0014's rule. Iron rule #3 is
   * unchanged and still governs them; there is simply nothing to assert about a
   * table that is not there.
   *
   * A list rather than three inline strings so re-adding one is a one-line edit
   * that switches every assertion below back on at once.
   */
  /**
   * SPEC-0003 step 5 adds `ledger_entries`, and it belongs in this family
   * rather than merely beside it: a ledger line that can be edited is a running
   * total somebody can adjust, not evidence. A correction is a reversing group.
   */
  const APPEND_ONLY = [
    "events",
    "verdicts",
    "ledger_entries",
    // SPEC-0005 W1 (0058): the desk's first writes. A referral, a hold, a
    // decision — each is what was said at its moment, and a correction is a
    // new row (I-4): a renewal is a second hold, never an edited first.
    "referrals",
    "holds",
    "decisions",
    // SPEC-0005 W2 (0059): the auditor's two writes. A status set on an
    // exception, a finding, an attestation — each is what was said at its
    // moment; a change of status is a new row, and a new attestation never
    // edits an old one (A-7).
    "exceptions",
    "attestations",
    // SPEC-0005 chain chore 4 (0063): a person's hand on a settlement. A laid
    // hand is final (ruling 9.3) — a lapsed hold is still a hand, and a later
    // decision is a second row beside it, never an edit of the first.
    "chain_mediation_hands",
    // SPEC-0005 W4 (0064): an asset's duties policy. Every version kept, none
    // edited (I-16): a change of mind is the next version beside the last.
    "asset_policies",
  ] as const;

  describe("A11: append-only is enforced by grant, not convention", () => {
    for (const table of APPEND_ONLY) {
      it(`${table}: UPDATE is refused`, async () => {
        await expect(app.query(`update ${table} set tenant_id = tenant_id`)).rejects.toThrow(
          /permission denied/i,
        );
      });

      it(`${table}: DELETE is refused`, async () => {
        await expect(app.query(`delete from ${table}`)).rejects.toThrow(/permission denied/i);
      });
    }

    it("grants no UPDATE or DELETE on any append-only table", async () => {
      const { rows } = await owner.query(
        `select table_name, privilege_type
           from information_schema.role_table_grants
          where grantee = 'fiamora_app'
            and table_name = any($1::text[])
            and privilege_type in ('UPDATE','DELETE')`,
        [[...APPEND_ONLY]],
      );
      expect(rows).toEqual([]);
    });
  });

  /**
   * SPEC-0005 W1 — THE DESK'S THREE TABLES (migration 0058): decoy (h).
   *
   * Asked of the catalogue, never attempted (rule 3): the app holds SELECT and
   * INSERT and nothing else — no UPDATE, no DELETE, a correction is a new row
   * (I-4) — and the chain role holds NOTHING: the gateway reads no table of the
   * desk's, which is what keeps a person's act off the interpreter's path
   * (R-16). Each is forced under RLS with the house's tenant policy, pinned in
   * full by the census below; its parents are same-tenant, pinned by the edge
   * census.
   */
  describe("W1 (0058): referrals, decisions, holds — the app SELECT and INSERT alone, the chain role nothing, RLS forced", () => {
    const DESK = ["decisions", "holds", "referrals"] as const;

    it("the grant matrix on the desk's tables, both roles", async () => {
      const { rows } = await owner.query<{ table_name: string; grantee: string; privs: string }>(
        `select table_name, grantee, string_agg(privilege_type, ',' order by privilege_type) as privs
           from information_schema.role_table_grants
          where table_schema = 'public' and table_name = any($1::text[]) and grantee in ('fiamora_app', 'fiamora_chain')
          group by table_name, grantee
          order by table_name, grantee`,
        [[...DESK]],
      );
      expect(rows).toEqual(DESK.map((table_name) => ({ table_name, grantee: "fiamora_app", privs: "INSERT,SELECT" })));
    });

    it("each exists, under RLS enabled AND forced — the owner's bypass closed", async () => {
      const { rows } = await owner.query<{ relname: string; enabled: boolean; forced: boolean }>(
        `select relname, relrowsecurity as enabled, relforcerowsecurity as forced
           from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and relname = any($1::text[])
          order by relname`,
        [[...DESK]],
      );
      expect(rows).toEqual(DESK.map((relname) => ({ relname, enabled: true, forced: true })));
    });

    /**
     * THE DESK'S CHECKS, IN FULL, read from the catalogue (addendum 4, #1) — the
     * census a dropped or loosened CHECK fails beside its own proof: the
     * decision's act bound to its letter, a person's decision naming its seat
     * and its person, a seat on a row always that row's person's, a hold's
     * expiry after its creation, a referral's outcome.
     */
    it("pins every CHECK on the desk's tables, in full", async () => {
      const { rows } = await owner.query<{ def: string }>(
        `select c.relname || '.' || con.conname || ': ' || pg_get_constraintdef(con.oid) as def
           from pg_constraint con join pg_class c on c.oid = con.conrelid
          where con.contype = 'c' and c.relnamespace = 'public'::regnamespace and c.relname = any($1::text[])
          order by 1`,
        [[...DESK]],
      );
      expect(rows.map((r) => r.def)).toEqual([
        "decisions.decisions_act_check: CHECK ((act = ANY (ARRAY['affirm'::text, 'refuse'::text])))",
        "decisions.decisions_act_matches_verdict: CHECK (((act = 'affirm'::text) = verdict_allowed))",
        // R2b (0071): an agent holds no seat, and names itself — exactly on its own row.
        "decisions.decisions_agent_holds_no_seat: CHECK (((author_kind <> 'agent'::text) OR ((seat_id IS NULL) AND (user_id IS NULL))))",
        "decisions.decisions_agent_names_itself: CHECK (((author_kind = 'agent'::text) = (agent IS NOT NULL)))",
        // R2b's addendum 3, C (the review's N3): an agent's name is not empty.
        "decisions.decisions_agent_not_blank: CHECK (((agent IS NULL) OR (btrim(agent) <> ''::text)))",
        "decisions.decisions_author_kind_check: CHECK ((author_kind = ANY (ARRAY['person'::text, 'rule_engine'::text, 'agent'::text])))",
        "decisions.decisions_person_names_its_seat: CHECK (((author_kind <> 'person'::text) OR ((seat_id IS NOT NULL) AND (user_id IS NOT NULL))))",
        "decisions.decisions_seat_with_its_person: CHECK (((seat_id IS NULL) = (user_id IS NULL)))",
        "holds.holds_expiry_after_creation: CHECK ((expires_at > created_at))",
        // R2a (0070): the grounds a referral recorded, from the closed list; agreeing with its outcome where the row
        // names its version, and none on a row from before R2a, which names none (the reading's F1); the version pair.
        "referrals.referrals_grounds_known: CHECK ((grounds <@ ARRAY['every'::text, 'offering'::text, 'first-time'::text, 'threshold'::text, 'sample'::text, 'exception'::text]))",
        "referrals.referrals_grounds_with_outcome: CHECK ((((policy_version IS NULL) AND (cardinality(grounds) = 0)) OR ((policy_version IS NOT NULL) AND ((outcome = 'referred'::text) = (cardinality(grounds) > 0)))))",
        "referrals.referrals_outcome_check: CHECK ((outcome = ANY (ARRAY['cleared'::text, 'referred'::text])))",
        "referrals.referrals_policy_both_or_neither: CHECK (((policy_asset_id IS NULL) = (policy_version IS NULL)))",
      ]);
    });
  });

  /**
   * SPEC-0005 CHAIN CHORE 4 — A PERSON'S HAND ON A SETTLEMENT (migration 0063,
   * ruling 9.2).
   *
   * Asked of the catalogue, never attempted (rule 3). The app holds SELECT and
   * INSERT and nothing else — the desk lays a hand, and a laid hand is never
   * revised; the chain role holds SELECT and nothing else — the interpreter
   * reads whether a hand stands, and writes nothing here. Forced under RLS with
   * the house's tenant policy (the census pins it); its parents same-tenant
   * (the edge census pins them). The CHECKs in full, as W1's are: a hand's kind,
   * and its one datum matching it.
   */
  describe("chain chore 4 (0063): chain_mediation_hands — the app SELECT and INSERT, the chain role SELECT, RLS forced", () => {
    const HANDS = "chain_mediation_hands";

    it("the grant matrix on the hands, both roles", async () => {
      const { rows } = await owner.query<{ grantee: string; privs: string }>(
        `select grantee, string_agg(privilege_type, ',' order by privilege_type) as privs
           from information_schema.role_table_grants
          where table_schema = 'public' and table_name = $1 and grantee in ('fiamora_app', 'fiamora_chain')
          group by grantee
          order by grantee`,
        [HANDS],
      );
      expect(rows).toEqual([
        { grantee: "fiamora_app", privs: "INSERT,SELECT" },
        { grantee: "fiamora_chain", privs: "SELECT" },
      ]);
    });

    it("exists, under RLS enabled AND forced — the owner's bypass closed", async () => {
      const { rows } = await owner.query<{ relname: string; enabled: boolean; forced: boolean }>(
        `select relname, relrowsecurity as enabled, relforcerowsecurity as forced
           from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and relname = $1`,
        [HANDS],
      );
      expect(rows).toEqual([{ relname: HANDS, enabled: true, forced: true }]);
    });

    it("pins every CHECK on the hands, in full — a hold carries its until and no verdict, a decision its verdict and no until", async () => {
      const { rows } = await owner.query<{ def: string }>(
        `select con.conname || ': ' || pg_get_constraintdef(con.oid) as def
           from pg_constraint con join pg_class c on c.oid = con.conrelid
          where con.contype = 'c' and c.relnamespace = 'public'::regnamespace and c.relname = $1
          order by 1`,
        [HANDS],
      );
      expect(rows.map((r) => r.def)).toEqual([
        // R2b's addendum 3, C (the review's N3): an agent's hand is a decision, and its name is not empty.
        "chain_mediation_hands_agent_is_a_decision: CHECK (((agent IS NULL) OR (kind = 'decision'::text)))",
        "chain_mediation_hands_agent_not_blank: CHECK (((agent IS NULL) OR (btrim(agent) <> ''::text)))",
        "chain_mediation_hands_datum_matches_kind: CHECK ((((kind = 'hold'::text) AND (until IS NOT NULL) AND (verdict_id IS NULL)) OR ((kind = 'decision'::text) AND (verdict_id IS NOT NULL) AND (until IS NULL))))",
        "chain_mediation_hands_kind_check: CHECK ((kind = ANY (ARRAY['hold'::text, 'decision'::text])))",
        // R2b (0071): whose hand — a person's seat and person, or an agent's name, never both and never neither.
        "chain_mediation_hands_whose: CHECK ((((seat_id IS NOT NULL) AND (user_id IS NOT NULL) AND (agent IS NULL)) OR ((seat_id IS NULL) AND (user_id IS NULL) AND (agent IS NOT NULL))))",
      ]);
    });
  });

  /**
   * SPEC-0005 W4 — AN ASSET'S DUTIES POLICY (migration 0064; rulings 6.1, 6.3).
   *
   * Asked of the catalogue, never attempted (rule 3). The app holds SELECT and
   * INSERT and nothing else — the policy page records the next version, and no
   * version is ever revised (I-16); the chain role holds NOTHING: the gateway
   * reads no table of the desk's. Forced under RLS with the house's tenant
   * policy (the census pins it), its asset same-tenant (the edge census pins
   * it). The CHECKs in full: the one key's two words, and a version from 1.
   * The version's uniqueness pinned beside them — the referee when two people
   * record at once (`recordPolicy` reads it by name).
   */
  describe("W4 (0064): asset_policies — the app SELECT and INSERT, the chain role nothing, RLS forced", () => {
    const POLICIES = "asset_policies";

    it("the grant matrix on the policies, both roles", async () => {
      const { rows } = await owner.query<{ grantee: string; privs: string }>(
        `select grantee, string_agg(privilege_type, ',' order by privilege_type) as privs
           from information_schema.role_table_grants
          where table_schema = 'public' and table_name = $1 and grantee in ('fiamora_app', 'fiamora_chain')
          group by grantee
          order by grantee`,
        [POLICIES],
      );
      expect(rows).toEqual([{ grantee: "fiamora_app", privs: "INSERT,SELECT" }]);
    });

    it("exists, under RLS enabled AND forced — the owner's bypass closed", async () => {
      const { rows } = await owner.query<{ relname: string; enabled: boolean; forced: boolean }>(
        `select relname, relrowsecurity as enabled, relforcerowsecurity as forced
           from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and relname = $1`,
        [POLICIES],
      );
      expect(rows).toEqual([{ relname: POLICIES, enabled: true, forced: true }]);
    });

    it("pins every CHECK on the policies, in full — the one key's two words, a version from 1 — and the version's key", async () => {
      const { rows } = await owner.query<{ def: string }>(
        `select con.conname || ': ' || pg_get_constraintdef(con.oid) as def
           from pg_constraint con join pg_class c on c.oid = con.conrelid
          where con.contype in ('c', 'u') and c.relnamespace = 'public'::regnamespace and c.relname = $1
          order by 1`,
        [POLICIES],
      );
      expect(rows.map((r) => r.def)).toEqual([
        "asset_policies_duties_check: CHECK ((duties = ANY (ARRAY['permit'::text, 'forbid'::text])))",
        // R2a (0070): THE SECOND KEY — four settings; grounds from the closed list, under grounds and agent and nothing
        // else; a threshold and a sample exactly when their grounds are ticked, above zero and two or more.
        "asset_policies_referral_check: CHECK ((referral = ANY (ARRAY['every'::text, 'offering'::text, 'grounds'::text, 'agent'::text])))",
        "asset_policies_referral_grounds_known: CHECK ((referral_grounds <@ ARRAY['first-time'::text, 'threshold'::text, 'sample'::text, 'exception'::text]))",
        "asset_policies_referral_grounds_with_setting: CHECK (((referral = ANY (ARRAY['grounds'::text, 'agent'::text])) = (cardinality(referral_grounds) > 0)))",
        "asset_policies_referral_sample_with_ground: CHECK (((('sample'::text = ANY (referral_grounds)) = (referral_sample IS NOT NULL)) AND ((referral_sample IS NULL) OR (referral_sample >= 2))))",
        "asset_policies_referral_threshold_with_ground: CHECK (((('threshold'::text = ANY (referral_grounds)) = (referral_threshold IS NOT NULL)) AND ((referral_threshold IS NULL) OR (referral_threshold > 0))))",
        "asset_policies_version_key: UNIQUE (tenant_id, asset_id, version)",
        "asset_policies_version_positive: CHECK ((version >= 1))",
      ]);
    });
  });

  /**
   * SPEC-0005 R1a — THE PLATFORM SEAT (migration 0065; addendum 1, A, H).
   *
   * Asked of the catalogue, never attempted (rule 3): the app holds SELECT and
   * INSERT on the table and UPDATE of the revocation's three columns alone, so
   * a seat's person, its granter and its reason are never rewritten; no
   * DELETE; the chain role NOTHING. Forced under RLS; its four policies pinned
   * in the catalogue's pin below and judged by the widening guard.
   *
   * THE CONSOLE PREDICATE IS A FUNCTION (the Builder's departure, proven in
   * 0065's comment): `platform_seat_held()`, SECURITY DEFINER, because a policy
   * on `platform_seats` that reads `platform_seats` recurses and Postgres
   * refuses it. SPEC-0001 named the three costs of a definer when it declined
   * one for 0005 — it bypasses RLS by construction, its search_path must be
   * pinned, it needs its own audit story. This describe is that story: the
   * owner bypasses row security (or the function would answer false for
   * everyone), the path is empty, the body is pinned whole, and EXECUTE is the
   * app's alone — not PUBLIC's, not the chain role's.
   */
  describe("R1a (0065): platform_seats — the app SELECT and INSERT, UPDATE of the revocation alone, the chain role nothing, RLS forced; the console predicate pinned", () => {
    const TABLE = "platform_seats";
    /** Every column, by its name, in the census's order. */
    const COLUMNS = ["granted_at", "granted_by", "id", "note", "revoke_note", "revoked_at", "revoked_by", "user_id"] as const;
    /** What a revocation writes after the row's birth — the app's UPDATE, column by column. */
    const REVOCATION: readonly string[] = ["revoke_note", "revoked_at", "revoked_by"];

    it("the grant matrix on platform_seats, both roles — SELECT and INSERT on the table, to the app alone", async () => {
      const { rows } = await owner.query<{ table_name: string; grantee: string; privs: string }>(
        `select table_name, grantee, string_agg(privilege_type, ',' order by privilege_type) as privs
           from information_schema.role_table_grants
          where table_schema = 'public' and table_name = $1 and grantee in ('fiamora_app', 'fiamora_chain')
          group by table_name, grantee
          order by table_name, grantee`,
        [TABLE],
      );
      expect(rows).toEqual([{ table_name: TABLE, grantee: "fiamora_app", privs: "INSERT,SELECT" }]);
    });

    it("the column census — every column, each role's privileges, asserted whole: UPDATE on the revocation's three, and on nothing else", async () => {
      const { rows } = await owner.query<{ column_name: string; grantee: string; privs: string }>(
        `select column_name, grantee, string_agg(privilege_type, ',' order by privilege_type) as privs
           from information_schema.column_privileges
          where table_schema = 'public' and table_name = $1 and grantee in ('fiamora_app', 'fiamora_chain')
          group by column_name, grantee
          order by column_name collate "C", grantee`,
        [TABLE],
      );
      expect(rows).toEqual(
        COLUMNS.map((column_name) => ({
          column_name,
          grantee: "fiamora_app",
          privs: REVOCATION.includes(column_name) ? "INSERT,SELECT,UPDATE" : "INSERT,SELECT",
        })),
      );
      // ASKED, NEVER ATTEMPTED (rule 3): the person, the granter and the reason are never rewritten; no row is deleted.
      const { rows: asked } = await owner.query(
        `select has_column_privilege('fiamora_app', 'public.platform_seats', 'user_id', 'UPDATE') as user_id,
                has_column_privilege('fiamora_app', 'public.platform_seats', 'granted_by', 'UPDATE') as granted_by,
                has_column_privilege('fiamora_app', 'public.platform_seats', 'note', 'UPDATE') as note,
                has_column_privilege('fiamora_app', 'public.platform_seats', 'revoked_at', 'UPDATE') as revoked_at,
                has_table_privilege('fiamora_app', 'public.platform_seats', 'DELETE') as delete,
                has_table_privilege('fiamora_chain', 'public.platform_seats', 'SELECT') as chain`,
      );
      expect(asked).toEqual([{ user_id: false, granted_by: false, note: false, revoked_at: true, delete: false, chain: false }]);
    });

    it("exists, under RLS enabled AND forced — the owner's bypass closed", async () => {
      const { rows } = await owner.query<{ relname: string; enabled: boolean; forced: boolean }>(
        `select relname, relrowsecurity as enabled, relforcerowsecurity as forced
           from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and relname = $1`,
        [TABLE],
      );
      expect(rows).toEqual([{ relname: TABLE, enabled: true, forced: true }]);
    });

    it("pins every CHECK on platform_seats, in full — a note never blank, a revocation whole or absent — and ONE LIVE seat per person", async () => {
      const { rows } = await owner.query<{ def: string }>(
        `select con.conname || ': ' || pg_get_constraintdef(con.oid) as def
           from pg_constraint con join pg_class c on c.oid = con.conrelid
          where con.contype in ('c', 'u') and c.relnamespace = 'public'::regnamespace and c.relname = $1
          union all
         select indexdef from pg_indexes where schemaname = 'public' and tablename = $1 and indexname <> $1 || '_pkey'
          order by 1`,
        [TABLE],
      );
      expect(rows.map((r) => r.def)).toEqual([
        "CREATE UNIQUE INDEX platform_seats_live_key ON public.platform_seats USING btree (user_id) WHERE (revoked_at IS NULL)",
        "platform_seats_note_present: CHECK ((btrim(note) <> ''::text))",
        "platform_seats_revocation_whole: CHECK ((((revoked_at IS NULL) = (revoked_by IS NULL)) AND ((revoked_at IS NULL) = (revoke_note IS NULL))))",
      ]);
    });

    it("pins the console predicate — SECURITY DEFINER, STABLE, an empty search_path, its body whole, its owner past row security, EXECUTE to the app alone", async () => {
      const { rows } = await owner.query(
        `select p.prosecdef as definer, p.provolatile as volatility, p.proconfig as config,
                pg_get_function_arguments(p.oid) as args, pg_get_function_result(p.oid) as result,
                regexp_replace(p.prosrc, '\\s+', ' ', 'g') as body,
                (r.rolsuper or r.rolbypassrls) as owner_bypasses_rls,
                has_function_privilege('fiamora_app', p.oid, 'EXECUTE') as app,
                has_function_privilege('fiamora_chain', p.oid, 'EXECUTE') as chain,
                exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0) as public
           from pg_proc p join pg_roles r on r.oid = p.proowner
          where p.pronamespace = 'public'::regnamespace and p.proname = 'platform_seat_held'`,
      );
      expect(rows).toEqual([
        {
          definer: true,
          volatility: "s",
          config: ['search_path=""'],
          args: "",
          result: "boolean",
          body:
            // The cast's type qualified too (the review pass): an empty path still searches pg_temp first for a type.
            " SELECT EXISTS ( SELECT 1 FROM public.platform_seats s WHERE s.user_id = nullif(pg_catalog.current_setting('app.user_id', true), '')::pg_catalog.uuid AND s.revoked_at IS NULL ) ",
          owner_bypasses_rls: true,
          app: true,
          chain: false,
          public: false,
        },
      ]);
    });

    it("every console read is FOR SELECT, TO the app alone, and asks the one predicate — events' narrowed to TenantCreated, and no other table's", async () => {
      const { rows } = await owner.query<{ tbl: string; cmd: string; roles: string; using_expr: string; check_expr: string }>(
        `select c.relname as tbl, p.polcmd::text as cmd,
                coalesce((select string_agg(r.rolname, ',' order by r.rolname) from pg_roles r where r.oid = any(p.polroles)), 'PUBLIC') as roles,
                regexp_replace(coalesce(pg_get_expr(p.polqual, p.polrelid), ''), '\\s+', ' ', 'g') as using_expr,
                coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '') as check_expr
           from pg_policy p join pg_class c on c.oid = p.polrelid
          where c.relnamespace = 'public'::regnamespace and p.polname = c.relname || '_platform_seat_read'
          order by c.relname`,
      );
      const read = (tbl: string, usingExpr = "( SELECT platform_seat_held() AS platform_seat_held)") => ({ tbl, cmd: "r", roles: "fiamora_app", using_expr: usingExpr, check_expr: "" });
      expect(rows).toEqual([
        read("assets"),
        // R1c (0066): custody's three, the hands and the issuers' names — the console's five new reads.
        read("chain_asset_seats"),
        read("chain_assets"),
        read("chain_investor_accounts"),
        read("chain_issuer_accounts"),
        // CHAIN CHORE 5 (0069): the acts on stopped jobs — so a retired or retried job reads by its act.
        read("chain_job_acts"),
        read("chain_jobs"),
        read("chain_mediation_hands"),
        // CONSOLE CHORE 1, ADDENDUM 3, D (0067): the settlements — so a settlement's row names its asset.
        read("chain_settlements"),
        read("events", "((type = 'TenantCreated'::text) AND ( SELECT platform_seat_held() AS platform_seat_held))"),
        read("legal_entities"),
        read("marketplaces"),
        read("memberships"),
        read("seats"),
        read("tenants"),
      ]);
    });
  });

  describe("R1c (0066): operator_invitations — the app SELECT and INSERT, UPDATE of its life alone, the chain role nothing, RLS forced; the door's function pinned", () => {
    const TABLE = "operator_invitations";
    /** Every column, by its name, in the census's order (collate "C"). */
    const COLUMNS = [
      "accepted_at",
      "accepted_by",
      "accepted_tenant_id",
      "expires_at",
      "id",
      "invited_at",
      "invited_by",
      "name",
      "note",
      "owner_email",
      "slug",
      "state",
      "token_hash",
      "withdraw_note",
      "withdrawn_at",
      "withdrawn_by",
    ] as const;
    /** What a row's life writes after its birth — acceptance and withdrawal — the app's UPDATE, column by column. */
    const LIFE: readonly string[] = ["accepted_at", "accepted_by", "accepted_tenant_id", "state", "withdraw_note", "withdrawn_at", "withdrawn_by"];

    it("the grant matrix on operator_invitations, both roles — SELECT and INSERT on the table, to the app alone", async () => {
      const { rows } = await owner.query<{ table_name: string; grantee: string; privs: string }>(
        `select table_name, grantee, string_agg(privilege_type, ',' order by privilege_type) as privs
           from information_schema.role_table_grants
          where table_schema = 'public' and table_name = $1 and grantee in ('fiamora_app', 'fiamora_chain')
          group by table_name, grantee
          order by table_name, grantee`,
        [TABLE],
      );
      expect(rows).toEqual([{ table_name: TABLE, grantee: "fiamora_app", privs: "INSERT,SELECT" }]);
    });

    it("the column census — every column, each role's privileges, asserted whole: UPDATE on the life's seven, and on nothing else", async () => {
      const { rows } = await owner.query<{ column_name: string; grantee: string; privs: string }>(
        `select column_name, grantee, string_agg(privilege_type, ',' order by privilege_type) as privs
           from information_schema.column_privileges
          where table_schema = 'public' and table_name = $1 and grantee in ('fiamora_app', 'fiamora_chain')
          group by column_name, grantee
          order by column_name collate "C", grantee`,
        [TABLE],
      );
      expect(rows).toEqual(
        COLUMNS.map((column_name) => ({
          column_name,
          grantee: "fiamora_app",
          privs: LIFE.includes(column_name) ? "INSERT,SELECT,UPDATE" : "INSERT,SELECT",
        })),
      );
      // ASKED, NEVER ATTEMPTED (rule 3): the name, the slug, the address and the token's hash are never rewritten.
      const { rows: asked } = await owner.query(
        `select has_column_privilege('fiamora_app', 'public.operator_invitations', 'slug', 'UPDATE') as slug,
                has_column_privilege('fiamora_app', 'public.operator_invitations', 'owner_email', 'UPDATE') as owner_email,
                has_column_privilege('fiamora_app', 'public.operator_invitations', 'token_hash', 'UPDATE') as token_hash,
                has_column_privilege('fiamora_app', 'public.operator_invitations', 'invited_by', 'UPDATE') as invited_by,
                has_column_privilege('fiamora_app', 'public.operator_invitations', 'state', 'UPDATE') as state,
                has_table_privilege('fiamora_app', 'public.operator_invitations', 'DELETE') as delete,
                has_table_privilege('fiamora_chain', 'public.operator_invitations', 'SELECT') as chain`,
      );
      expect(asked).toEqual([{ slug: false, owner_email: false, token_hash: false, invited_by: false, state: true, delete: false, chain: false }]);
    });

    it("exists, under RLS enabled AND forced — the owner's bypass closed", async () => {
      const { rows } = await owner.query<{ relname: string; enabled: boolean; forced: boolean }>(
        `select relname, relrowsecurity as enabled, relforcerowsecurity as forced
           from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and relname = $1`,
        [TABLE],
      );
      expect(rows).toEqual([{ relname: TABLE, enabled: true, forced: true }]);
    });

    it("pins every CHECK and index on operator_invitations, in full — ONE PENDING invitation per slug, the token's hash unique", async () => {
      const { rows } = await owner.query<{ def: string }>(
        `select con.conname || ': ' || pg_get_constraintdef(con.oid) as def
           from pg_constraint con join pg_class c on c.oid = con.conrelid
          where con.contype in ('c', 'u') and c.relnamespace = 'public'::regnamespace and c.relname = $1
          union all
         select indexdef from pg_indexes where schemaname = 'public' and tablename = $1 and indexname <> $1 || '_pkey'
          order by 1`,
        [TABLE],
      );
      expect(rows.map((r) => r.def)).toEqual([
        "CREATE UNIQUE INDEX operator_invitations_one_pending ON public.operator_invitations USING btree (slug) WHERE (state = 'pending'::text)",
        "CREATE UNIQUE INDEX operator_invitations_token_hash_unique ON public.operator_invitations USING btree (token_hash)",
        "operator_invitations_accepted_shape: CHECK (((state = 'accepted'::text) = ((accepted_at IS NOT NULL) AND (accepted_by IS NOT NULL) AND (accepted_tenant_id IS NOT NULL))))",
        "operator_invitations_name_present: CHECK ((btrim(name) <> ''::text))",
        "operator_invitations_owner_email_lower: CHECK ((owner_email = lower(owner_email)))",
        "operator_invitations_state_check: CHECK ((state = ANY (ARRAY['pending'::text, 'accepted'::text, 'withdrawn'::text])))",
        "operator_invitations_token_hash_unique: UNIQUE (token_hash)",
        "operator_invitations_token_shape: CHECK ((token_hash ~ '^[0-9a-f]{64}$'::text))",
        "operator_invitations_withdrawn_shape: CHECK (((state = 'withdrawn'::text) = ((withdrawn_at IS NOT NULL) AND (withdrawn_by IS NOT NULL) AND (withdraw_note IS NOT NULL) AND (btrim(withdraw_note) <> ''::text))))",
      ]);
    });

    it("pins the invitation door — SECURITY DEFINER, STABLE, an empty search_path, its body whole, its owner past row security, EXECUTE to the app alone", async () => {
      const { rows } = await owner.query(
        `select p.prosecdef as definer, p.provolatile as volatility, p.proconfig as config,
                pg_get_function_arguments(p.oid) as args, pg_get_function_result(p.oid) as result,
                regexp_replace(p.prosrc, '\\s+', ' ', 'g') as body,
                (r.rolsuper or r.rolbypassrls) as owner_bypasses_rls,
                has_function_privilege('fiamora_app', p.oid, 'EXECUTE') as app,
                has_function_privilege('fiamora_chain', p.oid, 'EXECUTE') as chain,
                exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0) as public
           from pg_proc p join pg_roles r on r.oid = p.proowner
          where p.pronamespace = 'public'::regnamespace and p.proname = 'operator_invitation_admits'`,
      );
      expect(rows).toEqual([
        {
          definer: true,
          volatility: "s",
          config: ['search_path=""'],
          args: "p_slug text",
          result: "boolean",
          body:
            // THE ID AND THE HASH (the R1c reading, F4): the id names the invitation, the hash proves the transaction
            // holds its token — an id read off the console opens nothing. AND THE ISSUER'S LIVE SEAT (addendum 1, C): a
            // revoked person's outstanding links die with the seat.
            " SELECT EXISTS ( SELECT 1 FROM public.operator_invitations i WHERE i.id = nullif(pg_catalog.current_setting('app.operator_invitation', true), '')::pg_catalog.uuid AND i.token_hash = nullif(pg_catalog.current_setting('app.invitation_token_hash', true), '') AND i.slug = p_slug AND i.state = 'pending' AND i.expires_at > pg_catalog.now() AND EXISTS ( SELECT 1 FROM public.platform_seats s WHERE s.user_id = i.invited_by AND s.revoked_at IS NULL ) ) ",
          owner_bypasses_rls: true,
          app: true,
          chain: false,
          public: false,
        },
      ]);
    });

    it("pins the redeem's question before the door (addendum 1, C) — the issuer's live seat, keyed by the token's hash alone, in the door's shape", async () => {
      const { rows } = await owner.query(
        `select p.prosecdef as definer, p.provolatile as volatility, p.proconfig as config,
                pg_get_function_arguments(p.oid) as args, pg_get_function_result(p.oid) as result,
                regexp_replace(p.prosrc, '\\s+', ' ', 'g') as body,
                (r.rolsuper or r.rolbypassrls) as owner_bypasses_rls,
                has_function_privilege('fiamora_app', p.oid, 'EXECUTE') as app,
                has_function_privilege('fiamora_chain', p.oid, 'EXECUTE') as chain,
                exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0) as public
           from pg_proc p join pg_roles r on r.oid = p.proowner
          where p.pronamespace = 'public'::regnamespace and p.proname = 'operator_invitation_issuer_seated'`,
      );
      expect(rows).toEqual([
        {
          definer: true,
          volatility: "s",
          config: ['search_path=""'],
          args: "",
          result: "boolean",
          // THE ONE INVITATION THE TRANSACTION HOLDS THE TOKEN OF — nothing about any other, or about any person.
          body: " SELECT EXISTS ( SELECT 1 FROM public.operator_invitations i JOIN public.platform_seats s ON s.user_id = i.invited_by AND s.revoked_at IS NULL WHERE i.token_hash = nullif(pg_catalog.current_setting('app.invitation_token_hash', true), '') ) ",
          owner_bypasses_rls: true,
          app: true,
          chain: false,
          public: false,
        },
      ]);
    });
  });

  /**
   * P-3 AT THE DATABASE (SPEC-0005 R1c, 0066; the founder's ruling 2 of 5
   * November): `tenants` refuses an INSERT by the app unless one of two doors
   * is open in that transaction — a live platform seat acting, or a pending,
   * unexpired operator invitation being redeemed, named by its id AND its
   * token's hash, for that very slug. There is no third.
   *
   * ATTEMPTED, because the refusal IS the assertion (rule 10) — and so inside
   * one transaction that always rolls back: the people, the seats and the
   * invitations are planted as the owner, the owner steps down into
   * `fiamora_app` (`set local role`, the seats test's `asRole`), and each
   * attempt runs under its own savepoint, rolled back whichever way it went.
   * `app.tenant_id` is the new row's own id in every attempt but one, so
   * 0001's permissive `tenants_self_isolation` is satisfied and ONLY the new
   * policy decides; the one without it proves the restrictive policy narrows
   * and never widens. The last test asserts nothing was left behind.
   */
  describe("R1c (0066): tenants_made_from_the_console — the seat door and the invitation door, and no third", () => {
    const P = {
      staff: "0066d001-0000-4000-8000-000000000001",
      revoked: "0066d001-0000-4000-8000-000000000002",
      nobody: "0066d001-0000-4000-8000-000000000003",
      /** The pending invitation's owner, by its address — the one person its redeem may name as accepter. */
      owner: "0066d001-0000-4000-8000-000000000004",
    };
    const ACCEPTED_TENANT = "0066d002-0000-4000-8000-000000000001";
    const INV = {
      pending: { id: "0066d003-0000-4000-8000-000000000001", slug: "r1c-door-pending", hash: "a".repeat(64) },
      accepted: { id: "0066d003-0000-4000-8000-000000000002", slug: "r1c-door-accepted", hash: "b".repeat(64) },
      withdrawn: { id: "0066d003-0000-4000-8000-000000000003", slug: "r1c-door-withdrawn", hash: "c".repeat(64) },
      expired: { id: "0066d003-0000-4000-8000-000000000004", slug: "r1c-door-expired", hash: "d".repeat(64) },
      // PENDING AND UNEXPIRED, its issuer's seat revoked (addendum 1, C) — every other clause of the door true.
      revokedIssuer: { id: "0066d003-0000-4000-8000-000000000005", slug: "r1c-door-revoked-issuer", hash: "e".repeat(64) },
    };
    type Door = { tenant?: boolean; userId?: string; invitationId?: string; tokenHash?: string };
    type Attempt = (door: Door, slug: string) => Promise<string>;
    /** The redeem's UPDATE, attempted: a pending invitation marked accepted, naming `acceptedBy` and the bound tenant. */
    type Accept = (door: Door, invitationId: string, acceptedBy: string) => Promise<string>;

    /** The world planted as the owner, then every attempt as the app — one transaction, rolled back in `finally`. */
    async function doors(body: (attempt: Attempt, accept: Accept) => Promise<void>): Promise<void> {
      await rolledBack(async (tx) => {
        await tx.query(
          `insert into users (id, email) values ($1, 'r1c-door-staff@example.invalid'), ($2, 'r1c-door-revoked@example.invalid'), ($3, 'r1c-door-nobody@example.invalid'),
                                                ($4, 'r1c-door-owner@example.invalid')`,
          [P.staff, P.revoked, P.nobody, P.owner],
        );
        await tx.query(`insert into platform_seats (user_id, note) values ($1, 'the door test''s live seat')`, [P.staff]);
        await tx.query(
          `insert into platform_seats (user_id, note, revoked_at, revoked_by, revoke_note) values ($1, 'the door test''s revoked seat', now(), $2, 'revoked for the decoy')`,
          [P.revoked, P.staff],
        );
        await tx.query(`insert into tenants (id, name, slug) values ($1, 'R1c Door Accepted Ltd', 'r1c-door-accepted-made')`, [ACCEPTED_TENANT]);
        const plant = `insert into operator_invitations (id, name, slug, owner_email, token_hash, expires_at, state, invited_by,
                         accepted_at, accepted_by, accepted_tenant_id, withdrawn_at, withdrawn_by, withdraw_note)
                       values ($1, $2, $3, 'r1c-door-owner@example.invalid', $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`;
        const days = (n: number) => new Date(Date.now() + n * 86_400_000);
        await tx.query(plant, [INV.pending.id, "R1c Door Pending Ltd", INV.pending.slug, INV.pending.hash, days(7), "pending", P.staff, null, null, null, null, null, null]);
        await tx.query(plant, [INV.accepted.id, "R1c Door Accepted Ltd", INV.accepted.slug, INV.accepted.hash, days(7), "accepted", P.staff, new Date(), P.nobody, ACCEPTED_TENANT, null, null, null]);
        await tx.query(plant, [INV.withdrawn.id, "R1c Door Withdrawn Ltd", INV.withdrawn.slug, INV.withdrawn.hash, days(7), "withdrawn", P.staff, null, null, null, new Date(), P.staff, "withdrawn for the decoy"]);
        await tx.query(plant, [INV.expired.id, "R1c Door Expired Ltd", INV.expired.slug, INV.expired.hash, days(-1), "pending", P.staff, null, null, null, null, null, null]);
        await tx.query(plant, [INV.revokedIssuer.id, "R1c Door Revoked Issuer Ltd", INV.revokedIssuer.slug, INV.revokedIssuer.hash, days(7), "pending", P.revoked, null, null, null, null, null, null]);
        await tx.query("set local role fiamora_app");

        let n = 0;
        const attempt: Attempt = async (door, slug) => {
          const id = `0066d0ff-0000-4000-8000-${String(++n).padStart(12, "0")}`;
          await tx.query("savepoint door");
          try {
            await tx.query(
              `select set_config('app.tenant_id', $1, true), set_config('app.user_id', $2, true),
                      set_config('app.operator_invitation', $3, true), set_config('app.invitation_token_hash', $4, true)`,
              [door.tenant === false ? "" : id, door.userId ?? "", door.invitationId ?? "", door.tokenHash ?? ""],
            );
            await tx.query(`insert into tenants (id, name, slug) values ($1, $2, $2)`, [id, slug]);
            return "admitted";
          } catch (cause) {
            const code = (cause as { code?: string }).code;
            return code === "42501" ? "refused" : `error ${code}: ${(cause as Error).message}`;
          } finally {
            await tx.query("rollback to savepoint door");
          }
        };
        const accept: Accept = async (door, invitationId, acceptedBy) => {
          await tx.query("savepoint door");
          try {
            await tx.query(
              `select set_config('app.tenant_id', $1, true), set_config('app.user_id', $2, true),
                      set_config('app.operator_invitation', $3, true), set_config('app.invitation_token_hash', $4, true)`,
              [ACCEPTED_TENANT, door.userId ?? "", door.invitationId ?? "", door.tokenHash ?? ""],
            );
            const { rowCount } = await tx.query(
              `update operator_invitations set state = 'accepted', accepted_at = now(), accepted_by = $2, accepted_tenant_id = $3 where id = $1`,
              [invitationId, acceptedBy, ACCEPTED_TENANT],
            );
            return rowCount === 1 ? "admitted" : "untouched";
          } catch (cause) {
            const code = (cause as { code?: string }).code;
            return code === "42501" ? "refused" : `error ${code}: ${(cause as Error).message}`;
          } finally {
            await tx.query("rollback to savepoint door");
          }
        };
        await body(attempt, accept);
      });
    }

    it("REFUSES the app with no door open — no seat and no invitation, the tenant's own id bound", async () => {
      await doors(async (attempt) => {
        expect(await attempt({}, "r1c-door-none"), "no door").toBe("refused");
        expect(await attempt({ userId: P.nobody }, "r1c-door-nobody"), "a person with no seat").toBe("refused");
      });
    });

    it("the SEAT door: ADMITS a live platform seat, REFUSES a revoked one", async () => {
      await doors(async (attempt) => {
        expect(await attempt({ userId: P.staff }, "r1c-door-seated"), "a live seat").toBe("admitted");
        expect(await attempt({ userId: P.revoked }, "r1c-door-revoked"), "a revoked seat").toBe("refused");
      });
    });

    it("the INVITATION door: ADMITS a pending invitation for its own slug, named by its id AND its token's hash", async () => {
      await doors(async (attempt) => {
        expect(await attempt({ invitationId: INV.pending.id, tokenHash: INV.pending.hash }, INV.pending.slug)).toBe("admitted");
      });
    });

    it("the INVITATION door REFUSES another slug, the id without its hash, the hash without its id, and an accepted, withdrawn or expired invitation", async () => {
      await doors(async (attempt) => {
        const pending = { invitationId: INV.pending.id, tokenHash: INV.pending.hash };
        expect(await attempt(pending, "r1c-door-another-slug"), "another slug").toBe("refused");
        expect(await attempt({ invitationId: INV.pending.id }, INV.pending.slug), "the id alone (F4)").toBe("refused");
        expect(await attempt({ invitationId: INV.pending.id, tokenHash: INV.accepted.hash }, INV.pending.slug), "the id with another's hash").toBe("refused");
        expect(await attempt({ tokenHash: INV.pending.hash }, INV.pending.slug), "the hash alone").toBe("refused");
        for (const state of ["accepted", "withdrawn", "expired"] as const) {
          const invitation = INV[state];
          expect(await attempt({ invitationId: invitation.id, tokenHash: invitation.hash }, invitation.slug), state).toBe("refused");
        }
      });
    });

    it("the INVITATION door REFUSES a pending, unexpired invitation whose issuer's seat is revoked — the link dies with the seat (addendum 1, C)", async () => {
      await doors(async (attempt) => {
        expect(
          await attempt({ invitationId: INV.revokedIssuer.id, tokenHash: INV.revokedIssuer.hash }, INV.revokedIssuer.slug),
          "its id, its hash, its slug, pending and unexpired — and its issuer unseated",
        ).toBe("refused");
      });
    });

    it("THE REDEEM'S WRITE CARRIES ITS OWN DOOR (the review pass): the seat door cannot mark a pending invitation accepted; the invitation door can, as its owner — and never naming another accepter", async () => {
      await doors(async (_attempt, accept) => {
        // A LIVE SEAT WITH A TENANT BOUND — the seat door's transaction: the withdraw's USING admits the pending row, and a
        // redeem WITH CHECK that asked only for the accepted shape would have admitted the write. It asks the door too.
        expect(await accept({ userId: P.staff }, INV.pending.id, P.owner), "the seat door, no token").toBe("refused");
        const door = { invitationId: INV.pending.id, tokenHash: INV.pending.hash };
        expect(await accept(door, INV.pending.id, P.nobody), "the invitation door, another accepter").toBe("refused");
        expect(await accept({ tokenHash: INV.pending.hash }, INV.pending.id, P.owner), "the hash without the id").toBe("refused");
        expect(await accept(door, INV.pending.id, P.owner), "the invitation door, its owner").toBe("admitted");
      });
    });

    it("NARROWS, NEVER WIDENS — a live seat with no tenant bound is still refused by 0001's own WITH CHECK", async () => {
      await doors(async (attempt) => {
        expect(await attempt({ tenant: false, userId: P.staff }, "r1c-door-unbound")).toBe("refused");
      });
    });

    it("leaves NOTHING behind — the rule-10 assertion, not a hope", async () => {
      const { rows } = await owner.query(
        `select (select count(*) from tenants where slug like 'r1c-door-%' or id::text like '0066d0%')::int as tenants,
                (select count(*) from operator_invitations where id::text like '0066d0%' or slug like 'r1c-door-%')::int as invitations,
                (select count(*) from platform_seats where user_id::text like '0066d0%')::int as seats,
                (select count(*) from users where email like 'r1c-door-%@example.invalid')::int as users`,
      );
      expect(rows).toEqual([{ tenants: 0, invitations: 0, seats: 0, users: 0 }]);
    });
  });

  /**
   * SPEC-0005 W2 — THE AUDITOR'S TWO TABLES (migration 0059): decoy (a).
   *
   * Asked of the catalogue, never attempted (rule 3): the app holds SELECT and
   * INSERT and nothing else; the chain role holds NOTHING. Each is forced under
   * RLS with the house's tenant policy (the census below pins it), and each
   * carries a trigger that refuses an UPDATE for EVERY role, the owner
   * included — nobody edits an attestation or an auditor's row, ever. DELETE is
   * the grant's alone (W2 addendum 1, ruling 1): refused to the app, and the
   * owner's kept, because a sweep that resets a world is not an edit of history.
   */
  describe("W2 (0059): exceptions and attestations — the app SELECT and INSERT alone, the chain role nothing, RLS forced, never updated", () => {
    const AUDITOR = ["attestations", "exceptions"] as const;

    it("the grant matrix on the auditor's tables, both roles", async () => {
      const { rows } = await owner.query<{ table_name: string; grantee: string; privs: string }>(
        `select table_name, grantee, string_agg(privilege_type, ',' order by privilege_type) as privs
           from information_schema.role_table_grants
          where table_schema = 'public' and table_name = any($1::text[]) and grantee in ('fiamora_app', 'fiamora_chain')
          group by table_name, grantee
          order by table_name, grantee`,
        [[...AUDITOR]],
      );
      expect(rows).toEqual(AUDITOR.map((table_name) => ({ table_name, grantee: "fiamora_app", privs: "INSERT,SELECT" })));
    });

    it("each exists, under RLS enabled AND forced — the owner's bypass closed", async () => {
      const { rows } = await owner.query<{ relname: string; enabled: boolean; forced: boolean }>(
        `select relname, relrowsecurity as enabled, relforcerowsecurity as forced
           from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and relname = any($1::text[])
          order by relname`,
        [[...AUDITOR]],
      );
      expect(rows).toEqual(AUDITOR.map((relname) => ({ relname, enabled: true, forced: true })));
    });

    it("pins every CHECK on the auditor's tables, in full — the finding's key a SHAPE (ruling 2)", async () => {
      const { rows } = await owner.query<{ def: string }>(
        `select c.relname || '.' || con.conname || ': ' || pg_get_constraintdef(con.oid) as def
           from pg_constraint con join pg_class c on c.oid = con.conrelid
          where con.contype = 'c' and c.relnamespace = 'public'::regnamespace and c.relname = any($1::text[])
          order by 1`,
        [[...AUDITOR]],
      );
      expect(rows.map((r) => r.def)).toEqual([
        "attestations.attestations_finding_present: CHECK ((btrim(finding) <> ''::text))",
        "attestations.attestations_period_order: CHECK ((period_from <= period_to))",
        "attestations.attestations_sha256_shape: CHECK ((document_sha256 ~ '^[0-9a-f]{64}$'::text))",
        "exceptions.exceptions_finding_key: CHECK (((kind = 'finding'::text) = (key ~~ 'finding:%'::text)))",
        "exceptions.exceptions_kind_check: CHECK ((kind = ANY (ARRAY['supply'::text, 'coverage'::text, 'revert'::text, 'evidence'::text, 'event'::text, 'finding'::text])))",
        "exceptions.exceptions_note_present: CHECK ((btrim(note) <> ''::text))",
        "exceptions.exceptions_one_subject: CHECK ((NOT ((settlement_id IS NOT NULL) AND (account_key IS NOT NULL))))",
        "exceptions.exceptions_status_check: CHECK ((status = ANY (ARRAY['open'::text, 'explained'::text, 'closed'::text])))",
      ]);
    });

    /**
     * THE TRIGGERS, IN FULL, read from the catalogue: one per table, BEFORE
     * UPDATE, for every row — and no DELETE among them (ruling 1). The census a
     * dropped trigger fails beside the owner's refused UPDATE below.
     */
    it("pins the triggers on the auditor's tables: UPDATE refused, DELETE left to the grant", async () => {
      const { rows } = await owner.query<{ def: string }>(
        `select pg_get_triggerdef(t.oid) as def
           from pg_trigger t join pg_class c on c.oid = t.tgrelid
          where not t.tgisinternal and c.relnamespace = 'public'::regnamespace and c.relname = any($1::text[])
          order by 1`,
        [[...AUDITOR]],
      );
      expect(rows.map((r) => r.def)).toEqual([
        "CREATE TRIGGER attestations_never_changed BEFORE UPDATE ON public.attestations FOR EACH ROW EXECUTE FUNCTION attestations_are_never_changed()",
        "CREATE TRIGGER exceptions_never_changed BEFORE UPDATE ON public.exceptions FOR EACH ROW EXECUTE FUNCTION exceptions_are_never_changed()",
      ]);
    });
  });

  /**
   * SPEC-0005 W2 — THE SCHEMA SAYS WHAT AN AUDITOR'S ROW IS. Constraint proofs,
   * so the attempt is made — inside a transaction that always rolls back (rule
   * 10), and the last proof re-runs them all and counts what is left: zero.
   * The owner's UPDATE is refused by the trigger (ruling 1), the owner's DELETE
   * is NOT (a sweep resets a world; the grant keeps the app out), and every
   * CHECK and key refuses its own case, whoever writes the row.
   */
  describe("W2 (0059): an auditor's row and an attestation — never updated by anyone, each CHECK and key its own refusal", () => {
    const one = (result: { rows: unknown[] }) => (result.rows[0] as { id: string }).id;

    /** An asset, its auditor seated, another person beside — and a second tenant's asset. */
    async function seedAudit(client: PoolClient, tag: string) {
      const base = await seedOffering(client, `w2-${tag}`);
      const seatId = one(
        await client.query(`insert into seats (tenant_id, asset_id, user_id, role, granted_by) values ($1, $2, $3, 'auditor', $3) returning id`, [
          base.tenantId, base.assetId, base.userId,
        ]),
      );
      const otherId = one(await client.query(`insert into users (email) values ($1) returning id`, [`w2-${tag}-other@example.invalid`]));
      const otherSeatId = one(
        await client.query(`insert into seats (tenant_id, asset_id, user_id, role, granted_by) values ($1, $2, $3, 'auditor', $4) returning id`, [
          base.tenantId, base.assetId, otherId, base.userId,
        ]),
      );
      const elsewhere = await seedOffering(client, `w2-${tag}-elsewhere`);
      return { ...base, seatId, otherId, otherSeatId, foreignAssetId: elsewhere.assetId };
    }

    type Audit = Awaited<ReturnType<typeof seedAudit>>;
    const anException = (client: PoolClient, f: Audit, over: Record<string, unknown> = {}) => {
      const row = {
        tenant_id: f.tenantId, asset_id: f.assetId, key: "supply:readback-missing", kind: "supply", settlement_id: null, account_key: null,
        status: "explained", note: "read back since — the figures agree", seat_id: f.seatId, user_id: f.userId, ...over,
      };
      const cols = Object.keys(row);
      return client.query(
        `insert into exceptions (${cols.join(", ")}) values (${cols.map((_, i) => `$${i + 1}`).join(", ")}) returning id`,
        Object.values(row),
      );
    };
    const anAttestation = (client: PoolClient, f: Audit, over: Record<string, unknown> = {}) => {
      const row = {
        tenant_id: f.tenantId, asset_id: f.assetId, block: "8000400", period_from: "2026-10-01", period_to: "2026-10-07",
        finding: "no findings", results: "{}", exceptions: "[]", document: "# Attestation", document_sha256: "a".repeat(64),
        seat_id: f.seatId, user_id: f.userId, ...over,
      };
      const cols = Object.keys(row);
      return client.query(
        `insert into attestations (${cols.join(", ")}) values (${cols.map((_, i) => `$${i + 1}`).join(", ")}) returning id`,
        Object.values(row),
      );
    };

    it("ADMITS the honest rows — an explained exception, a finding by its own key, an attestation", async () => {
      await rolledBack(async (client) => {
        const f = await seedAudit(client, "honest");
        await expect(anException(client, f)).resolves.toBeDefined();
        await expect(anException(client, f, { key: "finding:any-shape", kind: "finding", status: "open", note: "screen the next one" })).resolves.toBeDefined();
        await expect(anAttestation(client, f)).resolves.toBeDefined();
      });
    });

    it("REFUSES an UPDATE of either, AS THE OWNER — the trigger, not the grant (ruling 1)", async () => {
      await rolledBack(async (client) => {
        const f = await seedAudit(client, "update");
        const exceptionId = one(await anException(client, f));
        await client.query("savepoint s");
        await expect(client.query(`update exceptions set status = 'closed' where id = $1`, [exceptionId])).rejects.toThrow(/never changed/);
        await client.query("rollback to savepoint s");
        const attestationId = one(await anAttestation(client, f));
        await expect(client.query(`update attestations set finding = 'edited' where id = $1`, [attestationId])).rejects.toThrow(/never/);
      });
    });

    it("KEEPS the owner's DELETE — a sweep resets a world; the app's is refused by the grant alone (ruling 1)", async () => {
      await rolledBack(async (client) => {
        const f = await seedAudit(client, "delete");
        const exceptionId = one(await anException(client, f));
        const attestationId = one(await anAttestation(client, f));
        expect((await client.query(`delete from exceptions where id = $1`, [exceptionId])).rowCount).toBe(1);
        expect((await client.query(`delete from attestations where id = $1`, [attestationId])).rowCount).toBe(1);
      });
      const { rows } = await owner.query<{ table: string; del: boolean }>(
        `select t as table, has_table_privilege('fiamora_app', t, 'DELETE') as del from unnest(array['exceptions', 'attestations']) as t order by t`,
      );
      expect(rows).toEqual([{ table: "attestations", del: false }, { table: "exceptions", del: false }]);
    });

    for (const [name, over, pattern] of [
      ["a kind outside the six", { kind: "rumour" }, /exceptions_kind_check/],
      ["a status outside the three", { status: "resolved" }, /exceptions_status_check/],
      ["a blank note — every row says why", { note: "  " }, /exceptions_note_present/],
      ["a finding whose key is not a finding's", { kind: "finding", key: "coverage:x", status: "open" }, /exceptions_finding_key/],
      ["a finding's key on another kind", { kind: "coverage", key: "finding:x" }, /exceptions_finding_key/],
      ["two subjects at once", { settlement_id: "00000000-0000-4000-8000-000000000001", account_key: "0xabc" }, /exceptions_one_subject/],
    ] as const) {
      it(`REFUSES an exception row with ${name}`, async () => {
        await rolledBack(async (client) => {
          const f = await seedAudit(client, `x-${name.length}`);
          await expect(anException(client, f, over)).rejects.toThrow(pattern);
        });
      });
    }

    for (const [name, over, pattern] of [
      ["a period running backwards", { period_from: "2026-10-07", period_to: "2026-10-01" }, /attestations_period_order/],
      ["a blank finding — \"no findings\" is one; silence is not", { finding: " " }, /attestations_finding_present/],
      ["a sum that is not a sum", { document_sha256: "A".repeat(64) }, /attestations_sha256_shape/],
    ] as const) {
      it(`REFUSES an attestation with ${name}`, async () => {
        await rolledBack(async (client) => {
          const f = await seedAudit(client, `a-${name.length}`);
          await expect(anAttestation(client, f, over)).rejects.toThrow(pattern);
        });
      });
    }

    it("REFUSES a row naming another person's seat, or another tenant's asset — the person rides the seat's key", async () => {
      await rolledBack(async (client) => {
        const f = await seedAudit(client, "keys");
        await client.query("savepoint s");
        await expect(anException(client, f, { seat_id: f.otherSeatId })).rejects.toThrow(/exceptions_tenant_seat_fk/);
        await client.query("rollback to savepoint s");
        await expect(anAttestation(client, f, { seat_id: f.otherSeatId })).rejects.toThrow(/attestations_tenant_seat_fk/);
        await client.query("rollback to savepoint s");
        await expect(anException(client, f, { asset_id: f.foreignAssetId })).rejects.toThrow(/exceptions_tenant_asset_fk/);
        await client.query("rollback to savepoint s");
        await expect(anAttestation(client, f, { asset_id: f.foreignAssetId })).rejects.toThrow(/attestations_tenant_asset_fk/);
      });
    });

    it("leaves NOTHING behind — the rule-10 assertion, not a hope", async () => {
      const { rows } = await owner.query<{ n: number }>(
        `select (select count(*) from exceptions where note = 'read back since — the figures agree' or note = 'screen the next one')::int
              + (select count(*) from attestations where document = '# Attestation')::int as n`,
      );
      expect(rows[0]?.n).toBe(0);
    });
  });

  /**
   * SPEC-0005 W1, ADDENDUM 3 #9 — THE SCHEMA BINDS A DECISION'S DIRECTION AND
   * ITS PERSON. Constraint proofs, so the attempt is made — inside a
   * transaction that always rolls back (rule 10), and the last proof re-runs
   * them all and counts what is left: zero. A decision claiming affirm against
   * a refusing verdict, a decision whose act and letter disagree, and a hold or
   * a decision naming another person's seat are refused by the keys and the
   * CHECK themselves, whoever writes them — the owner included.
   */
  describe("W1 (0058, addendum 3 #9): a decision's letter is its verdict's, and a seat on a row is that row's person's", () => {
    const one = (result: { rows: unknown[] }) => (result.rows[0] as { id: string }).id;

    /** A platform settlement on an asset, a mediator seated on it, another person beside, and a refusing DECIDE verdict. */
    async function seedDesk(client: PoolClient, tag: string) {
      const base = await seedOffering(client, `w1-${tag}`);
      const offeringId = one(
        await client.query(
          `insert into offerings (tenant_id, marketplace_id, asset_id, name, tokens_offered, price_per_token_minor, currency, status)
           values ($1, $2, $3, $4, 1000, 100, 'GBP', 'draft') returning id`,
          [base.tenantId, base.marketplaceId, base.assetId, `w1-${tag}`],
        ),
      );
      const participationId = one(
        await client.query(
          `insert into participations (tenant_id, marketplace_id, user_id, invitation_id) values ($1, $2, $3, $4) returning id`,
          [base.tenantId, base.marketplaceId, base.userId, base.invitationId],
        ),
      );
      const orderId = one(
        await client.query(
          `insert into orders (tenant_id, offering_id, participation_id, tokens, price_per_token_minor, currency, client_ref)
           values ($1, $2, $3, 1, 100, 'GBP', $4) returning id`,
          [base.tenantId, offeringId, participationId, `w1-${tag}`],
        ),
      );
      const chainAssetId = one(
        await client.query(
          `insert into chain_assets (tenant_id, asset_id, code, supply, burst_state) values ($1, $2, $3, 1000, 'complete') returning id`,
          [base.tenantId, base.assetId, `ZZW1${tag.slice(0, 6).toUpperCase()}`],
        ),
      );
      const settlementId = one(
        await client.query(
          `insert into chain_settlements (tenant_id, origin, order_id, chain_asset_id) values ($1, 'platform', $2, $3) returning id`,
          [base.tenantId, orderId, chainAssetId],
        ),
      );
      const mediator = one(await client.query(`insert into users (email) values ($1) returning id`, [`w1-${tag}-mediator@example.invalid`]));
      const other = one(await client.query(`insert into users (email) values ($1) returning id`, [`w1-${tag}-other@example.invalid`]));
      const seatId = one(
        await client.query(
          `insert into seats (tenant_id, asset_id, user_id, role, granted_by) values ($1, $2, $3, 'mediator', $3) returning id`,
          [base.tenantId, base.assetId, mediator],
        ),
      );
      const refusing = one(
        await client.query(
          `insert into verdicts (tenant_id, subject_id, action, allowed, reasons, ruleset_version, context)
           values ($1, $2, 'DECIDE_SETTLEMENT', false, '["DECISION_OTHER"]'::jsonb, 'w1.1', '{}'::jsonb) returning id`,
          [base.tenantId, base.userId],
        ),
      );
      return { tenantId: base.tenantId, settlementId, mediator, other, seatId, refusing };
    }
    type Desk = Awaited<ReturnType<typeof seedDesk>>;
    const decide = (client: PoolClient, f: Desk, act: "affirm" | "refuse", verdictAllowed: boolean, userId: string) =>
      client.query(
        `insert into decisions (tenant_id, settlement_id, verdict_id, verdict_allowed, author_kind, seat_id, user_id, act, reason_code)
         values ($1, $2, $3, $4, 'person', $5, $6, $7, 'DECISION_OTHER')`,
        [f.tenantId, f.settlementId, f.refusing, verdictAllowed, f.seatId, userId, act],
      );
    /** A rule engine's refusal, naming the seat and the person given — R2's kind, written here only to prove the keys. */
    const byTheEngine = (client: PoolClient, f: Desk, seatId: string | null, userId: string | null) =>
      client.query(
        `insert into decisions (tenant_id, settlement_id, verdict_id, verdict_allowed, author_kind, seat_id, user_id, act, reason_code)
         values ($1, $2, $3, false, 'rule_engine', $4, $5, 'refuse', 'DECISION_OTHER')`,
        [f.tenantId, f.settlementId, f.refusing, seatId, userId],
      );

    it("REFUSES an author that is no person naming a seat without its person — MATCH SIMPLE would skip the seat key, so the CHECK holds the line (addendum 4, #1)", async () => {
      await rolledBack(async (client) => {
        const f = await seedDesk(client, "engine-seat-no-person");
        await expect(byTheEngine(client, f, f.seatId, null)).rejects.toThrow(/decisions_seat_with_its_person/);
      });
      // A SEAT THAT IS NOBODY'S, not merely another tenant's: the key would skip it too.
      await rolledBack(async (client) => {
        const f = await seedDesk(client, "engine-seat-nowhere");
        await expect(byTheEngine(client, f, "00000000-0000-4000-8000-0000000000aa", null)).rejects.toThrow(/decisions_seat_with_its_person/);
      });
    });
    const hold = (client: PoolClient, f: Desk, userId: string) =>
      client.query(
        `insert into holds (tenant_id, settlement_id, seat_id, user_id, reason_code, expires_at)
         values ($1, $2, $3, $4, 'HOLD_OTHER', now() + interval '1 hour')`,
        [f.tenantId, f.settlementId, f.seatId, userId],
      );

    it("REFUSES a decision claiming affirm against a refusing verdict — the verdict's own letter, by ruling 26's three-column key", async () => {
      await rolledBack(async (client) => {
        const f = await seedDesk(client, "affirm-on-refusal");
        await expect(decide(client, f, "affirm", true, f.mediator)).rejects.toThrow(/decisions_tenant_verdict_fk/);
      });
    });

    it("REFUSES a decision whose act and claimed letter disagree — the CHECK", async () => {
      await rolledBack(async (client) => {
        const f = await seedDesk(client, "act-against-letter");
        await expect(decide(client, f, "affirm", false, f.mediator)).rejects.toThrow(/decisions_act_matches_verdict/);
      });
    });

    it("REFUSES a hold, and a decision, naming another person's seat — the person rides the seat's key", async () => {
      await rolledBack(async (client) => {
        const f = await seedDesk(client, "hold-other-seat");
        await expect(hold(client, f, f.other)).rejects.toThrow(/holds_tenant_seat_fk/);
      });
      await rolledBack(async (client) => {
        const f = await seedDesk(client, "decide-other-seat");
        await expect(decide(client, f, "refuse", false, f.other)).rejects.toThrow(/decisions_tenant_seat_fk/);
      });
    });

    it("ADMITS the honest rows — a refusal on its refusing verdict, a hold under the person's own seat — so the keys refuse what they name and no more", async () => {
      await rolledBack(async (client) => {
        const f = await seedDesk(client, "honest");
        await expect(decide(client, f, "refuse", false, f.mediator)).resolves.toBeDefined();
        await expect(hold(client, f, f.mediator)).resolves.toBeDefined();
      });
      // AN AUTHOR THAT IS NO PERSON NAMES NEITHER (addendum 4, #1) — admitted, until R2 rules its shape.
      await rolledBack(async (client) => {
        const f = await seedDesk(client, "honest-engine");
        await expect(byTheEngine(client, f, null, null)).resolves.toBeDefined();
      });
    });

    /**
     * SPEC-0005 R2b (0071) — THE AGENT'S SHAPE, BY EXAMPLE: an agent names itself and holds no seat, on its decision's
     * row and on its hand. Each CHECK by a row that violates it, the honest row beside it admitted (rule 20: the pair
     * that diverges most — the same insert, one column apart).
     */
    const byTheAgent = (client: PoolClient, f: Desk, cols: { agent: string | null; seatId: string | null; userId: string | null; kind?: string }) =>
      client.query(
        `insert into decisions (tenant_id, settlement_id, verdict_id, verdict_allowed, author_kind, seat_id, user_id, agent, act, reason_code)
         values ($1, $2, $3, false, $4, $5, $6, $7, 'refuse', 'DECISION_RULES_REFUSED')`,
        [f.tenantId, f.settlementId, f.refusing, cols.kind ?? "agent", cols.seatId, cols.userId, cols.agent],
      );
    const handOf = (client: PoolClient, f: Desk, cols: { agent: string | null; seatId: string | null; userId: string | null }) =>
      client.query(
        `insert into chain_mediation_hands (tenant_id, settlement_id, kind, verdict_id, seat_id, user_id, agent)
         values ($1, $2, 'decision', $3, $4, $5, $6)`,
        [f.tenantId, f.settlementId, f.refusing, cols.seatId, cols.userId, cols.agent],
      );
    const AGENT = "rules-mirror v1";

    it("R2b (0071): REFUSES an agent's decision naming a seat and its person — an agent holds no seat", async () => {
      await rolledBack(async (client) => {
        const f = await seedDesk(client, "agent-seated");
        await expect(byTheAgent(client, f, { agent: AGENT, seatId: f.seatId, userId: f.mediator })).rejects.toThrow(/decisions_agent_holds_no_seat/);
      });
    });

    it("R2b (0071): REFUSES an agent's decision that names no agent, and a person's that names one — the agent names itself", async () => {
      await rolledBack(async (client) => {
        const f = await seedDesk(client, "agent-nameless");
        await expect(byTheAgent(client, f, { agent: null, seatId: null, userId: null })).rejects.toThrow(/decisions_agent_names_itself/);
      });
      await rolledBack(async (client) => {
        const f = await seedDesk(client, "person-with-agent");
        await expect(byTheAgent(client, f, { kind: "person", agent: AGENT, seatId: f.seatId, userId: f.mediator })).rejects.toThrow(
          /decisions_agent_names_itself/,
        );
      });
    });

    it("R2b (0071): REFUSES an agent's hand with a seat, a hand naming nobody, an agent's hand naming a person — whose hand", async () => {
      await rolledBack(async (client) => {
        const f = await seedDesk(client, "hand-agent-seated");
        await expect(handOf(client, f, { agent: AGENT, seatId: f.seatId, userId: f.mediator })).rejects.toThrow(/chain_mediation_hands_whose/);
      });
      await rolledBack(async (client) => {
        const f = await seedDesk(client, "hand-nobody");
        await expect(handOf(client, f, { agent: null, seatId: null, userId: null })).rejects.toThrow(/chain_mediation_hands_whose/);
      });
      await rolledBack(async (client) => {
        const f = await seedDesk(client, "hand-agent-person");
        await expect(handOf(client, f, { agent: AGENT, seatId: null, userId: f.mediator })).rejects.toThrow(/chain_mediation_hands_whose/);
      });
      // A SEAT WITHOUT ITS PERSON, no agent: MATCH SIMPLE would skip the seat key, so the CHECK holds the line.
      await rolledBack(async (client) => {
        const f = await seedDesk(client, "hand-seat-only");
        await expect(handOf(client, f, { agent: null, seatId: f.seatId, userId: null })).rejects.toThrow(/chain_mediation_hands_whose/);
      });
    });

    /**
     * R2b's ADDENDUM 3, C (the review's N3) — TWO CHECKS MORE, each by a row that violates it and nothing else: an
     * agent's hand is a decision (a hold of the agent's, honest in every other column); an agent's name is not empty,
     * on its decision and on its hand (whitespace, which `agent is not null` and *whose hand* both admit).
     */
    it("R2b (0071, addendum 3): REFUSES an agent's hold — an agent's hand is a decision", async () => {
      await rolledBack(async (client) => {
        const f = await seedDesk(client, "hand-agent-hold");
        await expect(
          client.query(
            `insert into chain_mediation_hands (tenant_id, settlement_id, kind, until, agent) values ($1, $2, 'hold', now() + interval '1 hour', $3)`,
            [f.tenantId, f.settlementId, AGENT],
          ),
        ).rejects.toThrow(/chain_mediation_hands_agent_is_a_decision/);
      });
    });

    it("R2b (0071, addendum 3): REFUSES a blank name — on an agent's decision and on an agent's hand", async () => {
      await rolledBack(async (client) => {
        const f = await seedDesk(client, "agent-blank");
        await expect(byTheAgent(client, f, { agent: "  ", seatId: null, userId: null })).rejects.toThrow(/decisions_agent_not_blank/);
      });
      await rolledBack(async (client) => {
        const f = await seedDesk(client, "hand-agent-blank");
        await expect(handOf(client, f, { agent: "", seatId: null, userId: null })).rejects.toThrow(/chain_mediation_hands_agent_not_blank/);
      });
    });

    it("R2b (0071): ADMITS the honest agent — its decision and its hand naming it and no seat — and a person's hand as before", async () => {
      await rolledBack(async (client) => {
        const f = await seedDesk(client, "agent-honest");
        await expect(byTheAgent(client, f, { agent: AGENT, seatId: null, userId: null })).resolves.toBeDefined();
        await expect(handOf(client, f, { agent: AGENT, seatId: null, userId: null })).resolves.toBeDefined();
      });
      await rolledBack(async (client) => {
        const f = await seedDesk(client, "hand-person-honest");
        await expect(handOf(client, f, { agent: null, seatId: f.seatId, userId: f.mediator })).resolves.toBeDefined();
      });
    });

    it("leaves NOTHING behind — the rule-10 assertion, not a hope", async () => {
      // COUNTED BY THIS DESCRIBE'S OWN MARKS, never database-wide: other files
      // write decisions and holds in parallel, and a global count would read
      // their rows as this file's leak.
      await rolledBack(async (client) => {
        const f = await seedDesk(client, "sweep");
        await decide(client, f, "affirm", true, f.mediator).catch(() => {});
      });
      await rolledBack(async (client) => {
        const f = await seedDesk(client, "sweep-hold");
        await hold(client, f, f.other).catch(() => {});
      });
      // R2b: AN HONEST AGENT'S DECISION AND HAND, WRITTEN — the rows that would stay if the rollback did not hold.
      await rolledBack(async (client) => {
        const f = await seedDesk(client, "sweep-agent");
        await byTheAgent(client, f, { agent: AGENT, seatId: null, userId: null });
        await handOf(client, f, { agent: AGENT, seatId: null, userId: null });
      });
      const { rows } = await owner.query<{ tenants: number; decisions: number; holds: number; hands: number; users: number }>(
        `select (select count(*) from tenants where slug like 'a8-w1-%')::int as tenants,
                (select count(*) from decisions d join tenants t on t.id = d.tenant_id where t.slug like 'a8-w1-%')::int as decisions,
                (select count(*) from holds h join tenants t on t.id = h.tenant_id where t.slug like 'a8-w1-%')::int as holds,
                (select count(*) from chain_mediation_hands m join tenants t on t.id = m.tenant_id where t.slug like 'a8-w1-%')::int as hands,
                (select count(*) from users where email like 'w1-%@example.invalid' or email like 'a8-w1-%@example.invalid')::int as users`,
      );
      expect(rows).toEqual([{ tenants: 0, decisions: 0, holds: 0, hands: 0, users: 0 }]);
    });
  });

  /**
   * SPEC-0005 W3 — SEAT INVITATIONS (migration 0060): decoy (c).
   *
   * Asked of the catalogue, never attempted (rule 3): the app holds SELECT and
   * INSERT on the table, and UPDATE of the columns a row's life writes —
   * acceptance and withdrawal — and of nothing else, so an address or a
   * token's hash is never rewritten; no DELETE; the chain role NOTHING.
   * `role_table_grants` cannot see a column's grant (the Builder's reading of
   * the brief, item 5), so a COLUMN CENSUS from `column_privileges` stands
   * beside it, asserted whole: a table-wide UPDATE slipped in would show on
   * every column. Forced under RLS with the house's tenant policy and 0016's
   * token read, both pinned by the census below; its parents same-tenant,
   * pinned by the edge census. And R-25: `memberships.role` gains its CHECK.
   *
   * The attempts — a fourth membership word, a second pending invitation —
   * run inside transactions that always roll back (rule 10), and the last
   * test counts what they left: nothing.
   */
  describe("W3 (0060): seat_invitations — the app SELECT and INSERT, UPDATE of its life's columns alone, the chain role nothing; memberships' CHECK", () => {
    const TABLE = "seat_invitations";
    /** Every column, by its name. */
    const COLUMNS = [
      "accepted_at", "accepted_by", "asset_id", "email", "expires_at", "id", "invited_at", "invited_by", "role", "seat_id", "state",
      "tenant_id", "token_hash", "withdrawn_at", "withdrawn_by", "withdrawn_reason",
    ] as const;
    /** What a row's life writes after its birth: acceptance, withdrawal — the app's UPDATE, column by column. */
    const LIFE: readonly string[] = ["accepted_at", "accepted_by", "seat_id", "state", "withdrawn_at", "withdrawn_by", "withdrawn_reason"];

    it("the grant matrix on seat_invitations, both roles — SELECT and INSERT on the table, to the app alone", async () => {
      const { rows } = await owner.query<{ table_name: string; grantee: string; privs: string }>(
        `select table_name, grantee, string_agg(privilege_type, ',' order by privilege_type) as privs
           from information_schema.role_table_grants
          where table_schema = 'public' and table_name = $1 and grantee in ('fiamora_app', 'fiamora_chain')
          group by table_name, grantee
          order by table_name, grantee`,
        [TABLE],
      );
      expect(rows).toEqual([{ table_name: TABLE, grantee: "fiamora_app", privs: "INSERT,SELECT" }]);
    });

    it("the column census — every column, each role's privileges, asserted whole: UPDATE on the life's seven, and on nothing else", async () => {
      const { rows } = await owner.query<{ column_name: string; grantee: string; privs: string }>(
        `select column_name, grantee, string_agg(privilege_type, ',' order by privilege_type) as privs
           from information_schema.column_privileges
          where table_schema = 'public' and table_name = $1 and grantee in ('fiamora_app', 'fiamora_chain')
          group by column_name, grantee
          order by column_name collate "C", grantee`,
        [TABLE],
      );
      expect(rows).toEqual(
        COLUMNS.map((column_name) => ({
          column_name,
          grantee: "fiamora_app",
          privs: LIFE.includes(column_name) ? "INSERT,SELECT,UPDATE" : "INSERT,SELECT",
        })),
      );
      // ASKED, NEVER ATTEMPTED (rule 3): an address and a token's hash are never rewritten; no row is deleted; the chain reads nothing.
      const { rows: asked } = await owner.query(
        `select has_column_privilege('fiamora_app', 'public.seat_invitations', 'email', 'UPDATE') as email,
                has_column_privilege('fiamora_app', 'public.seat_invitations', 'token_hash', 'UPDATE') as token_hash,
                has_column_privilege('fiamora_app', 'public.seat_invitations', 'state', 'UPDATE') as state,
                has_table_privilege('fiamora_app', 'public.seat_invitations', 'DELETE') as delete,
                has_table_privilege('fiamora_chain', 'public.seat_invitations', 'SELECT') as chain`,
      );
      expect(asked).toEqual([{ email: false, token_hash: false, state: true, delete: false, chain: false }]);
    });

    it("exists, under RLS enabled AND forced — the owner's bypass closed", async () => {
      const { rows } = await owner.query<{ relname: string; enabled: boolean; forced: boolean }>(
        `select relname, relrowsecurity as enabled, relforcerowsecurity as forced
           from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and relname = $1`,
        [TABLE],
      );
      expect(rows).toEqual([{ relname: TABLE, enabled: true, forced: true }]);
    });

    it("pins every CHECK on seat_invitations, and memberships' new one, in full — R-25 closed", async () => {
      const { rows } = await owner.query<{ def: string }>(
        `select c.relname || '.' || con.conname || ': ' || pg_get_constraintdef(con.oid) as def
           from pg_constraint con join pg_class c on c.oid = con.conrelid
          where con.contype = 'c' and c.relnamespace = 'public'::regnamespace and c.relname in ('seat_invitations', 'memberships')
          order by 1`,
      );
      expect(rows.map((r) => r.def)).toEqual([
        "memberships.memberships_role_check: CHECK ((role = ANY (ARRAY['owner'::text, 'admin'::text, 'member'::text])))",
        "seat_invitations.seat_invitations_accepted_shape: CHECK (((state = 'accepted'::text) = ((accepted_at IS NOT NULL) AND (seat_id IS NOT NULL) AND (accepted_by IS NOT NULL))))",
        "seat_invitations.seat_invitations_email_lower: CHECK ((email = lower(email)))",
        "seat_invitations.seat_invitations_role_check: CHECK ((role = ANY (ARRAY['issuer'::text, 'mediator'::text, 'auditor'::text])))",
        "seat_invitations.seat_invitations_state_check: CHECK ((state = ANY (ARRAY['pending'::text, 'accepted'::text, 'withdrawn'::text])))",
        "seat_invitations.seat_invitations_token_shape: CHECK ((token_hash ~ '^[0-9a-f]{64}$'::text))",
        "seat_invitations.seat_invitations_withdrawn_shape: CHECK (((state = 'withdrawn'::text) = ((withdrawn_at IS NOT NULL) AND (withdrawn_by IS NOT NULL) AND (withdrawn_reason IS NOT NULL) AND (btrim(withdrawn_reason) <> ''::text))))",
      ]);
    });

    it("pins its indexes — ONE PENDING invitation per address, role and asset, partial on pending; the token's hash unique", async () => {
      const { rows } = await owner.query<{ indexdef: string }>(
        `select indexdef from pg_indexes where schemaname = 'public' and tablename = $1 order by indexname collate "C"`,
        [TABLE],
      );
      expect(rows.map((r) => r.indexdef)).toEqual([
        "CREATE UNIQUE INDEX seat_invitations_one_pending ON public.seat_invitations USING btree (tenant_id, asset_id, role, email) WHERE (state = 'pending'::text)",
        "CREATE UNIQUE INDEX seat_invitations_pkey ON public.seat_invitations USING btree (id)",
        "CREATE INDEX seat_invitations_tenant_idx ON public.seat_invitations USING btree (tenant_id)",
        "CREATE UNIQUE INDEX seat_invitations_token_hash_unique ON public.seat_invitations USING btree (token_hash)",
      ]);
    });

    /** A pending invitation on the seeded asset, for `email` as `role`, its token's hash the hex of `n`. */
    const invite = (client: PoolClient, f: { tenantId: string; assetId: string; userId: string }, email: string, n: string, state = "pending") =>
      client.query(
        `insert into seat_invitations (tenant_id, asset_id, role, email, token_hash, expires_at, state, invited_by,
                                       withdrawn_by, withdrawn_at, withdrawn_reason)
         values ($1, $2, 'auditor', $3, $4, now() + interval '7 days', $5, $6, $7, $8, $9)`,
        [
          f.tenantId, f.assetId, email, n.repeat(64), state, f.userId,
          state === "withdrawn" ? f.userId : null, state === "withdrawn" ? new Date() : null, state === "withdrawn" ? "reissued" : null,
        ],
      );

    it("REFUSES a fourth membership word — memberships_role_check — and admits the three", async () => {
      await rolledBack(async (client) => {
        const f = await seed(client, "w3-role");
        await expect(
          client.query(`insert into memberships (tenant_id, user_id, role) values ($1, $2, 'superuser')`, [f.tenantId, f.userId]),
        ).rejects.toThrow(/memberships_role_check/);
      });
      for (const role of ["owner", "admin", "member"]) {
        await rolledBack(async (client) => {
          const f = await seed(client, `w3-role-${role}`);
          await expect(
            client.query(`insert into memberships (tenant_id, user_id, role) values ($1, $2, $3)`, [f.tenantId, f.userId, role]),
          ).resolves.toBeDefined();
        });
      }
    });

    it("REFUSES a second PENDING invitation for one address, role and asset — and admits one beside a withdrawn row", async () => {
      await rolledBack(async (client) => {
        const f = await seedOffering(client, "w3-pending");
        await invite(client, f, "nina@w3-pending.invalid", "a");
        await expect(invite(client, f, "nina@w3-pending.invalid", "b")).rejects.toThrow(/seat_invitations_one_pending/);
      });
      await rolledBack(async (client) => {
        const f = await seedOffering(client, "w3-reissued");
        await invite(client, f, "nina@w3-reissued.invalid", "a", "withdrawn");
        await expect(invite(client, f, "nina@w3-reissued.invalid", "b")).resolves.toBeDefined();
      });
    });

    it("leaves NOTHING behind — the rule-10 assertion, not a hope", async () => {
      const { rows } = await owner.query(
        `select (select count(*) from tenants where slug like 'a8-w3-%')::int as tenants,
                (select count(*) from users where email like 'a8-w3-%@example.invalid')::int as users,
                (select count(*) from seat_invitations where email like '%@w3-pending.invalid' or email like '%@w3-reissued.invalid')::int as invitations`,
      );
      expect(rows).toEqual([{ tenants: 0, users: 0, invitations: 0 }]);
    });
  });

  /**
   * R-31 — RULESETS, A SHELF AND NOT A BIN (gate chore 3, migration 0061).
   *
   * Asked of the catalogue, never attempted (rule 3): the app holds SELECT and
   * INSERT on the table and UPDATE of `status` alone — archive and unarchive
   * are the only acts that change a version after its birth, and they set its
   * status and nothing else (`setRulesetStatus`); a label is written once, at
   * compile (addendum 1, A4). So a version's number, its definition and its
   * label are never rewritten, and no version is deleted: an offering pins it
   * and a verdict cites it. The chain role holds NOTHING. W3's shape for
   * `seat_invitations`, not the append-only family's, which has room for no
   * UPDATE at all: `role_table_grants` cannot see a column's grant, so the
   * column census stands beside it, asserted whole — a table-wide UPDATE
   * slipped back in would show on every column.
   */
  describe("R-31 (0061): rulesets — the app SELECT and INSERT, UPDATE of status alone, no DELETE; the chain role nothing", () => {
    const TABLE = "rulesets";
    /** Every column, by its name, in the census's order. */
    const COLUMNS = ["created_at", "definition", "id", "label", "status", "tenant_id", "version"] as const;

    it("the grant matrix on rulesets, both roles — SELECT and INSERT on the table, to the app alone", async () => {
      const { rows } = await owner.query<{ table_name: string; grantee: string; privs: string }>(
        `select table_name, grantee, string_agg(privilege_type, ',' order by privilege_type) as privs
           from information_schema.role_table_grants
          where table_schema = 'public' and table_name = $1 and grantee in ('fiamora_app', 'fiamora_chain')
          group by table_name, grantee
          order by table_name, grantee`,
        [TABLE],
      );
      expect(rows).toEqual([{ table_name: TABLE, grantee: "fiamora_app", privs: "INSERT,SELECT" }]);
    });

    it("the column census — every column, each role's privileges, asserted whole: UPDATE on status, and on nothing else", async () => {
      const { rows } = await owner.query<{ column_name: string; grantee: string; privs: string }>(
        `select column_name, grantee, string_agg(privilege_type, ',' order by privilege_type) as privs
           from information_schema.column_privileges
          where table_schema = 'public' and table_name = $1 and grantee in ('fiamora_app', 'fiamora_chain')
          group by column_name, grantee
          order by column_name collate "C", grantee`,
        [TABLE],
      );
      expect(rows).toEqual(
        COLUMNS.map((column_name) => ({
          column_name,
          grantee: "fiamora_app",
          privs: column_name === "status" ? "INSERT,SELECT,UPDATE" : "INSERT,SELECT",
        })),
      );
      // ASKED, NEVER ATTEMPTED (rule 3): a version's number, definition and label never rewritten; no version deleted; the chain reads nothing.
      const { rows: asked } = await owner.query(
        `select has_column_privilege('fiamora_app', 'public.rulesets', 'version', 'UPDATE') as version,
                has_column_privilege('fiamora_app', 'public.rulesets', 'definition', 'UPDATE') as definition,
                has_column_privilege('fiamora_app', 'public.rulesets', 'label', 'UPDATE') as label,
                has_column_privilege('fiamora_app', 'public.rulesets', 'status', 'UPDATE') as status,
                has_table_privilege('fiamora_app', 'public.rulesets', 'DELETE') as delete,
                has_table_privilege('fiamora_chain', 'public.rulesets', 'SELECT') as chain`,
      );
      expect(asked).toEqual([{ version: false, definition: false, label: false, status: true, delete: false, chain: false }]);
    });
  });

  describe("chain chore 5 (0068, 0069): the acts on stopped jobs — two definer doors, a key on the worker's table, and still no UPDATE on it for the app", () => {
    /** The catalogue's row for one door, as `platform_seat_held()` and `operator_invitation_admits` are read above. */
    const door = async (name: string) =>
      (
        await owner.query(
          `select p.prosecdef as definer, p.provolatile as volatility, p.proconfig as config,
                  pg_get_function_arguments(p.oid) as args, pg_get_function_result(p.oid) as result,
                  regexp_replace(p.prosrc, '\\s+', ' ', 'g') as body,
                  (r.rolsuper or r.rolbypassrls) as owner_bypasses_rls,
                  has_function_privilege('fiamora_app', p.oid, 'EXECUTE') as app,
                  has_function_privilege('fiamora_chain', p.oid, 'EXECUTE') as chain,
                  exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0) as public
             from pg_proc p join pg_roles r on r.oid = p.proowner
            where p.pronamespace = 'public'::regnamespace and p.proname = $1`,
          [name],
        )
      ).rows;
    /** The checks both doors make, in their order — the seat, the actor, the floor, STOPPED, no act — as one text. */
    const GATES =
      "IF NOT public.platform_seat_held() THEN RAISE EXCEPTION 'no_seat'; END IF; v_actor := nullif(pg_catalog.current_setting('app.user_id', true), '')::pg_catalog.uuid; IF v_actor IS NULL THEN RAISE EXCEPTION 'no_actor'; END IF; IF pg_catalog.length(pg_catalog.btrim(coalesce(p_reason, ''))) < 10 THEN RAISE EXCEPTION 'reason'; END IF; SELECT * INTO v_job FROM public.chain_jobs j WHERE j.id = p_job FOR UPDATE; IF NOT FOUND OR v_job.state <> 'failed' OR v_job.next_attempt_at IS NOT NULL OR v_job.kind = 'mediate' THEN RAISE EXCEPTION 'not_stopped'; END IF; IF EXISTS (SELECT 1 FROM public.chain_job_acts a WHERE a.tenant_id = v_job.tenant_id AND a.job_id = v_job.id) THEN RAISE EXCEPTION 'already_acted'; END IF;";
    const SHAPE = { definer: true, volatility: "v", config: ['search_path=""'], args: "p_job uuid, p_reason text", owner_bypasses_rls: true, app: true, chain: false, public: false };

    it("pins the retry door — SECURITY DEFINER, VOLATILE, an empty search_path, its body whole, its owner past row security, EXECUTE to the app alone", async () => {
      expect(await door("platform_retry_job")).toEqual([
        {
          ...SHAPE,
          result: "uuid",
          body:
            // THE COPY IS A NEW ROW (the order's stop 2): the columns a raise sets, queued, every count at its default —
            // and only where no live row of the same work stands (addendum 1, C: `superseded`) — a row failing WITH a
            // retry scheduled among the live, since `requeue-due` brings it back (the review before the PR). Every type
            // qualified, `pg_catalog.uuid`, for 0065's reason: a bare name meets the session's `pg_temp` first.
            ` DECLARE v_actor pg_catalog.uuid; v_job public.chain_jobs%ROWTYPE; v_new pg_catalog.uuid; BEGIN ${GATES} IF EXISTS (SELECT 1 FROM public.chain_jobs j WHERE j.kind = v_job.kind AND j.domain_ref = v_job.domain_ref AND (j.state <> 'failed' OR j.next_attempt_at IS NOT NULL)) THEN RAISE EXCEPTION 'superseded'; END IF; INSERT INTO public.chain_jobs (tenant_id, kind, domain_ref, params, settlement_id, state) VALUES (v_job.tenant_id, v_job.kind, v_job.domain_ref, v_job.params, v_job.settlement_id, 'queued') RETURNING id INTO v_new; INSERT INTO public.chain_job_acts (tenant_id, job_id, act, retried_as, by_user_id, reason) VALUES (v_job.tenant_id, v_job.id, 'retry', v_new, v_actor, pg_catalog.btrim(p_reason)); RETURN v_new; END; `,
        },
      ]);
    });

    it("pins the retire door — the same shape; it writes the act alone and touches no job", async () => {
      expect(await door("platform_retire_job")).toEqual([
        {
          ...SHAPE,
          result: "void",
          body: ` DECLARE v_actor pg_catalog.uuid; v_job public.chain_jobs%ROWTYPE; BEGIN ${GATES} INSERT INTO public.chain_job_acts (tenant_id, job_id, act, retried_as, by_user_id, reason) VALUES (v_job.tenant_id, v_job.id, 'retire', NULL, v_actor, pg_catalog.btrim(p_reason)); END; `,
        },
      ]);
    });

    it("THE APP HOLDS NO UPDATE AND NO DELETE ON chain_jobs — the doors write by definer, never by grant, so the worker's state stays the worker's (0027; the idempotency key's docblock)", async () => {
      const { rows } = await owner.query(
        `select has_table_privilege('fiamora_app', 'public.chain_jobs', 'UPDATE') as update,
                has_table_privilege('fiamora_app', 'public.chain_jobs', 'DELETE') as delete,
                has_table_privilege('fiamora_app', 'public.chain_job_acts', 'INSERT') as acts_insert,
                has_table_privilege('fiamora_app', 'public.chain_job_acts', 'UPDATE') as acts_update,
                has_table_privilege('fiamora_app', 'public.chain_job_acts', 'DELETE') as acts_delete`,
      );
      expect(rows).toEqual([{ update: false, delete: false, acts_insert: false, acts_update: false, acts_delete: false }]);
    });

    it("chain_jobs carries one constraint key, `(tenant_id, id)` — 0068's, a constraint and not a column — the acts' FKs point at it", async () => {
      const { rows } = await owner.query(
        `select conname, pg_get_constraintdef(oid) as def from pg_constraint
          where conrelid = 'public.chain_jobs'::regclass and contype = 'u' order by conname`,
      );
      expect(rows).toEqual([{ conname: "chain_jobs_tenant_id_key", def: "UNIQUE (tenant_id, id)" }]);
    });
  });

  describe("drift guard: every tenant-scoped table stays protected", () => {
    it("has RLS enabled AND forced on every table carrying a tenant_id", async () => {
      const { rows } = await owner.query<{ relname: string }>(
        `select c.relname
           from pg_class c
          where c.relnamespace = 'public'::regnamespace
            and c.relkind = 'r'
            and exists (
              select 1 from pg_attribute a
               where a.attrelid = c.oid and a.attname = 'tenant_id' and a.attnum > 0
            )
            and not (c.relrowsecurity and c.relforcerowsecurity)`,
      );
      expect(
        rows.map((r) => r.relname),
        "tables with a tenant_id column but without RLS enabled AND forced",
      ).toEqual([]);
    });

    it("has at least one policy on every table carrying a tenant_id", async () => {
      const { rows } = await owner.query<{ relname: string }>(
        `select c.relname
           from pg_class c
          where c.relnamespace = 'public'::regnamespace
            and c.relkind = 'r'
            and exists (
              select 1 from pg_attribute a
               where a.attrelid = c.oid and a.attname = 'tenant_id' and a.attnum > 0
            )
            and not exists (select 1 from pg_policy p where p.polrelid = c.oid)`,
      );
      expect(rows.map((r) => r.relname), "tables with a tenant_id but no RLS policy").toEqual([]);
    });

    /**
     * THE WHOLE CATALOGUE, EVERY COLUMN THAT DECIDES BEHAVIOUR.
     *
     * This replaces three partial guards, and the reason is what Phase A's
     * fresh-context review did to them:
     *
     *  - the inventory pinned (table, name, command) only, so a policy could be
     *    re-scoped to another role or flipped to RESTRICTIVE and stay green;
     *  - the predicate pin covered THREE policies by name, leaving twenty-one
     *    whose meaning was pinned by nothing but their own title;
     *  - `polwithcheck` appeared in NO test in the repository, so mutating
     *    `assets_tenant_isolation`'s WITH CHECK to `(true)` let a tenant-A
     *    session insert a tenant-B row — invisible to both tenants afterwards,
     *    which is the invisible-row class ADR-0015 exists to prevent, reached
     *    through RLS instead of through a missing foreign key — and every guard
     *    in this file stayed green.
     *
     * So the pin is exhaustive rather than curated. `polqual` and `polwithcheck`
     * are what a policy DOES; `polroles` is who it does it to; `polpermissive`
     * decides whether it grants or restricts. A pin missing any of them is a pin
     * that agrees with a policy it has not read.
     *
     * Whitespace is normalised, so reformatting is free and a changed condition
     * is not. Expect this list to be edited by every migration that touches a
     * policy — that is the cost, and it is the same cost the census already
     * charges for adding a table.
     */
    it("pins every policy in the catalogue, in full", async () => {
      const { rows } = await owner.query<{
        tbl: string;
        polname: string;
        cmd: string;
        permissive: boolean;
        roles: string;
        using_expr: string;
        check_expr: string;
      }>(
        `select c.relname as tbl, p.polname, p.polcmd::text as cmd,
                p.polpermissive as permissive,
                coalesce((select string_agg(r.rolname, ',' order by r.rolname)
                            from pg_roles r where r.oid = any(p.polroles)), 'PUBLIC') as roles,
                regexp_replace(coalesce(pg_get_expr(p.polqual, p.polrelid), ''), '\\s+', ' ', 'g') as using_expr,
                regexp_replace(coalesce(pg_get_expr(p.polwithcheck, p.polrelid), ''), '\\s+', ' ', 'g') as check_expr
           from pg_policy p
           join pg_class c on c.oid = p.polrelid
          where c.relnamespace = 'public'::regnamespace
          order by c.relname, p.polname`,
      );

      expect(
        rows.map((r) => ({
          tbl: r.tbl,
          polname: r.polname,
          cmd: r.cmd,
          permissive: r.permissive,
          roles: r.roles,
          usingExpr: r.using_expr,
          checkExpr: r.check_expr,
        })),
      ).toEqual([
      {
        // SPEC-0005 W4 (0064) — the house's tenant policy, 0026's form, and
        // nothing role-scoped: a policy is read under its asset's tenant alone.
        tbl: "asset_policies",
        polname: "asset_policies_tenant_isolation",
        cmd: "*",
        permissive: true,
        roles: "PUBLIC",
        usingExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
        checkExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
      },
      {
        tbl: "assets",
        polname: "assets_participant_read",
        cmd: "r",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "(EXISTS ( SELECT 1 FROM offerings o WHERE (o.asset_id = assets.id)))",
        checkExpr: "",
      },
      {
        // SPEC-0005 R1a (0065) — the console's read: a live platform seat, asked of the one predicate,
        // `platform_seat_held()`. SELECT alone, to the app alone; it names no `app.tenant_id`.
        tbl: "assets",
        polname: "assets_platform_seat_read",
        cmd: "r",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "( SELECT platform_seat_held() AS platform_seat_held)",
        checkExpr: "",
      },
      {
        tbl: "assets",
        polname: "assets_tenant_isolation",
        cmd: "*",
        permissive: true,
        roles: "PUBLIC",
        usingExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
        checkExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
      },
      {
        // SPEC-0005 W2 (0059) — the house's tenant policy, as 0058 writes it.
        tbl: "attestations",
        polname: "attestations_tenant_isolation",
        cmd: "*",
        permissive: true,
        roles: "PUBLIC",
        usingExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
        checkExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
      },
      {
        tbl: "chain_account_states",
        polname: "chain_account_states_tenant_isolation",
        cmd: "*",
        permissive: true,
        roles: "PUBLIC",
        usingExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
        checkExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
      },
      {
        // SPEC-0005 R1c (0066) — the console's read: custody's assets under the platform's seat. 0065's shape — SELECT alone, to the app alone, the
        // one predicate; it names no `app.tenant_id`.
        tbl: "chain_asset_seats",
        polname: "chain_asset_seats_platform_seat_read",
        cmd: "r",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "( SELECT platform_seat_held() AS platform_seat_held)",
        checkExpr: "",
      },
      {
        // RULING 24, TIER 2. Which key index our seat occupies, read rather than
        // assumed. SELECT-only and role-scoped, the `chain_jobs_service_drain`
        // containment: discovery is cross-tenant, action re-enters tenant scope.
        tbl: "chain_asset_seats",
        polname: "chain_asset_seats_service_discovery",
        cmd: "r",
        permissive: true,
        roles: "fiamora_chain",
        usingExpr: "true",
        checkExpr: "",
      },
      {
        tbl: "chain_asset_seats",
        polname: "chain_asset_seats_tenant_isolation",
        cmd: "*",
        permissive: true,
        roles: "PUBLIC",
        usingExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
        checkExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
      },
      {
        // SPEC-0005 R1a (0065) — the console's read: a live platform seat, asked of the one predicate,
        // `platform_seat_held()`. SELECT alone, to the app alone; it names no `app.tenant_id`.
        tbl: "chain_assets",
        polname: "chain_assets_platform_seat_read",
        cmd: "r",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "( SELECT platform_seat_held() AS platform_seat_held)",
        checkExpr: "",
      },
      {
        // RULING 24, TIER 2. `max_asset_id` bounds the trial decryption and is
        // read from our own catalogue at scan time; a decrypted asset id is
        // mapped back through `on_chain_asset_id` to learn whose asset it is.
        tbl: "chain_assets",
        polname: "chain_assets_service_discovery",
        cmd: "r",
        permissive: true,
        roles: "fiamora_chain",
        usingExpr: "true",
        checkExpr: "",
      },
      {
        tbl: "chain_assets",
        polname: "chain_assets_tenant_isolation",
        cmd: "*",
        permissive: true,
        roles: "PUBLIC",
        usingExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
        checkExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
      },
      {
        // THE HARVEST (ruling 24). No tenant column, for the reason migration
        // 0036 gives at length: the cursor must commit in the SAME transaction
        // as the harvest it accounts for, one finalized block spans tenants, and
        // `withTenant` pins a transaction to exactly one. Role-scoped, like
        // `chain_service_status`.
        //
        // `cmd: "r"` for the app is C23 on this table. If it ever reads `"*"`,
        // the app can write chain history it did not observe.
        tbl: "chain_events",
        polname: "chain_events_app_read",
        cmd: "r",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "true",
        checkExpr: "",
      },
      {
        // FOR ALL at the policy layer, APPEND-ONLY at the grant layer — the
        // `chain_evidence` arrangement. A policy cannot say "insert but never
        // update"; the absent UPDATE grant does.
        tbl: "chain_events",
        polname: "chain_events_service_write",
        cmd: "*",
        permissive: true,
        roles: "fiamora_chain",
        usingExpr: "true",
        checkExpr: "true",
      },
      {
        // RULING 24. Where a cold start begins: our own first recorded activity,
        // which only this table knows. Un-contexted it returned NULL and the
        // watcher silently chose the head — "not an error, an empty result".
        tbl: "chain_evidence",
        polname: "chain_evidence_service_discovery",
        cmd: "r",
        permissive: true,
        roles: "fiamora_chain",
        usingExpr: "true",
        checkExpr: "",
      },
      {
        tbl: "chain_evidence",
        polname: "chain_evidence_tenant_isolation",
        cmd: "*",
        permissive: true,
        roles: "PUBLIC",
        usingExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
        checkExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
      },
      {
        tbl: "chain_holdings_events",
        polname: "chain_holdings_events_tenant_isolation",
        cmd: "*",
        permissive: true,
        roles: "PUBLIC",
        usingExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
        checkExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
      },
      {
        // SPEC-0005 R1c (0066) — the console's read: custody's investor accounts, registered and not. 0065's shape — SELECT alone, to the app alone, the
        // one predicate; it names no `app.tenant_id`.
        tbl: "chain_investor_accounts",
        polname: "chain_investor_accounts_platform_seat_read",
        cmd: "r",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "( SELECT platform_seat_held() AS platform_seat_held)",
        checkExpr: "",
      },
      {
        tbl: "chain_investor_accounts",
        polname: "chain_investor_accounts_tenant_isolation",
        cmd: "*",
        permissive: true,
        roles: "PUBLIC",
        usingExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
        checkExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
      },
      {
        // SPEC-0005 R1c (0066) — the console's read: custody's issuer accounts, registered and not. 0065's shape — SELECT alone, to the app alone, the
        // one predicate; it names no `app.tenant_id`.
        tbl: "chain_issuer_accounts",
        polname: "chain_issuer_accounts_platform_seat_read",
        cmd: "r",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "( SELECT platform_seat_held() AS platform_seat_held)",
        checkExpr: "",
      },
      {
        tbl: "chain_issuer_accounts",
        polname: "chain_issuer_accounts_tenant_isolation",
        cmd: "*",
        permissive: true,
        roles: "PUBLIC",
        usingExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
        checkExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
      },
      {
        // SPEC-0005 chain chore 5 (0069) — the console's read of the acts on stopped jobs: a live platform seat,
        // asked of the one predicate, `platform_seat_held()`. SELECT alone, to the app alone; it names no tenant.
        tbl: "chain_job_acts",
        polname: "chain_job_acts_platform_seat_read",
        cmd: "r",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "( SELECT platform_seat_held() AS platform_seat_held)",
        checkExpr: "",
      },
      {
        // THE HOUSE'S TENANT POLICY (iron rule 2; the reading's F3) — FOR SELECT and TO the app, because SELECT is all
        // the app holds here: the doors write, by definer. No WITH CHECK: there is no write for it to check.
        tbl: "chain_job_acts",
        polname: "chain_job_acts_tenant_isolation",
        cmd: "r",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
        checkExpr: "",
      },
      {
        // SPEC-0005 R1a (0065) — the console's read: a live platform seat, asked of the one predicate,
        // `platform_seat_held()`. SELECT alone, to the app alone; it names no `app.tenant_id`.
        tbl: "chain_jobs",
        polname: "chain_jobs_platform_seat_read",
        cmd: "r",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "( SELECT platform_seat_held() AS platform_seat_held)",
        checkExpr: "",
      },
      {
        // A QUEUE MUST BE VISIBLE TO ITS DRAIN — issue #103, ruled 25 Aug.
        //
        // The one deliberate widening in the chain slice, and every field here
        // is load-bearing. `cmd: "r"` — SELECT only, so the tenant policy alone
        // still governs INSERT and UPDATE for the service too. `roles:
        // "fiamora_chain"` — role-scoped, so `fiamora_app` is untouched and the
        // producer can still enqueue only into its own tenant. And it is
        // `chain_jobs` alone: an un-contexted read of any other chain table
        // still returns nothing.
        //
        // If this row ever reads `cmd: "*"`, the service has gained un-contexted
        // WRITES and the narrowing is gone.
        tbl: "chain_jobs",
        polname: "chain_jobs_service_drain",
        cmd: "r",
        permissive: true,
        roles: "fiamora_chain",
        usingExpr: "true",
        checkExpr: "",
      },
      {
        tbl: "chain_jobs",
        polname: "chain_jobs_tenant_isolation",
        cmd: "*",
        permissive: true,
        roles: "PUBLIC",
        usingExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
        checkExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
      },
      {
        // SPEC-0005 R1c (0066) — the console's read: whether a person's decision stands on a settlement — the jobs page's awaiting edge. 0065's shape — SELECT alone, to the app alone, the
        // one predicate; it names no `app.tenant_id`.
        tbl: "chain_mediation_hands",
        polname: "chain_mediation_hands_platform_seat_read",
        cmd: "r",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "( SELECT platform_seat_held() AS platform_seat_held)",
        checkExpr: "",
      },
      {
        // SPEC-0005 chain chore 4 (0063) — the house's tenant policy, 0026's form,
        // and nothing role-scoped: the interpreter reads a hand inside the
        // block's tenant transaction, so no un-contexted read is widened.
        tbl: "chain_mediation_hands",
        polname: "chain_mediation_hands_tenant_isolation",
        cmd: "*",
        permissive: true,
        roles: "PUBLIC",
        usingExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
        checkExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
      },
      {
        // NOT TENANT-SCOPED, and the two policies are the shape that follows.
        // `chain_service_status` carries no tenant column because nothing in it
        // is a tenant's fact — the runtime version, the curve-tree roots and the
        // worker's liveness are identical for every tenant. RLS is still on
        // (C22); it simply has no tenant to key on, so the policies are
        // role-scoped: the app reads, the service maintains.
        //
        // If `chain_service_status_app_read` ever reads `cmd: "*"`, the app has
        // gained the ability to write a self-report it did not observe.
        tbl: "chain_service_status",
        polname: "chain_service_status_app_read",
        cmd: "r",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "true",
        checkExpr: "",
      },
      {
        tbl: "chain_service_status",
        polname: "chain_service_status_service_write",
        cmd: "*",
        permissive: true,
        roles: "fiamora_chain",
        usingExpr: "true",
        checkExpr: "true",
      },
      {
        tbl: "chain_settlement_legs",
        polname: "chain_settlement_legs_tenant_isolation",
        cmd: "*",
        permissive: true,
        roles: "PUBLIC",
        usingExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
        checkExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
      },
      {
        // SPEC-0005 console chore 1, addendum 3, D (0067) — the console's read: a settlement names its asset, so the
        // jobs page names a settlement by it. 0066's shape — SELECT alone, to the app alone, the one predicate; it names
        // no `app.tenant_id`.
        tbl: "chain_settlements",
        polname: "chain_settlements_platform_seat_read",
        cmd: "r",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "( SELECT platform_seat_held() AS platform_seat_held)",
        checkExpr: "",
      },
      {
        // RULING 24, TIER 1. A chain event carries no tenant, so the watcher
        // cannot enter tenant scope until it knows whose the event is — and
        // working that out is a read. Measured: without this the service saw
        // ZERO settlements. If this ever reads `cmd: "*"`, the containment that
        // makes a cross-tenant read safe has gone.
        tbl: "chain_settlements",
        polname: "chain_settlements_service_discovery",
        cmd: "r",
        permissive: true,
        roles: "fiamora_chain",
        usingExpr: "true",
        checkExpr: "",
      },
      {
        tbl: "chain_settlements",
        polname: "chain_settlements_tenant_isolation",
        cmd: "*",
        permissive: true,
        roles: "PUBLIC",
        usingExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
        checkExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
      },
      {
        // THE INTERPRETER'S ROW, AND ONLY IT (SPEC-0005 C3, 0057 — the ruling of
        // 4 Oct). The auditor's "as at which block is the register complete?"
        // is answered by that row alone; SELECT, to the app, and the predicate
        // is the whole containment — if this ever reads `usingExpr: "true"`,
        // the watcher's own row is the app's too.
        tbl: "chain_watcher_cursor",
        polname: "chain_watcher_cursor_app_read_interpreter",
        cmd: "r",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "(id = 'interpreter'::text)",
        checkExpr: "",
      },
      {
        // THE CURSOR (ruling 24). FOR ALL rather than append-only: "how far I
        // have read" is a what-I-see-now fact maintained by overwriting, the
        // `chain_service_status` class, not a what-happened one. The app's one
        // policy (above, 0057) reads the interpreter's row and nothing else;
        // the watcher's is still this service's own bookkeeping.
        tbl: "chain_watcher_cursor",
        polname: "chain_watcher_cursor_service_write",
        cmd: "*",
        permissive: true,
        roles: "fiamora_chain",
        usingExpr: "true",
        checkExpr: "true",
      },
      {
        // SPEC-0005 W1 (0058) — the house's tenant policy, as 0031 writes it.
        tbl: "decisions",
        polname: "decisions_tenant_isolation",
        cmd: "*",
        permissive: true,
        roles: "PUBLIC",
        usingExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
        checkExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
      },
      {
        // SPEC-0005 R1a (0065) — narrowed to the one event the Operators page reads: who made an
        // operator, and when. Nothing else a tenant wrote is the console's to read.
        tbl: "events",
        polname: "events_platform_seat_read",
        cmd: "r",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "((type = 'TenantCreated'::text) AND ( SELECT platform_seat_held() AS platform_seat_held))",
        checkExpr: "",
      },
      {
        tbl: "events",
        polname: "events_tenant_isolation",
        cmd: "*",
        permissive: true,
        roles: "PUBLIC",
        usingExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
        checkExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
      },
      {
        // SPEC-0005 W2 (0059) — the house's tenant policy, as 0058 writes it.
        tbl: "exceptions",
        polname: "exceptions_tenant_isolation",
        cmd: "*",
        permissive: true,
        roles: "PUBLIC",
        usingExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
        checkExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
      },
      {
        // SPEC-0005 W1 (0058) — the house's tenant policy, as 0031 writes it.
        tbl: "holds",
        polname: "holds_tenant_isolation",
        cmd: "*",
        permissive: true,
        roles: "PUBLIC",
        usingExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
        checkExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
      },
      {
        tbl: "invitations",
        polname: "invitations_tenant_isolation",
        cmd: "*",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
        checkExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
      },
      {
        tbl: "invitations",
        polname: "invitations_token_read",
        cmd: "r",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "(token_hash = NULLIF(current_setting('app.invitation_token_hash'::text, true), ''::text))",
        checkExpr: "",
      },
      {
        tbl: "kyc_cases",
        polname: "kyc_cases_provider_ref_read",
        cmd: "r",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "(provider_ref_hash = NULLIF(current_setting('app.provider_ref_hash'::text, true), ''::text))",
        checkExpr: "",
      },
      {
        tbl: "kyc_cases",
        polname: "kyc_cases_self_read",
        cmd: "r",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "(user_id = (NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid)",
        checkExpr: "",
      },
      {
        tbl: "kyc_cases",
        polname: "kyc_cases_tenant_isolation",
        cmd: "*",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
        checkExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
      },
      {
        tbl: "ledger_accounts",
        polname: "ledger_accounts_tenant_isolation",
        cmd: "*",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
        checkExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
      },
      {
        tbl: "ledger_entries",
        polname: "ledger_entries_tenant_isolation",
        cmd: "*",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
        checkExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
      },
      {
        // SPEC-0005 R1c (0066) — the console's read: the issuer's name beside an asset. 0065's shape — SELECT alone, to the app alone, the
        // one predicate; it names no `app.tenant_id`.
        tbl: "legal_entities",
        polname: "legal_entities_platform_seat_read",
        cmd: "r",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "( SELECT platform_seat_held() AS platform_seat_held)",
        checkExpr: "",
      },
      {
        tbl: "legal_entities",
        polname: "legal_entities_tenant_isolation",
        cmd: "*",
        permissive: true,
        roles: "PUBLIC",
        usingExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
        checkExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
      },
      {
        // SPEC-0005 R1a (0065) — the console's read: a live platform seat, asked of the one predicate,
        // `platform_seat_held()`. SELECT alone, to the app alone; it names no `app.tenant_id`.
        tbl: "marketplaces",
        polname: "marketplaces_platform_seat_read",
        cmd: "r",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "( SELECT platform_seat_held() AS platform_seat_held)",
        checkExpr: "",
      },
      {
        tbl: "marketplaces",
        polname: "marketplaces_public_read",
        cmd: "r",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "(slug = NULLIF(current_setting('app.public_slug'::text, true), ''::text))",
        checkExpr: "",
      },
      {
        tbl: "marketplaces",
        polname: "marketplaces_tenant_isolation",
        cmd: "*",
        permissive: true,
        roles: "PUBLIC",
        usingExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
        checkExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
      },
      {
        // SPEC-0005 R1a (0065) — the console's read: a live platform seat, asked of the one predicate,
        // `platform_seat_held()`. SELECT alone, to the app alone; it names no `app.tenant_id`.
        tbl: "memberships",
        polname: "memberships_platform_seat_read",
        cmd: "r",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "( SELECT platform_seat_held() AS platform_seat_held)",
        checkExpr: "",
      },
      {
        tbl: "memberships",
        polname: "memberships_self_read",
        cmd: "r",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "(user_id = (NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid)",
        checkExpr: "",
      },
      {
        tbl: "memberships",
        polname: "memberships_tenant_isolation",
        cmd: "*",
        permissive: true,
        roles: "PUBLIC",
        usingExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
        checkExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
      },
      {
        tbl: "offerings",
        polname: "offerings_participant_read",
        cmd: "r",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "((status = 'live'::text) AND (ruleset_version IS NOT NULL) AND (EXISTS ( SELECT 1 FROM participations p WHERE ((p.marketplace_id = offerings.marketplace_id) AND (p.user_id = (NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid) AND (p.verified_at IS NOT NULL)))))",
        checkExpr: "",
      },
      {
        tbl: "offerings",
        polname: "offerings_tenant_isolation",
        cmd: "*",
        permissive: true,
        roles: "PUBLIC",
        usingExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
        checkExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
      },
      {
        // SPEC-0005 R1c (0066) — an operator invitation issued: by a person who holds a live platform seat, as
        // themselves, now, pending. FOR INSERT, so it has no USING; the guard reads its WITH CHECK.
        tbl: "operator_invitations",
        polname: "operator_invitations_console_issue",
        cmd: "a",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "",
        checkExpr:
          "(( SELECT platform_seat_held() AS platform_seat_held) AND (invited_by = (NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid) AND (invited_at = now()) AND (state = 'pending'::text))",
      },
      {
        // SPEC-0005 R1c (0066) — every invitation, for a person who holds a live platform seat.
        tbl: "operator_invitations",
        polname: "operator_invitations_console_read",
        cmd: "r",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "( SELECT platform_seat_held() AS platform_seat_held)",
        checkExpr: "",
      },
      {
        // SPEC-0005 R1c (0066) — a PENDING invitation withdrawn by a seated person, as themselves, now: by hand,
        // and the mint's *expired — reissued* (ruling 3).
        tbl: "operator_invitations",
        polname: "operator_invitations_console_withdraw",
        cmd: "w",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "(( SELECT platform_seat_held() AS platform_seat_held) AND (state = 'pending'::text))",
        checkExpr:
          "(( SELECT platform_seat_held() AS platform_seat_held) AND (state = 'withdrawn'::text) AND (withdrawn_by = (NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid) AND (withdrawn_at = now()))",
      },
      {
        // SPEC-0005 R1c (0066; the reading, F3) — the invitee's one write, by the token's hash: a PENDING row
        // accepted, now, by its owner's address, naming the tenant its own transaction binds. Also what lets the redeem
        // lock the row. ITS WITH CHECK CARRIES ITS OWN DOOR (the review pass): the token's hash and the invitation's id
        // again — the UPDATE policies' USINGs and WITH CHECKs are OR'd apart, so the withdraw's USING must not reach it.
        tbl: "operator_invitations",
        polname: "operator_invitations_redeem",
        cmd: "w",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "((token_hash = NULLIF(current_setting('app.invitation_token_hash'::text, true), ''::text)) AND (state = 'pending'::text))",
        checkExpr:
          "((token_hash = NULLIF(current_setting('app.invitation_token_hash'::text, true), ''::text)) AND (id = (NULLIF(current_setting('app.operator_invitation'::text, true), ''::text))::uuid) AND (state = 'accepted'::text) AND (accepted_at = now()) AND (accepted_by = ( SELECT u.id FROM users u WHERE (u.email = operator_invitations.owner_email))) AND (accepted_tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid))",
      },
      {
        // SPEC-0005 R1c (0066) — the ONE invitation whose token the caller holds, by its hash (0016's and 0060's
        // GUC, `withInvitationToken`): the redeem's read, before any tenant exists. SELECT-only.
        tbl: "operator_invitations",
        polname: "operator_invitations_token_read",
        cmd: "r",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "(token_hash = NULLIF(current_setting('app.invitation_token_hash'::text, true), ''::text))",
        checkExpr: "",
      },
      {
        tbl: "orders",
        polname: "orders_participant_read",
        cmd: "r",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "(EXISTS ( SELECT 1 FROM participations p WHERE ((p.id = orders.participation_id) AND (p.user_id = (NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid))))",
        checkExpr: "",
      },
      {
        tbl: "orders",
        polname: "orders_tenant_isolation",
        cmd: "*",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
        checkExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
      },
      {
        tbl: "participations",
        polname: "participations_self_read",
        cmd: "r",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "(user_id = (NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid)",
        checkExpr: "",
      },
      {
        tbl: "participations",
        polname: "participations_tenant_isolation",
        cmd: "*",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
        checkExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
      },
      {
        // SPEC-0005 R1a (0065) — a seat granted only by a person who holds one (R1b's page). FOR INSERT,
        // so it has no USING; the widening guard reads its WITH CHECK (addendum 1, B). The review pass: the
        // granter is the session's person, the clock the transaction's, the seat born live.
        tbl: "platform_seats",
        polname: "platform_seats_console_grant",
        cmd: "a",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "",
        checkExpr:
          "(( SELECT platform_seat_held() AS platform_seat_held) AND (granted_by = (NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid) AND (granted_at = now()) AND (revoked_at IS NULL))",
      },
      {
        tbl: "platform_seats",
        polname: "platform_seats_console_read",
        cmd: "r",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "( SELECT platform_seat_held() AS platform_seat_held)",
        checkExpr: "",
      },
      {
        // …and revoked only by one (R1b). FOR UPDATE; never FOR ALL, which would bring DELETE. The review
        // pass: only a live seat, and the update must be a revocation by the session's person, now.
        tbl: "platform_seats",
        polname: "platform_seats_console_revoke",
        cmd: "w",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "(( SELECT platform_seat_held() AS platform_seat_held) AND (revoked_at IS NULL))",
        checkExpr:
          "(( SELECT platform_seat_held() AS platform_seat_held) AND (revoked_by = (NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid) AND (revoked_at = now()))",
      },
      {
        // A person's own seats, live or revoked, under `app.user_id` alone — sign-in, the shell and the
        // chooser ask it before any tenant is bound (0056's seats_self_read).
        tbl: "platform_seats",
        polname: "platform_seats_self_read",
        cmd: "r",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "(user_id = (NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid)",
        checkExpr: "",
      },
      {
        // SPEC-0005 W1 (0058) — the house's tenant policy, as 0031 writes it.
        tbl: "referrals",
        polname: "referrals_tenant_isolation",
        cmd: "*",
        permissive: true,
        roles: "PUBLIC",
        usingExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
        checkExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
      },
      {
        tbl: "rulesets",
        polname: "rulesets_tenant_isolation",
        cmd: "*",
        permissive: true,
        roles: "PUBLIC",
        usingExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
        checkExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
      },
      {
        // SPEC-0005 W3 (0060) — the house's tenant policy, as 0059 writes it.
        tbl: "seat_invitations",
        polname: "seat_invitations_tenant_isolation",
        cmd: "*",
        permissive: true,
        roles: "PUBLIC",
        usingExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
        checkExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
      },
      {
        // …and 0016's token read, in its shape (the order §4.4): the redeem
        // route reads ONE row by its token's hash before any tenant is bound,
        // through `withInvitationToken`. SELECT-only, to the app alone — the
        // widening allowlist below re-derives both from the catalogue.
        tbl: "seat_invitations",
        polname: "seat_invitations_token_read",
        cmd: "r",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "(token_hash = NULLIF(current_setting('app.invitation_token_hash'::text, true), ''::text))",
        checkExpr: "",
      },
      {
        // SPEC-0005 R1a (0065) — the console's read: a live platform seat, asked of the one predicate,
        // `platform_seat_held()`. SELECT alone, to the app alone; it names no `app.tenant_id`.
        tbl: "seats",
        polname: "seats_platform_seat_read",
        cmd: "r",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "( SELECT platform_seat_held() AS platform_seat_held)",
        checkExpr: "",
      },
      {
        // SPEC-0005 C1a — the desk's seats, in 0006's shape. A person finds
        // their OWN seats across tenants under `app.user_id`, before any tenant
        // is bound; that read is its own FOR SELECT policy, so the GUC that
        // reveals a seat can neither grant one nor revoke one.
        tbl: "seats",
        polname: "seats_self_read",
        cmd: "r",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "(user_id = (NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid)",
        checkExpr: "",
      },
      {
        tbl: "seats",
        polname: "seats_tenant_isolation",
        cmd: "*",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
        checkExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
      },
      {
        // SPEC-0005 R1c (0066) — P-3 AT THE DATABASE (the founder's ruling 2): the app makes a tenant only through
        // one of two doors — a live platform seat acting, or an operator invitation being redeemed in the same
        // transaction. RESTRICTIVE, so it narrows: AND'd with `tenants_self_isolation` below. `permissive: false`
        // is what this row pins — flipped, it would WIDEN the insert to anyone the seat or the invitation admits.
        tbl: "tenants",
        polname: "tenants_made_from_the_console",
        cmd: "a",
        permissive: false,
        roles: "fiamora_app",
        usingExpr: "",
        checkExpr:
          "(( SELECT platform_seat_held() AS platform_seat_held) OR ( SELECT operator_invitation_admits(tenants.slug) AS operator_invitation_admits))",
      },
      {
        // SPEC-0005 R1a (0065) — the console's read of every operator: the predicate alone, keyed on
        // nothing; the tenant's own policy stays on its id.
        tbl: "tenants",
        polname: "tenants_platform_seat_read",
        cmd: "r",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "( SELECT platform_seat_held() AS platform_seat_held)",
        checkExpr: "",
      },
      {
        tbl: "tenants",
        polname: "tenants_self_isolation",
        cmd: "*",
        permissive: true,
        roles: "PUBLIC",
        usingExpr: "(id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
        checkExpr: "(id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
      },
      {
        tbl: "verdicts",
        polname: "verdicts_tenant_isolation",
        cmd: "*",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
        checkExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
      },
      ]);
    });

    /**
     * A policy that does not scope by tenant WIDENS access, and a widening
     * policy must be SELECT-only. Migration 0006 exists because a `FOR ALL`
     * policy keyed on a user GUC let that GUC authorise a DELETE: `USING`
     * governs DELETE and there is no `WITH CHECK` to fall back on.
     *
     * KEYED ON AN ALLOWLIST, NOT ON A SUBSTRING. The old version filtered with
     * `pg_get_expr(...) not like '%tenant_id%'`, which exempted any policy that
     * merely MENTIONED the column. Phase A demonstrated the gap: rewriting
     * `rulesets_tenant_isolation` to `USING (tenant_id = <guc> OR tenant_id IS
     * NOT NULL)` collapsed isolation completely — a tenant reading another
     * tenant's compiled eligibility policy, and reading it with no context at
     * all — while this guard stayed green, because the string was still there.
     *
     * The allowlist is the set of policies deliberately permitted to widen. A
     * policy that widens and is not on it fails, which is the case the substring
     * version could not express.
     */
    const DELIBERATE_WIDENINGS = [
      "assets_participant_read",
      // SPEC-0005 R1a (0065). The console's reads: one SELECT policy per table
      // its pages read, admitted by a live platform seat through the one
      // predicate, `platform_seat_held()`, and naming no tenant — the console
      // reads every operator under `withUser` alone. SELECT-only, re-derived
      // below; `tenants`' and `events`' among them.
      "assets_platform_seat_read",
      // SPEC-0005 R1c (0066). The console's five new reads — custody's three, the issuers' names and the
      // hands — each asking `platform_seat_held()`, 0065's shape. SELECT-only, re-derived below.
      "chain_asset_seats_platform_seat_read",
      // SPEC-0004 #103. The queue's drain must see the queue: discovery is
      // cross-tenant, action is tenant-scoped. SELECT-only, which is what keeps
      // it inside this list's own second assertion.
      // RULING 24's harvest and cursor. All three widen for the same reason
      // `chain_service_status`'s two do: the tables have no tenant column to
      // narrow on, so there is no isolation for a widening to escape. The
      // write-widening assertion below re-derives that from the live catalogue
      // rather than trusting this comment.
      // RULING 24's three discovery reads. Same containment as
      // `chain_jobs_service_drain` below: FOR SELECT, TO fiamora_chain, and
      // every mutation afterwards re-enters `with_tenant`.
      "chain_asset_seats_service_discovery",
      "chain_assets_platform_seat_read",
      "chain_assets_service_discovery",
      "chain_events_app_read",
      "chain_events_service_write",
      "chain_evidence_service_discovery",
      "chain_investor_accounts_platform_seat_read",
      "chain_issuer_accounts_platform_seat_read",
      // SPEC-0005 chain chore 5 (0069). The acts on stopped jobs — the console reads a retired or retried job by its
      // act — asking `platform_seat_held()`, 0066's shape. SELECT-only, re-derived below.
      "chain_job_acts_platform_seat_read",
      "chain_jobs_platform_seat_read",
      "chain_jobs_service_drain",
      "chain_mediation_hands_platform_seat_read",
      // #108's service self-report. Both of its policies widen, because the
      // table has no tenant column to narrow on — see the census entry above.
      "chain_service_status_app_read",
      "chain_service_status_service_write",
      // SPEC-0005 console chore 1, addendum 3, D (0067). The settlements' read — a settlement names its asset, so the
      // console names a settlement by it — asking `platform_seat_held()`, 0066's shape. SELECT-only, re-derived below.
      "chain_settlements_platform_seat_read",
      "chain_settlements_service_discovery",
      // SPEC-0005 C3 (0057, the ruling of 4 Oct): the app reads the
      // interpreter's row of the cursor. The table has no tenant column to
      // narrow on; `id = 'interpreter'` is its narrowing, SELECT-only.
      "chain_watcher_cursor_app_read_interpreter",
      "chain_watcher_cursor_service_write",
      "events_platform_seat_read",
      "invitations_token_read",
      "kyc_cases_provider_ref_read",
      "kyc_cases_self_read",
      "legal_entities_platform_seat_read",
      "marketplaces_platform_seat_read",
      "marketplaces_public_read",
      "memberships_platform_seat_read",
      "memberships_self_read",
      "offerings_participant_read",
      // SPEC-0005 R1c (0066). The operator invitation's five: the console's read, issue and withdraw, each
      // asking the seat; the token's read and the redeem, each keyed on its hash. The table has no tenant
      // column, so its three writes are lawful under the rule below for `platform_seats`' reason.
      "operator_invitations_console_issue",
      "operator_invitations_console_read",
      "operator_invitations_console_withdraw",
      "operator_invitations_redeem",
      "operator_invitations_token_read",
      "orders_participant_read",
      "participations_self_read",
      // SPEC-0005 R1a (0065). The platform seat's own four: a person's own
      // seats under `app.user_id`; and the console's read, grant and revoke,
      // each asking `platform_seat_held()`. The grant is FOR INSERT, so it has
      // no USING at all — the guard reads its WITH CHECK (addendum 1, B). The
      // two writes are lawful under the rule below for the reason
      // `chain_service_status`'s are: the table has no tenant to escape.
      "platform_seats_console_grant",
      "platform_seats_console_read",
      "platform_seats_console_revoke",
      "platform_seats_self_read",
      // SPEC-0005 W3 (0060). A seat invitation, found by its token's hash
      // before a tenant is bound — the redeem's one read, as
      // `invitations_token_read` is the marketplace's. SELECT-only.
      "seat_invitations_token_read",
      "seats_platform_seat_read",
      // SPEC-0005 C1a. A person's seats, found under `app.user_id` before a
      // tenant is bound — the read `resolveDesk` stands on. SELECT-only, which
      // the second assertion below re-derives from the catalogue.
      "seats_self_read",
      // SPEC-0005 R1a (0065). The first widening on `tenants` — which the guard
      // once skipped by name (addendum 1, B).
      "tenants_platform_seat_read",
    ] as const;

    /**
     * WHAT WIDENS, READ FROM BOTH EXPRESSIONS (SPEC-0005 R1a; addendum 1, B —
     * the finding of the night). A policy widens when EITHER of its
     * expressions, where it has one, fails to say `app.tenant_id`. This read
     * `polqual` alone, and a FOR INSERT policy HAS NO USING: its `polqual` is
     * null, `null not like …` is null, and the row dropped out of both
     * assertions unseen — never bit, because no policy in the house lacked a
     * USING before 0065's grant (asked of fiamora_scratch on 2 Nov: none). It
     * also catches the split a single expression cannot: `USING (tenant) WITH
     * CHECK (true)`, a read scoped and a write that is not.
     *
     * AND `tenants` IS NO LONGER EXEMPT BY NAME. The `relname <> 'tenants'`
     * clause is from the substring days; `tenants_self_isolation` says
     * `app.tenant_id` and drops out by its own text, so the exclusion hid
     * nothing but the first widening on `tenants` — 0065's console read.
     *
     * A RESTRICTIVE POLICY NARROWS AND MAY BE ADDED; A PERMISSIVE WRITE POLICY
     * MAY NOT (SPEC-0005 R1c, 0066; the reading, F2). Restrictive policies are
     * AND'd onto the permissive ones, so they can only take rows away — which
     * is why `polpermissive` is the rule's first clause. Without it 0066's
     * `tenants_made_from_the_console` — a WITH CHECK that never says
     * `app.tenant_id`, on `tenants` — read as a write widening on a
     * tenant-scoped table. Flipped `AS PERMISSIVE` it would be one, and both
     * assertions below go red: the catalogue pin holds it at `permissive: false`.
     */
    const WIDENS = `(p.polpermissive
               and ((p.polqual is not null and pg_get_expr(p.polqual, p.polrelid) not like '%app.tenant_id%')
                 or (p.polwithcheck is not null and pg_get_expr(p.polwithcheck, p.polrelid) not like '%app.tenant_id%')))`;

    it("permits exactly the widenings on the allowlist, and keeps them SELECT-only", async () => {
      const { rows } = await owner.query<{ polname: string; cmd: string }>(
        `select p.polname, p.polcmd::text as cmd
           from pg_policy p
           join pg_class c on c.oid = p.polrelid
          where c.relnamespace = 'public'::regnamespace
            and ${WIDENS}
          order by p.polname`,
      );

      expect(
        rows.map((r) => r.polname),
        "policies widening access beyond tenant scope",
      ).toEqual([...DELIBERATE_WIDENINGS]);

      // SELECT-ONLY, ON TABLES THAT HAVE A TENANT TO SCOPE TO.
      //
      // The rule comes from migration 0006: a `FOR ALL` policy keyed on a user
      // GUC let that GUC authorise a DELETE, because `USING` governs DELETE and
      // there is no `WITH CHECK` to fall back on. That hazard is specifically
      // about tenant- or user-scoped data reached through a widening.
      //
      // `chain_service_status` has NO tenant column, so there is no isolation
      // for a widening to escape — the table is global by construction, and its
      // service-write policy is how a global self-report is maintained at all.
      // Narrowed here rather than exempted by name, so a future non-tenant table
      // is covered by the same reasoning instead of a growing list.
      //
      // `platform_seats` (0065) is lawful under this rule for the same reason:
      // the table has no tenant, so its console's grant and revoke have no
      // isolation to escape — re-derived from the catalogue here, not exempted.
      //
      // AND `tenants`, BY NAME (addendum 1, B): it is tenant-scoped on its OWN
      // column, `id` — CLAUDE.md's rule 2 — so the `tenant_id` census cannot
      // find it, and without this line a write widening on `tenants` would be
      // read as a global table's.
      const tenantScoped = new Set([
        "tenants",
        ...(
          await owner.query<{ relname: string }>(
            `select c.relname from pg_class c
              where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
                and exists (select 1 from pg_attribute a
                             where a.attrelid = c.oid and a.attname = 'tenant_id' and a.attnum > 0)`,
          )
        ).rows.map((r) => r.relname),
      ]);

      const writeWidenings = (
        await owner.query<{ polname: string; relname: string; cmd: string }>(
          `select p.polname, c.relname, p.polcmd::text as cmd
             from pg_policy p join pg_class c on c.oid = p.polrelid
            where c.relnamespace = 'public'::regnamespace
              and ${WIDENS}
              and p.polcmd::text <> 'r'`,
        )
      ).rows.filter((r) => tenantScoped.has(r.relname));

      expect(
        writeWidenings.map((r) => `${r.relname}.${r.polname}`),
        "widening policies on TENANT-SCOPED tables that also govern INSERT/UPDATE/DELETE",
      ).toEqual([]);
    });

    it("protects tenants itself, which has no tenant_id column", async () => {
      const { rows } = await owner.query(
        `select relrowsecurity, relforcerowsecurity from pg_class
          where oid = 'public.tenants'::regclass`,
      );
      expect(rows[0].relrowsecurity).toBe(true);
      expect(rows[0].relforcerowsecurity).toBe(true);
    });

    /*
     * `users`, and the three claims this test's NAME has always made while
     * asserting one of them.
     *
     * It read `relrowsecurity` on `users`, found `false`, and passed — which
     * says the exception exists, not that it is the only one and not that it is
     * safe. Both of the unstated halves turned out to matter:
     *
     *   - `users` held SELECT, INSERT, UPDATE and DELETE. The reasoning in 0001
     *     for leaving RLS off is about SELECT and only SELECT; the write grants
     *     came along because every other table got the same line. On a table
     *     with no row security, UPDATE is an account-takeover primitive —
     *     repoint an `oidc_subject` and the next sign-in for that identity
     *     lands in someone else's account, across every tenant, with no policy
     *     anywhere to prevent it.
     *   - Nothing said `users` was the ONLY table without RLS. A second one
     *     could join the schema, and the generic drift guard above would not
     *     see it: that guard only asks about tables carrying a `tenant_id`
     *     column, and a table without one is exactly the shape that escapes it.
     */
    describe("users: the one deliberate exception, and all three claims about it", () => {
      it("holds SELECT and INSERT, and nothing else", async () => {
        // Asserted, never attempted (workflow rule 3): an attempt-based test
        // for a privilege SUCCEEDS when the privilege regresses, and leaves
        // behind the very row it was meant to prove impossible.
        const { rows } = await app.query(
          `select
             has_table_privilege(current_user, 'users', 'SELECT')     as sel,
             has_table_privilege(current_user, 'users', 'INSERT')     as ins,
             has_table_privilege(current_user, 'users', 'UPDATE')     as upd,
             has_table_privilege(current_user, 'users', 'DELETE')     as del,
             has_table_privilege(current_user, 'users', 'TRUNCATE')   as trunc,
             has_table_privilege(current_user, 'users', 'REFERENCES') as refs`,
        );
        expect(rows[0]).toEqual({
          sel: true,
          ins: true,
          // The whole point of migration 0023. Sign-in inserts with ON CONFLICT
          // DO NOTHING and reads back — INSERT, never UPDATE — and no code path
          // in this repository deletes a user. Every fixture sweep that does
          // runs as the OWNER.
          upd: false,
          del: false,
          trunc: false,
          refs: false,
        });
      });

      it("has no row security, deliberately", async () => {
        // Still right, and still for the reason 0001 gives: sign-in must find a
        // user by email BEFORE any tenant context exists, so a tenant-scoped
        // policy here returns zero rows and breaks authentication. If this ever
        // changes it must be a decision, which is what this line makes it.
        const { rows } = await owner.query(
          `select relrowsecurity from pg_class where oid = 'public.users'::regclass`,
        );
        expect(rows[0].relrowsecurity).toBe(false);
      });

      it("is the ONLY table in public without row security", async () => {
        /*
         * THE CLAIM THE NAME MADE AND NOTHING PROVED.
         *
         * Asked of the live catalogue rather than of a list: a table added
         * tomorrow is in this answer the moment it exists, whether or not
         * anyone remembered this file.
         *
         * `relkind in ('r','p')` covers ordinary tables AND partitioned ones. A
         * partitioned table is where a "table" can exist with its policies
         * living somewhere other than where you look for them, and a leaf with
         * RLS off is genuinely readable outside its parent's policy — so a leaf
         * appearing here is a true positive, not noise.
         *
         * `not (relrowsecurity and relforcerowsecurity)` — BOTH, matching the
         * drift guard above rather than asking the weaker question. ENABLE
         * without FORCE leaves the table owner reading every row, and this
         * cluster's owner is `rolsuper`/`rolbypassrls`: a table in that state is
         * protected against the runtime role and open to the migration one, and
         * a guard that asked only about `relrowsecurity` would call it
         * protected. This test sits ten lines from a sibling that already asks
         * the stronger question; asking the weaker one here would have been the
         * two-lists failure in miniature.
         *
         * `__drizzle_migrations` does not appear because it lives in the
         * `drizzle` schema, not `public`.
         */
        const { rows } = await owner.query<{ relname: string }>(
          `select c.relname
             from pg_class c
            where c.relnamespace = 'public'::regnamespace
              and c.relkind in ('r', 'p')
              and not (c.relrowsecurity and c.relforcerowsecurity)
            order by 1`,
        );

        expect(
          rows.map((r) => r.relname),
          "tables in public without ENABLE + FORCE row security",
        ).toEqual(["users"]);
      });

      it("and public holds no view a table could hide behind", async () => {
        /*
         * THE LIMIT OF THE TEST ABOVE, CLOSED RATHER THAN DISCLAIMED.
         *
         * A view cannot carry RLS at all — `ALTER MATERIALIZED VIEW … ENABLE ROW
         * LEVEL SECURITY` is refused outright — and a plain view runs with its
         * OWNER's privileges unless `security_invoker` is set. The owner here is
         * `rolbypassrls`. So a view over a policied table would read every
         * tenant's rows, and the catalogue query above cannot see it: it asks
         * only about `relkind in ('r','p')`.
         *
         * `public` has none today. This asserts that, so the day one is added
         * the decision is forced here rather than discovered later — which is
         * the whole difference between a guard and a docblock.
         */
        const { rows } = await owner.query<{ relname: string; relkind: string }>(
          `select c.relname, c.relkind::text
             from pg_class c
            where c.relnamespace = 'public'::regnamespace
              and c.relkind in ('v', 'm')
            order by 1`,
        );

        expect(rows.map((r) => `${r.relkind}:${r.relname}`), "views in public").toEqual([]);
      });
    });
  });

  /**
   * SPEC-0002 B12, declared half — ADR-0012's two new tables carry the same
   * posture as the thirteen already here.
   *
   * The pinned inventory above says a policy exists; the grants below say the
   * runtime role can do exactly four things and no more; and the cross-tenant
   * reads in tenant-isolation.test.ts say the policy is actually enforced. A
   * pin on its own only proves something was declared.
   *
   * There is no grants *inventory* to extend — 0001 asserts grants negatively,
   * on append-only tables only — so these two are asserted explicitly rather
   * than inherited from a list.
   */
  describe("drift guard: every currency column is constrained to an ISO 4217 shape", () => {
    /**
     * Written as a rule over the catalogue rather than as four assertions about
     * four known columns, for the same reason the RLS guard above is: the value
     * is in catching the column that does not exist yet. A per-column test
     * passes forever while the fifth currency column ships unguarded.
     *
     * The constraint is on SHAPE, never membership — `^[A-Z]{3}$` names no
     * currency, so it is not a copy of the registry in `ledger/money.ts` to
     * drift from (ADR-0011). What it guarantees is that malformed-at-rest is
     * unrepresentable: `char(n)` keeps the case it is handed and pads to width,
     * so without it a column holds 'gbp' or 'GB ' and two spellings of one
     * currency compare as two currencies.
     *
     * That guarantee is load-bearing now rather than merely tidy: `platform`
     * compares `assets.denomination_currency` against `offerings.currency`
     * directly (ADR-0012 invariant 4), and the normaliser that used to make
     * that comparison safe was retired once these constraints made it
     * unnecessary.
     */
    it("leaves no currency column without a shape check", async () => {
      const { rows } = await owner.query<{ column: string }>(
        `select c.relname || '.' || a.attname as column
           from pg_class c
           join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
          where c.relnamespace = 'public'::regnamespace
            and c.relkind = 'r'
            and a.attname like '%currency%'
            and not exists (
              select 1 from pg_constraint con
               where con.conrelid = c.oid
                 and con.contype = 'c'
                 and a.attnum = any(con.conkey)
                 and pg_get_constraintdef(con.oid) like '%[A-Z]{3}%'
            )
          order by 1`,
      );
      expect(rows.map((r) => r.column), "currency columns with no shape CHECK").toEqual([]);
    });

    /*
     * The two behavioural tests that lived here are gone with ADR-0014.
     *
     * "refuses a malformed code at rest" wrote to `ledger_entries`; the same
     * property is asserted on `assets.denomination_currency` in
     * issuance-schema.test.ts, against a properly seeded fixture, so nothing is
     * lost but a duplicate that happened to use a table nothing wrote to.
     *
     * "still admits a null currency where the column allows one" wrote to
     * `ledger_accounts`, the only nullable currency column there has ever been.
     * There is no such column now, so the assertion has nothing to make. It
     * returns with `ledger_accounts` in SPEC-0003, where the `is null or` arm
     * is written again from scratch under ADR-0014's born-complete rule.
     *
     * That second test also inserted without cleaning up, leaving one row per
     * run — six had accumulated before ADR-0014's empty-table proof refused to
     * drop the table and said why. A test that mutates shared state and does
     * not clean up is a test that will eventually be the reason something else
     * fails, a long way from here.
     */
  });

  describe("drift guard: referential integrity under RLS (ADR-0015)", () => {
    /**
     * Pinned as a CLASS, like the currency-shape guard beside it: a future
     * table carrying `tenant_id` without a foreign key to `tenants` is a test
     * failure rather than something a reviewer has to remember. ADR-0014's
     * "born complete" rule is what this makes checkable.
     */
    it("gives every tenant_id a foreign key to tenants", async () => {
      const { rows } = await owner.query<{ relname: string }>(
        `select c.relname
           from pg_class c
           join pg_attribute a on a.attrelid = c.oid and a.attname = 'tenant_id' and a.attnum > 0
          where c.relnamespace = 'public'::regnamespace
            and c.relkind = 'r'
            and not exists (
              select 1 from pg_constraint con
               where con.conrelid = c.oid
                 and con.contype = 'f'
                 and con.confrelid = 'tenants'::regclass
                 and a.attnum = any(con.conkey)
            )
          order by c.relname`,
      );
      expect(rows.map((r) => r.relname), "tenant-scoped tables with no FK to tenants").toEqual([]);
    });

    it("keeps the security-relevant edges same-tenant, not merely referential", async () => {
      // A single-column FK proves the parent exists; only the composite proves
      // it belongs to the same tenant. Pinned by name so replacing one with a
      // plain FK — which still passes every behavioural test, because the module
      // layer looks parents up under tenant context anyway — fails here.
      //
      // `>= 2`, NOT `= 2`. The census asked for exactly two columns, and when
      // ruling 26 widened the verdict key to three the edge SILENTLY LEFT the
      // census — a security-relevant FK that this guard had stopped watching,
      // with nothing red to say so. A later replacement with a single-column key
      // would then have gone unnoticed, because one column is not two either.
      // The predicate has to be broader than the shape it was written for.
      const { rows } = await owner.query<{ def: string }>(
        `select src.relname || ': ' || pg_get_constraintdef(con.oid) as def
           from pg_constraint con
           join pg_class src on src.oid = con.conrelid
          where con.contype = 'f'
            and src.relnamespace = 'public'::regnamespace
            and array_length(con.conkey, 1) >= 2
          order by 1`,
      );
      expect(rows.map((r) => r.def)).toEqual([
        // SPEC-0005 W4 (0064): a duties policy names an asset of its own
        // tenant, `seats_tenant_asset_fk`'s shape — a policy on somebody else's
        // asset refused by the key, not by an `if`.
        "asset_policies: FOREIGN KEY (tenant_id, asset_id) REFERENCES assets(tenant_id, id)",
        "assets: FOREIGN KEY (tenant_id, legal_entity_id) REFERENCES legal_entities(tenant_id, id)",
        // SPEC-0005 W2 (0059): the auditor's rows name this tenant's asset and
        // their seat WITH ITS PERSON, as W1's do; an exception's settlement is
        // this tenant's.
        "attestations: FOREIGN KEY (tenant_id, asset_id) REFERENCES assets(tenant_id, id)",
        "attestations: FOREIGN KEY (tenant_id, seat_id, user_id) REFERENCES seats(tenant_id, id, user_id)",
        // SPEC-0004 PR 1 adds eight, and every tenant-scoped edge the chain
        // slice draws is composite — there is no single-column parent reference
        // among them. The `orders` edge is the reason this PR also added
        // `orders_tenant_id_key`: `orders` carried no unique (tenant_id, id) to
        // point at, so the same-tenant edge SPEC-0004 C17 requires could not have
        // been declared at all. Reported as a finding, not fixed silently.
        //
        // THREE OF THE EIGHT ARE NULLABLE, each for a ruled reason, and each
        // therefore lives in the MATCH SIMPLE gap described above:
        //   `chain_settlements.order_id`  — null exactly when origin='external'
        //     (an inbound settlement Fiamora did not raise), which the
        //     origin/order biconditional CHECK is what enforces, not this FK.
        //   `chain_settlements.verdict_id` — null until the settlement-time
        //     verdict exists, the same birth-state gap `orders` has.
        //   `chain_holdings_events.settlement_id` — null for a holdings movement
        //     with no settlement behind it (the issuer's own mint).
        // In each case a row that HAS the parent has a same-tenant one.
        "chain_account_states: FOREIGN KEY (tenant_id, chain_asset_id) REFERENCES chain_assets(tenant_id, id)",
        "chain_asset_seats: FOREIGN KEY (tenant_id, chain_asset_id) REFERENCES chain_assets(tenant_id, id)",
        "chain_assets: FOREIGN KEY (tenant_id, asset_id) REFERENCES assets(tenant_id, id)",
        "chain_evidence: FOREIGN KEY (tenant_id, chain_asset_id) REFERENCES chain_assets(tenant_id, id)",
        "chain_evidence: FOREIGN KEY (tenant_id, settlement_id) REFERENCES chain_settlements(tenant_id, id)",
        "chain_holdings_events: FOREIGN KEY (tenant_id, chain_asset_id) REFERENCES chain_assets(tenant_id, id)",
        "chain_holdings_events: FOREIGN KEY (tenant_id, settlement_id) REFERENCES chain_settlements(tenant_id, id)",
        "chain_investor_accounts: FOREIGN KEY (tenant_id, participation_id) REFERENCES participations(tenant_id, id)",
        "chain_issuer_accounts: FOREIGN KEY (tenant_id, legal_entity_id) REFERENCES legal_entities(tenant_id, id)",
        // RULING 38 — a settle job records the settlement it produced, so that
        // `tenant_of_settlement` can find it. That lookup reads `chain_jobs`
        // UN-CONTEXTED (it is the one table this role may, #103), which is
        // exactly why this edge has to be same-tenant: the tenant it returns is
        // trusted to BE the settlement's, and the key is what makes that true.
        // Nullable, so MATCH SIMPLE leaves it unenforced until the runner writes
        // it — the same shape as the two nullable edges below.
        // SPEC-0005 CHAIN CHORE 5 (0068, 0069) — an act names its job, and the job a retry made, of its own tenant,
        // against `chain_jobs_tenant_id_key` (0068): the doors copy the tenant from the job they read, and the key is
        // what makes a mismatch no row. `retried_as` is null on a retirement, so MATCH SIMPLE checks it exactly where a
        // retry names one.
        "chain_job_acts: FOREIGN KEY (tenant_id, job_id) REFERENCES chain_jobs(tenant_id, id)",
        "chain_job_acts: FOREIGN KEY (tenant_id, retried_as) REFERENCES chain_jobs(tenant_id, id)",
        "chain_jobs: FOREIGN KEY (tenant_id, settlement_id) REFERENCES chain_settlements(tenant_id, id)",
        // SPEC-0005 chain chore 4 (0063) — a hand names its settlement and its
        // seat WITH ITS PERSON as a hold does, and a decision's verdict this
        // tenant's. The verdict edge is two columns, not ruling 26's three: a
        // hand carries no letter of its own to bind, and is null on a hold, so
        // MATCH SIMPLE checks it exactly where a decision names one.
        "chain_mediation_hands: FOREIGN KEY (tenant_id, seat_id, user_id) REFERENCES seats(tenant_id, id, user_id)",
        "chain_mediation_hands: FOREIGN KEY (tenant_id, settlement_id) REFERENCES chain_settlements(tenant_id, id)",
        "chain_mediation_hands: FOREIGN KEY (tenant_id, verdict_id) REFERENCES verdicts(tenant_id, id)",
        "chain_settlement_legs: FOREIGN KEY (tenant_id, settlement_id) REFERENCES chain_settlements(tenant_id, id)",
        // RULING 30 — the settlement names its own asset, and names it
        // same-tenant. Before this edge a settlement recorded no asset at all,
        // so every consumer reached one by joining on TENANT alone and taking
        // `limit 1` — right only while a tenant held exactly one tokenized
        // asset, which nothing enforced. NOT NULL, so unlike the two nullable
        // edges below there is no MATCH SIMPLE gap: this one is checked always.
        "chain_settlements: FOREIGN KEY (tenant_id, chain_asset_id) REFERENCES chain_assets(tenant_id, id)",
        "chain_settlements: FOREIGN KEY (tenant_id, order_id) REFERENCES orders(tenant_id, id)",
        // THREE COLUMNS — ruling 26. The tenant still rides the key (that is what
        // this guard is about), and the OUTCOME rides it too: the same
        // constraint now refuses a mediate job claiming an answer the verdict
        // did not give. RI checks are RLS-exempt, so this is the chain service
        // proving facts about `verdicts` while holding no grant on it at all.
        "chain_settlements: FOREIGN KEY (tenant_id, verdict_id, verdict_allowed) REFERENCES verdicts(tenant_id, id, allowed)",
        // SPEC-0005 W1 (0058) — the desk's rows name their parents same-tenant:
        // a decision its settlement, its verdict and the seat it was made
        // under; a hold its settlement and its seat; a referral its order and
        // its offering. AND THE KEYS CARRY MORE THAN THE TENANT (addendum 3,
        // #9): a decision's verdict edge carries its LETTER, ruling 26's three
        // columns, so a row claiming affirm against a refusing verdict is no
        // row; a decision's and a hold's seat edge carries the PERSON, against
        // the unique `(tenant_id, id, user_id)` 0058 gives `seats`, so a seat on
        // a row is that row's person's.
        "decisions: FOREIGN KEY (tenant_id, seat_id, user_id) REFERENCES seats(tenant_id, id, user_id)",
        "decisions: FOREIGN KEY (tenant_id, settlement_id) REFERENCES chain_settlements(tenant_id, id)",
        "decisions: FOREIGN KEY (tenant_id, verdict_id, verdict_allowed) REFERENCES verdicts(tenant_id, id, allowed)",
        "exceptions: FOREIGN KEY (tenant_id, asset_id) REFERENCES assets(tenant_id, id)",
        "exceptions: FOREIGN KEY (tenant_id, seat_id, user_id) REFERENCES seats(tenant_id, id, user_id)",
        "exceptions: FOREIGN KEY (tenant_id, settlement_id) REFERENCES chain_settlements(tenant_id, id)",
        "holds: FOREIGN KEY (tenant_id, seat_id, user_id) REFERENCES seats(tenant_id, id, user_id)",
        "holds: FOREIGN KEY (tenant_id, settlement_id) REFERENCES chain_settlements(tenant_id, id)",
        "invitations: FOREIGN KEY (tenant_id, marketplace_id) REFERENCES marketplaces(tenant_id, id)",
        "ledger_entries: FOREIGN KEY (tenant_id, account_id) REFERENCES ledger_accounts(tenant_id, id)",
        "offerings: FOREIGN KEY (tenant_id, asset_id) REFERENCES assets(tenant_id, id)",
        "offerings: FOREIGN KEY (tenant_id, marketplace_id) REFERENCES marketplaces(tenant_id, id)",
        // SPEC-0003 step 5 adds four: three from `orders`, one inside `ledger`.
        //
        // `orders -> verdicts` is the one worth a sentence. Its `verdict_id` is
        // NULLABLE, and Postgres's default MATCH SIMPLE skips a composite check
        // whenever any referenced column is NULL — so this edge is unenforced for
        // exactly one state, `submitted`, which is C4's birth state and has no
        // verdict to point at yet. The gap is load-bearing rather than accidental:
        // every row that HAS a verdict has a same-tenant one, and the biconditional
        // CHECK on the table is what stops a decided row sitting in the gap.
        "orders: FOREIGN KEY (tenant_id, offering_id) REFERENCES offerings(tenant_id, id)",
        "orders: FOREIGN KEY (tenant_id, participation_id) REFERENCES participations(tenant_id, id)",
        "orders: FOREIGN KEY (tenant_id, verdict_id) REFERENCES verdicts(tenant_id, id)",
        "participations: FOREIGN KEY (tenant_id, invitation_id) REFERENCES invitations(tenant_id, id)",
        "participations: FOREIGN KEY (tenant_id, marketplace_id) REFERENCES marketplaces(tenant_id, id)",
        "referrals: FOREIGN KEY (tenant_id, offering_id) REFERENCES offerings(tenant_id, id)",
        "referrals: FOREIGN KEY (tenant_id, order_id) REFERENCES orders(tenant_id, id)",
        // R2a (0070): a referral names the policy version it was evaluated under — one its asset's own tenant had.
        // MATCH SIMPLE: a row from before R2a names none and checks nothing, which is what it is.
        "referrals: FOREIGN KEY (tenant_id, policy_asset_id, policy_version) REFERENCES asset_policies(tenant_id, asset_id, version)",
        // SPEC-0005 W3 (0060) — a seat invitation is for an asset of its own
        // tenant, and the seat it became is that tenant's AND THE ACCEPTING
        // PERSON'S: the house's three columns against `seats_tenant_id_user_key`
        // (addendum 1, ruling 12), as a decision and an attestation name a seat.
        // Nullable until accepted — MATCH SIMPLE — and the accepted-shape CHECK
        // is what makes an accepted row carry both.
        "seat_invitations: FOREIGN KEY (tenant_id, asset_id) REFERENCES assets(tenant_id, id)",
        "seat_invitations: FOREIGN KEY (tenant_id, seat_id, accepted_by) REFERENCES seats(tenant_id, id, user_id)",
        // SPEC-0005 C1a — a seat is on an asset of its OWN tenant. This edge is
        // what refuses the forged route: a seat naming another tenant's asset
        // passes the policy (its tenant is the context's) and stops here.
        "seats: FOREIGN KEY (tenant_id, asset_id) REFERENCES assets(tenant_id, id)",
      ]);
    });

    /*
     * The proofs below are CONSTRAINT proofs, not behaviour proofs: they run as
     * the owner, which is BYPASSRLS, and so deliberately bypass both the module
     * layer and RLS. That is the point. Everything the app does already passes
     * — `WITH CHECK` pins `tenant_id`, and the module looks parents up under
     * tenant context — so a test driven through the app could never tell
     * whether the constraint existed. These are the writers RLS does not
     * police, which is the whole reason ADR-0015 exists.
     */
    it("refuses a row whose tenant_id names no tenant", async () => {
      // The invisible-row class. Without the FK this insert SUCCEEDS and the
      // row is unreachable forever: no tenant context will ever match it, so
      // nothing reads it back to notice it is there.
      await expect(
        owner.query(
          `insert into marketplaces (tenant_id, name, slug)
           values ('00000000-0000-4000-8000-000000000000', 'ghost', $1)`,
          [`fk-ghost-${Date.now()}`],
        ),
      ).rejects.toThrow(/marketplaces_tenant_id_tenants_id_fk|violates foreign key/i);
    });

    /*
     * The cross-tenant proof lives in issuance-schema.test.ts, which seeds two
     * tenants with an entity and asset each. Written there rather than here
     * with a "skip if nothing is seeded" guard: a test that quietly passes when
     * its fixture is missing is the same false green this sweep keeps finding.
     */
  });

  /*
   * A8 — VERIFIED STANDING CANNOT EXIST WITHOUT THE JURISDICTION IT WAS GRANTED
   * IN. Two constraints, two DIFFERENT SHAPES, and the difference is the point.
   *
   * EVERY PROOF HERE RUNS INSIDE A TRANSACTION THAT ALWAYS ROLLS BACK
   * (workflow rule 10). These are the case rule 3 does not cover: a privilege
   * test can assert the privilege instead of attempting the act, but a
   * constraint's REFUSAL *is* the assertion, so the attempt has to be made — and
   * when the constraint regresses that attempt SUCCEEDS and leaves the row
   * behind. Twice now such a row then blocked the constraint from being
   * restored, turning a two-second check into a hunt. Re-running these must
   * leave zero rows, and `leavesNothing` below asserts exactly that.
   */
  describe("A8: no verified standing without a jurisdiction", () => {
    const insertParticipation = `insert into participations
        (tenant_id, marketplace_id, user_id, invitation_id, jurisdiction, verified_at)
      values ($1, $2, $3, $4, $5, $6)`;

    describe("participations: a BICONDITIONAL — both fields or neither", () => {
      it("refuses standing with no jurisdiction", async () => {
        // The row that makes `evaluate` report SUBJECT_JURISDICTION_UNDECLARED
        // for someone who IS verified: a refusal that reads as the investor's
        // fault, for a row the platform got wrong.
        await rolledBack(async (tx) => {
          const f = await seed(tx, "verified-only");
          await expect(
            tx.query(insertParticipation, [
              f.tenantId,
              f.marketplaceId,
              f.userId,
              f.invitationId,
              null,
              new Date(),
            ]),
          ).rejects.toThrow(/participations_verified_with_jurisdiction/);
        });
      });

      it("refuses a jurisdiction with no standing", async () => {
        // The other direction, and it is what makes this a biconditional rather
        // than the implication `kyc_cases` gets. A jurisdiction on an unverified
        // participation is a country nobody asserted — snapshotted from nothing.
        await rolledBack(async (tx) => {
          const f = await seed(tx, "jurisdiction-only");
          await expect(
            tx.query(insertParticipation, [
              f.tenantId,
              f.marketplaceId,
              f.userId,
              f.invitationId,
              "GB",
              null,
            ]),
          ).rejects.toThrow(/participations_verified_with_jurisdiction/);
        });
      });

      it("admits both-null (joined, unverified) and both-set (verified)", async () => {
        // The POSITIVE half, and it is not decoration: a constraint that refuses
        // everything also passes both tests above. These two states are the ones
        // redemption and `applyCaseOutcome` actually write.
        await rolledBack(async (tx) => {
          const f = await seed(tx, "both");
          await expect(
            tx.query(insertParticipation, [
              f.tenantId,
              f.marketplaceId,
              f.userId,
              f.invitationId,
              null,
              null,
            ]),
          ).resolves.toBeDefined();
        });

        await rolledBack(async (tx) => {
          const f = await seed(tx, "both-set");
          await expect(
            tx.query(insertParticipation, [
              f.tenantId,
              f.marketplaceId,
              f.userId,
              f.invitationId,
              "GB",
              new Date(),
            ]),
          ).resolves.toBeDefined();
        });
      });
    });

    describe("kyc_cases: an IMPLICATION — approved implies a jurisdiction, and no more", () => {
      const insertCase = `insert into kyc_cases
          (tenant_id, user_id, provider_ref_hash, status, jurisdiction, decided_at)
        values ($1, $2, $3, $4, $5, $6)`;

      it("refuses an approved case with no jurisdiction", async () => {
        await rolledBack(async (tx) => {
          const f = await seed(tx, "approved-bare");
          await expect(
            tx.query(insertCase, [
              f.tenantId,
              f.userId,
              "a8-approved-bare",
              "approved",
              null,
              new Date(),
            ]),
          ).rejects.toThrow(/kyc_cases_approved_has_jurisdiction/);
        });
      });

      it("ADMITS a rejected case carrying a jurisdiction", async () => {
        /*
         * THE ASYMMETRY, AND THE SHARPEST TEST IN THIS FILE.
         *
         * The provider answered the question and then refused the person. That
         * answer is evidence worth keeping, and `decideCase` writes
         * `input.jurisdiction ?? null` on EITHER outcome — so this is a state
         * the shipped code reaches, not a hypothetical.
         *
         * Without this line, someone "tightening" the implication into a
         * biconditional — `(status = 'approved') = (jurisdiction is not null)`,
         * which reads tidier and matches the participations constraint twelve
         * lines up — would start refusing correct rows at a webhook, in
         * production, to a caller that responds by retrying harder. Every other
         * test in this describe would stay green.
         *
         * #71 shipped prose saying "biconditional" over SQL that was half of
         * one. This is the mirror-image error, and it is the more expensive
         * direction: an over-loose constraint admits a bad row, an over-tight
         * one refuses a good one.
         */
        await rolledBack(async (tx) => {
          const f = await seed(tx, "rejected-with-jurisdiction");
          await expect(
            tx.query(insertCase, [
              f.tenantId,
              f.userId,
              "a8-rejected-with-jurisdiction",
              "rejected",
              "GB",
              new Date(),
            ]),
          ).resolves.toBeDefined();
        });
      });

      it("admits an open case with no jurisdiction, which is how every case starts", async () => {
        await rolledBack(async (tx) => {
          const f = await seed(tx, "open");
          await expect(
            tx.query(insertCase, [f.tenantId, f.userId, "a8-open", "open", null, null]),
          ).resolves.toBeDefined();
        });
      });
    });

    it("leaves NOTHING behind — the rule-10 assertion, not a hope", async () => {
      /*
       * Every attempt above ran inside `begin … rollback`, so re-running this
       * file must leave zero rows. Asserted rather than assumed, because the
       * failure mode is silent: a constraint that regresses makes the refusal
       * tests SUCCEED at writing, and the row they leave is what blocks the
       * constraint from being restored afterwards.
       *
       * Matched on the `a8-` fixture prefix, which nothing else in this
       * repository uses. Two arms were added with the domain proofs below,
       * so the census names every table these fixtures write to rather than
       * inferring it from the tenant they hang off.
       */
      const { rows } = await owner.query<{ table_name: string; n: number }>(
        `select 'tenants' as table_name, count(*)::int as n from tenants where slug like 'a8-%'
         union all
         select 'users', count(*)::int from users where email like 'a8-%@example.invalid'
         union all
         select 'participations', count(*)::int from participations p
           join tenants t on t.id = p.tenant_id where t.slug like 'a8-%'
         union all
         select 'kyc_cases', count(*)::int from kyc_cases k
           join tenants t on t.id = k.tenant_id where t.slug like 'a8-%'
         union all
         select 'legal_entities', count(*)::int from legal_entities l
           join tenants t on t.id = l.tenant_id where t.slug like 'a8-%'
         union all
         select 'offerings', count(*)::int from offerings o
           join tenants t on t.id = o.tenant_id where t.slug like 'a8-%'
         order by 1`,
      );
      expect(rows.filter((r) => r.n !== 0), "fixture rows surviving a rolled-back proof").toEqual([]);
    });
  });

  /*
   * THE TWO BELTS — domains the database did not hold, and the code did.
   *
   * Both were unreachable through the app: `legal_entities.jurisdiction` is
   * validated by `jurisdictionField()` at its one writer, and `offerings.status`
   * is only ever written as a literal by its module. Closed anyway, and the
   * reason is the same one `users` taught: "the module is the only writer" is an
   * assumption, and an import tool, a seed script or a restore makes it false
   * without anything noticing.
   *
   * Rule 10 throughout — every attempt inside `begin … rollback`, and the census
   * below proves it.
   */
  describe("the declared domains, enforced by the database", () => {
    it("REFUSES a legal entity whose jurisdiction is not two upper-case letters", async () => {
      // Two comments claimed the DB carried this shape on every column storing a
      // jurisdiction. It carried it on two of three, and this was the third.
      await rolledBack(async (tx) => {
        const f = await seed(tx, "entity-shape");
        await expect(
          tx.query(
            `insert into legal_entities (tenant_id, legal_name, entity_kind, jurisdiction)
             values ($1, 'Bad Jurisdiction Ltd', 'company', $2)`,
            [f.tenantId, "gb"],
          ),
        ).rejects.toThrow(/legal_entities_jurisdiction_shape/);
      });
    });

    it("admits the stored form, so the constraint is not simply refusing everything", async () => {
      // The positive half. Without it a CHECK of `false` passes the test above.
      await rolledBack(async (tx) => {
        const f = await seed(tx, "entity-ok");
        await expect(
          tx.query(
            `insert into legal_entities (tenant_id, legal_name, entity_kind, jurisdiction)
             values ($1, 'Good Jurisdiction Ltd', 'company', 'GB')`,
            [f.tenantId],
          ),
        ).resolves.toBeDefined();
      });
    });

    it("REFUSES an offering status outside the declared domain", async () => {
      /*
       * The one with a mechanism. `listVisibleOfferings` sums allocation over
       * `inArray(offerings.status, [...PUBLISHED_STATUSES])`, so a status outside
       * the union raises nothing — it drops out of the filter, the offering stops
       * counting toward the total, and Σ tokens_offered can exceed total_supply.
       * ADR-0012 invariant 1, defeated by a value nobody declared.
       */
      await rolledBack(async (tx) => {
        const f = await seedOffering(tx, "status-bad");
        await expect(
          tx.query(
            `insert into offerings
               (tenant_id, marketplace_id, asset_id, name, price_per_token_minor, tokens_offered, status)
             values ($1, $2, $3, 'Bad Status', 1000, 10, 'cancelled')`,
            [f.tenantId, f.marketplaceId, f.assetId],
          ),
        ).rejects.toThrow(/offerings_status_check/);
      });
    });

    it("ADMITS a draft, which the published-set filter deliberately excludes", async () => {
      /*
       * THE SHARP ONE. `PUBLISHED_STATUSES` is `live|paused|completed` — what the
       * SUM selects. The DOMAIN is what the column may hold, and `draft` is a
       * legitimate value the sum excludes on purpose.
       *
       * Pinning the narrower set here would have refused every draft ever
       * written, and every other test in this describe would have stayed green.
       * Same asymmetry as #78's implication-versus-biconditional, in the same
       * expensive direction: an over-tight constraint refuses correct data.
       */
      await rolledBack(async (tx) => {
        const f = await seedOffering(tx, "status-draft");
        await expect(
          tx.query(
            `insert into offerings
               (tenant_id, marketplace_id, asset_id, name, price_per_token_minor, tokens_offered, status)
             values ($1, $2, $3, 'A Draft', 1000, 10, 'draft')`,
            [f.tenantId, f.marketplaceId, f.assetId],
          ),
        ).resolves.toBeDefined();
      });
    });

    it("leaves no jurisdiction column without a shape check", async () => {
      /*
       * The census, and it is what keeps the three honest now that the exported
       * constant is gone (#83). It could never have been their single source
       * anyway — `schema.ts` cannot import from `compliance`, the dependency runs
       * the other way — so this asks the live catalogue instead of a shared
       * string, which is the whole of rule 15.
       *
       * A THIN ARM on the currency census twenty lines up: same query, two
       * substitutions.
       *
       * ITS LIMIT, STATED. `like '%[A-Z]{2}%'` is substring containment, so it
       * pins the CLASS rather than the exact regex, and it only sees columns
       * NAMED jurisdiction. It does not mistake #78's presence constraints for
       * shape ones — neither `participations_verified_with_jurisdiction` nor
       * `kyc_cases_approved_has_jurisdiction` contains that substring — and
       * `[A-Z]{3}` does not contain `[A-Z]{2}`, so a currency check cannot
       * satisfy it either.
       */
      const { rows } = await owner.query<{ column: string }>(
        `select c.relname || '.' || a.attname as column
           from pg_class c
           join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
          where c.relnamespace = 'public'::regnamespace
            and c.relkind = 'r'
            and a.attname like '%jurisdiction%'
            and not exists (
              select 1 from pg_constraint con
               where con.conrelid = c.oid
                 and con.contype = 'c'
                 and a.attnum = any(con.conkey)
                 and pg_get_constraintdef(con.oid) like '%[A-Z]{2}%'
            )
          order by 1`,
      );
      expect(rows.map((r) => r.column), "jurisdiction columns with no shape CHECK").toEqual([]);
    });
  });

  describe("B12: the issuance tables enter the substrate with full posture", () => {
    for (const table of ["legal_entities", "assets"]) {
      it(`${table}: the runtime role holds exactly SELECT, INSERT, UPDATE, DELETE`, async () => {
        // has_table_privilege, not an attempted write: if a privilege ever
        // widens, an attempt-based test would SUCCEED and leave the row it was
        // meant to prove impossible. Mutation-free (CLAUDE.md workflow 3).
        const { rows } = await app.query(
          `select
             has_table_privilege(current_user, $1, 'SELECT')     as sel,
             has_table_privilege(current_user, $1, 'INSERT')     as ins,
             has_table_privilege(current_user, $1, 'UPDATE')     as upd,
             has_table_privilege(current_user, $1, 'DELETE')     as del,
             has_table_privilege(current_user, $1, 'TRUNCATE')   as trunc,
             has_table_privilege(current_user, $1, 'REFERENCES') as refs`,
          [table],
        );
        expect(rows[0]).toEqual({
          sel: true,
          ins: true,
          upd: true,
          del: true,
          // TRUNCATE bypasses RLS entirely and REFERENCES lets a role wire
          // constraints to the table; neither belongs to a request handler.
          trunc: false,
          refs: false,
        });
      });

      it(`${table}: RLS is enabled AND forced`, async () => {
        // Covered generically by the drift guard above, but stated per table so
        // a failure names which one regressed.
        const { rows } = await owner.query(
          `select relrowsecurity, relforcerowsecurity from pg_class
            where oid = ('public.' || $1)::regclass`,
          [table],
        );
        expect(rows[0].relrowsecurity, "ENABLE ROW LEVEL SECURITY").toBe(true);
        expect(rows[0].relforcerowsecurity, "FORCE ROW LEVEL SECURITY").toBe(true);
      });
    }
  });

  /**
   * SPEC-0004 C21/C23 — the chain service's role, and the two-writer boundary.
   *
   * ADR-0010 separated migration from runtime because one credential that can do
   * everything is one compromise away from doing everything. SPEC-0004 applies
   * that a second time: the chain service is a SEPARATE PROCESS holding chain
   * keys (ADR-0017/0019), so it gets its own role rather than `fiamora_app`'s —
   * which would have handed a key-bearing sidecar every table in SPEC-0003.
   *
   * THE GUARD READS THE LIVE CATALOGUE, NEVER A MIRROR (iron rule 15). It asks
   * `information_schema.role_table_grants` for the WHOLE matrix — every grant
   * either role holds on any `chain_*` table, plus every grant the chain role
   * holds anywhere else — and compares that one answer against the ruled shape.
   * It is not a list of tables checked against a list of tables: the query's
   * FROM clause is the database, and a table added tomorrow appears in the
   * result whether or not anybody remembered to name it here.
   *
   * That shape matters for the failure this guard exists to catch. A widening is
   * almost never "someone edited the expected list"; it is a `GRANT` in a
   * migration nobody re-read. Enumerating from the catalogue means the new grant
   * shows up as an extra row, and an extra row is a failure.
   */
  describe("SPEC-0004 C21/C23: the chain service's role holds exactly its ruled grants", () => {
    /**
     * The ruled matrix, and every asymmetry in it is a decision.
     *
     *   `fiamora_app` — SELECT on all seven, plus INSERT on `chain_jobs` and
     *   nothing more. The app renders the chain panel and the investor's
     *   holdings line, and it ENQUEUES (C25); the watcher is the only writer of
     *   a chain-derived fact (C23), and this is where that stops being a
     *   convention and becomes a privilege. The outbox is not a chain-derived
     *   fact — it is what the app asked for — which is why the one write it
     *   holds is there and why it is INSERT and not UPDATE.
     *
     *   `fiamora_chain` — SELECT+INSERT+UPDATE on the six reconciliation
     *   tables, and SELECT+INSERT only on `chain_holdings_events`, which is
     *   append-only (C19) under the same posture iron rule 3 gives `events` and
     *   `verdicts`: a correction is a compensating row, never an UPDATE of the
     *   row that was wrong.
     *
     * Neither role holds DELETE, TRUNCATE or REFERENCES anywhere here. TRUNCATE
     * bypasses RLS outright and REFERENCES lets a role wire constraints onto the
     * table; neither belongs to a request handler or to a sidecar.
     */
    const RECONCILIATION = [
      "chain_asset_seats",
      "chain_assets",
      "chain_investor_accounts",
      "chain_issuer_accounts",
      "chain_jobs",
      "chain_settlement_legs",
      "chain_settlements",
    ] as const;
    /**
     * The two append-only tables: the holdings projection (C19) and the
     * evidence table (#104). Both hold facts that a correction ADDS to rather
     * than rewrites, and both carry that as a grant rather than a convention.
     */
    const APPEND_ONLY = ["chain_evidence", "chain_events", "chain_holdings_events"] as const;
    /** The outbox — the one table the app writes to, and only by INSERT. */
    const OUTBOX = "chain_jobs";
    /**
     * The service's self-report (#108). Grouped with the reconciliation tables
     * for grants — SELECT for the app, write for the service — but it is not one
     * of them: it has no tenant column, and it is overwritten rather than
     * accumulated. See the migration's header for why that class differs.
     */
    const SELF_REPORT = "chain_service_status";
    /**
     * THE ONE TABLE THE APP CANNOT SEE AT ALL — ruling 23, migration 0034.
     *
     * `chain_account_states` holds the prover's cached account state: sealed at
     * the application layer, but plaintext-equivalent BALANCE STATE once opened,
     * and openable by anything holding the master seed. Every other chain table
     * is a fact about what happened; this one is the material a proof is built
     * from, so it sits inside the sidecar's custody boundary and the request
     * handler is not in it.
     *
     * So the app gets NOTHING — not INSERT, and deliberately not even SELECT,
     * which is the exception that makes this its own class rather than a
     * reconciliation table. If a `fiamora_app` row ever appears for this table,
     * the boundary has moved and it was not this ruling that moved it.
     */
    const CHAIN_ONLY = ["chain_account_states"] as const;
    /**
     * THE INTERPRETER'S CURSOR — out of `CHAIN_ONLY` since SPEC-0005 C3 (0057,
     * the ruling of 4 Oct). The app holds SELECT on the table and its one
     * policy keeps that to the interpreter's row; the watcher's row stays the
     * service's. The row-level half is asserted where it can be read — "C3
     * (0057): the app reads the interpreter's cursor row and no other" below.
     */
    const INTERPRETER_CURSOR = "chain_watcher_cursor";
    /**
     * A PERSON'S HAND ON A SETTLEMENT — SPEC-0005 chain chore 4, ruling 9.2
     * (0063). The class the other way round from the reconciliation tables: the
     * app WRITES it, by INSERT alone, and the chain role READS it, by SELECT
     * alone. 0027's sibling — the desk telling the engine a fact it may never
     * revise — so the app's two letters are the outbox's, and the chain role's
     * one is the whole of the interpreter's question: does a hand stand here?
     */
    const MEDIATION_HANDS = "chain_mediation_hands";
    /**
     * A PLATFORM SEAT'S ACT ON A STOPPED JOB — SPEC-0005 chain chore 5 (0069).
     * The app READS it, by SELECT alone, and writes it never: the two SECURITY
     * DEFINER doors, `platform_retry_job` and `platform_retire_job`, are the one
     * way a row arrives. The chain role holds NOTHING — the gateway never reads
     * an act (a retired job is the yield's shape, which it never claims) — so
     * the absence of a `fiamora_chain` row is the assertion.
     */
    const JOB_ACTS = "chain_job_acts";

    it("holds exactly the ruled matrix on the chain tables, and the app holds SELECT alone", async () => {
      const { rows } = await owner.query<{
        grantee: string;
        table_name: string;
        privs: string;
      }>(
        `select g.grantee, g.table_name,
                string_agg(g.privilege_type, ',' order by g.privilege_type) as privs
           from information_schema.role_table_grants g
           join pg_class c on c.oid = ('public.' || g.table_name)::regclass
          where g.table_schema = 'public'
            and c.relnamespace = 'public'::regnamespace
            and c.relkind = 'r'
            and g.table_name like 'chain\\_%'
            and g.grantee in ('fiamora_app', 'fiamora_chain')
          group by g.grantee, g.table_name
          order by g.grantee, g.table_name`,
      );

      const expected = [
        ...[...RECONCILIATION, ...APPEND_ONLY, SELF_REPORT, INTERPRETER_CURSOR, MEDIATION_HANDS, JOB_ACTS]
          .slice()
          .sort()
          .map((t) => ({
            grantee: "fiamora_app",
            table_name: t,
            // THE OUTBOX IS THE ONE EXCEPTION, and it is a ruling rather than a
            // convenience (SPEC-0004 PR 2, migration 0027). C25 requires the app
            // to enqueue; C21's SELECT-only clause names "the projection and the
            // reconciliation tables", which `chain_jobs` is neither — it holds
            // app-authored intent, not a chain-derived fact.
            //
            // INSERT ALONE. `queued -> running -> done | failed` is UPDATE and
            // stays the service's, so C23 is untouched; DELETE is granted to
            // nobody. If this row ever reads INSERT,SELECT,UPDATE the outbox has
            // acquired a second writer of its state machine.
            privs: t === OUTBOX || t === MEDIATION_HANDS ? "INSERT,SELECT" : "SELECT",
          })),
        // NO `fiamora_app` ENTRY FOR `CHAIN_ONLY` — the absence is the assertion.
        // The query sweeps every `chain\_%` table for both roles, so a grant
        // appearing there shows up as an unexpected row rather than as silence.
        // AND NO `fiamora_chain` ENTRY FOR `JOB_ACTS` (chain chore 5): the
        // gateway never reads an act, and a grant there would be a row.
        ...[...RECONCILIATION, ...APPEND_ONLY, ...CHAIN_ONLY, SELF_REPORT, INTERPRETER_CURSOR, MEDIATION_HANDS]
          .slice()
          .sort()
          .map((t) => ({
            grantee: "fiamora_chain",
            table_name: t,
            privs: t === MEDIATION_HANDS
              ? "SELECT"
              : (APPEND_ONLY as readonly string[]).includes(t)
                ? "INSERT,SELECT"
                : "INSERT,SELECT,UPDATE",
          })),
      ];

      expect(rows, "the live grant matrix on the chain tables").toEqual(expected);
    });

    /**
     * SPEC-0005 C3, THE RULING OF 4 OCTOBER (option 1; migration 0057): the app
     * may read THE INTERPRETER'S ROW of the cursor, and nothing else of it. The
     * auditor's question — as at which block is the register complete? — is one
     * only that row answers; the watcher's row stays the service's.
     *
     * READ, NOT ATTEMPTED AS A WRITE (rule 3): the reads are the grant's own
     * acts; the write privileges are asked of the catalogue. Both rows are
     * planted — the watcher's to WIN (rule 16): with no watcher row, "returns
     * none" would pass whatever the policy said. Held and put back (the
     * harness): the cursor is one global row per name.
     */
    it("C3 (0057): the app reads the interpreter's cursor row and no other — SELECT alone", async () => {
      const held = await holdCursor({
        interpreter: { block: 8_000_400n, at: new Date("2026-10-04T12:00:00Z") },
        watcher: { block: 8_000_999n, at: new Date("2026-10-04T12:01:00Z") },
      });
      try {
        const interpreter = await app.query(`select last_finalized_block from chain_watcher_cursor where id = 'interpreter'`);
        expect(interpreter.rows.map((r) => String(r.last_finalized_block)), "the interpreter's row, as the app reads it").toEqual(["8000400"]);
        const watcher = await app.query(`select last_finalized_block from chain_watcher_cursor where id = 'watcher'`);
        expect(watcher.rows, "the watcher's row stays the service's").toEqual([]);
        const all = await app.query(`select id from chain_watcher_cursor`);
        expect(all.rows.map((r) => r.id), "the whole table, as the app sees it").toEqual(["interpreter"]);
      } finally {
        await held.release();
      }
      const { rows } = await owner.query<{ privilege_type: string }>(
        `select privilege_type from information_schema.role_table_grants
          where table_schema = 'public' and table_name = 'chain_watcher_cursor' and grantee = 'fiamora_app'
          order by privilege_type`,
      );
      expect(rows.map((r) => r.privilege_type), "the app's privileges on the cursor").toEqual(["SELECT"]);
    });

    /**
     * C23's other half, and the reason the role exists at all.
     *
     * Stated as its own assertion rather than folded into the matrix above,
     * because the two fail for different reasons and a reader deserves to know
     * which. The matrix regresses when a chain grant widens; THIS regresses when
     * somebody reaches for `fiamora_chain` to make a query against `orders` or
     * `verdicts` work — the exact convenience the separate role was created to
     * refuse. Enumerated from the catalogue, so a table SPEC-0003 gains next
     * month is covered without an edit here.
     */
    it("holds no grant at all on any table outside the chain slice", async () => {
      const { rows } = await owner.query<{ table_name: string; privilege_type: string }>(
        `select g.table_name, g.privilege_type
           from information_schema.role_table_grants g
          where g.table_schema = 'public'
            and g.grantee = 'fiamora_chain'
            and g.table_name not like 'chain\\_%'
          order by g.table_name, g.privilege_type`,
      );
      expect(
        rows.map((r) => `${r.table_name}:${r.privilege_type}`),
        "grants held by fiamora_chain outside the chain slice",
      ).toEqual([]);
    });

    /**
     * The chain tables are new, so the census guard above already covers them
     * generically. Stated per table anyway, for the same reason B12 states it:
     * a generic failure says "some table regressed", and a named one says which.
     */
    for (const table of [...RECONCILIATION, ...APPEND_ONLY, SELF_REPORT, INTERPRETER_CURSOR, MEDIATION_HANDS]) {
      it(`${table}: RLS is enabled AND forced`, async () => {
        const { rows } = await owner.query(
          `select relrowsecurity, relforcerowsecurity from pg_class
            where oid = ('public.' || $1)::regclass`,
          [table],
        );
        expect(rows[0].relrowsecurity, "ENABLE ROW LEVEL SECURITY").toBe(true);
        expect(rows[0].relforcerowsecurity, "FORCE ROW LEVEL SECURITY").toBe(true);
      });
    }

    /**
     * The role is subject to the policies, not exempt from them.
     *
     * `NOBYPASSRLS` is the whole point of giving the sidecar a role instead of a
     * superuser connection, and `rolsuper` implies bypass regardless of the
     * flag — so both are asserted. Mutation-free: this reads `pg_roles`, it does
     * not attempt a cross-tenant read to see what happens.
     */
    it("is neither a superuser nor granted BYPASSRLS", async () => {
      const { rows } = await owner.query(
        `select rolsuper, rolbypassrls, rolcreatedb, rolcreaterole
           from pg_roles where rolname = 'fiamora_chain'`,
      );
      expect(rows, "the fiamora_chain role must exist").toHaveLength(1);
      expect(rows[0]).toEqual({
        rolsuper: false,
        rolbypassrls: false,
        rolcreatedb: false,
        rolcreaterole: false,
      });
    });

    /**
     * Owning a table bypasses RLS without FORCE, and this migration sets FORCE —
     * but ownership would also carry an implicit right to ALTER the policies
     * away, which no runtime role should hold. Asked of the catalogue.
     */
    it("owns none of the tables it writes", async () => {
      const { rows } = await owner.query<{ relname: string }>(
        `select c.relname from pg_class c
           join pg_roles r on r.oid = c.relowner
          where c.relnamespace = 'public'::regnamespace
            and c.relkind = 'r'
            and r.rolname = 'fiamora_chain'
          order by 1`,
      );
      expect(rows.map((r) => r.relname), "tables owned by fiamora_chain").toEqual([]);
    });
  });

  /**
   * SPEC-0004 C17 — the origin/order biconditional, proved by attempt.
   *
   * `chain_settlements.origin` says who raised the settlement, and the whole
   * point of the column is that an EXTERNAL settlement — one a stranger raised
   * against one of our assets (C36a) — has no order behind it, because Fiamora
   * did not raise it. So `order_id` is nullable, and a nullable column is where
   * a modelling claim goes to die quietly: nothing stops a `platform` row with
   * no order, and nothing stops an `external` row that points at one.
   *
   * Both would be silent. A platform settlement with no order is a settlement
   * whose verdict trail begins nowhere; an external settlement carrying an order
   * is our own order relabelled as a stranger's, which is the provenance the
   * refusal arc reads to decide whether to drive a revert.
   *
   * WHY ATTEMPTED RATHER THAN ASSERTED. Workflow rule 3 keeps *privilege* tests
   * mutation-free by asking `has_table_privilege` instead of trying the act.
   * A CHECK constraint is the case rule 3 does not cover: the refusal IS the
   * assertion, so the attempt has to be made — and rule 10 is what that costs.
   * Every attempt below runs inside `rolledBack`, and the last test re-runs the
   * whole set and counts the rows left behind. It must be ZERO. Twice before, a
   * regressed constraint let the attempt SUCCEED and the surviving row then
   * blocked the constraint from being restored (ADR-0015's tenant FK,
   * ADR-0016's status CHECK), turning a two-second check into a hunt.
   */
  describe("SPEC-0004 C17: origin and order_id are a BICONDITIONAL, not a convention", () => {
    /** A tenant, its entity/asset chain, and one accepted order to point at. */
    async function seedSettlementParents(client: PoolClient, tag: string) {
      const base = await seedOffering(client, tag);
      const o = await client.query<{ id: string }>(
        `insert into offerings (tenant_id, marketplace_id, asset_id, name, tokens_offered, price_per_token_minor, currency, status)
         values ($1, $2, $3, $4, 1000, 100, 'GBP', 'draft') returning id`,
        [base.tenantId, base.marketplaceId, base.assetId, `c17-${tag}`],
      );
      const p = await client.query<{ id: string }>(
        `insert into participations (tenant_id, marketplace_id, user_id, invitation_id)
         values ($1, $2, $3, $4) returning id`,
        [base.tenantId, base.marketplaceId, base.userId, base.invitationId],
      );
      const ord = await client.query<{ id: string }>(
        `insert into orders (tenant_id, offering_id, participation_id, tokens, price_per_token_minor, currency, client_ref)
         values ($1, $2, $3, 1, 100, 'GBP', $4) returning id`,
        [base.tenantId, (o.rows[0] as { id: string }).id, (p.rows[0] as { id: string }).id, `c17-${tag}`],
      );
      // A settlement names its asset (ruling 30), so the parents now include a
      // chain asset. These tests are about the origin/order biconditional, and
      // the asset must be VALID throughout so that the only thing a refusal can
      // be about is the pair under test.
      const ca = await client.query<{ id: string }>(
        `insert into chain_assets (tenant_id, asset_id, code, supply, burst_state)
         values ($1, $2, $3, 1000, 'complete') returning id`,
        [base.tenantId, base.assetId, `ZZC17${tag.slice(0, 5).toUpperCase()}`],
      );
      return {
        tenantId: base.tenantId,
        orderId: (ord.rows[0] as { id: string }).id,
        chainAssetId: (ca.rows[0] as { id: string }).id,
      };
    }

    const insert = (
      client: PoolClient,
      tenantId: string,
      origin: string,
      orderId: string | null,
      chainAssetId: string,
    ) =>
      client.query(
        `insert into chain_settlements (tenant_id, origin, order_id, chain_asset_id)
         values ($1, $2, $3, $4)`,
        [tenantId, origin, orderId, chainAssetId],
      );

    it("REFUSES a platform settlement with no order behind it", async () => {
      await rolledBack(async (client) => {
        const { tenantId, chainAssetId } = await seedSettlementParents(client, "plat-null");
        await expect(insert(client, tenantId, "platform", null, chainAssetId)).rejects.toThrow(
          /chain_settlements_origin_order_biconditional/,
        );
      });
    });

    it("REFUSES an external settlement that claims one of our orders", async () => {
      await rolledBack(async (client) => {
        const { tenantId, orderId, chainAssetId } = await seedSettlementParents(client, "ext-order");
        await expect(insert(client, tenantId, "external", orderId, chainAssetId)).rejects.toThrow(
          /chain_settlements_origin_order_biconditional/,
        );
      });
    });

    it("ADMITS both legal shapes, so the constraint is not simply refusing everything", async () => {
      // The half a refusal-only test cannot state. A CHECK of `false` passes
      // both tests above and makes the table useless.
      await rolledBack(async (client) => {
        const { tenantId, orderId, chainAssetId } = await seedSettlementParents(client, "both");
        await expect(insert(client, tenantId, "platform", orderId, chainAssetId)).resolves.toBeDefined();
        await expect(insert(client, tenantId, "external", null, chainAssetId)).resolves.toBeDefined();
      });
    });

    it("leaves NOTHING behind — the rule-10 assertion, not a hope", async () => {
      const before = await owner.query<{ n: string }>(`select count(*) as n from chain_settlements`);

      await rolledBack(async (client) => {
        const { tenantId, orderId, chainAssetId } = await seedSettlementParents(client, "sweep");
        await insert(client, tenantId, "platform", null, chainAssetId).catch(() => {});
        await insert(client, tenantId, "external", orderId, chainAssetId).catch(() => {});
        await insert(client, tenantId, "platform", orderId, chainAssetId).catch(() => {});
      });

      const after = await owner.query<{ n: string }>(`select count(*) as n from chain_settlements`);
      expect(
        after.rows[0]!.n,
        "chain_settlements rows surviving the attempt tests — a regressed CHECK leaves the row that blocks its own repair",
      ).toBe(before.rows[0]!.n);
    });
  });

  /*
   * SPEC-0004 R2 / ruling 31 — REFUSE_SETTLEMENT's whole semantics live in DDL.
   *
   * NO DEFENDANT, NO RULEBOOK, NEVER YES. The letter was given three CHECKs
   * rather than three conventions precisely so no writer — this PR's, or one
   * nobody has written yet — can mint a refusal that means something else. That
   * makes the constraints the guard, and rule 15 says a guard nobody has
   * watched fail is a guard nobody has tested.
   *
   * Attempted rather than asserted, for the reason the block above gives: the
   * refusal IS the assertion, so the attempt has to be made. Every one runs
   * inside `rolledBack`, and the last arm counts what survived. It must be ZERO
   * — a regressed CHECK lets the attempt succeed, and the surviving row then
   * blocks the constraint from being restored.
   */
  describe("SPEC-0004 R2: the settlement refusal names nobody, cites nothing, never allows", () => {
    /** A tenant and one user of its own, so a subject EXISTS to wrongly name. */
    async function refusalParents(client: PoolClient, tag: string) {
      const t = await client.query<{ id: string }>(
        `insert into tenants (name, slug) values ($1, $1) returning id`,
        [`r31-${tag}`],
      );
      const u = await client.query<{ id: string }>(
        `insert into users (email) values ($1) returning id`,
        [`r31-${tag}@f.test`],
      );
      return { tenantId: t.rows[0]!.id, userId: u.rows[0]!.id };
    }

    const write = (
      client: PoolClient,
      tenantId: string,
      subjectId: string | null,
      action: string,
      allowed: boolean,
      rulesetVersion: string | null,
    ) =>
      client.query(
        `insert into verdicts (tenant_id, subject_id, action, allowed, reasons,
                               ruleset_version, context)
         values ($1, $2, $3, $4, '[]'::jsonb, $5, '{}'::jsonb)`,
        [tenantId, subjectId, action, allowed, rulesetVersion],
      );

    it("REFUSES a refusal that names a defendant", async () => {
      await rolledBack(async (client) => {
        const { tenantId, userId } = await refusalParents(client, "named");
        await expect(
          write(client, tenantId, userId, "REFUSE_SETTLEMENT", false, null),
        ).rejects.toThrow(/verdicts_settlement_refusal_has_no_subject/);
      });
    });

    it("REFUSES a refusal that cites a rulebook", async () => {
      await rolledBack(async (client) => {
        const { tenantId } = await refusalParents(client, "cited");
        await expect(
          write(client, tenantId, null, "REFUSE_SETTLEMENT", false, "2026-01.1"),
        ).rejects.toThrow(/verdicts_unjudged_has_no_ruleset/);
      });
    });

    it("REFUSES a refusal that allows", async () => {
      await rolledBack(async (client) => {
        const { tenantId } = await refusalParents(client, "allows");
        await expect(
          write(client, tenantId, null, "REFUSE_SETTLEMENT", true, null),
        ).rejects.toThrow(/verdicts_settlement_refusal_never_allows/);
      });
    });

    /*
     * THE OTHER HALF OF THE BICONDITIONAL, and the reason `subject_id` losing
     * its NOT NULL is a STRENGTHENING rather than a relaxation: the column
     * could only refuse a missing subject, and this refuses both mistakes.
     * Without this arm, dropping NOT NULL would be an unguarded widening for
     * every action in the table.
     */
    it("REFUSES any OTHER action that names nobody — the NOT NULL guarantee survives", async () => {
      await rolledBack(async (client) => {
        const { tenantId } = await refusalParents(client, "unnamed");
        await expect(
          write(client, tenantId, null, "INVEST", true, "2026-01.1"),
        ).rejects.toThrow(/verdicts_settlement_refusal_has_no_subject/);
      });
    });

    it("ACCEPTS the lawful refusal — or the letter is unusable", async () => {
      await rolledBack(async (client) => {
        const { tenantId } = await refusalParents(client, "lawful");
        await expect(
          write(client, tenantId, null, "REFUSE_SETTLEMENT", false, null),
        ).resolves.toBeDefined();
      });
    });

    it("leaves ZERO rows behind — every attempt above rolled back (rule 10)", async () => {
      const before = await owner.query<{ n: string }>(
        `select count(*) as n from verdicts where action = 'REFUSE_SETTLEMENT'`,
      );
      await rolledBack(async (client) => {
        const { tenantId, userId } = await refusalParents(client, "sweep");
        await write(client, tenantId, userId, "REFUSE_SETTLEMENT", false, null).catch(() => {});
        await write(client, tenantId, null, "REFUSE_SETTLEMENT", false, "2026-01.1").catch(() => {});
        await write(client, tenantId, null, "REFUSE_SETTLEMENT", true, null).catch(() => {});
        await write(client, tenantId, null, "INVEST", true, "2026-01.1").catch(() => {});
      });

      const after = await owner.query<{ n: string }>(
        `select count(*) as n from verdicts where action = 'REFUSE_SETTLEMENT'`,
      );
      expect(
        after.rows[0]!.n,
        "a regressed CHECK leaves the row that blocks its own repair",
      ).toBe(before.rows[0]!.n);
    });
  });
});
