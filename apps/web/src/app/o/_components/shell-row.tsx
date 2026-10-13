import { issuanceAt, marketplacesAt } from "./operator-form";
import { ISSUER_WORDS, SHELL_WORDS } from "./words";

/** One word of the shell's row: the page it opens, and what it says. */
export interface RowWord {
  href: string;
  text: string;
}

/**
 * THE ROW'S WORDS FOR A DESK (SPEC-0005 W3 §4.2): *Desk · Inbox* for everyone
 * with standing — the Inbox's count after it, as the design page draws it
 * (*Inbox · n*), where it is above zero — and *Issuance · Marketplaces* after
 * them for the operator's owner or an admin, who alone are admitted to those
 * two pages. No *Console* until R1 builds it.
 */
export function shellRow(slug: string, holdsOperator: boolean, awaiting: number): RowWord[] {
  const at = `/o/${encodeURIComponent(slug)}`;
  return [
    { href: `${at}/desk`, text: SHELL_WORDS.desk },
    { href: `${at}/inbox`, text: awaiting > 0 ? `${SHELL_WORDS.inbox} · ${awaiting}` : SHELL_WORDS.inbox },
    ...(holdsOperator
      ? [
          { href: issuanceAt(slug), text: ISSUER_WORDS.issuance },
          { href: marketplacesAt(slug), text: ISSUER_WORDS.marketplaces },
        ]
      : []),
  ];
}

/**
 * THE ROW, beneath the shell's header: the current page's word as text, every
 * other a PLAIN ANCHOR — a full navigation, so the layout runs again and the
 * count and the word are never stale (a `next/link` hop would skip a layout
 * whose segment did not change; the order §2). `current` is the request's
 * pathname, as the middleware hands it over; a page off the row — an asset,
 * an offering, an order — has no current word.
 */
export function ShellRow({ words, current }: { words: readonly RowWord[]; current: string | null }) {
  return (
    <nav aria-label="Desk" className="text-sm">
      {words.map((word, index) => (
        <span key={word.href}>
          {index > 0 ? " · " : null}
          {word.href === current ? (
            <span aria-current="page" className="font-semibold">
              {word.text}
            </span>
          ) : (
            <a href={word.href} className="underline underline-offset-4">
              {word.text}
            </a>
          )}
        </span>
      ))}
    </nav>
  );
}
