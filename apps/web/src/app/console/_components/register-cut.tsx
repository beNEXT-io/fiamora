import type { ReactNode } from "react";
import type { CutView } from "./views";
import { REGISTER_WORDS } from "./words";

const LINK = "text-neutral-900 underline underline-offset-4";

/**
 * A CONSOLE REGISTER'S CUT LINE, DRAWN (console chore 1, stop 1 (a); ruling
 * 3.7): *subjects 1–25 of 29 · later · a page of **25** · 50 · 100* — the
 * current size bold and no link, the other two links keeping the rest of the
 * address. One component for the jobs page's two registers, the Operators
 * register, custody and the invitations (rule 9).
 */
export function RegisterCut({ cut }: { cut: CutView | null }): ReactNode {
  if (cut === null) return null;
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-neutral-600">
      <span>{cut.line}</span>
      {cut.earlier ? (
        <a href={cut.earlier} className={LINK}>
          {REGISTER_WORDS.earlier}
        </a>
      ) : null}
      {cut.later ? (
        <a href={cut.later} className={LINK}>
          {REGISTER_WORDS.later}
        </a>
      ) : null}
      <span aria-hidden="true">·</span>
      <span>{REGISTER_WORDS.pageOf}</span>
      {cut.sizes.map((size) =>
        size.href === null ? (
          <span key={size.text} aria-current="true" className="font-semibold text-neutral-900">
            {size.text}
          </span>
        ) : (
          <a key={size.text} href={size.href} className={LINK}>
            {size.text}
          </a>
        ),
      )}
    </p>
  );
}
