import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { JudgedExternal } from "@/modules/platform";
import { IngestedSection } from "../_components/ingested-section";

/**
 * PR 9a, item 1 — THE REFUSED STRANGER'S LINE, in the spec's own words.
 *
 * The spec's PR 9a checkpoint (SPEC-0004 §PR 9a) says the panel shows
 * "unauthorized settlement attempted — refused" with a subscan link to our
 * reject. Sitting Five measured that no such line existed (B-11 falsified):
 * a judged stranger's settlement was listed nowhere. This renders the section
 * and reads the markup — RENDERED, NOT MAPPED (rule 15) — for the phrase, the
 * four chain answers, the grounds and the empty state.
 *
 * TWO WITNESSES, KEPT APART (9a ruling 1.2). The verb comes from
 * `rejectedAt` — the chain's word, harvested — and the link from `reject` —
 * our extrinsic's evidence. Four combinations, four sentences; a line that
 * took its verb from the evidence's step label would say "rejected" of an
 * affirmation, because the runner writes one label for both.
 */
describe("the panel's history of refused external settlements (9a)", () => {
  const NOOP = async () => {};
  const REF = "0xea2601eb548f39a96ce3395bbbaefe2ab70909f159449daaf243e6bfcecce673";
  const HASH = `0x${"82".repeat(32)}`;
  // BY NUMBER (PR 10, 3(c)): a number resolves on the explorer once finality
  // has passed, always; the hash is our claim, shown beside it to compare.
  const SUBSCAN = "https://polymesh-testnet.subscan.io/block/25833034";
  const HASH_SHOWN = "0x82828282…828282";

  function judged(
    over: Partial<JudgedExternal["settlement"]> = {},
    grounds: readonly string[] | null = ["UNKNOWN_COUNTERPARTY"],
  ): JudgedExternal {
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
        reject: {
          blockNumber: 25833034n,
          blockHash: HASH,
          extrinsicHash: `0x${"9e".repeat(32)}`,
          observedAt: new Date("2026-09-12T18:01:07Z"),
          superseded: 0,
        },
        ...over,
      },
      grounds,
    };
  }

  function render(rows: readonly JudgedExternal[]): string {
    return renderToStaticMarkup(
      <IngestedSection settlements={[]} judged={rows} refuse={NOOP} msg={undefined} slug="words-test" assetId="a5537000-0001-4000-8000-000000000001" />,
    );
  }

  /**
   * The history's one `<li>`, so a word can be asserted absent ON THAT LINE
   * rather than on the whole section — whose intro says "that you refused".
   */
  function line(rows: readonly JudgedExternal[]): string {
    const m = render(rows).match(/<li[^>]*data-judged[^>]*>[\s\S]*?<\/li>/);
    if (!m) throw new Error("no history line rendered");
    return m[0];
  }

  it("says the spec's words, verbatim, for a refused settlement", () => {
    expect(line([judged()])).toContain("unauthorized settlement attempted — refused");
  });

  describe("the chain's answer has four states — the verb from the harvest, the link from our evidence", () => {
    it("rejected on chain, with the reject's block on subscan by number and the stored hash beside it", () => {
      const html = line([judged()]);
      expect(html).toContain("rejected on chain");
      expect(html).toContain("open on subscan");
      expect(html).toContain(`href="${SUBSCAN}"`);
      expect(html, "the stored hash, abbreviated, beside the link").toContain(HASH_SHOWN);
      expect(html, "never the hash in the href").not.toContain(`/block/${HASH}`);
    });

    it("reject submitted but not yet harvested — the link stays, the verb waits", () => {
      const html = line([judged({ rejectedAt: null })]);
      expect(html).toContain("reject submitted · not yet harvested");
      expect(html).not.toContain("rejected on chain");
      expect(html).toContain(`href="${SUBSCAN}"`);
    });

    it("refused, the reject not yet on chain — no link to a block that does not exist", () => {
      const html = line([judged({ rejectedAt: null, reject: null })]);
      expect(html).toContain("refused · reject not yet on chain");
      expect(html).not.toContain("subscan.io");
    });

    it("rejected on chain with no extrinsic of ours recorded — the fact is the harvest's (C48a)", () => {
      const html = line([judged({ reject: null })]);
      expect(html).toContain("rejected on chain · extrinsic not recorded");
      expect(html).not.toContain("subscan.io");
    });
  });

  /**
   * F-S7-3 (PR 11, item 4) — THE LINE FOLLOWS A CORRECTION. `evidence-correct`
   * writes the canonical hash as a new row; the line shows the latest row per
   * step and says how many it supersedes, in the chain's evidence's own words
   * (`supersededWords`, the evidence page's since desk chore 7): singular,
   * plural, and nothing at all when the row superseded none.
   */
  describe("the reject's evidence names the rows a correction superseded (F-S7-3)", () => {
    const withSuperseded = (superseded: number) =>
      judged({
        reject: {
          blockNumber: 25833034n,
          blockHash: HASH,
          extrinsicHash: `0x${"9e".repeat(32)}`,
          observedAt: new Date("2026-09-12T18:01:07Z"),
          superseded,
        },
      });

    it("says how many earlier rows the shown one supersedes, after the hash", () => {
      const one = line([withSuperseded(1)]);
      expect(one).toContain("1 earlier row superseded");
      expect(one, "the count follows the hash it corrects").toMatch(
        new RegExp(`${HASH_SHOWN}[\\s\\S]{0,40}1 earlier row superseded`),
      );
      expect(line([withSuperseded(2)])).toContain("2 earlier rows superseded");
    });

    it("says nothing when the row superseded none", () => {
      expect(line([withSuperseded(0)])).not.toContain("superseded");
    });
  });

  it("names the grounds as the verdict recorded them", () => {
    expect(line([judged()])).toContain("grounds: UNKNOWN_COUNTERPARTY");
    expect(line([judged({}, ["UNKNOWN_COUNTERPARTY", "LEGS_NOT_YET_INGESTED"])])).toContain(
      "grounds: UNKNOWN_COUNTERPARTY, LEGS_NOT_YET_INGESTED",
    );
    expect(line([judged({}, [])])).toContain("grounds: none recorded");
  });

  it("says when the grounds cannot be shown, rather than showing nothing (C48a)", () => {
    const html = line([judged({}, null)]);
    expect(html).toContain("grounds not readable — the verdict row was not found");
    expect(html, "the phrase and the reference still render").toContain(
      "unauthorized settlement attempted — refused",
    );
  });

  /** 9a ruling 1.3: the panel KNOWS `allowed`, so it says it. */
  it("says an allowed verdict is allowed, never refused, on that line", () => {
    const html = line([judged({ verdictAllowed: true })]);
    expect(html).toContain("verdict recorded — allowed, not a refusal");
    expect(html).not.toContain("refused");
  });

  /**
   * F-9a-F1-1 — THE ALLOWED CASE'S CHAIN ANSWER. `judgedPhrase(true)` said
   * "allowed, not a refusal" while `ChainAnswer`, not knowing `allowed`, went
   * on to say "reject submitted" or "refused · reject not yet on chain" — both
   * false for an allowed verdict, the second putting "refused" on the very
   * line pinned above. Unreachable today (no approve path), fixed anyway: the
   * chain answer takes the verdict's word too. With `rejected_at` set the
   * line is unchanged — the chain contradicting our verdict is exactly what
   * two witnesses should show.
   */
  describe("an allowed verdict's chain answer names a mediate, never a reject", () => {
    it("with our evidence and no chain word: mediate submitted, the link stays", () => {
      const html = line([judged({ verdictAllowed: true, rejectedAt: null })]);
      expect(html).toContain("mediate submitted · not yet harvested");
      expect(html).toContain(`href="${SUBSCAN}"`);
      expect(html).not.toContain("refused");
      expect(html).not.toContain("reject");
    });

    it("with neither: mediate not yet on chain, no link", () => {
      const html = line([judged({ verdictAllowed: true, rejectedAt: null, reject: null })]);
      expect(html).toContain("mediate not yet on chain");
      expect(html).not.toContain("subscan.io");
      expect(html).not.toContain("refused");
      expect(html).not.toContain("reject");
    });

    it("with the chain's word set: unchanged — two witnesses, the chain contradicting our verdict", () => {
      const html = line([judged({ verdictAllowed: true })]);
      expect(html).toContain("rejected on chain");
      expect(html).toContain("verdict recorded — allowed, not a refusal");
    });
  });

  it("names the reference abbreviated, the asset, the raise's block clock and the legs", () => {
    const html = line([judged()]);
    expect(html).toContain("0xea2601eb…cce673");
    expect(html).toContain("asset ZZPROBE001 · on-chain 38");
    expect(html).toContain("raised 12 Sep 2026, 17:31 UTC");
    expect(html).toContain("leg 0 · 7 tokens");
  });

  it("says which clock it shows when the raise has no block time, and when the chain id is missing", () => {
    const html = line([judged({ raisedAt: null, onChainAssetId: null })]);
    expect(html).toContain("(our clock — no block time on this row)");
    expect(html).toContain("on-chain id not recorded");
  });

  it("says so when there is nothing, beside the queue's own sentence — both truths", () => {
    const empty = render([]);
    expect(empty).toContain("No refused settlements recorded.");
    expect(empty).toContain("None awaiting a verdict.");
    expect(render([judged()]), "a history does not empty the queue's sentence").toContain(
      "None awaiting a verdict.",
    );
  });

  it("renders words, never the column's values", () => {
    const html = render([judged()]);
    expect(html).not.toContain(">rejected<");
    expect(html).not.toContain(">false<");
  });
});
