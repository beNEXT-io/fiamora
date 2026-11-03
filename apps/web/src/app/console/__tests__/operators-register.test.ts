/**
 * SPEC-0005 R1b — THE OPERATORS REGISTER'S PURE FUNCTIONS (the order's stop 4;
 * addendum 1, J, L, M): the state an address carries, the search, the four
 * filters with their counts over the whole register, the sort by every
 * heading, the addresses, and the file. No database: the rows are the
 * console's own shape, built here, so every row a filter or a sort could
 * confuse is planted beside the one it must find — an owned operator beside
 * the ownerless ones, a name and a slug that sort differently, two operators
 * created in the same second.
 */
import { describe, expect, it } from "vitest";
import type { OperatorRow } from "@/modules/platform";
import {
  OPERATORS_CSV_HEADER,
  operatorHeaderHref,
  operatorsCsv,
  operatorsHref,
  operatorsListing,
  operatorsStateOf,
  showCounts,
} from "../_components/operators";

const at = (iso: string) => new Date(iso);
const OPS = { name: null, email: "ops@fiamora.demo" };

const row = (slug: string, overrides: Partial<OperatorRow> = {}): OperatorRow => ({
  tenantId: `c0b105e0-0001-4000-8000-${slug.padStart(12, "0").slice(-12)}`,
  name: slug,
  slug,
  createdAt: at("2026-10-01T09:00:00.000Z"),
  owners: [{ name: null, email: `${slug}@halford.demo` }],
  created: { kind: "sign-in", by: { name: null, email: `${slug}@halford.demo` }, byOwner: true },
  madeBy: null,
  madeAt: null,
  assets: 0,
  onChain: 0,
  marketplaces: 0,
  people: 1,
  openJobs: 0,
  ...overrides,
});

/** The founder's drawing's register, in miniature: the console's newest, sign-in's, the fixture's two, the ownerless. */
const ROWS: OperatorRow[] = [
  row("halford-demo", { name: "Halford Demo Ltd", owners: [{ name: "Martin H.", email: "martin@halford.demo" }], createdAt: at("2026-09-29T23:23:00.000Z"), assets: 2, onChain: 2, marketplaces: 1, people: 4 }),
  row("cinecity", {
    name: "Cinecity Capital Ltd",
    owners: [{ name: null, email: "owner@cinecity.demo" }],
    created: { kind: "console", by: OPS },
    createdAt: at("2026-11-03T21:02:17.000Z"),
  }),
  row("tom-4c6462", { name: "tom", owners: [], created: { kind: "sign-in", by: { name: "Tom R.", email: "tom@halford.demo" }, byOwner: false }, people: 0 }),
  row("abc-fintech", { name: "ABC Fintech Ltd", owners: [{ name: "Ade O.", email: "ade@abc.demo" }], createdAt: at("2026-09-29T23:23:00.000Z"), assets: 1, marketplaces: 1, people: 2 }),
  row("recovery-asset-36", { name: "Recovery — asset 36", owners: [], created: { kind: "none" }, createdAt: at("2026-09-01T00:00:00.000Z"), assets: 1, onChain: 1, people: 0 }),
  row("priya-1ecc44", { name: "priya", createdAt: at("2026-10-02T19:55:00.000Z"), openJobs: 3 }),
];

const slugs = (rows: readonly OperatorRow[]) => rows.map((r) => r.slug);
/** The register's default state, spelled — `operatorsStateOf({})` must return exactly this. */
const DEFAULT = { q: "", show: "all", sort: "created", dir: "desc", page: 1 } as const;

describe("R1b — the Operators register's state, as its address carries it", () => {
  it("defaults: no search, all, newest first by Created, the first page", () => {
    expect(operatorsStateOf({})).toEqual(DEFAULT);
  });

  it("parses each part — and anything it does not know is the default, never an error", () => {
    expect(operatorsStateOf({ q: "  cine  ", show: "without-owner", sort: "operator", dir: "desc", page: "3" })).toEqual({
      q: "cine",
      show: "without-owner",
      sort: "operator",
      dir: "desc",
      page: 3,
    });
    // A name sorts A–Z first; a figure or a clock largest or latest first.
    expect(operatorsStateOf({ sort: "operator" }).dir).toBe("asc");
    expect(operatorsStateOf({ sort: "owner" }).dir).toBe("asc");
    expect(operatorsStateOf({ sort: "people" }).dir).toBe("desc");
    expect(operatorsStateOf({ show: "__proto__", sort: "constructor", dir: "sideways", page: "0" })).toEqual(DEFAULT);
    expect(operatorsStateOf({ show: ["all", "with-assets"], page: "-2" })).toEqual(DEFAULT);
    expect(operatorsStateOf({ q: "x".repeat(500) }).q).toHaveLength(200);
  });
});

