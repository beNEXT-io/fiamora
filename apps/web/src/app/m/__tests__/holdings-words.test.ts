/**
 * PR 11, item 3 — THE INVESTOR'S HOLDINGS LINE, in plain words only (C52).
 *
 * Three frames, fixed: `You hold 100 A Ordinaries` (tokens > 0), `You hold no
 * A Ordinaries — delivered and returned` (0 tokens over some rows — a fact,
 * not an absence), `No tokens delivered yet` (no position). The frames are
 * READ FROM THEIR HOME (`_words.ts`, rule 15) in `settlement-verdict.test.ts`'s
 * shape — a literal table this scan can parse, never a copy — and the
 * translation is exercised through the function the page calls, on the pair
 * that diverges most (rule 20): 0 tokens over 2 rows, which a dropped branch
 * would render as `You hold 0 …`.
 *
 * THE COUNT CROSSES AS A STRING OF DIGITS FROM A BIGINT, never through
 * `Number` — a token count is `bigint` on the seam (C26) and stays one to the
 * page's edge.
 */
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SRC, code } from "@/test/source-scan";
import { HOLDINGS_WORDS, holdingLine } from "../[slug]/invest/_words";

const WORDS = path.join(SRC, "app", "m", "[slug]", "invest", "_words.ts");

describe("the investor's holdings words (item 3, C52)", () => {
  /** The frames, parsed from their source with the comments stripped. */
  async function frames(): Promise<Record<string, string>> {
    const src = code(await readFile(WORDS, "utf8"));
    const block = src.match(/export const HOLDINGS_WORDS = \{([\s\S]*?)\} as const;/);
    expect(block, "_words.ts must hold HOLDINGS_WORDS as a literal table").not.toBeNull();
    const pairs = [...block![1]!.matchAll(/^\s*(\w+):\s*"([^"]*)",?\s*$/gm)].map((m) => [m[1]!, m[2]!] as const);
    expect(pairs.length, "a table this scan cannot read is a scan that passes for the wrong reason").toBe(3);
    return Object.fromEntries(pairs);
  }

  it("holds the three frames, verbatim, and the module agrees with its source", async () => {
    const read = await frames();
    expect(read).toEqual({
      held: "You hold {n} {name}",
      returned: "You hold no {name} — delivered and returned",
      none: "No tokens delivered yet",
    });
    expect(HOLDINGS_WORDS).toEqual(read);
  });

  it("translates a holding into its frame — the pair that diverges most first", () => {
    expect(holdingLine({ assetName: "A Ordinaries", tokens: 0n, eventCount: 2 })).toBe(
      "You hold no A Ordinaries — delivered and returned",
    );
    expect(holdingLine({ assetName: "A Ordinaries", tokens: 100n, eventCount: 1 })).toBe(
      "You hold 100 A Ordinaries",
    );
    expect(
      holdingLine({ assetName: "Walkthrough Ordinaries 89FC41FF", tokens: 9_007_199_254_740_993n, eventCount: 4 }),
      "past 2^53 the digits are still the count's — no float on the way",
    ).toBe("You hold 9007199254740993 Walkthrough Ordinaries 89FC41FF");
  });

  /**
   * THE NAME IS AN OPERATOR'S FREE TEXT, and `String.prototype.replace` reads
   * `$&`, `$$`, `` $` `` and `$'` in a string replacement as patterns (the G2
   * review's finding): "Growth $& Income" rendered `You hold 100 Growth {name}
   * Income`. The name goes in verbatim, whatever it carries.
   */
  it("renders a name verbatim, dollar patterns included", () => {
    expect(holdingLine({ assetName: "Growth $& Income", tokens: 100n, eventCount: 1 })).toBe(
      "You hold 100 Growth $& Income",
    );
    expect(holdingLine({ assetName: "Class A$$ Shares", tokens: 0n, eventCount: 2 })).toBe(
      "You hold no Class A$$ Shares — delivered and returned",
    );
    expect(holdingLine({ assetName: "Series $' One", tokens: 7n, eventCount: 1 })).toBe("You hold 7 Series $' One");
  });

  it("never gives back a domain word as the frame", () => {
    for (const word of Object.values(HOLDINGS_WORDS)) {
      for (const state of ["pending", "settled", "rejected", "reverted", "delta", "projection"]) {
        expect(word.toLowerCase(), `${word} carries the domain's ${state}`).not.toMatch(new RegExp(`\\b${state}\\b`));
      }
    }
  });

  /**
   * AND NOTHING UNDER `/m` MAY IMPORT THE CHAIN'S HOLDINGS SHAPES — R48's
   * mechanism, for this line: the page takes `OwnHolding` from `platform` and
   * words from `_words.ts`; `HoldingPosition`, `HoldingsView`, `holdingsFor`
   * and a chain asset id are the seam's, and a page that imported one could
   * render it conditionally where the sweep looks only sometimes.
   */
  it("keeps the chain's holdings shapes out of every file under /m", async () => {
    const root = path.join(SRC, "app", "m");
    const files: string[] = [];
    async function walk(dir: string) {
      for (const entry of await readdir(dir, { withFileTypes: true })) {
        const full = `${dir}/${entry.name}`;
        // This file names the shapes it bans; the surface is what is swept.
        if (entry.isDirectory()) {
          if (entry.name !== "__tests__") await walk(full);
        } else if (/\.tsx?$/.test(entry.name)) files.push(full);
      }
    }
    await walk(root);
    expect(files.length, "the walk found no files under /m").toBeGreaterThan(0);
    const offenders: string[] = [];
    for (const f of files) {
      const src = code(await readFile(f, "utf8"));
      if (/\b(HoldingPosition|HoldingsView|holdingsFor|chainAssetId|accountPublicKey)\b/.test(src)) offenders.push(f);
    }
    expect(offenders, "the chain's holdings shapes reached the investor tree").toEqual([]);
  });
});
