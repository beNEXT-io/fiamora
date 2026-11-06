/**
 * SPEC-0005 R1c, STOP 4 — THE OPERATOR INVITATION (the brief's 3.7 (a); the
 * founder's ruling 3): issued from the console by a platform seat, one use,
 * seven days, withdrawable with a reason; redeemed at the invitee's sign-in,
 * where the operator is made through the invitation door, the issuer its
 * author.
 *
 *   ISSUE: each refusal by name, writing nothing — the four fields as
 *   `createOperator` judges them, the routes' reserved words (`slug_reserved`,
 *   stop 8), a slug an operator holds, a second pending invitation for a slug
 *   (`slug_invited`); the token stored only as its hash; an expired pending
 *   row replaced, *expired — reissued*, never revived.
 *   WITHDRAW: the reason's floor; pending only.
 *   NEW OPERATOR (addendum 1, G): a slug a pending invitation holds refused,
 *   `slug_invited`; an expired one holds nothing.
 *   REDEEM: unknown, another address, withdrawn, expired by the clock, its
 *   issuer's seat revoked (addendum 1, C), a second use — each refused, nothing
 *   made; the first use makes the operator, its
 *   owner the redeemer, its `TenantCreated` authored by the issuer and naming
 *   the invitation, the row accepted; the slug taken meanwhile refused, the
 *   invitation left pending.
 *
 * This file's own namespace (rule 27): ids `0bc1a0e0-…`, addresses
 * `…@r1c-invite.invalid`, slugs `r1c-invite-…`, names `R1c Invite …`.
 */
import { createHash } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ownerPool } from "@/db/__tests__/helpers";
import {
  ConsoleRefusal,
  OPERATOR_REISSUED_REASON,
  OperatorInvitationRefusal,
  OperatorRedeemRefusal,
  OperatorRefusal,
  RESERVED_SLUGS,
  createOperator,
  issueOperatorInvitation,
  landingFor,
  listOperatorInvitations,
  listOperators,
  readOperatorInvitationByToken,
  redeemOperatorInvitation,
  withdrawOperatorInvitation,
} from "@/modules/platform";

const id = (group: string, n: string) => `0bc1a0e0-${group}-4000-8000-0000000000${n}`;
const PERSON = {
  staff: id("0001", "01"),
  other: id("0001", "02"),
  nobody: id("0001", "03"),
  owner: id("0001", "04"),
  stranger: id("0001", "05"),
  // A PLATFORM PERSON WHO LEAVES (addendum 1, C): seated, issues, and is revoked.
  leaver: id("0001", "06"),
};
const EMAIL = {
  staff: "staff@r1c-invite.invalid",
  other: "other@r1c-invite.invalid",
  nobody: "nobody@r1c-invite.invalid",
  owner: "owner@r1c-invite.invalid",
  stranger: "stranger@r1c-invite.invalid",
  leaver: "leaver@r1c-invite.invalid",
} as const;
const sha = (token: string) => createHash("sha256").update(token).digest("hex");
let owner: Pool;

async function sweep(): Promise<void> {
  const { rows } = await owner.query<{ id: string }>(`select id from tenants where slug like 'r1c-invite-%'`);
  const tenants = rows.map((row) => row.id);
  await owner.query(`delete from operator_invitations where slug like 'r1c-invite-%' or owner_email like '%@r1c-invite.invalid'`);
  for (const table of ["events", "memberships"]) await owner.query(`delete from ${table} where tenant_id = any($1::uuid[])`, [tenants]);
  await owner.query(`delete from tenants where id = any($1::uuid[])`, [tenants]);
  await owner.query(`delete from platform_seats where user_id in (select id from users where email like '%@r1c-invite.invalid')`);
  await owner.query(`delete from users where email like '%@r1c-invite.invalid'`);
}

const invitationsOf = async (slug: string) =>
  (await owner.query(`select state, token_hash, invited_by, withdrawn_by, withdraw_note, accepted_by, accepted_tenant_id from operator_invitations where slug = $1 order by invited_at, id`, [slug]))
    .rows;
const census = async () =>
  (
    await owner.query<{ invitations: number; tenants: number }>(
      `select (select count(*) from operator_invitations where slug like 'r1c-invite-%')::int as invitations,
              (select count(*) from tenants where slug like 'r1c-invite-%')::int as tenants`,
    )
  ).rows[0]!;
