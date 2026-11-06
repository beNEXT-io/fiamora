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
 *
 * W1 GIVES B THE DESK'S FIRST WRITES — planted by `plantDeskWorld` ON TOP
 * of the base world, because B's two new offerings carry the mediator
 * requirement and its new cases carry referral, hold and decision rows, every
 * one of them migration 0058's: the C2 and C3 suites never call it and read
 * exactly the B they always read. B is the fixture's Riverside, which gains the
 * same offering and cases (the order's commit 7), so the gate's pictures and
 * these decoys show one world. Its seats gain a mediator who is also an
 * investor (Tom — I-6), a mediator whose seat a test revokes (Rae), an
 * auditor (Ivy); Kai mediates A and nothing on B; Martin stays B's issuer
 * alone. Three offerings — Series 2 requires a mediator, Series 1 does not,
 * and B's tranche was published before W1 (its two columns at their defaults)
 * — and ten cases, one for each thing the act must tell apart:
 *
 *   sReferred     referred · pending — Tom's 100 under Series 2: the act's target.
 *   sHeld         referred · pending — held by Priya until two hours from now.
 *   sHoldExpired  referred · pending — Ivy's; Priya's hold EXPIRED an hour ago.
 *   sAffirmed     referred · settled — decided by Priya (affirmed): the rules'
 *                 second run, her DECIDE_SETTLEMENT verdict linked, the
 *                 decision row, its mediate job done.
 *   sCleared      cleared · pending  — Series 1: the order's INVEST rides; the engine's.
 *   sBeforeW1     before W1 · pending — B's tranche; no referral row at all.
 *   sExternal     external · pending — raised by others; never the person's in W1.
 *   sLapsed       referred · pending — Lee's, whose verification has LAPSED:
 *                 the second run refuses, so an affirm meets the ratchet (I-14).
 *   sRefuseTarget referred · pending — Ivy's 50: the refusal's target, its
 *                 consideration posted at acceptance so the reversal mirrors it.
 *   sRefused      referred · reverted — refused by Priya: her verdict linked,
 *                 both sides' reverts done (both parties are ours, and both had
 *                 affirmed — I-7), the ledger's `order.refused` posted, the
 *                 order returned and `OrderReturned` on its stream (addendum 4, #2).
 *   sClearedPreW1 cleared · pending — accepted after W1 under B's tranche, which
 *                 was published before it: not required, and no reason pinned.
 *
 * And four decided by Priya, for what a decision still owes (W1, addendum 2):
 *
 *   sAffirmedQueued   affirmed · its mediate job queued, after a FAILED attempt
 *                     under the same reference — the failed row planted FIRST
 *                     and dated LATER, so a pick by heap or by newest reaches
 *                     it (rule 16): the live row is the job, the failed one history.
 *   sAffirmedFailed   affirmed · its only mediate job failed: the chain's answer.
 *   sAffirmedUnraised affirmed · no mediate job at all: the raise is owed.
 *   sRefusedOwed      refused · rejected, both reverts queued, and NO
 *                     `order.refused` posting: the money's return is owed.
 *
 * And two more of Ivy's, referred, pending and untouched, for addendum 3's
 * decoys — each stages its own past on its case:
 *
 *   sDeadAttempt      a dead attempt's verdict, left with no row (#1).
 *   sLapseAfterHold   held, then its investor's verification lapses (#4).
 */
import type { Pool } from "pg";
import { moneyFromMinorUnits, multiplyMoney, post } from "@/modules/ledger";
import { decidedEventReference, decidedReference, orderRefusedReference, returnedEventReference } from "@/modules/platform";
import { plantDefaultPolicy } from "@/db/__tests__/helpers";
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

type Party = "walkthrough" | "riverside" | "tom" | "ivy" | "lee" | "stranger";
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
  kind: "revert" | "ingest" | "affirm" | "mediate";
  side: "sender" | "receiver" | null;
  /** A `mediate` job's: the verdict its `<settlement>:<verdict>` reference names, and the intent it carries. */
  verdict?: string;
  params?: Record<string, string>;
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
    // W1: a mediator on A and nothing on B; a mediator on B whose seat a test revokes; an investor whose verification lapsed.
    kai: { id: id("0002", "06"), email: `kai@${ns.domain}`, display: "Kai K." as string | null },
    rae: { id: id("0002", "07"), email: `rae@${ns.domain}`, display: "Rae R." as string | null },
    lee: { id: id("0002", "08"), email: `lee@${ns.domain}`, display: "Lee L." as string | null },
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
    lee: bytes("b3"),
    stranger: bytes("ff"),
  };
  const encryption = { walkthrough: bytes("e1"), riverside: bytes("e2"), tom: bytes("e3"), ivy: bytes("e4"), lee: bytes("e5") };
  const accounts = {
    walkthrough: id("000e", "01"),
    riverside: id("000e", "02"),
    tom: id("000f", "01"),
    ivy: id("000f", "02"),
    lee: id("000f", "03"),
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
  const desk = deskWorld({ ns, id, at, ref, sixSteps, finalised, rulesetVersion: rulesets.order });
  const inbox = inboxWorld({ id, at, ref });
  return {
    ns, at, tenants, people, entities, assets, onChainIds, chainReported, venue, participations, offerings, rulesets, orders, verdicts,
    refusedSettle, keys, encryption, accounts, settlements, insertOrder, byAgeOnB, seats, blocks, holdings, desk, inbox,
  };
}

/** A leg both parties have affirmed and the mediator has not answered — where a referred case waits. */
const awaitingMediator = (from: Party, to: Party, amount: bigint): LegSpec => ({ from, to, amount, sender: "affirmed", receiver: "affirmed", mediator: "pending" });

/** The three steps a pending issuance has evidenced by the time both parties have affirmed. */
const affirmedSteps = (block: bigint, observedAt: Date): EvidenceSpec[] => [
  { step: "create_settlement", block, events: "SettlementCreated", observedAt },
  { step: "sender_affirmation", block: block + 1n, events: "SenderAffirmed", observedAt },
  { step: "receiver_affirmation", block: block + 2n, events: "ReceiverAffirmed", observedAt },
];

type DeskOrders =
  | "oReferred" | "oHeld" | "oHoldExpired" | "oAffirmed" | "oCleared" | "oBeforeW1" | "oLapsed" | "oRefuseTarget" | "oRefused"
  | "oClearedPreW1" | "oAffirmedQueued" | "oAffirmedFailed" | "oAffirmedUnraised" | "oRefusedOwed" | "oDeadAttempt" | "oLapseAfterHold";
type DeskSettlements =
  | "sReferred" | "sHeld" | "sHoldExpired" | "sAffirmed" | "sCleared" | "sBeforeW1" | "sExternal" | "sLapsed" | "sRefuseTarget" | "sRefused"
  | "sClearedPreW1" | "sAffirmedQueued" | "sAffirmedFailed" | "sAffirmedUnraised" | "sRefusedOwed" | "sDeadAttempt" | "sLapseAfterHold";
