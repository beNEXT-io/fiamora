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
import type { JobCounts } from "@/modules/chain";
import type { ConsoleJob, ConsoleJobs, OperatorPage, OperatorRow } from "@/modules/platform";
import {
  OPERATORS_CSV_HEADER,
  type OperatorShow,
  operatorHeaderHref,
  operatorsCsv,
  operatorsHref,
  operatorsListing,
  operatorsStateOf,
  showCounts,
} from "../_components/operators";
import { jobRowView, jobsHref, jobsStateOf, jobsView, operatorPageView, operatorsView } from "../_components/views";
import { CONSOLE_PAGE_MAX, CONSOLE_PAGE_SIZE, consolePageSize } from "@/modules/platform";
import { REGISTER_SIZES, sizeOf } from "@/app/o/_components/register";
import { JOBS_WORDS, OPERATOR_PAGE_WORDS } from "../_components/words";

const at = (iso: string) => new Date(iso);
const OPS = { name: null, email: "ops@fiamora.demo" };

const row = (slug: string, overrides: Partial<OperatorRow> = {}): OperatorRow => ({
  tenantId: `c0b105e0-0001-4000-8000-${slug.padStart(12, "0").slice(-12)}`,
  name: slug,
  slug,
  createdAt: at("2026-10-01T09:00:00.000Z"),
  owners: [{ name: null, email: `${slug}@halford.demo` }],
  created: { kind: "sign-in", by: { name: null, email: `${slug}@halford.demo` }, byOwner: true },
  assets: 0,
  onChain: 0,
  marketplaces: 0,
  people: 1,
  openJobs: 0,
  ...overrides,
});

/** The founder's drawing's register, in miniature: the console's newest, sign-in's, the fixture's two, the ownerless. */
const HALFORD = row("halford-demo", {
  name: "Halford Demo Ltd",
  owners: [{ name: "Martin H.", email: "martin@halford.demo" }],
  createdAt: at("2026-09-29T23:23:00.000Z"),
  assets: 2,
  onChain: 2,
  marketplaces: 1,
  people: 4,
});
const ROWS: OperatorRow[] = [
  HALFORD,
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
    // AS THE PAGE DRAWS THEM (the review): under a search that leaves one row, and under a filter, the four links
    // still say the whole register's counts — so a view that counted its listing would read 1, 0, 0, 0 here.
    const filters = (state: { q?: string; show?: OperatorShow }) => operatorsView(ROWS, { ...DEFAULT, ...state }, null).filters.map((filter) => filter.text);
    const whole = ["all 6", "with people 4", "with assets 3", "without an owner 2"];
    expect(filters({ q: "cine" })).toEqual(whole);
    expect(filters({ show: "without-owner" })).toEqual(whole);
    expect(operatorsListing(ROWS, { ...DEFAULT, q: "cine" }), "the search did leave one row").toHaveLength(1);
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

  it("an ADDRESS a spreadsheet would run is made inert too — the owners and the by-line (the review)", () => {
    // The house's address check (`z.string().email()`) admits both of these, and a spreadsheet reads each as a formula.
    const file = operatorsCsv([
      row("plus-owner", { name: "Plus Ltd", owners: [{ name: null, email: "+1@x.demo" }], created: { kind: "console", by: { name: null, email: "-2+3@x.demo" } } }),
      row("minus-signin", { name: "Minus Ltd", owners: [], created: { kind: "sign-in", by: { name: null, email: "-9@x.demo" }, byOwner: false } }),
    ]);
    expect(file.split("\r\n").slice(1, 3)).toEqual([
      "Plus Ltd,plus-owner,'+1@x.demo,2026-10-01T09:00:00.000Z,'-2+3@x.demo,0,0,0,1,0",
      "Minus Ltd,minus-signin,,2026-10-01T09:00:00.000Z,\"'-9@x.demo, at sign-in\",0,0,0,1,0",
    ]);
  });
});

