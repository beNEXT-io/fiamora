/**
 * SPEC-0005 C2 — THE MEDIATE TAB'S PLANTED WORLD, shared by the platform test
 * (`modules/platform/__tests__/mediation.test.ts`) and the page test
 * (`app/o/__tests__/mediate-tab.test.tsx`), each in its own namespace (rule 27):
 * the ids, slugs, addresses, chain codes, key bytes and settlement references
 * all start with what the caller names, and `sweepMediationWorld` checks by
 * those marks — broader than its delete, which goes by tenant.
 *
 * WHAT IT PLANTS. Two operators: Halford (assets A and B) and ABC (asset C).
 * Martin is issuer and mediator on A and issuer on B; Priya is mediator and
 * auditor on B and mediator on C; Tom is an auditor on A — a seat elsewhere —
 * and an investor; Ivy is an investor with no display name; Ade owns ABC and
 * holds no seat. Seven settlements:
 *
 *   A  sA1  issuance · pending  — Tom's order; both parties affirmed, no
 *           mediator affirmation, no settlement-time verdict (R-10's shape).
 *   B  sB1  issuance · settled  — Ivy's order; SETTLE allowed and linked, under
 *           a ruleset other than the order's (the drift that diverges, rule 20);
 *           two `create_settlement` rows, the second a correction.
 *      sB2  external · rejected — refused (linked), rejected on chain, our
 *           reject's evidence beside it.
 *      sB3  external · pending  — refused UNDER ITS REFERENCE ONLY: recorded,
 *           not yet linked by the runner (the pair a linked-only read gets wrong).
 *      sB4  external · pending  — not yet ingested: no legs, no verdict.
 *      sB5  external · reverted — refused (linked), rejected, the sender's
 *           revert affirmed.
 *   C  sC1  external · pending  — ABC's, and the oldest row of all.
 *
 * C3 ADDS TWO ASSETS OF ITS OWN, so the seven above stay exactly as C2 pinned
 * them (the queues and case files of A, B and C are asserted to the row):
 *
 *   D  the CLEAN AUDIT — Martin issues and mediates it, Tom audits it. Two
 *      settled issuances to Tom (40 under a SETTLE verdict, 25 under the
 *      order's INVEST — level 1), every step evidenced, the chain's supply
 *      read back, and THE REGISTER at three blocks: each claim's two deltas,
 *      then a transfer of 10 from Tom to a key no account of ours holds,
 *      with no settlement. The four supply figures agree; no exception.
 *   E  the EXCEPTIONS — Martin issues and mediates it, Tom audits it. Three
 *      settled issuances (INVEST without its `receiver_claim` row; none
 *      linked at all; SETTLE without its `mediator_affirmation` row), three
 *      refusals (the revert job FAILED with the gateway's words; the sender's
 *      revert recorded; the revert job done), a stranger's settlement whose
 *      own steps are absent and ours present, a pending issuance under
 *      INVEST with the mediator pending (R-11's case) — and no register at
 *      all, so in positions 0 against 47 settled.
 *   F  the DECOYS THE REVIEW FOUND MISSING (C3's review, catches 3 and 5) —
 *      Tom audits it. Declared 1,000 and read back 900, so the unissued figure
 *      says which supply it read. Its register holds Tom 20 and ANOTHER
 *      ENTITY'S issuer account 10 — a holder, never the remainder — and 5
 *      more above the cursor, which only a read of the whole register counts.
 *      Three settled issuances, each failing one conjunct of coverage: a
 *      linked SETTLE that refused; an allowed SETTLE recorded under the
 *      reference and never linked; a linked, allowed SETTLE with the mediator
 *      leg pending. Six refusals, one for each way I-7 reads a revert: both
 *      sides ours, the sender's job failed and the receiver's done, at one
 *      clock with the receiver's id the larger, so a pick by id reads "done";
 *      the receiver ours alone, its job failed; two legs of ours, one
 *      reverted and one still affirmed, and no job; a revert job queued, with
 *      a done `ingest` job raised after it at the bare id; one where nothing
 *      of ours was affirmed; and a failed revert raised again and done.
 *
 * THE DECOYS ARE PLANTED TO WIN (rule 16). By age B reads sB2, sB5, sB1, sB3,
 * sB4; the rows are INSERTED sB4, sB1, sB3, sB5, sB2 and their ids order sB1,
 * sB3, sB4, sB2, sB5 — so neither the heap's order nor the id index reads
 * right. And sB2 is older than sA1, so a read scoped by tenant rather than by
 * asset would put B's row first on A's queue.
 *
 * E's exceptions are dated so the list's newest-first order is neither the
 * kinds' order nor the rows' insertion order; and E's rows are INSERTED in
 * an order that is neither their age nor their ids'.
 *
 * NO ON-CHAIN ID, unless the caller asks under the gate. Every `chain_assets`
 * row leaves `on_chain_asset_id` null by default, so a gateway's watcher —
 * whose seat catalogue reads every id it finds (R-6) — has nothing of this
 * world to read, on whatever database the suite runs; and no `chain_events`
 * row is planted, so every row's "raised" reads our own clock. Which clock
 * wins when the chain has one is pinned without a database, by `raisedClock`
 * and `oldestFirst`.
 *
 * THE AUDIT ASKS FOR THEM (C3, addendum 2, ruling 6): tokenised has one
 * definition — a chain row WITH its on-chain id — so the audit's files plant
 * with `{ onChainIds: true }`, and A, B, D, E and F get ids from this
 * namespace's own span. They run UNDER THE GATE ONLY, where no gateway
 * watches, and the plant refuses anywhere else. G keeps its chain row and no
 * id — its Tokenize burst not yet through — so "Not tokenised" is read where
 * the card reads "not yet tokenised".
 */
import type { Pool } from "pg";
import { UNDER_GATE } from "@/test/gate";

/** One test file's marks (rule 27). */
export interface WorldNamespace {
  /** Eight hex digits: ids are `${prefix}-gggg-4000-8000-0000000000nn`; keys and references start with these four bytes. */
  readonly prefix: string;
  /** Slugs start with this. */
  readonly slug: string;
  /** Addresses end with `@${domain}`. */
  readonly domain: string;
  /** Chain codes start with this: upper-case letters and digits. */
  readonly code: string;
  /** Operator, entity, asset, venue and offering names start with this. */
  readonly name: string;
}

type Party = "walkthrough" | "riverside" | "tom" | "ivy" | "stranger";
type LegSpec = {
  from: Party;
  to: Party;
  amount: bigint;
  sender: string;
  receiver: string;
  mediator: string;
  senderRevertedAt?: Date;
  receiverRevertedAt?: Date;
};
type EvidenceSpec = { step: string; block: bigint; events: string; observedAt: Date };
/**
 * A job the outbox holds for a settlement — C3 reads the revert's, by side
 * (I-7; ruling 47; addendum 2, ruling 3): `side` names the `<settlement>:<side>`
 * reference the gateway writes for a revert — and for an `affirm`, which keys
 * the same way — and null the bare settlement id. An `id` where a decoy needs
 * the order.
 */
