/**
 * THE OPERATOR INVITATION (SPEC-0005 R1c, stop 4; the brief's 3.7 (a); the
 * founder's ruling 3 of 5 November) — the console's second way to make an
 * operator, the seat invitation of W3 one level up.
 *
 * A PLATFORM SEAT ISSUES IT with the operator's name, its slug and its
 * owner's address: one use, seven days, withdrawable with a reason, the link
 * shown once. THE OWNER REDEEMS IT at sign-in, by that address, and the
 * redeem makes the operator — the tenant, the owner membership and the
 * `TenantCreated` — in ONE transaction through `writeOperator`, the same
 * maker *New operator* uses, through THE INVITATION DOOR
 * (`withTenantMade`'s, 0066's `operator_invitation_admits`), the platform
 * person who issued the link the event's author. The firm does the clicking;
 * the platform still made the decision; the record says who.
 *
 * AN EXPIRED OR WITHDRAWN INVITATION IS REPLACED BY A FRESH ONE, NEVER
 * REVIVED (ruling 3): issuing for a slug withdraws its expired pending row
 * first, *expired — reissued*, because a partial index cannot read the
 * clock (the seat invitation's own mechanism, `inviteToSeat`).
 *
 * NO EVENT AT ISSUE OR WITHDRAWAL: no tenant exists for one to belong to —
 * the row is the record, as a platform seat's is. The `TenantCreated` names
 * the invitation it came through. D-5 stands: the link travels by hand.
 */
import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { withInvitationToken, withTenantMade, withUser } from "@/db";
import { operatorInvitations, tenants, users } from "@/db/schema";
import { type ConsolePerson, OperatorRefusal, operatorFieldsOf, resolveConsole, writeOperator } from "./console";
import { hashToken, judgeExpiry, mintToken } from "./one-time-token";
import { REASON_FLOOR, SEAT_INVITATION_TTL_DAYS, isUniqueViolation } from "./shared";

const DAY_MS = 24 * 60 * 60 * 1000;
const ID = z.string().uuid();

/** The note the issue writes on an expired pending row it replaces — the seat invitation's words (`SEAT_REISSUED_REASON`). */
export const OPERATOR_REISSUED_REASON = "expired — reissued";

/** Why an invitation act wrote nothing — each a key the console's pages say a sentence for (`operator_invitation_<code>`). */
export const OPERATOR_INVITATION_REFUSALS = ["slug_invited", "not_pending", "reason_too_short"] as const;
export type OperatorInvitationRefusalCode = (typeof OPERATOR_INVITATION_REFUSALS)[number];

export class OperatorInvitationRefusal extends Error {
  readonly name = "OperatorInvitationRefusal";
  readonly code: OperatorInvitationRefusalCode;
  constructor(code: OperatorInvitationRefusalCode) {
    super(`the operator invitation act wrote nothing: ${code}`);
    this.code = code;
  }
}

/**
 * Why a redeem made nothing — each a key the chooser says a sentence for. `issuer_revoked` (addendum 1, C): the
 * person who issued it no longer holds a live platform seat, and their outstanding links died with it.
 */
export const OPERATOR_REDEEM_REFUSALS = ["unknown", "accepted", "withdrawn", "expired", "address", "slug_taken", "issuer_revoked"] as const;
export type OperatorRedeemRefusalReason = (typeof OPERATOR_REDEEM_REFUSALS)[number];

export class OperatorRedeemRefusal extends Error {
  readonly name = "OperatorRedeemRefusal";
  readonly reason: OperatorRedeemRefusalReason;
  constructor(reason: OperatorRedeemRefusalReason) {
    super(`the operator invitation was not redeemed: ${reason}`);
    this.reason = reason;
  }
}

/** What an issue minted — the token is shown once, through the link cookie, and stored nowhere but as its hash. */
export interface OperatorInvitationIssued {
  invitationId: string;
  token: string;
  expiresAt: Date;
  ownerEmail: string;
}

/**
 * ISSUES AN OPERATOR INVITATION (R1c, stop 4) — by a person who holds a live
 * platform seat, with the New operator form's four fields, validated as
 * `createOperator` validates them (`operatorFieldsOf`: the slug `new` and the
 * other reserved words refused, stop 8). In one `withUser` transaction, in
 * this order: a slug an operator already holds refused (`slug_taken` — the
 * invitation could never be redeemed); an EXPIRED pending row for the slug
 * withdrawn, *expired — reissued*; then the insert, where the partial index
 * refuses a second pending one (`slug_invited`) — the database's answer.
 * 0066's issue policy holds the issuer to the session's person and the
 * clock to the transaction's.
 */
