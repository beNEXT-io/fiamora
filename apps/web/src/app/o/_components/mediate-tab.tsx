import { MEDIATE_WORDS } from "./words";

/** One queue row as the tab shows it: its line, finished on the server, and the link to its case. */
export interface QueueRowLink {
  href: string;
  text: string;
}

/**
 * THE MEDIATE TAB'S BODY (SPEC-0005 C2): the read-only line, the order, and
 * the asset's queue — one row per settlement, each a plain link to its case
 * (no client JavaScript, the asset page's rule). It receives finished lines
 * and addresses only: the words are made on the server (`words.ts`, rule 19),
 * so no domain object crosses into the markup.
 *
 * READ-ONLY: no form and no button. The mediator's own act is W1's.
 */
export function MediateTab({ rows }: { rows: readonly QueueRowLink[] }) {
  return (
    <section aria-label="Mediate" className="flex flex-col gap-3 text-sm">
      <p className="text-neutral-600">{MEDIATE_WORDS.readOnly}</p>
      <p>{MEDIATE_WORDS.queue}</p>
      {rows.length === 0 ? (
        <p>{MEDIATE_WORDS.empty}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {rows.map((row) => (
            <li key={row.href}>
              <a href={row.href} className="underline underline-offset-4">
                {row.text}
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
