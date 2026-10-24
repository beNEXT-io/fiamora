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

  function row(
    disposition: IngestDisposition | null,
    legs: number,
    chainStatus: number | null = null,
  ): IngestedForRefusal {
    return {
      settlement: {
        id: "5e771e00-0001-4000-8000-000000000001",
        settlementRef: "0xabc",
        assetId: "a5537000-0001-4000-8000-000000000001",
        createdAt: new Date("2026-09-08T00:00:00Z"),
        raisedAt: null,
        legs: Array.from({ length: legs }, (_, i) => ({
          legId: i,
          amount: 250n,
          senderParticipationId: null,
          receiverParticipationId: null,
        })),
        allPartiesKnown: false,
        ingestDisposition: disposition,
        chainStatus,
      },
      refusalRecorded: false,
    };
  }

  function render(r: IngestedForRefusal): string {
    return renderToStaticMarkup(
      <IngestedSection settlements={[r]} judged={[]} refuse={NOOP} msg={undefined} slug="words-test" assetId={r.settlement.assetId} />,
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

  /**
   * F-C1 — THE `recorded` SENTENCE IS SIZED TO THE CODE BENEATH IT.
   *
   * It read "every party is one you hold", which claims more than the ingest
   * does: `recorded` means every party RESOLVED — ours from our tables, a
   * stranger's from the chain's index — not that we hold them all. A doc
   * sentence bigger than its code is the species Sitting Three's close-out
   * named seven times; this one was on the operator's screen.
   *
   * PINNED TO THE EXACT SENTENCE, not to a shared prefix: "Legs read back —"
   * opens both the old wording and the new, so a contains-check on the prefix
   * would have passed either and proved nothing about the clause that changed.
   */
  it("says a recorded settlement's parties are indexed by the chain, not held by you", () => {
    const html = render(row("recorded", 1));
    expect(html).toContain("Legs read back — every party is indexed by the chain.");
    expect(html).not.toContain("every party is one you hold");
  });

  /** No domain literal reaches the operator's markup, on the ruling-31 pattern. */
  it("renders words, never the column's values", () => {
    for (const d of ["recorded", "unindexed", "cleared"] as const) {
      const html = render(row(d, 1));
      expect(html).not.toContain(`>${d}<`);
    }
  });
});

/**
 * P40 — THE CHAIN'S STATUS BESIDE THE RECORD'S WORD (founder decision 1).
 *
 * Our word and the chain's state are different questions, and the panel is the
 * one surface where a divergence between them must be visible. The investor
 * never sees the byte — that half is asserted by the negative sweep on
 * `/m/[slug]/invest`, not here.
 */
describe("the panel shows the chain's own status", () => {
  const NOOP = async () => {};

  function render(chainStatus: number | null): string {
    return renderToStaticMarkup(
      <IngestedSection
        settlements={[
          {
            settlement: {
              id: "5e771e00-0001-4000-8000-000000000001",
              settlementRef: "0xabc",
              assetId: "a5537000-0001-4000-8000-000000000001",
              createdAt: new Date("2026-09-08T00:00:00Z"),
        raisedAt: null,
              legs: [],
              allPartiesKnown: false,
              ingestDisposition: "recorded",
              chainStatus,
            },
            refusalRecorded: false,
          },
        ]}
        judged={[]}
        refuse={NOOP}
        msg={undefined}
        slug="words-test"
        assetId="a5537000-0001-4000-8000-000000000001"
      />,
    );
  }

  it("names each of the chain's four states", () => {
    expect(render(0)).toContain("chain: pending");
    expect(render(1)).toContain("chain: executed");
    expect(render(2)).toContain("chain: rejected");
    expect(render(3)).toContain("chain: finalized");
  });

  it("marks a settlement the chain has cleared, and only that one", () => {
    expect(render(3)).toContain("cleared");
    for (const notDone of [0, 1, 2]) {
      expect(render(notDone), `status ${notDone} is not cleared`).not.toContain("· cleared");
    }
  });

  it("says nothing at all before the chain has published a status", () => {
    const html = render(null);
    expect(html).not.toContain("chain:");
    expect(html).not.toContain("cleared");
  });
});
