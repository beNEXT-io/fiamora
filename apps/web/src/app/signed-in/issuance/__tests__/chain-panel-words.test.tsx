import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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

/**
 * §6a — THE ROOT-AGE CLOCK SAYS WHEN IT IS TRUE.
 *
 * `account_root_age_seconds` is computed by the gateway AT OBSERVATION TIME and
 * stored; the panel rendered it as `Ns of Ws` beside a heartbeat whose age it
 * computed from `Date.now()`. Two clocks on one row, one of them frozen at the
 * last heartbeat, and nothing said which was which. A root that was 30s inside
 * its window when the worker last reported could be an hour past it by the time
 * an operator read the page — and the page would still say "inside".
 *
 * The fix advances the stored age by the time since the heartbeat (both facts
 * are on the same `observed` row), judges expiry on THAT, and shows both numbers
 * so a reader can see the arithmetic. Faked clock, so the arithmetic is exact
 * rather than "about 90s".
 */
describe("the panel's root-age clock says when it is true (§6a)", () => {
  const HEARTBEAT = new Date("2026-09-08T12:00:00Z");
  const NOW = new Date("2026-09-08T12:01:30Z"); // 90s after the heartbeat
  const ACCOUNT_WINDOW = 48 * 3600;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function observed(accountRootAgeSeconds: number | null): ChainPanelView {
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
          runtimeSpecVersion: 7000000,
          dartRev: "abcdef1234567890",
          lastSyncedBlock: 100n,
          rootMatches: true,
          accountRootAgeSeconds,
          assetRootAgeSeconds: null,
          heartbeatAt: HEARTBEAT,
          vendoredSpecVersion: 7000000,
          versionPairAt: null,
          versionPairBy: null,
        },
      },
    };
  }

  const render = (age: number | null) =>
    renderToStaticMarkup(<ChainPanel panel={observed(age)} />);

  it("advances the stored age by the time since the heartbeat, and shows both numbers", () => {
    const html = render(600);
    // 600s when the worker last looked, 90s ago: 690s now.
    expect(html).toContain(`690s of ${ACCOUNT_WINDOW}s`);
    expect(html).toContain("600s at the last heartbeat, 90s ago");
    // THE STALE NUMBER IS NEVER SHOWN AS IF IT WERE NOW. This is the pair that
    // diverges (rule 20): with the adjustment dropped, the page reads
    // "600s of 172800s" — plausible, and wrong by exactly the heartbeat's age.
    expect(html).not.toContain(`600s of ${ACCOUNT_WINDOW}s`);
    // And the heartbeat beside it agrees about how long ago that was.
    expect(html).toContain("alive — last seen 90s ago");
  });

  it("judges expiry on the age as of now, not as of the heartbeat", () => {
    // 30s inside the window when observed; 60s past it by the time it renders.
    const html = render(ACCOUNT_WINDOW - 30);
    expect(html).toContain("EXPIRED");
    expect(html).toContain(`${ACCOUNT_WINDOW + 60}s — EXPIRED`);
  });

  it("still says not recorded when the service reported no age", () => {
    const html = render(null);
    expect(html).toContain("Account root age");
    expect(html).not.toContain("at the last heartbeat");
  });

  /**
   * R-9 (chain chore 1), decoy (e)'s panel half — A STALE PULSE SAYS ONLY WHAT
   * IT KNOWS. The heartbeat now beats on its own clock, so a stale one means no
   * pulse from the worker at all — not that the worker is "not draining",
   * which is an inference the panel cannot make and was wrong whenever a long
   * lap starved the old lap-top pulse. The threshold stays 120 s.
   */
  it("says STALE, and that no pulse has come, past 120s — never that the worker is not draining", () => {
    vi.setSystemTime(new Date(HEARTBEAT.getTime() + 200_000));
    const html = render(600);
    expect(html).toContain(
      "STALE — last seen 200s ago. No pulse from the worker — is `chain-gateway serve` running?",
    );
    expect(html).not.toContain("not draining");
  });
});

/**
 * PR 10, 3(b) — THE SUPERSEDED COUNT, IN WORDS. A corrected evidence row is a
 * second row; the panel shows the latest per step and says `1 earlier row
 * superseded` beside it, so a reader knows the row replaced one rather than
 * wondering where the burst's other line went.
 */
describe("the burst's evidence names the rows a correction superseded", () => {
  // THE PAIR THAT DIVERGES MOST (rule 20): the act's first observation is
  // Sitting Seven's 10 September; the correction's, the 18th (record 0.9 and
  // 6.10). A line that led with the wrong clock reads as created on the 18th.
  const FIRST_OBSERVED = new Date("2026-09-10T14:05:06.686Z");
  const CORRECTED = new Date("2026-09-18T20:14:21.351Z");

  function withEvidence(superseded: number, firstObservedAt: Date = FIRST_OBSERVED): ChainPanelView {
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
      evidence: [
        {
          step: "mint_asset",
          extrinsicHash: `0x${"9e".repeat(32)}`,
          blockNumber: 25833460n,
          blockHash: `0x${"b1".repeat(32)}`,
          events: "ConfidentialAssets(AssetMinted",
          firstObservedAt,
          observedAt: CORRECTED,
          superseded,
        },
      ],
      settlements: [],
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
  const render = (superseded: number) =>
    renderToStaticMarkup(<ChainPanel panel={withEvidence(superseded)} />);

  it("says how many earlier rows the shown one supersedes", () => {
    expect(render(1)).toContain("1 earlier row superseded");
    expect(render(2)).toContain("2 earlier rows superseded");
  });

  it("says nothing when the row superseded none", () => {
    expect(render(0)).not.toContain("superseded");
  });

  /** PR 10, 3(c) — the link BY NUMBER, the stored hash beside it. */
  it("links the block by number and shows the stored hash beside it", () => {
    const html = render(0);
    expect(html).toContain('href="https://polymesh-testnet.subscan.io/block/25833460"');
    expect(html).toContain("0xb1b1b1b1…b1b1b1");
    expect(html).not.toContain(`/block/0x${"b1".repeat(32)}`);
  });

  /**
   * PR 11, item 9(a) — THE LINE LEADS WITH THE ACT'S FIRST OBSERVATION.
   * Sitting Seven's 6.10: after a correction the line led with the
   * correction's `observed_at` (18 Sep), so asset 38 read as created on the
   * 18th rather than the 10th. `chain_evidence` holds no block time (shape A,
   * R3), so the line says what the table holds — `first observed`, the
   * earliest row of the step, then `corrected <the latest's observation>`
   * only when a row was superseded — and never claims a block time.
   */
  describe("the line leads with the act's first observation, the correction second (9(a))", () => {
    it("says first observed, then corrected, when a row was superseded", () => {
      const html = render(1);
      expect(html).toContain(
        "block 25833460 · first observed 2026-09-10T14:05:06Z · corrected 2026-09-18T20:14:21Z",
      );
    });

    it("says first observed alone when nothing was superseded — the two clocks are one", () => {
      const html = renderToStaticMarkup(<ChainPanel panel={withEvidence(0, CORRECTED)} />);
      expect(html).toContain("block 25833460 · first observed 2026-09-18T20:14:21Z");
      expect(html).not.toContain("corrected");
    });

    it("never leads with the correction's clock, and never says block time", () => {
      const html = render(1);
      expect(html, "the 18th must not follow the block number").not.toMatch(/block 25833460 · 2026-09-18/);
      expect(html).not.toContain("block time");
    });
  });
});
