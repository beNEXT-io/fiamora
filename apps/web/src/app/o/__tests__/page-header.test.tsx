/**
 * DESK CHORE 3 — EVERY PAGE'S HEAD, IN ONE ORDER (the brief §5; the order §1,
 * §5; addendum 1): `PageHeader` draws the crumb — the page's ancestors, every
 * step a link — if it has any, then a row with the page's one
 * `h1` and — beside it — a status word in a pill, the page's actions at the
 * row's right, then a line of facts beneath. It draws only what it is given:
 * no crumb element without a trail that draws, no pill without a status, no
 * facts line without facts. One `h1` a page: the shell no longer draws one.
 *
 * The component is reached at its future path by a runtime `import()`, so
 * each case fails by name until commit 2 builds it.
 */
import type { ReactElement, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

interface Props {
  crumb?: readonly { text: string; href: string }[];
  title: string;
  status?: string;
  actions?: ReactNode;
  facts?: ReactNode;
}

async function header(props: Props): Promise<string> {
  const specifier = "@/app/o/_components/page-header";
  const { PageHeader } = (await import(/* @vite-ignore */ specifier)) as { PageHeader: (p: Props) => ReactElement };
  return renderToStaticMarkup(<PageHeader {...props} />);
}

/** An act's address, computed as the pages compute theirs (a literal `/o/…` href is the lint's to refuse). */
const ACT = ["", "o", "x", "act"].join("/");

describe("PageHeader — the crumb, the title with its status, the actions, the facts, in that order (desk chore 3)", () => {
  it("draws every part it is given, in order", async () => {
    const html = await header({
      crumb: [{ text: "Series A", href: "/o/x/offerings/1" }],
      title: "250 tokens · 2026-10-14",
      status: "accepted",
      actions: <a href={ACT}>act</a>,
      facts: "Series A · tom@example.invalid",
    });
    const at = (needle: string) => html.indexOf(needle);
    expect(at('aria-label="Breadcrumb"')).toBeGreaterThanOrEqual(0);
    expect(at("<h1")).toBeGreaterThan(at('aria-label="Breadcrumb"'));
    expect(html).toMatch(/<h1[^>]*>250 tokens · 2026-10-14<\/h1>/);
    expect(at(">accepted<")).toBeGreaterThan(at("<h1"));
    // THE STATUS IN THE ONE PILL (desk chore 5, §3.3): the stored word, one style.
    expect(html).toContain('<span class="rounded-full bg-neutral-100 px-2 py-0.5 text-xs text-neutral-900">accepted</span>');
    expect(at('href="/o/x/act"')).toBeGreaterThan(at(">accepted<"));
    expect(at("Series A · tom@example.invalid")).toBeGreaterThan(at('href="/o/x/act"'));
    expect(html.match(/<h1\b/g)).toHaveLength(1);
    // THE PAGE'S NAME ONCE (addendum 1): the title is the heading's, never the crumb's.
    expect(html.match(/250 tokens · 2026-10-14/g)).toHaveLength(1);
  });

  it("draws the title alone when only the title is given — no crumb, no pill, no actions, no facts", async () => {
    const html = await header({ title: "Issuance" });
    expect(html).toMatch(/<h1[^>]*>Issuance<\/h1>/);
    expect(html).not.toContain("Breadcrumb");
    expect(html).not.toContain("rounded-full");
    expect(html).not.toContain("<a ");
    expect(html).not.toContain("<p");
  });

  it("draws no crumb for an empty trail — a page directly beneath its section has no ancestor", async () => {
    const html = await header({ crumb: [], title: "Series A" });
    expect(html).not.toContain("Breadcrumb");
    expect(html).toMatch(/<h1[^>]*>Series A<\/h1>/);
  });
});
