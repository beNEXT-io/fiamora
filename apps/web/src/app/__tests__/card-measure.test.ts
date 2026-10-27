import { readFile } from "node:fs/promises";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { SRC, code, sourceFiles } from "@/test/source-scan";

/**
 * A CARD'S ONE MEASURE (SPEC-0005 desk chore 7, §3.5, §4.6; R-35; addendum 1,
 * A8). The drawings since draft 5 draw a card with a 1-px neutral-300 border,
 * 14 px above and below, 16 px at the sides and 10 px from its head to its
 * body; the tree's `Card` had 20 px, neutral-200 and 12. One constant now
 * carries the drawings' measure — `cardClass` in `shared.tsx` — and `Card`
 * reads it, and so do the two boxes the brief names as cards: the Desk's asset
 * cards and the library's entries. `Section`, a second bordered box with the
 * old measure that nothing drew, is gone.
 *
 * ASKED OF THE TREE (rule 15), by TypeScript's own parser: every JSX element
 * under `app/o` whose `className` is a literal carrying both `rounded` and
 * `border` — a bordered box — is either a control (a field or a button, by
 * its tag), a reader of `cardClass`, or NAMED BELOW with its reason and how
 * many the file draws. The list is asked both ways, as `width.test.ts` asks
 * its one exception: a new bordered box fails here until it is a card or
 * named, and a named one that goes fails until it is unnamed — where the desk
 * draws a box that is not a card is a list somebody decided.
 *
 * THE LIMIT, SAID: a `className` built at run time — a template, a ternary, a
 * variable other than `cardClass` — is not a literal, and this scan does not
 * see it. The banner's tones are such a variable; a box drawn that way would
 * pass unseen.
 */
const MEASURE = "flex flex-col gap-2.5 rounded border border-neutral-300 px-4 py-3.5 text-sm";

/** The files that read `cardClass` — `Card` itself, and the two boxes the brief names as cards (§3.5). */
const READERS: Record<string, string> = {
  "app/o/_components/shared.tsx": "Card — every card on the desk",
  "app/o/[slug]/desk/page.tsx": "the Desk's asset cards",
  "app/o/[slug]/rulesets/page.tsx": "the library's entries",
};

/** Bordered boxes that are not cards, file by file — how many, and why (addendum 1, A8). */
const NOT_CARDS: Record<string, { count: number; why: string }> = {
  "app/o/_components/shared.tsx": { count: 1, why: "StatusLine — what an act came back to, a line, not a card" },
  "app/o/_components/shell-menu.tsx": { count: 1, why: "the profile block's panel — the menu's" },
  "app/o/page.tsx": { count: 4, why: "the chooser, outside the shell — its status line, its link and its two lists" },
  "app/o/[slug]/desk/page.tsx": { count: 1, why: "the awaiting rows — rows of a list, each a line" },
  "app/o/_components/issued-invite-link.tsx": { count: 1, why: "the invite link's box — the Invitations page's mask" },
  "app/o/_components/mediate-tab.tsx": { count: 3, why: "chore 8's — the Mediate tab's case file and its two forms (§3.8 keeps them out of this chore)" },
  "app/o/_components/audit-tab.tsx": { count: 3, why: "chore 8's — the Audit tab's three forms" },
  "app/o/_components/ingested-section.tsx": { count: 2, why: "chore 8's — the Settlements tab's two boxes" },
  // THE READING'S COUNT WAS SHORT BY TEN — its search was cut at forty lines; this parser found them. Named here,
  // unchanged, until the architect's word on which are cards: the brief named the Desk's and the library's, not these.
  "app/o/[slug]/entities/page.tsx": { count: 1, why: "the entities list's entries — a record per entity, as the library's are; pending the architect's word" },
  "app/o/[slug]/entities/[entityId]/page.tsx": { count: 1, why: "the entity page's asset cards — card-shaped, as the Desk's are; pending the architect's word" },
  "app/o/[slug]/marketplaces/page.tsx": { count: 2, why: "the created line, a status line; and the list's entries — pending the architect's word" },
  "app/o/[slug]/invitations/page.tsx": { count: 1, why: "the investor invitations' rows — a line each, as the awaiting rows" },
  "app/o/[slug]/assets/[assetId]/orders/[orderId]/page.tsx": { count: 2, why: "the order's page — its verdict's box and its event stream's rows" },
  "app/o/[slug]/marketplaces/new/page.tsx": { count: 2, why: "the form's refusal, a banner; and the address field's frame, a control" },
  "app/o/_components/copy-invite-link.tsx": { count: 1, why: "the copy link — a control drawn as a button" },
};

