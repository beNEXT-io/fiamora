/**
 * SPEC-0005 R1c, STOP 2; CONSOLE CHORE 1, STOP 5 — CUSTODY AS ONE REGISTER,
 * AND ITS ONE LABEL. No database: the rows are the console's own shape, built
 * here — the founder's database's thirteen as drawing 6 lists them, in
 * miniature where the order allows.
 *
 *   The register: the read flattened, an operator holding nothing no row; the
 *   sentence counted from the rows; the three bands of the one order (P4); the
 *   five filters counted over the whole register; the search by operator,
 *   holder or key; twenty-five a page with the choice; each cell's words.
 *
 *   THE LABEL IS THE GATEWAY'S (rule 15: a guard checks the live system,
 *   never a hand-maintained mirror): `CUSTODY_WORDS.tier0Label` is read
 *   against `keys.rs`'s own text, the label `key-of` takes — a label renamed
 *   there and not here fails this, and so does the reverse.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { ConsoleCustody } from "@/modules/platform";
import { custodyCounts, custodyHref, custodyListing, custodyRows, custodyStateOf } from "../_components/custody";
import { custodyView } from "../_components/views";
import { CUSTODY_WORDS } from "../_components/words";

const here = path.dirname(fileURLToPath(import.meta.url));
const KEYS_RS = path.resolve(here, "..", "..", "..", "..", "..", "..", "services", "chain", "gateway", "src", "keys.rs");

const KEY = (byte: string) => `0x${byte.repeat(32)}`;
const at = (iso: string) => new Date(iso);
const SEAT = KEY("14");
const seat = (asset: string, chainId: number) => ({ asset, onChainAssetId: chainId, isMediator: true, isAuditor: true, encryptionKey: SEAT });

/** HIS REGISTER, AS DRAWN: Halford Demo's five, walkthrough-89fc41ff's three, dcbd88ab's three, Recovery's two — and an operator holding nothing. */
const custody: ConsoleCustody = {
  operators: [
    {
      tenantId: "c0de0000-0001-4000-8000-000000000001",
      name: "Halford Demo Ltd",
      slug: "halford-demo",
      issuers: [
        { entity: "Walkthrough Holdings Ltd", accountKey: KEY("28"), label: "issuer/de5cf1a7-0001", registeredAt: at("2026-10-02T20:19:20.000Z") },
        { entity: "Riverside Developments Ltd", accountKey: KEY("a8"), label: "issuer/de5cf1a7-0002", registeredAt: at("2026-11-02T15:35:07.000Z") },
      ],
      investors: [{ participation: "de5cf1a7-0000-4000-8000-000000000002", accountKey: KEY("93"), label: "investor/de5cf1a7-0002", registeredAt: at("2026-10-02T21:08:08.000Z") }],
      platformSeats: [seat("Walkthrough Ordinaries", 40), seat("Riverside Loan Notes", 41)],
    },
    {
      tenantId: "c0de0000-0001-4000-8000-000000000002",
      name: "walkthrough-dcbd88ab",
      slug: "walkthrough-dcbd88ab",
      issuers: [{ entity: "Walkthrough Holdings DCBD88AB Ltd", accountKey: KEY("89"), label: "issuer/071d3e6d-0000-4000-8000-000000000f78", registeredAt: null }],
      investors: [{ participation: "5a02ce19-0000-4000-8000-000000000001", accountKey: KEY("de"), label: "investor/5a02ce19", registeredAt: at("2026-09-10T15:53:07.000Z") }],
      platformSeats: [seat("Walkthrough Ordinaries DCBD88AB", 38)],
    },
    { tenantId: "c0de0000-0001-4000-8000-000000000003", name: "ABC Fintech Ltd", slug: "abc-fintech", issuers: [], investors: [], platformSeats: [] },
  ],
};
const DEFAULT = custodyStateOf({});
const spoken = (spans: readonly { text: string }[]) => spans.map((span) => span.text).join("");

