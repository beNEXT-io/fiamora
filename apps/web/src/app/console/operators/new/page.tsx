import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/auth";
import { cancelClass, formClass, inputClass, labelClass, submitClass } from "@/app/o/_components/shared";
import { consoleAt } from "../../_components/console-reads";
import { CONSOLE_MESSAGES, CONSOLE_PATHS, OPERATOR_FORM, consoleMessageOf } from "../../_components/words";
import { makeOperator } from "./actions";

/**
 * NEW OPERATOR (SPEC-0005 R1a, stop 5; the charter's P-3): an operator is made
 * here and nowhere else — a name, a slug, the owner's address, a note — by a
 * person who holds a live platform seat. The act is `makeOperator`; a refusal
 * comes back as `?msg=` and this page says its sentence above the form, and a
 * key it does not know says nothing. On success the Operators page, with its
 * banner.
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

  return (
    <main className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">{OPERATOR_FORM.title}</h1>
      {message ? (
        <p role="status" className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">
          {CONSOLE_MESSAGES[message]}
        </p>
      ) : null}
      <form action={makeOperator} className={formClass}>
        <label className="flex flex-col gap-1">
          <span className={labelClass}>{OPERATOR_FORM.name}</span>
          <input name="name" required maxLength={120} className={inputClass} />
        </label>
        <label className="flex flex-col gap-1">
          <span className={labelClass}>{OPERATOR_FORM.slug}</span>
          <input name="slug" required maxLength={63} pattern="[a-z0-9]([a-z0-9\-]{0,61}[a-z0-9])?" className={inputClass} />
          <span className="text-xs text-neutral-600">{OPERATOR_FORM.slugHint}</span>
        </label>
        <label className="flex flex-col gap-1">
          <span className={labelClass}>{OPERATOR_FORM.ownerEmail}</span>
          <input name="ownerEmail" type="email" required className={inputClass} />
        </label>
        <label className="flex flex-col gap-1">
          <span className={labelClass}>{OPERATOR_FORM.note}</span>
          <textarea name="note" maxLength={200} rows={2} className={inputClass} />
        </label>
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
