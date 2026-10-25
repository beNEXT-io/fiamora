import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SRC, code, filesMatching } from "@/test/source-scan";

/**
 * THE WIDTH, ONCE (SPEC-0005 desk chore 5, the brief §3.8; the charter's §2a
 * rule 8). The shell's column takes its width in the layout — `max-w-5xl`,
 * 1,024 px with its padding, 960 px of content, the drawing's main column —
 * and no page beneath it caps itself: a page that did would be narrower than
 * its neighbours, which is how the asset page with its six tabs came to be
 * 576 px wide. Asked of the tree (rule 15), as `no-client-js.test.ts` asks
 * it: every file under `app/o` read for a `<main` whose classes carry a
 * `max-w-`, comments stripped; the layout read for its one width.
 *
 * THE ONE PAGE OUTSIDE THE SHELL is named with its reason. A new one fails
 * here until it is named, and a named one that stops capping itself fails
 * until it is unnamed: where a page sets its own width is a list somebody
 * decided, not a list that grew.
 */
const OUTSIDE_THE_SHELL: Record<string, string> = {
  "app/o/page.tsx":
    "the chooser — `/o` has no layout of its own (the shell is `[slug]`'s), so the layout's width " +
    "never reaches it, and its cap is the only width it has",
};

const LAYOUT = "app/o/[slug]/layout.tsx";
const within = path.join(SRC, "app", "o");
const notATest = (file: string) => file.includes("__tests__");

describe("the shell's width is set once", () => {
  it("no <main under app/o caps its own width, the page outside the shell excepted by name", async () => {
    const capped = await filesMatching(/<main\b[^>]*\bmax-w-/, { within, excluding: notATest });
    expect(
      capped.filter((file) => !(file in OUTSIDE_THE_SHELL)),
      "pages beneath the shell that set their own width — the layout sets it once",
    ).toEqual([]);
    // THE OTHER DIRECTION: a named page that no longer caps itself is a stale entry.
    expect(
      Object.keys(OUTSIDE_THE_SHELL).filter((file) => !capped.includes(file)),
      "pages named outside the shell that no longer set a width — remove the entry",
    ).toEqual([]);
  });

  it("walks the pages it judges — a scan that found no <main would agree with an empty list", async () => {
    const mains = await filesMatching(/<main\b/, { within, excluding: notATest });
    expect(mains).toContain("app/o/[slug]/assets/[assetId]/page.tsx");
    expect(mains).toContain("app/o/[slug]/entities/page.tsx");
    expect(mains.length).toBeGreaterThan(15);
  });

  it("the layout carries max-w-5xl exactly once, on the shell's column", async () => {
    const source = code(await readFile(path.join(SRC, LAYOUT), "utf8"));
    expect(source.match(/\bmax-w-5xl\b/g), LAYOUT).toHaveLength(1);
    expect(source).toMatch(/<div className="[^"]*\bmin-w-0\b[^"]*\bmax-w-5xl\b[^"]*\bflex-1\b[^"]*">\{children\}<\/div>/);
  });
});