/** A job as the console reads one — the operator's page and the jobs page draw the same row: a `settle` before its settlement exists, about its order. */
/** No jobs counted — the three counts a hand-built read carries beside its rows (console chore 1, stop 1 (c)). */
const NONE: JobCounts = {
  jobs: 0,
  queued: 0,
  running: 0,
  failing: 0,
  stopped: 0,
  awaiting: 0,
  done: 0,
  open: 0,
  failures24h: 0,
  subjects: 0,
  attentionSubjects: 0,
  awaitingSubjects: 0,
  stoppedSubjects: 0,
  personSubjects: 0,
  doneSubjects: 0,
  lastAt: null,
  lastDoneAt: null,
  oldest: null,
};
const withCounts = (read: Omit<ConsoleJobs, "headline" | "shown" | "filtered">): ConsoleJobs => ({ ...read, headline: { counts: NONE, oldest: null }, shown: NONE, filtered: NONE });

const job = (n: number, overrides: Partial<ConsoleJob> = {}): ConsoleJob => ({
  id: `c0b105e0-0002-4000-8000-${String(n).padStart(12, "0")}`,
  tenantId: HALFORD.tenantId,
  kind: "settle",
  domainRef: `c0b105e0-0003-4000-8000-${String(n).padStart(12, "0")}`,
  settlementId: null,
  subject: `c0b105e0-0003-4000-8000-${String(n).padStart(12, "0")}`,
  about: { kind: "order", id: `c0b105e0-0003-4000-8000-${String(n).padStart(12, "0")}` },
  standing: "done",
  attempts: 1,
  lastAttemptAt: at("2026-11-03T20:00:00.000Z"),
  nextAttemptAt: null,
  lastError: null,
  createdAt: at("2026-11-03T19:00:00.000Z"),
  ...overrides,
});

describe("R1b — the review's two cuts and one filter, said where they are made", () => {
  const page = (jobs: ConsoleJob[], jobsTotal: number): OperatorPage => ({ row: HALFORD, assets: [], marketplaces: [], people: [], jobs, jobsTotal });

  it("an operator's page that shows the first hundred of its jobs SAYS so, and leads to all of them on the jobs page", () => {
    const hundred = Array.from({ length: 100 }, (_, i) => job(i + 1));
    const view = operatorPageView(page(hundred, 140)).jobs;
    expect("rows" in view && view.rows).toHaveLength(100);
    expect("rows" in view && view.more).toEqual({ line: "jobs 1–100 of 140", href: "/console/jobs?operator=halford-demo" });
    // Every job on the page: no cut to say.
    const all = operatorPageView(page(hundred.slice(0, 3), 3)).jobs;
    expect("rows" in all && all.more).toBeNull();
  });

  it("an operator the address names and nobody holds: the list is empty, and the form names that operator — never *every operator*", () => {
    const state = jobsStateOf({ operator: "nobody-holds-this" });
    const view = jobsView(withCounts({ rows: [], total: 0, subjects: 0, page: 1, pageSize: 100, operators: [{ name: "Halford Demo Ltd", slug: "halford-demo" }] }), state);
    expect(view.table).toEqual({ empty: "No jobs." });
    expect(view.form.operator).toBe("nobody-holds-this");
    expect(view.operators).toContainEqual({ value: "nobody-holds-this", text: "nobody-holds-this" });
    // An operator someone holds is offered once, by its name.
    const held = jobsView(withCounts({ rows: [], total: 0, subjects: 0, page: 1, pageSize: 100, operators: [{ name: "Halford Demo Ltd", slug: "halford-demo" }] }), jobsStateOf({ operator: "halford-demo" }));
    expect(held.operators.filter((option) => option.value === "halford-demo")).toEqual([{ value: "halford-demo", text: "Halford Demo Ltd" }]);
  });

  it("the jobs page's cut comes from the read's own page size, never a number typed here", () => {
    const rows = Array.from({ length: 2 }, (_, i) => ({ ...job(i + 1), operator: { name: "Halford Demo Ltd", slug: "halford-demo" } }));
    const view = jobsView(withCounts({ rows, total: 5, subjects: 0, page: 2, pageSize: 2, operators: [] }), jobsStateOf({ page: "2" }));
    expect(view.cut).toEqual({ line: "jobs 3–4 of 5", earlier: "/console/jobs", later: "/console/jobs?page=3" });
  });
});