/** The person's verdicts the world plants — DECIDE_SETTLEMENT, one per decided case. */
type DecideVerdicts =
  | "vDecideAffirmed" | "vDecideRefused" | "vDecideAffirmedQueued" | "vDecideAffirmedFailed" | "vDecideAffirmedUnraised" | "vDecideRefusedOwed";
/** A desk case: a settlement spec on B naming a desk order, and the verdict linked on its row. */
type DeskSettlementSpec = Omit<SettlementSpec, "asset" | "order" | "linked"> & {
  order: DeskOrders | null;
  /** The order's own INVEST (`invest`) — a cleared or pre-W1 birth — or a person's decision, or none: a referred birth. */
  linked: "invest" | DecideVerdicts | null;
};

/**
 * W1'S DESK ON B — everything `plantDeskWorld` plants. The requirement's
 * reason is the issuer's own words, either way; B's tranche has none, because
 * it was published before W1 and the columns' defaults are exactly what such
 * an offering holds. The holds run on the REAL clock, not the world's: "held
 * until" and "expired" are judged against the page's now, so one hold ends two
 * hours ahead of it and the other ended an hour behind, whatever `t0` a file
 * chose. Every id is in a group or a span the base world leaves alone (rule 27).
 */
function deskWorld(w: {
  ns: WorldNamespace;
  id: (group: string, n: string) => string;
  at: (hours: number) => Date;
  ref: (n: string) => string;
  sixSteps: (block: bigint, observedAt: Date, without?: readonly string[]) => EvidenceSpec[];
  finalised: (from: Party, to: Party, amount: bigint) => LegSpec;
  rulesetVersion: string;
}) {
  const { ns, id, at, ref } = w;
  const offerings = {
    required: {
      id: id("0009", "11"), name: `${ns.name} B Series 2`, price: 250n, tokens: 400n, publishedAt: at(1.0),
      required: true, reason: "this offering's regime requires a review of every subscription",
    },
    notRequired: {
      id: id("0009", "12"), name: `${ns.name} B Series 1`, price: 250n, tokens: 100n, publishedAt: at(0.95),
      required: false, reason: "this offering's regime asks for no review of a subscription",
    },
  };
  /** VERIFIED ONCE, LAPSED SINCE: the order-time verdict allowed him; the settlement-time run will not. */
  const lee = { id: id("0008", "03"), invitation: id("0007", "03"), person: "lee" as const };
  /** `beforeW1` is the base world's B tranche — published before W1, its columns at their defaults. */
  type Offering = keyof typeof offerings | "beforeW1";
  type Participation = "tom" | "ivy" | "lee";
  const orders: Record<DeskOrders, { id: string; offering: Offering; participation: Participation; tokens: bigint; createdAt: Date; verdict: string }> = {
    oReferred: { id: id("000a", "11"), offering: "required", participation: "tom", tokens: 100n, createdAt: at(2.0), verdict: id("000b", "21") },
    oHeld: { id: id("000a", "12"), offering: "required", participation: "tom", tokens: 20n, createdAt: at(2.1), verdict: id("000b", "22") },
    oHoldExpired: { id: id("000a", "13"), offering: "required", participation: "ivy", tokens: 30n, createdAt: at(2.2), verdict: id("000b", "23") },
    oAffirmed: { id: id("000a", "14"), offering: "required", participation: "tom", tokens: 40n, createdAt: at(1.5), verdict: id("000b", "24") },
    oCleared: { id: id("000a", "15"), offering: "notRequired", participation: "tom", tokens: 10n, createdAt: at(2.4), verdict: id("000b", "25") },
    oBeforeW1: { id: id("000a", "16"), offering: "beforeW1", participation: "tom", tokens: 15n, createdAt: at(1.2), verdict: id("000b", "26") },
    oRefused: { id: id("000a", "17"), offering: "required", participation: "ivy", tokens: 60n, createdAt: at(1.3), verdict: id("000b", "27") },
    oLapsed: { id: id("000a", "18"), offering: "required", participation: "lee", tokens: 25n, createdAt: at(2.6), verdict: id("000b", "28") },
    oRefuseTarget: { id: id("000a", "19"), offering: "required", participation: "ivy", tokens: 50n, createdAt: at(2.7), verdict: id("000b", "29") },
    oClearedPreW1: { id: id("000a", "1a"), offering: "beforeW1", participation: "tom", tokens: 12n, createdAt: at(2.8), verdict: id("000b", "2e") },
    oAffirmedQueued: { id: id("000a", "1c"), offering: "required", participation: "tom", tokens: 6n, createdAt: at(3.0), verdict: id("000b", "30") },
    oAffirmedFailed: { id: id("000a", "1d"), offering: "required", participation: "tom", tokens: 7n, createdAt: at(3.1), verdict: id("000b", "31") },
    oAffirmedUnraised: { id: id("000a", "1e"), offering: "required", participation: "tom", tokens: 8n, createdAt: at(3.2), verdict: id("000b", "32") },
    oRefusedOwed: { id: id("000a", "1f"), offering: "required", participation: "ivy", tokens: 9n, createdAt: at(3.3), verdict: id("000b", "33") },
    // ADDENDUM 3's TWO: a case a dead attempt left a verdict on (#1), and one held before its investor's verification lapsed (#4).
    oDeadAttempt: { id: id("000a", "20"), offering: "required", participation: "ivy", tokens: 11n, createdAt: at(3.4), verdict: id("000b", "3c") },
    oLapseAfterHold: { id: id("000a", "21"), offering: "required", participation: "ivy", tokens: 13n, createdAt: at(3.5), verdict: id("000b", "3d") },
  };
  /** The two decided cases' verdicts: the rules' second run, then the person's decision the key signed against. */
  const verdicts = {
    vSettleAffirmed: { id: id("000b", "2a"), createdAt: at(1.6) },
    vDecideAffirmed: { id: id("000b", "2b"), createdAt: at(1.65) },
    vSettleRefused: { id: id("000b", "2c"), createdAt: at(1.4) },
    vDecideRefused: { id: id("000b", "2d"), createdAt: at(1.45) },
    vSettleAffirmedQueued: { id: id("000b", "34"), createdAt: at(3.03) },
    vDecideAffirmedQueued: { id: id("000b", "38"), createdAt: at(3.04) },
    vSettleAffirmedFailed: { id: id("000b", "35"), createdAt: at(3.11) },
    vDecideAffirmedFailed: { id: id("000b", "39"), createdAt: at(3.12) },
    vSettleAffirmedUnraised: { id: id("000b", "36"), createdAt: at(3.21) },
    vDecideAffirmedUnraised: { id: id("000b", "3a"), createdAt: at(3.22) },
    vSettleRefusedOwed: { id: id("000b", "37"), createdAt: at(3.31) },
    vDecideRefusedOwed: { id: id("000b", "3b"), createdAt: at(3.32) },
  };
  /** Two gateway errors, each one line under 160 characters — quoted whole. */
  const errors = {
    notReady: "submit mediator_affirmation: the node answered 1010 (Invalid Transaction): the settlement is not yet affirmed by both parties",
    noSeat: "submit mediator_affirmation: the node answered 1010 (Invalid Transaction): the mediator key holds no seat on this asset",
  };
  const mediateJob = (verdict: { id: string }, outcome: "approved" | "rejected", job: Omit<JobSpec, "kind" | "side" | "verdict" | "params">): JobSpec => ({
    kind: "mediate", side: null, verdict: verdict.id, params: { verdictId: verdict.id, outcome }, ...job,
  });
  const settlements: Record<DeskSettlements, DeskSettlementSpec> = {
    sReferred: {
      id: id("000c", "41"), ref: ref("41"), origin: "platform", state: "pending", disposition: null, order: "oReferred", linked: null,
      createdAt: at(2.05), leg: awaitingMediator("riverside", "tom", 100n), evidence: affirmedSteps(8_300_010n, at(2.06)),
    },
    sHeld: {
      id: id("000c", "42"), ref: ref("42"), origin: "platform", state: "pending", disposition: null, order: "oHeld", linked: null,
      createdAt: at(2.15), leg: awaitingMediator("riverside", "tom", 20n), evidence: affirmedSteps(8_300_020n, at(2.16)),
    },
    sHoldExpired: {
      id: id("000c", "43"), ref: ref("43"), origin: "platform", state: "pending", disposition: null, order: "oHoldExpired", linked: null,
      createdAt: at(2.25), leg: awaitingMediator("riverside", "ivy", 30n), evidence: affirmedSteps(8_300_030n, at(2.26)),
    },
    sAffirmed: {
      id: id("000c", "44"), ref: ref("44"), origin: "platform", state: "settled", disposition: null, order: "oAffirmed", linked: "vDecideAffirmed",
      createdAt: at(1.55), settledAt: at(1.9), leg: w.finalised("riverside", "tom", 40n), evidence: w.sixSteps(8_300_040n, at(1.7)),
      jobs: [mediateJob(verdicts.vDecideAffirmed, "approved", { state: "done", attempts: 1, lastError: null, createdAt: at(1.66) })],
    },
    sCleared: {
      id: id("000c", "45"), ref: ref("45"), origin: "platform", state: "pending", disposition: null, order: "oCleared", linked: "invest",
      createdAt: at(2.45), leg: awaitingMediator("riverside", "tom", 10n), evidence: affirmedSteps(8_300_050n, at(2.46)),
    },
    sBeforeW1: {
      id: id("000c", "46"), ref: ref("46"), origin: "platform", state: "pending", disposition: null, order: "oBeforeW1", linked: "invest",
      createdAt: at(1.25), leg: awaitingMediator("riverside", "tom", 15n), evidence: affirmedSteps(8_300_060n, at(1.26)),
    },
    sExternal: {
      id: id("000c", "47"), ref: ref("47"), origin: "external", state: "pending", disposition: "recorded", order: null, linked: null,
      createdAt: at(2.5), leg: { from: "tom", to: "stranger", amount: 5n, sender: "affirmed", receiver: "pending", mediator: "pending" },
      evidence: [{ step: "sender_affirmation", block: 8_300_070n, events: "SenderAffirmed", observedAt: at(2.51) }],
    },
    sLapsed: {
      id: id("000c", "48"), ref: ref("48"), origin: "platform", state: "pending", disposition: null, order: "oLapsed", linked: null,
      createdAt: at(2.65), leg: awaitingMediator("riverside", "lee", 25n), evidence: affirmedSteps(8_300_080n, at(2.66)),
    },
    sRefuseTarget: {
      id: id("000c", "49"), ref: ref("49"), origin: "platform", state: "pending", disposition: null, order: "oRefuseTarget", linked: null,
      createdAt: at(2.75), leg: awaitingMediator("riverside", "ivy", 50n), evidence: affirmedSteps(8_300_090n, at(2.76)),
    },
    sRefused: {
      id: id("000c", "4a"), ref: ref("4a"), origin: "platform", state: "reverted", disposition: null, order: "oRefused", linked: "vDecideRefused",
      createdAt: at(1.35), rejectedAt: at(1.6), revertedAt: at(1.8),
      leg: {
        from: "riverside", to: "ivy", amount: 60n, sender: "affirmed", receiver: "affirmed", mediator: "rejected",
        senderRevertedAt: at(1.8), receiverRevertedAt: at(1.82),
      },
      evidence: [
        ...affirmedSteps(8_300_100n, at(1.36)),
        { step: "mediator_affirmation", block: 8_300_103n, events: "SettlementStatusUpdated, ConfidentialAssets(MediatorRejected", observedAt: at(1.6) },
        { step: "sender_revert_affirmation", block: 8_300_104n, events: "AccountStateLeafInserted, ConfidentialAssets(SenderAffirmationReverted", observedAt: at(1.8) },
        { step: "receiver_revert_affirmation", block: 8_300_105n, events: "ConfidentialAssets(ReceiverAffirmationReverted", observedAt: at(1.82) },
      ],
      jobs: [
        mediateJob(verdicts.vDecideRefused, "rejected", { state: "done", attempts: 1, lastError: null, createdAt: at(1.46) }),
        { kind: "revert", side: "sender", state: "done", attempts: 1, lastError: null, createdAt: at(1.61) },
        { kind: "revert", side: "receiver", state: "done", attempts: 1, lastError: null, createdAt: at(1.62) },
      ],
    },
    sClearedPreW1: {
      id: id("000c", "4b"), ref: ref("4b"), origin: "platform", state: "pending", disposition: null, order: "oClearedPreW1", linked: "invest",
      createdAt: at(2.85), leg: awaitingMediator("riverside", "tom", 12n), evidence: affirmedSteps(8_300_110n, at(2.86)),
    },
    sAffirmedQueued: {
      // THE FAILED ATTEMPT LINKED THE VERDICT BEFORE IT FAILED TO SIGN; the live job signs it next.
      id: id("000c", "4c"), ref: ref("4c"), origin: "platform", state: "pending", disposition: null, order: "oAffirmedQueued", linked: "vDecideAffirmedQueued",
      createdAt: at(3.02), leg: awaitingMediator("riverside", "tom", 6n), evidence: affirmedSteps(8_300_120n, at(3.025)),
      jobs: [
        // THE DECOY FIRST AND LATER (rule 16): heap order and newest-first both reach the failed row.
        mediateJob(verdicts.vDecideAffirmedQueued, "approved", { state: "failed", attempts: 3, lastError: errors.notReady, createdAt: at(3.08) }),
        mediateJob(verdicts.vDecideAffirmedQueued, "approved", { state: "queued", attempts: 0, lastError: null, createdAt: at(3.05) }),
      ],
    },
    sAffirmedFailed: {
      id: id("000c", "4d"), ref: ref("4d"), origin: "platform", state: "pending", disposition: null, order: "oAffirmedFailed", linked: "vDecideAffirmedFailed",
      createdAt: at(3.105), leg: awaitingMediator("riverside", "tom", 7n), evidence: affirmedSteps(8_300_140n, at(3.106)),
      jobs: [mediateJob(verdicts.vDecideAffirmedFailed, "approved", { state: "failed", attempts: 3, lastError: errors.noSeat, createdAt: at(3.13) })],
    },
    sAffirmedUnraised: {
      id: id("000c", "4e"), ref: ref("4e"), origin: "platform", state: "pending", disposition: null, order: "oAffirmedUnraised", linked: null,
      createdAt: at(3.205), leg: awaitingMediator("riverside", "tom", 8n), evidence: affirmedSteps(8_300_150n, at(3.206)),
    },
    sRefusedOwed: {
      id: id("000c", "4f"), ref: ref("4f"), origin: "platform", state: "rejected", disposition: null, order: "oRefusedOwed", linked: "vDecideRefusedOwed",
      createdAt: at(3.305), rejectedAt: at(3.36), leg: { from: "riverside", to: "ivy", amount: 9n, sender: "affirmed", receiver: "affirmed", mediator: "rejected" },
      evidence: [
        ...affirmedSteps(8_300_130n, at(3.306)),
        { step: "mediator_affirmation", block: 8_300_133n, events: "SettlementStatusUpdated, ConfidentialAssets(MediatorRejected", observedAt: at(3.36) },
      ],
      jobs: [
        mediateJob(verdicts.vDecideRefusedOwed, "rejected", { state: "done", attempts: 1, lastError: null, createdAt: at(3.33) }),
        { kind: "revert", side: "sender", state: "queued", attempts: 0, lastError: null, createdAt: at(3.37) },
        { kind: "revert", side: "receiver", state: "queued", attempts: 0, lastError: null, createdAt: at(3.37) },
      ],
    },
    // ADDENDUM 3: referred, pending, undecided and unheld — each decoy stages its own past on it.
    sDeadAttempt: {
      id: id("000c", "50"), ref: ref("50"), origin: "platform", state: "pending", disposition: null, order: "oDeadAttempt", linked: null,
      createdAt: at(3.45), leg: awaitingMediator("riverside", "ivy", 11n), evidence: affirmedSteps(8_300_160n, at(3.46)),
    },
    sLapseAfterHold: {
      id: id("000c", "51"), ref: ref("51"), origin: "platform", state: "pending", disposition: null, order: "oLapseAfterHold", linked: null,
      createdAt: at(3.55), leg: awaitingMediator("riverside", "ivy", 13n), evidence: affirmedSteps(8_300_170n, at(3.56)),
    },
  };
  /** Inserted in an order that is neither their age nor their ids' (rule 16). */
  const insertOrder: readonly DeskSettlements[] = [
    "sBeforeW1", "sRefuseTarget", "sLapseAfterHold", "sAffirmedUnraised", "sAffirmed", "sReferred", "sRefusedOwed", "sExternal", "sClearedPreW1",
    "sRefused", "sDeadAttempt", "sAffirmedQueued", "sHoldExpired", "sLapsed", "sAffirmedFailed", "sHeld", "sCleared",
  ];
  /**
   * B's new seats, with their ids. Priya's mediator seat on B is the base
   * world's, and the holds and decisions below name it by looking it up.
   */
  const seats = {
    tomMediatorB: { id: id("0012", "01"), asset: "b" as const, person: "tom" as const, role: "mediator", hours: 0.8 },
    raeMediatorB: { id: id("0012", "02"), asset: "b" as const, person: "rae" as const, role: "mediator", hours: 0.81 },
    ivyAuditorB: { id: id("0012", "03"), asset: "b" as const, person: "ivy" as const, role: "auditor", hours: 0.82 },
    kaiMediatorA: { id: id("0012", "04"), asset: "a" as const, person: "kai" as const, role: "mediator", hours: 0.83 },
  };
  const now = Date.now();
  const holds = {
    live: {
      id: id("0014", "01"), settlement: "sHeld" as const, reason: "HOLD_AWAITING_DOCUMENTS", note: "asked for the source of funds",
      createdAt: new Date(now - 3_600_000), expiresAt: new Date(now + 2 * 3_600_000),
    },
    expired: {
      id: id("0014", "02"), settlement: "sHoldExpired" as const, reason: "HOLD_AWAITING_COUNTERPARTY", note: "waiting on the registrar",
      createdAt: new Date(now - 4 * 3_600_000), expiresAt: new Date(now - 3_600_000),
    },
  };
  /** Every evaluation the requirement made at acceptance — B's tranche's order has none: it was accepted before W1. */
  const referrals: Record<Exclude<DeskOrders, "oBeforeW1">, { id: string; outcome: "referred" | "cleared" }> = {
    oReferred: { id: id("0013", "01"), outcome: "referred" },
    oHeld: { id: id("0013", "02"), outcome: "referred" },
    oHoldExpired: { id: id("0013", "03"), outcome: "referred" },
    oAffirmed: { id: id("0013", "04"), outcome: "referred" },
    oCleared: { id: id("0013", "05"), outcome: "cleared" },
    oRefused: { id: id("0013", "07"), outcome: "referred" },
    oLapsed: { id: id("0013", "08"), outcome: "referred" },
    oRefuseTarget: { id: id("0013", "09"), outcome: "referred" },
    oClearedPreW1: { id: id("0013", "0a"), outcome: "cleared" },
    oAffirmedQueued: { id: id("0013", "0c"), outcome: "referred" },
    oAffirmedFailed: { id: id("0013", "0d"), outcome: "referred" },
    oAffirmedUnraised: { id: id("0013", "0e"), outcome: "referred" },
    oRefusedOwed: { id: id("0013", "0f"), outcome: "referred" },
    oDeadAttempt: { id: id("0013", "10"), outcome: "referred" },
    oLapseAfterHold: { id: id("0013", "11"), outcome: "referred" },
  };
  /** Every decision is Priya's, under her mediator seat on B; each names its second run and its own verdict. */
  const decisions = {
    sAffirmed: {
      id: id("0015", "01"), settleVerdict: "vSettleAffirmed", verdict: "vDecideAffirmed", act: "affirm", reason: "DECISION_REVIEWED_NO_CONCERN",
      note: "checked against the register", decidedAt: at(1.65),
    },
    sRefused: {
      id: id("0015", "02"), settleVerdict: "vSettleRefused", verdict: "vDecideRefused", act: "refuse", reason: "DECISION_SOURCE_OF_FUNDS_UNCLEAR",
      note: "the source of funds was not shown", decidedAt: at(1.45),
    },
    sAffirmedQueued: {
      id: id("0015", "03"), settleVerdict: "vSettleAffirmedQueued", verdict: "vDecideAffirmedQueued", act: "affirm", reason: "DECISION_COUNTERPARTY_KNOWN",
      note: "known to the registrar", decidedAt: at(3.04),
    },
    sAffirmedFailed: {
      id: id("0015", "04"), settleVerdict: "vSettleAffirmedFailed", verdict: "vDecideAffirmedFailed", act: "affirm", reason: "DECISION_AMOUNT_JUSTIFIED",
      note: "within the investor's stated means", decidedAt: at(3.12),
    },
    sAffirmedUnraised: {
      id: id("0015", "05"), settleVerdict: "vSettleAffirmedUnraised", verdict: "vDecideAffirmedUnraised", act: "affirm", reason: "DECISION_REVIEWED_NO_CONCERN",
      note: "nothing of concern", decidedAt: at(3.22),
    },
    sRefusedOwed: {
      id: id("0015", "06"), settleVerdict: "vSettleRefusedOwed", verdict: "vDecideRefusedOwed", act: "refuse", reason: "DECISION_SANCTIONS_CONCERN",
      note: "a name close to one on the list", decidedAt: at(3.32),
    },
  } satisfies Partial<Record<DeskSettlements, {
    id: string; settleVerdict: keyof typeof verdicts; verdict: DecideVerdicts; act: "affirm" | "refuse"; reason: string; note: string; decidedAt: Date;
  }>>;
  return { offerings, lee, orders, verdicts, errors, settlements, insertOrder, seats, holds, referrals, decisions };
}

