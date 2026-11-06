/**
 * SPEC-0005 R1c, STOP 2 — CUSTODY'S VIEW AND ITS ONE LABEL. No database: the
 * rows are the console's own shape, built here.
 *
 *   The view: each account section counted from its own rows — registered
 *   and not — a key short with the whole as its title, *not registered*
 *   muted, seat 0's roles in words, every section's empty sentence.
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
import { custodyView } from "../_components/views";
import { CUSTODY_WORDS } from "../_components/words";

const here = path.dirname(fileURLToPath(import.meta.url));
const KEYS_RS = path.resolve(here, "..", "..", "..", "..", "..", "..", "services", "chain", "gateway", "src", "keys.rs");

const KEY = (byte: string) => `0x${byte.repeat(32)}`;
const at = (iso: string) => new Date(iso);

const custody: ConsoleCustody = {
  operators: [
    {
      tenantId: "c0de0000-0001-4000-8000-000000000001",
      name: "Halford Demo Ltd",
      slug: "halford-demo",
      issuers: [
        { entity: "Riverside Developments Ltd", accountKey: KEY("ab"), label: "issuer/e1", registeredAt: at("2026-11-01T16:13:00.000Z") },
        { entity: null, accountKey: KEY("cd"), label: "issuer/e2", registeredAt: null },
      ],
      investors: [{ accountKey: KEY("ef"), label: "investor/p1", registeredAt: null }],
      platformSeats: [{ asset: "Riverside Loan Notes", onChainAssetId: 41, isMediator: true, isAuditor: true, encryptionKey: KEY("12") }],
    },
    { tenantId: "c0de0000-0001-4000-8000-000000000002", name: "ABC Fintech Ltd", slug: "abc-fintech", issuers: [], investors: [], platformSeats: [] },
  ],
};

describe("R1c, stop 2 — custody's view", () => {
  const view = custodyView(custody);
  const operators = "empty" in view.operators ? [] : view.operators;

  it("the tier-0 label and the one sentence, above it all", () => {
    expect(view.tier0).toEqual({ line: "The platform's key:", label: "platform/tier0-mediator-auditor" });
    expect(view.sentence).toBe(CUSTODY_WORDS.sentence);
  });

  it("an operator's issuer accounts counted from their rows, a key short with the whole as its title, the chain's clock or *not registered* muted, an unnamed entity a dash", () => {
    const halford = operators[0]!;
    expect(halford.href).toBe("/console/operators/halford-demo");
    expect("count" in halford.issuers && halford.issuers.count).toBe("1 registered · 1 not registered");
    expect("rows" in halford.issuers && halford.issuers.rows).toEqual([
      {
        key: "issuer/e1",
        entity: "Riverside Developments Ltd",
        account: { text: `0x${"ab".repeat(4)}…${"ab".repeat(3)}`, title: KEY("ab") },
        label: "issuer/e1",
        registered: { text: "1 Nov 2026, 16:13:00 UTC" },
      },
      { key: "issuer/e2", entity: "—", account: { text: `0x${"cd".repeat(4)}…${"cd".repeat(3)}`, title: KEY("cd") }, label: "issuer/e2", registered: { muted: "not registered" } },
    ]);
    expect("count" in halford.investors && halford.investors.count).toBe("0 registered · 1 not registered");
  });

  it("the platform's seat 0: the asset by name, its chain id, its roles in words, its key short", () => {
    expect("rows" in operators[0]!.seats && operators[0]!.seats.rows).toEqual([
      { key: `${KEY("12")}:0`, asset: "Riverside Loan Notes", chainId: "#41", roles: "mediator and auditor", seatKey: { text: `0x${"12".repeat(4)}…${"12".repeat(3)}`, title: KEY("12") } },
    ]);
  });

  it("an operator with nothing: each section its one sentence; no operator at all, the page's", () => {
    const abc = operators[1]!;
    expect([abc.issuers, abc.investors, abc.seats]).toEqual([{ empty: "No issuer accounts." }, { empty: "No investor accounts." }, { empty: "No asset under the platform's seat." }]);
    expect(custodyView({ operators: [] }).operators).toEqual({ empty: "No operators." });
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
