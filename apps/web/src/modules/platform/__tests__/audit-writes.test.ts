/**
 * SPEC-0005 W2 — THE AUDITOR'S TWO WRITES: an exception's status, a finding
 * recorded by hand, and the attestation; the cap table's diff against the
 * last one; the mediator-side read of the same exceptions.
 *
 * The decoys, each named for what it refuses (the order's §6; the addendum's
 * rulings by number):
 *
 *   (b) keys and rows — `exceptionKey` the same on two reads; a row changes
 *       the status of exactly its key; the latest of two rows rules, a tie by
 *       id; a closed exception stays listed; a row on a key no read raises is
 *       history; a reopen is a new row; a status equal to the latest refused;
 *       a key nobody raised and no recording row carries refused (ruling 2);
 *   (c) findings — on a settlement, a holder, the asset; another asset's
 *       settlement refused; a key-less holder refused; the key the row's id;
 *       an auditor who is also a party records what they record (§4.7);
 *   (d) `event` — a decision without its `SettlementDecided`, a returned order
 *       without its `OrderReturned`, each one exception keyed by settlement;
 *       an auditor's row or an attestation without its event, keyed BY ROW
 *       (ruling 11) — and the next act heals it, once;
 *   (e) the gates — a mediator alone, an issuer alone, an auditor on another
 *       asset, a revoked auditor seat: refused, nothing written; the row's
 *       seat the live one;
 *   (f) the attestation — the gates as a pure function; the row at the
 *       cursor, its results the read's, its renderer called once with the
 *       row's own clock and id, its sum the document's; the event;
 *   (h) the diff — a holder down and a holder new, a holder up and the
 *       unissued moved, a holder gone; none before the first attestation; at
 *       a chosen block, none (ruling 14);
 *   (n) a read writes nothing;
 *   ruling 6 — the mediator-side read derives the same exceptions as the
 *       auditor's, from the same facts;
 *   ruling 13 — the mediator's count leaves out the exceptions on the
 *       viewer's own settlements.
 *
 * COMMITTED RED (W2 commit 1): the acts, the key, the mediator's read and the
 * ledger's reference read are throwing stubs; commits 3–5 and 7 build them.
 *
 * This file's own namespace (rule 27): ids and key bytes `a7e57a02-…`, slugs
 * `w2-audit-…`, addresses `…@w2-audit.invalid`, chain codes `W2AUD…`, names
 * `W2 Audit …`.
 */
import { createHash, randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ownerPool } from "@/db/__tests__/helpers";
import {
  type AttestationFacts,
  AuditRefusal,
  type Desk,
  attest,
  attestationEventReference,
  attestationRefusal,
  attestationResults,
  decidedEventReference,
  exceptionEventReference,
  exceptionKey,
  listAttestations,
  listMediationQueue,
  readAudit,
  readCaseFile,
  readMediatorExceptionsForTests,
  recordFinding,
  resolveDesk,
  returnedEventReference,
  setExceptionStatus,
} from "@/modules/platform";
import { UNDER_GATE } from "@/test/gate";
import { type HeldCursor, holdCursor } from "@/test/interpreter-cursor";
import { liveSeat, mediationWorld, plantDeskWorld, plantMediationWorld, sweepDeskWorld } from "@/test/mediation-world";

const W = mediationWorld(
  { prefix: "a7e57a02", slug: "w2-audit", domain: "w2-audit.invalid", code: "W2AUD", name: "W2 Audit" },
  Date.now() - 10 * 3_600_000,
);
const S = W.settlements;
const DS = W.desk.settlements;
const CURSOR = 8_000_400n;
const hex = (bytes: Buffer) => `0x${bytes.toString("hex")}`;
const sha256 = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");
const today = () => new Date().toISOString().slice(0, 10);
type Person = keyof typeof W.people;

/** The refusal's key, or the error itself where something else was thrown — so a stub's throw reads as what it is. */
const refusalOf = async (attempt: Promise<unknown>) =>
  attempt.then(
    () => "admitted",
    (cause: unknown) => (cause instanceof AuditRefusal ? cause.key : cause),
  );