describe("R1b — the search, the filters and their counts (addendum 1, L)", () => {
  it("newest first by default — the console's latest operator on top, as the founder drew it", () => {
    expect(slugs(operatorsListing(ROWS, DEFAULT))).toEqual(["cinecity", "priya-1ecc44", "tom-4c6462", "abc-fintech", "halford-demo", "recovery-asset-36"]);
  });

  it("the search: a substring of the name, the slug, an owner's name or address — case-insensitive", () => {
    const q = (text: string) => slugs(operatorsListing(ROWS, { ...DEFAULT, q: text }));
    expect(q("cine")).toEqual(["cinecity"]);
    expect(q("CINE")).toEqual(["cinecity"]);
    expect(q("4c6462")).toEqual(["tom-4c6462"]);
    expect(q("martin")).toEqual(["halford-demo"]);
    expect(q("ade@abc")).toEqual(["abc-fintech"]);
    expect(q("nothing-has-this")).toEqual([]);
    expect(q("")).toHaveLength(ROWS.length);
  });

  it("each filter: with people, with assets, WITHOUT AN OWNER — the owned operators beside it never admitted", () => {
    const show = (which: "all" | "with-people" | "with-assets" | "without-owner") => slugs(operatorsListing(ROWS, { ...DEFAULT, show: which }));
    expect(show("without-owner")).toEqual(["tom-4c6462", "recovery-asset-36"]);
    for (const slug of show("without-owner")) expect(ROWS.find((r) => r.slug === slug)?.owners).toEqual([]);
    expect(show("with-assets")).toEqual(["abc-fintech", "halford-demo", "recovery-asset-36"]);
    expect(show("with-people")).toEqual(["cinecity", "priya-1ecc44", "abc-fintech", "halford-demo"]);
    expect(show("all")).toHaveLength(ROWS.length);
  });

  it("the counts are the whole register's — a search does not move them", () => {
    const counts = { all: 6, "with-people": 4, "with-assets": 3, "without-owner": 2 };
    expect(showCounts(ROWS)).toEqual(counts);
    expect(showCounts(ROWS), "the counts take no state at all").toEqual(counts);
  });

  it("the search and a filter together: both must hold", () => {
    expect(slugs(operatorsListing(ROWS, { ...DEFAULT, q: "tom", show: "with-people" }))).toEqual([]);
    expect(slugs(operatorsListing(ROWS, { ...DEFAULT, q: "tom", show: "without-owner" }))).toEqual(["tom-4c6462"]);
  });
});

describe("R1b — every heading a sort, the slug the tiebreak", () => {
  const sorted = (sort: Parameters<typeof operatorsListing>[1]["sort"], dir: "asc" | "desc") => slugs(operatorsListing(ROWS, { ...DEFAULT, sort, dir }));

  it("Operator: by name, A–Z — never by slug", () => {
    expect(sorted("operator", "asc")).toEqual(["abc-fintech", "cinecity", "halford-demo", "priya-1ecc44", "recovery-asset-36", "tom-4c6462"]);
    expect(sorted("operator", "desc")).toEqual(["tom-4c6462", "recovery-asset-36", "priya-1ecc44", "halford-demo", "cinecity", "abc-fintech"]);
  });

  it("Owner: by the first owner's name or address — the ownerless last, whichever way", () => {
    expect(sorted("owner", "asc")).toEqual(["abc-fintech", "halford-demo", "cinecity", "priya-1ecc44", "recovery-asset-36", "tom-4c6462"]);
    expect(sorted("owner", "desc").slice(-2)).toEqual(["recovery-asset-36", "tom-4c6462"]);
  });

  it("Created: two operators of the same second fall to their slugs, ascending, whichever way", () => {
    const created = sorted("created", "desc");
    expect(created.indexOf("abc-fintech")).toBeLessThan(created.indexOf("halford-demo"));
    expect(sorted("created", "asc")).toEqual(["recovery-asset-36", "abc-fintech", "halford-demo", "tom-4c6462", "priya-1ecc44", "cinecity"]);
  });

  it("the figures: Assets, On chain, Marketplaces, People, Jobs — largest first, the slug breaking ties", () => {
    expect(sorted("assets", "desc")).toEqual(["halford-demo", "abc-fintech", "recovery-asset-36", "cinecity", "priya-1ecc44", "tom-4c6462"]);
    expect(sorted("on-chain", "desc").slice(0, 2)).toEqual(["halford-demo", "recovery-asset-36"]);
    expect(sorted("marketplaces", "desc").slice(0, 2)).toEqual(["abc-fintech", "halford-demo"]);
    expect(sorted("people", "desc").slice(0, 2)).toEqual(["halford-demo", "abc-fintech"]);
    expect(sorted("jobs", "desc")[0]).toBe("priya-1ecc44");
  });
});

