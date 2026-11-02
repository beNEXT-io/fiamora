import type { ReactNode } from "react";
import { CaseRecordCard, type RecordRow } from "./case-cards";
import { PageHeader } from "./page-header";
import { StatusLine, cancelClass, inputClass, submitClass } from "./shared";
import { ISSUER_WORDS } from "./words";

/**
 * AN ACT PAGE'S FORM (§3.2; desk chore 8b, §3.5): the hidden fields, and the
 * fields by act — a select (a case act's reason, the record page's subject),
 * a note (a case act's, optional; an exception act's and the record page's
 * detail, required), the attest page's two dates and its finding, a hold's
 * hours — the one button and *Cancel*.
 */
export interface ActPageForm {
  action: (formData: FormData) => Promise<void>;
  /** The hidden fields, every one from the page — never closed over (Framework traps). */
  hidden: Readonly<Record<string, string>>;
  /** A choice from a list, the first option its prompt, disabled — nothing is chosen by accident. */
  select: { name: string; prompt: string; options: readonly { value: string; words: string }[] } | null;
  /** A line of text, its hint the placeholder and the label. */
  note: { name: string; hint: string; required: boolean; max: number } | null;
  /** A period: two date inputs, each with its default (§0.7). */
  dates: { from: { name: string; label: string; value: string }; to: { name: string; label: string; value: string } } | null;
  /**
   * A text of several lines, its hint the placeholder and the label: the attest page's finding, the policy page's
   * reason. `min`, where the act has a floor, is the field's courtesy (desk chore 10: the policy's `REASON_FLOOR`).
   */
  text: { name: string; hint: string; max: number; min?: number } | null;
  hours: { default: number; max: number; hint: string } | null;
  /**
   * A choice of a few, each its sentence beside it — the duties policy's two words (SPEC-0005 W4, ruling 6.4): the
   * current one checked, so a page read and pressed without a change records what is in force. Absent elsewhere.
   */
  radios?: { name: string; options: readonly { value: string; sentence: string; checked: boolean }[] } | null;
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
 * first to draw it, and the auditor's five the next (desk chore 8b) — the
 * record page with no record card, the brief giving it none (§3.5).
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
  record: { title: string; rows: readonly RecordRow[] } | null;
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

      {record ? <CaseRecordCard title={record.title} rows={record.rows} /> : null}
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
        {form.radios ? (
          // W4: EACH WORD WITH ITS SENTENCE, one a line — a choice read in full before it is made.
          <fieldset className="flex w-full flex-col gap-2">
            {form.radios.options.map((option) => (
              <label key={option.value} className="flex items-center gap-2">
                <input type="radio" name={form.radios?.name} value={option.value} required defaultChecked={option.checked} />
                <span>{option.sentence}</span>
              </label>
            ))}
          </fieldset>
        ) : null}
        {form.select ? (
          // THE FIRST OPTION THE PROMPT, DISABLED: nothing is chosen by accident.
          <select name={form.select.name} required defaultValue="" aria-label={form.select.prompt} className={inputClass}>
            <option value="" disabled>
              {form.select.prompt}
            </option>
            {form.select.options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.words}
              </option>
            ))}
          </select>
        ) : null}
        {form.note ? (
          <input
            name={form.note.name}
            required={form.note.required}
            maxLength={form.note.max}
            aria-label={form.note.hint}
            placeholder={form.note.hint}
            className={`${inputClass} w-80`}
          />
        ) : null}
        {form.dates ? (
          <>
            {[form.dates.from, form.dates.to].map((date) => (
              <label key={date.name} className="flex items-center gap-2">
                <span className="text-neutral-600">{date.label}</span>
                <input type="date" name={date.name} required defaultValue={date.value} className={inputClass} />
              </label>
            ))}
          </>
        ) : null}
        {form.text ? (
          <textarea
            name={form.text.name}
            required
            minLength={form.text.min}
            maxLength={form.text.max}
            rows={3}
            aria-label={form.text.hint}
            placeholder={form.text.hint}
            className={`${inputClass} w-full`}
          />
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