type InboxOrders = "oInboxE" | "oInboxRejected" | "oInboxCarries";
type InboxSettlements = "sInboxE" | "sInboxRejected" | "sInboxCarries";
/** An Inbox case: a settlement on A or E naming an Inbox order, and whether it was born carrying the order's own INVEST. */
type InboxSettlementSpec = Omit<SettlementSpec, "asset" | "order" | "linked"> & { asset: "a" | "e"; order: InboxOrders; linked: "invest" | null };

/**
 * W3'S INBOX, ON TOP OF W1'S DESK — everything `plantInboxWorld` plants. The
 * Inbox reads one operator's settlements across the assets a person mediates
 * (W3 §2), so the world needs a person who mediates TWO of Halford's assets,
 * a third asset holding a case they do not, and the cases `gateOf`'s
 * predicate must leave out (addendum 1, ruling 8):
 *
 *   Priya gains a mediator seat on A, beside B's: her Inbox spans A and B.
 *   oA1 gains its referral — A's sA1, pending and undecided, is referred.
 *   sInboxE        referred · pending on E, where Martin mediates and Priya does not —
 *                  THE OLDEST CASE OF ALL, so an Inbox that dropped its asset
 *                  filter would put it first (rule 16: the decoy wins).
 *   sInboxRejected referred · REJECTED on A, undecided — the chain said no
 *                  before a person did: older than every row Priya should see.
 *   sInboxCarries  referred · pending on A, born carrying its order's INVEST
 *                  (R-16): never a person's act, so never listed or counted.
 *
 * And the standing W3's shell reads by: Martin OWNS Halford, Rae is its ADMIN,
 * Lee a plain MEMBER (no seat at all). The base world gives Halford no
 * membership, and the C2, C3, W1 and W2 suites never call this, so they read
 * exactly the world they always read.
 */
