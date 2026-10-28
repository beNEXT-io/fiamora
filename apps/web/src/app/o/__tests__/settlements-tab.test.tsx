/**
 * SPEC-0005 DESK CHORE 8a — THE SETTLEMENTS TAB, TWO TABLES (the brief §3.3,
 * §4.5; the order §4, §6; addendum 1, A4; R-41).
 *
 * The operator's queue of settlements raised by others, and the history of
 * those refused, as two cards with a table each — *Awaiting your verdict*
 * (Raised · Reference · Legs · the act) and *Refused* (Raised · Reference ·
 * Tokens · Grounds · The chain's answer) — RENDERED, NOT MAPPED (rule 15): the
 * component drawn on rows finished by `awaitingCells` and `refusedCells`, and
 * its markup read.
 *
 * THREE FILES FOLDED IN, every case kept but the two A4 retired:
 *
 *   `ingested-raised.test.tsx` (P33) — the Raised cell names its clock: the
 *   block's time when the harvest carries it, our record's otherwise, and it
 *   says so beneath; the pair that diverges most (rule 20).
 *
 *   `ingested-words.test.tsx` (ruling 36; P40) — what the ingest concluded,
 *   beneath the legs, in the operator's words and never the column's value:
 *   unindexed, history, still coming, finished and empty — and F-C1's
 *   sentence sized to its code; the chain's four states beside ours, the
 *   cleared mark on 3 alone, nothing before a status.
 *
 *   `judged-words.test.tsx` (PR 9a) — the spec's words verbatim, now the
 *   Refused card's lead line (A4); the chain's answer's four states with the
 *   witness by block number and never the hash in the address (R-41: spelled
 *   once, `chainAnswerWords`); the superseded rows counted; the grounds'
 *   four phrasings; an allowed verdict saying so (9a ruling 1.3) and its
 *   chain answer naming a mediate (F-9a-F1-1); both truths when empty.
 *   RETIRED BY A4: the Asset column — every row on this tab is this asset's —
 *   and with it "on-chain id not recorded"; asserted absent here.
 *
 * NO FORM on the tab (rule 2): *Refuse* is a link to its page, and where our
 * half is done the fact replaces it.
 *
 * Pure: no database. COMMITTED RED (desk chore 8a commit 1): the component and
 * the cells are commit 1's stubs; commits 2 and 5 build them and edit nothing
 * here.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { IngestDisposition, IngestedForRefusal, JudgedExternal } from "@/modules/platform";
import { cardOf, tableOf } from "@/test/markup";
import { SettlementsTab } from "../_components/settlements-tab";
import { awaitingCells, raisedLine, refusedCells } from "../_components/words";

const REF = "0xea2601eb548f39a96ce3395bbbaefe2ab70909f159449daaf243e6bfcecce673";
const HASH = `0x${"82".repeat(32)}`;
// BY NUMBER (PR 10, 3(c)): a number resolves on the explorer once finality has passed; the hash is our claim, shown beside it.
const SUBSCAN = "https://polymesh-testnet.subscan.io/block/25833034";
const HASH_SHOWN = "0x82828282…828282";
const REFUSE_HREF = "/o/words-test/assets/a5537000-0001-4000-8000-000000000001/settlements/5e771e00-0001-4000-8000-000000000001/refuse";

function awaiting(disposition: IngestDisposition | null, legs: number, over: Partial<IngestedForRefusal["settlement"]> = {}, refusalRecorded = false): IngestedForRefusal {
  return {
    settlement: {
      id: "5e771e00-0001-4000-8000-000000000001",
      settlementRef: REF,
      assetId: "a5537000-0001-4000-8000-000000000001",
      createdAt: new Date("2026-09-08T00:00:00Z"),
      raisedAt: null,
      legs: Array.from({ length: legs }, (_, i) => ({ legId: i, amount: 250n, senderParticipationId: null, receiverParticipationId: null })),
      allPartiesKnown: false,
      ingestDisposition: disposition,
      chainStatus: null,
      ...over,
    },
    refusalRecorded,
  };
}

function judged(over: Partial<JudgedExternal["settlement"]> = {}, grounds: readonly string[] | null = ["UNKNOWN_COUNTERPARTY"]): JudgedExternal {
  return {
    settlement: {
      id: "5e771e00-0009-4000-8000-000000000001",
      settlementRef: REF,
      assetId: "a5537000-0001-4000-8000-000000000001",
      assetCode: "ZZPROBE001",
      onChainAssetId: 38,
      createdAt: new Date("2026-09-12T17:36:02Z"),
      raisedAt: new Date("2026-09-12T17:31:30.001Z"),
      rejectedAt: new Date("2026-09-12T18:01:06Z"),
      verdictId: "9611c282-7d92-4e5e-a8c5-45822a0c7aeb",
      verdictAllowed: false,
      legs: [{ legId: 0, amount: 7n }],
      reject: { blockNumber: 25833034n, blockHash: HASH, extrinsicHash: `0x${"9e".repeat(32)}`, observedAt: new Date("2026-09-12T18:01:07Z"), superseded: 0 },
      ...over,
    },
    grounds,
  };
}

/** The tab, drawn on finished rows (rule 19): the awaiting with their refuse pages, the refused. */
function render(waiting: readonly IngestedForRefusal[], refused: readonly JudgedExternal[] = []): string {
  return renderToStaticMarkup(
    <SettlementsTab
      awaiting={waiting.map((row) => ({ key: row.settlement.id, ...awaitingCells(row, REFUSE_HREF) }))}
      refused={refused.map((row) => ({ key: row.settlement.id, ...refusedCells(row) }))}
    />,
  );
}