describe.runIf(UNDER_GATE)("the auditor's two writes (SPEC-0005 W2) — under the gate only: the world plants on-chain ids", () => {
  let owner: Pool;
  let held: HeldCursor | undefined;
  const desks = new Map<Person, Desk>();
  const deskOf = async (person: Person) => {
    const found = desks.get(person);
    if (found) return found;
    const desk = await resolveDesk(W.people[person].id, W.tenants.halford.slug);
    desks.set(person, desk);
    return desk;
  };
  const holdAt = async (block: bigint) => {
    await held?.release();
    held = await holdCursor({ interpreter: { block, at: W.at(7) } });
  };
  /** Every row the auditor's acts can write, and every event — what "nothing written" and "a read writes nothing" compare. */
  const footprint = async () =>
    (
      await owner.query<{ exceptions: number; attestations: number; events: number }>(
        `select (select count(*) from exceptions where tenant_id = $1)::int as exceptions,
                (select count(*) from attestations where tenant_id = $1)::int as attestations,
                (select count(*) from events where tenant_id = $1)::int as events`,
        [W.tenants.halford.id],
      )
    ).rows[0];
  const eventsOf = async (reference: string) =>
    (await owner.query<{ type: string; stream: string; actor_user_id: string; payload: Record<string, unknown> }>(
      `select type, stream, actor_user_id, payload from events where tenant_id = $1 and reference = $2`,
      [W.tenants.halford.id, reference],
    )).rows;
  const stub = (calls: AttestationFacts[]) => (facts: AttestationFacts) => {
    calls.push(facts);
    return `# Attestation ${facts.attestationId}\nblock ${facts.view.cursor?.block ?? "none"} · ${facts.at.toISOString()} · ${facts.attestedBy}\n${facts.finding}\n`;
  };

  beforeAll(async () => {
    owner = ownerPool();
    await plantMediationWorld(owner, W, { onChainIds: true });
    await plantDeskWorld(owner, W);
    held = await holdCursor({ interpreter: { block: CURSOR, at: W.at(7) } });
  });

  afterAll(async () => {
    try {
      await held?.release();
      const left = await sweepDeskWorld(owner, W);
      expect(Object.entries(left).filter(([, n]) => n !== 0), "this file leaves nothing behind, counted by its marks").toEqual([]);
    } finally {
      await owner.end();
    }
  });

  describe("(b) keys and rows", () => {
    it("the key names an exception the same way on every read — one spelling per kind", async () => {
      const tom = await deskOf("tom");
      const keysOf = async () => {
        const e = await readAudit(tom, W.assets.e.id);
        if (!e.tokenised) throw new Error("E is tokenised");
        return e.exceptions.map(exceptionKey);
      };
      const first = await keysOf();
      expect(await keysOf()).toEqual(first);
      expect(first).toEqual([
        "supply:positions-vs-settled",
        `evidence:${S.sE5.id}:sender_affirmation`,
        `revert:${S.sE4.id}:sender`,
        `evidence:${S.sE3.id}:mediator_affirmation`,
        `coverage:${S.sE2.id}`,
        `evidence:${S.sE1.id}:receiver_claim`,
      ]);
    });

    it("a row changes the status of exactly its key; the latest rules; a closed one stays listed as closed; a reopen is a new row", async () => {
      const tom = await deskOf("tom");
      const key = `coverage:${S.sE2.id}`;
      const actor = { actorUserId: W.people.tom.id };
      await setExceptionStatus(tom, W.assets.e.id, { ...actor, key, status: "explained", note: "the INVEST verdict covers it — level 1" });
      let e = await readAudit(tom, W.assets.e.id);
      if (!e.tokenised) throw new Error("E is tokenised");
      expect(e.exceptions.find((x) => x.key === key)).toMatchObject({
        key, status: "explained", latest: { by: "Tom T.", note: "the INVEST verdict covers it — level 1" },
      });
      // EXACTLY ITS KEY: every other exception still open, with no row.
      for (const other of e.exceptions.filter((x) => x.key !== key)) expect(other).toMatchObject({ status: "open", latest: null });

      await setExceptionStatus(tom, W.assets.e.id, { ...actor, key, status: "closed", note: "accepted as level 1" });
      e = await readAudit(tom, W.assets.e.id);
      if (!e.tokenised) throw new Error("E is tokenised");
      // THE LATEST RULES, AND NOTHING IS HIDDEN: still listed, as closed, both rows its history.
      const closed = e.exceptions.find((x) => x.key === key);
      expect(closed).toMatchObject({ key, status: "closed", latest: { note: "accepted as level 1" } });
      expect(closed).toMatchObject({ history: [{ status: "explained" }, { status: "closed" }] });

      await setExceptionStatus(tom, W.assets.e.id, { ...actor, key, status: "open", note: "reopened — the level-1 reading is in question" });
      e = await readAudit(tom, W.assets.e.id);
      if (!e.tokenised) throw new Error("E is tokenised");
      expect(e.exceptions.find((x) => x.key === key)).toMatchObject({
        status: "open", history: [{ status: "explained" }, { status: "closed" }, { status: "open" }],
      });
    });

    it("a tie on the clock is broken by id — the larger rules, and the history reads in that order (addendum 2, #6: planted to lose without it)", async () => {
      // STAGED AS THE OWNER: two rows on one key at one instant, the larger id the closing one — and
      // INSERTED FIRST, so the read's own plan returns them backwards unless the tie-break is applied.
      const seat = await liveSeat(owner, W, "e", "tom", "auditor");
      const key = `revert:${S.sE4.id}:sender`;
      const at = new Date();
      for (const [id, status] of [["a7e57a02-00ee-4000-8000-000000000002", "closed"], ["a7e57a02-00ee-4000-8000-000000000001", "explained"]] as const) {
        await owner.query(
          `insert into exceptions (id, tenant_id, asset_id, key, kind, settlement_id, status, note, seat_id, user_id, created_at)
           values ($1, $2, $3, $4, 'revert', $5, $6, 'staged at one instant', $7, $8, $9)`,
          [id, W.tenants.halford.id, W.assets.e.id, key, S.sE4.id, status, seat, W.people.tom.id, at],
        );
      }
      const e = await readAudit(await deskOf("tom"), W.assets.e.id);
      if (!e.tokenised) throw new Error("E is tokenised");
      // BY ITS KEY: the two staged rows carry no events, so each also raises its own `event:row:` (ruling 11) on sE4.
      expect(e.exceptions.find((x) => x.key === key)).toMatchObject({
        key,
        status: "closed",
        history: [{ id: "a7e57a02-00ee-4000-8000-000000000001", status: "explained" }, { id: "a7e57a02-00ee-4000-8000-000000000002", status: "closed" }],
      });
    });

    it("a row on a key the checks no longer raise is history, with its own clock — never dropped", async () => {
      const tom = await deskOf("tom");
      // A real act on a real key — then the fact ceases: sE5's missing step arrives, staged as the owner.
      const key = `evidence:${S.sE5.id}:sender_affirmation`;
      await setExceptionStatus(tom, W.assets.e.id, { actorUserId: W.people.tom.id, key, status: "explained", note: "the harvest is behind" });
      const hash = Buffer.from("ab".repeat(32), "hex");
      await owner.query(
        `insert into chain_evidence (tenant_id, settlement_id, step, extrinsic_hash, block_number, block_hash, events, observed_at, created_at)
         values ($1, $2, 'sender_affirmation', $3, 8000390, $3, 'SenderAffirmed', now(), now())`,
        [W.tenants.halford.id, S.sE5.id, hash],
      );
      const e = await readAudit(tom, W.assets.e.id);
      if (!e.tokenised) throw new Error("E is tokenised");
      expect(e.exceptions.map((x) => x.settlementId)).not.toContain(S.sE5.id);
      expect(e).toMatchObject({ exceptionHistory: [{ key, status: "explained", note: "the harvest is behind", by: "Tom T." }] });
    });

    it("addendum 2, #2 — on a key the checks no longer raise, the NEWEST row rules: explained then closed, a second close is refused, a reopen admitted", async () => {
      const tom = await deskOf("tom");
      const actor = { actorUserId: W.people.tom.id };
      // A real key, explained and then closed — then the fact ceases: sE3's missing mediator step arrives, staged as the owner.
      const key = `evidence:${S.sE3.id}:mediator_affirmation`;
      await setExceptionStatus(tom, W.assets.e.id, { ...actor, key, status: "explained", note: "the mediator's leg is late" });
      await setExceptionStatus(tom, W.assets.e.id, { ...actor, key, status: "closed", note: "accepted as late" });
      const hash = Buffer.from("cd".repeat(32), "hex");
      await owner.query(
        `insert into chain_evidence (tenant_id, settlement_id, step, extrinsic_hash, block_number, block_hash, events, observed_at, created_at)
         values ($1, $2, 'mediator_affirmation', $3, 8000391, $3, 'MediatorAffirmed', now(), now())`,
        [W.tenants.halford.id, S.sE3.id, hash],
      );
      const e = await readAudit(tom, W.assets.e.id);
      if (!e.tokenised) throw new Error("E is tokenised");
      expect(e.exceptions.map((x) => x.key)).not.toContain(key);
      // HISTORY, NEWEST FIRST: the decoy is the order a gate reading the wrong end would trip on.
      expect(e.exceptionHistory.filter((row) => row.key === key).map((row) => row.status)).toEqual(["closed", "explained"]);
      const before = await footprint();
      expect(await refusalOf(setExceptionStatus(tom, W.assets.e.id, { ...actor, key, status: "closed", note: "again" }))).toBe("already");
      expect(await footprint()).toEqual(before);
      await expect(setExceptionStatus(tom, W.assets.e.id, { ...actor, key, status: "open", note: "the late leg needs a look" })).resolves.toMatchObject({ key, status: "open" });
    });

    it("refuses a status equal to the latest, and a key nobody raised that no recording row carries (ruling 2) — nothing written", async () => {
      const tom = await deskOf("tom");
      const before = await footprint();
      const actor = { actorUserId: W.people.tom.id };
      // NO ROW: the derived exception is open, so "open" is already so.
      expect(await refusalOf(setExceptionStatus(tom, W.assets.e.id, { ...actor, key: `evidence:${S.sE1.id}:receiver_claim`, status: "open", note: "again" }))).toBe("already");
      expect(await refusalOf(setExceptionStatus(tom, W.assets.e.id, { ...actor, key: `coverage:${randomUUID()}`, status: "explained", note: "x" }))).toBe("no-such-exception");
      expect(await refusalOf(setExceptionStatus(tom, W.assets.e.id, { ...actor, key: `finding:${randomUUID()}`, status: "closed", note: "x" }))).toBe("no-such-exception");
      expect(await footprint()).toEqual(before);
    });

    it("R-45 (chain chore 3; addendum 1, F) — the platform refuses an act the status does not admit: a forged *explain* on a closed key is not-admitted, nothing written; the reopen it does admit is", async () => {
      const tom = await deskOf("tom");
      const actor = { actorUserId: W.people.tom.id };
      // THE KEY THE NEWEST-ROW TEST LEFT OPEN — closed here, as a person would close it.
      const key = `evidence:${S.sE3.id}:mediator_affirmation`;
      await expect(setExceptionStatus(tom, W.assets.e.id, { ...actor, key, status: "closed", note: "closed again" })).resolves.toMatchObject({ key, status: "closed" });
      // THE FORGED POST: the page's gate would 404 *explain* on a closed key; the platform must refuse it on its own.
      const before = await footprint();
      expect(await refusalOf(setExceptionStatus(tom, W.assets.e.id, { ...actor, key, status: "explained", note: "forged" }))).toBe("not-admitted");
      expect(await footprint(), "nothing written").toEqual(before);
      // THE DECOY: the act a closed key does admit is admitted — the refusal is the status's, not a blanket one.
      await expect(setExceptionStatus(tom, W.assets.e.id, { ...actor, key, status: "open", note: "reopened after the forgery" })).resolves.toMatchObject({ key, status: "open" });
    });
  });

  describe("(c) findings, recorded by hand", () => {
    it("on a settlement, on a holder, on the asset — each a row whose key is its own id, listed open with its words", async () => {
      const tom = await deskOf("tom");
      const actor = { actorUserId: W.people.tom.id };
      // TOM AUDITS D AND IS THE INVESTOR BEHIND sD1: an auditor who is a party records what they record (§4.7; W4 says otherwise).
      const onSettlement = await recordFinding(tom, W.assets.d.id, { ...actor, subject: { kind: "settlement", settlementId: S.sD1.id }, note: "screen the investor's next subscription" });
      const onHolder = await recordFinding(tom, W.assets.d.id, { ...actor, subject: { kind: "holder", accountKey: hex(W.keys.tom) }, note: "the largest holder — confirm the source of funds" });
      const onAsset = await recordFinding(tom, W.assets.d.id, { ...actor, subject: { kind: "asset" }, note: "no findings beyond these two" });
      for (const done of [onSettlement, onHolder, onAsset]) {
        expect(done).toMatchObject({ key: `finding:${done.rowId}`, status: "open" });
      }
      const d = await readAudit(tom, W.assets.d.id);
      if (!d.tokenised) throw new Error("D is tokenised");
      const findings = d.exceptions.filter((x) => x.kind === "finding");
      expect(findings).toHaveLength(3);
      expect(findings.find((x) => x.settlementId === S.sD1.id)).toMatchObject({ key: onSettlement.key, accountKey: null, status: "open", latest: { by: "Tom T.", note: "screen the investor's next subscription" } });
      expect(findings.find((x) => x.accountKey === hex(W.keys.tom))).toMatchObject({ key: onHolder.key, settlementId: null });
      expect(findings.find((x) => x.settlementId === null && x.accountKey === null)).toMatchObject({ key: onAsset.key });
    });

    it("refuses another asset's settlement and a key holding nothing here — nothing written", async () => {
      const tom = await deskOf("tom");
      const before = await footprint();
      const actor = { actorUserId: W.people.tom.id };
      // ADDENDUM 2, NIT (f): G has nothing on chain — the tab says "Not tokenised", and the act says so too.
      expect(await refusalOf(recordFinding(tom, W.assets.g.id, { ...actor, subject: { kind: "asset" }, note: "x" }))).toBe("not-tokenised");
      expect(await refusalOf(recordFinding(tom, W.assets.d.id, { ...actor, subject: { kind: "settlement", settlementId: S.sE1.id }, note: "x" }))).toBe("not-this-asset");
      expect(await refusalOf(recordFinding(tom, W.assets.d.id, { ...actor, subject: { kind: "holder", accountKey: hex(W.keys.riverside) }, note: "x" }))).toBe("not-a-holder");
      expect(await footprint()).toEqual(before);
    });

    it("ruling 13 and addendum 2, #1 — the mediator's count leaves out the exceptions on the viewer's own settlements AND on the viewer's own holder key, a lost event's shadow with them", async () => {
      // STAGED: Tom a mediator on D too — the party to sD1, and the holder whose key the finding above names.
      await owner.query(
        `insert into seats (tenant_id, asset_id, user_id, role, granted_by) values ($1, $2, $3, 'mediator', $4) on conflict do nothing`,
        [W.tenants.halford.id, W.assets.d.id, W.people.tom.id, W.people.martin.id],
      );
      desks.delete("tom");
      const d = await readAudit(await deskOf("tom"), W.assets.d.id);
      if (!d.tokenised) throw new Error("D is tokenised");
      const tomsKey = hex(W.keys.tom);
      const openOnD = d.exceptions.filter((x) => x.status !== "closed").length;
      const onTomsOwn = d.exceptions.filter((x) => x.status !== "closed" && (x.settlementId === S.sD1.id || x.accountKey === tomsKey)).length;
      expect(d.exceptions.some((x) => x.status !== "closed" && x.settlementId === S.sD1.id), "the decoy: an open exception on Tom's own settlement").toBe(true);
      const onTomsKey = d.exceptions.find((x) => x.status !== "closed" && x.kind === "finding" && x.accountKey === tomsKey);
      expect(onTomsKey, "the decoy: an open finding on Tom's own holder key").toBeDefined();
      expect(await listMediationQueue(await deskOf("martin"), W.assets.d.id, W.people.martin.id)).toMatchObject({ openExceptions: openOnD });
      expect(await listMediationQueue(await deskOf("tom"), W.assets.d.id, W.people.tom.id)).toMatchObject({ openExceptions: openOnD - onTomsOwn });
      // ITS LOST EVENT'S SHADOW IS HIS TOO: the finding's event taken back as the owner — Martin counts the shadow, Tom does not.
      await owner.query(`delete from events where tenant_id = $1 and reference = $2`, [W.tenants.halford.id, exceptionEventReference(onTomsKey!.key.slice("finding:".length))]);
      expect(await listMediationQueue(await deskOf("martin"), W.assets.d.id, W.people.martin.id)).toMatchObject({ openExceptions: openOnD + 1 });
      expect(await listMediationQueue(await deskOf("tom"), W.assets.d.id, W.people.tom.id)).toMatchObject({ openExceptions: openOnD - onTomsOwn });
      // OPEN AND EXPLAINED COUNT; CLOSED DOES NOT (§4.10): the asset's own finding closed, the count one less.
      const onAsset = d.exceptions.find((x) => x.kind === "finding" && x.settlementId === null && x.accountKey === null);
      expect(onAsset, "the decoy: the asset's own finding, open").toMatchObject({ status: "open" });
      await setExceptionStatus(await deskOf("tom"), W.assets.d.id, { actorUserId: W.people.tom.id, key: onAsset!.key, status: "closed", note: "nothing further on the asset" });
      expect(await listMediationQueue(await deskOf("martin"), W.assets.d.id, W.people.martin.id)).toMatchObject({ openExceptions: openOnD - 1 });
    });
  });

  describe("ruling 6 — one derivation, two reads", () => {
    it("the mediator-side read derives the auditor's exceptions, key for key and status for status", async () => {
      for (const asset of ["d", "e"] as const) {
        const audit = await readAudit(await deskOf("tom"), W.assets[asset].id);
        if (!audit.tokenised) throw new Error(`${asset} is tokenised`);
        const mediated = await readMediatorExceptionsForTests(await deskOf("martin"), W.assets[asset].id);
        expect(mediated.map((x) => [exceptionKey(x), x.status]), asset).toEqual(audit.exceptions.map((x) => [exceptionKey(x), x.status]));
      }
    });
  });

  describe("(d) the fifth kind — a row without its event (R-22; ruling 11)", () => {
    it("a decision without its SettlementDecided, a returned order without its OrderReturned: one exception each, keyed by settlement; restored, none", async () => {
      const priya = await deskOf("priya");
      const events = async () =>
        (await owner.query<{ reference: string }>(`select reference from events where tenant_id = $1 and reference = any($2::text[])`, [
          W.tenants.halford.id, [decidedEventReference(DS.sAffirmed.id), returnedEventReference(W.desk.orders.oRefused.id)],
        ])).rows.length;
      expect(await events(), "the world records both").toBe(2);
      const keysOnB = async () => {
        const b = await readAudit(priya, W.assets.b.id);
        if (!b.tokenised) throw new Error("B is tokenised");
        return b.exceptions.filter((x) => x.kind === "event").map(exceptionKey);
      };
      expect(await keysOnB(), "both present: none").toEqual([]);
      // STAGED AS THE OWNER: both lost.
      const saved = (
        await owner.query(`delete from events where tenant_id = $1 and reference = any($2::text[]) returning *`, [
          W.tenants.halford.id, [decidedEventReference(DS.sAffirmed.id), returnedEventReference(W.desk.orders.oRefused.id)],
        ])
      ).rows;
      try {
        expect((await keysOnB()).sort()).toEqual([`event:${DS.sAffirmed.id}:SettlementDecided`, `event:${DS.sRefused.id}:OrderReturned`].sort());
      } finally {
        for (const row of saved) {
          const cols = Object.keys(row);
          await owner.query(`insert into events (${cols.join(", ")}) values (${cols.map((_, i) => `$${i + 1}`).join(", ")})`, Object.values(row));
        }
      }
      expect(await keysOnB(), "restored: none").toEqual([]);
    });

    it("an auditor's row or an attestation without its event is keyed BY ROW, whatever its subject — and the next act heals it, once", async () => {
      const priya = await deskOf("priya");
      const actor = { actorUserId: W.people.priya.id };
      const finding = await recordFinding(priya, W.assets.b.id, { ...actor, subject: { kind: "settlement", settlementId: DS.sAffirmed.id }, note: "decided in under a minute" });
      const attested = await attest(priya, W.assets.b.id, { ...actor, periodFrom: "2026-10-01", periodTo: today(), finding: "one finding, open" }, stub([]));
      // STAGED: both events lost.
      await owner.query(`delete from events where tenant_id = $1 and reference = any($2::text[])`, [
        W.tenants.halford.id, [exceptionEventReference(finding.rowId), attestationEventReference(attested.attestationId)],
      ]);
      const b = await readAudit(priya, W.assets.b.id);
      if (!b.tokenised) throw new Error("B is tokenised");
      expect(b.exceptions.filter((x) => x.kind === "event").map(exceptionKey).sort()).toEqual(
        [`event:row:${finding.rowId}`, `event:attestation:${attested.attestationId}`].sort(),
      );
      // A READ HEALS NOTHING (A-1); THE NEXT ACT HEALS BOTH, in each row's author's name.
      expect(await eventsOf(exceptionEventReference(finding.rowId))).toEqual([]);
      await setExceptionStatus(priya, W.assets.b.id, { ...actor, key: finding.key, status: "explained", note: "the investor was known to the registrar" });
      expect(await eventsOf(exceptionEventReference(finding.rowId))).toMatchObject([{ type: "ExceptionRecorded", stream: `settlement:${DS.sAffirmed.id}`, actor_user_id: W.people.priya.id }]);
      expect(await eventsOf(attestationEventReference(attested.attestationId))).toMatchObject([{ type: "AssetAttested", stream: `asset:${W.assets.b.id}` }]);
      const after = await readAudit(priya, W.assets.b.id);
      if (!after.tokenised) throw new Error("B is tokenised");
      expect(after.exceptions.filter((x) => x.kind === "event")).toEqual([]);
    });
  });

  describe("(e) the gates — each refused, nothing written; the row's seat the live one", () => {
    it("a mediator alone, an issuer alone, an auditor on another asset, a revoked auditor seat", async () => {
      // STAGED: Kai seated as D's auditor, the desk resolved — then the seat revoked.
      await owner.query(`insert into seats (tenant_id, asset_id, user_id, role, granted_by) values ($1, $2, $3, 'auditor', $4)`, [
        W.tenants.halford.id, W.assets.d.id, W.people.kai.id, W.people.martin.id,
      ]);
      const kai = await resolveDesk(W.people.kai.id, W.tenants.halford.slug);
      await owner.query(`update seats set revoked_at = now() where asset_id = $1 and user_id = $2 and role = 'auditor'`, [W.assets.d.id, W.people.kai.id]);
      const before = await footprint();
      const cases: [string, Desk, Person, string][] = [
        ["a mediator alone (Martin on D)", await deskOf("martin"), "martin", W.assets.d.id],
        ["an issuer alone (Martin on B)", await deskOf("martin"), "martin", W.assets.b.id],
        ["an auditor on another asset (Priya, B's, on D)", await deskOf("priya"), "priya", W.assets.d.id],
        ["a revoked auditor seat (Kai on D)", kai, "kai", W.assets.d.id],
      ];
      for (const [name, desk, person, assetId] of cases) {
        const actor = { actorUserId: W.people[person].id };
        expect(await refusalOf(recordFinding(desk, assetId, { ...actor, subject: { kind: "asset" }, note: "x" })), name).toBe("no-seat");
        expect(await refusalOf(setExceptionStatus(desk, assetId, { ...actor, key: "supply:readback-missing", status: "explained", note: "x" })), name).toBe("no-seat");
        expect(await refusalOf(attest(desk, assetId, { ...actor, periodFrom: "2026-10-01", periodTo: today(), finding: "x" }, stub([]))), name).toBe("no-seat");
      }
      expect(await footprint()).toEqual(before);
    });

    it("the row carries the seat the live lookup returned, and its person", async () => {
      const done = await recordFinding(await deskOf("tom"), W.assets.d.id, { actorUserId: W.people.tom.id, subject: { kind: "asset" }, note: "the seat on the row" });
      const { rows } = await owner.query<{ seat_id: string; user_id: string }>(`select seat_id, user_id from exceptions where id = $1`, [done.rowId]);
      expect(rows).toEqual([{ seat_id: await liveSeat(owner, W, "d", "tom", "auditor"), user_id: W.people.tom.id }]);
    });
  });

  describe("(f) the attestation", () => {
    it("the gates, as a pure function: the period, the finding, the cursor", () => {
      const ok = { periodFrom: "2026-10-01", periodTo: "2026-10-07", today: "2026-10-08", finding: "no findings", cursor: CURSOR };
      expect(attestationRefusal(ok)).toBeNull();
      expect(attestationRefusal({ ...ok, periodTo: "2026-10-08" })).toBeNull();
      expect(attestationRefusal({ ...ok, periodFrom: "2026-10-07", periodTo: "2026-10-07" })).toBeNull();
      expect(attestationRefusal({ ...ok, periodFrom: "2026-10-08", periodTo: "2026-10-07" })).toBe("period");
      expect(attestationRefusal({ ...ok, periodTo: "2026-10-09" })).toBe("period");
      // ADDENDUM 2, NIT (c): a real calendar date, or the period's sentence — never a fault at the insert.
      expect(attestationRefusal({ ...ok, periodFrom: "2026-02-30", periodTo: "2026-03-01" })).toBe("period");
      expect(attestationRefusal({ ...ok, periodFrom: "2026-09-01", periodTo: "2026-09-31" })).toBe("period");
      expect(attestationRefusal({ ...ok, periodFrom: "2026-13-01", periodTo: "2026-10-07" })).toBe("period");
      expect(attestationRefusal({ ...ok, finding: "   " })).toBe("finding-required");
      expect(attestationRefusal({ ...ok, cursor: null })).toBe("no-cursor");
    });

    it("the row: at the cursor, the read's results, the exceptions with their statuses, rendered ONCE with its own clock and id, summed — and its event", async () => {
      const tom = await deskOf("tom");
      const calls: AttestationFacts[] = [];
      const view = await readAudit(tom, W.assets.d.id);
      if (!view.tokenised) throw new Error("D is tokenised");
      const done = await attest(tom, W.assets.d.id, { actorUserId: W.people.tom.id, periodFrom: "2026-10-01", periodTo: today(), finding: "first attestation of D" }, stub(calls));
      expect(calls).toHaveLength(1);
      const [facts] = calls as [AttestationFacts];
      const { rows } = await owner.query(`select * from attestations where id = $1`, [done.attestationId]);
      const row = rows[0] as Record<string, unknown>;
      expect(facts.attestationId).toBe(done.attestationId);
      expect(row).toMatchObject({ block: CURSOR.toString(), finding: "first attestation of D", seat_id: await liveSeat(owner, W, "d", "tom", "auditor"), user_id: W.people.tom.id });
      expect((row.created_at as Date).getTime(), "the row's clock is the one the document was rendered with").toBe(facts.at.getTime());
      expect(row.document).toBe(stub([])(facts));
      expect(row.document_sha256).toBe(sha256(row.document as string));
      expect(done.documentSha256).toBe(row.document_sha256);
      expect(row.results).toEqual(JSON.parse(JSON.stringify(attestationResults(view))));
      expect(row.exceptions).toEqual(
        expect.arrayContaining([expect.objectContaining({ kind: "finding", status: "open", settlementRef: S.sD1.ref })]),
      );
      expect(await eventsOf(attestationEventReference(done.attestationId))).toMatchObject([
        { type: "AssetAttested", stream: `asset:${W.assets.d.id}`, actor_user_id: W.people.tom.id, payload: { attestationId: done.attestationId, block: CURSOR.toString(), documentSha256: done.documentSha256 } },
      ]);
      const listed = await listAttestations(tom, W.assets.d.id);
      expect(listed[0]).toMatchObject({ id: done.attestationId, block: CURSOR, by: "Tom T.", documentSha256: done.documentSha256 });
    });

    it("addendum 2, #3 — heal, then read: an attestation made while an auditor row's event is lost freezes no event exception for it, and the event stands before the attestation's clock", async () => {
      const tom = await deskOf("tom");
      const found = await recordFinding(tom, W.assets.d.id, { actorUserId: W.people.tom.id, subject: { kind: "asset" }, note: "the heal comes first" });
      await owner.query(`delete from events where tenant_id = $1 and reference = $2`, [W.tenants.halford.id, exceptionEventReference(found.rowId)]);
      const done = await attest(tom, W.assets.d.id, { actorUserId: W.people.tom.id, periodFrom: "2026-10-01", periodTo: today(), finding: "healed first" }, stub([]));
      const { rows } = await owner.query<{ exceptions: { key: string }[]; created_at: Date }>(`select exceptions, created_at from attestations where id = $1`, [done.attestationId]);
      expect(rows[0]!.exceptions.map((x) => x.key)).not.toContain(`event:row:${found.rowId}`);
      const healed = await owner.query<{ created_at: Date }>(`select created_at from events where tenant_id = $1 and reference = $2`, [W.tenants.halford.id, exceptionEventReference(found.rowId)]);
      expect(healed.rows).toHaveLength(1);
      expect(healed.rows[0]!.created_at.getTime()).toBeLessThanOrEqual(rows[0]!.created_at.getTime());
    });

    it("a blank finding is refused at the act — nothing written", async () => {
      const before = await footprint();
      expect(await refusalOf(attest(await deskOf("tom"), W.assets.d.id, { actorUserId: W.people.tom.id, periodFrom: "2026-10-01", periodTo: today(), finding: "  " }, stub([])))).toBe("finding-required");
      expect(await footprint()).toEqual(before);
    });
  });

  describe("(h) the diff — against the last attestation's own cap table, at the cursor only (ruling 14)", () => {
    it("none before the first attestation", async () => {
      const e = await readAudit(await deskOf("tom"), W.assets.e.id);
      if (!e.tokenised || e.capTable.kind !== "read") throw new Error("E's cap table is read");
      expect(e.capTable).toMatchObject({ since: null });
    });

    it("a holder down and a holder new; then, the other way, a holder up and a holder gone; the unissued as it moved", async () => {
      const tom = await deskOf("tom");
      const actor = { actorUserId: W.people.tom.id };
      // D AT THE MIDDLE BLOCK: Tom 65. AT THE CURSOR: Tom 55, a stranger's key 10.
      await holdAt(W.blocks.middle);
      await attest(tom, W.assets.d.id, { ...actor, periodFrom: "2026-10-01", periodTo: today(), finding: "D at the middle block" }, stub([]));
      await holdAt(CURSOR);
      let d = await readAudit(tom, W.assets.d.id);
      if (!d.tokenised || d.capTable.kind !== "read") throw new Error("D's cap table is read");
      expect(d.capTable).toMatchObject({
        since: { block: W.blocks.middle, unissued: 0n, rows: [{ accountKey: hex(W.keys.tom), before: 65n, after: 55n }, { accountKey: hex(W.keys.stranger), before: null, after: 10n }] },
      });
      // THE OTHER WAY: attested at the cursor, read at the middle block.
      await attest(tom, W.assets.d.id, { ...actor, periodFrom: "2026-10-01", periodTo: today(), finding: "D at the cursor" }, stub([]));
      await holdAt(W.blocks.middle);
      d = await readAudit(tom, W.assets.d.id);
      if (!d.tokenised || d.capTable.kind !== "read") throw new Error("D's cap table is read");
      expect(d.capTable).toMatchObject({
        since: { block: CURSOR, rows: [{ accountKey: hex(W.keys.tom), before: 55n, after: 65n }, { accountKey: hex(W.keys.stranger), before: 10n, after: null }] },
      });
      await holdAt(CURSOR);
    });

    it("the unissued moves with the positions: F attested at the cursor, read above it", async () => {
      const tom = await deskOf("tom");
      await attest(tom, W.assets.f.id, { actorUserId: W.people.tom.id, periodFrom: "2026-10-01", periodTo: today(), finding: "F at the cursor" }, stub([]));
      await holdAt(8_000_600n);
      try {
        const f = await readAudit(tom, W.assets.f.id);
        if (!f.tokenised || f.capTable.kind !== "read") throw new Error("F's cap table is read");
        expect(f.capTable).toMatchObject({
          since: { block: CURSOR, unissued: -5n, rows: [{ accountKey: hex(W.keys.tom), before: 20n, after: 25n }, { accountKey: hex(W.keys.riverside), before: 10n, after: 10n }] },
        });
      } finally {
        await holdAt(CURSOR);
      }
    });

    it("at a chosen block, no diff — a historical read is not a comparison (ruling 14)", async () => {
      const d = await readAudit(await deskOf("tom"), W.assets.d.id, W.blocks.first);
      if (!d.tokenised || d.capTable.kind !== "read") throw new Error("D's cap table is read");
      expect(d.capTable).toMatchObject({ basis: "chosen", since: null });
    });
  });

  describe("(n) a read writes nothing", () => {
    it("readAudit, the mediator's exceptions (the test seam), readCaseFile and listMediationQueue leave every count as it was", async () => {
      const before = await footprint();
      const verdicts = async () => (await owner.query<{ n: number }>(`select count(*)::int as n from verdicts where tenant_id = $1`, [W.tenants.halford.id])).rows[0]?.n;
      const verdictsBefore = await verdicts();
      await readAudit(await deskOf("tom"), W.assets.d.id);
      await readAudit(await deskOf("priya"), W.assets.b.id);
      await readMediatorExceptionsForTests(await deskOf("martin"), W.assets.e.id);
      await readCaseFile(await deskOf("priya"), W.assets.b.id, DS.sReferred.id, W.people.priya.id);
      await listMediationQueue(await deskOf("priya"), W.assets.b.id, W.people.priya.id);
      expect(await footprint()).toEqual(before);
      expect(await verdicts(), "no verdict row written by any read — the provisional reading included").toBe(verdictsBefore);
    });
  });

  describe("chain chore 3 — the Audit reads what the gateway last said of itself (addendum 1, H)", () => {
    /** This file's own row (rule 27), the newest heartbeat, so the read takes it whatever else the table holds. */
    const INSTANCE = "audit-writes-chain-chore-3";
    it("readAudit carries the observation — a halt at block 26,495,435 — on the tokenised view", async () => {
      await owner.query(
        `insert into chain_service_status (instance, heartbeat_at, updated_at, watch_halted_at, watch_halt_block, watch_halt_text)
         values ($1, now() + interval '1 minute', now(), now() - interval '2 hours', 26495435, 'HALTED: block 26495436 executed under runtime 8001030')`,
        [INSTANCE],
      );
      try {
        const e = await readAudit(await deskOf("tom"), W.assets.e.id);
        if (!e.tokenised) throw new Error("E is tokenised");
        expect(e.observed?.watchHaltBlock).toBe(26_495_435n);
        expect(e.observed?.watchHaltText).toBe("HALTED: block 26495436 executed under runtime 8001030");
      } finally {
        await owner.query(`delete from chain_service_status where instance = $1`, [INSTANCE]);
      }
    });
  });
});
