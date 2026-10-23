/**
 * DESK CHORE 3 — THE CRUMB'S ONE-LINK RULE (the brief §5; the order §5).
 *
 * A crumb begins below the section and appears only where a level sits
 * between the section and the page. In the component that is one rule: a
 * trail draws nothing unless a link stands before its last step; a trail of
 * two or more draws every step but the last as a link and the last — the page
 * itself — as text, whatever it was handed. The callers pass the whole trail
 * below their section and the component decides, so the rule lives in one
 * place (rule 9).
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Crumbs } from "../_components/crumbs";
import { ASSET_WORDS } from "../_components/words";

const draw = (trail: { text: string; href?: string }[]) => renderToStaticMarkup(<Crumbs trail={trail} />);

describe("Crumbs — a trail draws only where a link stands before the page (desk chore 3)", () => {
  it("draws nothing for a trail of one — the page alone, with or without a link of its own", () => {
    expect(draw([{ text: "Series A" }])).toBe("");
    expect(draw([{ text: "Series A", href: "/o/x/offerings/1" }])).toBe("");
    expect(draw([])).toBe("");
  });

  it("draws nothing when no step before the last is a link", () => {
    expect(draw([{ text: "Series A" }, { text: "250 tokens · 2026-10-14" }])).toBe("");
  });

  it("draws a trail of two as the first a link and the last as text — the page's own step never a link to itself", () => {
    const html = draw([
      { text: "Series A", href: "/o/x/offerings/1" },
      { text: "250 tokens · 2026-10-14", href: "/o/x/orders/9" },
    ]);
    expect(html).toContain('aria-label="Breadcrumb"');
    expect([...html.matchAll(/<a\b[^>]*href="([^"]*)"[^>]*>([^<]*)<\/a>/g)].map((m) => [m[1], m[2]])).toEqual([
      ["/o/x/offerings/1", "Series A"],
    ]);
    expect(html).toContain(">250 tokens · 2026-10-14</span>");
    expect(html).toContain(` ${ASSET_WORDS.crumb} `);
  });

  it("draws a trail of three as two links and the page", () => {
    const html = draw([
      { text: "Riverside Loan Notes", href: "/o/x/assets/2" },
      { text: "Series A", href: "/o/x/offerings/1" },
      { text: "250 tokens · 2026-10-14" },
    ]);
    expect([...html.matchAll(/<a\b[^>]*href="([^"]*)"/g)].map((m) => m[1])).toEqual(["/o/x/assets/2", "/o/x/offerings/1"]);
  });
});
