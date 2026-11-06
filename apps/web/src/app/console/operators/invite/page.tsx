import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/auth";
import { readFormDraft } from "@/app/_lib/form-draft-cookie";
import { cancelClass, formClass, submitClass } from "@/app/o/_components/shared";
import { consoleAt } from "../../_components/console-reads";
import { OperatorFields } from "../../_components/operator-fields";
import { CONSOLE_MESSAGES, CONSOLE_PATHS, INVITATIONS_WORDS, INVITE_OPERATOR_REFUSED, OPERATOR_FORM, consoleMessageOf, refusedBy } from "../../_components/words";
import { issueInvitation } from "./actions";

/**
 * INVITE AN OPERATOR (SPEC-0005 R1c, stop 4; the brief's 3.7 (a)) — beside New
 * operator: the same four fields, validated as `createOperator` validates
 * them, and *Create the invitation*. The owner signs in at the link with the
 * address given here and makes the operator themselves; the platform made the
 * decision, and the record says who. A refusal comes back as `?msg=`, its
 * sentence above the form and the form holding what was typed — the draft
 * cookie, never the URL (stop 8). On success the invitations page, with the
 * link's mask. The form's action is a module's (the bound-action trap).
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function InviteOperatorPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  if (!(await consoleAt(session.userId))) notFound();
  const message = consoleMessageOf((await searchParams).msg);
  // THE DRAFT FOR THIS FORM'S OWN REFUSAL ALONE (addendum 1, F): another page's banner opens the form empty.
  const draft = refusedBy(INVITE_OPERATOR_REFUSED, message) ? await readFormDraft("invite-operator") : null;

  return (
    <main className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">{INVITATIONS_WORDS.form.title}</h1>
      <p className="text-sm text-neutral-600">{INVITATIONS_WORDS.form.lead}</p>
      {message ? (
        <p role="status" className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">
          {CONSOLE_MESSAGES[message]}
        </p>
      ) : null}
      <form action={issueInvitation} className={formClass}>
        <OperatorFields draft={draft} />
        <div className="flex items-center gap-4">
          <button type="submit" className={submitClass}>
            {INVITATIONS_WORDS.form.submit}
          </button>
          <a href={CONSOLE_PATHS.operators} className={cancelClass}>
            {OPERATOR_FORM.cancel}
          </a>
        </div>
      </form>
    </main>
  );
}
