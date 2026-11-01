/**
 * SPEC-0005 W1 — THE WORDS, RENDERED: the brief's decoy (g).
 *
 * The page that shows W1's rows, rendered against the world's desk on B and
 * read from its markup (RENDERED, NOT MAPPED — rule 15):
 *
 *   the Issue tab — the offering line in its three forms: required with its
 *       reason, pinned by its issuer at its clock; not required with its
 *       reason; not required (before W1);
 *   the queue — the three ground shapes (referred · cleared · before W1), the
 *       hold column's three states (not held · held by … until · hold
 *       expired), the decided rows, and the expired hold at the top;
 *   the case file — its three sections (referral · holds · decision), and the
 *       act offered exactly where the gates would admit it: the full form on a
 *       referred case, refuse and hold only once the second run has refused
 *       (I-14), and none — the gate's own sentence instead — on a cleared,
 *       pre-W1, external or decided case, or to a party (I-6);
 *   the refusals — every gate's sentence is the one the page prints for its
 *       `?msg=`, parsed and never indexed;
 *   the decision's consequences (addendum 2) — the mediate job found by its
 *       reference, the live row read as the job (queued · running · signed at
 *       block N · failed after N attempts) with a failed earlier attempt beside
 *       it, a raise still owed; and a refusal's money, posted or owed;
 *   the Audit tab — a person's decision named for what it was, and their
 *       refusal held to its revert.
 *
 * CODES FOR PROFESSIONALS, WORDS FOR INVESTORS (I-8): the investor page's own
 * `SETTLEMENT_WORDS`, read from its source (rule 30), appear nowhere here.
 *
 * TWO THINGS ARE STOOD IN FOR, as in the C2 and C3 tab tests: the session and
 * `next/navigation`. `@/modules/platform`, `@/modules/chain` and the database
 * are the real ones. UNDER THE GATE ONLY: the world plants on-chain ids for
 * the audit (R-6), and the ratchet's case runs the act.
 *
 * COMMITTED RED (W1 commit 1, the job's and the money's lines amended by
 * commit 1b as addendum 2 words them): the desk's rows are migration 0058's
 * and the words commit 6's; commits 2–6 turn it green and edit nothing here.
 *
 * DESK CHORE 5 (the brief §3.1, §3.5, §3.6): every clock in the body is
 * `clock`'s — the referral's pin, a hold's from – until, the decision, the
 * completion — while the evidence rows keep the ISO stamp and the hold's
 * *until* keeps `hhmm`; the requirement is the Offerings tab's Mediator cell
 * without its reason, and the offering's page's Terms card with it.
 *
 * DESK CHORE 8a (the brief §3.1, §3.2; addendum 1): the queue is a table, so
 * each case's grounds and holder are its Verdict cell (A1, the tree's reason
 * words after ` · `); the case file is a page of its own, so its sections are
 * its cards' rows; the act is a link to a page of its own, so "offered" is
 * the decision card's links; and the act's answer lands on the case page —
 * but for the two refusals whose case page is gone for their reader, `no-seat`
 * and `unknown`, which the Settlements tab answers since desk chore 8c (W1's rule: a refusal
 * still reaches a person whose seats open another page). COMMITTED RED at
 * desk chore 8a's commit 1; commits 2–4 turn it green and edit nothing here.
 *
 * This file's own namespace (rule 27): ids and key bytes `dec1de02-…`, slugs
 * `w1-words-…`, addresses `…@w1-words.invalid`, chain codes `W1WRDS…`, names
 * `W1 Words …`.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Pool } from "pg";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ownerPool } from "@/db/__tests__/helpers";
import { truncate } from "../_components/shared";
import { REASON_ORDER } from "@/modules/compliance";
import { HOLD_REASON_CODES, decide, readCaseFile, resolveDesk } from "@/modules/platform";
import { UNDER_GATE } from "@/test/gate";
import { type HeldCursor, holdCursor } from "@/test/interpreter-cursor";
import { code, SRC } from "@/test/source-scan";
import { cardOf, recordOf, tableOf } from "@/test/markup";
import { liveSeat, mediationWorld, plantDeskWorld, plantMediationWorld, sweepDeskWorld } from "@/test/mediation-world";
import { REASON_WORDS, TABLE_WORDS, clock, hhmm } from "../_components/words";

const who = vi.hoisted(() => ({ userId: null as string | null, email: "" }));

vi.mock("@/auth", () => ({
  getSession: async () =>
    who.userId === null
      ? null
      : { userId: who.userId, subject: "decision-words", email: who.email, issuer: "urn:fiamora:test", absoluteExpiry: 0, issuedAt: 0 },
}));

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  redirect: (to: string) => {
    throw new Error(`NEXT_REDIRECT ${to}`);
  },
}));

import { SERVER_ERROR_SENTINEL } from "@/log";
import { actOnCase } from "../[slug]/assets/[assetId]/actions";
import AssetPage from "../[slug]/assets/[assetId]/page";
import CasePage from "../[slug]/assets/[assetId]/cases/[settlementId]/page";
// DESK CHORE 5: the offering's page carries its terms — the requirement with its reason among them.
import OfferingPage from "../[slug]/assets/[assetId]/offerings/[offeringId]/page";
// BENEATH ITS ASSET since desk chore 4 (§2.5): the old address is a redirect now.
import OrderEvidencePage from "../[slug]/assets/[assetId]/orders/[orderId]/page";

const W = mediationWorld(
  { prefix: "dec1de02", slug: "w1-words", domain: "w1-words.invalid", code: "W1WRDS", name: "W1 Words" },
  Date.now() - 10 * 3_600_000,
);
const D = W.desk;
const S = D.settlements;
const SLUG = W.tenants.halford.slug;
const B = W.assets.b.id;
type Person = keyof typeof W.people;

/** A person as the desk names them: the display name, else the address. */
const nameOf = (person: Person) => W.people[person].display ?? W.people[person].email;
const REQUIRED_REASON = "this offering's regime requires a review of every subscription";
const NO_REVIEW = "this offering's regime asks for no review of a subscription";
/** The Settlement cell of an issuance to `person`, as the Settlements table prints it. */
const issuanceTo = (person: Person) => `issuance → ${nameOf(person)}`;

