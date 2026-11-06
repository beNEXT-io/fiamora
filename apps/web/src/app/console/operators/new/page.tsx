import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/auth";
import { readFormDraft } from "@/app/_lib/form-draft-cookie";
import { cancelClass, formClass, submitClass } from "@/app/o/_components/shared";
import { consoleAt } from "../../_components/console-reads";
import { OperatorFields } from "../../_components/operator-fields";
import { CONSOLE_MESSAGES, CONSOLE_PATHS, NEW_OPERATOR_REFUSED, OPERATOR_FORM, consoleMessageOf, refusedBy } from "../../_components/words";
import { makeOperator } from "./actions";

/**
 * NEW OPERATOR (SPEC-0005 R1a, stop 5; the charter's P-3): an operator is made
 * here and nowhere else — a name, a slug, the owner's address, a note — by a
 * person who holds a live platform seat. The act is `makeOperator`; a refusal
 * comes back as `?msg=` and this page says its sentence above the form, and a
 * key it does not know says nothing — and the form holds what was typed,
 * from the draft cookie the refusing action wrote (R1c, stop 8), never from
 * the URL. On success the Operators page, with its banner.
 *
 * THE FORM'S ACTION IS A MODULE'S, closing over nothing rendered here — the
 * bound-action trap (CLAUDE.md's framework traps) cannot fire.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function NewOperatorPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  if (!(await consoleAt(session.userId))) notFound();
  const message = consoleMessageOf((await searchParams).msg);
  // A REFUSED FORM KEEPS WHAT WAS TYPED (R1c, stop 8): the draft read back only where THIS FORM'S OWN REFUSAL came back
  // with it (addendum 1, F) — another page's banner, or a crafted message, opens the form empty.
  const draft = refusedBy(NEW_OPERATOR_REFUSED, message) ? await readFormDraft("new-operator") : null;

  return (
    <main className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">{OPERATOR_FORM.title}</h1>
      {message ? (
        <p role="status" className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">
          {CONSOLE_MESSAGES[message]}
        </p>
      ) : null}
      <form action={makeOperator} className={formClass}>
        <OperatorFields draft={draft} />
        <div className="flex items-center gap-4">
          <button type="submit" className={submitClass}>
            {OPERATOR_FORM.submit}
          </button>
          <a href={CONSOLE_PATHS.operators} className={cancelClass}>
            {OPERATOR_FORM.cancel}
          </a>
        </div>
      </form>
    </main>
  );
}
