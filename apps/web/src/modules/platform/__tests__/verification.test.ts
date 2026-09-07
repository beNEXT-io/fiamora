import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Pool } from "pg";
import { decideCase } from "@/modules/compliance";
import {
  UnknownVerificationCaseError,
  applyCaseOutcome,
  createInvitation,
  getOrCreateUserFromOidc,
  readParticipantStanding,
  redeemInvitation,
  startVerificationForParticipant,
  InvalidRequestError,
} from "../index";
import { ownerPool } from "@/db/__tests__/helpers";

/**
 * SPEC-0003 step 3 — the verification seam: B6 (behaviour half), B7, B8.
 *
 * Real Postgres, because every property here is a property of the substrate: a
 * webhook has no session, so whether it can reach one case and only one is
 * decided by a policy; and whether an approval at one operator leaks to another
 * is decided by tenant scoping, not by a conditional anyone could get right in a
 * mock.
 */

const TENANT_X = "aa110000-1111-4111-8111-111111111111";
const TENANT_Y = "bb220000-2222-4222-8222-222222222222";
const OPERATOR = "cc330000-3333-4333-8333-333333333333";
const VENUE_A = "dd441000-0000-4000-8000-000000000001";
const VENUE_B = "dd442000-0000-4000-8000-000000000002";
const VENUE_Y = "dd443000-0000-4000-8000-000000000003";

const INVESTOR = "ver-investor@example.invalid";