/**
 * SPEC-0005 R1c, STOP 1 — THE JOBS PAGE AND THE OPERATOR'S PAGE, THE FOUNDER'S
 * THREE RULINGS AT R1b'S WALK, as the views make them: Subject in place of
 * Reference, a link to the jobs about it; Next attempt folded into State; the
 * Issuer column; and the awaiting heading's two numbers. Pure: the rows are
 * the console's own shape, built here.
 */
describe("R1c, stop 1 — Subject, State, the heading's two numbers, the fifth filter, the Issuer", () => {
  const SETTLEMENT = "4835d184-0000-4000-8000-000000000001";
  const VERDICT = "9b1e77a0-0000-4000-8000-000000000001";
  const ASSET = "a55e7000-0000-4000-8000-000000000001";

  it("the columns are eight from nine — Subject for Reference, no Next attempt", () => {
    expect([...JOBS_WORDS.columns]).toEqual(["Operator", "Kind", "Subject", "State", "Attempts", "Last attempt", "Error", "Created"]);
  });

  it("the Subject — an asset by its name, a settlement by its first eight, an order and a participation by their word; the whole reference on hover; a link to the jobs about it, never into the operator", () => {
    const mediate = jobRowView(
      job(1, { kind: "mediate", domainRef: `${SETTLEMENT}:${VERDICT}`, settlementId: SETTLEMENT, subject: SETTLEMENT, about: { kind: "settlement", id: SETTLEMENT } }),
      null,
    );
    expect(mediate.subject).toEqual({ text: "4835d184…", title: `${SETTLEMENT}:${VERDICT}`, href: `/console/jobs?subject=${SETTLEMENT}` });
    const tokenize = jobRowView(job(2, { kind: "tokenize", domainRef: ASSET, subject: ASSET, about: { kind: "asset", id: ASSET, name: "Riverside Loan Notes" } }), null);
    expect(tokenize.subject).toEqual({ text: "Riverside Loan Notes", title: ASSET, href: `/console/jobs?subject=${ASSET}` });
    // An asset the console could not name: its first eight, never a blank cell.
    expect(jobRowView(job(3, { kind: "tokenize", domainRef: ASSET, subject: ASSET, about: { kind: "asset", id: ASSET, name: null } }), null).subject.text).toBe("a55e7000…");
    expect(jobRowView(job(4), null).subject.text).toBe("order c0b105e0…");
    const provision = job(5, { kind: "provision_investor_account", about: { kind: "participation", id: "9a271c10-0000-4000-8000-000000000001" } });
    expect(jobRowView(provision, null).subject.text).toBe("participation 9a271c10…");
    expect(mediate.subject.href.startsWith("/o/")).toBe(false);
  });

  it("the State — a failing job's retry clock folded in, to the second; every other standing its own words", () => {
    const failing = job(6, { standing: "failed", nextAttemptAt: at("2026-11-06T14:03:20.000Z"), lastError: "NodeUnreachable" });
    expect(jobRowView(failing, null).state).toEqual({ text: "failed — retry at 14:03:20 UTC", tone: "plain" });
    expect(jobRowView(job(7, { standing: "awaiting" }), null).state.text).toBe("awaiting a mediator");
    expect(jobRowView(job(8, { standing: "decided" }), null).state.text).toBe("stepped aside — decided");
    expect(jobRowView(job(9, { standing: "queued" }), null).state.text).toBe("queued");
    expect(Object.keys(jobRowView(failing, null))).not.toContain("nextAttempt");
  });

  it("the heading says both numbers where the awaiting jobs and their settlements differ — and nothing where they agree, or under another standing", () => {
    const rows = [1, 2, 3].map((n) => ({ ...job(n, { standing: "awaiting" as const }), operator: null }));
    const awaiting = jobsStateOf({ state: "awaiting" });
    expect(jobsView(withCounts({ rows, total: 3, subjects: 2, page: 1, pageSize: 100, operators: [] }), awaiting).heading).toBe("3 jobs on 2 settlements");
    expect(jobsView(withCounts({ rows, total: 3, subjects: 3, page: 1, pageSize: 100, operators: [] }), awaiting).heading).toBeNull();
    expect(jobsView(withCounts({ rows, total: 3, subjects: 2, page: 1, pageSize: 100, operators: [] }), jobsStateOf({})).heading).toBeNull();
  });

  it("the fifth filter — the address's subject kept as given, carried by the state links, the form and the pages; a value that is no uuid kept too, so the seam matches nothing rather than everything", () => {
    const state = jobsStateOf({ subject: SETTLEMENT, state: "awaiting" });
    expect(state.subject).toBe(SETTLEMENT);
    expect(jobsHref({ operator: null, kind: null, subject: SETTLEMENT, standing: null, failures24h: false })).toBe(`/console/jobs?subject=${SETTLEMENT}`);
    const view = jobsView(withCounts({ rows: [], total: 0, subjects: 0, page: 1, pageSize: 100, operators: [] }), state);
    expect(view.form.hidden).toContainEqual(["subject", SETTLEMENT]);
    expect(view.states.every((link) => link.href.includes(`subject=${SETTLEMENT}`))).toBe(true);
    expect(jobsStateOf({ subject: "not-a-subject" }).subject).toBe("not-a-subject");
  });

  it("the Issuer — the legal entity's name beside its asset, a dash where none could be read; the gap's line retired", () => {
    const view = operatorPageView({
      row: HALFORD,
      assets: [
        { id: ASSET, name: "Riverside Loan Notes", issuer: "Riverside Developments Ltd", totalSupply: 1000n, currency: "GBP", chain: null },
        { id: SETTLEMENT, name: "Walkthrough Ordinaries", issuer: null, totalSupply: 5000n, currency: "GBP", chain: null },
      ],
      marketplaces: [],
      people: [],
      jobs: [],
      jobsTotal: 0,
    });
    expect([...OPERATOR_PAGE_WORDS.assetColumns]).toEqual(["Asset", "Issuer", "Supply", "Currency", "Chain id", "Code", "Tokenisation"]);
    expect("rows" in view.assets && view.assets.rows.map((r) => r.cells.slice(0, 2))).toEqual([
      ["Riverside Loan Notes", "Riverside Developments Ltd"],
      ["Walkthrough Ordinaries", "—"],
    ]);
    expect(Object.keys(OPERATOR_PAGE_WORDS)).not.toContain("issuersGap");
  });
});