export async function issueOperatorInvitation(
  viewerUserId: string,
  request: { name: string; slug: string; ownerEmail: string; note?: string | null },
): Promise<OperatorInvitationIssued> {
  const { userId: actor } = await resolveConsole(viewerUserId);
  const fields = operatorFieldsOf(request);
  const { token, hash } = mintToken();
  const expiresAt = new Date(Date.now() + SEAT_INVITATION_TTL_DAYS * DAY_MS);
  const invitationId = randomUUID();
  try {
    await withUser(actor, async (tx) => {
      const [held] = await tx.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, fields.slug)).limit(1);
      if (held) throw new OperatorRefusal("slug_taken");
      await tx
        .update(operatorInvitations)
        .set({ state: "withdrawn", withdrawnBy: actor, withdrawnAt: sql`now()`, withdrawNote: OPERATOR_REISSUED_REASON })
        .where(and(eq(operatorInvitations.slug, fields.slug), eq(operatorInvitations.state, "pending"), sql`${operatorInvitations.expiresAt} <= now()`));
      await tx.insert(operatorInvitations).values({
        id: invitationId,
        name: fields.name,
        slug: fields.slug,
        ownerEmail: fields.ownerEmail,
        note: fields.note === "" ? null : fields.note,
        tokenHash: hash,
        expiresAt,
        invitedBy: actor,
      });
    });
  } catch (cause) {
    if (isUniqueViolation(cause, "operator_invitations_one_pending")) throw new OperatorInvitationRefusal("slug_invited");
    throw cause;
  }
  return { invitationId, token, expiresAt, ownerEmail: fields.ownerEmail };
}

/**
 * WITHDRAWS A PENDING OPERATOR INVITATION (R1c, stop 4) — in date or not, by
 * a person who holds a live platform seat, with a reason at the floor: who,
 * when, why on the row, under 0066's withdraw policy. An accepted one is an
 * operator now; a withdrawn one is withdrawn; an id that names no pending row
 * is the same answer, `not_pending`.
 */
export async function withdrawOperatorInvitation(viewerUserId: string, request: { invitationId: string; reason: string }): Promise<void> {
  const { userId: actor } = await resolveConsole(viewerUserId);
  const id = ID.safeParse(request.invitationId);
  if (!id.success) throw new OperatorInvitationRefusal("not_pending");
  const reason = String(request.reason ?? "").trim();
  if (reason.length < REASON_FLOOR) throw new OperatorInvitationRefusal("reason_too_short");
  const ended = await withUser(actor, (tx) =>
    tx
      .update(operatorInvitations)
      .set({ state: "withdrawn", withdrawnBy: actor, withdrawnAt: sql`now()`, withdrawNote: reason })
      .where(and(eq(operatorInvitations.id, id.data), eq(operatorInvitations.state, "pending")))
      .returning({ id: operatorInvitations.id }),
  );
  if (ended.length !== 1) throw new OperatorInvitationRefusal("not_pending");
}

/** An invitation's state as the console reads it: `expired` is a reading of pending, judged by the clock, never stored. */
export type OperatorInvitationState = "pending" | "accepted" | "withdrawn" | "expired";

/** One operator invitation, as the invitations page draws it. */
export interface OperatorInvitationRow {
  id: string;
  name: string;
  slug: string;
  ownerEmail: string;
  note: string | null;
  state: OperatorInvitationState;
  expiresAt: Date;
  invitedBy: ConsolePerson;
  invitedAt: Date;
  acceptedAt: Date | null;
  /** The operator it became, by name and slug — its console page's address. */
  operator: { name: string; slug: string } | null;
  withdrawnBy: ConsolePerson | null;
  withdrawnAt: Date | null;
  withdrawNote: string | null;
}

const STATE_ORDER: readonly OperatorInvitationState[] = ["pending", "accepted", "withdrawn", "expired"];

/**
 * EVERY OPERATOR INVITATION (R1c, stop 4) — pending, accepted, withdrawn and
 * expired, each by its state, newest first within it — under `withUser`
 * alone through 0066's console read; the people by name from `users`, the
 * operator an accepted one became through 0065's read on `tenants`.
 */
