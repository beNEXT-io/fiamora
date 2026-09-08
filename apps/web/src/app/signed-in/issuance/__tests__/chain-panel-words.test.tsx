import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ChainPanelView } from "@/modules/chain";
import { ChainPanel } from "../_components/chain-panel";

/**
 * R48 — THE CHAIN'S STATE BESIDE **OUR** SETTLEMENT'S WORD.
 *
 * Commit 15 put the byte and the cleared mark on the INGESTED section, which is
 * strangers' settlements. Founder decision 1, P40 and the plan's §5 checkpoint
 * are about ours: the operator window gains its quiet mark when 03 lands after
 * the claim, and this section showed `domainState` alone.
 *
 * The investor half is asserted elsewhere, as a NEGATIVE — the byte must never
 * reach `/m/[slug]/invest`.
 */
describe("the chain panel shows the chain's state beside ours", () => {
  function panel(domainState: string, chainStatus: number | null): ChainPanelView {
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
      settlements: [
        {
          id: "5e771e00-0001-4000-8000-000000000001",
          orderId: "07de7000-0001-4000-8000-000000000001",
          domainState: domainState as never,
          settlementRef: "0xabc",
          createdAt: new Date("2026-09-08T00:00:00Z"),
          chainStatus,
        },
      ],
      issuerKeys: null,
      seats: [],
      maxSeats: 4,
      health: {
        queued: 0,
        failed: 0,
        oldestQueuedAgeSeconds: null,
        observed: null,
      } as unknown as ChainPanelView["health"],
    };
  }

  const render = (state: string, status: number | null) =>
    renderToStaticMarkup(<ChainPanel panel={panel(state, status)} />);

  it("names each of the chain's four states beside our own word", () => {
    expect(render("pending", 0)).toContain("chain: pending");
    expect(render("pending", 1)).toContain("chain: executed");
    expect(render("rejected", 2)).toContain("chain: rejected");
    expect(render("settled", 3)).toContain("chain: finalized");
  });

  /**
   * THE PAIR THAT DIVERGES MOST (rule 20). `settled` + `03` is the founder
   * checkpoint's own moment: the record says settled BECAUSE of the claim, and
   * the chain says finalized because of the counter update. Both words present
   * at once is the whole point — one replacing the other would hide exactly the
   * divergence the panel exists to show.
   */
  it("shows OUR word and the chain's together, never one instead of the other", () => {
    const html = render("settled", 3);
    expect(html).toContain("settled");
    expect(html).toContain("chain: finalized");
    expect(html).toContain("cleared");
  });

  it("marks only a settlement the chain has cleared", () => {
    for (const notDone of [0, 1, 2]) {
      expect(render("pending", notDone), `status ${notDone}`).not.toContain("· cleared");
    }
  });

  it("says nothing about the chain before it has published a status", () => {
    const html = render("pending", null);
    expect(html).toContain("pending");
    expect(html).not.toContain("chain:");
    expect(html).not.toContain("cleared");
  });
});
