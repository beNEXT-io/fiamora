import type { ReactNode } from "react";
import type { DraftValues } from "@/app/_lib/form-draft-cookie";
import { inputClass, labelClass } from "@/app/o/_components/shared";
import { OPERATOR_FORM } from "./words";

/**
 * THE FOUR FIELDS AN OPERATOR IS MADE FROM (SPEC-0005 R1c, stops 4 and 8) —
 * New operator's and Invite an operator's, one form body (rule 9): a name, a
 * slug, the owner's address, a note. `draft` is what a refused post typed,
 * read back from the draft cookie by the page only where its `?msg=` came
 * back (`form-draft-cookie.ts`); a fresh visit passes nothing, and every
 * field opens empty.
 */
export function OperatorFields({ draft }: { draft: DraftValues | null }): ReactNode {
  return (
    <>
      <label className="flex flex-col gap-1">
        <span className={labelClass}>{OPERATOR_FORM.name}</span>
        <input name="name" required maxLength={120} defaultValue={draft?.name} className={inputClass} />
      </label>
      <label className="flex flex-col gap-1">
        <span className={labelClass}>{OPERATOR_FORM.slug}</span>
        <input name="slug" required maxLength={63} pattern="[a-z0-9]([a-z0-9\-]{0,61}[a-z0-9])?" defaultValue={draft?.slug} className={inputClass} />
        <span className="text-xs text-neutral-600">{OPERATOR_FORM.slugHint}</span>
      </label>
      <label className="flex flex-col gap-1">
        <span className={labelClass}>{OPERATOR_FORM.ownerEmail}</span>
        <input name="ownerEmail" type="email" required defaultValue={draft?.ownerEmail} className={inputClass} />
      </label>
      <label className="flex flex-col gap-1">
        <span className={labelClass}>{OPERATOR_FORM.note}</span>
        <textarea name="note" maxLength={200} rows={2} defaultValue={draft?.note} className={inputClass} />
      </label>
    </>
  );
}
