import type { ReactNode } from "react";
import { CaseRecordCard } from "./case-cards";
import { PageHeader } from "./page-header";
import { StatusLine, cancelClass, inputClass, submitClass } from "./shared";
import { CASE_PAGE_WORDS, ISSUER_WORDS, type CaseRow } from "./words";

/** One field of an act page's form (§3.2): a reason from the act's own list, a note with its hint, a hold's hours with its default and ceiling. */
export interface ActPageForm {
  action: (formData: FormData) => Promise<void>;
  /** The hidden fields, every one from the page — never closed over (Framework traps). */
  hidden: Readonly<Record<string, string>>;
  reasons: readonly { code: string; words: string }[] | null;
  note: boolean;
  hours: { default: number; max: number; hint: string } | null;
  button: string;
  cancelHref: string;
}

/**
 * ONE SHAPE FOR AN ACT ON A PAGE OF ITS OWN (SPEC-0005 desk chore 8a, §3.2,
 * §3.7; the order §3): the publish page's — the crumb, the heading, the
 * sentence that says what the act does, the record as a card, the act's
 * answer where one came back, and the form in a controls row: its fields by
 * act, the one button and *Cancel* beside it. The publish, revoke, withdraw
 * and Tokenize pages share it in all but name; the case's four acts are the
 * first to draw it, 8b's three the next.
 *
 * WHAT IS OWED, ON *COMPLETE THE DECISION* (A6; the order §3): no reason, no
 * note — the record, then the lines saying what completing would complete,
 * then the button.
 *
 * THE FLASH IS THE ROUTE'S (`no-client-js.test.ts` names the files that mount
 * `ClearFlash`): the page file hands it in, and it sits where the case page's
 * does, beneath the head.
 */
export function ActPage({
  crumb,
  heading,
  sentence,
  record,
  owed,
  banner,
  flash,
  form,
}: {
  crumb: readonly { text: string; href: string }[] | undefined;
  heading: string;
  sentence: string;
  record: { title: string; rows: readonly CaseRow[] };
  owed?: readonly string[];
  banner: string | null;
  flash: ReactNode;
  form: ActPageForm;
}): ReactNode {
  return (
    <main className="flex flex-col gap-4">
      <PageHeader crumb={crumb} title={heading} facts={sentence} />
      {flash}
      {banner ? <StatusLine>{banner}</StatusLine> : null}

      <CaseRecordCard title={record.title} rows={record.rows} />
      {owed && owed.length > 0 ? (
        <div className="flex flex-col gap-1 text-sm">
          {owed.map((line, i) => (
            <p key={i}>{line}</p>
          ))}
        </div>
      ) : null}

      {/* THE ACT'S ROW, not a column of fields (`width.test.ts`): EVERY VALUE FROM THE PAGE, never closed over — the action is unbound. */}
      <form action={form.action} className="flex flex-wrap items-center gap-4 text-sm">
        {Object.entries(form.hidden).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        {form.reasons ? (
          // THE FIRST OPTION THE PROMPT, DISABLED: nothing is chosen by accident.
          <select name="reasonCode" required defaultValue="" aria-label={CASE_PAGE_WORDS.reason} className={inputClass}>
            <option value="" disabled>
              {CASE_PAGE_WORDS.reason}
            </option>
            {form.reasons.map((reason) => (
              <option key={reason.code} value={reason.code}>
                {reason.words}
              </option>
            ))}
          </select>
        ) : null}
        {form.note ? (
          <input name="note" maxLength={1000} aria-label={CASE_PAGE_WORDS.noteHint} placeholder={CASE_PAGE_WORDS.noteHint} className={`${inputClass} w-80`} />
        ) : null}
        {form.hours ? (
          // A5: THE HOURS AND THE HINT THAT SAYS THEM — the button says Hold; the field says how long.
          <label className="flex items-center gap-2">
            <input type="number" name="holdHours" min={1} max={form.hours.max} defaultValue={form.hours.default} className={`${inputClass} w-20`} />
            <span className="text-neutral-600">{form.hours.hint}</span>
          </label>
        ) : null}
        <button type="submit" className={submitClass}>
          {form.button}
        </button>
        <a href={form.cancelHref} className={cancelClass}>
          {ISSUER_WORDS.cancel}
        </a>
      </form>
    </main>
  );
}
