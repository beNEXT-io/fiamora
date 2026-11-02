import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Pool } from "pg";
import {
  IdentityAlreadyLinkedError,
  InvitationAlreadyRedeemedError,
  InvitationEmailMismatchError,
  InvitationExpiredError,
  InvitationVenueMismatchError,
  UnknownInvitationError,
  createInvitation,
  createOperator,
  declareCategorisation,
  getOrCreateUserFromOidc,
  readInvitationByToken,
  redeemInvitation,
} from "../index";
import { appPool, ownerPool } from "@/db/__tests__/helpers";

/**
 * SPEC-0003 step 2 — invitation, join, participations: B1–B5, B2a, B2b, B5a.
 *
 * Real Postgres as `fiamora_app`. Everything that matters here is a property of
 * the substrate rather than of the code: an invitee has no tenant context, so
 * whether they can read their invitation at all is decided by a policy, and
 * whether redemption creates a tenant is decided by which code path runs.
 * Neither survives a mock.
 */

const TENANT_ONE = "11110000-1111-4111-8111-111111111111";
const TENANT_TWO = "22220000-2222-4222-8222-222222222222";
const OPERATOR = "33330000-3333-4333-8333-333333333333";
const MARKET_ONE = "aaaa1000-0000-4000-8000-000000000001";
const MARKET_TWO = "aaaa2000-0000-4000-8000-000000000002";

/**
 * THE LIVED-IN-DATABASE DECOY (SPEC-0005 C1c, register item R-3). A stranger's
 * operator, with one invitation and one participation of its own, planted
 * beside this file's rows and swept with them. Two assertions here used to
 * count or read a WHOLE table — `participations` after a refused redemption,
 * `invitations` for its token hash — and were right only while this test was
 * alone in the database: `pnpm test` on the founder's database failed on the
 * first (a walkthrough's participations), and a Rust run's leftovers tripped
 * the second (`hash-interp-…` is not sixty-four hex characters). The stranger
 * is planted FIRST, so a whole-table read reaches it first under the heap's
 * order — the decoy wins (rule 16) — and the scoped assertions must look past
 * it.
 */
const STRANGER = "44440000-4444-4444-8444-444444444444";
const STRANGER_USER = "44440000-4444-4444-8444-000000000001";
const STRANGER_MARKET = "aaaa4000-0000-4000-8000-000000000004";
const STRANGER_EMAIL = "inv-stranger@example.invalid";