function inboxWorld(w: { id: (group: string, n: string) => string; at: (hours: number) => Date; ref: (n: string) => string }) {
  const { id, at, ref } = w;
  const orders: Record<InboxOrders, { id: string; asset: "a" | "e"; participation: "tom" | "ivy"; tokens: bigint; createdAt: Date; verdict: string }> = {
    oInboxE: { id: id("000a", "30"), asset: "e", participation: "ivy", tokens: 3n, createdAt: at(0.3), verdict: id("000b", "40") },
    oInboxRejected: { id: id("000a", "31"), asset: "a", participation: "tom", tokens: 4n, createdAt: at(0.38), verdict: id("000b", "41") },
    oInboxCarries: { id: id("000a", "32"), asset: "a", participation: "ivy", tokens: 5n, createdAt: at(0.43), verdict: id("000b", "42") },
  };
  const settlements: Record<InboxSettlements, InboxSettlementSpec> = {
    sInboxE: {
      id: id("000c", "60"), ref: ref("60"), asset: "e", origin: "platform", state: "pending", disposition: null, order: "oInboxE", linked: null,
      createdAt: at(0.35), leg: awaitingMediator("riverside", "ivy", 3n), evidence: affirmedSteps(8_400_010n, at(0.36)),
    },
    sInboxRejected: {
      id: id("000c", "61"), ref: ref("61"), asset: "a", origin: "platform", state: "rejected", disposition: null, order: "oInboxRejected", linked: null,
      createdAt: at(0.4), rejectedAt: at(0.48),
      leg: { from: "walkthrough", to: "tom", amount: 4n, sender: "affirmed", receiver: "affirmed", mediator: "rejected" },
      evidence: affirmedSteps(8_400_020n, at(0.41)),
    },
    sInboxCarries: {
      id: id("000c", "62"), ref: ref("62"), asset: "a", origin: "platform", state: "pending", disposition: null, order: "oInboxCarries", linked: "invest",
      createdAt: at(0.45), leg: awaitingMediator("walkthrough", "ivy", 5n), evidence: affirmedSteps(8_400_030n, at(0.46)),
    },
  };
  /** Every referral is `referred`: oA1's, and the three Inbox cases'. */
  const referrals: Record<"oA1" | InboxOrders, string> = {
    oA1: id("0013", "20"),
    oInboxE: id("0013", "21"),
    oInboxRejected: id("0013", "22"),
    oInboxCarries: id("0013", "23"),
  };
  const seats = {
    priyaMediatorA: { id: id("0012", "10"), asset: "a" as const, person: "priya" as const, role: "mediator", hours: 0.84 },
  };
  const memberships: [person: "martin" | "rae" | "lee", role: "owner" | "admin" | "member"][] = [
    ["martin", "owner"],
    ["rae", "admin"],
    ["lee", "member"],
  ];
  return { orders, settlements, referrals, seats, memberships };
}