type JobSpec = {
  id?: string;
  kind: "revert" | "ingest" | "affirm";
  side: "sender" | "receiver" | null;
  state: "queued" | "running" | "done" | "failed";
  attempts: number;
  lastError: string | null;
  createdAt: Date;
};
type Verdicts =
  | "vSettleB1" | "vRefuseB2" | "vRefuseB5" | "vSettleD1" | "vSettleE3" | "vRefuseE4" | "vRefuseE5" | "vRefuseE6"
  | "vSettleF1" | "vSettleF3";
type Orders = "oA1" | "oB1" | "oD1" | "oD2" | "oE1" | "oE2" | "oE3" | "oE8" | "oF1" | "oF2" | "oF3" | "oF4";
type SettlementSpec = {
  id: string;
  ref: string;
  asset: "a" | "b" | "c" | "d" | "e" | "f";
  origin: "platform" | "external";
  state: "pending" | "settled" | "rejected" | "reverted";
  disposition: "recorded" | "unindexed" | "cleared" | null;
  order: Orders | null;
  /** The verdict LINKED on the row, if any — `invest` is its order's own INVEST verdict (chain chore 1's birth). */
  linked: Verdicts | "invest" | null;
  createdAt: Date;
  settledAt?: Date;
  rejectedAt?: Date;
  revertedAt?: Date;
  leg: LegSpec | null;
  /** Legs 1, 2 … where a settlement has more than one. */
  moreLegs?: LegSpec[];
  evidence: EvidenceSpec[];
  jobs?: JobSpec[];
};

/**
 * A gateway error past one line and 160 characters (`format!("{e:#}")` joins a
 * chain; a node's own answer can be long). The tab quotes its first line, cut
 * at 160 characters — C3 addendum 2, ruling 6.
 */
export const MULTILINE_ERROR =
  "submit sender_revert_affirmation: the node answered 1010 (Invalid Transaction): the transaction is outdated — its mortal era passed " +
  "before it was included, and the gateway signs it again on its next attempt\nCaused by: rpc error: code 1010";