describe("console chore 1, stop 5 — custody as one register", () => {
  it("the read flattened: one row per thing the platform holds a key for; an operator that holds nothing is no row", () => {
    const rows = custodyRows(custody, CUSTODY_WORDS.tier0Label);
    expect(rows).toHaveLength(8);
    expect(rows.some((row) => row.operator.slug === "abc-fintech")).toBe(false);
    expect(new Set(rows.filter((row) => row.kind === "seat").map((row) => row.label))).toEqual(new Set([CUSTODY_WORDS.tier0Label]));
  });

  it("the sentence in plain English (addendum 4, C), counted from the rows: the keys to how many accounts, registered on the chain, not registered amber — its lead; the assets it sits on; the operators that hold anything on chain", () => {
    const view = custodyView(custody, DEFAULT);
    expect(spoken(view.sentence.lead)).toBe("The platform holds the keys to 5 accounts — 4 registered on the chain, 1 not registered.");
    expect(view.sentence.rest).toBe("It also sits on 3 assets as their mediator and auditor. 2 of the 3 operators hold anything on chain.");
    expect(view.sentence.lead.find((span) => span.text === "1 not registered")?.tone).toBe("amber");
    const none = custodyView({ operators: [{ ...custody.operators[2]! }] }, DEFAULT);
    expect(spoken(none.sentence.lead)).toBe("The platform holds the keys to no account yet.");
    expect(none.sentence.rest).toBe("It also sits on no assets as their mediator and auditor. 0 of the 1 operator hold anything on chain.");
    expect(none.table).toEqual({ empty: "Nothing held yet." });
    expect(custodyView({ operators: [] }, DEFAULT).table).toEqual({ empty: "No operators." });
  });

  it("THE ONE ORDER (P4): not registered first; the registered accounts newest first; the platform's seat by chain id, highest first", () => {
    const listing = custodyListing(custodyRows(custody, CUSTODY_WORDS.tier0Label), DEFAULT);
    expect(listing.map((row) => `${row.kind} ${row.holder}${row.chainId === null ? "" : ` #${row.chainId}`}`)).toEqual([
      "issuer Walkthrough Holdings DCBD88AB Ltd",
      "issuer Riverside Developments Ltd",
      "investor de5cf1a7-0000-4000-8000-000000000002",
      "issuer Walkthrough Holdings Ltd",
      "investor 5a02ce19-0000-4000-8000-000000000001",
      "seat Riverside Loan Notes #41",
      "seat Walkthrough Ordinaries #40",
      "seat Walkthrough Ordinaries DCBD88AB #38",
    ]);
  });

  it("the five filters, counted over the whole register — a search does not move them — each a link keeping the search; the search by operator, holder or key", () => {
    const rows = custodyRows(custody, CUSTODY_WORDS.tier0Label);
    expect(custodyCounts(rows)).toEqual({ all: 8, "not-registered": 1, issuers: 3, investors: 2, seats: 3 });
    const view = custodyView(custody, custodyStateOf({ q: "riverside" }));
    expect(view.filters.map((filter) => `${filter.text} ${filter.count}`)).toEqual(["all 8", "not registered 1", "issuer accounts 3", "investor accounts 2", "the platform's seat 3"]);
    expect(view.filters[2]?.href).toBe("/console/custody?q=riverside&show=issuers");
    const search = (q: string) => custodyListing(rows, { q, show: "all" }).map((row) => row.holder);
    expect(search("RIVERSIDE")).toEqual(["Riverside Developments Ltd", "Riverside Loan Notes"]);
    expect(search("dcbd88ab")).toHaveLength(3);
    expect(search(KEY("93").slice(0, 12))).toEqual(["de5cf1a7-0000-4000-8000-000000000002"]);
    expect(search("issuer/071d")).toEqual(["Walkthrough Holdings DCBD88AB Ltd"]);
    expect(custodyListing(rows, { q: "", show: "not-registered" }).map((row) => row.holder)).toEqual(["Walkthrough Holdings DCBD88AB Ltd"]);
    expect(custodyView(custody, custodyStateOf({ q: "nobody" })).table).toEqual({ empty: 'nothing matches "nobody"' });
  });

  it("each cell: the operator its page in the console; the kind in words; the holder — the participation over *known only by key*, the asset with its chain id; the key short over its label; registered a date over a time, *not registered* amber, the seat its roles", () => {
    const view = custodyView(custody, DEFAULT);
    const rows = "rows" in view.table ? view.table.rows : [];
    expect(rows[0]).toMatchObject({
      operator: { text: "walkthrough-dcbd88ab", href: "/console/operators/walkthrough-dcbd88ab" },
      kind: "issuer account",
      holder: { lines: ["Walkthrough Holdings DCBD88AB Ltd"], beneath: [] },
      account: { key: { text: `0x${"89".repeat(4)}…${"89".repeat(3)}`, title: KEY("89") }, label: { text: "issuer/071d3e6d…0f78", title: "issuer/071d3e6d-0000-4000-8000-000000000f78" } },
      registered: { amber: "not registered" },
    });
    expect(rows[1]?.registered).toEqual({ clock: { lines: ["2 Nov 2026", "15:35:07 UTC"], beneath: [], oneLine: true } });
    expect(rows[2]?.holder).toEqual({ lines: ["participation de5cf1a7…"], beneath: ["known only by key"] });
    expect(rows[5]).toMatchObject({ kind: "the platform's seat", holder: { lines: ["Riverside Loan Notes · #41"], beneath: [] }, registered: { text: "mediator and auditor" } });
    expect(rows[5]?.account.label, "the Tier-0 label whole — only a long id is cut").toEqual({ text: CUSTODY_WORDS.tier0Label, title: CUSTODY_WORDS.tier0Label });
    // The key line: the label and the seat's own key beside it.
    expect(view.tier0).toEqual({ line: "The platform's own key:", label: CUSTODY_WORDS.tier0Label, key: { text: `0x${"14".repeat(4)}…${"14".repeat(3)}`, title: SEAT } });
    expect(view.note).toEqual({ lead: CUSTODY_WORDS.seed, rest: CUSTODY_WORDS.keyOf });
  });

  it("twenty-five a page, the choice offered, the address keeping the search and the filter", () => {
    const many: ConsoleCustody = {
      operators: [{ ...custody.operators[0]!, investors: Array.from({ length: 30 }, (_, i) => ({ participation: `p-${i}`, accountKey: KEY(String(i % 10).repeat(2)), label: `investor/${i}`, registeredAt: null })) }],
    };
    const view = custodyView(many, custodyStateOf({ show: "investors", page: "2" }));
    expect(view.cut?.line).toBe("rows 26–30 of 30");
    expect(view.cut?.earlier).toBe("/console/custody?show=investors");
    expect(view.cut?.sizes[1]).toEqual({ text: "50", href: "/console/custody?show=investors&size=50" });
    expect(custodyHref({})).toBe("/console/custody");
  });
});

describe("R1c, stop 2 — the tier-0 label is the gateway's own (rule 15)", () => {
  it("keys.rs names `platform/tier0-mediator-auditor` as the Tier-0 label, and the console says the same", () => {
    const source = readFileSync(KEYS_RS, "utf8");
    const labels = [...source.matchAll(/"(platform\/[a-z0-9-]+)"/g)].map((match) => match[1]);
    expect(labels.length, "keys.rs names a platform label").toBeGreaterThan(0);
    expect(new Set(labels), "keys.rs's platform labels, every one of them").toEqual(new Set([CUSTODY_WORDS.tier0Label]));
  });
});