export type MediationWorld = ReturnType<typeof mediationWorld>;

const TENANT_TABLES = [
  // W2's AUDITOR ROWS FIRST: each names its seat, its asset and, for an exception, its settlement.
  "exceptions",
  "attestations",
  // W1's DESK ROWS: a decision names its verdict and its seat, a hold its seat, a referral its order.
  "decisions",
  "holds",
  // A PERSON'S HAND (chain chore 4, 0063): it names a settlement, a seat and a
  // verdict, and is laid by the same acts as the two rows above it.
  "chain_mediation_hands",
  "referrals",
  // What the desk's act writes beside them: its events and the refusal's reversal.
  "events",
  "ledger_entries",
  "ledger_accounts",
  // THE REGISTER: its rows name the settlements and the assets below.
  "chain_holdings_events",
  "chain_evidence",
  "chain_jobs",
  "chain_settlement_legs",
  "chain_settlements",
  "chain_investor_accounts",
  "chain_issuer_accounts",
  // R1c: the platform's seat on a chain asset names that asset — a file that plants one beside the world
  // (`console-reads.test.ts`) is swept with it.
  "chain_asset_seats",
  "chain_assets",
  "orders",
  "verdicts",
  "offerings",
  "rulesets",
  "participations",
  "invitations",
  "marketplaces",
  // W3 (0060): a seat invitation names its asset and the seat it became.
  "seat_invitations",
  "seats",
  // W4 (0064): a policy names its asset.
  "asset_policies",
  "assets",
  "legal_entities",
  "memberships",
];

/**
 * Deletes the world by its tenants and its people. A table not yet migrated
 * holds no row of anyone's and is passed over — which is what lets the W1
 * decoys' red commit, before 0058 exists, leave every other suite green.
 */