/** Everything the world plants, by name, for the tests to plant and to assert against. */
export function mediationWorld(ns: WorldNamespace, t0: number) {
  const id = (group: string, n: string) => `${ns.prefix}-${group}-4000-8000-0000000000${n}`;
  /** Thirty-two bytes: the namespace's four, a tag, and zeros. */
  const bytes = (tag: string) => Buffer.from(`${ns.prefix}${tag}${"0".repeat(64 - ns.prefix.length - tag.length)}`, "hex");
  const at = (hours: number) => new Date(t0 + hours * 3_600_000);

  const tenants = {
    halford: { id: id("0001", "01"), name: `${ns.name} Halford Demo Ltd`, slug: `${ns.slug}-halford` },
    abc: { id: id("0001", "02"), name: `${ns.name} ABC Fintech Ltd`, slug: `${ns.slug}-abc` },
  };
  const people = {
    martin: { id: id("0002", "01"), email: `martin@${ns.domain}`, display: null as string | null },
    priya: { id: id("0002", "02"), email: `priya@${ns.domain}`, display: "Priya P." as string | null },
    tom: { id: id("0002", "03"), email: `tom@${ns.domain}`, display: "Tom T." as string | null },
    ivy: { id: id("0002", "04"), email: `ivy@${ns.domain}`, display: null as string | null },
    ade: { id: id("0002", "05"), email: `ade@${ns.domain}`, display: "Ade A." as string | null },
  };
  const entities = {
    walkthrough: { id: id("0003", "01"), tenant: "halford" as const, name: `${ns.name} Walkthrough Holdings Ltd` },
    riverside: { id: id("0003", "02"), tenant: "halford" as const, name: `${ns.name} Riverside Developments Ltd` },
    cinecity: { id: id("0003", "03"), tenant: "abc" as const, name: `${ns.name} Cinecity Fund LP` },
  };
  const assets = {
    a: { id: id("0004", "0a"), tenant: "halford" as const, entity: "walkthrough" as const, name: `${ns.name} Walkthrough Ordinaries`, kind: "equity_share", supply: 5000n, chainId: id("0005", "0a"), code: `${ns.code}A` },
    b: { id: id("0004", "0b"), tenant: "halford" as const, entity: "riverside" as const, name: `${ns.name} Riverside Loan Notes`, kind: "bond_note", supply: 1000n, chainId: id("0005", "0b"), code: `${ns.code}B` },
    c: { id: id("0004", "0c"), tenant: "abc" as const, entity: "cinecity" as const, name: `${ns.name} Cinecity Fund units`, kind: "fund_unit", supply: 100000n, chainId: id("0005", "0c"), code: `${ns.code}C` },
    // C3 — the clean audit, and the one with every exception.
    d: { id: id("0004", "0d"), tenant: "halford" as const, entity: "walkthrough" as const, name: `${ns.name} Audit Ordinaries`, kind: "equity_share", supply: 1000n, chainId: id("0005", "0d"), code: `${ns.code}D` },
    e: { id: id("0004", "0e"), tenant: "halford" as const, entity: "riverside" as const, name: `${ns.name} Audit Notes`, kind: "bond_note", supply: 500n, chainId: id("0005", "0e"), code: `${ns.code}E` },
    // C3's review — the decoys that win.
    f: { id: id("0004", "0f"), tenant: "halford" as const, entity: "walkthrough" as const, name: `${ns.name} Audit Decoys`, kind: "equity_share", supply: 1000n, chainId: id("0005", "0f"), code: `${ns.code}F` },
    // C3, addendum 2: a chain row whose burst never gave it an id — not tokenised.
    g: { id: id("0004", "10"), tenant: "halford" as const, entity: "walkthrough" as const, name: `${ns.name} Mid-burst Ordinaries`, kind: "equity_share", supply: 100n, chainId: id("0005", "10"), code: `${ns.code}G` },
  };
  /**
   * THE ON-CHAIN IDS THE AUDIT'S FILES ASK FOR — a span of eight from this
   * namespace's own last four hex digits, above every id a real chain or the
   * fixture (which picks below the largest it finds, from 1) would hold, and
   * inside the column's width. On-chain ids are global (rule 27): the span is
   * the partition, asserted here. G is never given one.
   */
  const onChainBase = 4_100_000_000n + BigInt(`0x${ns.prefix.slice(-4)}`) * 8n;
  if (onChainBase + 7n > 4_294_967_295n) throw new Error(`the on-chain span of ${ns.prefix} leaves the column's width`);
  const onChainIds: Partial<Record<keyof typeof assets, bigint>> = {
    a: onChainBase + 1n, b: onChainBase + 2n, d: onChainBase + 3n, e: onChainBase + 4n, f: onChainBase + 5n,
  };
  /** What the chain reported back after the mint (C3's supply check) — null where no readback ran. */
  const chainReported: Record<keyof typeof assets, bigint | null> = { a: null, b: null, c: null, d: 1000n, e: 500n, f: 900n, g: null };
  const venue = { id: id("0006", "01"), name: `${ns.name} Halford Market`, slug: `${ns.slug}-market` };
  const participations = {
    tom: { id: id("0008", "01"), invitation: id("0007", "01"), person: "tom" as const },
    ivy: { id: id("0008", "02"), invitation: id("0007", "02"), person: "ivy" as const },
  };
  const offerings = {
    a: { id: id("0009", "0a"), asset: "a" as const, name: `${ns.name} A Tranche`, price: 150n },
    b: { id: id("0009", "0b"), asset: "b" as const, name: `${ns.name} B Tranche`, price: 250n },
    d: { id: id("0009", "0d"), asset: "d" as const, name: `${ns.name} D Tranche`, price: 100n },
    e: { id: id("0009", "0e"), asset: "e" as const, name: `${ns.name} E Tranche`, price: 200n },
    f: { id: id("0009", "0f"), asset: "f" as const, name: `${ns.name} F Tranche`, price: 100n },
  };
  const rulesets = { order: "c2.1", settlement: "c2.2" };
  const orders = {
    oA1: { id: id("000a", "01"), offering: "a" as const, participation: "tom" as const, tokens: 100n, createdAt: at(5.5), verdict: id("000b", "01") },
    oB1: { id: id("000a", "02"), offering: "b" as const, participation: "ivy" as const, tokens: 40n, createdAt: at(2.5), verdict: id("000b", "02") },
    oD1: { id: id("000a", "03"), offering: "d" as const, participation: "tom" as const, tokens: 40n, createdAt: at(0.95), verdict: id("000b", "07") },
    oD2: { id: id("000a", "04"), offering: "d" as const, participation: "tom" as const, tokens: 25n, createdAt: at(1.45), verdict: id("000b", "08") },
    oE1: { id: id("000a", "05"), offering: "e" as const, participation: "tom" as const, tokens: 20n, createdAt: at(1.95), verdict: id("000b", "09") },
    oE2: { id: id("000a", "06"), offering: "e" as const, participation: "tom" as const, tokens: 15n, createdAt: at(2.35), verdict: id("000b", "0a") },
    oE3: { id: id("000a", "07"), offering: "e" as const, participation: "tom" as const, tokens: 12n, createdAt: at(2.75), verdict: id("000b", "0b") },
    oE8: { id: id("000a", "08"), offering: "e" as const, participation: "tom" as const, tokens: 9n, createdAt: at(4.55), verdict: id("000b", "0c") },
    oF1: { id: id("000a", "09"), offering: "f" as const, participation: "tom" as const, tokens: 11n, createdAt: at(4.95), verdict: id("000b", "12") },
    oF2: { id: id("000a", "0a"), offering: "f" as const, participation: "tom" as const, tokens: 12n, createdAt: at(5.05), verdict: id("000b", "13") },
    oF3: { id: id("000a", "0b"), offering: "f" as const, participation: "tom" as const, tokens: 13n, createdAt: at(5.15), verdict: id("000b", "14") },
    oF4: { id: id("000a", "0c"), offering: "f" as const, participation: "tom" as const, tokens: 14n, createdAt: at(5.25), verdict: id("000b", "18") },
  };
  const verdicts = {
    vSettleB1: { id: id("000b", "03"), createdAt: at(3.2) },
    vRefuseB2: { id: id("000b", "04"), createdAt: at(1.2) },
    vRefuseB3: { id: id("000b", "05"), createdAt: at(4.2) },
    vRefuseB5: { id: id("000b", "06"), createdAt: at(2.1) },
    vSettleD1: { id: id("000b", "0d"), createdAt: at(1.1) },
    vSettleE3: { id: id("000b", "0e"), createdAt: at(2.9) },
    vRefuseE4: { id: id("000b", "0f"), createdAt: at(3.3) },
    vRefuseE5: { id: id("000b", "10"), createdAt: at(3.7) },
    vRefuseE6: { id: id("000b", "11"), createdAt: at(4.1) },
    // F: a SETTLE that REFUSED, linked; one allowed and never linked; one allowed and linked.
    vSettleF1: { id: id("000b", "15"), createdAt: at(5.02) },
    vSettleF2: { id: id("000b", "16"), createdAt: at(5.12) },
    vSettleF3: { id: id("000b", "17"), createdAt: at(5.22) },
  };
  /** The settlement-time verdicts that REFUSED — linked with `verdict_allowed` false, as the composite key demands. */
  const refusedSettle: readonly Verdicts[] = ["vSettleF1"];
  const keys = {
    walkthrough: bytes("a1"),
    riverside: bytes("a2"),
    tom: bytes("b1"),
    ivy: bytes("b2"),
    stranger: bytes("ff"),
  };
  const encryption = { walkthrough: bytes("e1"), riverside: bytes("e2"), tom: bytes("e3"), ivy: bytes("e4") };
  const accounts = {
    walkthrough: id("000e", "01"),
    riverside: id("000e", "02"),
    tom: id("000f", "01"),
    ivy: id("000f", "02"),
  };
  const ref = (n: string) => `0x${bytes(`c2${n}`).toString("hex")}`;
  /** A settled issuance's six steps, evidenced — less the ones a decoy leaves out. */
  const sixSteps = (block: bigint, observedAt: Date, without: readonly string[] = []): EvidenceSpec[] =>
    (
      [
        ["create_settlement", "SettlementCreated"],
        ["sender_affirmation", "SenderAffirmed"],
        ["receiver_affirmation", "ReceiverAffirmed"],
        ["mediator_affirmation", "SettlementStatusUpdated, ConfidentialAssets(MediatorAffirmed"],
        ["receiver_claim", "ReceiverClaimed"],
        ["sender_update_counter", "SenderCounterUpdated"],
      ] as const
    )
      .map(([step, events], n) => ({ step, block: block + BigInt(n), events, observedAt }))
      .filter((row) => !without.includes(row.step));
  const finalised = (from: Party, to: Party, amount: bigint): LegSpec => ({ from, to, amount, sender: "finalized", receiver: "finalized", mediator: "affirmed" });
  const settlements: Record<
    | "sA1" | "sB1" | "sB2" | "sB3" | "sB4" | "sB5" | "sC1" | "sD1" | "sD2" | "sE1" | "sE2" | "sE3" | "sE4" | "sE5" | "sE6" | "sE7" | "sE8"
    | "sF1" | "sF2" | "sF3" | "sF4" | "sF5" | "sF6" | "sF7" | "sF8" | "sF9",
    SettlementSpec
  > = {
    sB1: {
      id: id("000c", "01"), ref: ref("01"), asset: "b", origin: "platform", state: "settled", disposition: null,
      order: "oB1", linked: "vSettleB1", createdAt: at(3), settledAt: at(3.5),
      leg: { from: "riverside", to: "ivy", amount: 40n, sender: "affirmed", receiver: "affirmed", mediator: "affirmed" },
      evidence: [
        { step: "create_settlement", block: 7_000_010n, events: "SettlementCreated", observedAt: at(3) },
        // THE CORRECTION: the same step, a later observation — shown once, the earlier counted.
        { step: "create_settlement", block: 7_000_010n, events: "SettlementCreated", observedAt: at(3.1) },
        { step: "mediator_affirmation", block: 7_000_011n, events: "SettlementStatusUpdated, ConfidentialAssets(MediatorAffirmed", observedAt: at(3.3) },
      ],
    },
    sB3: {
      id: id("000c", "02"), ref: ref("03"), asset: "b", origin: "external", state: "pending", disposition: "recorded",
      order: null, linked: null, createdAt: at(4),
      leg: { from: "tom", to: "stranger", amount: 7n, sender: "affirmed", receiver: "pending", mediator: "pending" },
      evidence: [],
    },
    sB4: {
      id: id("000c", "03"), ref: ref("04"), asset: "b", origin: "external", state: "pending", disposition: null,
      order: null, linked: null, createdAt: at(5), leg: null, evidence: [],
    },
    sB2: {
      id: id("000c", "04"), ref: ref("02"), asset: "b", origin: "external", state: "rejected", disposition: "recorded",
      order: null, linked: "vRefuseB2", createdAt: at(1), rejectedAt: at(1.5),
      leg: { from: "tom", to: "stranger", amount: 25n, sender: "affirmed", receiver: "pending", mediator: "rejected" },
      evidence: [
        { step: "mediator_affirmation", block: 7_000_020n, events: "SettlementStatusUpdated, ConfidentialAssets(MediatorRejected", observedAt: at(1.4) },
      ],
    },
    sB5: {
      id: id("000c", "05"), ref: ref("05"), asset: "b", origin: "external", state: "reverted", disposition: "cleared",
      order: null, linked: "vRefuseB5", createdAt: at(2), rejectedAt: at(2.2), revertedAt: at(2.5),
      leg: { from: "tom", to: "stranger", amount: 3n, sender: "pending", receiver: "pending", mediator: "rejected", senderRevertedAt: at(2.5) },
      evidence: [
        { step: "mediator_affirmation", block: 7_000_030n, events: "SettlementStatusUpdated, ConfidentialAssets(MediatorRejected", observedAt: at(2.1) },
        { step: "sender_revert_affirmation", block: 7_000_031n, events: "AccountStateLeafInserted, ConfidentialAssets(SenderAffirmationReverted", observedAt: at(2.5) },
      ],
    },
    sA1: {
      id: id("000c", "06"), ref: ref("06"), asset: "a", origin: "platform", state: "pending", disposition: null,
      order: "oA1", linked: null, createdAt: at(6),
      leg: { from: "walkthrough", to: "tom", amount: 100n, sender: "affirmed", receiver: "affirmed", mediator: "pending" },
      evidence: [
        { step: "create_settlement", block: 7_000_001n, events: "SettlementCreated", observedAt: at(6) },
        { step: "sender_affirmation", block: 7_000_002n, events: "SenderAffirmed", observedAt: at(6.2) },
        { step: "receiver_affirmation", block: 7_000_003n, events: "ReceiverAffirmed", observedAt: at(6.4) },
      ],
    },
    sC1: {
      id: id("000c", "07"), ref: ref("07"), asset: "c", origin: "external", state: "pending", disposition: "recorded",
      order: null, linked: null, createdAt: at(0.5),
      leg: { from: "stranger", to: "stranger", amount: 9n, sender: "affirmed", receiver: "pending", mediator: "pending" },
      evidence: [],
    },
    // D — THE CLEAN AUDIT: two settled issuances, every step evidenced.
    sD1: {
      id: id("000c", "08"), ref: ref("08"), asset: "d", origin: "platform", state: "settled", disposition: null,
      order: "oD1", linked: "vSettleD1", createdAt: at(1.0), settledAt: at(1.2),
      leg: finalised("walkthrough", "tom", 40n), evidence: sixSteps(8_000_010n, at(1.1)),
    },
    sD2: {
      id: id("000c", "09"), ref: ref("09"), asset: "d", origin: "platform", state: "settled", disposition: null,
      order: "oD2", linked: "invest", createdAt: at(1.5), settledAt: at(1.7),
      leg: finalised("walkthrough", "tom", 25n), evidence: sixSteps(8_000_020n, at(1.6)),
    },
    // E — THE EXCEPTIONS.
    sE1: {
      // Level 1, covered — and its claim never notarised.
      id: id("000c", "0a"), ref: ref("0a"), asset: "e", origin: "platform", state: "settled", disposition: null,
      order: "oE1", linked: "invest", createdAt: at(2.0), settledAt: at(2.2),
      leg: finalised("riverside", "tom", 20n), evidence: sixSteps(8_100_010n, at(2.1), ["receiver_claim"]),
    },
    sE2: {
      // Settled with no decision linked at all — every step evidenced.
      id: id("000c", "0b"), ref: ref("0b"), asset: "e", origin: "platform", state: "settled", disposition: null,
      order: "oE2", linked: null, createdAt: at(2.4), settledAt: at(2.6),
      leg: finalised("riverside", "tom", 15n), evidence: sixSteps(8_100_020n, at(2.5)),
    },
    sE3: {
      // Judged at settlement time, covered — its leg says the mediator affirmed and no row says so.
      id: id("000c", "0c"), ref: ref("0c"), asset: "e", origin: "platform", state: "settled", disposition: null,
      order: "oE3", linked: "vSettleE3", createdAt: at(2.8), settledAt: at(3.0),
      leg: finalised("riverside", "tom", 12n), evidence: sixSteps(8_100_030n, at(2.9), ["mediator_affirmation"]),
    },
    sE4: {
      // REFUSED, AND THE REVERT FAILED — Tom's affirmation is still locking his tokens (I-7).
      id: id("000c", "0d"), ref: ref("0d"), asset: "e", origin: "external", state: "rejected", disposition: "recorded",
      order: null, linked: "vRefuseE4", createdAt: at(3.2), rejectedAt: at(3.4),
      leg: { from: "tom", to: "stranger", amount: 7n, sender: "affirmed", receiver: "pending", mediator: "rejected" },
      evidence: [
        { step: "sender_affirmation", block: 8_100_040n, events: "SenderAffirmed", observedAt: at(3.25) },
        { step: "mediator_affirmation", block: 8_100_041n, events: "SettlementStatusUpdated, ConfidentialAssets(MediatorRejected", observedAt: at(3.35) },
      ],
      jobs: [{ kind: "revert", side: "sender", state: "failed", attempts: 3, lastError: "no recorded mediator seat", createdAt: at(3.45) }],
    },
    sE5: {
      // Refused, and the sender's revert recorded on the leg — no job needed to say so.
      id: id("000c", "0e"), ref: ref("0e"), asset: "e", origin: "external", state: "rejected", disposition: "recorded",
      order: null, linked: "vRefuseE5", createdAt: at(3.6), rejectedAt: at(3.8),
      leg: { from: "tom", to: "stranger", amount: 6n, sender: "pending", receiver: "pending", mediator: "rejected", senderRevertedAt: at(3.9) },
      evidence: [
        { step: "mediator_affirmation", block: 8_100_050n, events: "SettlementStatusUpdated, ConfidentialAssets(MediatorRejected", observedAt: at(3.75) },
        { step: "sender_revert_affirmation", block: 8_100_051n, events: "AccountStateLeafInserted, ConfidentialAssets(SenderAffirmationReverted", observedAt: at(3.9) },
      ],
    },
    sE6: {
      // Refused, and the revert job done — the leg not yet updated by the interpreter.
      id: id("000c", "0f"), ref: ref("0f"), asset: "e", origin: "external", state: "rejected", disposition: "recorded",
      order: null, linked: "vRefuseE6", createdAt: at(4.0), rejectedAt: at(4.2),
      leg: { from: "tom", to: "stranger", amount: 5n, sender: "affirmed", receiver: "pending", mediator: "rejected" },
      evidence: [
        { step: "sender_affirmation", block: 8_100_060n, events: "SenderAffirmed", observedAt: at(4.05) },
        { step: "mediator_affirmation", block: 8_100_061n, events: "SettlementStatusUpdated, ConfidentialAssets(MediatorRejected", observedAt: at(4.15) },
      ],
      jobs: [{ kind: "revert", side: "sender", state: "done", attempts: 1, lastError: null, createdAt: at(4.25) }],
    },
    sE7: {
      // A STRANGER'S ACT IS NOT OURS TO EVIDENCE: the stranger affirmed as receiver, and no row of ours says so.
      id: id("000c", "10"), ref: ref("10"), asset: "e", origin: "external", state: "pending", disposition: "recorded",
      order: null, linked: null, createdAt: at(4.4),
      leg: { from: "tom", to: "stranger", amount: 4n, sender: "affirmed", receiver: "affirmed", mediator: "pending" },
      evidence: [{ step: "sender_affirmation", block: 8_100_070n, events: "SenderAffirmed", observedAt: at(4.45) }],
    },
    sE8: {
      // R-11's CASE: born carrying the order's INVEST verdict, both parties affirmed, the mediator pending.
      id: id("000c", "11"), ref: ref("11"), asset: "e", origin: "platform", state: "pending", disposition: null,
      order: "oE8", linked: "invest", createdAt: at(4.6),
      leg: { from: "riverside", to: "tom", amount: 9n, sender: "affirmed", receiver: "affirmed", mediator: "pending" },
      evidence: [
        { step: "create_settlement", block: 8_100_080n, events: "SettlementCreated", observedAt: at(4.6) },
        { step: "sender_affirmation", block: 8_100_081n, events: "SenderAffirmed", observedAt: at(4.65) },
        { step: "receiver_affirmation", block: 8_100_082n, events: "ReceiverAffirmed", observedAt: at(4.7) },
      ],
    },
    // F — THE DECOYS THE REVIEW FOUND MISSING. Coverage, one conjunct each:
    sF1: {
      // Linked, and the linked SETTLE REFUSED — settled against a refusal.
      id: id("000c", "12"), ref: ref("12"), asset: "f", origin: "platform", state: "settled", disposition: null,
      order: "oF1", linked: "vSettleF1", createdAt: at(5.0), settledAt: at(5.04),
      leg: finalised("walkthrough", "tom", 11n), evidence: sixSteps(8_200_010n, at(5.02)),
    },
    sF2: {
      // An allowed SETTLE under its reference, NEVER LINKED — what signed it is not on the row.
      id: id("000c", "13"), ref: ref("13"), asset: "f", origin: "platform", state: "settled", disposition: null,
      order: "oF2", linked: null, createdAt: at(5.1), settledAt: at(5.14),
      leg: finalised("walkthrough", "tom", 12n), evidence: sixSteps(8_200_020n, at(5.12)),
    },
    sF3: {
      // Linked and allowed — and the MEDIATOR LEG PENDING.
      id: id("000c", "14"), ref: ref("14"), asset: "f", origin: "platform", state: "settled", disposition: null,
      order: "oF3", linked: "vSettleF3", createdAt: at(5.2), settledAt: at(5.24),
      leg: { from: "walkthrough", to: "tom", amount: 13n, sender: "finalized", receiver: "finalized", mediator: "pending" },
      evidence: sixSteps(8_200_030n, at(5.22), ["mediator_affirmation"]),
    },
    // …and I-7, one refusal for each way a revert is read:
    sF4: {
      // BOTH SIDES OURS: the sender's job failed, the receiver's done — one clock, the receiver's id the larger.
      id: id("000c", "15"), ref: ref("15"), asset: "f", origin: "platform", state: "rejected", disposition: null,
      order: "oF4", linked: null, createdAt: at(5.3), rejectedAt: at(5.34),
      leg: { from: "walkthrough", to: "tom", amount: 14n, sender: "affirmed", receiver: "affirmed", mediator: "rejected" },
      evidence: [],
      jobs: [
        // ITS ERROR RUNS PAST A LINE AND PAST 160 CHARACTERS, as the gateway's error chain can — quoted, and bounded.
        {
          id: id("0010", "01"), kind: "revert", side: "sender", state: "failed", attempts: 2,
          lastError: MULTILINE_ERROR, createdAt: at(5.36),
        },
        { id: id("0010", "02"), kind: "revert", side: "receiver", state: "done", attempts: 1, lastError: null, createdAt: at(5.36) },
      ],
    },
    sF5: {
      // THE RECEIVER OURS ALONE: a stranger sent to Tom, Tom affirmed, the receiver's job failed.
      id: id("000c", "16"), ref: ref("16"), asset: "f", origin: "external", state: "rejected", disposition: "recorded",
      order: null, linked: null, createdAt: at(5.4), rejectedAt: at(5.44),
      leg: { from: "stranger", to: "tom", amount: 15n, sender: "affirmed", receiver: "affirmed", mediator: "rejected" },
      evidence: [],
      jobs: [{ id: id("0010", "03"), kind: "revert", side: "receiver", state: "failed", attempts: 3, lastError: "no recorded mediator seat", createdAt: at(5.46) }],
    },
    sF6: {
      // TWO LEGS OF OURS: one reverted, one still affirmed — and no job of the sender's own: the one done
      // here sits at the BARE id, which is no side's reference (addendum 2, ruling 3).
      id: id("000c", "17"), ref: ref("17"), asset: "f", origin: "external", state: "rejected", disposition: "recorded",
      order: null, linked: null, createdAt: at(5.5), rejectedAt: at(5.54),
      leg: { from: "tom", to: "stranger", amount: 16n, sender: "pending", receiver: "pending", mediator: "rejected", senderRevertedAt: at(5.56) },
      moreLegs: [{ from: "tom", to: "stranger", amount: 17n, sender: "affirmed", receiver: "pending", mediator: "rejected" }],
      evidence: [],
      jobs: [{ id: id("0010", "08"), kind: "revert", side: null, state: "done", attempts: 1, lastError: null, createdAt: at(5.58) }],
    },
    sF7: {
      // A REVERT QUEUED — and a done `affirm` job under the same `:sender` reference, raised after it.
      id: id("000c", "18"), ref: ref("18"), asset: "f", origin: "external", state: "rejected", disposition: "recorded",
      order: null, linked: null, createdAt: at(5.6), rejectedAt: at(5.64),
      leg: { from: "tom", to: "stranger", amount: 18n, sender: "affirmed", receiver: "pending", mediator: "rejected" },
      evidence: [],
      jobs: [
        { id: id("0010", "04"), kind: "revert", side: "sender", state: "queued", attempts: 0, lastError: null, createdAt: at(5.66) },
        { id: id("0010", "05"), kind: "affirm", side: "sender", state: "done", attempts: 1, lastError: null, createdAt: at(5.68) },
      ],
    },
    sF8: {
      // NOTHING OF OURS AFFIRMED: Tom never affirmed, so nothing of his is locked.
      id: id("000c", "19"), ref: ref("19"), asset: "f", origin: "external", state: "rejected", disposition: "recorded",
      order: null, linked: null, createdAt: at(5.7), rejectedAt: at(5.74),
      leg: { from: "tom", to: "stranger", amount: 19n, sender: "pending", receiver: "pending", mediator: "rejected" },
      evidence: [],
    },
    sF9: {
      // A FAILED REVERT RAISED AGAIN, AND DONE — the later job is the one that speaks.
      id: id("000c", "1a"), ref: ref("1a"), asset: "f", origin: "external", state: "rejected", disposition: "recorded",
      order: null, linked: null, createdAt: at(5.8), rejectedAt: at(5.84),
      leg: { from: "tom", to: "stranger", amount: 21n, sender: "affirmed", receiver: "pending", mediator: "rejected" },
      evidence: [],
      jobs: [
        { id: id("0010", "06"), kind: "revert", side: "sender", state: "failed", attempts: 3, lastError: "the node was unreachable", createdAt: at(5.86) },
        { id: id("0010", "07"), kind: "revert", side: "sender", state: "done", attempts: 1, lastError: null, createdAt: at(5.9) },
      ],
    },
  };
  /** The order the rows are INSERTED in — neither age nor id (rule 16). */
  const insertOrder = [
    "sB4", "sB1", "sB3", "sB5", "sB2", "sA1", "sC1",
    "sD2", "sD1", "sE5", "sE2", "sE8", "sE4", "sE1", "sE7", "sE3", "sE6",
    "sF5", "sF2", "sF9", "sF1", "sF7", "sF4", "sF8", "sF3", "sF6",
  ] as const;
  /**
   * D'S REGISTER (C3, decoy (a)) — two accounts at three blocks, as the
   * interpreter writes it: each claim's two deltas at the claim's
   * coordinates, the issuer's negative (its mint writes no row, ruling 28);
   * then, with no settlement, 10 from Tom to a key no account of ours holds.
   */
  const blocks = { first: 8_000_100n, middle: 8_000_200n, third: 8_000_300n } as const;
  const holdings: { asset: "d" | "f"; block: bigint; event: number; settlement: "sD1" | "sD2" | null; deltas: [Party, bigint][]; at: Date }[] = [
    { asset: "d", block: blocks.first, event: 1, settlement: "sD1", deltas: [["walkthrough", -40n], ["tom", 40n]], at: at(1.2) },
    { asset: "d", block: blocks.middle, event: 1, settlement: "sD2", deltas: [["walkthrough", -25n], ["tom", 25n]], at: at(1.7) },
    { asset: "d", block: blocks.third, event: 1, settlement: null, deltas: [["tom", -10n], ["stranger", 10n]], at: at(1.8) },
    // F'S REGISTER: Tom 20 and ANOTHER ENTITY'S issuer account 10 below the cursor; Tom 5 more above it.
    { asset: "f", block: 8_000_350n, event: 1, settlement: null, deltas: [["walkthrough", -30n], ["tom", 20n], ["riverside", 10n]], at: at(5.95) },
    { asset: "f", block: 8_000_500n, event: 1, settlement: null, deltas: [["walkthrough", -5n], ["tom", 5n]], at: at(6.0) },
  ];
  /** B's queue by age, oldest first: what the queue must read. */
  const byAgeOnB = ["sB2", "sB5", "sB1", "sB3", "sB4"] as const;
  const seats: [tenant: keyof typeof tenants, asset: keyof typeof assets, person: keyof typeof people, role: string, hours: number][] = [
    ["halford", "a", "martin", "issuer", 0.1],
    ["halford", "a", "martin", "mediator", 0.2],
    ["halford", "a", "tom", "auditor", 0.3],
    ["halford", "b", "martin", "issuer", 0.4],
    ["halford", "b", "priya", "mediator", 0.5],
    ["halford", "b", "priya", "auditor", 0.6],
    ["abc", "c", "priya", "mediator", 0.7],
    ["halford", "d", "martin", "issuer", 0.71],
    ["halford", "d", "martin", "mediator", 0.72],
    ["halford", "d", "tom", "auditor", 0.73],
    ["halford", "e", "martin", "issuer", 0.74],
    ["halford", "e", "martin", "mediator", 0.75],
    ["halford", "e", "tom", "auditor", 0.76],
    ["halford", "f", "tom", "auditor", 0.77],
    ["halford", "g", "tom", "auditor", 0.78],
  ];
  return {
    ns, at, tenants, people, entities, assets, onChainIds, chainReported, venue, participations, offerings, rulesets, orders, verdicts,
    refusedSettle, keys, encryption, accounts, settlements, insertOrder, byAgeOnB, seats, blocks, holdings,
  };
}

