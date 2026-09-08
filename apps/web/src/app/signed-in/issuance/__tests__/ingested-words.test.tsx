import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { IngestDisposition, IngestedForRefusal } from "@/modules/platform";
import { IngestedSection } from "../_components/ingested-section";

/**
 * P6 — THE PANEL SAYS THE DISPOSITION'S WORD (ruling 36).
 *
 * RENDERED, NOT MAPPED. Asserting the word map's contents against a copy of the
 * word map is rule 15's mirror: two written lists agreeing with each other for
 * ever. What matters is that the sentence reaches the PAGE, so this renders the
 * section and reads the markup.
 *
 * AND IT TESTS THE PAIR THAT DIVERGES MOST (rule 20). `recorded` is the boring
 * one — a settlement whose legs are complete looks the same before and after
 * this change. `unindexed` is the case the ruling exists for, and its sentence
 * must NOT be the old "not read back yet": that sentence is what made "we are
 * still looking" and "there is nothing more to find" indistinguishable.
 */
describe("the issuance panel says what the ingest concluded", () => {
  const NOOP = async () => {};

  function row(disposition: IngestDisposition | null, legs: number): IngestedForRefusal {
    return {
      settlement: {
        id: "5e771e00-0001-4000-8000-000000000001",
        settlementRef: "0xabc",
        assetId: "a5537000-0001-4000-8000-000000000001",
        createdAt: new Date("2026-09-08T00:00:00Z"),
        legs: Array.from({ length: legs }, (_, i) => ({
          legId: i,
          amount: 250n,
          senderParticipationId: null,
          receiverParticipationId: null,
        })),
        allPartiesKnown: false,
        ingestDisposition: disposition,
      },
      refusalRecorded: false,
    };
  }

  function render(r: IngestedForRefusal): string {
    return renderToStaticMarkup(
      <IngestedSection settlements={[r]} refuse={NOOP} msg={undefined} />,
    );
  }

  it("says a party is not indexed, and stops saying the legs are still coming", () => {
    const html = render(row("unindexed", 1));
    expect(html).toContain("not indexed by the chain");
    expect(html).not.toContain("have not been read back yet");
  });

  it("says a settlement already closed on chain is history", () => {
    const html = render(row("cleared", 1));
    expect(html).toContain("Already closed on chain");
    expect(html).not.toContain("have not been read back yet");
  });

  it("still says the legs are coming while no ingest has concluded", () => {
    const html = render(row(null, 0));
    expect(html).toContain("have not been read back yet");
  });

  /**
   * THE THIRD STATE THE OLD SENTENCE HID. An ingest that concluded but opened no
   * leg under any seat we hold is not "still coming" either — it is finished and
   * empty, and before ruling 36 it read identically to a settlement whose legs
   * were still in flight.
   */
  it("distinguishes a concluded ingest with no readable leg from one still waiting", () => {
    const html = render(row("recorded", 0));
    expect(html).toContain("No leg of this settlement opens under a seat you hold");
    expect(html).not.toContain("have not been read back yet");
  });

  /** No domain literal reaches the operator's markup, on the ruling-31 pattern. */
  it("renders words, never the column's values", () => {
    for (const d of ["recorded", "unindexed", "cleared"] as const) {
      const html = render(row(d, 1));
      expect(html).not.toContain(`>${d}<`);
    }
  });
});
