import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { getSession } from "@/auth";
import { REASON_FLOOR, ownsOrAdministers, readDeskOperator, readSeatStrip } from "@/modules/platform";
import { ClearFlash } from "../../../../../../_components/clear-flash";
import { assetsAt, deskAt, entitiesAt } from "../../../../../../_components/offering-desk";
import { assetPath, entitiesPath, entityPath, seatsPath } from "../../../../../../_components/operator-form";
import { PageHeader } from "../../../../../../_components/page-header";
import { Card, RecordList, StatusLine, cancelClass, inputClass, reasonFormClass, submitClass } from "../../../../../../_components/shared";
import { ISSUER_WORDS, SEAT_WORDS, grantedCell, personCell, revokeSentence, seatMessageOf } from "../../../../../../_components/words";
import { actOnSeats } from "../../../actions";

/**
 * *REVOKE A SEAT* (SPEC-0005 desk chore 6, §3.5; the charter's §2a rule 2):
 * an act on a page of its own, the record above the field — where the strip
 * carried a reason input and a button inline on a reading page.
 *
 * THE GATE, IN THE PUBLISH PAGE'S ORDER: the session; the desk the slug names,
 * for its owner or an admin alone; the asset among the desk's (`assetsAt`), its
 * entity for the crumb; then THE SEAT LIVE AND THIS ASSET'S — found among the
 * strip's live rows by id. Anything else is the one 404 with the operator's
 * own pages' sentence (`not-found.tsx`; addendum 1, A6): a seat holder, the
 * issuer seat among them; a stranger; another operator's owner; a seat of
 * another asset; a seat already revoked; another operator's; an id that is
 * nobody's or not one. Decided outside any `try`.
 *
 * THE HEAD: the crumb *Legal entities › ⟨entity⟩ › ⟨asset⟩ › Seats*, every
 * step a link, the last the seats page; the heading; the sentence beneath
 * saying what ends and that the record keeps who, when and why (rule 3).
 *
 * THE RECORD — *The seat*: the person, the role, who granted it and when.
 * THE FIELD — *Reason*: required, four rows (addendum 1, A9: the drawing's
 * height), at most 1,000 characters (the action's cap), the card's width —
 * a reason is prose (`reasonFormClass`, §6.6); the helper says where it will
 * be shown; *Revoke the seat*, and *Cancel* back to the seats page.
 *
 * POSTED: `actOnSeats`, unbound, the form's hidden fields its own. A blank
 * reason — a forged post past the browser's `required` — and a fault come
 * back HERE with their sentence; a seat no longer live, and success, land on
 * the seats page, where the row already says so (§3.7, §6.7).
 *
 * Rendered on demand, never prerendered: one person's view of one tenant's data.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

/** Parsed, not indexed: the one key this page answers. */
const actSearchParams = z.object({ msg: z.string().optional() });

export default async function RevokeSeatPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; assetId: string; seatId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  // DECIDED OUTSIDE ANY `try`: `notFound()` works by throwing (Framework traps).
  const { slug, assetId, seatId } = await params;
  const desk = await deskAt(session.userId, slug);
  if (!desk || !ownsOrAdministers(desk)) notFound();

  const [operator, assets, entities] = await Promise.all([readDeskOperator(desk), assetsAt(desk), entitiesAt(desk)]);
  const asset = assets.find((row) => row.id === assetId);
  if (!asset) notFound();
  const entity = entities.find((row) => row.id === asset.legalEntityId);
  // A SAME-TENANT KEY: an asset's entity is always there — and if it ever is not, the one sentence, never a 500.
  if (!entity) notFound();
  // THE SEAT IS LIVE AND THIS ASSET'S — or the one refusal: a revoked seat's page is gone, and so is another asset's.
  const seat = (await readSeatStrip(desk, asset.id)).live.find((row) => row.seatId === seatId);
  if (!seat) notFound();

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
        title={SEAT_WORDS.revokeTitle}
        facts={revokeSentence(seat, asset.name)}
      />
      <Suspense fallback={null}>
        <ClearFlash />
      </Suspense>
      {message ? <StatusLine>{SEAT_WORDS[message]}</StatusLine> : null}

      <Card title={SEAT_WORDS.theSeat}>
        <RecordList
          rows={[
            [SEAT_WORDS.person, personCell(seat.name, seat.email)],
            [SEAT_WORDS.role, seat.role],
            [SEAT_WORDS.granted, grantedCell(seat)],
          ]}
        />
      </Card>

      <Card title={SEAT_WORDS.reason}>
        {/* EVERY VALUE FROM THE FORM, never closed over (Framework traps): the action is unbound. */}
        <form action={actOnSeats} className={reasonFormClass}>
          <input type="hidden" name="slug" value={operator.slug} />
          <input type="hidden" name="assetId" value={asset.id} />
          <input type="hidden" name="act" value="revoke" />
          <input type="hidden" name="seatId" value={seat.seatId} />
          {/* THE REASON'S FLOOR AS A COURTESY (desk chore 10, ruling 3.4): the platform's number; the platform the gate. */}
          <textarea
            name="reason"
            required
            minLength={REASON_FLOOR}
            maxLength={1000}
            rows={4}
            placeholder={SEAT_WORDS.revokePlaceholder}
            aria-label={SEAT_WORDS.reason}
            className={`${inputClass} w-full`}
          />
          <p className="text-neutral-600">{SEAT_WORDS.revokeHelper}</p>
          <div className="flex items-center gap-4">
            <button type="submit" className={submitClass}>
              {SEAT_WORDS.revokeButton}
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
