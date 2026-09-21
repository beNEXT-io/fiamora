import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ChainPanelView, ServiceObservation } from "@/modules/chain";
import { ChainPanel } from "../_components/chain-panel";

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
 * Rendered statically, no database: the words are the property.
 */
describe("the chain panel renders the version pair with its vendored half", () => {
  const AT = new Date("2026-09-11T20:20:00Z");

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
      } as ChainPanelView["identity"],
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
          ...observed,
        },
      },
    };
  }

  const render = (observed: Partial<ServiceObservation>) =>
    renderToStaticMarkup(<ChainPanel panel={panel(observed)} />);

  it("shows the pair, the vendored spec, the writer and the pair's own clock", () => {
    const html = render({});
    expect(html).toContain("spec 8001010 · vendored 8001010 · dart bbfb31e3 — by watch-once at 2026-09-11T20:20:00Z");
    expect(html).not.toContain("MISMATCH");
  });

  it("reads a mismatch in words — the boundary a hand drive could not see", () => {
    const html = render({ vendoredSpecVersion: 8001000, versionPairBy: "emit-signer-json" });
    // THE PAIR THAT DIVERGES MOST (rule 20): the two specs differ, and the line
    // says so in a word an operator cannot read past.
    expect(html).toContain("MISMATCH: spec 8001010 · vendored 8001000 · dart bbfb31e3 — by emit-signer-json at 2026-09-11T20:20:00Z");
  });

  it("still renders a pair written before the vendored half existed", () => {
    const html = render({ vendoredSpecVersion: null, versionPairAt: null, versionPairBy: null });
    expect(html).toContain("spec 8001010 · vendored (not recorded) · dart bbfb31e3");
    expect(html).not.toContain("MISMATCH");
  });

  it("reads the pair's epoch heartbeat as never — the absent row's own sentence", () => {
    // The pair a hand command wrote sits on a row whose heartbeat is the epoch
    // (`to_timestamp(0)`, the pair writer's insert value). The fact is the same
    // as an absent row's — no worker has ever reported — so the words are the
    // same (PR 10, item 10). `STALE — last seen 1789…s ago` counted seconds
    // since 1970 and read as a worker that had stopped, which no worker had.
    const html = render({});
    expect(html).toContain("no worker has ever reported — is `chain-gateway serve` running?");
    expect(html).not.toContain("STALE");
    expect(html).not.toContain("alive — last seen");
  });
});
