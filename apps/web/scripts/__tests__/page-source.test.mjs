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

import { casesListedOf, flightOf, investorVocabularyLeaks, pageSource } from "../_page-source.mjs";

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

/**
 * R-30 — THE DESK'S LIST AS DRAWN (gate chore 3, the order §0.3). The decided
 * case's id sat in the Desk's dev payload as debug data carried over from the
 * case file the smoke had just requested — the previous request's
 * `searchParams` — while the markup listed no case; the check that searched the
 * whole response failed on it in four of twelve runs on 27 October.
 * `casesListedOf` reads the cases the markup links, and only those.
 *
 * DESK CHORE 8a (the reading's C1): a case is a page of its own, and the Desk's
 * rows link `/cases/<id>`. THE PARSE READS EITHER SPELLING — the page's and the
 * retired `?case=` — so a Desk that drew the old link by mistake still lists
 * the case, and the smoke's "no longer listed" cannot pass on a spelling it
 * does not read (rule 15's lesson: the check broader than what it guards).
 *
 * THE DECOY WINS UNDER EVERY WHOLE-SOURCE READER (rule 16): the payload carries
 * the id as the case page's params and an `href` holding `/cases/<id>`
 * besides, so neither a bare `includes` nor a parse of every case link in the
 * response could pass it; the markup alone says it is not listed.
 */
describe("casesListedOf — the Desk's list as drawn (R-30; desk chore 8a)", () => {
  const CASE = "2d8f1c3e-5a6b-4c7d-8e9f-0a1b2c3d4e5f";
  const OTHER = "7e6d5c4b-3a29-4180-8f7e-6d5c4b3a2918";
  const ASSET = "5c0ffee0-0000-4000-8000-000000000001";
  const href = (id) => `/o/acme-1a2b3c/assets/${ASSET}/cases/${id}`;
  const retired = (id) => `/o/acme-1a2b3c/assets/${ASSET}?tab=mediate&case=${id}`;

  it("lists nothing where the payload carries the decided case and the markup draws no row — the R-30 decoy", async () => {
    const html = await pageCutInto(
      [`1:{"slug":"acme-1a2b3c","assetId":"${ASSET}","settlementId":"${CASE}"}\n`, `2:["$","a",null,{"href":"${href(CASE)}","children":"Case"}]\n`],
      "<ul></ul>",
    );
    expect(html.includes(CASE), "the payload does not carry the id — the old check would pass and this case would prove nothing").toBe(true);
    expect(/\/cases\/[0-9a-f-]{36}/.test(html), "no case link in the payload — a whole-source parse would pass too").toBe(true);
    expect(casesListedOf(html)).toEqual([]);
  });

  it("lists the case the markup draws as a row's link, in either spelling — so the check fails on a case still listed", async () => {
    const html = await pageCutInto(
      [`1:["$","a",null,{"href":"${href(CASE)}","children":"Case"}]\n`],
      `<ul><li><a href="${href(CASE)}">Case</a></li><li><a href="${retired(OTHER).replace("&", "&amp;")}">Other</a></li></ul>`,
    );
    expect(casesListedOf(html)).toEqual([CASE, OTHER]);
  });

  it("lists nothing where the id is cut across two Flight chunks — the payload is no list, whole or cut", async () => {
    const html = await pageCutInto(
      [`1:["$","a",null,{"href":"${href(CASE.slice(0, 18))}`, `${CASE.slice(18)}","children":"Case"}]\n`],
      "<ul></ul>",
    );
    expect(html.includes(CASE), "the plant does not straddle the cut").toBe(false);
    expect(flightOf(html), "reassembled, the id is whole").toContain(CASE);
    expect(casesListedOf(html)).toEqual([]);
  });
});