/** Controls, by their tag: a field or a button is bordered and is never a card. */
const CONTROLS = new Set(["input", "select", "textarea", "button"]);

const within = path.join(SRC, "app", "o");
const relative = (file: string) => path.relative(SRC, file);

interface Box {
  file: string;
  tag: string;
  line: number;
}

/** Every bordered literal box, and every element reading `cardClass`, in the `.tsx` files under `app/o` — tests excluded. */
async function scan(): Promise<{ boxes: Box[]; readers: Box[]; files: number }> {
  const files = (await sourceFiles(within)).filter((file) => file.endsWith(".tsx") && !file.includes("__tests__"));
  const boxes: Box[] = [];
  const readers: Box[] = [];
  for (const file of files) {
    const source = ts.createSourceFile(file, await readFile(file, "utf8"), ts.ScriptTarget.ES2022, true, ts.ScriptKind.TSX);
    const visit = (node: ts.Node): void => {
      if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
        const tag = node.tagName.getText(source);
        for (const attribute of node.attributes.properties) {
          if (!ts.isJsxAttribute(attribute) || attribute.name.getText(source) !== "className" || !attribute.initializer) continue;
          const at = { file: relative(file), tag, line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1 };
          const init = attribute.initializer;
          if (ts.isStringLiteral(init)) {
            const classes = new Set(init.text.split(/\s+/));
            if (classes.has("rounded") && classes.has("border") && !CONTROLS.has(tag)) boxes.push(at);
          } else if (ts.isJsxExpression(init) && init.expression && ts.isIdentifier(init.expression) && init.expression.text === "cardClass") {
            readers.push(at);
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return { boxes, readers, files: files.length };
}

const countBy = (boxes: readonly Box[]) =>
  boxes.reduce<Record<string, number>>((counts, box) => ({ ...counts, [box.file]: (counts[box.file] ?? 0) + 1 }), {});

describe("a card's one measure (desk chore 7, R-35)", () => {
  it("cardClass carries the drawings' measure, and Card reads it", async () => {
    const shared = code(await readFile(path.join(SRC, "app", "o", "_components", "shared.tsx"), "utf8"));
    expect(shared).toMatch(new RegExp(`export const cardClass = "${MEASURE.replaceAll(".", "\\.")}";`));
    // CARD READS IT: its section's className is the constant, not a copy of its words.
    const card = shared.slice(shared.indexOf("export function Card("), shared.indexOf("export function StatusLine("));
    expect(card).toContain("className={cardClass}");
  });

  it("Section, the second bordered box nothing drew, is gone", async () => {
    const shared = code(await readFile(path.join(SRC, "app", "o", "_components", "shared.tsx"), "utf8"));
    expect(shared).not.toMatch(/export function Section\b/);
  });

  it("cardClass is read by Card and by the two boxes the brief names as cards — and by nothing else", async () => {
    const { readers } = await scan();
    expect([...new Set(readers.map((reader) => reader.file))].sort()).toEqual(Object.keys(READERS).sort());
  });

  it("every other bordered box under app/o is a control or named, with how many its file draws — both ways", async () => {
    const { boxes } = await scan();
    const counted = countBy(boxes);
    const unnamed = boxes.filter((box) => !(box.file in NOT_CARDS)).map((box) => `${box.file}:${box.line} <${box.tag}>`);
    expect(unnamed, "bordered boxes that are not cards and not named — make them read cardClass, or name them here").toEqual([]);
    expect(counted, "each named file draws exactly its count — a new box fails, and a named one that went fails until it is unnamed").toEqual(
      Object.fromEntries(Object.entries(NOT_CARDS).map(([file, { count }]) => [file, count])),
    );
  });

  it("walks the files it judges — a scan that found nothing would agree with an empty list", async () => {
    const { files, readers } = await scan();
    expect(files).toBeGreaterThan(40);
    expect(readers.length).toBeGreaterThan(0);
  });
});