describe("invitations and participations", () => {
  let owner: Pool;
  let app: Pool;

  beforeAll(() => {
    owner = ownerPool();
    app = appPool();
  });

  async function reset() {
    const tenants = [[TENANT_ONE, TENANT_TWO, STRANGER]];
    await owner.query(`delete from events where tenant_id = any($1::uuid[])`, tenants);
    // Step 3's two tables, ahead of everything they reference. `verdicts` names
    // a tenant and a user, `kyc_cases` the same, so both outlive a naive
    // tenant delete and block it.
    await owner.query(`delete from verdicts where tenant_id = any($1::uuid[])`, tenants);
    await owner.query(`delete from kyc_cases where tenant_id = any($1::uuid[])`, tenants);
    await owner.query(`delete from participations where tenant_id = any($1::uuid[])`, tenants);
    await owner.query(`delete from invitations where tenant_id = any($1::uuid[])`, tenants);
    await owner.query(`delete from marketplaces where tenant_id = any($1::uuid[])`, tenants);
    // By USER, not by tenant: a test makes an operator of its own from the
    // console (R1a) — and a membership, an event or a platform seat left behind
    // there blocks the deletes below with a foreign key nobody was looking for.
    await owner.query(`delete from events where tenant_id in (select id from tenants where slug like 'inv-%')`);
    await owner.query(
      `delete from platform_seats where user_id in (select id from users where email like 'inv-%@example.invalid')`,
    );
    await owner.query(
      `delete from verdicts where subject_id in
         (select id from users where email like 'inv-%@example.invalid')`,
    );
    await owner.query(
      `delete from kyc_cases where user_id in
         (select id from users where email like 'inv-%@example.invalid')`,
    );
    await owner.query(
      `delete from memberships where user_id in
         (select id from users where email like 'inv-%@example.invalid')`,
    );
    await owner.query(`delete from memberships where tenant_id = any($1::uuid[])`, tenants);
    await owner.query(
      `delete from tenants where id not in (select tenant_id from memberships) and slug like 'inv-%'`,
    );
    await owner.query(`delete from tenants where id = any($1::uuid[])`, tenants);
    await owner.query(`delete from users where email like 'inv-%@example.invalid'`);
  }

  beforeEach(async () => {
    await reset();
    await owner.query(
      `insert into tenants (id, name, slug) values ($1,'One','inv-t-one'), ($2,'Two','inv-t-two')`,
      [TENANT_ONE, TENANT_TWO],
    );
    await owner.query(`insert into users (id, email) values ($1,'inv-op@example.invalid')`, [
      OPERATOR,
    ]);
    await owner.query(
      `insert into memberships (tenant_id, user_id, role) values ($1,$3,'owner'), ($2,$3,'owner')`,
      [TENANT_ONE, TENANT_TWO, OPERATOR],
    );
    await owner.query(
      `insert into marketplaces (id, tenant_id, name, slug)
       values ($1,$3,'M One','inv-m-one'), ($2,$4,'M Two','inv-m-two')`,
      [MARKET_ONE, MARKET_TWO, TENANT_ONE, TENANT_TWO],
    );

    // The stranger: an operator of their own, one invitation whose hash is not
    // one this app would write, and one participation — before anything of
    // this test's, so a whole-table read meets the stranger first.
    await owner.query(`insert into tenants (id, name, slug) values ($1,'A Stranger','inv-t-stranger')`, [
      STRANGER,
    ]);
    await owner.query(`insert into users (id, email) values ($1, $2)`, [STRANGER_USER, STRANGER_EMAIL]);
    await owner.query(
      `insert into marketplaces (id, tenant_id, name, slug) values ($1,$2,'M Stranger','inv-m-stranger')`,
      [STRANGER_MARKET, STRANGER],
    );
    const stranger = await owner.query(
      `insert into invitations (tenant_id, marketplace_id, email, token_hash, invited_by, expires_at)
       values ($1,$2,$3,'a-strangers-hash',$4, now() + interval '7 days') returning id`,
      [STRANGER, STRANGER_MARKET, STRANGER_EMAIL, STRANGER_USER],
    );
    await owner.query(
      `insert into participations (tenant_id, marketplace_id, user_id, invitation_id) values ($1,$2,$3,$4)`,
      [STRANGER, STRANGER_MARKET, STRANGER_USER, stranger.rows[0].id],
    );
  });

  afterEach(reset);
  afterAll(async () => {
    await app.end();
    await owner.end();
  });

  const INVITEE = "inv-investor@example.invalid";

  /** An invitation to TENANT_ONE's venue for `email`. */
  async function anInvitation(email = INVITEE, marketplaceId = MARKET_ONE, tenantId = TENANT_ONE) {
    return createInvitation({
      tenantId,
      actorUserId: OPERATOR,
      marketplaceId,
      email,
    });
  }

  /** A signed-in investor, without going near the issuer provisioning path. */
  async function anInvestor(email = INVITEE) {
    const { userId } = await getOrCreateUserFromOidc({
      email,
      subject: `subject-${email}`,
      issuer: "urn:fiamora:stub",
    });
    return userId;
  }

  describe("B1: one IdP identity, one user", () => {
    it("resolves the same email twice to ONE user", async () => {
      // Matching still happens on EMAIL. The partial unique added in this step
      // is a constraint, not a match key — the re-key is the Cognito slice.
      const first = await anInvestor();
      const again = await anInvestor();
      expect(again).toBe(first);

      const { rows } = await owner.query(`select count(*)::int as n from users where email = $1`, [
        INVITEE,
      ]);
      expect(rows[0].n).toBe(1);
    });

    it("refuses a second user carrying the same (issuer, subject)", async () => {
      // The real scenario: an address changes at the IdP, so the same identity
      // arrives with a new email. Before the constraint this silently created a
      // SECOND account — one human, two identities, two sets of participations.
      await anInvestor();

      await expect(
        getOrCreateUserFromOidc({
          email: "inv-other@example.invalid",
          subject: `subject-${INVITEE}`,
          issuer: "urn:fiamora:stub",
        }),
      ).rejects.toThrow(IdentityAlreadyLinkedError);
    });
  });

  describe("B2 / B2a / B2b: the door refuses, and discriminates", () => {
    it("redeems once, and refuses the second attempt", async () => {
      const { token } = await anInvitation();
      const userId = await anInvestor();

      const first = await redeemInvitation({ token, userId, email: INVITEE });
      expect(first.created).toBe(true);

      // A fresh user, so this is a genuinely different attempt rather than the
      // idempotent same-user retry.
      const other = await anInvestor("inv-second@example.invalid");
      await expect(
        redeemInvitation({ token, userId: other, email: "inv-second@example.invalid" }),
      ).rejects.toThrow(InvitationAlreadyRedeemedError);
    });

    it("is idempotent for the SAME user re-submitting", async () => {
      // A double-submit is a retry, not a second relationship.
      const { token } = await anInvitation();
      const userId = await anInvestor();

      const first = await redeemInvitation({ token, userId, email: INVITEE });
      const again = await redeemInvitation({ token, userId, email: INVITEE });

      expect(again.participationId).toBe(first.participationId);
      expect(again.created).toBe(false);
    });

    it("refuses an unknown token", async () => {
      const userId = await anInvestor();
      await expect(
        redeemInvitation({ token: "not-a-real-token", userId, email: INVITEE }),
      ).rejects.toThrow(UnknownInvitationError);
    });

    it("refuses an expired invitation, computed at redemption (B2b)", async () => {
      const { invitationId, token } = await anInvitation();
      const userId = await anInvestor();
      // Backdated at the owner level: there is no application path to an expired
      // invitation, and the point is that expiry is evaluated on READ.
      await owner.query(`update invitations set expires_at = now() - interval '1 day' where id = $1`, [
        invitationId,
      ]);

      await expect(redeemInvitation({ token, userId, email: INVITEE })).rejects.toThrow(
        InvitationExpiredError,
      );
    });

    it("refuses a redemption by a different address, and creates nothing (B2a)", async () => {
      const { token } = await anInvitation();
      const impostor = await anInvestor("inv-impostor@example.invalid");

      await expect(
        redeemInvitation({ token, userId: impostor, email: "inv-impostor@example.invalid" }),
      ).rejects.toThrow(InvitationEmailMismatchError);

      // THIS TEST'S TENANTS, not the table: the stranger's participation stands
      // beside them and is not this test's to count (C1c, R-3).
      const { rows } = await owner.query(
        `select count(*)::int as n from participations where tenant_id = any($1::uuid[])`,
        [[TENANT_ONE, TENANT_TWO]],
      );
      expect(rows[0].n, "a refused redemption must create no participation").toBe(0);
    });

    it("admits the invited address (B2a's other half)", async () => {
      // Without this the refusal above would pass just as happily against a
      // function that refused everyone.
      const { token } = await anInvitation();
      const userId = await anInvestor();

      await expect(redeemInvitation({ token, userId, email: INVITEE })).resolves.toMatchObject({
        created: true,
      });
    });

    it("matches the address case-insensitively", async () => {
      // `users.email` is stored lower-cased; a session carrying the address as
      // typed must not be turned away for capitalisation.
      const { token } = await anInvitation();
      const userId = await anInvestor();

      await expect(
        redeemInvitation({ token, userId, email: INVITEE.toUpperCase() }),
      ).resolves.toMatchObject({ created: true });
    });

    it("refuses a token redeemed against another venue", async () => {
      const { token } = await anInvitation();
      const userId = await anInvestor();

      await expect(
        redeemInvitation({ token, userId, email: INVITEE, marketplaceSlug: "inv-m-two" }),
      ).rejects.toThrow(InvitationVenueMismatchError);
    });
  });

  describe("B3: the invitee reads exactly their own invitation, with no tenant", () => {
    it("resolves one invitation by token and nothing else", async () => {
      const mine = await anInvitation();
      await anInvitation("inv-someone-else@example.invalid");

      const found = await readInvitationByToken(mine.token);
      expect(found?.id).toBe(mine.invitationId);
      expect(found?.email).toBe(INVITEE);
    });

    it("returns nothing for a token that names no invitation", async () => {
      await anInvitation();
      expect(await readInvitationByToken("wrong-token")).toBeNull();
    });

    it("admits exactly one row under the token GUC, as fiamora_app", async () => {
      // The policy itself, asserted below the module. Two invitations exist;
      // the hash of one admits one row, with NO tenant context set.
      const mine = await anInvitation();
      await anInvitation("inv-someone-else@example.invalid");
      const { createHash } = await import("node:crypto");
      const hash = createHash("sha256").update(mine.token).digest("hex");

      const client = await app.connect();
      try {
        await client.query("reset all");
        await client.query(`select set_config('app.invitation_token_hash', $1, false)`, [hash]);
        const { rows } = await client.query(`select id from invitations`);
        expect(rows).toHaveLength(1);
        expect(rows[0].id).toBe(mine.invitationId);
      } finally {
        client.release();
      }
    });

    it("shows nothing with no context at all", async () => {
      await anInvitation();
      const client = await app.connect();
      try {
        await client.query("reset all");
        const { rows } = await client.query(`select id from invitations`);
        expect(rows, "no context, no rows").toHaveLength(0);
      } finally {
        client.release();
      }
    });
  });

  describe("B4: the invitation path creates a participation, never a tenant", () => {
    it("leaves the tenant count unchanged", async () => {
      const { token } = await anInvitation();
      const userId = await anInvestor();
      const before = await owner.query(`select count(*)::int as n from tenants`);

      await redeemInvitation({ token, userId, email: INVITEE });

      const after = await owner.query(`select count(*)::int as n from tenants`);
      expect(after.rows[0].n, "redeeming must not provision a tenant").toBe(before.rows[0].n);

      const memberships = await owner.query(
        `select count(*)::int as n from memberships where user_id = $1`,
        [userId],
      );
      expect(memberships.rows[0].n, "an investor is not staff anywhere").toBe(0);
    });

    // R1a (stop 6): "the ISSUER path still does provision one" is retired with sign-in's branch — no sign-in
    // provisions an operator any more; its inverse, a stranger's sign-in writing nothing, is completion.test's 3.

    it("permits redemption by a person who already owns an operator — arrival order commutative (R1a: the operator made from the console)", async () => {
      // The recovery leg. Permit unambiguous redemption by a person who holds an operator already — arrival order
      // is commutative by design, and B2a's email binding still applies, so a late redemption is exactly as vetted
      // as the happy path. Before R1a a cold sign-in made that operator; now only the console does.
      const userId = await anInvestor();
      const staff = await owner.query(`insert into users (email) values ('inv-staff@example.invalid') returning id`);
      await owner.query(`insert into platform_seats (user_id, note) values ($1, 'the invitations test')`, [staff.rows[0].id]);
      await createOperator({ name: "Inv Cold Ltd", slug: "inv-t-cold", ownerEmail: INVITEE, note: null }, staff.rows[0].id);
      const { token } = await anInvitation();

      await expect(redeemInvitation({ token, userId, email: INVITEE })).resolves.toMatchObject({
        created: true,
      });
    });
  });

  describe("B5: one identity, N venue relationships", () => {
    it("holds participations in two marketplaces at once", async () => {
      const one = await anInvitation(INVITEE, MARKET_ONE, TENANT_ONE);
      const two = await anInvitation(INVITEE, MARKET_TWO, TENANT_TWO);
      const userId = await anInvestor();

      await redeemInvitation({ token: one.token, userId, email: INVITEE });
      await redeemInvitation({ token: two.token, userId, email: INVITEE });

      const parts = await owner.query(
        `select tenant_id from participations where user_id = $1 order by tenant_id`,
        [userId],
      );
      expect(parts.rows.map((r) => r.tenant_id)).toEqual([TENANT_ONE, TENANT_TWO]);

      const people = await owner.query(`select count(*)::int as n from users where email = $1`, [
        INVITEE,
      ]);
      expect(people.rows[0].n, "one human, one identity").toBe(1);
    });

    it("lets a participant read their own participations under withUser alone", async () => {
      // `participations_self_read`, which step 4's offering path stands on:
      // app.user_id set, NO tenant context.
      const { token } = await anInvitation();
      const userId = await anInvestor();
      await redeemInvitation({ token, userId, email: INVITEE });

      const client = await app.connect();
      try {
        await client.query("reset all");
        await client.query(`select set_config('app.user_id', $1, false)`, [userId]);
        const { rows } = await client.query(`select id from participations`);
        expect(rows).toHaveLength(1);
      } finally {
        client.release();
      }
    });
  });

  describe("B5a: categorisation is declared, not assumed", () => {
    it("starts null and takes the declared value", async () => {
      const { token } = await anInvitation();
      const userId = await anInvestor();
      const { participationId, tenantId } = await redeemInvitation({ token, userId, email: INVITEE });

      const before = await owner.query(
        `select investor_category from participations where id = $1`,
        [participationId],
      );
      expect(before.rows[0].investor_category, "null until declared").toBeNull();

      await declareCategorisation({
        participationId,
        userId,
        tenantId,
        investorCategory: "high_net_worth",
      });

      const after = await owner.query(`select investor_category from participations where id = $1`, [
        participationId,
      ]);
      expect(after.rows[0].investor_category).toBe("high_net_worth");
    });

    it("appends CategorisationDeclared, and de-duplicates a repeat", async () => {
      const { token } = await anInvitation();
      const userId = await anInvestor();
      const { participationId, tenantId } = await redeemInvitation({ token, userId, email: INVITEE });

      const declare = { participationId, userId, tenantId, investorCategory: "retail" as const };
      await declareCategorisation(declare);
      await declareCategorisation(declare);

      const { rows } = await owner.query(
        `select payload from events where tenant_id = $1 and type = 'CategorisationDeclared'`,
        [tenantId],
      );
      expect(rows).toHaveLength(1);
      expect(rows[0].payload.investorCategory).toBe("retail");
    });

    it("refuses a category outside compliance's vocabulary", async () => {
      const { token } = await anInvitation();
      const userId = await anInvestor();
      const { participationId, tenantId } = await redeemInvitation({ token, userId, email: INVITEE });

      await expect(
        declareCategorisation({
          participationId,
          userId,
          tenantId,
          investorCategory: "day_trader" as never,
        }),
      ).rejects.toThrow();
    });
  });

  describe("the raw token is never persisted or recorded", () => {
    it("stores only a hash, and keeps the token out of every event payload", async () => {
      // An emailed link is a bearer credential. `events` is append-only, so a
      // token written there could never be removed — only compensated, which
      // does not un-leak it. The database stores a hash so a dump yields nothing
      // usable either.
      const { token } = await anInvitation();

      // THE INVITATION THIS TEST CREATED, by its tenant — never rows[0] of the
      // whole table, which is whatever the heap puts first (C1c, R-3).
      const stored = await owner.query(`select token_hash from invitations where tenant_id = $1`, [
        TENANT_ONE,
      ]);
      expect(stored.rows, "exactly the one invitation this test created").toHaveLength(1);
      expect(stored.rows[0].token_hash).not.toBe(token);
      expect(stored.rows[0].token_hash).toMatch(/^[0-9a-f]{64}$/);

      const columns = await owner.query(
        `select column_name from information_schema.columns
          where table_name = 'invitations' and column_name = 'token'`,
      );
      expect(columns.rows, "there is no raw-token column at all").toHaveLength(0);

      const events = await owner.query(`select payload::text as p from events`);
      for (const row of events.rows) {
        expect(row.p, "no event payload may carry the raw token").not.toContain(token);
      }
    });
  });
});
