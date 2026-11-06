import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/auth";
import { REASON_FLOOR, readPlatformSeat } from "@/modules/platform";
import { RecordList, cancelClass, formClass, inputClass, labelClass, submitClass } from "@/app/o/_components/shared";
import { clock } from "@/app/o/_components/words";
import { consoleAt } from "../../../_components/console-reads";
import { CONSOLE_MESSAGES, CONSOLE_PATHS, SEATS_WORDS, consoleMessageOf, messageHref, personWords } from "../../../_components/words";
import { revokeSeat } from "../../actions";

/**
 * REVOKE A PLATFORM SEAT (SPEC-0005 R1c, stop 3; the brief's 2.1): the act
 * page's shape — the seat in a key table, then a reason of at least
 * `REASON_FLOOR` characters and *Revoke the seat*. The seat travels in the
 * form's own hidden field, resolved inside the action — never closed over
 * (the bound-action trap). THE READER'S OWN SEAT: no form, and the sentence
 * that says why — another person who holds a seat revokes it. A seat
 * revoked already is the seats page's to say (`not_live`); an address that
 * names no seat is this route's not-found.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function RevokeSeatPage({
  params,
  searchParams,
}: {
  params: Promise<{ seatId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  if (!(await consoleAt(session.userId))) notFound();
  const { seatId } = await params;
  const seat = await readPlatformSeat(session.userId, seatId);
  if (!seat) notFound();
  if (seat.revokedAt !== null) redirect(messageHref(CONSOLE_PATHS.seats, "platform_seat_not_live"));
  const message = consoleMessageOf((await searchParams).msg);

  return (
    <main className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">{SEATS_WORDS.revokeForm.title}</h1>
      {message ? (
        <p role="status" className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">
          {CONSOLE_MESSAGES[message]}
        </p>
      ) : null}
      <RecordList
        rows={[
          [SEATS_WORDS.revokeForm.person, personWords(seat.person)],
          [SEATS_WORDS.revokeForm.granted, `${clock(seat.grantedAt)} · ${seat.grantedBy === null ? SEATS_WORDS.bootstrap : `by ${personWords(seat.grantedBy)}`}`],
        ]}
      />
      {seat.yours ? (
        <p className="text-neutral-600">{CONSOLE_MESSAGES.platform_seat_own_seat}</p>
      ) : (
        <form action={revokeSeat} className={formClass}>
          <input type="hidden" name="seatId" value={seat.seatId} />
          <label className="flex flex-col gap-1">
            <span className={labelClass}>{SEATS_WORDS.revokeForm.reason}</span>
            <textarea name="reason" required minLength={REASON_FLOOR} maxLength={1000} rows={2} className={inputClass} />
            <span className="text-xs text-neutral-600">{SEATS_WORDS.revokeForm.reasonHint}</span>
          </label>
          <div className="flex items-center gap-4">
            <button type="submit" className={submitClass}>
              {SEATS_WORDS.revokeForm.submit}
            </button>
            <a href={CONSOLE_PATHS.seats} className={cancelClass}>
              {SEATS_WORDS.revokeForm.cancel}
            </a>
          </div>
        </form>
      )}
    </main>
  );
}