async function deleteWorld(owner: Pool, w: MediationWorld): Promise<void> {
  const tenantIds = Object.values(w.tenants).map((t) => t.id);
  for (const table of TENANT_TABLES) {
    const { rows } = await owner.query<{ present: boolean }>(`select to_regclass($1) is not null as present`, [`public.${table}`]);
    if (!rows[0]?.present) continue;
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
    // W4 (addendum 1, A): the asset's v1, as 0064 would have written it — `permit`, the platform's.
    await plantDefaultPolicy(owner, { tenantId: tenant, assetId: asset.id, createdAt: at(0) });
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

  const verdict = (v: { id: string; createdAt: Date }, values: VerdictValues) => plantVerdict(owner, H, v, values);
  for (const order of Object.values(orders)) {
    await plantOrder(owner, w, order, offerings[order.offering], participations[order.participation]);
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
    await plantSettlement(owner, w, s, { tenant, chainAssetId: asset.chainId, orderId: s.order === null ? null : orders[s.order].id, linked });
  }
  await plantRegister(owner, w);
}

type VerdictValues = {
  subject: string | null;
  action: string;
  allowed: boolean;
  reasons: string[];
  ruleset: string | null;
  reference: string;
  context?: Record<string, unknown>;
};

/** One verdict row, as `recordVerdict` would have written it. */
async function plantVerdict(owner: Pool, tenant: string, v: { id: string; createdAt: Date }, values: VerdictValues): Promise<void> {
  await owner.query(
    `insert into verdicts (id, tenant_id, subject_id, action, allowed, reasons, ruleset_version, context, reference, created_at)
     values ($1, $2, $3, $4, $5, $6::jsonb, $7, $8::jsonb, $9, $10)`,
    [
      v.id, tenant, values.subject, values.action, values.allowed, JSON.stringify(values.reasons), values.ruleset,
      JSON.stringify(values.context ?? {}), values.reference, v.createdAt,
    ],
  );
}

/** One accepted order and its order-time verdict (INVEST, allowed) — the base world's and the desk's. */
async function plantOrder(
  owner: Pool,
  w: MediationWorld,
  order: { id: string; verdict: string; tokens: bigint; createdAt: Date },
  offering: { id: string; price: bigint },
  participation: { id: string; person: keyof MediationWorld["people"] },
): Promise<void> {
  const H = w.tenants.halford.id;
  await plantVerdict(owner, H, { id: order.verdict, createdAt: order.createdAt }, {
    subject: w.people[participation.person].id, action: "INVEST", allowed: true, reasons: [], ruleset: w.rulesets.order,
    reference: `order.evaluated:${order.id}`,
  });
  await owner.query(
    `insert into orders (id, tenant_id, participation_id, offering_id, verdict_id, status, tokens, price_per_token_minor, currency, client_ref, created_at, decided_at)
     values ($1, $2, $3, $4, $5, 'accepted', $6, $7, 'GBP', $8, $9, $9)`,
    [order.id, H, participation.id, offering.id, order.verdict, order.tokens.toString(), offering.price.toString(), `${w.ns.slug}-${order.id}`, order.createdAt],
  );
}

/** One settlement — its row, its legs, its jobs, its evidence: the base world's and the desk's, one writer. */
async function plantSettlement(
  owner: Pool,
  w: MediationWorld,
  s: Omit<SettlementSpec, "asset" | "order" | "linked">,
  where: { tenant: string; chainAssetId: string; orderId: string | null; linked: { id: string; allowed: boolean } | null },
): Promise<void> {
  const { keys } = w;
  const { tenant, linked } = where;
  await owner.query(
    `insert into chain_settlements (id, tenant_id, origin, order_id, chain_asset_id, settlement_ref, domain_state, verdict_id, verdict_allowed,
                                    ingest_disposition, created_at, settled_at, rejected_at, reverted_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
    [
      s.id, tenant, s.origin, where.orderId, where.chainAssetId, Buffer.from(s.ref.slice(2), "hex"), s.state,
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
    // A `mediate` keys on its settlement and its verdict (`seam.mediate`); a revert or an affirm on its side.
    const domainRef = job.verdict ? `${s.id}:${job.verdict}` : job.side === null ? s.id : `${s.id}:${job.side}`;
    // A FAILED JOB AS THE GATEWAY LEAVES ONE (chain chore 4's review): `jobs::failed` always schedules its retry, and a
    // failed row with none is one that ended — a yield — which the count of failing jobs leaves out.
    await owner.query(
      `insert into chain_jobs (id, tenant_id, kind, domain_ref, params, state, settlement_id, attempts, last_error, created_at, last_attempt_at, next_attempt_at)
       values (coalesce($1::uuid, gen_random_uuid()), $2, $3, $4, $5::jsonb, $6, $7, $8, $9, $10, $10,
               case when $6 = 'failed' then $10::timestamptz + interval '30 seconds' end)`,
      [job.id ?? null, tenant, job.kind, domainRef, job.params ? JSON.stringify(job.params) : null, job.state, s.id, job.attempts, job.lastError, job.createdAt],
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

/**
 * W1'S DESK, PLANTED ON TOP OF THE BASE WORLD — `plantMediationWorld` first.
 * The ruleset the offerings pin (the rules' second run resolves it), B's new
 * seats, the lapsed investor, B's two new offerings with the event that pinned
 * each, the orders with the consideration posted at acceptance, the referrals,
 * the cases, their holds and their decisions. Every desk row is migration
 * 0058's or rides beside one, so before 0058 this throws at its first: the
 * decoys' own red, and nobody else's.
 */
export async function plantDeskWorld(owner: Pool, w: MediationWorld): Promise<void> {
  const { tenants, people, assets, venue, rulesets, keys, encryption, accounts, desk, at } = w;
  const H = tenants.halford.id;

  // THE RULESET EVERY OFFERING IN THE WORLD PINS, in its compiled shape — the
  // rules' second run resolves it. It admits the world's own investors: their
  // category is read from the rows planted above, never retyped (B19a — one
  // vocabulary, and it is `compliance`'s).
  const { rows: admitted } = await owner.query<{ category: string }>(
    `select distinct investor_category as category from participations where id = any($1::uuid[])`,
    [[w.participations.tom.id, w.participations.ivy.id]],
  );
  const definition = {
    allowedJurisdictions: ["GB"],
    investorCategories: admitted.map((row) => row.category),
    minInvestment: { minor: "1", currency: "GBP" },
    maxInvestment: { minor: "100000000", currency: "GBP" },
  };
  await owner.query(
    `insert into rulesets (tenant_id, version, definition, status, label, created_at) values ($1, $2, $3::jsonb, 'available', $4, $5)`,
    [H, rulesets.order, JSON.stringify(definition), `${w.ns.name} the world's ruleset`, at(0.5)],
  );
  for (const seat of Object.values(desk.seats)) {
    await owner.query(
      `insert into seats (id, tenant_id, asset_id, user_id, role, granted_by, granted_at) values ($1, $2, $3, $4, $5, $6, $7)`,
      [seat.id, H, assets[seat.asset].id, people[seat.person].id, seat.role, people.martin.id, at(seat.hours)],
    );
  }
  // LEE, VERIFIED ONCE AND LAPSED SINCE: no standing, so no jurisdiction either
  // (`participations_verified_with_jurisdiction`) — what the second run reads.
  const lee = desk.lee;
  await owner.query(
    `insert into invitations (id, tenant_id, marketplace_id, email, token_hash, expires_at, status, invited_by, redeemed_at, redeemed_by, created_at)
     values ($1, $2, $3, $4, $5, $6, 'redeemed', $7, $8, $9, $8)`,
    [lee.invitation, H, venue.id, people.lee.email, `${w.ns.slug}-token-lee`, at(720), people.martin.id, at(0.8), people.lee.id],
  );
  await owner.query(
    `insert into participations (id, tenant_id, marketplace_id, user_id, invitation_id, investor_category, jurisdiction, verified_at, created_at)
     values ($1, $2, $3, $4, $5, 'professional', null, null, $6)`,
    [lee.id, H, venue.id, people.lee.id, lee.invitation, at(0.9)],
  );
  await owner.query(
    `insert into chain_investor_accounts (id, tenant_id, participation_id, account_public_key, encryption_public_key, derivation_label, registered_at, created_at)
     values ($1, $2, $3, $4, $5, $6, $7, $7)`,
    [accounts.lee, H, lee.id, keys.lee, encryption.lee, `investor/${lee.id}`, at(0.9)],
  );

  for (const offering of Object.values(desk.offerings)) {
    await owner.query(
      `insert into offerings (id, tenant_id, asset_id, marketplace_id, name, status, price_per_token_minor, currency, tokens_offered, ruleset_version,
                              mediator_required, mediator_requirement_reason, created_at)
       values ($1, $2, $3, $4, $5, 'live', $6, 'GBP', $7, $8, $9, $10, $11)`,
      [
        offering.id, H, assets.b.id, venue.id, offering.name, offering.price.toString(), offering.tokens.toString(), rulesets.order,
        offering.required, offering.reason, at(0.9),
      ],
    );
    // THE EVENT THAT PINNED IT, as `publishOffering` records one: the Issue tab's name and clock.
    await owner.query(
      `insert into events (tenant_id, stream, type, payload, actor_user_id, reference, created_at)
       values ($1, $2, 'OfferingPublished', $3::jsonb, $4, $5, $6)`,
      [
        H, `offering:${offering.id}`,
        JSON.stringify({
          offeringId: offering.id, rulesetVersion: rulesets.order, mediatorRequired: offering.required, mediatorRequirementReason: offering.reason,
        }),
        people.martin.id, `offering.published:${offering.id}`, offering.publishedAt,
      ],
    );
  }

  const participationOf = { tom: w.participations.tom, ivy: w.participations.ivy, lee };
  const offeringOf = (key: (typeof desk.orders)[DeskOrders]["offering"]) => (key === "beforeW1" ? w.offerings.b : desk.offerings[key]);
  const considerationOf = (order: (typeof desk.orders)[DeskOrders]) =>
    multiplyMoney(moneyFromMinorUnits(offeringOf(order.offering).price, "GBP"), order.tokens);
  for (const order of Object.values(desk.orders)) {
    const participation = participationOf[order.participation];
    const offering = offeringOf(order.offering);
    await plantOrder(owner, w, order, offering, participation);
    // THE CONSIDERATION, POSTED AT ACCEPTANCE as `postConsideration` posts it — the posting a refusal mirrors.
    await post({
      tenantId: H,
      reference: `order.accepted:${order.id}`,
      kind: "order.accepted",
      legs: [
        { account: { kind: "participant_commitment", externalRef: participation.id }, direction: "debit", money: considerationOf(order) },
        { account: { kind: "offering_subscription", externalRef: offering.id }, direction: "credit", money: considerationOf(order) },
      ],
    });
  }
  for (const [orderKey, referral] of Object.entries(desk.referrals) as [keyof typeof desk.referrals, (typeof desk.referrals)[keyof typeof desk.referrals]][]) {
    const order = desk.orders[orderKey];
    // B's TRANCHE WAS PUBLISHED BEFORE W1: not required, and no reason was ever pinned.
    const requirement = order.offering === "beforeW1" ? { required: false, reason: null } : desk.offerings[order.offering];
    await owner.query(
      `insert into referrals (id, tenant_id, order_id, offering_id, outcome, detail, created_at) values ($1, $2, $3, $4, $5, $6::jsonb, $7)`,
      [
        referral.id, H, order.id, offeringOf(order.offering).id, referral.outcome,
        JSON.stringify({ mediatorRequired: requirement.required, mediatorRequirementReason: requirement.reason, verdictId: order.verdict }),
        order.createdAt,
      ],
    );
  }

  // THE DECIDED CASES' VERDICTS — the rules' second run, then the person's —
  // before the settlements whose rows link the second.
  const priyaSeat = await liveSeat(owner, w, "b", "priya", "mediator");
  const decided = Object.entries(desk.decisions) as [keyof typeof desk.decisions, (typeof desk.decisions)[keyof typeof desk.decisions]][];
  for (const [key, decision] of decided) {
    const s = desk.settlements[key];
    const order = desk.orders[s.order as Exclude<DeskOrders, "oBeforeW1">];
    const subject = people[order.participation].id;
    await plantVerdict(owner, H, desk.verdicts[decision.settleVerdict], {
      subject, action: "SETTLE", allowed: true, reasons: [], ruleset: rulesets.order, reference: `settlement.judged:${s.id}`,
    });
    await plantVerdict(owner, H, desk.verdicts[decision.verdict], {
      subject, action: "DECIDE_SETTLEMENT", allowed: decision.act === "affirm", reasons: [decision.reason], ruleset: rulesets.order,
      // ITS OWN DECISION'S REFERENCE, as `decide` records one (addendum 3, #1) — by
      // `platform`'s one definition, never respelled (addendum 4, #10).
      reference: decidedReference(s.id, decision.id),
      context: {
        settlementId: s.id, orderId: order.id, offeringId: offeringOf(order.offering).id,
        referralId: desk.referrals[s.order as keyof typeof desk.referrals].id, decisionId: decision.id,
        author: { kind: "person", seatId: priyaSeat, userId: people.priya.id }, note: decision.note,
      },
    });
  }
  for (const key of desk.insertOrder) {
    const s = desk.settlements[key];
    const order = s.order === null ? null : desk.orders[s.order];
    const linked =
      s.linked === null
        ? null
        : s.linked === "invest"
          ? { id: (order as NonNullable<typeof order>).verdict, allowed: true }
          : { id: desk.verdicts[s.linked].id, allowed: decided.some(([, decision]) => decision.verdict === s.linked && decision.act === "affirm") };
    await plantSettlement(owner, w, s, { tenant: H, chainAssetId: assets.b.chainId, orderId: order?.id ?? null, linked });
  }
  // THE ORDER'S REFUSAL, MIRRORED IN THE LEDGER — the posting a person's refusal makes (R-18).
  const refused = desk.orders.oRefused;
  await post({
    tenantId: H,
    reference: orderRefusedReference(refused.id),
    kind: "order.refused",
    legs: [
      { account: { kind: "participant_commitment", externalRef: participationOf[refused.participation].id }, direction: "credit", money: considerationOf(refused) },
      { account: { kind: "offering_subscription", externalRef: offeringOf(refused.offering).id }, direction: "debit", money: considerationOf(refused) },
    ],
  });
  // AND THE ORDER RETURNED beside its money, as `completeDecision` leaves one (addendum 3, #5).
  await owner.query(`update orders set status = 'returned' where id = $1`, [refused.id]);

  for (const hold of Object.values(desk.holds)) {
    await owner.query(
      `insert into holds (id, tenant_id, settlement_id, seat_id, user_id, reason_code, note, expires_at, created_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [hold.id, H, desk.settlements[hold.settlement].id, priyaSeat, people.priya.id, hold.reason, hold.note, hold.expiresAt, hold.createdAt],
    );
  }
  for (const [key, decision] of decided) {
    await owner.query(
      `insert into decisions (id, tenant_id, settlement_id, verdict_id, verdict_allowed, author_kind, seat_id, user_id, act, reason_code, note, decided_at)
       values ($1, $2, $3, $4, $5, 'person', $6, $7, $8, $9, $10, $11)`,
      [
        decision.id, H, desk.settlements[key].id, desk.verdicts[decision.verdict].id, decision.act === "affirm", priyaSeat, people.priya.id,
        decision.act, decision.reason, decision.note, decision.decidedAt,
      ],
    );
    // AND ITS EVENT, as `completeDecision` records one in the decider's name.
    // A decision whose event was lost is a decoy's to stage, never the world's
    // default: without these, every decided case here would already be one.
    await owner.query(
      `insert into events (tenant_id, stream, type, payload, actor_user_id, reference, created_at)
       values ($1, $2, 'SettlementDecided', $3::jsonb, $4, $5, $6)`,
      [
        H, `settlement:${desk.settlements[key].id}`,
        JSON.stringify({
          settlementId: desk.settlements[key].id, decisionId: decision.id, verdictId: desk.verdicts[decision.verdict].id, act: decision.act,
          reasonCode: decision.reason, seatId: priyaSeat, note: decision.note,
        }),
        people.priya.id, decidedEventReference(desk.settlements[key].id), decision.decidedAt,
      ],
    );
  }
  // AND THE RETURN ON THE ORDER'S OWN STREAM, as `completeDecision` records it
  // beside the money and the status (addendum 4, #2) — in the decider's name.
  await owner.query(
    `insert into events (tenant_id, stream, type, payload, actor_user_id, reference, created_at)
     values ($1, $2, 'OrderReturned', $3::jsonb, $4, $5, $6)`,
    [
      H, `order:${refused.id}`,
      JSON.stringify({
        orderId: refused.id, settlementId: desk.settlements.sRefused.id, decisionId: desk.decisions.sRefused.id,
        posting: orderRefusedReference(refused.id),
      }),
      people.priya.id, returnedEventReference(refused.id), desk.decisions.sRefused.decidedAt,
    ],
  );
}

/**
 * W3'S INBOX, PLANTED ON TOP OF THE DESK — `plantDeskWorld` first. Halford's
 * three memberships, Priya's seat on A, the three Inbox orders with their
 * order-time verdicts, the four referrals (oA1's among them) and the three
 * Inbox cases. Nothing here is migration 0060's: the seat invitations a test
 * needs are its own to plant, so the shell's decoys run before 0060 exists.
 */
export async function plantInboxWorld(owner: Pool, w: MediationWorld): Promise<void> {
  const { tenants, people, assets, inbox, at } = w;
  const H = tenants.halford.id;
  for (const [person, role] of inbox.memberships) {
    await owner.query(`insert into memberships (tenant_id, user_id, role, created_at) values ($1, $2, $3, $4)`, [H, people[person].id, role, at(0)]);
  }
  for (const seat of Object.values(inbox.seats)) {
    await owner.query(
      `insert into seats (id, tenant_id, asset_id, user_id, role, granted_by, granted_at) values ($1, $2, $3, $4, $5, $6, $7)`,
      [seat.id, H, assets[seat.asset].id, people[seat.person].id, seat.role, people.martin.id, at(seat.hours)],
    );
  }
  for (const order of Object.values(inbox.orders)) {
    await plantOrder(owner, w, order, w.offerings[order.asset], w.participations[order.participation]);
  }
  for (const [orderKey, referralId] of Object.entries(inbox.referrals) as [keyof typeof inbox.referrals, string][]) {
    const order = orderKey === "oA1" ? { ...w.orders.oA1, asset: "a" as const } : inbox.orders[orderKey];
    await owner.query(
      `insert into referrals (id, tenant_id, order_id, offering_id, outcome, detail, created_at) values ($1, $2, $3, $4, 'referred', $5::jsonb, $6)`,
      [
        referralId, H, order.id, w.offerings[order.asset].id,
        JSON.stringify({ mediatorRequired: true, mediatorRequirementReason: `${w.ns.name} the Inbox world's requirement`, verdictId: order.verdict }),
        order.createdAt,
      ],
    );
  }
  for (const s of Object.values(inbox.settlements)) {
    const order = inbox.orders[s.order];
    await plantSettlement(owner, w, s, {
      tenant: H,
      chainAssetId: assets[s.asset].chainId,
      orderId: order.id,
      linked: s.linked === "invest" ? { id: order.verdict, allowed: true } : null,
    });
  }
}