export async function listOperatorInvitations(viewerUserId: string): Promise<OperatorInvitationRow[]> {
  const { userId } = await resolveConsole(viewerUserId);
  const rows = await withUser(userId, (tx) => tx.select().from(operatorInvitations).orderBy(asc(operatorInvitations.invitedAt), asc(operatorInvitations.id)));
  const people = [...new Set(rows.flatMap((row) => [row.invitedBy, row.withdrawnBy]).filter((id): id is string => id !== null))];
  const tenantIds = [...new Set(rows.map((row) => row.acceptedTenantId).filter((id): id is string => id !== null))];
  const [named, made] = await Promise.all([
    people.length === 0
      ? []
      : withUser(userId, (tx) => tx.select({ id: users.id, name: users.displayName, email: users.email }).from(users).where(inArray(users.id, people))),
    tenantIds.length === 0 ? [] : withUser(userId, (tx) => tx.select({ id: tenants.id, name: tenants.name, slug: tenants.slug }).from(tenants).where(inArray(tenants.id, tenantIds))),
  ]);
  const person = new Map(named.map((row) => [row.id, { name: row.name, email: row.email }] as const));
  const operator = new Map(made.map((row) => [row.id, { name: row.name, slug: row.slug }] as const));
  const now = new Date();
  const of = (id: string | null): ConsolePerson | null => (id === null ? null : (person.get(id) ?? { name: null, email: "—" }));
  return rows
    .map((row) => ({
      id: row.id,
      name: row.name,
      slug: row.slug,
      ownerEmail: row.ownerEmail,
      note: row.note,
      state: (row.state === "pending" && judgeExpiry(row.expiresAt, now) === "expired" ? "expired" : row.state) as OperatorInvitationState,
      expiresAt: row.expiresAt,
      invitedBy: of(row.invitedBy) ?? { name: null, email: "—" },
      invitedAt: row.invitedAt,
      acceptedAt: row.acceptedAt,
      operator: row.acceptedTenantId === null ? null : (operator.get(row.acceptedTenantId) ?? null),
      withdrawnBy: of(row.withdrawnBy),
      withdrawnAt: row.withdrawnAt,
      withdrawNote: row.withdrawNote,
    }))
    .sort((a, b) => STATE_ORDER.indexOf(a.state) - STATE_ORDER.indexOf(b.state) || b.invitedAt.getTime() - a.invitedAt.getTime());
}

/** One invitation by its id, for its withdraw page and the link's mask — or null where none has it. */
export async function readOperatorInvitation(viewerUserId: string, invitationId: string): Promise<OperatorInvitationRow | null> {
  const rows = await listOperatorInvitations(viewerUserId);
  return ID.safeParse(invitationId).success ? (rows.find((row) => row.id === invitationId) ?? null) : null;
}

/** An invitation as its token names it — read before any tenant exists, by the hash alone (0066's token policy). */
export interface OperatorInvitationByToken {
  id: string;
  slug: string;
  ownerEmail: string;
  state: "pending" | "accepted" | "withdrawn";
  expiresAt: Date;
  /** Whether its issuer still holds a live platform seat — 0066's `operator_invitation_issuer_seated()` (addendum 1, C). */
  issuerSeated: boolean;
}

/**
 * THE ONE INVITATION A TOKEN NAMES (R1c, stop 4) — for someone with no
 * session's standing, through `withInvitationToken` and 0066's token-keyed
 * SELECT policy, as `readSeatInvitationByToken` reads the seat's. Holding a
 * token authorises READING the invitation, not redeeming it: the redeem
 * applies the address on top.
 *
 * AND WHETHER ITS ISSUER IS STILL SEATED (addendum 1, C), asked in the same
 * transaction of 0066's `operator_invitation_issuer_seated()`: the invitee
 * cannot read `platform_seats`, so the function answers for the one
 * invitation whose token's hash the transaction carries, and nothing else.
 */
export async function readOperatorInvitationByToken(token: string): Promise<OperatorInvitationByToken | null> {
  if (typeof token !== "string" || token.length === 0 || token.length > 200) return null;
  return withInvitationToken(hashToken(token), async (tx) => {
    const [row] = await tx
      .select({
        id: operatorInvitations.id,
        slug: operatorInvitations.slug,
        ownerEmail: operatorInvitations.ownerEmail,
        state: operatorInvitations.state,
        expiresAt: operatorInvitations.expiresAt,
      })
      .from(operatorInvitations)
      .limit(1);
    if (!row) return null;
    const asked = await tx.execute(sql`select operator_invitation_issuer_seated() as seated`);
    const [answer] = asked.rows as Array<{ seated: unknown }>;
    return { ...row, issuerSeated: answer?.seated === true };
  });
}

const redeemSchema = z.object({
  token: z.string().min(1).max(200),
  userId: z.string().uuid(),
  /** The address the session is signed in as — from the session, never a form. */
  email: z.string().email(),
});

