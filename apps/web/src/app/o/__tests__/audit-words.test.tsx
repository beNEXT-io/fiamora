/**
 * SPEC-0005 W2 — THE AUDITOR'S WRITES AND THE MEDIATOR'S VIEW, IN WORDS: the
 * pages as a person reads them (`/o/[slug]/assets/[assetId]`), the brief's
 * words and the order's §4.14 where the brief left them.
 *
 * The decoys (the order's §6; the addendum's rulings by number):
 *
 *   the Audit tab with hands — the read-only line gone; the exceptions with
 *       their status, their latest row and their forms; the record form
 *       offering this asset's settlements, its current holders by key with
 *       their names, and the asset (ruling 12); attestations, none yet, and
 *       the attest form; the diff's two words — none before the first, and at
 *       a chosen block not shown (ruling 14);
 *   (i) the provisional line on a referred, undecided case; and where a dead
 *       attempt left its run recorded, that run said as binding and no
 *       provisional line (ruling 8);
 *   (j) a hold the decision ended, in its fourth word;
 *   (k) the queue's count of the asset's open exceptions — "none" for a
 *       mediator whose own case carries the only one (ruling 13); the case
 *       file's section; the party's sentence; the control a lost event offers;
 *   (l) the four C2/C3 placeholders — gone from the words and from every page.
 *
 * COMMITTED RED (W2 commit 1): the words are W2 commits 7 and 8's; the acts
 * the decoys run are commits 4 and 5's.
 *
 * This file's own namespace (rule 27): ids and key bytes `a7e57a04-…`, slugs
 * `w2-words-…`, addresses `…@w2-words.invalid`, chain codes `W2WRD…`, names
 * `W2 Words …`.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Pool } from "pg";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ownerPool } from "@/db/__tests__/helpers";
import { recordFinding, resolveDesk, settlementJudgmentReference } from "@/modules/platform";
import { UNDER_GATE } from "@/test/gate";
import { type HeldCursor, holdCursor } from "@/test/interpreter-cursor";
import { SRC, code, filesMatching } from "@/test/source-scan";
import { truncate } from "@/app/signed-in/issuance/_components/shared";
import { liveSeat, mediationWorld, plantDeskWorld, plantMediationWorld, sweepDeskWorld } from "@/test/mediation-world";

const who = vi.hoisted(() => ({ userId: null as string | null, email: "" }));

vi.mock("@/auth", () => ({
  getSession: async () =>
    who.userId === null
      ? null
      : { userId: who.userId, subject: "audit-words", email: who.email, issuer: "urn:fiamora:test", absoluteExpiry: 0, issuedAt: 0 },
}));

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  redirect: (to: string) => {
    throw new Error(`NEXT_REDIRECT ${to}`);
  },
}));

import AssetPage from "../[slug]/assets/[assetId]/page";

const W = mediationWorld(
  { prefix: "a7e57a04", slug: "w2-words", domain: "w2-words.invalid", code: "W2WRD", name: "W2 Words" },
  Date.now() - 10 * 3_600_000,
);
const DS = W.desk.settlements;
const DD = W.desk.decisions;
const SLUG = W.tenants.halford.slug;
const CURSOR = 8_000_400n;
type Person = keyof typeof W.people;

const nameOf = (person: Person) => W.people[person].display ?? W.people[person].email;
/** `2026-09-08 21:04`, the panels' stamp, in UTC. */
const stamp = (d: Date) => d.toISOString().slice(0, 16).replace("T", " ");
const hhmm = (d: Date) => stamp(d).slice(11);
const hex = (bytes: Buffer) => `0x${bytes.toString("hex")}`;

/** The four sentences C2 and C3 left for W2 — each must retire. */
const PLACEHOLDERS = [
  "the attestation arrives with W2",
  "the diff arrives with W2",
  "every status open until W2",
  "the mediator's view of them arrives with W2",
] as const;

let owner: Pool;
let held: HeldCursor | undefined;
let prepared: Promise<void> | undefined;
const ready = () => (prepared ??= prepare());

async function prepare(): Promise<void> {
  await plantMediationWorld(owner, W, { onChainIds: true });
  await plantDeskWorld(owner, W);
  held = await holdCursor({ interpreter: { block: CURSOR, at: new Date(Date.now() - 30 * 60_000) } });
}

async function open(person: Person, assetId: string, query: Record<string, string> = {}): Promise<string> {
  who.userId = W.people[person].id;
  who.email = W.people[person].email;
  return renderToStaticMarkup(await AssetPage({ params: Promise.resolve({ slug: SLUG, assetId }), searchParams: Promise.resolve(query) }));
}

const words = (html: string) =>
  html
    .replace(/<[^>]+>/g, "\n")
    .replaceAll("&#x27;", "'")
    .replaceAll("&quot;", '"')
    .replaceAll("&amp;", "&")
    .replaceAll("&gt;", ">")
    .replaceAll("&lt;", "<")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