export type MediationWorld = ReturnType<typeof mediationWorld>;

const TENANT_TABLES = [
  // THE REGISTER FIRST: its rows name the settlements and the assets below.
  "chain_holdings_events",
  "chain_evidence",
  "chain_jobs",
  "chain_settlement_legs",
  "chain_settlements",
  "chain_investor_accounts",
  "chain_issuer_accounts",
  "chain_assets",
  "orders",
  "verdicts",
  "offerings",
  "participations",
  "invitations",
  "marketplaces",
  "seats",
  "assets",
  "legal_entities",
  "memberships",
];

/** Deletes the world by its tenants and its people. */
async function deleteWorld(owner: Pool, w: MediationWorld): Promise<void> {
  const tenantIds = Object.values(w.tenants).map((t) => t.id);
  for (const table of TENANT_TABLES) {
    await owner.query(`delete from ${table} where tenant_id = any($1::uuid[])`, [tenantIds]);
  }
  await owner.query(`delete from tenants where id = any($1::uuid[])`, [tenantIds]);
  await owner.query(`delete from users where id = any($1::uuid[])`, [Object.values(w.people).map((p) => p.id)]);
}

/**
 * Plants the world, after clearing anything a crashed run left under the same
 * marks — with A, B, D, E and F's on-chain ids where the caller asks, under
 * the gate only (R-6).
 */
