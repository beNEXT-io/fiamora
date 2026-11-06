import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/auth";
import { REASON_FLOOR } from "@/modules/platform";
import { cancelClass, formClass, inputClass, labelClass, submitClass } from "@/app/o/_components/shared";
import { consoleAt } from "../../_components/console-reads";
import { CONSOLE_MESSAGES, CONSOLE_PATHS, SEATS_WORDS, consoleMessageOf } from "../../_components/words";
import { grantSeat } from "../actions";

/**
 * GRANT A SEAT (SPEC-0005 R1c, stop 3; the brief's 2.1): an address and a
 * reason of at least `REASON_FLOOR` characters, by a person who holds a live
 * platform seat. The act is `grantSeat`; a refusal comes back as `?msg=` and
 * this page says its sentence above the form. The form's action is a
 * module's, closing over nothing rendered (the bound-action trap).
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function GrantSeatPage({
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
      <h1 className="text-2xl font-semibold tracking-tight">{SEATS_WORDS.form.title}</h1>
      {message ? (
        <p role="status" className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">
          {CONSOLE_MESSAGES[message]}
        </p>
      ) : null}
      <form action={grantSeat} className={formClass}>
        <label className="flex flex-col gap-1">
          <span className={labelClass}>{SEATS_WORDS.form.email}</span>
          <input name="email" type="email" required className={inputClass} />
        </label>
        <label className="flex flex-col gap-1">
          <span className={labelClass}>{SEATS_WORDS.form.reason}</span>
          <textarea name="reason" required minLength={REASON_FLOOR} maxLength={1000} rows={2} className={inputClass} />
          <span className="text-xs text-neutral-600">{SEATS_WORDS.form.reasonHint}</span>
        </label>
        <div className="flex items-center gap-4">
          <button type="submit" className={submitClass}>
            {SEATS_WORDS.form.submit}
          </button>
          <a href={CONSOLE_PATHS.seats} className={cancelClass}>
            {SEATS_WORDS.form.cancel}
          </a>
        </div>
      </form>
    </main>
  );
}