describe("verification", () => {
  let owner: Pool;

  beforeAll(() => {
    owner = ownerPool();
  });

  async function reset() {
    const tenants = [[TENANT_X, TENANT_Y]];
    for (const table of ["events", "verdicts", "kyc_cases", "participations", "invitations"]) {
      await owner.query(`delete from ${table} where tenant_id = any($1::uuid[])`, tenants);
    }
    await owner.query(`delete from marketplaces where tenant_id = any($1::uuid[])`, tenants);
    await owner.query(`delete from memberships where tenant_id = any($1::uuid[])`, tenants);
    await owner.query(`delete from tenants where id = any($1::uuid[])`, tenants);
    await owner.query(`delete from users where email like 'ver-%@example.invalid'`);
  }

  beforeEach(async () => {
    await reset();
    await owner.query(
      `insert into tenants (id, name, slug) values ($1,'X','ver-t-x'), ($2,'Y','ver-t-y')`,
      [TENANT_X, TENANT_Y],
    );
    await owner.query(`insert into users (id, email) values ($1,'ver-op@example.invalid')`, [
      OPERATOR,
    ]);
    await owner.query(
      `insert into memberships (tenant_id, user_id, role) values ($1,$3,'owner'), ($2,$3,'owner')`,
      [TENANT_X, TENANT_Y, OPERATOR],
    );
    await owner.query(
      `insert into marketplaces (id, tenant_id, name, slug)
       values ($1,$4,'A','ver-m-a'), ($2,$4,'B','ver-m-b'), ($3,$5,'Y','ver-m-y')`,
      [VENUE_A, VENUE_B, VENUE_Y, TENANT_X, TENANT_Y],
    );
  });

  afterEach(reset);
  afterAll(async () => {
    await owner.end();
  });

  /** An invited, redeemed participation at `venue`. */
  async function aParticipant(
    tenantId = TENANT_X,
    marketplaceId = VENUE_A,
    email = INVESTOR,
    slug?: string,
  ) {
    const { userId } = await getOrCreateUserFromOidc({
      email,
      subject: `subject-${email}`,
      issuer: "urn:fiamora:stub",
    });
    const { token } = await createInvitation({
      tenantId,
      actorUserId: OPERATOR,
      marketplaceId,
      email,
    });
    const joined = await redeemInvitation({
      token,
      userId,
      email,
      ...(slug ? { marketplaceSlug: slug } : {}),
    });
    return { userId, participationId: joined.participationId };
  }

  /**
   * Starts verification and keeps the reference.
   *
   * It is returned ONCE, at creation, because only a hash is stored — so this is
   * the same "shown once" shape the invitation link has. A test that tried to
   * recover it from the database afterwards could not, which is the property
   * being relied on rather than a limitation being worked around.
   */
  async function aCase(userId: string, participationId: string, tenantId = TENANT_X) {
    const started = await startVerificationForParticipant({ participationId, userId, tenantId });
    expect(started.providerRef, "a new case returns its reference exactly once").not.toBeNull();
    return started.providerRef as string;
  }

  describe("B8: KYC once per operator, never per venue", () => {
    it("serves two venues of ONE tenant from a single open case", async () => {
      const a = await aParticipant(TENANT_X, VENUE_A);
      await aParticipant(TENANT_X, VENUE_B);
      await startVerificationForParticipant({
        participationId: a.participationId,
        userId: a.userId,
        tenantId: TENANT_X,
      });

      // Pressing start from the second venue must find the SAME case. A second
      // one would mean the investor verifying twice for one operator, which B8
      // says is neither required nor possible.
      const second = await startVerificationForParticipant({
        participationId: (await aParticipant(TENANT_X, VENUE_B)).participationId,
        userId: a.userId,
        tenantId: TENANT_X,
      });
      expect(second.existing).toBe(true);

      const { rows } = await owner.query<{ n: number }>(
        `select count(*)::int as n from kyc_cases where tenant_id = $1 and user_id = $2`,
        [TENANT_X, a.userId],
      );
      expect(rows[0]?.n).toBe(1);
    });

    it("lets a SECOND tenant open its own case for the same person", async () => {
      const x = await aParticipant(TENANT_X, VENUE_A);
      const y = await aParticipant(TENANT_Y, VENUE_Y);
      expect(y.userId).toBe(x.userId); // one human, one user row

      await startVerificationForParticipant({
        participationId: x.participationId,
        userId: x.userId,
        tenantId: TENANT_X,
      });
      await startVerificationForParticipant({
        participationId: y.participationId,
        userId: y.userId,
        tenantId: TENANT_Y,
      });

      const { rows } = await owner.query<{ n: number }>(
        `select count(*)::int as n from kyc_cases where user_id = $1`,
        [x.userId],
      );
      // Two operators, two cases: each carries its own CDD obligation and must
      // be able to discharge it. One platform-global case would make one
      // operator's diligence answer for another's.
      expect(rows[0]?.n).toBe(2);
    });

    it("REFUSES a second OPEN case within one tenant", async () => {
      const a = await aParticipant(TENANT_X, VENUE_A);
      await startVerificationForParticipant({
        participationId: a.participationId,
        userId: a.userId,
        tenantId: TENANT_X,
      });

      // A constraint proof: the refusal IS the assertion, so the attempt has to
      // be made. Inside a transaction that ALWAYS rolls back (workflow rule 10),
      // because if the partial unique regresses the insert SUCCEEDS and the row
      // it leaves behind then blocks the constraint from being restored.
      const client = await owner.connect();
      try {
        await client.query("begin");
        await expect(
          client.query(
            `insert into kyc_cases (tenant_id, user_id, provider_ref_hash)
             values ($1, $2, repeat('f', 64))`,
            [TENANT_X, a.userId],
          ),
        ).rejects.toThrow(/kyc_cases_one_open_per_user/);
      } finally {
        await client.query("rollback");
        client.release();
      }

      const { rows } = await owner.query<{ n: number }>(
        `select count(*)::int as n from kyc_cases where tenant_id = $1 and user_id = $2`,
        [TENANT_X, a.userId],
      );
      // Zero rows left by the attempt — the finishing condition rule 10 names.
      expect(rows[0]?.n).toBe(1);
    });
  });

  describe("B7: the outcome is applied through our own contract", () => {
    it("approval stamps verified_at AND jurisdiction, and records an allowing verdict", async () => {
      const a = await aParticipant(TENANT_X, VENUE_A);
      const ref = await aCase(a.userId, a.participationId);

      const result = await applyCaseOutcome({
        providerRef: ref,
        outcome: "approved",
        jurisdiction: "gb", // lower case in, stored form out
      });
      expect(result.stamped).toBe(1);

      const { rows } = await owner.query<{ verified_at: Date | null; jurisdiction: string | null }>(
        `select verified_at, jurisdiction from participations where id = $1`,
        [a.participationId],
      );
      // BOTH or neither. A verified participation with a null jurisdiction makes
      // `evaluate` report SUBJECT_JURISDICTION_UNDECLARED about someone who is in
      // fact verified — a refusal that reads as lawful and is a bug.
      expect(rows[0]?.verified_at).not.toBeNull();
      expect(rows[0]?.jurisdiction).toBe("GB");

      const verdict = await onlyVerdict(TENANT_X, a.userId);
      expect(verdict.action).toBe("GRANT_VERIFICATION");
      expect(verdict.allowed).toBe(true);
      expect(verdict.ruleset_version).toBeNull();

      const { rows: events } = await owner.query<{ type: string }>(
        `select type from events where tenant_id = $1 and type like 'Verification%' order by type`,
        [TENANT_X],
      );
      expect(events.map((e) => e.type)).toEqual(["VerificationApproved", "VerificationStarted"]);
    });

    it("rejection grants nothing AND still records a refusing verdict", async () => {
      const a = await aParticipant(TENANT_X, VENUE_A);
      const ref = await aCase(a.userId, a.participationId);

      const result = await applyCaseOutcome({ providerRef: ref, outcome: "rejected" });
      expect(result.stamped).toBe(0);

      const { rows } = await owner.query<{ verified_at: Date | null }>(
        `select verified_at from participations where id = $1`,
        [a.participationId],
      );
      expect(rows[0]?.verified_at).toBeNull();

      // The case event proves what the provider said; the verdict proves the
      // platform withheld the grant on it. Two different facts, and the trail
      // must not have a hole exactly where the story is "we refused".
      const verdict = await onlyVerdict(TENANT_X, a.userId);
      expect(verdict.allowed).toBe(false);
      expect(verdict.reasons).toEqual(["VERIFICATION_REJECTED"]);
      expect(verdict.ruleset_version).toBeNull();
    });

    it("is idempotent on redelivery — one verdict, one event, one stamp", async () => {
      const a = await aParticipant(TENANT_X, VENUE_A);
      const ref = await aCase(a.userId, a.participationId);

      const first = await applyCaseOutcome({ providerRef: ref, outcome: "approved", jurisdiction: "GB" });
      const second = await applyCaseOutcome({ providerRef: ref, outcome: "approved", jurisdiction: "GB" });

      expect(first.transitioned).toBe(true);
      expect(second.transitioned).toBe(false);

      const { rows: counts } = await owner.query<{ verdicts: number; events: number }>(
        `select
           (select count(*)::int from verdicts where tenant_id = $1 and action = 'GRANT_VERIFICATION') as verdicts,
           (select count(*)::int from events where tenant_id = $1 and type = 'VerificationApproved') as events`,
        [TENANT_X],
      );
      expect(counts[0]).toEqual({ verdicts: 1, events: 1 });
    });

    it("REJECTED-branch redelivery is idempotent too", async () => {
      // Amendment 1's missing half. The original idempotency test redelivered
      // "approved" twice, so the whole refusal path was untested on redelivery —
      // and a refusal is evidence, which makes duplicating or losing it exactly
      // as bad as duplicating or losing a grant.
      const a = await aParticipant(TENANT_X, VENUE_A);
      const ref = await aCase(a.userId, a.participationId);

      await applyCaseOutcome({ providerRef: ref, outcome: "rejected" });
      const second = await applyCaseOutcome({ providerRef: ref, outcome: "rejected" });
      expect(second.transitioned).toBe(false);

      const counts = await countFor(TENANT_X, "GRANT_VERIFICATION", "VerificationRejected");
      expect(counts).toEqual({ verdicts: 1, events: 1 });
      expect(await verifiedAt(a.participationId)).toBeNull();
    });

    it("a CONTRADICTING redelivery changes nothing — rejected, then 'approved'", async () => {
      // The trace that made this a blocker. The verdict dedupes to the REFUSING
      // one and the case refuses to transition — both correct — and then, keyed
      // on the delivered outcome, the stamp would have run anyway: standing that
      // no allowing verdict accounts for, with a null jurisdiction to go with it.
      const a = await aParticipant(TENANT_X, VENUE_A);
      const ref = await aCase(a.userId, a.participationId);
      await applyCaseOutcome({ providerRef: ref, outcome: "rejected" });

      const conflicting = await applyCaseOutcome({
        providerRef: ref,
        outcome: "approved",
        jurisdiction: "GB",
      });

      expect(conflicting.stamped).toBe(0);
      expect(conflicting.converged).toBe(true);
      expect(await verifiedAt(a.participationId)).toBeNull();

      const { rows } = await owner.query<{ verdicts: number; approvedEvents: number }>(
        `select
           (select count(*)::int from verdicts
             where tenant_id = $1 and action = 'GRANT_VERIFICATION') as verdicts,
           (select count(*)::int from events
             where tenant_id = $1 and type = 'VerificationApproved') as "approvedEvents"`,
        [TENANT_X],
      );
      expect(rows[0]).toEqual({ verdicts: 1, approvedEvents: 0 });

      const verdict = await onlyVerdict(TENANT_X, a.userId);
      expect(verdict.allowed, "the refusing verdict must stand").toBe(false);
    });

    it("and the mirror — approved, then a contradicting 'rejected'", async () => {
      const a = await aParticipant(TENANT_X, VENUE_A);
      const ref = await aCase(a.userId, a.participationId);
      await applyCaseOutcome({ providerRef: ref, outcome: "approved", jurisdiction: "GB" });

      const conflicting = await applyCaseOutcome({ providerRef: ref, outcome: "rejected" });
      expect(conflicting.converged).toBe(true);

      // Standing survives: a contradicting delivery cannot revoke a grant any
      // more than it can create one.
      expect(await verifiedAt(a.participationId)).not.toBeNull();

      const { rows } = await owner.query<{ n: number }>(
        `select count(*)::int as n from events
          where tenant_id = $1 and type = 'VerificationRejected'`,
        [TENANT_X],
      );
      // Zero, and this is the assertion the event REFERENCE fix carries: keyed
      // on the delivered outcome it would have minted an unused reference and
      // appended a rejection to an approved case's stream.
      expect(rows[0]?.n).toBe(0);
    });

    it("HEALS a crash between the transition and everything after it", async () => {
      // `decideCase` directly, which is what a crash after the transition leaves
      // behind: a decided case with no verdict, no stamp and no event. The
      // redelivery has to complete it — that is what makes verdict-first
      // ordering safe rather than merely tidy, because the inert state it
      // deliberately leaves must be recoverable.
      const a = await aParticipant(TENANT_X, VENUE_A);
      const ref = await aCase(a.userId, a.participationId);
      const kycCaseId = await caseIdFor(TENANT_X, a.userId);

      await decideCase({
        tenantId: TENANT_X,
        caseId: kycCaseId,
        outcome: "approved",
        jurisdiction: "GB",
      });
      expect(await verifiedAt(a.participationId), "the crash left no standing").toBeNull();

      const healed = await applyCaseOutcome({
        providerRef: ref,
        outcome: "approved",
        jurisdiction: "GB",
      });
      expect(healed.transitioned).toBe(false);
      expect(healed.stamped).toBe(1);
      expect(await verifiedAt(a.participationId)).not.toBeNull();

      const counts = await countFor(TENANT_X, "GRANT_VERIFICATION", "VerificationApproved");
      expect(counts, "healing must land exactly once").toEqual({ verdicts: 1, events: 1 });
    });

    it("heals the same crash on the REJECTED branch", async () => {
      const a = await aParticipant(TENANT_X, VENUE_A);
      const ref = await aCase(a.userId, a.participationId);
      const kycCaseId = await caseIdFor(TENANT_X, a.userId);

      await decideCase({ tenantId: TENANT_X, caseId: kycCaseId, outcome: "rejected" });

      const healed = await applyCaseOutcome({ providerRef: ref, outcome: "rejected" });
      expect(healed.stamped).toBe(0);
      expect(healed.converged).toBe(false);

      const counts = await countFor(TENANT_X, "GRANT_VERIFICATION", "VerificationRejected");
      expect(counts).toEqual({ verdicts: 1, events: 1 });
      expect(await verifiedAt(a.participationId)).toBeNull();
    });

    it("refuses a reference that names no case, disclosing nothing", async () => {
      // A WELL-FORMED body, deliberately. A8 made an approval without a
      // jurisdiction a boundary refusal, so the original call now fails at
      // `parse` — before `readCaseByProviderRef` runs — and this would have gone
      // on passing while testing the schema instead of the lookup. The refusal
      // under test is the UNKNOWN REFERENCE, so everything else about the
      // request has to be valid.
      await expect(
        applyCaseOutcome({ providerRef: "not-a-real-ref", outcome: "approved", jurisdiction: "GB" }),
      ).rejects.toThrow(UnknownVerificationCaseError);
    });

    it("REFUSES an approval that names no jurisdiction, and moves nothing", async () => {
      /*
       * The zod half of A8. Standing is granted IN a jurisdiction and `evaluate`
       * judges on it, so an approval that omits one would stamp a participation
       * that then reports SUBJECT_JURISDICTION_UNDECLARED for someone who is in
       * fact verified — the platform's own error, read as the investor's.
       *
       * A REAL REFERENCE, deliberately. With a made-up one this would pass
       * whether the refinement existed or not, because the lookup refuses first.
       * The case here genuinely resolves, so only the boundary can be what
       * refuses.
       */
      const a = await aParticipant();
      const ref = await aCase(a.userId, a.participationId);

      // A BEFORE/AFTER, not a count of zero: starting a case legitimately
      // records its own verdict, so "no verdicts" would be asserting the fixture
      // away rather than the refusal.
      const verdictsBefore = await verdictCount();

      /*
       * THE ASSERTION NAMES THE BOUNDARY'S OWN WORDS, and the first version of
       * this test did not. It matched `/jurisdiction/i`, which the DATABASE
       * satisfies just as well: strip the refinement entirely and the call still
       * rejects — with `violates check constraint
       * "kyc_cases_approved_has_jurisdiction"`, a string that contains
       * "jurisdiction". The test went green with the thing it existed to prove
       * removed, which is the whole failure this slice is about, reproduced in a
       * test written the same day the rule against it was.
       *
       * Two claims instead: the TYPE, because a boundary refusal is an
       * `InvalidRequestError` while the wall is a driver error; and the exact
       * sentence, which no constraint name can produce.
       */
      await expect(
        applyCaseOutcome({ providerRef: ref, outcome: "approved" }),
      ).rejects.toThrow(InvalidRequestError);
      await expect(applyCaseOutcome({ providerRef: ref, outcome: "approved" })).rejects.toThrow(
        /must carry the jurisdiction it was approved in/,
      );

      // NOTHING MOVED, which is the half that matters. The case is still open,
      // so the provider's next delivery — carrying the jurisdiction — still
      // transitions it. A refusal that half-applied would be worse than none.
      const { rows } = await owner.query<{ status: string }>(
        `select status from kyc_cases where tenant_id = $1`,
        [TENANT_X],
      );
      expect(rows.map((r) => r.status)).toEqual(["open"]);
      expect(await verdictCount(), "a refused approval recorded a verdict").toBe(verdictsBefore);
      expect(await verifiedAt(a.participationId), "a refused approval granted standing").toBeNull();
    });
  });

  describe("standing crosses venues but never tenants", () => {
    it("THE LATE JOINER: venue B after approval via venue A is born verified", async () => {
      const a = await aParticipant(TENANT_X, VENUE_A);
      const ref = await aCase(a.userId, a.participationId);
      await applyCaseOutcome({ providerRef: ref, outcome: "approved", jurisdiction: "GB" });

      // Joining a SECOND venue of the same operator afterwards. No webhook is
      // coming for it — B8 says the case is once per operator — so the standing
      // has to be applied at birth or it never arrives.
      const b = await aParticipant(TENANT_X, VENUE_B);

      const { rows } = await owner.query<{ verified_at: Date | null; jurisdiction: string | null }>(
        `select verified_at, jurisdiction from participations where id = $1`,
        [b.participationId],
      );
      expect(rows[0]?.verified_at).not.toBeNull();
      expect(rows[0]?.jurisdiction).toBe("GB");

      const standing = await readParticipantStanding(b.userId, "ver-m-b");
      expect(standing?.verifiedAt).not.toBeNull();
    });

    it("THE CROSS-TENANT NEGATIVE: approved at X is NOT verified at Y", async () => {
      const x = await aParticipant(TENANT_X, VENUE_A);
      const ref = await aCase(x.userId, x.participationId);
      await applyCaseOutcome({ providerRef: ref, outcome: "approved", jurisdiction: "GB" });

      const y = await aParticipant(TENANT_Y, VENUE_Y);

      const { rows } = await owner.query<{ verified_at: Date | null }>(
        `select verified_at from participations where id = $1`,
        [y.participationId],
      );
      // The tenant-scoping ruling, made testable. Each operator's diligence is
      // its own; one clearing a person says nothing about another's obligation.
      expect(rows[0]?.verified_at).toBeNull();

      const standing = await readParticipantStanding(y.userId, "ver-m-y");
      expect(standing?.verifiedAt).toBeNull();
      expect(standing?.caseStatus).toBeNull();
    });

    it("stamps EVERY participation of the tenant, not just one", async () => {
      const a = await aParticipant(TENANT_X, VENUE_A);
      const b = await aParticipant(TENANT_X, VENUE_B);
      const ref = await aCase(a.userId, a.participationId);

      const result = await applyCaseOutcome({
        providerRef: ref,
        outcome: "approved",
        jurisdiction: "GB",
      });
      expect(result.stamped).toBe(2);

      const { rows } = await owner.query<{ n: number }>(
        `select count(*)::int as n from participations
          where id = any($1::uuid[]) and verified_at is not null`,
        [[a.participationId, b.participationId]],
      );
      expect(rows[0]?.n).toBe(2);
    });
  });

  describe("the raw provider reference is never persisted or recorded", () => {
    it("stores only a hash, and keeps it out of every event and verdict", async () => {
      const a = await aParticipant(TENANT_X, VENUE_A);
      const ref = await aCase(a.userId, a.participationId);
      await applyCaseOutcome({ providerRef: ref, outcome: "approved", jurisdiction: "GB" });

      const { rows } = await owner.query<{ blob: string }>(
        `select coalesce(string_agg(payload::text, ' '), '') ||
                coalesce((select string_agg(context::text, ' ') from verdicts where tenant_id = $1), '')
                as blob
           from events where tenant_id = $1`,
        [TENANT_X],
      );
      // The reference is a credential the webhook presents. An event payload and
      // a verdict context are the two places a value is guaranteed readable
      // forever by anyone who can read the audit trail.
      expect(rows[0]?.blob).not.toContain(ref);

      const { rows: stored } = await owner.query<{ provider_ref_hash: string }>(
        `select provider_ref_hash from kyc_cases where tenant_id = $1`,
        [TENANT_X],
      );
      expect(stored[0]?.provider_ref_hash).toMatch(/^[0-9a-f]{64}$/);
      expect(stored[0]?.provider_ref_hash).not.toBe(ref);
    });
  });

  /*
   * RENAMED, NOT RELAXED — ruling 31. The constraint was
   * `verdicts_grant_has_no_ruleset`; it is now
   * `verdicts_unjudged_has_no_ruleset`, because the rule was never about grants.
   * It always meant "versioned IFF ruleset-judged", and `GRANT_` was simply that
   * family's first genus — `REFUSE_SETTLEMENT` joined it by name.
   *
   * These two tests failed on the rename, which is them working: they pin the
   * constraint by NAME, so a rule quietly re-homed under a different constraint
   * would not have satisfied them. Everything they assert about grants still
   * holds unchanged — a grant carrying a version is refused, and a
   * ruleset-judged action missing one is refused.
   */
  describe("the verdict biconditional holds in BOTH directions", () => {
    it("refuses a grant that carries a ruleset version", async () => {
      const client = await owner.connect();
      try {
        await client.query("begin");
        await expect(
          client.query(
            `insert into verdicts (tenant_id, subject_id, action, allowed, reasons, ruleset_version, context)
             values ($1, $2, 'GRANT_VERIFICATION', true, '[]'::jsonb, '2026-08-19.1', '{}'::jsonb)`,
            [TENANT_X, OPERATOR],
          ),
        ).rejects.toThrow(/verdicts_unjudged_has_no_ruleset/);
      } finally {
        await client.query("rollback");
        client.release();
      }
    });

    it("treats the underscore as a LITERAL, not a wildcard", async () => {
      // The escape proof, and it has to be an ACCEPTANCE test — which is the
      // only shape that can detect this. `_` is LIKE's single-character
      // wildcard, so an unescaped `GRANT_%` matches `GRANTED`, and the CHECK
      // would then demand a null ruleset_version from an action that is not a
      // grant at all. Every refusal test still passes under the wrong pattern,
      // because real grant names contain a real underscore either way.
      //
      // `GRANTED` + a ruleset version is therefore ACCEPTED only if Postgres
      // received `GRANT\_%`. It is rejected under the wildcard, which is what
      // was actually deployed before this fix, and what makes the database
      // disagree with `isGrantAction`'s literal `startsWith("GRANT_")`.
      const client = await owner.connect();
      try {
        await client.query("begin");
        await client.query(
          `insert into verdicts (tenant_id, subject_id, action, allowed, reasons, ruleset_version, context)
           values ($1, $2, 'GRANTED', true, '[]'::jsonb, '2026-08-19.1', '{}'::jsonb)`,
          [TENANT_X, OPERATOR],
        );
      } finally {
        // Rolled back unconditionally: this attempt SUCCEEDS when the code is
        // right, so without the rollback a passing run leaves the row behind
        // (workflow rule 10).
        await client.query("rollback");
        client.release();
      }

      const { rows } = await owner.query<{ n: number }>(
        `select count(*)::int as n from verdicts where tenant_id = $1`,
        [TENANT_X],
      );
      expect(rows[0]?.n, "the accepted insert must leave nothing behind").toBe(0);
    });

    it("refuses a ruleset-judged action MISSING one", async () => {
      // The direction a one-way CHECK would let through. A verdict that cannot
      // say what it was judged against is not evidence of anything.
      const client = await owner.connect();
      try {
        await client.query("begin");
        await expect(
          client.query(
            `insert into verdicts (tenant_id, subject_id, action, allowed, reasons, ruleset_version, context)
             values ($1, $2, 'VIEW_OFFERING', true, '[]'::jsonb, null, '{}'::jsonb)`,
            [TENANT_X, OPERATOR],
          ),
        ).rejects.toThrow(/verdicts_unjudged_has_no_ruleset/);
      } finally {
        await client.query("rollback");
        client.release();
      }

      const { rows } = await owner.query<{ n: number }>(
        `select count(*)::int as n from verdicts where tenant_id = $1`,
        [TENANT_X],
      );
      expect(rows[0]?.n).toBe(0);
    });
  });

  describe("no standing exists that a verdict cannot account for", () => {
    it("leaves every stamped participation covered by a GRANT verdict", async () => {
      const a = await aParticipant(TENANT_X, VENUE_A);
      const b = await aParticipant(TENANT_X, VENUE_B);
      const ref = await aCase(a.userId, a.participationId);
      await applyCaseOutcome({ providerRef: ref, outcome: "approved", jurisdiction: "GB" });

      // The invariant Amendment 2 exists to protect, asserted as a PROPERTY of
      // the data rather than as a claim about control flow: a participation
      // carrying standing that no verdict accounts for is standing nobody can
      // explain, which is the corrupting case.
      //
      // Verdict and stamp cannot share a transaction — `verdicts` belongs to
      // `compliance`, and joining this module's transaction would mean sharing a
      // live handle across a boundary that becomes a gRPC call at extraction
      // (modules/README rule 3; ADR-0016 decision 4 made the same trade). So the
      // ORDER carries the guarantee: the verdict is written first, and a crash
      // between the two leaves a judgment nobody acted on — inert — never
      // standing nobody judged.
      const { rows } = await owner.query<{ unexplained: number }>(
        `select count(*)::int as unexplained
           from participations p
          where p.tenant_id = $1
            and p.verified_at is not null
            and not exists (
              select 1 from verdicts v
               where v.tenant_id = p.tenant_id
                 and v.subject_id = p.user_id
                 and v.action = 'GRANT_VERIFICATION'
                 and v.allowed
            )`,
        [TENANT_X],
      );
      expect(rows[0]?.unexplained, "participations verified with no verdict to show for it").toBe(0);

      const { rows: covered } = await owner.query<{ n: number }>(
        `select count(*)::int as n from participations
          where id = any($1::uuid[]) and verified_at is not null`,
        [[a.participationId, b.participationId]],
      );
      // Guards the guard: if nothing were stamped the query above would pass
      // vacuously, reporting zero unexplained rows about zero rows.
      expect(covered[0]?.n).toBe(2);
    });
  });

  /** `verified_at` for one participation, read as the owner. */
  async function verdictCount(): Promise<number> {
    const { rows } = await owner.query<{ n: number }>(
      `select count(*)::int as n from verdicts where tenant_id = $1`,
      [TENANT_X],
    );
    return rows[0]?.n ?? -1;
  }

  async function verifiedAt(participationId: string): Promise<Date | null> {
    const { rows } = await owner.query<{ verified_at: Date | null }>(
      `select verified_at from participations where id = $1`,
      [participationId],
    );
    return rows[0]?.verified_at ?? null;
  }

  /** The open-or-decided case id for this person at this operator. */
  async function caseIdFor(tenantId: string, userId: string): Promise<string> {
    const { rows } = await owner.query<{ id: string }>(
      `select id from kyc_cases where tenant_id = $1 and user_id = $2`,
      [tenantId, userId],
    );
    return rows[0]?.id as string;
  }

  /** How many verdicts of one action, and events of one type, a tenant holds. */
  async function countFor(tenantId: string, action: string, eventType: string) {
    const { rows } = await owner.query<{ verdicts: number; events: number }>(
      `select
         (select count(*)::int from verdicts where tenant_id = $1 and action = $2) as verdicts,
         (select count(*)::int from events where tenant_id = $1 and type = $3) as events`,
      [tenantId, action, eventType],
    );
    return rows[0];
  }

  /** The one verdict for this subject, asserted to be the only one. */
  async function onlyVerdict(tenantId: string, subjectId: string) {
    const { rows } = await owner.query<{
      action: string;
      allowed: boolean;
      reasons: string[];
      ruleset_version: string | null;
    }>(
      `select action, allowed, reasons, ruleset_version from verdicts
        where tenant_id = $1 and subject_id = $2 and action = 'GRANT_VERIFICATION'`,
      [tenantId, subjectId],
    );
    expect(rows).toHaveLength(1);
    return rows[0] as (typeof rows)[number];
  }
});
