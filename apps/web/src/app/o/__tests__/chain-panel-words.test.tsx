import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ChainPanelView } from "@/modules/chain";
import { tableOf } from "@/test/markup";
import { EvidenceBurst, EvidenceKeys, EvidenceSettlements } from "../_components/evidence-cards";
import { evidenceView } from "../_components/words";

/**
 * THE PANEL'S WORDS, RE-HOMED ON THE EVIDENCE PAGE (SPEC-0005 desk chore 7,
 * §3.2, §4.3; the order §0.2; addendum 1, §B). The chain panel left the
 * Overview for the On chain card, and everything it said went one step away to
 * the evidence page's three cards — `EvidenceBurst`, `EvidenceKeys`,
 * `EvidenceSettlements` — drawn from the words `evidenceView` finishes on the
 * server (rule 19). Every case below is the panel's, kept; each drives the
 * view and the card without the page's gate, as it drove the panel. What
 * changed is said at the case: a selector (a table cell, a record row), and
 * three words the brief itself re-words — the Chain column drops its *chain:*
 * label (the column says it), the block number goes through `num`, and the
 * block's one line becomes the table's cells.
 *
 * Rendered statically with a fixed clock, no database: the words are the property.
 */

/** A row of a record card: its key and its value, as a reader reads them — and the value's own markup, for its tone. */
function recordRow(html: string, key: string): { value: string; markup: string } | null {
  for (const m of html.matchAll(/<dt\b[^>]*>([\s\S]*?)<\/dt>\s*<dd\b[^>]*>([\s\S]*?)<\/dd>/g)) {
    if (text(m[1] ?? "") === key) return { value: text(m[2] ?? ""), markup: m[2] ?? "" };
  }
  return null;
}

/** Text as a reader sees it: tags away, React's entities decoded. */
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replaceAll("&#x27;", "'")
    .replaceAll("&quot;", '"')
    .replaceAll("&amp;", "&")
    .replace(/\s+/g, " ")
    .trim();

/** The one amber tone the desk draws (rule 5): a marked line. */
const AMBER = "text-amber-800";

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
 *
 * DESK CHORE 7: the evidence page's Settlements card, a table — the Status
 * column the stored word in its pill, the Chain column the chain's word
 * without its *chain:* label.
 */
describe("the evidence page shows the chain's state beside ours", () => {
  const NOW = new Date("2026-09-08T12:00:00Z");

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
        completedAt: null,
      },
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
      },
    };
  }

  /** The Settlements card's one row: Status · Chain · Order · Reference. */
  const row = (state: string, status: number | null) => {
    const html = renderToStaticMarkup(<EvidenceSettlements rows={evidenceView(panel(state, status), NOW).settlements} />);
    const table = tableOf(html);
    expect(table, "the Settlements card's table").not.toBeNull();
    const [only] = (table as NonNullable<typeof table>).rows;
    const [ours, chain] = only?.cells ?? [];
    return { ours, chain, html };
  };

  it("names each of the chain's four states beside our own word", () => {
    // THE CHAIN COLUMN SAYS *chain*, so its cell does not (the brief §3.2): `chain: pending` → `pending`.
    expect(row("pending", 0).chain).toBe("pending");
    expect(row("pending", 1).chain).toBe("executed");
    expect(row("rejected", 2).chain).toBe("rejected");
    expect(row("settled", 3).chain).toBe("finalized · cleared");
  });

  /**
   * THE PAIR THAT DIVERGES MOST (rule 20). `settled` + `03` is the founder
   * checkpoint's own moment: the record says settled BECAUSE of the claim, and
   * the chain says finalized because of the counter update. Both words present
   * at once is the whole point — one replacing the other would hide exactly the
   * divergence the panel exists to show.
   */
  it("shows OUR word and the chain's together, never one instead of the other", () => {
    const { ours, chain, html } = row("settled", 3);
    expect(ours).toBe("settled");
    expect(chain).toBe("finalized · cleared");
    // OURS IN ITS PILL: the stored word, the vocabulary's.
    expect(html).toContain(">settled</span>");
  });

  it("marks only a settlement the chain has cleared", () => {
    for (const notDone of [0, 1, 2]) {
      expect(row("pending", notDone).chain, `status ${notDone}`).not.toContain("cleared");
    }
  });

  it("says nothing about the chain before it has published a status", () => {
    const { ours, chain, html } = row("pending", null);
    expect(ours).toBe("pending");
    // THE EMPTY CELL IS THE WITNESS (rule 20): with the *chain:* label gone from the column's cells, its absence
    // could no longer prove the silence — every row lacks it.
    expect(chain).toBe("");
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
 * so a reader can see the arithmetic. The clock is handed in — `now` — so the
 * arithmetic is exact rather than "about 90s".
 *
 * DESK CHORE 7: the evidence page's keys card, a record — the panel's words
 * under their keys, byte for byte (addendum 1, A5); EXPIRED and STALE in amber.
 */
describe("the evidence page's root-age clock says when it is true (§6a)", () => {
  const HEARTBEAT = new Date("2026-09-08T12:00:00Z");
  const NOW = new Date("2026-09-08T12:01:30Z"); // 90s after the heartbeat
  const ACCOUNT_WINDOW = 48 * 3600;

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
          watchHaltedAt: null,
          watchHaltBlock: null,
          watchHaltText: null,
        },
      },
    };
  }

  const render = (age: number | null, now: Date = NOW) =>
    renderToStaticMarkup(<EvidenceKeys rows={evidenceView(observed(age), now).keys} />);

  it("advances the stored age by the time since the heartbeat, and shows both numbers", () => {
    const html = render(600);
    // R1b (stop 1): the row is *accounts register age*, its durations exact.
    const account = recordRow(html, "accounts register age");
    // 600s when the worker last looked, 90s ago: 690s now.
    expect(account?.value).toBe("11 min 30 s of 48 h (10 min at the last heartbeat, 1 min 30 s ago)");
    // THE STALE NUMBER IS NEVER SHOWN AS IF IT WERE NOW. This is the pair that
    // diverges (rule 20): with the adjustment dropped, the page reads
    // "10 min of 48 h" — plausible, and wrong by exactly the heartbeat's age.
    expect(html).not.toContain("10 min of 48 h");
    // And the heartbeat beside it agrees about how long ago that was.
    expect(recordRow(html, "worker heartbeat")?.value).toBe("alive — last seen 1 min 30 s ago");
  });

  it("judges expiry on the age as of now, not as of the heartbeat — and marks it in amber", () => {
    // 30s inside the window when observed; 60s past it by the time it renders.
    const account = recordRow(render(ACCOUNT_WINDOW - 30), "accounts register age");
    expect(account?.value).toContain("EXPIRED");
    expect(account?.value).toContain("48 h 1 min — EXPIRED, past its 48 h window");
    expect(account?.markup).toContain(AMBER);
  });

  it("still says not recorded when the service reported no age", () => {
    const html = render(null);
    expect(recordRow(html, "accounts register age")?.value).toBe("not recorded — not reported");
    expect(html).not.toContain("at the last heartbeat");
  });

  /**
   * R-9 (chain chore 1), decoy (e)'s panel half — A STALE PULSE SAYS ONLY WHAT
   * IT KNOWS. The heartbeat now beats on its own clock, so a stale one means no
   * pulse from the worker at all — not that the worker is "not draining",
   * which is an inference the panel cannot make and was wrong whenever a long
   * lap starved the old lap-top pulse. The threshold stays 120 s.
   */
  it("says that no pulse has come past 120s, and for how long — never that the worker is not draining — in amber (R1b: the founder's sentence)", () => {
    const html = render(600, new Date(HEARTBEAT.getTime() + 200_000));
    const heartbeat = recordRow(html, "worker heartbeat");
    expect(heartbeat?.value).toBe("no pulse for 3 min 20 s — is chain-gateway serve running?");
    expect(heartbeat?.markup).toContain(AMBER);
    expect(html).not.toContain("not draining");
  });
});