/**
 * THE ONE PLACE AN OPERATOR INVITATION IS DECIDED (R1c, stop 4) — sign-in's
 * completion and `/o/join/operator/redeem` call it, through
 * `operatorRedeemDestination`, spelled once.
 *
 * THE ORDER IS THE DESIGN, the seat redeem's (`redeemSeatInvitation`): the
 * row read by the token's hash, before any tenant exists; then judged —
 * accepted or withdrawn by its state, expiry at this instant, its issuer's
 * seat (addendum 1, C: a revoked person's links die with the seat, said by
 * name before the door is tried — rule 29), and the session's address against
 * the owner's — any of them refusing with its reason, writing nothing. The
 * door itself asks the issuer's seat again, so a revocation between the read
 * and the insert is refused by the database. Then ONE TRANSACTION through the invitation door
 * (`withTenantMade`): the row re-read FOR UPDATE (two redeems of one link
 * serialise on it — 0066's redeem policy is what lets the invitee lock it),
 * judged again; the operator made by `writeOperator`, the issuer its
 * `TenantCreated`'s author and the invitation named in its payload; the row
 * accepted, by this person, naming the tenant it became. A slug an operator
 * took meanwhile is `slug_taken`, thrown inside the transaction, so nothing
 * is written and the invitation stays pending for a seat to withdraw.
 */
export async function redeemOperatorInvitation(request: { token: string; userId: string; email: string }): Promise<{ slug: string; tenantId: string }> {
  const input = redeemSchema.parse(request);
  const invitation = await readOperatorInvitationByToken(input.token);
  if (!invitation) throw new OperatorRedeemRefusal("unknown");
  if (invitation.state === "accepted") throw new OperatorRedeemRefusal("accepted");
  if (invitation.state === "withdrawn") throw new OperatorRedeemRefusal("withdrawn");
  if (judgeExpiry(invitation.expiresAt, new Date()) === "expired") throw new OperatorRedeemRefusal("expired");
  if (!invitation.issuerSeated) throw new OperatorRedeemRefusal("issuer_revoked");
  if (invitation.ownerEmail !== input.email.toLowerCase()) throw new OperatorRedeemRefusal("address");

  const tenantId = randomUUID();
  try {
    return await withTenantMade(tenantId, { by: "invitation", invitationId: invitation.id, tokenHash: hashToken(input.token) }, async (tx) => {
      // LOCKED, OR NOT THERE TO LOCK: under 0066's redeem policy the lock reaches a PENDING row alone, so a row
      // accepted or withdrawn while this waited — by the redeem it queued behind, or by a seat — comes back as nothing.
      // Re-read unlocked (the token's read admits any state) and say which (the review pass).
      const [row] = await tx.select().from(operatorInvitations).where(eq(operatorInvitations.id, invitation.id)).for("update");
      if (!row) {
        const [now] = await tx.select({ state: operatorInvitations.state }).from(operatorInvitations).where(eq(operatorInvitations.id, invitation.id));
        throw new OperatorRedeemRefusal(now?.state === "withdrawn" ? "withdrawn" : "accepted");
      }
      if (judgeExpiry(row.expiresAt, new Date()) === "expired") throw new OperatorRedeemRefusal("expired");
      // The issuer's seat, asked again under the lock — the door asks it a third time, at the insert itself.
      const asked = await tx.execute(sql`select operator_invitation_issuer_seated() as seated`);
      if ((asked.rows[0] as { seated?: unknown } | undefined)?.seated !== true) throw new OperatorRedeemRefusal("issuer_revoked");
      const made = await writeOperator(
        tx,
        tenantId,
        { name: row.name, slug: row.slug, ownerEmail: row.ownerEmail, note: row.note ?? "" },
        row.invitedBy,
        { invitationId: row.id },
      );
      await tx
        .update(operatorInvitations)
        .set({ state: "accepted", acceptedAt: sql`now()`, acceptedBy: input.userId, acceptedTenantId: tenantId })
        .where(eq(operatorInvitations.id, row.id));
      return { slug: made.slug, tenantId };
    });
  } catch (cause) {
    if (isUniqueViolation(cause, "tenants_slug_unique")) throw new OperatorRedeemRefusal("slug_taken");
    throw cause;
  }
}

/** How many invitations are pending and in date — the operators page's count, counted in the request (R1c, stop 4). */
export async function pendingOperatorInvitations(viewerUserId: string): Promise<number> {
  return (await listOperatorInvitations(viewerUserId)).filter((row) => row.state === "pending").length;
}
