import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ChainPanelView, ServiceObservation } from "@/modules/chain";
import { EvidenceKeys } from "../_components/evidence-cards";
import { evidenceView } from "../_components/words";

/**
 * PR 9b, the architect's §3 — THE VERSION PAIR UNDER A HAND DRIVE.
 *
 * Sitting Five read `Version pair not recorded — the service has not reported
 * one yet` for the whole sitting, and then the testnet upgraded under it: the
 * pair was written by `serve`'s heartbeat and by `drain-once` under a `-once`
 * instance the panel filters out, so a runtime boundary was invisible on the
 * operator's surface exactly when the pipeline was hand-cranked. Now every
 * node-dialling command writes the pair on boot — the node's spec, the
 * VENDORED spec, the dart rev, the command's name and the pair's own clock —
 * before the P29 refusal decides, and the panel renders all of it: equal specs
 * are the pair, unequal specs are a MISMATCH in words.
 *
 * DESK CHORE 7 (§3.2; addendum 1, A5, §C): the evidence page's keys card
 * says it now — the *version pair* row, the panel's words byte for byte, and
 * a MISMATCH in amber, since P29 refuses on it and a person is needed.
 *
 * Rendered statically, no database: the words are the property.
 */
describe("the evidence page renders the version pair with its vendored half", () => {
  const AT = new Date("2026-09-11T20:20:00Z");
  const NOW = new Date("2026-09-11T20:25:00Z");

  function panel(observed: Partial<ServiceObservation>): ChainPanelView {
    return {
      identity: {
        id: "c1a10000-0001-4000-8000-000000000001",
        code: "ZZPANEL001",
        onChainAssetId: 4242,
        supply: 1000n,
        decimals: 0,
        chainTotalSupply: 1000n,
        maxSeats: 4,
        burstState: "complete",
        completedAt: null,
      },
      domainSupply: 1000n,
      chainReportedSupply: 1000n,
      evidence: [],
      settlements: [],
      issuerKeys: null,
      seats: [],
      maxSeats: 4,
      health: {
        queued: 0,
        failed: 0,
        oldestQueuedAgeSeconds: null,
        observed: {
          runtimeSpecVersion: 8001010,
          dartRev: "bbfb31e3b1edacb860ba87d5862437b67aac391a",
          lastSyncedBlock: null,
          rootMatches: null,
          accountRootAgeSeconds: null,
          assetRootAgeSeconds: null,
          heartbeatAt: new Date(0),
          vendoredSpecVersion: 8001010,
          versionPairAt: AT,
          versionPairBy: "watch-once",
          watchHaltedAt: null,
          watchHaltBlock: null,
          watchHaltText: null,
          ...observed,
        },
      },
    };
  }

  const render = (observed: Partial<ServiceObservation>) => renderToStaticMarkup(<EvidenceKeys rows={evidenceView(panel(observed), NOW).keys} />);

  /** A row of the keys card: its value as a reader reads it, and its markup for its tone. */
  function row(html: string, key: string): { value: string; markup: string } {
    for (const m of html.matchAll(/<dt\b[^>]*>([\s\S]*?)<\/dt>\s*<dd\b[^>]*>([\s\S]*?)<\/dd>/g)) {
      const read = (s: string) => s.replace(/<[^>]+>/g, " ").replaceAll("&#x27;", "'").replaceAll("&amp;", "&").replace(/\s+/g, " ").trim();
      if (read(m[1] ?? "") === key) return { value: read(m[2] ?? ""), markup: m[2] ?? "" };
    }
    throw new Error(`no ${key} row`);
  }

  it("shows the pair — the chain's half, the gateway's, the dart protocol and the pair's own clock — in the founder's words; its author no longer shown (R1b, stop 1)", () => {
    const html = render({});
    expect(row(html, "version pair").value).toBe("chain: 8001010 · gateway: 8001010 · dart protocol bbfb31e3 · at 11 Sep 2026, 20:20:00 UTC");
    expect(html).not.toContain("MISMATCH");
    expect(html).not.toContain("watch-once");
  });

  it("reads a mismatch in words — the boundary a hand drive could not see — the sentence amber, the protocol and its clock on a line beneath", () => {
    const pair = row(render({ vendoredSpecVersion: 8001000, versionPairBy: "emit-signer-json" }), "version pair");
    // THE PAIR THAT DIVERGES MOST (rule 20): the two specs differ, and the row
    // says so in a word an operator cannot read past.
    expect(pair.value).toBe(
      "chain: 8001010 · gateway: 8001000 — MISMATCH: gateway halted. Contact technical support. dart protocol bbfb31e3 · at 11 Sep 2026, 20:20:00 UTC",
    );
    // The sentence alone in amber — the halves before it plain.
    expect(pair.markup).toMatch(/<span class="text-amber-800">MISMATCH: gateway halted\. Contact technical support\.<\/span>/);
    expect(pair.markup).not.toMatch(/<span class="text-amber-800">chain:/);
  });

  it("still renders a pair written before the vendored half existed — `gateway: not recorded`, no MISMATCH, no clock", () => {
    const html = render({ vendoredSpecVersion: null, versionPairAt: null, versionPairBy: null });
    expect(row(html, "version pair").value).toBe("chain: 8001010 · gateway: not recorded · dart protocol bbfb31e3");
    expect(html).not.toContain("MISMATCH");
  });

  it("reads the pair's epoch heartbeat as never — the absent row's own sentence", () => {
    // The pair a hand command wrote sits on a row whose heartbeat is the epoch
    // (`to_timestamp(0)`, the pair writer's insert value). The fact is the same
    // as an absent row's — no worker has ever reported — so the words are the
    // same (PR 10, item 10). `STALE — last seen 1789…s ago` counted seconds
    // since 1970 and read as a worker that had stopped, which no worker had.
    const html = render({});
    expect(row(html, "worker heartbeat").value).toBe("not recorded — no worker has ever reported — is `chain-gateway serve` running?");
    expect(html).not.toContain("STALE");
    expect(html).not.toContain("alive — last seen");
  });
});
