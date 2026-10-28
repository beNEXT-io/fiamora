import type { ReactNode } from "react";
import type { CaseRow } from "./words";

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
 * §3.7): the crumb, the heading, the sentence that says what the act does, the
 * record as a card, the act's answer where one came back, and the form — its
 * fields by act, the one button and *Cancel*. Commit 1's stub, with its real
 * signature: it arrives at commit 4.
 */
export function ActPage(props: {
  crumb: readonly { text: string; href: string }[] | undefined;
  heading: string;
  sentence: string;
  record: { title: string; rows: readonly CaseRow[]; lines?: readonly string[] };
  banner: string | null;
  form: ActPageForm;
}): ReactNode {
  void props;
  throw new Error("desk chore 8a: the act page arrives at commit 4");
}
