import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { getSession } from "@/auth";
import { REASON_FLOOR, ownsOrAdministers, readDeskOperator, readSeatStrip } from "@/modules/platform";
import { ClearFlash } from "../../../../../../../_components/clear-flash";
import { assetsAt, deskAt, entitiesAt } from "../../../../../../../_components/offering-desk";
import { assetPath, entitiesPath, entityPath, seatsPath } from "../../../../../../../_components/operator-form";
import { PageHeader } from "../../../../../../../_components/page-header";
import { Card, RecordList, StatusLine, cancelClass, inputClass, reasonFormClass, submitClass } from "../../../../../../../_components/shared";
import { ISSUER_WORDS, SEAT_WORDS, invitationRecordState, invitedCell, seatMessageOf, withdrawSentence } from "../../../../../../../_components/words";
import { actOnSeats } from "../../../../actions";

/**
 * *WITHDRAW AN INVITATION* (SPEC-0005 desk chore 6, §3.6): the revoke page's
 * shape with the invitation's facts — no drawing of its own.
 *
 * THE GATE, IN THE PUBLISH PAGE'S ORDER: the session; the desk, for its owner
 * or an admin alone; the asset among the desk's, its entity for the crumb;
 * then THE INVITATION AMONG THIS ASSET'S, PENDING OR EXPIRED — the two states
 * the strip offered *withdraw* on, the platform ending a pending row and an
 * expired one being a pending row past its time. An accepted one is a seat
 * now (revoke the seat), a withdrawn one is withdrawn, another asset's and
 * another operator's are nothing here: the one 404, the operator's own pages'
 * sentence (addendum 1, A6). Decided outside any `try`.
 *
 * THE RECORD — *The invitation*: the address, the role, who invited and
 * when, its state (*pending · expires in n days*, or *expired*). THE FIELD —
 * *Reason*: required, four rows (A9), at most 1,000, the card's width (§6.6);
 * the helper; *Withdraw the invitation*, and *Cancel* back to the seats page.
 *
 * POSTED: `actOnSeats`, unbound. A blank reason and a fault come back here;
 * an invitation no longer pending, and success, land on the seats page
 * (§3.7). An invitation that expires between the page and the post is still
 * ended: the platform ends a pending row either way.
 *
 * Rendered on demand, never prerendered: one person's view of one tenant's data.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

/** Parsed, not indexed: the one key this page answers. */
const actSearchParams = z.object({ msg: z.string().optional() });

export default async function WithdrawInvitationPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; assetId: string; invitationId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  // DECIDED OUTSIDE ANY `try`: `notFound()` works by throwing (Framework traps).
  const { slug, assetId, invitationId } = await params;
  const desk = await deskAt(session.userId, slug);
  if (!desk || !ownsOrAdministers(desk)) notFound();

  const [operator, assets, entities] = await Promise.all([readDeskOperator(desk), assetsAt(desk), entitiesAt(desk)]);
  const asset = assets.find((row) => row.id === assetId);
  if (!asset) notFound();
  const entity = entities.find((row) => row.id === asset.legalEntityId);
  // A SAME-TENANT KEY: an asset's entity is always there — and if it ever is not, the one sentence, never a 500.
  if (!entity) notFound();
  // THE INVITATION IS THIS ASSET'S, PENDING OR EXPIRED — or the one refusal.
  const now = new Date();
  const invitation = (await readSeatStrip(desk, asset.id, now)).invitations.find(
    (row) => row.invitationId === invitationId && (row.state === "pending" || row.state === "expired"),
  );
  if (!invitation) notFound();

  const query = actSearchParams.safeParse(await searchParams);
  // THE FORM'S OWN TWO: a blank reason and a fault. Every other key is the seats page's.
  const said = seatMessageOf(query.success ? query.data.msg : undefined);
  const message = said === "seat_reason" || said === "seat_failed" ? said : null;
  const seats = seatsPath(operator.slug, asset.id);

  return (
    <main className="flex flex-col gap-4">
      <PageHeader
        crumb={[
          { text: ISSUER_WORDS.legalEntities, href: entitiesPath(operator.slug) },
          { text: entity.legalName, href: entityPath(operator.slug, entity.id) },
          { text: asset.name, href: assetPath(operator.slug, asset.id) },
          { text: SEAT_WORDS.seats, href: seats },
        ]}
        title={SEAT_WORDS.withdrawTitle}
        facts={withdrawSentence(invitation, asset.name)}
      />
      <Suspense fallback={null}>
        <ClearFlash />
      </Suspense>
      {message ? <StatusLine>{SEAT_WORDS[message]}</StatusLine> : null}

      <Card title={SEAT_WORDS.theInvitation}>
        <RecordList
          rows={[
            [SEAT_WORDS.address, invitation.email],
            [SEAT_WORDS.role, invitation.role],
            [SEAT_WORDS.invited, invitedCell(invitation)],
            [SEAT_WORDS.state, invitationRecordState(invitation, now)],
          ]}
        />
      </Card>

      <Card title={SEAT_WORDS.reason}>
        {/* EVERY VALUE FROM THE FORM, never closed over (Framework traps): the action is unbound. */}
        <form action={actOnSeats} className={reasonFormClass}>
          <input type="hidden" name="slug" value={operator.slug} />
          <input type="hidden" name="assetId" value={asset.id} />
          <input type="hidden" name="act" value="withdraw" />
          <input type="hidden" name="invitationId" value={invitation.invitationId} />
          {/* THE REASON'S FLOOR AS A COURTESY (desk chore 10, ruling 3.4): the platform's number; the platform the gate. */}
          <textarea
            name="reason"
            required
            minLength={REASON_FLOOR}
            maxLength={1000}
            rows={4}
            placeholder={SEAT_WORDS.withdrawPlaceholder}
            aria-label={SEAT_WORDS.reason}
            className={`${inputClass} w-full`}
          />
          <p className="text-neutral-600">{SEAT_WORDS.withdrawHelper}</p>
          <div className="flex items-center gap-4">
            <button type="submit" className={submitClass}>
              {SEAT_WORDS.withdrawButton}
            </button>
            <a href={seats} className={cancelClass}>
              {ISSUER_WORDS.cancel}
            </a>
          </div>
        </form>
      </Card>
    </main>
  );
}
