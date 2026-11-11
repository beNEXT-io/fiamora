import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { getSession } from "@/auth";
import { SEAT_LINK_ROUTE, readSeatLink } from "@/app/_lib/seat-link-cookie";
import {
  AssetPolicyMissing,
  dutiesWarning,
  listAssetSeats,
  ownsOrAdministers,
  policyHistory,
  readDeskOperator,
  readSeatLinkInvitation,
  readSeatStrip,
  resolveAsset,
  tokenExponentOf,
} from "@/modules/platform";
import { Toned } from "../../../../_components/toned";
import { ClearFlash } from "../../../../_components/clear-flash";
import { deskAt, entitiesAt, refusalToNull } from "../../../../_components/offering-desk";
import { assetPath, entitiesPath, entityPath, policyPath, policyReportPath, revokeSeatPath, withdrawInvitationPath } from "../../../../_components/operator-form";
import { PageHeader } from "../../../../_components/page-header";
import { Card, StatusLine, inputClass, submitClass } from "../../../../_components/shared";
import { Table, type TableColumn, stackedCell } from "../../../../_components/table";
import {
  ISSUER_WORDS,
  POLICY_COLUMNS,
  POLICY_WORDS,
  SEAT_COLUMNS,
  SEAT_WORDS,
  dutiesWarningLines,
  policyCells,
  policyRecordedBanner,
  grantedCell,
  invitationStateCell,
  invitationWhen,
  personCell,
  reasonCell,
  revokedCell,
  seatLinkMask,
  SEAT_INVITE_ANSWERS,
  seatMessageOf,
  seatsTitle,
} from "../../../../_components/words";
import { actOnSeats } from "../actions";

/**
 * *SEATS ON ⟨THE ASSET⟩* (SPEC-0005 desk chore 6, §3.3; the charter's §7
 * I-2): where an asset's seats are administered — three tables and the invite
 * form — for anyone the asset page admits, the acts for the owner or an admin
 * alone. The strip that sat above the asset page's tabs, its forms inline,
 * came here (§3.2): a reading page carries no act.
 *
 * THE GATE IS THE ASSET PAGE'S (the order §0.3): the session; the desk the
 * slug names; `resolveAsset` — a live seat on THIS asset or the membership —
 * else the one 404, the desk's sentence (`not-found.tsx` re-exports it):
 * another operator's asset, an id that is nobody's or not one, a seat
 * elsewhere at the operator, a stranger. Decided outside any `try`.
 *
 * THE HEAD: the crumb for a holder of the operator — the asset's ancestors
 * and the asset, every step a link — and none for a seat holder, as on the
 * asset page; the heading; the sentence beneath it for everyone (rule 3).
 * The menu marks the asset's word as an ancestor by the pathname alone.
 *
 * THE RECORDS, FOR EVERYONE THE PAGE ADMITS — nothing is hidden; only the acts
 * are the owner's (W3):
 *   LIVE SEATS, always — the person's name and address, the role as text
 *   (§6.2), who granted it and when, *on acceptance* where an invitation
 *   became it; for a holder of the operator a last column of *revoke*, each a
 *   link to the seat's own page. *No seats yet.* and no table where nobody
 *   holds one.
 *   INVITATIONS and REVOKED SEATS, each only when it has rows (§6.4, rule 7):
 *   an invitation in its state with its actor, the clock of its state's own
 *   event (§6.5), *withdraw* on a pending or expired row for a holder of the
 *   operator; a revoked seat with who, when and why.
 * THE INVITE FORM, in its own card, for the owner or an admin alone — nobody
 * who is not the operator sees a form that writes. After an invite the act
 * comes back here and the MASK stands beneath the form: the address the link
 * is for, and the way to `/o/seat-link`, which shows it once (W3 ruling 15);
 * the cookie's id proved this asset's under this desk, the token nowhere on
 * the page — no markup, no prop, no payload (P43).
 *
 * THE COLUMNS ARE THE DRAWING'S (`desk-chore-6-manage-seats.png`, measured):
 * each width the drawn column less the 16 px `Table` adds for the cell's
 * padding (addendum 1, A2); the act column taken from the Invitations
 * table's State and When (A3). WHEN HOLDS ITS CLOCK ON ONE LINE: 176, State
 * 308, the drawn 192 and 324 (addendum 3) — "29 Sep 2026, 09:50 UTC" is 161
 * px of ink, and A3's 160 broke it before *UTC*.
 *
 * WHAT AN ACT CAME BACK TO: the seats' eight `?msg=` keys, each its sentence
 * in the status line; `ClearFlash` takes the key back out of the URL (P41).
 *
 * Rendered on demand, never prerendered: one person's view of one tenant's data.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

/** Parsed, not indexed: the keys this page answers — and, beside the policy's, the version it recorded (W4). Anything else is ignored, not refused. */
const seatsSearchParams = z.object({ msg: z.string().optional(), version: z.string().optional() });

