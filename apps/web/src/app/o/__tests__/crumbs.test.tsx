/**
 * DESK CHORE 3 — THE CRUMB IS THE ANCESTORS (the brief §5; the order §5;
 * addendum 1, §2–§3).
 *
 * A crumb begins below the page's section in the side menu and holds the
 * page's ancestors only — every step a link, joined by `›`. The page's own
 * name is never a step: it appears once, as the page's heading, beneath the
 * trail (the design's *Draft 4*: *Legal entities › Walkthrough Holdings Ltd ›
 * Walkthrough Ordinaries › Orders*, all four links). An empty trail — a page
 * directly beneath its section — draws nothing. The callers pass the
 * ancestors and the component draws them, so the rule lives in one place
 * (rule 9).
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { type Crumb, Crumbs } from "../_components/crumbs";
import { ASSET_WORDS } from "../_components/words";

const draw = (trail: Crumb[]) => renderToStaticMarkup(<Crumbs trail={trail} />);
const links = (html: string) => [...html.matchAll(/<a\b[^>]*href="([^"]*)"[^>]*>([^<]*)<\/a>/g)].map((m) => [m[1], m[2]]);
/** Everything a reader sees, tag by tag, with the markup taken away. */
const words = (html: string) =>
  html
    .replace(/<[^>]+>/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

describe("Crumbs — the page's ancestors, every step a link (desk chore 3, addendum 1)", () => {
  it("draws nothing for an empty trail — a page directly beneath its section has no ancestor to name", () => {
    expect(draw([])).toBe("");
  });

  it("draws one ancestor as one link, and nothing else — no separator, no text step", () => {
    const html = draw([{ text: "Series A", href: "/o/x/offerings/1" }]);
    expect(html).toContain('aria-label="Breadcrumb"');
    expect(links(html)).toEqual([["/o/x/offerings/1", "Series A"]]);
    expect(words(html)).toEqual(["Series A"]);
  });

  it("draws three ancestors as three links joined by the separator, none of them text", () => {
    const html = draw([
      { text: "Walkthrough Holdings Ltd", href: "/o/x/issuance" },
      { text: "Riverside Loan Notes", href: "/o/x/assets/2" },
      { text: "Series A", href: "/o/x/offerings/1" },
    ]);
    expect(links(html)).toEqual([
      ["/o/x/issuance", "Walkthrough Holdings Ltd"],
      ["/o/x/assets/2", "Riverside Loan Notes"],
      ["/o/x/offerings/1", "Series A"],
    ]);
    // EVERY WORD A LINK'S, or the separator: no step drawn as text.
    expect(words(html)).toEqual([
      "Walkthrough Holdings Ltd",
      ASSET_WORDS.crumb,
      "Riverside Loan Notes",
      ASSET_WORDS.crumb,
      "Series A",
    ]);
    expect(html).not.toMatch(/<span[^>]*>[^<]*Series A/);
  });
});
