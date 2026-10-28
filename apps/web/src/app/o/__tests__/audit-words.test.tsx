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
 * And W2 commit 8's own: the auditor's forms posted through the asset page's
 * one action — each act a row and its sentence, each refusal its key and
 * nothing written; every Audit message by its key through the page, on the
 * Audit tab only (ruling 15(b)); an attestation's banner, line, file and sum,
 * and the diff since it; a key the checks no longer raise, as history.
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
import { AUDIT_REFUSALS, type AuditView, decidedEventReference, readAudit, recordFinding, resolveDesk, settlementJudgmentReference } from "@/modules/platform";
import { UNDER_GATE } from "@/test/gate";
import { cardOf, recordOf } from "@/test/markup";
import { type HeldCursor, holdCursor } from "@/test/interpreter-cursor";
import { SRC, code, filesMatching } from "@/test/source-scan";
import { truncate } from "../_components/shared";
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
// DESK CHORE 8a: the case file is a page of its own — its sections the case page's cards.
import CasePage from "../[slug]/assets/[assetId]/cases/[settlementId]/page";
import { actOnAudit } from "../[slug]/assets/[assetId]/actions";
import { ACT_MESSAGES, AUDIT_MESSAGES, auditAttestations, clock, day } from "../_components/words";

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
/** The body's clock as a pattern (desk chore 5): `13 Oct 2026, 17:57 UTC`. */
const CLOCK = String.raw`\d+ [A-Z][a-z]{2} \d{4}, \d{2}:\d{2} UTC`;
const esc = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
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

