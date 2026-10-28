/**
 * SPEC-0005 DESK CHORE 5 — ONE PILL (the brief §3.3, §4.3; the charter's §2a
 * rule 5): a stored state word from a closed vocabulary, one style, lower-case
 * as stored. A word outside the vocabulary does not compile; the markups it
 * replaced are gone from the tree — the chain panel's badge with the panel (desk chore 7).
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { REPO_ROOT } from "@/test/source-scan";
import { Pill, type PillWord } from "../_components/pill";

const ONE_STYLE = "rounded-full bg-neutral-100 px-2 py-0.5 text-xs text-neutral-900";

/** The vocabulary as the brief lists it — the type is the tree's; this list is what the test draws. */
const EVERY_WORD: PillWord[] = [
  "draft", "live", "paused", "completed",
  "submitted", "accepted", "refused", "unfilled", "returned",
  "pending", "settled", "rejected", "reverted",
  "available", "archived",
  "issuer", "mediator", "auditor",
  "expired", "withdrawn",
  "open", "explained", "closed",
  "unverified", "in progress", "verified",
];

describe("the pill", () => {
  it("draws every word of the vocabulary in one style, the word as stored", () => {
    for (const word of EVERY_WORD) {
      expect(renderToStaticMarkup(<Pill word={word} />), word).toBe(`<span class="${ONE_STYLE}">${word}</span>`);
    }
  });

  it("refuses at the type a word that is not a stored state — a capitalised word, a sentence, a count", () => {
    // Never called: the lines below are the proof, and the proof is the compiler's.
    const never = () => [
      // @ts-expect-error — the stored word is lower-case.
      <Pill key="1" word="Live" />,
      // @ts-expect-error — a count is text, never a pill.
      <Pill key="2" word="2 orders" />,
      // @ts-expect-error — the underscore is the column's; the pill shows the word.
      <Pill key="3" word="in_progress" />,
    ];
    expect(typeof never).toBe("function");
  });

  it("is the only pill markup left on the pages it replaced — the three files ask `px-2 py-0.5` of nothing but Pill", async () => {
    for (const file of [
      "apps/web/src/app/o/_components/offerings-tab.tsx",
      "apps/web/src/app/o/[slug]/rulesets/page.tsx",
      "apps/web/src/app/o/[slug]/entities/page.tsx",
    ]) {
      const source = await readFile(path.join(REPO_ROOT, file), "utf8");
      expect(source, file).not.toContain("px-2 py-0.5");
    }
  });
});