export async function plantMediationWorld(owner: Pool, w: MediationWorld, options: { onChainIds?: boolean } = {}): Promise<void> {
  if (options.onChainIds && !UNDER_GATE) {
    throw new Error("the world's on-chain ids are planted under the gate only — a gateway's seat catalogue reads every id it finds (R-6)");
  }
  await deleteWorld(owner, w);
  const { tenants, people, entities, assets, venue, participations, offerings, orders, verdicts, keys, encryption, accounts, settlements, rulesets, at } = w;
  const H = tenants.halford.id;

  await owner.query(`insert into tenants (id, name, slug, created_at) values ($1, $2, $3, $4), ($5, $6, $7, $8)`, [
    H, tenants.halford.name, tenants.halford.slug, at(0),
    tenants.abc.id, tenants.abc.name, tenants.abc.slug, at(0),
  ]);
  for (const person of Object.values(people)) {
    await owner.query(`insert into users (id, email, display_name) values ($1, $2, $3)`, [person.id, person.email, person.display]);
  }
  await owner.query(`insert into memberships (tenant_id, user_id, role) values ($1, $2, 'owner')`, [tenants.abc.id, people.ade.id]);
  for (const [n, entity] of Object.values(entities).entries()) {
    await owner.query(
      `insert into legal_entities (id, tenant_id, legal_name, entity_kind, jurisdiction, registration_ref)
       values ($1, $2, $3, 'company', 'GB', $4)`,
      [entity.id, tenants[entity.tenant].id, entity.name, `${w.ns.code}${n}`],
    );
  }
  for (const [key, asset] of Object.entries(assets)) {
    const tenant = tenants[asset.tenant].id;
    await owner.query(
      `insert into assets (id, tenant_id, legal_entity_id, name, instrument_type, total_supply, created_at)
       values ($1, $2, $3, $4, $5, $6, $7)`,
      [asset.id, tenant, entities[asset.entity].id, asset.name, asset.kind, asset.supply.toString(), at(0)],
    );
    // NO ON-CHAIN ID unless asked, under the gate (R-6). The chain's own
    // supply, where the readback ran (C3's supply check), beside it.
    const reported = w.chainReported[key as keyof typeof assets];
    const onChainId = options.onChainIds ? (w.onChainIds[key as keyof typeof assets] ?? null) : null;
    await owner.query(
      `insert into chain_assets (id, tenant_id, asset_id, on_chain_asset_id, code, decimals, supply, chain_total_supply, burst_state, created_at)
       values ($1, $2, $3, $4, $5, 0, $6, $7, 'complete', $8)`,
      [asset.chainId, tenant, asset.id, onChainId === null ? null : onChainId.toString(), asset.code, asset.supply.toString(), reported === null ? null : reported.toString(), at(0)],
    );
  }
  for (const [tenant, asset, person, role, hours] of w.seats) {
    await owner.query(
      `insert into seats (tenant_id, asset_id, user_id, role, granted_by, granted_at) values ($1, $2, $3, $4, $5, $6)`,
      [tenants[tenant].id, assets[asset].id, people[person].id, role, tenant === "abc" ? people.ade.id : people.martin.id, at(hours)],
    );
  }
  await owner.query(`insert into marketplaces (id, tenant_id, name, slug) values ($1, $2, $3, $4)`, [venue.id, H, venue.name, venue.slug]);
  for (const p of Object.values(participations)) {
    const person = people[p.person];
    await owner.query(
      `insert into invitations (id, tenant_id, marketplace_id, email, token_hash, expires_at, status, invited_by, redeemed_at, redeemed_by, created_at)
       values ($1, $2, $3, $4, $5, $6, 'redeemed', $7, $8, $9, $8)`,
      [p.invitation, H, venue.id, person.email, `${w.ns.slug}-token-${p.person}`, at(720), people.martin.id, at(0.8), person.id],
    );
    await owner.query(
      `insert into participations (id, tenant_id, marketplace_id, user_id, invitation_id, investor_category, jurisdiction, verified_at, created_at)
       values ($1, $2, $3, $4, $5, 'professional', 'GB', $6, $6)`,
      [p.id, H, venue.id, person.id, p.invitation, at(0.9)],
    );
  }
  for (const [party, entity] of [["walkthrough", entities.walkthrough], ["riverside", entities.riverside]] as const) {
    await owner.query(
      `insert into chain_issuer_accounts (id, tenant_id, legal_entity_id, account_public_key, encryption_public_key, derivation_label, registered_at, created_at)
       values ($1, $2, $3, $4, $5, $6, $7, $7)`,
      [accounts[party], H, entity.id, keys[party], encryption[party], `issuer/${entity.id}`, at(0.9)],
    );
  }
  for (const party of ["tom", "ivy"] as const) {
    const p = participations[party];
    await owner.query(
      `insert into chain_investor_accounts (id, tenant_id, participation_id, account_public_key, encryption_public_key, derivation_label, registered_at, created_at)
       values ($1, $2, $3, $4, $5, $6, $7, $7)`,
      [accounts[party], H, p.id, keys[party], encryption[party], `investor/${p.id}`, at(0.9)],
    );
  }
  for (const offering of Object.values(offerings)) {
    await owner.query(
      `insert into offerings (id, tenant_id, asset_id, marketplace_id, name, status, price_per_token_minor, currency, tokens_offered, ruleset_version, created_at)
       values ($1, $2, $3, $4, $5, 'live', $6, 'GBP', 500, $7, $8)`,
      [offering.id, H, assets[offering.asset].id, venue.id, offering.name, offering.price.toString(), rulesets.order, at(1)],
    );
  }

  const verdict = async (v: { id: string; createdAt: Date }, values: { subject: string | null; action: string; allowed: boolean; reasons: string[]; ruleset: string | null; reference: string }) =>
    owner.query(
      `insert into verdicts (id, tenant_id, subject_id, action, allowed, reasons, ruleset_version, context, reference, created_at)
       values ($1, $2, $3, $4, $5, $6::jsonb, $7, '{}'::jsonb, $8, $9)`,
      [v.id, H, values.subject, values.action, values.allowed, JSON.stringify(values.reasons), values.ruleset, values.reference, v.createdAt],
    );
  for (const order of Object.values(orders)) {
    const offering = offerings[order.offering];
    const participation = participations[order.participation];
    await verdict(
      { id: order.verdict, createdAt: order.createdAt },
      { subject: people[participation.person].id, action: "INVEST", allowed: true, reasons: [], ruleset: rulesets.order, reference: `order.evaluated:${order.id}` },
    );
    await owner.query(
      `insert into orders (id, tenant_id, participation_id, offering_id, verdict_id, status, tokens, price_per_token_minor, currency, client_ref, created_at, decided_at)
       values ($1, $2, $3, $4, $5, 'accepted', $6, $7, 'GBP', $8, $9, $9)`,
      [order.id, H, participation.id, offering.id, order.verdict, order.tokens.toString(), offering.price.toString(), `${w.ns.slug}-${order.id}`, order.createdAt],
    );
  }
  await verdict(verdicts.vSettleB1, {
    subject: people.ivy.id, action: "SETTLE", allowed: true, reasons: [], ruleset: rulesets.settlement,
    reference: `settlement.judged:${settlements.sB1.id}`,
  });
  for (const [key, s] of [
    ["vSettleD1", settlements.sD1], ["vSettleE3", settlements.sE3],
    ["vSettleF1", settlements.sF1], ["vSettleF2", settlements.sF2], ["vSettleF3", settlements.sF3],
  ] as const) {
    const refused = (w.refusedSettle as readonly string[]).includes(key);
    await verdict(verdicts[key], {
      subject: people.tom.id, action: "SETTLE", allowed: !refused, reasons: refused ? ["ABOVE_LIMIT"] : [], ruleset: rulesets.settlement,
      reference: `settlement.judged:${s.id}`,
    });
  }
  for (const [key, s] of [
    ["vRefuseB2", settlements.sB2], ["vRefuseB3", settlements.sB3], ["vRefuseB5", settlements.sB5],
    ["vRefuseE4", settlements.sE4], ["vRefuseE5", settlements.sE5], ["vRefuseE6", settlements.sE6],
  ] as const) {
    await verdict(verdicts[key], {
      subject: null, action: "REFUSE_SETTLEMENT", allowed: false, reasons: ["UNKNOWN_COUNTERPARTY"], ruleset: null,
      reference: `settlement.refused:${s.id}`,
    });
  }

  for (const name of w.insertOrder) {
    const s = settlements[name];
    const asset = assets[s.asset];
    const tenant = tenants[asset.tenant].id;
    // THE LINKED VERDICT AND ITS LETTER: `invest` is the order's own, allowed —
    // the birth chain chore 1 gives every new settlement; a refusal says no.
    const linked =
      s.linked === null
        ? null
        : s.linked === "invest"
          ? { id: orders[s.order as Orders].verdict, allowed: true }
          : { id: verdicts[s.linked].id, allowed: s.linked.startsWith("vSettle") && !w.refusedSettle.includes(s.linked) };
    await owner.query(
      `insert into chain_settlements (id, tenant_id, origin, order_id, chain_asset_id, settlement_ref, domain_state, verdict_id, verdict_allowed,
                                      ingest_disposition, created_at, settled_at, rejected_at, reverted_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
      [
        s.id, tenant, s.origin, s.order === null ? null : orders[s.order].id, asset.chainId, Buffer.from(s.ref.slice(2), "hex"), s.state,
        linked?.id ?? null, linked?.allowed ?? null, s.disposition,
        s.createdAt, s.settledAt ?? null, s.rejectedAt ?? null, s.revertedAt ?? null,
      ],
    );
    for (const [legId, leg] of (s.leg ? [s.leg, ...(s.moreLegs ?? [])] : []).entries()) {
      await owner.query(
        `insert into chain_settlement_legs (tenant_id, settlement_id, leg_id, sender_account_key, receiver_account_key, amount,
                                            sender_status, receiver_status, mediator_status, sender_reverted_at, receiver_reverted_at, created_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [
          tenant, s.id, legId, keys[leg.from], keys[leg.to], leg.amount.toString(), leg.sender, leg.receiver, leg.mediator,
          leg.senderRevertedAt ?? null, leg.receiverRevertedAt ?? null, s.createdAt,
        ],
      );
    }
    for (const job of s.jobs ?? []) {
      await owner.query(
        `insert into chain_jobs (id, tenant_id, kind, domain_ref, state, settlement_id, attempts, last_error, created_at, last_attempt_at)
         values (coalesce($1::uuid, gen_random_uuid()), $2, $3, $4, $5, $6, $7, $8, $9, $9)`,
        [job.id ?? null, tenant, job.kind, job.side === null ? s.id : `${s.id}:${job.side}`, job.state, s.id, job.attempts, job.lastError, job.createdAt],
      );
    }
    for (const [n, row] of s.evidence.entries()) {
      const hash = Buffer.from(`${s.ref.slice(2, 58)}${n}${"0".repeat(7)}`, "hex");
      await owner.query(
        `insert into chain_evidence (tenant_id, settlement_id, step, extrinsic_hash, block_number, block_hash, events, observed_at, created_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $8)`,
        [tenant, s.id, row.step, hash, row.block.toString(), hash, row.events, row.observedAt],
      );
    }
  }
  await plantRegister(owner, w);
}

