import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/auth";
import { REASON_FLOOR, readOperatorInvitation } from "@/modules/platform";
import { RecordList, cancelClass, formClass, inputClass, labelClass, submitClass } from "@/app/o/_components/shared";
import { clock } from "@/app/o/_components/words";
import { consoleAt } from "../../../_components/console-reads";
import { CONSOLE_MESSAGES, CONSOLE_PATHS, INVITATIONS_WORDS, consoleMessageOf, messageHref, personWords } from "../../../_components/words";
import { withdrawInvitation } from "../../actions";

/**
 * WITHDRAW AN OPERATOR INVITATION (SPEC-0005 R1c, stop 4) — the act page's
 * shape: the invitation in a key table, then a reason of at least
 * `REASON_FLOOR` characters and *Withdraw the invitation*. Pending only, in
 * date or not; one that is not pending is the invitations page's to say
 * (`not_pending`); an address that names none is this route's not-found.
 * The invitation travels in the form's own hidden field, resolved inside
 * the action (the bound-action trap). Withdrawn is final: a fresh invitation
 * replaces it, never the same one revived (ruling 3).
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function WithdrawInvitationPage({
  params,
  searchParams,
}: {
  params: Promise<{ invitationId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  if (!(await consoleAt(session.userId))) notFound();
  const { invitationId } = await params;
  const invitation = await readOperatorInvitation(session.userId, invitationId);
  if (!invitation) notFound();
  if (invitation.state === "accepted" || invitation.state === "withdrawn") redirect(messageHref(CONSOLE_PATHS.invitations, "operator_invitation_not_pending"));
  const message = consoleMessageOf((await searchParams).msg);
  const words = INVITATIONS_WORDS.withdrawForm;

  return (
    <main className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">{words.title}</h1>
      {message ? (
        <p role="status" className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">
          {CONSOLE_MESSAGES[message]}
        </p>
      ) : null}
      <RecordList
        rows={[
          [words.operator, invitation.name],
          [words.slug, invitation.slug],
          [words.owner, invitation.ownerEmail],
          [words.issued, `${clock(invitation.invitedAt)} · by ${personWords(invitation.invitedBy)}`],
        ]}
      />
      <form action={withdrawInvitation} className={formClass}>
        <input type="hidden" name="invitationId" value={invitation.id} />
        <label className="flex flex-col gap-1">
          <span className={labelClass}>{words.reason}</span>
          <textarea name="reason" required minLength={REASON_FLOOR} maxLength={1000} rows={2} className={inputClass} />
          <span className="text-xs text-neutral-600">{words.reasonHint}</span>
        </label>
        <div className="flex items-center gap-4">
          <button type="submit" className={submitClass}>
            {words.submit}
          </button>
          <a href={CONSOLE_PATHS.invitations} className={cancelClass}>
            {words.cancel}
          </a>
        </div>
      </form>
    </main>
  );
}