/**
 * PR 10, 3(b) — THE SUPERSEDED COUNT, IN WORDS. A corrected evidence row is a
 * second row; the panel shows the latest per step and says `1 earlier row
 * superseded` beside it, so a reader knows the row replaced one rather than
 * wondering where the burst's other line went.
 *
 * DESK CHORE 7: the evidence page's burst card, a table — Step · Block · First
 * observed · Extrinsic · subscan; the block number through `num` with the
 * stored hash beneath it, the correction beneath the first observation.
 */
describe("the burst's evidence names the rows a correction superseded", () => {
  const NOW = new Date("2026-09-18T21:00:00Z");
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
        completedAt: null,
      },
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
      },
    };
  }

  /** The burst card's markup, and its one row's cells: Step · Block · First observed · Extrinsic · the link. */
  const render = (superseded: number, firstObservedAt?: Date) => {
    const html = renderToStaticMarkup(<EvidenceBurst {...evidenceView(withEvidence(superseded, firstObservedAt), NOW).burst} />);
    const table = tableOf(html);
    expect(table, "the burst card's table").not.toBeNull();
    const [only] = (table as NonNullable<typeof table>).rows;
    const [step, block, firstObserved, extrinsic] = only?.cells ?? [];
    return { html, step, block, firstObserved, extrinsic };
  };

  it("says how many earlier rows the shown one supersedes", () => {
    expect(render(1).firstObserved).toContain("1 earlier row superseded");
    expect(render(2).firstObserved).toContain("2 earlier rows superseded");
  });

  it("says nothing when the row superseded none", () => {
    expect(render(0).html).not.toContain("superseded");
  });

  /** PR 10, 3(c) — the link BY NUMBER, the stored hash beside it. */
  it("links the block by number and shows the stored hash beside it", () => {
    const { html, block } = render(0);
    expect(html).toContain('href="https://polymesh-testnet.subscan.io/block/25833460"');
    // THE NUMBER THROUGH `num` (the brief §3.2), the stored hash beneath it in the same cell.
    expect(block).toBe("25,833,460 block hash 0xb1b1b1b1…b1b1b1");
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
   *
   * DESK CHORE 7: the one line is the table's cells now — the block its own
   * column, the first observation leading its cell, the correction beneath it.
   */
  describe("the cell leads with the act's first observation, the correction second (9(a))", () => {
    // R1b (stop 1; addendum 1, E): the evidence page's rows take the clock with seconds — §2a rule 6 as amended.
    it("says first observed, then corrected, when a row was superseded", () => {
      expect(render(1).firstObserved).toBe("10 Sep 2026, 14:05:06 UTC corrected 18 Sep 2026, 20:14:21 UTC · 1 earlier row superseded");
    });

    it("says first observed alone when nothing was superseded — the two clocks are one", () => {
      const { html, firstObserved } = render(0, CORRECTED);
      expect(firstObserved).toBe("18 Sep 2026, 20:14:21 UTC");
      expect(html).not.toContain("corrected");
    });

    it("never leads with the correction's clock, and never says block time", () => {
      const { html, firstObserved } = render(1);
      expect(firstObserved, "the 18th must not lead the cell").not.toMatch(/^18 Sep 2026/);
      expect(html).not.toContain("block time");
    });
  });
});