/** D's and F's registers (C3), planted after the settlements their rows name. */
async function plantRegister(owner: Pool, w: MediationWorld): Promise<void> {
  const tenant = w.tenants.halford.id;
  for (const row of w.holdings) {
    for (const [party, delta] of row.deltas) {
      await owner.query(
        `insert into chain_holdings_events (tenant_id, chain_asset_id, account_public_key, delta, settlement_id, block_number, event_index, observed_at, block_time, created_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $8, $8)`,
        [tenant, w.assets[row.asset].chainId, w.keys[party], delta.toString(), row.settlement === null ? null : w.settlements[row.settlement].id, row.block.toString(), row.event, row.at],
      );
    }
  }
}

/**
 * Sweeps the world and checks, BY ITS MARKS, that nothing of it remains — the
 * check broader than the delete (CLAUDE.md rule 3): a row this file planted
 * under a tenant the delete did not name still bears the prefix, the slug,
 * the address, the code or the reference bytes, and is counted.
 */
export async function sweepMediationWorld(owner: Pool, w: MediationWorld): Promise<Record<string, number>> {
  await deleteWorld(owner, w);
  const like = `${w.ns.prefix}-%`;
  const { rows } = await owner.query(
    `select (select count(*) from tenants where id::text like $1 or slug like $2)::int as tenants,
            (select count(*) from users where id::text like $1 or email like $3)::int as users,
            (select count(*) from chain_assets where id::text like $1 or code like $4)::int as chain_assets,
            (select count(*) from chain_settlements where id::text like $1 or encode(settlement_ref, 'hex') like $5)::int as settlements,
            (select count(*) from chain_investor_accounts where id::text like $1 or encode(account_public_key, 'hex') like $5)::int as investor_accounts,
            (select count(*) from chain_issuer_accounts where id::text like $1 or encode(account_public_key, 'hex') like $5)::int as issuer_accounts,
            (select count(*) from verdicts where id::text like $1)::int as verdicts,
            (select count(*) from orders where id::text like $1)::int as orders,
            (select count(*) from chain_holdings_events where encode(account_public_key, 'hex') like $5)::int as holdings,
            (select count(*) from chain_jobs where domain_ref like $1)::int as jobs`,
    [like, `${w.ns.slug}-%`, `%@${w.ns.domain}`, `${w.ns.code}%`, `${w.ns.prefix}%`],
  );
  return rows[0] as Record<string, number>;
}