/** Every gate's sentence, keyed as the page's `?msg=` carries it. */
const REFUSALS = {
  "no-seat": "no mediator seat on this asset",
  party: "you are a party to this settlement",
  decided: "decided already",
  // CHAIN CHORE 4 (addendum 2, B — R-50): the gate stays, its one sentence true of both kinds; `cleared` retired, `engine-mediating` new.
  "before-w1": "before W1 — not a person's: the engine's where it carries a verdict, the operator's recovery where it carries none",
  "engine-mediating": "the engine's affirmation is in flight — too late to take it",
  external: "raised by others — the operator's to refuse",
  unknown: "no such settlement on this asset",
  ratchet: "the settlement-time verdict refused — affirm is closed; refuse or hold",
} as const;

let owner: Pool;
let held: HeldCursor | undefined;
let prepared: Promise<void> | undefined;
const ready = () => (prepared ??= prepare());

async function prepare(): Promise<void> {
  await plantMediationWorld(owner, W, { onChainIds: true });
  await plantDeskWorld(owner, W);
  // THE AUDIT READS THE INTERPRETER'S CURSOR: held for the file, two and a half hours back.
  held = await holdCursor({ interpreter: { block: 8_400_000n, at: new Date(Date.now() - 150 * 60_000) } });
}

async function open(person: Person, query: Record<string, string> = {}): Promise<string> {
  who.userId = W.people[person].id;
  who.email = W.people[person].email;
  return renderToStaticMarkup(await AssetPage({ params: Promise.resolve({ slug: SLUG, assetId: B }), searchParams: Promise.resolve(query) }));
}

const words = (html: string) =>
  html
    .replace(/<[^>]+>/g, "\n")
    .replaceAll("&#x27;", "'")
    .replaceAll("&quot;", '"')
    .replaceAll("&amp;", "&")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

/** The Settlements table's rows (desk chores 8a, 8c): each row's seven cells, in the page's order. */
const queueRows = (html: string) => tableOf(html)?.rows.map((row) => row.cells) ?? [];
/** The one row whose Settlement and Tokens cells read so. */
const rowOf = (html: string, settlement: string, tokens: string) => {
  const found = queueRows(html).filter((cells) => cells[1] === settlement && cells[2] === tokens);
  expect(found, `one row for ${settlement} · ${tokens}`).toHaveLength(1);
  return found[0]!;
};

/** The case's own page, as `person` (desk chore 8a, §3.2). */
async function casePage(person: Person, settlementId: string, query: Record<string, string> = {}): Promise<string> {
  who.userId = W.people[person].id;
  who.email = W.people[person].email;
  const page = CasePage({ params: Promise.resolve({ slug: SLUG, assetId: B, settlementId }), searchParams: Promise.resolve(query) }) as Promise<unknown>;
  return renderToStaticMarkup((await page) as Parameters<typeof renderToStaticMarkup>[0]);
}
/** The case page's acts — the links in the decision card's head, by their words (desk chore 8a: an act is a page of its own). */
const actLinks = (html: string) => {
  const card = cardOf(html, "The decision");
  return [...card.slice(0, card.indexOf("<dl")).matchAll(/<a\b[^>]*>([^<]*)<\/a>/g)].map((m) => m[1]);
};
/** A card's rows, by its title. */
const rowsOf = (html: string, title: string) => recordOf(cardOf(html, title));
/** One row's lines, by its key. */
const lineOf = (html: string, title: string, key: string) => rowsOf(html, title).find(([k]) => k === key)?.[1] ?? [];
/** What the act came back to: the status line's words. */
const status = (html: string) => [...html.matchAll(/<p role="status"[^>]*>([\s\S]*?)<\/p>/g)].map((m) => words(m[1] ?? "").join(" "));

/** The investor page's own words for the four states — read from its source, never retyped (rule 30). */
async function investorWords(): Promise<string[]> {
  const src = code(await readFile(path.join(SRC, "app", "m", "[slug]", "invest", "page.tsx"), "utf8"));
  const block = src.match(/const SETTLEMENT_WORDS: Record<SettlementState, string> = \{([\s\S]*?)\};/);
  expect(block, "the investor page must hold SETTLEMENT_WORDS").not.toBeNull();
  const said = [...block![1]!.matchAll(/:\s*"([^"]+)"/g)].map((m) => m[1]!);
  expect(said.length, "a sweep over nothing agrees with everything").toBe(4);
  return said;
}