const words = (html: string) =>
  html
    .replace(/<[^>]+>/g, "\n")
    .replaceAll("&#x27;", "'")
    .replaceAll("&quot;", '"')
    .replaceAll("&amp;", "&")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

const awaitingCard = (html: string) => cardOf(html, "Awaiting your verdict");
const refusedCard = (html: string) => cardOf(html, "Refused");

describe("desk chore 8a — the Settlements tab: two cards, two tables, Refuse a link (§3.3; A4)", () => {
  it("Awaiting your verdict — its aside, four columns, one row: raised, the reference abbreviated, the legs with the read-back beneath, Refuse a link to its page", () => {
    const html = render([awaiting("recorded", 1, { raisedAt: new Date("2020-01-02T03:04:05Z"), chainStatus: 0 })]);
    const card = awaitingCard(html);
    expect(words(card).slice(0, 2)).toEqual(["Awaiting your verdict", "raised by others in this asset · they cannot proceed without your mediator's affirmation"]);
    const table = tableOf(card);
    expect(table?.heads).toEqual(["Raised", "Reference", "Legs", ""]);
    expect(table?.rows.map((row) => row.cells)).toEqual([
      [
        "2 Jan 2020, 03:04 UTC chain: pending",
        "0xea2601eb…cce673",
        "leg 0 · 250 tokens · from someone not on your books to someone not on your books every party indexed by the chain",
        "Refuse",
      ],
    ]);
    expect(table?.rows[0]?.html).toContain(`href="${REFUSE_HREF}"`);
  });

  it("no form on the tab, and no button: the act is a page of its own (rule 2); where our half is done, the fact replaces the link", () => {
    const html = render([awaiting("recorded", 1), awaiting("recorded", 1, { id: "5e771e00-0002-4000-8000-000000000002" }, true)], [judged()]);
    expect(html).not.toMatch(/<form\b/);
    expect(html).not.toMatch(/<button\b/);
    const rows = tableOf(awaitingCard(html))?.rows ?? [];
    expect(rows.map((row) => row.cells[3])).toEqual(["Refuse", "refusal recorded — awaiting the chain"]);
    // THE FACT IS NO LINK: a button that does nothing new reads as one that did nothing at all.
    expect(rows[1]?.html).not.toContain("<a ");
  });

  it("P33 — the Raised cell names its clock: the block's time when the harvest carries it; our record's otherwise, and it says so beneath (the pair that diverges most, rule 20)", () => {
    const recorded = new Date("2026-09-08T23:59:00Z");
    const chainClock = tableOf(awaitingCard(render([awaiting("recorded", 1, { raisedAt: new Date("2020-01-02T03:04:05Z"), createdAt: recorded })])))?.rows[0]?.cells[0];
    expect(chainClock).toBe("2 Jan 2020, 03:04 UTC");
    expect(chainClock).not.toContain("our clock");
    const ours = tableOf(awaitingCard(render([awaiting("recorded", 1, { raisedAt: null, createdAt: recorded })])))?.rows[0]?.cells[0];
    expect(ours).toBe("8 Sep 2026, 23:59 UTC our clock — no block time on this row");
    // `raisedLine`, the line the case page's facts read, says the same of the same row.
    expect(raisedLine(null, recorded)).toBe("raised 8 Sep 2026, 23:59 UTC (our clock — no block time on this row)");
  });

  it("ruling 36 — what the ingest concluded, beneath the legs: a party not indexed, history, still coming, finished and empty — each its own words", () => {
    const legsOf = (row: IngestedForRefusal) => tableOf(awaitingCard(render([row])))?.rows[0]?.cells[2] ?? "";
    const unindexed = legsOf(awaiting("unindexed", 1));
    expect(unindexed).toContain("a party is not indexed — recorded from what the chain published");
    expect(unindexed).not.toContain("not yet read back");
    const cleared = legsOf(awaiting("cleared", 1));
    expect(cleared).toContain("closed on chain when read — history");
    expect(cleared).not.toContain("not yet read back");
    expect(legsOf(awaiting(null, 0))).toBe("not yet read back");
    // THE THIRD STATE THE OLD SENTENCE HID: concluded, and no leg opens under a seat we hold — finished and empty, not still coming.
    const empty = legsOf(awaiting("recorded", 0));
    expect(empty).toBe("no leg opens under a seat you hold every party indexed by the chain");
    expect(empty).not.toContain("not yet read back");
  });

  it("F-C1 — the recorded phrase sized to its code: every party indexed by the chain, never one you hold", () => {
    const legs = tableOf(awaitingCard(render([awaiting("recorded", 1)])))?.rows[0]?.cells[2] ?? "";
    expect(legs).toContain("every party indexed by the chain");
    expect(legs).not.toContain("one you hold");
  });

  it("renders words, never the column's values — the disposition's, the chain's, the verdict's", () => {
    for (const d of ["recorded", "unindexed", "cleared"] as const) {
      expect(render([awaiting(d, 1)])).not.toContain(`>${d}<`);
    }
    const html = render([], [judged()]);
    expect(html).not.toContain(">rejected<");
    expect(html).not.toContain(">false<");
  });

  it("P40 — the chain's four states beside ours, beneath the clock; the cleared mark on 3 alone; nothing before a status", () => {
    const raisedOf = (status: number | null) => tableOf(awaitingCard(render([awaiting("recorded", 0, { chainStatus: status, raisedAt: new Date("2026-09-08T00:00:00Z") })])))?.rows[0]?.cells[0] ?? "";
    expect(raisedOf(0)).toBe("8 Sep 2026, 00:00 UTC chain: pending");
    expect(raisedOf(1)).toBe("8 Sep 2026, 00:00 UTC chain: executed");
    expect(raisedOf(2)).toBe("8 Sep 2026, 00:00 UTC chain: rejected");
    expect(raisedOf(3)).toBe("8 Sep 2026, 00:00 UTC chain: finalized · cleared");
    for (const notDone of [0, 1, 2]) expect(raisedOf(notDone), `status ${notDone} is not cleared`).not.toContain("cleared");
    expect(raisedOf(null)).toBe("8 Sep 2026, 00:00 UTC");
  });

  it("Refused — its aside, the spec's words verbatim as its lead line (A4; SPEC-0004 §PR 9a), five columns; the Asset column gone, the tab being the asset's", () => {
    const card = refusedCard(render([], [judged()]));
    expect(words(card).slice(0, 3)).toEqual(["Refused", "what the chain did with each refusal", "unauthorized settlement attempted — refused"]);
    const table = tableOf(card);
    expect(table?.heads).toEqual(["Raised", "Reference", "Tokens", "Grounds", "The chain's answer"]);
    expect(table?.rows.map((row) => row.cells)).toEqual([
      ["12 Sep 2026, 17:31 UTC", "0xea2601eb…cce673", "leg 0 · 7 tokens", "UNKNOWN_COUNTERPARTY", `rejected on chain · open on subscan · block hash ${HASH_SHOWN}`],
    ]);
    // A4: THE ASSET COLUMN RETIRED — its code and its on-chain id are the page's head, not a row's.
    expect(card).not.toContain("ZZPROBE001");
    expect(card).not.toContain("on-chain");
  });

  describe("the chain's answer has four states — the verb from the harvest, the link from our evidence (9a ruling 1.2; R-41)", () => {
    const answerOf = (row: JudgedExternal) => {
      const r = tableOf(refusedCard(render([], [row])))?.rows[0];
      return { text: r?.cells[4] ?? "", html: r?.html ?? "" };
    };

    it("rejected on chain, with our reject's block on subscan by number and the stored hash beside it", () => {
      const { text, html } = answerOf(judged());
      expect(text).toBe(`rejected on chain · open on subscan · block hash ${HASH_SHOWN}`);
      expect(html).toContain(`href="${SUBSCAN}"`);
      expect(html, "never the hash in the href").not.toContain(`/block/${HASH}`);
    });

    it("reject submitted but not yet harvested — the link stays, the verb waits", () => {
      const { text, html } = answerOf(judged({ rejectedAt: null }));
      expect(text).toBe(`reject submitted · not yet harvested · open on subscan · block hash ${HASH_SHOWN}`);
      expect(html).toContain(`href="${SUBSCAN}"`);
    });

    it("refused, the reject not yet on chain — no link to a block that does not exist", () => {
      const { text, html } = answerOf(judged({ rejectedAt: null, reject: null }));
      expect(text).toBe("refused · reject not yet on chain");
      expect(html).not.toContain("subscan.io");
    });

    it("rejected on chain with no extrinsic of ours recorded — the fact is the harvest's (C48a)", () => {
      const { text, html } = answerOf(judged({ reject: null }));
      expect(text).toBe("rejected on chain · extrinsic not recorded");
      expect(html).not.toContain("subscan.io");
    });

    it("F-S7-3 — the rows a correction superseded, counted after the hash; nothing when none", () => {
      const reject = (superseded: number) => ({ blockNumber: 25833034n, blockHash: HASH, extrinsicHash: `0x${"9e".repeat(32)}`, observedAt: new Date("2026-09-12T18:01:07Z"), superseded });
      expect(answerOf(judged({ reject: reject(1) })).text).toBe(`rejected on chain · open on subscan · block hash ${HASH_SHOWN} · 1 earlier row superseded`);
      expect(answerOf(judged({ reject: reject(2) })).text).toBe(`rejected on chain · open on subscan · block hash ${HASH_SHOWN} · 2 earlier rows superseded`);
      expect(answerOf(judged({ reject: reject(0) })).text).not.toContain("superseded");
    });

    it("F-9a-F1-1 — an allowed verdict's chain answer names a mediate, never a reject; the chain's own word unchanged", () => {
      expect(answerOf(judged({ verdictAllowed: true, rejectedAt: null })).text).toBe(`mediate submitted · not yet harvested · open on subscan · block hash ${HASH_SHOWN}`);
      expect(answerOf(judged({ verdictAllowed: true, rejectedAt: null, reject: null })).text).toBe("mediate not yet on chain");
      expect(answerOf(judged({ verdictAllowed: true })).text).toBe(`rejected on chain · open on subscan · block hash ${HASH_SHOWN}`);
    });
  });

  it("the grounds as the verdict recorded them — codes, none, not readable (C48a); an allowed verdict says so in its row (9a ruling 1.3)", () => {
    const groundsOf = (row: JudgedExternal) => tableOf(refusedCard(render([], [row])))?.rows[0]?.cells[3];
    expect(groundsOf(judged())).toBe("UNKNOWN_COUNTERPARTY");
    expect(groundsOf(judged({}, ["UNKNOWN_COUNTERPARTY", "LEGS_NOT_YET_INGESTED"]))).toBe("UNKNOWN_COUNTERPARTY, LEGS_NOT_YET_INGESTED");
    expect(groundsOf(judged({}, []))).toBe("none recorded");
    expect(groundsOf(judged({}, null))).toBe("not readable — the verdict row was not found");
    const allowed = tableOf(refusedCard(render([], [judged({ verdictAllowed: true })])))?.rows[0];
    expect(allowed?.cells[3]).toBe("verdict recorded — allowed, not a refusal · UNKNOWN_COUNTERPARTY");
    expect(allowed?.cells.join(" ")).not.toContain("refused");
  });

  it("the Refused row's raised clock says which it is; its tokens, leg by leg", () => {
    const row = tableOf(refusedCard(render([], [judged({ raisedAt: null, legs: [{ legId: 0, amount: 7n }, { legId: 1, amount: 1n }] })])))?.rows[0];
    expect(row?.cells[0]).toBe("12 Sep 2026, 17:36 UTC our clock — no block time on this row");
    expect(row?.cells[2]).toBe("leg 0 · 7 tokens leg 1 · 1 token");
  });

  it("says so when there is nothing, in each card — both truths (ruling 31)", () => {
    const empty = render([]);
    expect(words(awaitingCard(empty))).toEqual(["Awaiting your verdict", "raised by others in this asset · they cannot proceed without your mediator's affirmation", "None awaiting a verdict."]);
    // THE LEAD DESCRIBES THE ROWS: with none, the card's sentence alone.
    expect(words(refusedCard(empty))).toEqual(["Refused", "what the chain did with each refusal", "No refused settlements recorded."]);
    expect(tableOf(empty)).toBeNull();
    // A HISTORY DOES NOT EMPTY THE QUEUE'S SENTENCE.
    expect(words(awaitingCard(render([], [judged()])))).toContain("None awaiting a verdict.");
  });
});
