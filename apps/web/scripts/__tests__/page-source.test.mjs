/**
 * THE PAYLOAD REASSEMBLED — rule 30, proven on a cut (PR 9b, F8).
 *
 * Next streams the Flight payload into the HTML as a run of
 * `<script>self.__next_f.push([1,"…"])</script>` tags, cut wherever the stream
 * flushed. The investor page's negative sweep searched the RAW HTML, so a
 * domain word that straddled a cut was invisible to it — the exact defect
 * CLAUDE.md rule 30 names, in the guard rule 30 was written about, with the
 * reassembly sitting unused in the same file.
 *
 * THE FIXTURE IS NEXT'S OWN (rule 15): `createInlinedDataReadableStream` from
 * next/dist is what wraps a Flight stream into those script tags; only the cut
 * position is the test's. And the plant must STRADDLE the cut (rule 16, plant
 * so the decoy wins): a word that sat whole in one chunk would be found by the
 * raw search too, and the test would prove nothing.
 */
import { describe, expect, it } from "vitest";
import { createInlinedDataReadableStream } from "next/dist/server/app-render/use-flight-response.js";

import { flightOf, investorVocabularyLeaks, pageSource } from "../_page-source.mjs";

/** A page whose Flight payload was cut exactly where `chunks` says. */
async function pageCutInto(chunks, markup = "<ul><li>Returned</li></ul>") {
  const encoder = new TextEncoder();
  const flight = new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
  const inlined = createInlinedDataReadableStream(flight, "utf-8", undefined);
  const reader = inlined.getReader();
  const parts = [];
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    parts.push(Buffer.from(value));
  }
  return `<html><body>${markup}${Buffer.concat(parts).toString("utf8")}</body></html>`;
}

const STATES = ["pending", "settled", "rejected", "reverted"];

describe("investorVocabularyLeaks — the payload reassembled", () => {
  it("finds a domain word split across two Flight chunks", async () => {
    const html = await pageCutInto(['1:["$","span",null,{"children":"rever', 'ted"}]\n']);
    // THE PLANT STRADDLES THE CUT, or the raw search would find it and this
    // test would prove nothing.
    expect(
      html.includes("reverted"),
      "the plant does not straddle the cut — the raw search would find it and the test would prove nothing",
    ).toBe(false);
    expect(html.match(/__next_f\.push\(\[1,/g), "two chunks, two scripts").toHaveLength(2);
    expect(flightOf(html), "reassembled, the word is whole").toContain("reverted");

    const leaks = investorVocabularyLeaks(html, {
      chainWords: ["chain: finalized"],
      stateWords: STATES,
      evidenceWords: [],
      plantedState: "reverted",
      mode: "dev",
    });
    expect(leaks.map((l) => l.word)).toEqual(["reverted", "reverted"]);
    expect(leaks.map((l) => l.kind)).toEqual(["raw settlement state", "planted state (substring)"]);
  });

  it("finds an operator's chain word split across two chunks — the substring path", async () => {
    const html = await pageCutInto(['1:["$","span",null,{"children":"chain: fin', 'alized"}]\n']);
    expect(html.includes("chain: finalized")).toBe(false);
    const leaks = investorVocabularyLeaks(html, {
      chainWords: ["chain: finalized"],
      stateWords: STATES,
      evidenceWords: [],
      plantedState: "reverted",
      mode: "dev",
    });
    expect(leaks).toEqual([{ kind: "operator's chain word", word: "chain: finalized" }]);
  });

  it("sweeps the planted state as a substring — `reverted_at` is a leak `\\breverted\\b` cannot see", async () => {
    const html = await pageCutInto(['1:[{"reverted_at":"2026-09-10T00:00:00Z"}]\n']);
    // The plant is not a whole word, so the state sweep would miss it and this
    // case tests only the substring kind.
    expect(
      /\breverted\b/.test(pageSource(html, "dev")),
      "the plant is a whole word — the state sweep would catch it and this case would prove nothing about the substring",
    ).toBe(false);
    const leaks = investorVocabularyLeaks(html, {
      chainWords: [],
      stateWords: STATES,
      evidenceWords: [],
      plantedState: "reverted",
      mode: "dev",
    });
    expect(leaks.map((l) => l.kind)).toEqual(["planted state (substring)"]);
  });

  it("reports a clean surface as clean, and refuses a page with no payload at all", async () => {
    const clean = await pageCutInto(['1:["$","span",null,{"children":"Returned"}]\n']);
    expect(
      investorVocabularyLeaks(clean, {
        chainWords: ["chain: finalized"],
        stateWords: STATES,
        evidenceWords: ["settlement_ref", "verdict", "subscan", "extrinsic"],
        plantedState: "reverted",
        mode: "dev",
      }),
    ).toEqual([]);
    expect(() =>
      investorVocabularyLeaks("<html><body><ul><li>Returned</li></ul></body></html>", {
        chainWords: [],
        stateWords: STATES,
        evidenceWords: [],
        plantedState: "reverted",
        mode: "dev",
      }),
    ).toThrow(/no Flight payload/);
  });
});