describe.runIf(UNDER_GATE)("the desk's first writes, in words — the requirement, the referral, the hold, the decision, the refusals, the coverage (SPEC-0005 W1, decoy g) — under the gate only", () => {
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

  it("the Offerings tab: the requirement in its three forms in the Mediator cell — required, pinned by its issuer at its clock; not required; before W1 — the reason left to the offering's page (desk chore 4; desk chore 5, §3.5)", async () => {
    await ready();
    const tab = await open("martin", { tab: "offerings" });
    const rows = tableOf(tab)?.rows ?? [];
    /** The Mediator cell of the row naming an offering — the table's seventh column. */
    const mediatorOf = (name: string) => {
      const found = rows.filter((row) => row.cells[1] === name);
      expect(found, `one row for ${name}`).toHaveLength(1);
      return found[0]!.cells[6];
    };
    expect(mediatorOf(D.offerings.required.name)).toBe(`required — pinned at publication by ${nameOf("martin")}, ${clock(D.offerings.required.publishedAt)}`);
    expect(mediatorOf(D.offerings.notRequired.name)).toBe("not required");
    expect(mediatorOf(W.offerings.b.name)).toBe("not required (before W1)");
    // SUMMARY FIRST: the reasons are the offering's page's, never the row's.
    expect(tab).not.toContain(REQUIRED_REASON);
    expect(tab).not.toContain(NO_REVIEW);
  });

  it("the offering's page: the requirement in its three forms on the Terms card's mediator row, the reason in quotes where one was stated (desk chore 5, §3.6)", async () => {
    await ready();
    /** The Terms card's mediator row on an offering's page: the word after its key. */
    const mediatorRowOf = async (offeringId: string) => {
      who.userId = W.people.martin.id;
      who.email = W.people.martin.email;
      const said = words(renderToStaticMarkup(await OfferingPage({ params: Promise.resolve({ slug: SLUG, assetId: B, offeringId }) })));
      return said[said.indexOf(TABLE_WORDS.terms[4]) + 1];
    };
    expect(await mediatorRowOf(D.offerings.required.id)).toBe(
      `required — "${REQUIRED_REASON}" · pinned at publication by ${nameOf("martin")}, ${clock(D.offerings.required.publishedAt)}`,
    );
    expect(await mediatorRowOf(D.offerings.notRequired.id)).toBe(`not required — "${NO_REVIEW}"`);
    expect(await mediatorRowOf(W.offerings.b.id)).toBe("not required (before W1)");
  });

  it("the queue: three ground shapes, the hold's three states and the decided rows, each in its Verdict cell — and the expired hold at the top (desk chore 8a, A1)", async () => {
    await ready();
    const html = await open("priya", { tab: "settlements" });
    const tom = issuanceTo("tom");
    const ivy = issuanceTo("ivy");
    const verdict = (settlement: string, tokens: string) => rowOf(html, settlement, tokens)[4];
    expect(rowOf(html, tom, "100").slice(1, 6)).toEqual([tom, "100", "£250.00", "referred — awaiting your decision", "pending"]);
    expect(verdict(tom, "20")).toBe(`referred — held by Priya P. until ${hhmm(D.holds.live.expiresAt)} UTC — awaiting documents`);
    expect(verdict(ivy, "30")).toBe(`hold expired ${hhmm(D.holds.expired.expiresAt)} UTC — Priya P. · awaiting your decision`);
    expect(rowOf(html, tom, "40").slice(4, 6)).toEqual(["referred — affirmed by Priya P. · reviewed — no concern", "settled"]);
    expect(rowOf(html, ivy, "60").slice(4, 6)).toEqual(["referred — refused by Priya P. · source of funds unclear", "reverted"]);
    expect(verdict(tom, "10")).toBe("cleared — the offering does not require a mediator");
    expect(verdict(tom, "12")).toBe("cleared — the offering does not require a mediator");
    expect(verdict(tom, "15")).toBe("allowed at order time (level 1)");
    // EVERY ROW'S AGE, the page's own clock against the world's.
    for (const cells of queueRows(html)) expect(cells[6]).toMatch(/^\d+ (h|min)$/);

    // A HELD-AND-EXPIRED CASE COMES BACK TO THE TOP: nobody has it any more.
    expect(queueRows(html)[0]?.slice(1, 3), "the expired hold leads the queue").toEqual([ivy, "30"]);
  });

  it("the case page: referral, holds and decision as its cards' rows — and the acts offered as links where, and only where, the gates admit them (desk chore 8a)", async () => {
    await ready();
    const martin = nameOf("martin");
    const pinned = `pinned at publication by ${martin} (issuer), ${clock(D.offerings.required.publishedAt)}`;

    const referred = await casePage("priya", S.sReferred.id);
    expect(rowsOf(referred, "The case")).toEqual(
      expect.arrayContaining([
        ["referral", [`referred: ${D.offerings.required.name} requires a mediator — "${REQUIRED_REASON}" — ${pinned}`]],
        // THE SECOND RUN IS THE DECISION'S (addendum 3, #4): a hold judges nothing.
        ["settlement-time verdict", ["not yet judged — runs when a decision is made"]],
      ]),
    );
    expect(rowsOf(referred, "The decision").slice(0, 2)).toEqual([
      ["decision", ["none yet — yours to make"]],
      ["holds", ["none"]],
    ]);
    expect(actLinks(referred), "the act, offered").toEqual(["Affirm", "Refuse", "Hold"]);

    const live = D.holds.live;
    expect(lineOf(await casePage("priya", S.sHeld.id), "The decision", "holds")).toEqual([
      `hold by Priya P. (mediator) · awaiting documents · "${live.note}" · ${clock(live.createdAt)} – ${clock(live.expiresAt)} · in force`,
    ]);
    const gone = D.holds.expired;
    expect(lineOf(await casePage("priya", S.sHoldExpired.id), "The decision", "holds")).toEqual([
      `hold by Priya P. (mediator) · awaiting counterparty · "${gone.note}" · ${clock(gone.createdAt)} – ${clock(gone.expiresAt)} · expired`,
    ]);

    const affirmed = await casePage("priya", S.sAffirmed.id);
    expect(lineOf(affirmed, "The decision", "decision")).toEqual([
      `affirmed by Priya P. (mediator) · reviewed — no concern · "${D.decisions.sAffirmed.note}" · ${clock(D.decisions.sAffirmed.decidedAt)} · verdict ${D.verdicts.vDecideAffirmed.id}`,
      // ITS MEDIATOR STEP'S BLOCK (the six steps from 8,300,040: the fourth).
      "the mediator's affirmation: signed at block 8300043",
    ]);
    expect(actLinks(affirmed), "decided: no act").toEqual([]);

    const refused = await casePage("priya", S.sRefused.id);
    expect(lineOf(refused, "The decision", "decision")).toEqual([
      `refused by Priya P. (mediator) · source of funds unclear · "${D.decisions.sRefused.note}" · ${clock(D.decisions.sRefused.decidedAt)} · verdict ${D.verdicts.vDecideRefused.id}`,
      "the mediator's refusal: signed at block 8300103",
      `the money's return: posted — order.refused:${D.orders.oRefused.id}`,
    ]);

    // CHAIN CHORE 4 (ruling 9.4; the order §0.8): A CLEARED CASE IS A PERSON'S TO TAKE — the three acts, and in the
    // decision card's last row, where the retired refusal stood, the sentence that says whose it is and until when.
    for (const [key, referral] of [
      [
        "sCleared",
        `cleared: ${D.offerings.notRequired.name} does not require a mediator — "${NO_REVIEW}" — pinned at publication by ${martin} (issuer), ${clock(D.offerings.notRequired.publishedAt)}`,
      ],
      ["sClearedPreW1", `cleared: ${W.offerings.b.name} does not require a mediator (before W1)`],
    ] as const) {
      const html = await casePage("priya", S[key].id);
      expect(lineOf(html, "The case", "referral"), key).toEqual([referral]);
      expect(rowsOf(html, "The decision").at(-1), key).toEqual([
        "act",
        ["cleared by the engine — yours to take; the engine affirms it when both parties have affirmed, unless you act first"],
      ]);
      expect(actLinks(html), `${key}: the three acts`).toEqual(["Affirm", "Refuse", "Hold"]);
      // THE RETIRED REFUSAL IS GONE — a negative sweep (rule 19): only absence proves absence.
      expect(words(html).join("\n"), key).not.toContain("the engine's to affirm");
    }
    // THE OPERATOR'S CASES: no act, and the gate's own sentence as the decision card's last row.
    for (const [key, referral, sentence] of [
      ["sBeforeW1", "none — the order was accepted before W1", REFUSALS["before-w1"]],
      ["sExternal", "none — raised by others", REFUSALS.external],
    ] as const) {
      const html = await casePage("priya", S[key].id);
      expect(lineOf(html, "The case", "referral"), key).toEqual([referral]);
      expect(rowsOf(html, "The decision").at(-1), key).toEqual(["act", [sentence]]);
      expect(actLinks(html), `${key}: no act`).toEqual([]);
    }

    // A PARTY SEES THE CASE AND NOT THE ACT (I-6).
    const party = await casePage("tom", S.sReferred.id);
    expect(rowsOf(party, "The decision").at(-1)).toEqual(["act", [REFUSALS.party]]);
    expect(actLinks(party), "Tom's own order: no act").toEqual([]);

    // THE RETIRED LINES ARE GONE.
    for (const html of [referred, affirmed, refused]) {
      const lines = words(html);
      for (const retired of [
        "referral: none — the referral policy is not built yet",
        "prior decisions and holds: none",
        "the mediator's own act — affirm, refuse, hold — arrives next.",
        "close the case file",
      ]) {
        expect(lines, retired).not.toContain(retired);
      }
    }
    // CODES FOR PROFESSIONALS, WORDS FOR INVESTORS (I-8).
    const theirs = await investorWords();
    for (const html of [referred, affirmed, refused]) {
      for (const word of theirs) expect(words(html), word).not.toContain(word);
    }
  });

  it("chain chore 4 (addendum 2, D — R-52): the decision line on a cleared case follows the hand — held, then lapsed, in amber for the mediator whose act it is and plain for the party; no hand, as before", async () => {
    await ready();
    const s = S.sCleared;
    const LEVEL_1 = "pending — level 1 affirms against the order-time verdict once both parties have affirmed";
    const decisionCard = async (person: Person) => cardOf(await casePage(person, s.id), "The decision");
    const decisionLine = (card: string) => recordOf(card).find(([key]) => key === "decision")?.[1];
    // THE CONTROL — no hand: the engine's line, and nothing amber on the card.
    expect(decisionLine(await decisionCard("priya")), "no hand").toEqual([LEVEL_1]);

    const seat = await liveSeat(owner, W, "b", "priya", "mediator");
    const minute = 60_000;
    const now = Math.floor(Date.now() / minute) * minute;
    const plant = async (from: number, until: number) =>
      (
        await owner.query<{ id: string }>(
          `insert into holds (tenant_id, settlement_id, seat_id, user_id, reason_code, note, expires_at, created_at)
           values ($1, $2, $3, $4, 'HOLD_ESCALATED', null, $5, $6) returning id`,
          [W.tenants.halford.id, s.id, seat, W.people.priya.id, new Date(until), new Date(from)],
        )
      ).rows[0]!.id;
    const by = nameOf("priya");
    const planted: string[] = [];
    try {
      // HELD: in force two hours from now.
      const until = new Date(now + 120 * minute);
      planted.push(await plant(now - 10 * minute, until.getTime()));
      const held = `pending — held by ${by} until ${hhmm(until)} UTC — the engine stands down`;
      const mediator = await decisionCard("priya");
      expect(decisionLine(mediator), "held · the mediator").toEqual([`${held} · awaiting your decision`]);
      expect(mediator, "amber for the mediator whose act it is").toContain(`<span class="text-amber-800">${held} · awaiting your decision</span>`);
      const party = await decisionCard("tom");
      // THE PARTY'S WORDS, PLAIN (A1(b)): a mediator's decision it awaits — never theirs, never amber.
      expect(decisionLine(party), "held · the party").toEqual([`${held} · awaiting a mediator's decision`]);
      expect(party, "plain for the party").not.toContain("text-amber-800");
      expect(words(party).join("\n"), "the engine's line is gone").not.toContain(LEVEL_1);

      // LAPSED: the newest hold expired an hour ago — still a hand, and still the engine stands down.
      await owner.query(`delete from holds where id = $1`, [planted.pop()!]);
      const expired = new Date(now - 60 * minute);
      planted.push(await plant(now - 180 * minute, expired.getTime()));
      expect(decisionLine(await decisionCard("priya")), "lapsed · the mediator").toEqual([
        `pending — hold expired ${hhmm(expired)} UTC — ${by} — the engine stands down · awaiting your decision`,
      ]);
    } finally {
      for (const id of planted) await owner.query(`delete from holds where id = $1`, [id]);
    }
    expect(decisionLine(await decisionCard("priya")), "the hold removed: the engine's line again").toEqual([LEVEL_1]);
  });

  it("W4 (stop 5; addendum 1, E, H): the decision card's *duties* row where the reader whose act is open holds the issuer seat too — amber, on a referred case and on a cleared one; none for Priya, none on a closed act; under forbid the policy's own sentence", async () => {
    await ready();
    const PERMIT = "you hold the issuer seat on this asset — the operator's policy permits you to decide; a real operator would not";
    const FORBID = "you hold the issuer seat on this asset — the policy forbids it since v2, and the decision is still yours until the operator revokes one of the two";
    const dutiesOf = (html: string) => lineOf(html, "The decision", "duties");
    // PRIYA — B's mediator, no issuer seat: her act is open and no row is drawn.
    for (const key of ["sReferred", "sCleared"] as const) {
      const html = await casePage("priya", S[key].id);
      expect(actLinks(html), `${key}: Priya's act`).toEqual(["Affirm", "Refuse", "Hold"]);
      expect(dutiesOf(html), key).toEqual([]);
    }
    // MARTIN — B's issuer, no membership in this world — WITHOUT B's mediator seat: the case is no page of his.
    await expect(casePage("martin", S.sReferred.id), "no mediator seat: not a reader of B's cases").rejects.toThrow("NEXT_NOT_FOUND");
    // …WITH IT, planted here and removed by its id (the cleared case is b's; the world is left as found).
    const { rows } = await owner.query<{ id: string }>(
      `insert into seats (tenant_id, asset_id, user_id, role, granted_by) values ($1, $2, $3, 'mediator', $3) returning id`,
      [W.tenants.halford.id, B, W.people.martin.id],
    );
    const seat = rows[0]!.id;
    try {
      for (const key of ["sReferred", "sCleared"] as const) {
        const html = await casePage("martin", S[key].id);
        expect(actLinks(html), `${key}: Martin's act is open`).toEqual(["Affirm", "Refuse", "Hold"]);
        expect(dutiesOf(html), key).toEqual([PERMIT]);
        // AS THE MARKUP CARRIES IT: React escapes the apostrophe in "operator's".
        expect(cardOf(html, "The decision"), `${key}: amber, A1's tone for the reader whose act it is`).toContain(
          `<span class="text-amber-800">${PERMIT.replaceAll("'", "&#x27;")}</span>`,
        );
      }
      // A CLOSED ACT, NEVER: the decided case.
      expect(dutiesOf(await casePage("martin", S.sAffirmed.id)), "decided").toEqual([]);
      // UNDER FORBID WITH THE OVERLAP IN PLACE: the row says so, and the act stays his (ruling 6.3; I-6 untouched).
      await owner.query(
        `insert into asset_policies (tenant_id, asset_id, version, duties, author_user_id, reason) values ($1, $2, 2, 'forbid', $3, 'two firms now share this asset')`,
        [W.tenants.halford.id, B, W.people.martin.id],
      );
      const forbidden = await casePage("martin", S.sReferred.id);
      expect(dutiesOf(forbidden)).toEqual([FORBID]);
      expect(actLinks(forbidden), "never a refusal").toEqual(["Affirm", "Refuse", "Hold"]);
    } finally {
      await owner.query(`delete from asset_policies where tenant_id = $1 and asset_id = $2 and version > 1`, [W.tenants.halford.id, B]);
      await owner.query(`delete from seats where id = $1`, [seat]);
    }
    await expect(casePage("martin", S.sReferred.id), "the seat gone: the case is no page of his again").rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("what a decision still owes, in words: its mediate job found by its reference — the live row the job, a failed one its history — and a refusal's money, posted or owed (addendum 2)", async () => {
    await ready();
    const decisionOf = async (key: keyof typeof S) => lineOf(await casePage("priya", S[key].id), "The decision", "decision");

    // THE LIVE ROW IS THE JOB, whichever row a pick by heap or by newest would reach.
    expect(await decisionOf("sAffirmedQueued")).toContain(`the mediator's affirmation: queued (an earlier attempt failed: "${D.errors.notReady}")`);
    // NO LIVE ROW: the newest failed one is what the chain answered.
    expect(await decisionOf("sAffirmedFailed")).toContain(`the mediator's affirmation: failed after 3 attempts: "${D.errors.noSeat}"`);
    // NO ROW AT ALL: the decision stands and the raise is owed.
    expect(await decisionOf("sAffirmedUnraised")).toContain(`the mediator's affirmation: not yet raised — "complete the decision" raises it`);

    // THE MONEY'S RETURN, while it is owed — and once posted (above, on the refused case).
    expect(await decisionOf("sRefusedOwed")).toEqual([
      `refused by Priya P. (mediator) · sanctions concern · "${D.decisions.sRefusedOwed.note}" · ${clock(D.decisions.sRefusedOwed.decidedAt)} · verdict ${D.verdicts.vDecideRefusedOwed.id}`,
      "the mediator's refusal: signed at block 8300133",
      `the money's return: owed — "complete the decision" returns it`,
    ]);

    // AND THE QUEUE NAMES EACH DECISION FOR WHAT IT WAS, in its Verdict cell.
    const html = await open("priya", { tab: "settlements" });
    for (const [settlement, tokens, cell] of [
      [issuanceTo("tom"), "6", "referred — affirmed by Priya P. · counterparty known"],
      [issuanceTo("tom"), "7", "referred — affirmed by Priya P. · amount justified"],
      [issuanceTo("tom"), "8", "referred — affirmed by Priya P. · reviewed — no concern"],
      [issuanceTo("ivy"), "9", "referred — refused by Priya P. · sanctions concern"],
    ] as const) {
      expect(rowOf(html, settlement, tokens)[4], `${settlement} · ${tokens}`).toBe(cell);
    }
  });

  it("the ratchet on the page: once the second run has refused, the acts offered are refuse and hold — never affirm (I-14)", async () => {
    await ready();
    expect(actLinks(await casePage("priya", S.sLapsed.id)), "not yet judged: the full act").toEqual(["Affirm", "Refuse", "Hold"]);
    const desk = await resolveDesk(W.people.priya.id, SLUG);
    await expect(
      decide(desk, B, S.sLapsed.id, { actorUserId: W.people.priya.id, act: "affirm", reasonCode: "DECISION_REVIEWED_NO_CONCERN", note: "" }),
    ).rejects.toMatchObject({ name: "DecideRefusal" });
    const after = await casePage("priya", S.sLapsed.id);
    // W2, ADDENDUM 1 RULING 8 (declared): the run the refused affirm left recorded is the one any decision
    // converges on — so the row says so, under its own clock.
    const line = `SETTLE · refused · reasons: SUBJECT_JURISDICTION_UNDECLARED, SUBJECT_NOT_VERIFIED · ruleset ${W.rulesets.order} · recorded `;
    const run = lineOf(after, "The case", "settlement-time verdict");
    expect(run.some((l) => l.startsWith(line) && l.endsWith(" UTC by an attempt that did not complete — this run binds any decision (R-21)")), line).toBe(true);
    expect(actLinks(after), "affirm closed").toEqual(["Refuse", "Hold"]);
  });

  it("every refusal is the sentence of the page it lands on — `?msg=` parsed, never indexed: the case page's gates there; the two whose case page is gone for their reader on the Settlements tab (desk chores 8a, 8c)", async () => {
    await ready();
    for (const key of ["party", "decided", "engine-mediating", "before-w1", "external", "ratchet"] as const) {
      expect(status(await casePage("priya", S.sReferred.id, { msg: key })), key).toEqual([REFUSALS[key]]);
    }
    // THE ISSUER, WHO HOLDS NO MEDIATOR SEAT, READS HIS REFUSAL ON THE PAGE HIS SEATS OPEN (W1) — the case page is a 404 to him.
    expect(words(await open("martin", { tab: "settlements", msg: "no-seat" }))).toContain(REFUSALS["no-seat"]);
    expect(words(await open("priya", { tab: "settlements", msg: "unknown" }))).toContain(REFUSALS.unknown);
    // THE TAB ANSWERS THOSE TWO AND NOTHING ELSE: an act's success, or a gate the case page says, is not the tab's.
    for (const key of ["affirmed", "held", "decided", "party"]) {
      expect(status(await open("priya", { tab: "settlements", msg: key })), key).toEqual([]);
    }
    // NOT A KEY, NOT A SENTENCE — an object's own names included.
    for (const key of ["toString", "__proto__", "constructor", "nonsense"]) {
      const lines = status(await casePage("priya", S.sReferred.id, { msg: key }));
      expect(lines, key).toEqual([]);
    }
  });

  it("the Audit tab: a person's decision named for what it was, and their refusal held to its revert — in Verdict coverage's two tables", async () => {
    await ready();
    // DESK CHORE 8b (commit 3, a decoy commit 1 missed, re-aimed here): THE LINES ARE TABLES behind the card's two
    // disclosures — the settled, with the decision named in its own cell; the refusals, each side in its column.
    const coverage = cardOf(await open("priya", { tab: "audit" }), "Verdict coverage");
    const disclosed = (summary: RegExp) => {
      const opened = [...coverage.matchAll(/<details\b[^>]*>([\s\S]*?)<\/details>/g)]
        .map((m) => m[1] ?? "")
        .find((block) => summary.test(block.match(/<summary\b[^>]*>([\s\S]*?)<\/summary>/)?.[1] ?? ""));
      return tableOf(opened ?? "")?.rows.map((row) => row.cells) ?? [];
    };
    // DESK CHORE 8c (§3.5; ruling 6.6; a decoy commit 1 missed, re-aimed at commit 5): THE DECISION STACKED — who and the
    // verdict, the action and the reason beneath (the cell's two lines read as one by the table's reader).
    expect(disclosed(/^Show the (?:one|[\d,]+) settled$/)).toContainEqual([
      "40",
      truncate(S.sAffirmed.ref),
      `Priya P. · allowed DECIDE_SETTLEMENT — ${D.offerings.required.name} requires a mediator`,
    ]);
    expect(disclosed(/^Show the refusals$/)).toContainEqual(["60", truncate(S.sRefused.ref), "revert completed", "revert completed"]);
  });

  it("a fault in what a decision owes is LOGGED by the act's action, as a fault — the page reads the owed sentence, and the cause is not swallowed between the module and the page (the W1 review's #3 and #6)", async () => {
    // AN ACCEPTANCE THE LEDGER ITSELF WOULD REFUSE, staged as the owner, so the
    // refusal's mirror cannot balance. Last in the file: it decides a case.
    await ready();
    await owner.query(`update ledger_entries set currency = 'EUR' where tenant_id = $1 and reference = $2`, [
      W.tenants.halford.id,
      `order.accepted:${D.orders.oRefuseTarget.id}#credit`,
    ]);
    who.userId = W.people.priya.id;
    who.email = W.people.priya.email;
    const form = new FormData();
    for (const [field, value] of Object.entries({
      slug: SLUG, assetId: B, settlementId: S.sRefuseTarget.id, act: "refuse", reasonCode: "DECISION_SANCTIONS_CONCERN", note: "", holdHours: "",
    })) {
      form.set(field, value);
    }
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await expect(actOnCase(form)).rejects.toThrow(`NEXT_REDIRECT /o/${SLUG}/assets/${B}/cases/${S.sRefuseTarget.id}?msg=money-owed`);
      expect(errors.mock.calls).toEqual([
        [`${SERVER_ERROR_SENTINEL} [platform] decide: completing the decision failed`, { name: "MixedCurrencyError", code: undefined, constraint: undefined }],
      ]);
    } finally {
      errors.mockRestore();
    }
  });

  /**
   * Posts the act to the case file's action with fields it BUILDS ITSELF — the
   * case, the act and an empty reason — never read from the rendered form;
   * `pnpm smoke` drives the real form (addendum 4, #16).
   */
  async function post(person: Person, settlementId: string, act: string): Promise<string> {
    who.userId = W.people[person].id;
    who.email = W.people[person].email;
    const form = new FormData();
    for (const [field, value] of Object.entries({ slug: SLUG, assetId: B, settlementId, act, reasonCode: "", note: "", holdHours: "" })) {
      form.set(field, value);
    }
    const thrown = await actOnCase(form).then(
      () => null,
      (cause: Error) => cause.message,
    );
    const to = thrown?.match(/^NEXT_REDIRECT (.*)$/)?.[1];
    if (!to) throw new Error(`the act did not redirect: ${thrown}`);
    return to;
  }

  it("complete the decision: one control, a link to its page, on a decided case that still owes a raise or the money — and only there (addendum 3, #3)", async () => {
    await ready();
    expect(actLinks(await casePage("priya", S.sAffirmedUnraised.id)), "a raise owed").toEqual(["Complete the decision"]);
    expect(actLinks(await casePage("priya", S.sRefusedOwed.id)), "the money owed").toEqual(["Complete the decision"]);
    expect(actLinks(await casePage("priya", S.sAffirmed.id)), "nothing owed").toEqual([]);
    expect(actLinks(await casePage("priya", S.sAffirmedFailed.id)), "a failed job is the chain's answer, not a raise owed").toEqual([]);
    // TOM'S OWN ORDER: the party gate closes the control as it closes the act.
    const party = await casePage("tom", S.sAffirmedUnraised.id);
    expect(actLinks(party)).toEqual([]);
    expect(rowsOf(party, "The decision").at(-1)).toEqual(["act", [REFUSALS.party]]);
  });

  it("a party sees the case and its state, never its grounds — no reason code, no note, no hold's reason (addendum 3, #8; tipping-off, POCA s.333A)", async () => {
    await ready();
    // A SETTLEMENT-TIME REFUSAL ON TOM'S HELD CASE, staged so there are codes to
    // withhold — and the mediator reads them, so the sweep below is not vacuous.
    await owner.query(
      `insert into verdicts (tenant_id, subject_id, action, allowed, reasons, ruleset_version, context, reference)
       values ($1, $2, 'SETTLE', false, '["SUBJECT_NOT_VERIFIED"]'::jsonb, $3, '{}'::jsonb, $4)`,
      [W.tenants.halford.id, W.people.tom.id, W.rulesets.order, `settlement.judged:${S.sHeld.id}`],
    );
    const mediator = words(await casePage("priya", S.sHeld.id)).join("\n");
    for (const shown of ["SUBJECT_NOT_VERIFIED", "awaiting documents", D.holds.live.note]) expect(mediator, shown).toContain(shown);

    // TOM'S OWN CASES, each case page whole — and his own rows of the queue.
    const pages = await Promise.all(
      (["sHeld", "sAffirmedQueued", "sAffirmedFailed", "sAffirmedUnraised", "sAffirmed"] as const).map(async (key) => {
        const html = await casePage("tom", S[key].id);
        expect(cardOf(html, "The case"), `${key}: Tom opens his own case`).not.toBe("");
        return [key, words(html).join("\n")] as const;
      }),
    );
    const ownRows = queueRows(await open("tom", { tab: "settlements" })).filter((cells) => cells[1] === issuanceTo("tom"));
    expect(ownRows.length, "Tom's own rows").toBeGreaterThan(4);

    // THE SWEEP READS ITS VOCABULARY FROM ITS HOMES (rule 30): every code compliance
    // and the desk can write, every code's words, and every note the world wrote on
    // Tom's cases.
    const codes = [...REASON_ORDER, ...HOLD_REASON_CODES];
    const reasonWords = Object.values(REASON_WORDS).map((w) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`));
    const notes = [D.holds.live.note, ...(["sAffirmedQueued", "sAffirmedFailed", "sAffirmedUnraised", "sAffirmed"] as const).map((k) => D.decisions[k].note)];
    for (const [where, text] of [...pages, ...ownRows.map((cells, i) => [`row ${i}`, cells.join(" · ")] as const)]) {
      for (const code of codes) expect(text, `${where}: ${code}`).not.toContain(code);
      for (const word of reasonWords) expect(text, `${where}: ${word}`).not.toMatch(word);
      for (const note of notes) expect(text, `${where}: a note`).not.toContain(note);
    }
    // WHAT THE PARTY IS TOLD INSTEAD, in the ruling's words — and the state stays.
    const held = pages.find(([key]) => key === "sHeld")![1];
    expect(held).toContain("— the reason is not shown to a party");
    expect(held).toContain("reasons: not shown to a party");
    const decided = pages.find(([key]) => key === "sAffirmedQueued")![1];
    expect(decided).toContain("recorded — the grounds are not shown to a party");
    expect(decided).toContain("the mediator's affirmation: queued");
    expect(ownRows.some((cells) => cells[4]!.endsWith("— the reason is not shown to a party")), "a held row").toBe(true);
    expect(ownRows.some((cells) => cells[4] === "decision: recorded — the grounds are not shown to a party"), "a decided row").toBe(true);
  });

  it("the control answers in its own sentence on the case page — completed, or still owed with the fault's first line; nothing travels in the address but a key (addendum 3, #3)", async () => {
    await ready();
    const caseUrl = (settlementId: string) => `/o/${SLUG}/assets/${B}/cases/${settlementId}`;
    const banner = async (settlementId: string, msg: string) => words(await casePage("priya", settlementId, { msg }));

    const raised = await post("priya", S.sAffirmedUnraised.id, "complete");
    expect(raised).toBe(`${caseUrl(S.sAffirmedUnraised.id)}?msg=completed-affirmation`);
    const raisedFile = await banner(S.sAffirmedUnraised.id, "completed-affirmation");
    expect(raisedFile).toContain("completed: the mediator's affirmation raised");
    // THE ATTEMPT, DATED, IN THE DECISION'S LINES (addendum 4, #5): it owed nothing after.
    expect(raisedFile.some((line) => /^completed \d+ [A-Z][a-z]{2} \d{4}, \d{2}:\d{2} UTC$/.test(line)), "completed ⟨stamp⟩ UTC").toBe(true);

    const posted = await post("priya", S.sRefusedOwed.id, "complete");
    expect(posted).toBe(`${caseUrl(S.sRefusedOwed.id)}?msg=completed-money`);
    expect(await banner(S.sRefusedOwed.id, "completed-money")).toContain("completed: the money posted");
    expect(actLinks(await casePage("priya", S.sRefusedOwed.id)), "nothing owed now").toEqual([]);

    // STILL OWED: the case the action test above left owing — its acceptance in two currencies.
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const stuck = await post("priya", S.sRefuseTarget.id, "complete");
      expect(stuck).toBe(`${caseUrl(S.sRefuseTarget.id)}?msg=still-owed`);
    } finally {
      errors.mockRestore();
    }
    // THE BANNER QUOTES NOTHING (addendum 4, #5); the decision's lines say what and why, under the attempt's own clock.
    const stuckFile = await banner(S.sRefuseTarget.id, "still-owed");
    expect(stuckFile).toContain("still owed — the decision's lines below say what and why");
    expect(stuckFile.join("\n")).not.toContain("still owed: ");
    expect(
      stuckFile.some((line) => /^last attempt \d+ [A-Z][a-z]{2} \d{4}, \d{2}:\d{2} UTC — Cannot combine GBP with EUR: amounts sum only within one currency\.$/.test(line)),
      "last attempt ⟨stamp⟩ UTC — ⟨why⟩",
    ).toBe(true);

    // A PARTY'S PRESS IS REFUSED AS A PARTY'S ACT IS — on the case page, which a party may read.
    expect(await post("tom", S.sAffirmedFailed.id, "complete")).toBe(`${caseUrl(S.sAffirmedFailed.id)}?msg=party`);
    // AND THE TWO WHOSE CASE PAGE IS GONE FOR THEIR READER, on the Settlements tab (W1's rule; desk chore 8c): no seat, a settlement not this asset's.
    expect(await post("martin", S.sAffirmedUnraised.id, "complete")).toBe(`/o/${SLUG}/assets/${B}?msg=no-seat&tab=settlements`);
    expect(await post("priya", W.settlements.sA1.id, "complete")).toBe(`/o/${SLUG}/assets/${B}?msg=unknown&tab=settlements`);
  });

  it("the raise's line follows what is owed: a settlement that left pending with no job names no control (addendum 4, #7)", async () => {
    // STAGED as the owner: the refused case's mediate job removed — reverted, and no row under its reference.
    await ready();
    await owner.query(`delete from chain_jobs where settlement_id = $1 and kind = 'mediate'`, [S.sRefused.id]);
    const html = await casePage("priya", S.sRefused.id);
    const lines = lineOf(html, "The decision", "decision");
    expect(lines).toContain("the mediator's refusal: not raised — the settlement left pending without it");
    expect(lines.join("\n")).not.toContain('"complete the decision" raises it');
    expect(actLinks(html), "no control for what cannot be raised").toEqual([]);
  });

  it("a party's drift row is withheld — that the reasons changed is a fact about the grounds (addendum 4, #17)", async () => {
    // The party test above staged a refusing second run on Tom's held case; the mediator reads the drift, Tom does not.
    await ready();
    expect(lineOf(await casePage("priya", S.sHeld.id), "The case", "drift"), "the decoy wins for the mediator").toEqual(["the reasons changed"]);
    const party = lineOf(await casePage("tom", S.sHeld.id), "The case", "drift");
    expect(party).toEqual(["not shown to a party"]);
    // AND WITHHELD BEFORE THE WORDS: the party's case file carries no drift at all, so no
    // surface that reads it later can say it — the mediator's still does.
    const fileFor = async (person: "priya" | "tom") =>
      readCaseFile(await resolveDesk(W.people[person].id, SLUG), W.assets.b.id, S.sHeld.id, W.people[person].id);
    expect((await fileFor("priya"))?.drift, "the decoy wins for the mediator").toMatchObject({ reasons: true });
    expect((await fileFor("tom"))?.drift, "nothing about the drift reaches a party's file").toBeNull();
  });

  it("the operator's order detail shows a returned order's reversal under its own heading, and the return on its stream (addendum 4, #2)", async () => {
    await ready();
    // THE OPERATOR'S SURFACE IS THE OWNER'S OR AN ADMIN'S (desk chore 1): the world gives that membership only to Ade.
    // Last in the file, so no earlier test reads Martin's desk with it; swept with the tenant.
    await owner.query(`insert into memberships (tenant_id, user_id, role) values ($1, $2, 'owner')`, [W.tenants.halford.id, W.people.martin.id]);
    who.userId = W.people.martin.id;
    who.email = W.people.martin.email;
    // THE DESK WORLD'S OFFERINGS ARE B'S, so the order's address names B.
    const html = renderToStaticMarkup(
      await OrderEvidencePage({ params: Promise.resolve({ slug: SLUG, assetId: W.assets.b.id, orderId: D.orders.oRefused.id }) }),
    );
    const lines = words(html);
    expect(lines).toContain("returned");
    // BOTH GROUPS: the acceptance as posted, and its reversal — under its own heading.
    expect(lines).toContain("Ledger");
    expect(lines).toContain("returned — the acceptance reversed as posted");
    // EACH LEG IN ITS COLUMN — the pair that diverges (rule 20): the acceptance
    // debits the participant's commitment and credits the offering's
    // subscription; the reversal, as posted, does the opposite.
    const heading = html.indexOf("returned — the acceptance reversed as posted");
    const acceptance = html.slice(0, heading);
    const reversal = html.slice(heading);
    const row = (account: string, debit: string, credit: string) =>
      new RegExp(`<td[^>]*>${account}</td><td[^>]*>${debit}</td><td[^>]*>${credit}</td>`);
    expect(acceptance, "taken: the commitment debited").toMatch(row("participant_commitment", "£150\\.00", ""));
    expect(acceptance, "taken: the subscription credited").toMatch(row("offering_subscription", "", "£150\\.00"));
    expect(reversal, "returned: the commitment credited").toMatch(row("participant_commitment", "", "£150\\.00"));
    expect(reversal, "returned: the subscription debited").toMatch(row("offering_subscription", "£150\\.00", ""));
    expect(html.match(/participant_commitment/g)?.length, "each account twice: taken, then returned").toBe(2);
    // AND THE RETURN ON THE ORDER'S OWN STREAM, once.
    expect(lines.filter((line) => line.includes("OrderReturned")), "the event, once").toHaveLength(1);
  });
});