const fields = (slug: string, ownerEmail: string = EMAIL.owner) => ({ name: `R1c Invite ${slug}`, slug, ownerEmail, note: "the R1c invitation test" });

beforeAll(async () => {
  owner = ownerPool();
  await sweep();
  for (const [name, userId] of Object.entries(PERSON)) {
    await owner.query(`insert into users (id, email) values ($1, $2)`, [userId, EMAIL[name as keyof typeof EMAIL]]);
  }
  await owner.query(`insert into platform_seats (user_id, note) values ($1, 'the R1c invitation test'), ($2, 'the R1c invitation test'), ($3, 'the R1c invitation test')`, [
    PERSON.staff,
    PERSON.other,
    PERSON.leaver,
  ]);
});

afterAll(async () => {
  try {
    await sweep();
    expect(await census(), "this file leaves nothing behind").toEqual({ invitations: 0, tenants: 0 });
  } finally {
    await owner.end();
  }
});

describe("R1c, stop 4 — issuing an operator invitation", () => {
  it("refuses a person with no live platform seat, in the one sentence, writing nothing", async () => {
    const before = await census();
    await expect(issueOperatorInvitation(PERSON.nobody, fields("r1c-invite-unseated"))).rejects.toBeInstanceOf(ConsoleRefusal);
    expect(await census()).toEqual(before);
  });

  it("refuses by name, writing nothing — the four fields as createOperator judges them, and every word the routes reserve (stop 8)", async () => {
    const before = await census();
    const refusal = async (request: Parameters<typeof issueOperatorInvitation>[1]) => {
      try {
        await issueOperatorInvitation(PERSON.staff, request);
      } catch (cause) {
        return cause instanceof OperatorRefusal ? cause.code : String(cause);
      }
      return "issued";
    };
    expect(await refusal({ ...fields("r1c-invite-a"), name: "  " })).toBe("name_required");
    expect(await refusal(fields("R1C-Invite-A"))).toBe("slug_invalid");
    expect(await refusal(fields("r1c-invite-a", "not an address"))).toBe("email_invalid");
    expect(await refusal({ ...fields("r1c-invite-a"), note: "x".repeat(201) })).toBe("note_too_long");
    for (const word of RESERVED_SLUGS) expect(await refusal(fields(word)), word).toBe("slug_reserved");
    expect(await census()).toEqual(before);
  });

  it("issues: the row pending, the issuer the session's person, seven days, the token stored only as its hash — and a second pending invitation for the slug is slug_invited", async () => {
    const issued = await issueOperatorInvitation(PERSON.staff, fields("r1c-invite-one"));
    const [row] = await invitationsOf("r1c-invite-one");
    expect(row).toMatchObject({ state: "pending", invited_by: PERSON.staff, token_hash: sha(issued.token) });
    expect(JSON.stringify(row)).not.toContain(issued.token);
    const days = (issued.expiresAt.getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(6.99);
    expect(days).toBeLessThan(7.01);
    expect(issued.ownerEmail).toBe(EMAIL.owner);
    await expect(issueOperatorInvitation(PERSON.other, fields("r1c-invite-one"))).rejects.toMatchObject({ code: "slug_invited" });
    expect(await invitationsOf("r1c-invite-one")).toHaveLength(1);
  });

  it("refuses a slug an operator already holds — the invitation could never be redeemed (slug_taken)", async () => {
    // Owned by another address, so the redeem's owner below holds exactly the one operator their link makes.
    await createOperator(fields("r1c-invite-held", EMAIL.stranger), PERSON.staff);
    await expect(issueOperatorInvitation(PERSON.staff, fields("r1c-invite-held"))).rejects.toMatchObject({ code: "slug_taken" });
    expect(await invitationsOf("r1c-invite-held")).toEqual([]);
  });

  it("EXPIRED — REISSUED (ruling 3): an expired pending invitation for the slug is withdrawn by the issuer, never revived, and a fresh one written", async () => {
    const old = await issueOperatorInvitation(PERSON.staff, fields("r1c-invite-stale"));
    await owner.query(`update operator_invitations set expires_at = now() - interval '1 minute' where id = $1`, [old.invitationId]);
    const fresh = await issueOperatorInvitation(PERSON.other, fields("r1c-invite-stale"));
    const rows = await invitationsOf("r1c-invite-stale");
    expect(rows.map((row) => [row.state, row.withdrawn_by, row.withdraw_note])).toEqual([
      ["withdrawn", PERSON.other, OPERATOR_REISSUED_REASON],
      ["pending", null, null],
    ]);
    expect(fresh.invitationId).not.toBe(old.invitationId);
    // The old link names its row, which is withdrawn — it opens nothing.
    await expect(redeemOperatorInvitation({ token: old.token, userId: PERSON.owner, email: EMAIL.owner })).rejects.toMatchObject({ reason: "withdrawn" });
  });
});

describe("R1c, addendum 1, G — a slug a pending invitation holds", () => {
  it("New operator refuses it, slug_invited, writing nothing; an expired invitation holds nothing, and the slug is made", async () => {
    const issued = await issueOperatorInvitation(PERSON.staff, fields("r1c-invite-held-slug"));
    const before = await census();
    const refusal = await createOperator({ ...fields("r1c-invite-held-slug", EMAIL.stranger), name: "R1c Invite Squatter" }, PERSON.other).catch((cause: unknown) => cause);
    expect(refusal).toBeInstanceOf(OperatorRefusal);
    expect((refusal as OperatorRefusal).code).toBe("slug_invited");
    expect(await census()).toEqual(before);
    // EXPIRED, IT HOLDS NOTHING (ruling 3: replaced, never revived) — the slug is New operator's to make.
    await owner.query(`update operator_invitations set expires_at = now() - interval '1 minute' where id = $1`, [issued.invitationId]);
    const made = await createOperator({ ...fields("r1c-invite-held-slug", EMAIL.stranger), name: "R1c Invite Made After" }, PERSON.other);
    expect(made.slug).toBe("r1c-invite-held-slug");
  });
});

describe("R1c, stop 4 — withdrawing one", () => {
  it("the reason's floor; then who, when, why on the row; once withdrawn, not_pending — and the invitations page reads it by its state", async () => {
    const issued = await issueOperatorInvitation(PERSON.staff, fields("r1c-invite-withdrawn"));
    await expect(withdrawOperatorInvitation(PERSON.other, { invitationId: issued.invitationId, reason: "short" })).rejects.toMatchObject({ code: "reason_too_short" });
    await withdrawOperatorInvitation(PERSON.other, { invitationId: issued.invitationId, reason: "  the firm chose another platform  " });
    expect((await invitationsOf("r1c-invite-withdrawn"))[0]).toMatchObject({ state: "withdrawn", withdrawn_by: PERSON.other, withdraw_note: "the firm chose another platform" });
    await expect(withdrawOperatorInvitation(PERSON.other, { invitationId: issued.invitationId, reason: "the firm chose another platform" })).rejects.toBeInstanceOf(
      OperatorInvitationRefusal,
    );
    await expect(withdrawOperatorInvitation(PERSON.other, { invitationId: "not-an-id", reason: "the firm chose another platform" })).rejects.toMatchObject({ code: "not_pending" });
    const listed = (await listOperatorInvitations(PERSON.staff)).find((row) => row.id === issued.invitationId);
    expect(listed).toMatchObject({ state: "withdrawn", withdrawnBy: { email: EMAIL.other }, withdrawNote: "the firm chose another platform" });
    await expect(redeemOperatorInvitation({ token: issued.token, userId: PERSON.owner, email: EMAIL.owner })).rejects.toMatchObject({ reason: "withdrawn" });
  });
});

describe("R1c, stop 4 — redeeming one", () => {
  it("refuses by name, making nothing: a token that names nothing, another address, a pending one expired by the clock", async () => {
    const issued = await issueOperatorInvitation(PERSON.staff, fields("r1c-invite-refused"));
    const before = await census();
    await expect(redeemOperatorInvitation({ token: "no-such-token", userId: PERSON.owner, email: EMAIL.owner })).rejects.toMatchObject({ reason: "unknown" });
    await expect(redeemOperatorInvitation({ token: issued.token, userId: PERSON.stranger, email: EMAIL.stranger })).rejects.toMatchObject({ reason: "address" });
    await owner.query(`update operator_invitations set expires_at = now() - interval '1 second' where id = $1`, [issued.invitationId]);
    await expect(redeemOperatorInvitation({ token: issued.token, userId: PERSON.owner, email: EMAIL.owner })).rejects.toMatchObject({ reason: "expired" });
    expect(await census()).toEqual(before);
    expect((await listOperatorInvitations(PERSON.staff)).find((row) => row.id === issued.invitationId)?.state, "expired, judged by the clock").toBe("expired");
    expect((await invitationsOf("r1c-invite-refused"))[0]?.state, "stored pending — expiry is a reading").toBe("pending");
  });

  it("the first use makes the operator — its owner the redeemer, its TenantCreated the issuer's and naming the invitation — accepts the row, lands on its desk; a second use is refused", async () => {
    const issued = await issueOperatorInvitation(PERSON.staff, fields("r1c-invite-made"));
    expect((await readOperatorInvitationByToken(issued.token))?.id).toBe(issued.invitationId);
    // The address as the session gives it, any case: the owner's address is lower-cased on both sides.
    const made = await redeemOperatorInvitation({ token: issued.token, userId: PERSON.owner, email: EMAIL.owner.toUpperCase() });
    expect(made.slug).toBe("r1c-invite-made");
    const { rows: tenant } = await owner.query(`select id, name from tenants where slug = 'r1c-invite-made'`);
    expect(tenant).toEqual([{ id: made.tenantId, name: "R1c Invite r1c-invite-made" }]);
    const { rows: members } = await owner.query(`select user_id, role from memberships where tenant_id = $1`, [made.tenantId]);
    expect(members).toEqual([{ user_id: PERSON.owner, role: "owner" }]);
    const { rows: events } = await owner.query(`select type, actor_user_id, payload, reference from events where tenant_id = $1`, [made.tenantId]);
    expect(events).toEqual([
      {
        type: "TenantCreated",
        actor_user_id: PERSON.staff,
        payload: { name: "R1c Invite r1c-invite-made", slug: "r1c-invite-made", ownerEmail: EMAIL.owner, note: "the R1c invitation test", invitationId: issued.invitationId },
        reference: `tenant.created:${made.tenantId}`,
      },
    ]);
    expect((await invitationsOf("r1c-invite-made"))[0]).toMatchObject({ state: "accepted", accepted_by: PERSON.owner, accepted_tenant_id: made.tenantId });
    expect(await landingFor(PERSON.owner)).toBe("/o/r1c-invite-made/desk");
    // THE AUTHOR RECORDED (stop 4): the operators page reads the platform person who issued the link, through an invitation.
    const row = (await listOperators(PERSON.other)).find((operator) => operator.slug === "r1c-invite-made");
    expect(row?.created).toEqual({ kind: "invitation", by: { name: null, email: EMAIL.staff } });
    const listed = (await listOperatorInvitations(PERSON.other)).find((invitation) => invitation.id === issued.invitationId);
    expect(listed).toMatchObject({ state: "accepted", operator: { name: "R1c Invite r1c-invite-made", slug: "r1c-invite-made" } });
    // ONE USE.
    await expect(redeemOperatorInvitation({ token: issued.token, userId: PERSON.owner, email: EMAIL.owner })).rejects.toMatchObject({ reason: "accepted" });
    expect((await owner.query(`select count(*)::int as n from tenants where slug = 'r1c-invite-made'`)).rows[0].n).toBe(1);
  });

  it("ITS ISSUER'S SEAT REVOKED (addendum 1, C): refused issuer_revoked, by name, before the door — nothing made, the row left pending; the read says why, and an issuer still seated reads seated", async () => {
    const live = await issueOperatorInvitation(PERSON.staff, fields("r1c-invite-live-issuer"));
    expect((await readOperatorInvitationByToken(live.token))?.issuerSeated, "an issuer still seated").toBe(true);
    const issued = await issueOperatorInvitation(PERSON.leaver, fields("r1c-invite-leaver"));
    await owner.query(
      `update platform_seats set revoked_at = now(), revoked_by = $2, revoke_note = 'the R1c invitation test: the issuer leaves' where user_id = $1 and revoked_at is null`,
      [PERSON.leaver, PERSON.staff],
    );
    expect((await readOperatorInvitationByToken(issued.token))?.issuerSeated, "the issuer's seat revoked").toBe(false);
    const before = await census();
    await expect(redeemOperatorInvitation({ token: issued.token, userId: PERSON.owner, email: EMAIL.owner })).rejects.toMatchObject({ reason: "issuer_revoked" });
    expect(await census()).toEqual(before);
    // THE ROW STAYS PENDING — no new state: a live seat withdraws it from the invitations page.
    expect((await invitationsOf("r1c-invite-leaver"))[0]?.state).toBe("pending");
    await withdrawOperatorInvitation(PERSON.other, { invitationId: issued.invitationId, reason: "its issuer left the platform" });
    expect((await invitationsOf("r1c-invite-leaver"))[0]?.state).toBe("withdrawn");
  });

  it("TWO REDEEMS SERIALISE ON THE ROW (the review pass): a redeem queued on the row's lock while it is accepted, or withdrawn, elsewhere is refused by what happened — by name — and makes nothing", async () => {
    /** Until a backend of this database is queued on a lock — the redeem, behind the owner's. Five seconds at most. */
    const queued = async () => {
      for (let tries = 0; tries < 200; tries += 1) {
        const { rows } = await owner.query<{ n: number }>(
          `select count(*)::int as n from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'`,
        );
        if (rows[0]!.n > 0) return;
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      throw new Error("the redeem never queued on the row's lock");
    };
    // THE TENANT THE OTHER REDEEM MADE — committed first, so the accepted row can name it.
    const { rows: elsewhere } = await owner.query<{ id: string }>(`insert into tenants (name, slug) values ('R1c Invite Made Elsewhere', 'r1c-invite-made-elsewhere') returning id`);
    for (const [state, write] of [
      ["accepted", `update operator_invitations set state = 'accepted', accepted_at = now(), accepted_by = $2, accepted_tenant_id = $3 where id = $1`],
      ["withdrawn", `update operator_invitations set state = 'withdrawn', withdrawn_at = now(), withdrawn_by = $2, withdraw_note = 'withdrawn while a redeem waited' where id = $1`],
    ] as const) {
      const issued = await issueOperatorInvitation(PERSON.staff, fields(`r1c-invite-raced-${state}`));
      const before = await census();
      const holder = await owner.connect();
      try {
        await holder.query("begin");
        await holder.query(`select id from operator_invitations where id = $1 for update`, [issued.invitationId]);
        const redeem = redeemOperatorInvitation({ token: issued.token, userId: PERSON.owner, email: EMAIL.owner }).catch((cause: unknown) => cause);
        await queued();
        await holder.query(write, state === "accepted" ? [issued.invitationId, PERSON.stranger, elsewhere[0]!.id] : [issued.invitationId, PERSON.other]);
        await holder.query("commit");
        const refusal = await redeem;
        expect(refusal, state).toBeInstanceOf(OperatorRedeemRefusal);
        expect((refusal as OperatorRedeemRefusal).reason, state).toBe(state);
        expect(await census(), `${state}: nothing made`).toEqual(before);
      } finally {
        holder.release();
      }
    }
  });

  it("the slug taken meanwhile: refused slug_taken inside the redeem's transaction — nothing made, the invitation left pending for a seat to withdraw", async () => {
    const issued = await issueOperatorInvitation(PERSON.staff, fields("r1c-invite-raced"));
    // MEANWHILE, OUTSIDE THE CONSOLE: New operator refuses a slug a pending invitation holds (addendum 1, G — below), so
    // the competing tenant is a writer the console does not govern — a race, or the migration role — planted as the owner.
    await owner.query(`insert into tenants (name, slug) values ('R1c Invite Raced Elsewhere', 'r1c-invite-raced')`);
    const before = await census();
    const refusal = await redeemOperatorInvitation({ token: issued.token, userId: PERSON.owner, email: EMAIL.owner }).catch((cause: unknown) => cause);
    expect(refusal).toBeInstanceOf(OperatorRedeemRefusal);
    expect((refusal as OperatorRedeemRefusal).reason).toBe("slug_taken");
    expect(await census()).toEqual(before);
    expect((await invitationsOf("r1c-invite-raced"))[0]?.state).toBe("pending");
  });
});