describe("R1b — the register's addresses", () => {
  const BASE = "/console/operators";

  it("a state's address: the search and the filter where there are any, the sort and its direction, the page past the first", () => {
    expect(operatorsHref(BASE, { q: "", show: "all", sort: "created", dir: "desc" })).toBe("/console/operators?sort=created&dir=desc");
    expect(operatorsHref(BASE, { q: "cine city", show: "without-owner", sort: "owner", dir: "asc", page: 2 })).toBe(
      "/console/operators?q=cine+city&show=without-owner&sort=owner&dir=asc&page=2",
    );
    expect(operatorsHref(BASE, { q: "", show: "all", sort: "created", dir: "desc", page: 1 }), "the first page needs no number").toBe("/console/operators?sort=created&dir=desc");
  });

  it("a header's link: the same column reversed, another column its first direction — the search and the filter kept, the page reset", () => {
    const state = { q: "x", show: "with-assets" as const, sort: "created" as const, dir: "desc" as const, page: 4 };
    expect(operatorHeaderHref(BASE, state, "created")).toBe("/console/operators?q=x&show=with-assets&sort=created&dir=asc");
    expect(operatorHeaderHref(BASE, state, "operator")).toBe("/console/operators?q=x&show=with-assets&sort=operator&dir=asc");
    expect(operatorHeaderHref(BASE, state, "people")).toBe("/console/operators?q=x&show=with-assets&sort=people&dir=desc");
  });
});

describe("R1b — the register as a file (addendum 1, M)", () => {
  it("its header; every row given in the order given; created_at ISO; created_by in the file's four forms; RFC 4180; \\r\\n; no BOM", () => {
    expect([...OPERATORS_CSV_HEADER]).toEqual(["operator", "slug", "owners", "created_at", "created_by", "assets", "on_chain", "marketplaces", "people", "jobs"]);
    const file = operatorsCsv(operatorsListing(ROWS, DEFAULT));
    expect(file.startsWith("operator,slug,")).toBe(true);
    const lines = file.split("\r\n");
    expect(lines.at(-1)).toBe("");
    expect(lines.slice(0, -1)).toEqual([
      "operator,slug,owners,created_at,created_by,assets,on_chain,marketplaces,people,jobs",
      "Cinecity Capital Ltd,cinecity,owner@cinecity.demo,2026-11-03T21:02:17.000Z,ops@fiamora.demo,0,0,0,1,0",
      "priya,priya-1ecc44,priya-1ecc44@halford.demo,2026-10-02T19:55:00.000Z,\"its owner, at sign-in\",0,0,0,1,3",
      "tom,tom-4c6462,,2026-10-01T09:00:00.000Z,\"tom@halford.demo, at sign-in\",0,0,0,0,0",
      "ABC Fintech Ltd,abc-fintech,ade@abc.demo,2026-09-29T23:23:00.000Z,\"its owner, at sign-in\",1,0,1,2,0",
      "Halford Demo Ltd,halford-demo,martin@halford.demo,2026-09-29T23:23:00.000Z,\"its owner, at sign-in\",2,2,1,4,0",
      "Recovery — asset 36,recovery-asset-36,,2026-09-01T00:00:00.000Z,before the console,1,1,0,0,0",
    ]);
    expect(file.charCodeAt(0)).not.toBe(0xfeff);
  });

  it("two owners in one field, and a name a spreadsheet would run made inert", () => {
    const file = operatorsCsv([
      row("two-owners", { name: "=HYPERLINK(\"x\")", owners: [{ name: "A", email: "a@x.demo" }, { name: "B", email: "b@x.demo" }] }),
    ]);
    expect(file.split("\r\n")[1]).toBe("\"'=HYPERLINK(\"\"x\"\")\",two-owners,a@x.demo; b@x.demo,2026-10-01T09:00:00.000Z,\"its owner, at sign-in\",0,0,0,1,0");
  });
});
