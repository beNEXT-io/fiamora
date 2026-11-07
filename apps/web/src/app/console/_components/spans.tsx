import type { ReactNode } from "react";
import { Toned } from "@/app/o/_components/toned";
import type { ConsoleSpan } from "./words";

const LINK = "text-neutral-900 underline underline-offset-4";

/**
 * A LINE OF CONSOLE SPANS, DRAWN (SPEC-0005 chain chore 5; addendum 1, F9): words in their tone — a span without one
 * takes its line's — and a link where a span has an address, the card rows' link class: the first row's *Retry it, or
 * Retire it*, level three's sentence, its stopped step's *Retry · Retire*. The card rows and the steps draw this one
 * (rule 9); the Desk's `Toned` draws each tone.
 */
export function Spans({ spans }: { spans: readonly ConsoleSpan[] }): ReactNode {
  return (
    <>
      {spans.map((span, i) =>
        "href" in span ? (
          <a key={i} href={span.href} className={LINK}>
            {span.text}
          </a>
        ) : (
          <Toned key={i} line={{ text: span.text, tone: span.tone ?? "plain" }} />
        ),
      )}
    </>
  );
}