/** A person's live seat, read from the table — the base world's seats carry no id of their own. */
export async function liveSeat(
  owner: Pool,
  w: MediationWorld,
  asset: keyof MediationWorld["assets"],
  person: keyof MediationWorld["people"],
  role: string,
): Promise<string> {
  const { rows } = await owner.query<{ id: string }>(
    `select id from seats where tenant_id = $1 and asset_id = $2 and user_id = $3 and role = $4 and revoked_at is null`,
    [w.tenants[w.assets[asset].tenant].id, w.assets[asset].id, w.people[person].id, role],
  );
  if (rows.length !== 1) throw new Error(`${person} holds ${rows.length} live ${role} seats on ${asset}, not one`);
  return rows[0]!.id;
}

/**
 * Sweeps the world as `sweepMediationWorld` does, and counts what the desk
 * planted or a decoy wrote BY ITS MARKS — the tenant's prefix on every row —
 * so a row the delete missed is counted rather than assumed gone. A table not
 * yet migrated counts zero: it holds no row of anyone's.
 */
export async function sweepDeskWorld(owner: Pool, w: MediationWorld): Promise<Record<string, number>> {
  const base = await sweepMediationWorld(owner, w);
  const like = `${w.ns.prefix}-%`;
  const desk: Record<string, number> = {};
  for (const table of [
    "exceptions", "attestations", "referrals", "decisions", "holds", "chain_mediation_hands", "events", "ledger_entries", "ledger_accounts", "rulesets", "seat_invitations", "seats", "memberships",
  ] as const) {
    const { rows: present } = await owner.query<{ present: boolean }>(`select to_regclass($1) is not null as present`, [`public.${table}`]);
    if (!present[0]?.present) {
      desk[table] = 0;
      continue;
    }
    const { rows } = await owner.query<{ n: number }>(`select count(*)::int as n from ${table} where tenant_id::text like $1 or id::text like $1`, [like]);
    desk[table] = rows[0]!.n;
  }
  return { ...base, ...desk };
}