const sectionOf = (html: string, label: string) => html.match(new RegExp(`<section aria-label="${label}"[\\s\\S]*?</section>`))?.[0] ?? "";
const buttonsIn = (html: string) => [...html.matchAll(/<button\b[^>]*type="submit"[^>]*>([^<]*)<\/button>/g)].map((m) => m[1]);

describe.runIf(UNDER_GATE)("the auditor's writes and the mediator's view, in words (SPEC-0005 W2) — under the gate only", () => {
  beforeAll(() => {
    owner = ownerPool();
  });

  afterAll(async () => {
    try {
      await held?.release();
      if (prepared) {
        const left = await sweepDeskWorld(owner, W);
        expect(Object.entries(left).filter(([, n]) => n !== 0), "this file leaves nothing behind, counted by its marks").toEqual([]);
      }
    } finally {
      await owner.end();
    }
  });

  it("(l) the four placeholders are gone — from the words, from every page's source, and from the tabs as rendered", async () => {
    await ready();
    const sources = await filesMatching(/./, { excluding: (file) => !file.startsWith("app/") || file.includes("__tests__") });
    for (const file of sources) {
      const body = code(await readFile(path.join(SRC, file), "utf8"));
      for (const sentence of PLACEHOLDERS) expect(body.includes(sentence), `${file} still says "${sentence}"`).toBe(false);
    }
    const rendered = [
      await open("tom", W.assets.d.id, { tab: "audit" }),
      await open("priya", W.assets.b.id, { tab: "mediate", case: DS.sHeld.id }),
    ].join("\n");
    for (const sentence of PLACEHOLDERS) expect(rendered).not.toContain(sentence);
  });

  it("the Audit tab with hands: no read-only line; nothing raised and nothing recorded; the record form's subjects; attestations none yet; the diff none before the first (ruling 12)", async () => {
    await ready();
    const audit = sectionOf(await open("tom", W.assets.d.id, { tab: "audit" }), "Audit");
    const lines = words(audit);
    expect(lines.join("\n")).not.toContain("Read-only");
    expect(lines).toContain("none raised by the checks · none recorded");
    expect(lines).toContain("no attestation yet — the diff begins with the first");
    expect(lines).toContain("attestations: none yet");
    expect(buttonsIn(audit)).toEqual(expect.arrayContaining(["record an exception", "attest"]));
    // THE SUBJECTS ON OFFER: D's settlements by reference, D's current holders by key WITH their names, the asset.
    expect(audit).toContain(`value="settlement:${W.settlements.sD1.id}"`);
    expect(audit).toContain(`value="holder:${hex(W.keys.tom)}"`);
    expect(lines).toContain(`${nameOf("tom")} · ${truncate(hex(W.keys.tom))}`);
    expect(audit).toContain(`value="asset"`);
    // A KEY HOLDING NOTHING TODAY IS NOT OFFERED: Riverside holds F, not D.
    expect(audit).not.toContain(`value="holder:${hex(W.keys.riverside)}"`);
  });

  it("a finding recorded, in the brief's line — the subject, the block, the words, open, who and when; explain and close beside it", async () => {
    await ready();
    const done = await recordFinding(await resolveDesk(W.people.tom.id, SLUG), W.assets.d.id, {
      actorUserId: W.people.tom.id,
      subject: { kind: "settlement", settlementId: W.settlements.sD1.id },
      note: "screen the investor's next subscription before acceptance",
    });
    const { rows } = await owner.query<{ created_at: Date }>(`select created_at from exceptions where id = $1`, [done.rowId]);
    const audit = sectionOf(await open("tom", W.assets.d.id, { tab: "audit" }), "Audit");
    const line = words(audit).find((l) => l.startsWith("finding · "));
    expect(line).toBe(
      `finding · 40 tokens · ${truncate(W.settlements.sD1.ref)} · block ${CURSOR.toString()} · "screen the investor's next subscription before acceptance" · open · recorded by ${nameOf("tom")} (auditor) · ${stamp(rows[0]!.created_at)} UTC`,
    );
    expect(buttonsIn(audit)).toEqual(expect.arrayContaining(["explain", "close"]));
    expect(buttonsIn(audit)).not.toContain("reopen");
  });

  it("the diff, at a chosen block, is not shown — a historical read is not a comparison (ruling 14)", async () => {
    await ready();
    const lines = words(sectionOf(await open("tom", W.assets.d.id, { tab: "audit", block: W.blocks.first.toString() }), "Audit"));
    expect(lines).toContain("diff: shown at the cursor only");
    expect(lines).not.toContain("no attestation yet — the diff begins with the first");
  });

  it("(k) ruling 13 — the queue counts the asset's open exceptions, and a mediator whose own case carries the only one reads none", async () => {
    await ready();
    // STAGED: Tom a mediator on D too — the party to sD1, whose finding (above) is D's only exception.
    await owner.query(`insert into seats (tenant_id, asset_id, user_id, role, granted_by) values ($1, $2, $3, 'mediator', $4)`, [
      W.tenants.halford.id, W.assets.d.id, W.people.tom.id, W.people.martin.id,
    ]);
    expect(words(await open("martin", W.assets.d.id, { tab: "mediate" }))).toContain("open exceptions on this asset: 1");
    expect(words(await open("tom", W.assets.d.id, { tab: "mediate" }))).toContain("open exceptions on this asset: none");
  });

  it("(k) the case file: the exceptions on this settlement, none where none, and a party's sentence", async () => {
    await ready();
    const ivy = await resolveDesk(W.people.ivy.id, SLUG);
    await recordFinding(ivy, W.assets.b.id, {
      actorUserId: W.people.ivy.id,
      subject: { kind: "settlement", settlementId: DS.sHeld.id },
      note: "the counterparty is new to this asset",
    });
    const withOne = words(sectionOf(await open("priya", W.assets.b.id, { tab: "mediate", case: DS.sHeld.id }), "Case file"));
    expect(withOne).toContain("exceptions on this settlement");
    expect(withOne.some((l) => l.startsWith(`finding · open · recorded by ${nameOf("ivy")} (auditor), `) && l.endsWith(`UTC — "the counterparty is new to this asset"`))).toBe(true);
    expect(words(sectionOf(await open("priya", W.assets.b.id, { tab: "mediate", case: DS.sCleared.id }), "Case file"))).toContain("exceptions on this settlement: none");
    // TOM ORDERED sHeld.
    const party = words(sectionOf(await open("tom", W.assets.b.id, { tab: "mediate", case: DS.sHeld.id }), "Case file"));
    expect(party).toContain("exceptions: not shown to a party");
    expect(party.join("\n")).not.toContain("the counterparty is new");
  });

  it("(k) a decided case whose event was lost offers \"complete the decision\" — the control R-22 lacked", async () => {
    await ready();
    await owner.query(`delete from events where tenant_id = $1 and reference = $2`, [W.tenants.halford.id, `settlement.decided:${DS.sAffirmed.id}`]);
    const html = await open("priya", W.assets.b.id, { tab: "mediate", case: DS.sAffirmed.id });
    expect(buttonsIn(sectionOf(html, "Mediate"))).toContain("complete the decision");
    expect(words(sectionOf(html, "Case file")).some((l) => l.startsWith("event · ") && l.includes("SettlementDecided not recorded for decision"))).toBe(true);
  });

  it("(i) the provisional line on a referred, undecided case; and a dead attempt's run said as the one that binds, with no provisional line (ruling 8)", async () => {
    await ready();
    const referred = words(sectionOf(await open("priya", W.assets.b.id, { tab: "mediate", case: DS.sReferred.id }), "Case file"));
    expect(referred.some((l) => /^if decided now, the rules would say: SETTLE · allowed · reasons: none · ruleset \S+ — provisional: recorded nowhere; the run that binds is made at the decision$/.test(l))).toBe(true);
    // STAGED AS THE OWNER: the second run recorded, no decision.
    const { rows } = await owner.query<{ created_at: Date }>(
      `insert into verdicts (tenant_id, subject_id, action, allowed, reasons, ruleset_version, context, reference)
       select $1, p.user_id, 'SETTLE', true, '[]'::jsonb, o.ruleset_version, jsonb_build_object('settlementId', $2::text), $3
         from chain_settlements s join orders r on r.id = s.order_id join participations p on p.id = r.participation_id
         join offerings o on o.id = r.offering_id
        where s.id = $2::uuid
       returning created_at`,
      [W.tenants.halford.id, DS.sDeadAttempt.id, settlementJudgmentReference(DS.sDeadAttempt.id)],
    );
    const dead = words(sectionOf(await open("priya", W.assets.b.id, { tab: "mediate", case: DS.sDeadAttempt.id }), "Case file"));
    expect(dead.some((l) => l.startsWith("settlement-time verdict: SETTLE · allowed · reasons: none · ruleset ") && l.endsWith(`· recorded ${stamp(rows[0]!.created_at)} UTC by an attempt that did not complete — this run binds any decision (R-21)`))).toBe(true);
    expect(dead.join("\n")).not.toContain("if decided now");
  });

  it("(j) a hold the decision ended — its fourth word, with the decision's clock", async () => {
    await ready();
    const seat = await liveSeat(owner, W, "b", "priya", "mediator");
    const decidedAt = DD.sRefused.decidedAt;
    await owner.query(
      `insert into holds (tenant_id, settlement_id, seat_id, user_id, reason_code, note, expires_at, created_at)
       values ($1, $2, $3, $4, 'HOLD_AWAITING_DOCUMENTS', 'staged', $5, $6)`,
      [W.tenants.halford.id, DS.sRefused.id, seat, W.people.priya.id, new Date(decidedAt.getTime() + 30 * 60_000), new Date(decidedAt.getTime() - 30 * 60_000)],
    );
    const lines = words(sectionOf(await open("priya", W.assets.b.id, { tab: "mediate", case: DS.sRefused.id }), "Case file"));
    expect(lines.some((l) => l.startsWith(`hold by ${nameOf("priya")} (mediator) · awaiting documents`) && l.endsWith(`· ended by the decision, ${hhmm(decidedAt)} UTC`))).toBe(true);
  });
});