/** The tables' widths — the drawing's columns less the cell's own 16 px (A2, A3); the last of each takes the rest. */
const columns = (labels: readonly string[], widths: readonly (string | undefined)[]): TableColumn[] =>
  labels.map((label, index) => ({ label, width: widths[index] }));
const LIVE = columns(SEAT_COLUMNS.live, ["300px", "100px", "320px"]);
const INVITATIONS = columns(SEAT_COLUMNS.invitations, ["200px", "90px", "308px", "176px"]);
const REVOKED = columns(SEAT_COLUMNS.revoked, ["200px", "90px", "300px"]);
/** W4: the Policy card's history — the reason the column that takes the rest, the clock the When column's measure; R2a's Referral, stacked, beside the duties. */
const POLICY = columns(POLICY_COLUMNS, ["60px", "150px", "240px", "140px", undefined, "176px"]);

export default async function SeatsPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; assetId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // BEFORE ANY LOOKUP: with no session there is nobody to refuse.
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const { slug, assetId } = await params;
  const query = seatsSearchParams.safeParse(await searchParams);

  // DECIDED OUTSIDE ANY `try` (Framework traps): the asset page's gate, read for read.
  const desk = await deskAt(session.userId, slug);
  if (!desk) notFound();
  const asset = await resolveAsset(desk, assetId).catch(refusalToNull);
  if (!asset) notFound();

  const holdsOperator = ownsOrAdministers(desk);
  const now = new Date();
  const [operator, strip] = await Promise.all([readDeskOperator(desk), readSeatStrip(desk, asset.assetId, now)]);

  // THE CRUMB, for the owner or an admin: the asset's entity by the schema's own key — the asset page's.
  const entity = holdsOperator ? (await entitiesAt(desk)).find((row) => row.id === asset.legalEntityId) : undefined;
  if (holdsOperator && !entity) notFound();
  const crumb = entity
    ? [
        { text: ISSUER_WORDS.legalEntities, href: entitiesPath(operator.slug) },
        { text: entity.legalName, href: entityPath(operator.slug, entity.id) },
        { text: asset.name, href: assetPath(operator.slug, asset.assetId) },
      ]
    : undefined;

  // THE SEAT LINK'S MASK (W3; addendum 1, ruling 15): read only for the owner or an admin, who alone mint one, and shown
  // only where the invitation the cookie names is THIS asset's under THIS desk. The cookie's token goes no further than here.
  const held = holdsOperator ? await readSeatLink() : null;
  const linked = held ? await readSeatLinkInvitation(desk, held.invitationId) : null;
  const mask = linked && linked.assetId === asset.assetId ? seatLinkMask(linked.email) : null;

  // WHAT THE ACT CAME BACK TO: one of the seats' keys, or nothing — the invite's own four beneath its form, the
  // other four in the page's head (desk chore 8a, addendum 1, A2).
  const message = seatMessageOf(query.success ? query.data.msg : undefined);
  const inviteAnswer = message !== null && (SEAT_INVITE_ANSWERS as readonly string[]).includes(message) ? message : null;
  const headAnswer = message !== null && inviteAnswer === null ? message : null;

  // THE POLICY (W4, ruling 6.4; R2a's second key): every version, newest first — the Policy card's, and the banner's words after the
  // act. An asset without one is a broken row, and the page fails loudly (addendum 1, A).
  const [history, exponent] = await Promise.all([policyHistory(desk.tenantId, asset.assetId), tokenExponentOf(desk.tenantId, asset.assetId)]);
  const [current] = history;
  if (!current) throw new AssetPolicyMissing(asset.assetId);
  // THE BANNER AFTER THE ACT READS THE VERSION FROM THE HISTORY, never its word from the address (addendum 1, I): a
  // version that is not there — a crafted `?version=9` — prints nothing.
  const recorded =
    query.success && query.data.msg === "policy_recorded" ? (history.find((policy) => String(policy.version) === query.data.version) ?? null) : null;
  // THE WARNING (W4, ruling 6.2): whoever holds the issuer and mediator seats here, under the policy in force — for
  // everyone the page admits, *you hold …* to that person. None where nobody does: the page reads as it did before W4.
  const warning = dutiesWarningLines(dutiesWarning(current, await listAssetSeats(desk, asset.assetId), session.userId));

  return (
    <main className="flex flex-col gap-4">
      <PageHeader crumb={crumb} title={seatsTitle(asset.name)} facts={SEAT_WORDS.pageSentence} />
      <Suspense fallback={null}>
        <ClearFlash />
      </Suspense>
      {headAnswer ? <StatusLine>{SEAT_WORDS[headAnswer]}</StatusLine> : null}
      {recorded ? <StatusLine>{policyRecordedBanner(recorded)}</StatusLine> : null}

      <Card title={SEAT_WORDS.liveSeats}>
        {strip.live.length === 0 ? (
          <p className="text-neutral-600">{SEAT_WORDS.noSeats}</p>
        ) : (
          <Table
            cols={LIVE}
            rows={strip.live.map((seat) => ({
              key: seat.seatId,
              cells: [
                personCell(seat.name, seat.email),
                seat.role,
                grantedCell(seat),
                holdsOperator ? { text: SEAT_WORDS.revoke, href: revokeSeatPath(operator.slug, asset.assetId, seat.seatId) } : "",
              ],
            }))}
          />
        )}
        {/* W4: THE OVERLAP, SAID BENEATH THE SEATS — in amber, the one tone kept for a state that needs a person; never modal. */}
        {warning.map((line) => (
          <p key={line}>
            <Toned line={{ text: line, tone: "amber" }} />
          </p>
        ))}
      </Card>

      {/* W4 (ruling 6.4): THE FIFTH CARD, *POLICY* since R2a — both keys — for the owner or an admin, between the seats
          it governs and the form that grants them. Its head the way to change it and the report — what the table cannot
          say (R2a addendum 3: the facts would repeat the top row); its body every version, newest first, the referral
          stacked over its conditions (drawing 1), and the version in force saying so beneath its number. */}
      {holdsOperator ? (
        <Card
          title={POLICY_WORDS.card}
          aside={
            <>
              <a href={policyPath(operator.slug, asset.assetId)} className="text-neutral-900 underline underline-offset-4">
                {POLICY_WORDS.change}
              </a>{" "}
              {/* R2a (stop 5 (d); F10): THE REPORT, beside the dial — the card is the owner's or an admin's, both its readers. */}
              ·{" "}
              <a href={policyReportPath(operator.slug, asset.assetId)} className="text-neutral-900 underline underline-offset-4">
                {POLICY_WORDS.report}
              </a>
            </>
          }
        >
          <Table
            cols={POLICY}
            rows={history.map((policy) => ({
              key: String(policy.version),
              // THE ROW IN FORCE by its version, the policy the page read — the top one, the history newest first.
              cells: policyCells(policy, exponent, policy.version === current.version).map((cell) => (typeof cell === "string" ? cell : stackedCell(cell))),
            }))}
          />
        </Card>
      ) : null}

      {holdsOperator ? (
        <Card title={SEAT_WORDS.inviteTitle}>
          {/* EVERY VALUE FROM THE FORM, never closed over (Framework traps): the action is unbound. */}
          <form action={actOnSeats} className="flex flex-wrap items-center gap-3">
            <input type="hidden" name="slug" value={operator.slug} />
            <input type="hidden" name="assetId" value={asset.assetId} />
            <input type="hidden" name="act" value="invite" />
            <input
              name="email"
              type="email"
              required
              placeholder={SEAT_WORDS.address}
              aria-label={SEAT_WORDS.address}
              className={`${inputClass} w-80`}
            />
            <select name="role" required aria-label={SEAT_WORDS.role} className={inputClass}>
              {(["issuer", "mediator", "auditor"] as const).map((role) => (
                <option key={role} value={role}>
                  {role}
                </option>
              ))}
            </select>
            <button type="submit" className={submitClass}>
              {SEAT_WORDS.invite}
            </button>
          </form>
          {/* THE INVITE'S ANSWER, beneath the form that was filled (A2). */}
          {inviteAnswer ? <StatusLine>{SEAT_WORDS[inviteAnswer]}</StatusLine> : null}
          <p className="text-neutral-600">{SEAT_WORDS.inviteHelper}</p>
          {mask ? (
            <StatusLine>
              {mask}{" "}
              <a href={SEAT_LINK_ROUTE} className="underline underline-offset-4">
                {SEAT_WORDS.showLink}
              </a>
            </StatusLine>
          ) : null}
        </Card>
      ) : null}

      {strip.invitations.length > 0 ? (
        <Card title={SEAT_WORDS.invitations}>
          <Table
            cols={INVITATIONS}
            rows={strip.invitations.map((invitation) => ({
              key: invitation.invitationId,
              cells: [
                invitation.email,
                invitation.role,
                invitationStateCell(invitation, now),
                invitationWhen(invitation),
                holdsOperator && (invitation.state === "pending" || invitation.state === "expired")
                  ? { text: SEAT_WORDS.withdraw, href: withdrawInvitationPath(operator.slug, asset.assetId, invitation.invitationId) }
                  : "",
              ],
            }))}
          />
        </Card>
      ) : null}

      {strip.revoked.length > 0 ? (
        <Card title={SEAT_WORDS.revoked}>
          <Table
            cols={REVOKED}
            rows={strip.revoked.map((seat) => ({
              key: seat.seatId,
              cells: [personCell(seat.name, seat.email), seat.role, revokedCell(seat), reasonCell(seat.reason)],
            }))}
          />
        </Card>
      ) : null}
    </main>
  );
}