/** A case on B, as `person` reads its own page (desk chore 8a, §3.2). */
async function casePage(person: Person, settlementId: string): Promise<string> {
  who.userId = W.people[person].id;
  who.email = W.people[person].email;
  const page = CasePage({ params: Promise.resolve({ slug: SLUG, assetId: W.assets.b.id, settlementId }), searchParams: Promise.resolve({}) }) as Promise<unknown>;
  return renderToStaticMarkup((await page) as Parameters<typeof renderToStaticMarkup>[0]);
}
/** One card's row, by its key: the row's lines. */
const rowOf = (html: string, card: string, key: string) => recordOf(cardOf(html, card)).find(([k]) => k === key)?.[1] ?? [];
/** The decision card's acts: the links in its head. */
const actLinksOf = (html: string) => {
  const card = cardOf(html, "The decision");
  return [...card.slice(0, card.indexOf("<dl")).matchAll(/<a\b[^>]*>([^<]*)<\/a>/g)].map((m) => m[1]);
};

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
      // THE CASE'S OWN PAGE since desk chore 8a, where the case file's sentences are.
      await casePage("priya", DS.sHeld.id),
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
      `finding · 40 tokens · ${truncate(W.settlements.sD1.ref)} · block ${CURSOR.toString()} · "screen the investor's next subscription before acceptance" · open · recorded by ${nameOf("tom")} (auditor) · ${clock(rows[0]!.created_at)}`,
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
    // DESK CHORE 8a: THE COUNT IS THE MEDIATE CARD'S ASIDE, amber where one is open.
    const aside = "oldest first · a case whose hold expired comes back to the top · open exceptions:";
    expect(words(await open("martin", W.assets.d.id, { tab: "mediate" }))).toContain(`${aside} 1`);
    expect(words(await open("tom", W.assets.d.id, { tab: "mediate" }))).toContain(`${aside} none`);
  });

  it("(k) the case file: the exceptions on this settlement, none where none, and a party's sentence", async () => {
    await ready();
    const ivy = await resolveDesk(W.people.ivy.id, SLUG);
    await recordFinding(ivy, W.assets.b.id, {
      actorUserId: W.people.ivy.id,
      subject: { kind: "settlement", settlementId: DS.sHeld.id },
      note: "the counterparty is new to this asset",
    });
    // DESK CHORE 8a: THE DECISION CARD'S *exceptions* ROW on the case's own page — a line each, `none`, or a party's sentence.
    const withOne = rowOf(await casePage("priya", DS.sHeld.id), "The decision", "exceptions");
    expect(withOne.length, "the row holds the finding").toBeGreaterThan(0);
    expect(withOne.some((l) => new RegExp(`^finding · open · recorded by ${esc(nameOf("ivy"))} \\(auditor\\), ${CLOCK} — "the counterparty is new to this asset"$`).test(l))).toBe(true);
    expect(rowOf(await casePage("priya", DS.sCleared.id), "The decision", "exceptions")).toEqual(["none"]);
    // TOM ORDERED sHeld.
    const partyPage = await casePage("tom", DS.sHeld.id);
    expect(rowOf(partyPage, "The decision", "exceptions")).toEqual(["not shown to a party"]);
    expect(words(partyPage).join("\n")).not.toContain("the counterparty is new");
    // ADDENDUM 2, #7: TOM'S ACCOUNT SENDS THE STRANGER'S sB2 — a party by his key on its legs, no order of his.
    const onTheLeg = await casePage("tom", W.settlements.sB2.id);
    expect(rowOf(onTheLeg, "The decision", "exceptions")).toEqual(["not shown to a party"]);
    expect(words(onTheLeg).join("\n")).not.toContain("UNKNOWN_COUNTERPARTY");
    expect(words(onTheLeg).join("\n")).not.toContain("refusal without a completed revert");
  });

  it("(k) a decided case whose event was lost offers \"complete the decision\" — the control R-22 lacked", async () => {
    await ready();
    await owner.query(`delete from events where tenant_id = $1 and reference = $2`, [W.tenants.halford.id, decidedEventReference(DS.sAffirmed.id)]);
    // DESK CHORE 8a: THE ONE CONTROL, A LINK TO ITS PAGE, in the decision card's head on the case's own page.
    const html = await casePage("priya", DS.sAffirmed.id);
    expect(actLinksOf(html)).toEqual(["Complete the decision"]);
    expect(rowOf(html, "The decision", "exceptions").some((l) => l.startsWith("event · ") && l.includes("SettlementDecided not recorded for decision"))).toBe(true);
  });

  it("(i) the provisional line on a referred, undecided case; and a dead attempt's run said as the one that binds, with no provisional line (ruling 8)", async () => {
    await ready();
    // DESK CHORE 8a: R-21's READING IS *The case* CARD'S OWN ROW on the case's page.
    const referred = rowOf(await casePage("priya", DS.sReferred.id), "The case", "provisional");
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
    const deadPage = await casePage("priya", DS.sDeadAttempt.id);
    const dead = rowOf(deadPage, "The case", "settlement-time verdict");
    expect(dead.some((l) => l.startsWith("SETTLE · allowed · reasons: none · ruleset ") && l.endsWith(`· recorded ${clock(rows[0]!.created_at)} by an attempt that did not complete — this run binds any decision (R-21)`))).toBe(true);
    expect(words(deadPage).join("\n")).not.toContain("if decided now");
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
    // DESK CHORE 8a: THE DECISION CARD'S *holds* ROW on the case's own page.
    const lines = rowOf(await casePage("priya", DS.sRefused.id), "The decision", "holds");
    expect(lines.some((l) => l.startsWith(`hold by ${nameOf("priya")} (mediator) · awaiting documents`) && l.endsWith(`· ended by the decision, ${hhmm(decidedAt)} UTC`))).toBe(true);
  });

  /**
   * Posts an auditor's form to the asset page's action with fields it BUILDS
   * ITSELF, never read from the rendered form — `pnpm smoke` drives the real
   * forms under the unbound-action guard (W1's rule, addendum 4 #16).
   */
  async function postAudit(person: Person, assetId: string, fields: Record<string, string>): Promise<string> {
    who.userId = W.people[person].id;
    who.email = W.people[person].email;
    const form = new FormData();
    for (const [field, value] of Object.entries({ slug: SLUG, assetId, act: "", key: "", subject: "", note: "", periodFrom: "", periodTo: "", finding: "", ...fields })) {
      form.set(field, value);
    }
    const thrown = await actOnAudit(form).then(
      () => null,
      (cause: Error) => cause.message,
    );
    const to = thrown?.match(/^NEXT_REDIRECT (.*)$/)?.[1];
    if (!to) throw new Error(`the act did not redirect: ${thrown}`);
    return to;
  }
  const answered = (assetId: string, msg: string) => `/o/${SLUG}/assets/${assetId}?tab=audit&msg=${msg}`;
  const rowsOn = async (assetId: string) =>
    (
      await owner.query<{ key: string; status: string; note: string }>(
        `select key, status, note from exceptions where tenant_id = $1 and asset_id = $2 order by created_at, id`,
        [W.tenants.halford.id, assetId],
      )
    ).rows;

  it("the auditor's forms, posted (§4.13): a finding on the asset recorded, explained, closed and reopened — each a row and its sentence, its history beneath it; each refusal its key, nothing written", async () => {
    await ready();
    const D = W.assets.d.id;
    const before = (await rowsOn(D)).length;
    expect(await postAudit("tom", D, { act: "record", subject: "asset", note: "the register is thin — two holders" })).toBe(answered(D, "recorded"));
    const [recorded] = (await rowsOn(D)).slice(before);
    expect(recorded).toMatchObject({ status: "open", note: "the register is thin — two holders" });
    const key = recorded!.key;
    expect(await postAudit("tom", D, { act: "explain", key, note: "two holders is this tranche's design" })).toBe(answered(D, "explained"));
    expect(await postAudit("tom", D, { act: "explain", key, note: "again" })).toBe(answered(D, "already"));
    expect(await postAudit("tom", D, { act: "close", key, note: "nothing further" })).toBe(answered(D, "closed"));
    expect(await postAudit("tom", D, { act: "reopen", key, note: "a third holder appeared" })).toBe(answered(D, "reopened"));
    expect((await rowsOn(D)).slice(before).map((row) => row.status)).toEqual(["open", "explained", "closed", "open"]);
    // EVERY ROW IN ITS OWN WORD, beneath the line — and the line ends on the latest.
    const lines = words(sectionOf(await open("tom", D, { tab: "audit" }), "Audit"));
    const line = lines.find((l) => l.startsWith("finding · the asset · "));
    expect(line).toMatch(new RegExp(`^finding · the asset · block 8000400 · "the register is thin — two holders" · open · reopened by .+ \\(auditor\\) · ${CLOCK} — "a third holder appeared"$`));
    expect(lines[lines.indexOf(line!) + 1]).toMatch(new RegExp(`^recorded ${CLOCK} · explained ${CLOCK} · closed ${CLOCK} · reopened ${CLOCK}$`));

    // REFUSED BY KEY, NOTHING WRITTEN.
    const written = (await rowsOn(D)).length;
    expect(await postAudit("tom", D, { act: "record", subject: `holder:${hex(W.keys.riverside)}`, note: "x" })).toBe(answered(D, "not-a-holder"));
    expect(await postAudit("tom", D, { act: "record", subject: `settlement:${W.settlements.sB1.id}`, note: "x" })).toBe(answered(D, "not-this-asset"));
    expect(await postAudit("tom", D, { act: "record", subject: "the asset", note: "x" })).toBe(answered(D, "invalid"));
    expect(await postAudit("tom", D, { act: "record", subject: "asset", note: "   " })).toBe(answered(D, "invalid"));
    expect(await postAudit("tom", D, { act: "explain", key: "coverage:00000000-0000-4000-8000-000000000000", note: "x" })).toBe(answered(D, "no-such-exception"));
    // MARTIN AUDITS NOTHING.
    expect(await postAudit("martin", D, { act: "record", subject: "asset", note: "x" })).toBe(answered(D, "no-seat"));
    expect((await rowsOn(D)).length).toBe(written);
  });

  it("every Audit message by its key, through the page — on the Audit tab, and only there (ruling 15(b))", async () => {
    await ready();
    const D = W.assets.d.id;
    for (const [key, sentence] of Object.entries(AUDIT_MESSAGES)) {
      expect(words(await open("tom", D, { tab: "audit", msg: key })), key).toContain(sentence);
    }
    // PARSED AGAINST THE MAP OF THE TAB THE ADDRESS NAMES: another tab's key reads nothing, as an unknown one does.
    const banner = (html: string) => html.match(/<p role="status"[^>]*>([^<]*)<\/p>/)?.[1] ?? null;
    expect(banner(await open("tom", D, { tab: "audit", msg: "held" }))).toBeNull();
    expect(banner(await open("priya", W.assets.b.id, { tab: "mediate", msg: "recorded" }))).toBeNull();
    expect(banner(await open("tom", D, { tab: "audit", msg: "__proto__" }))).toBeNull();
    // ONE KEY, TWO TABS, EACH ITS OWN SENTENCE.
    expect(banner(await open("priya", W.assets.b.id, { tab: "audit", msg: "no-seat" }))).toBe(AUDIT_MESSAGES["no-seat"]);
    expect(banner(await open("priya", W.assets.b.id, { tab: "mediate", msg: "no-seat" }))).toBe(ACT_MESSAGES["no-seat"]);
  });

  it("an attestation, posted: the banner says the record's block; its line as click 5 has it, with its file and its sum; the diff since it — and an attestation the address names that is not this asset's says no block", async () => {
    await ready();
    const D = W.assets.d.id;
    const today = new Date().toISOString().slice(0, 10);
    expect(await postAudit("tom", D, { act: "attest", periodFrom: today, periodTo: "2026-01-01", finding: "x" })).toBe(answered(D, "period"));
    expect(await postAudit("tom", D, { act: "attest", periodFrom: "2026-10-01", periodTo: today, finding: "  " })).toBe(answered(D, "finding-required"));
    const to = await postAudit("tom", D, { act: "attest", periodFrom: "2026-10-01", periodTo: today, finding: "first attestation of D: two settled, both covered" });
    const id = to.match(/&attestation=([0-9a-f-]{36})$/)?.[1];
    expect(to).toBe(`${answered(D, "attested")}&attestation=${id}`);
    const { rows } = await owner.query<{ created_at: Date; document_sha256: string }>(`select created_at, document_sha256 from attestations where id = $1`, [id]);
    const row = rows[0]!;

    const html = await open("tom", D, { tab: "audit", msg: "attested", attestation: id! });
    expect(words(html)).toContain(`attested at block ${CURSOR} — a new attestation never edits an old one`);
    const tab = sectionOf(html, "Audit");
    const items = [...tab.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/g)].map((m) => words(m[1]!).join(" "));
    expect(items.filter((item) => item.startsWith("attested by "))).toEqual([
      `attested by ${nameOf("tom")} (auditor) · block ${CURSOR} · period 1 Oct 2026 – ${day(new Date(`${today}T00:00:00Z`))} · ${clock(row.created_at)} · supply: the four agree at 65 · coverage: 2 settled · 2 carry the decision that signed them · refusals: none · evidence: 2 settlements · 12 steps expected · 12 present · exceptions in scope: 2 (open) · "first attestation of D: two settled, both covered" · file · sha256 ${row.document_sha256}`,
    ]);
    expect(tab).toContain(`href="/o/${SLUG}/assets/${D}/attestations/${id}"`);
    // NOTHING MOVED SINCE: every holder unchanged, and so said.
    expect(words(tab)).toContain(
      `since the attestation at block ${CURSOR} (${clock(row.created_at)}): ${nameOf("tom")} unchanged · a holder known only by key ${truncate(hex(W.keys.stranger))} unchanged · unissued unchanged · no holder gone, none new`,
    );
    // THE BLOCK IS THE RECORD'S: an id that is no attestation of this asset's says none.
    expect(words(await open("tom", D, { tab: "audit", msg: "attested", attestation: W.settlements.sD1.id }))).toContain(AUDIT_MESSAGES.attested);
    // NO CURSOR, NO BLOCK TO ATTEST AT: the form is not offered, and the gate's sentence stands in its place —
    // on the real read with its cursor taken off, a cursor being a row no test can delete.
    const view = await readAudit(await resolveDesk(W.people.tom.id, SLUG), D);
    expect(auditAttestations({ ...view, cursor: null } as AuditView, [], new Date(), () => "")).toMatchObject({ form: { refusal: AUDIT_REFUSALS["no-cursor"] } });
    expect(auditAttestations(view, [], new Date(), () => "")?.form).toHaveProperty("cursor");
    // THE FORM'S TWO DAYS ARE A DATE INPUT'S VALUES, NOT SENTENCES (desk chore 5): ISO, the one form a browser takes there.
    const form = auditAttestations(view, [], new Date(Date.UTC(2026, 9, 25, 12, 0)), () => "")?.form as { from: string; to: string };
    expect(form.to).toBe("2026-10-25");
    expect(form.from).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("a row on a key the checks no longer raise is history — under its own heading, in §4.14's line", async () => {
    await ready();
    const D = W.assets.d.id;
    const seat = await liveSeat(owner, W, "d", "tom", "auditor");
    const key = `evidence:${W.settlements.sD1.id}:receiver_claim`;
    // STAGED AS THE OWNER: an explanation on a gap D's evidence no longer shows.
    const { rows } = await owner.query<{ created_at: Date }>(
      `insert into exceptions (tenant_id, asset_id, key, kind, settlement_id, status, note, seat_id, user_id)
       values ($1, $2, $3, 'evidence', $4, 'explained', 'the claim landed late', $5, $6)
       returning created_at`,
      [W.tenants.halford.id, D, key, W.settlements.sD1.id, seat, W.people.tom.id],
    );
    const lines = words(sectionOf(await open("tom", D, { tab: "audit" }), "Audit"));
    expect(lines).toContain("no longer raised by the checks");
    expect(lines).toContain(`${key} · explained by ${nameOf("tom")} · ${clock(rows[0]!.created_at)} — "the claim landed late" · no longer raised by the checks`);
  });
});
