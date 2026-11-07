import type { ReactNode } from "react";
import type { CountedLink } from "./views";

const LINK = "text-neutral-900 underline underline-offset-4";

/**
 * A ROW OF LINKS, EACH ITS COUNT BESIDE IT — OUTSIDE IT (console chore 1, stop 1 (d); the reading, F6), so a link's words
 * stand alone in the markup: the smoke's `>awaiting a mediator</a>`. The jobs page's *Show* row and standing links,
 * custody's filters and the invitations' State filter draw this one (rule 9; the review, #8).
 */
export function CountedLinks({ label, links }: { label: string; links: readonly CountedLink[] }): ReactNode {
  return (
    <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-neutral-600">
      <span>{label}</span>
      {links.map((link) => (
        <span key={link.href} className="whitespace-nowrap">
          <a href={link.href} aria-current={link.current ? "page" : undefined} className={`${LINK}${link.current ? " font-semibold" : ""}`}>
            {link.text}
          </a>{" "}
          <span className="tabular-nums">{link.count}</span>
        </span>
      ))}
    </p>
  );
}