/**
 * CONSOLE CHORE 1 — THE PAGE SIZE (ruling 3.7; the reading's rule 9 note;
 * addendum 1, J): `?size=` as one of the three the register offers, twenty-five
 * for anything else; the console's module holds what it is handed to its bound
 * — never to a copy of the list — and every size offered is within it.
 */
describe("console chore 1 — the page size: 25 · 50 · 100, the default, a stranger; the module's bound", () => {
  it("sizeOf: each of the three as asked; nothing, a stranger, a fraction, a negative, a word or a padded number — twenty-five", () => {
    expect([sizeOf("25"), sizeOf("50"), sizeOf("100")]).toEqual([25, 50, 100]);
    for (const stranger of [undefined, "", "10", "75", "250", "1000", "50.5", "-25", "fifty", " 50", "50 "]) {
      expect(sizeOf(stranger), JSON.stringify(stranger)).toBe(25);
    }
  });

  it("the module's bound: every size the page offers is within it, its default the page's first; anything outside it the default — a bound, not a list", () => {
    for (const size of REGISTER_SIZES) expect(consolePageSize(size)).toBe(size);
    expect(REGISTER_SIZES[0]).toBe(CONSOLE_PAGE_SIZE);
    expect(Math.max(...REGISTER_SIZES)).toBeLessThanOrEqual(CONSOLE_PAGE_MAX);
    for (const stranger of [undefined, 0, -1, 2.5, 101, 1000, Number.NaN]) expect(consolePageSize(stranger), String(stranger)).toBe(CONSOLE_PAGE_SIZE);
    expect(consolePageSize(7), "a whole number within the bound is taken as asked").toBe(7);
  });
});
