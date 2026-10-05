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
import { truncate } from "@/app/signed-in/issuance/_components/shared";
import { decide, resolveDesk } from "@/modules/platform";
import { UNDER_GATE } from "@/test/gate";
import { type HeldCursor, holdCursor } from "@/test/interpreter-cursor";
import { code, SRC } from "@/test/source-scan";
import { mediationWorld, plantDeskWorld, plantMediationWorld, sweepDeskWorld } from "@/test/mediation-world";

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
/** `2026-09-08 21:04`, the panels' stamp, in UTC. */
const stamp = (d: Date) => d.toISOString().slice(0, 16).replace("T", " ");
const hhmm = (d: Date) => stamp(d).slice(11);
const REQUIRED_REASON = "this offering's regime requires a review of every subscription";
const NO_REVIEW = "this offering's regime asks for no review of a subscription";
const REFERRED = "referred: the offering requires a mediator";
const CLEARED = "cleared — the offering does not require a mediator · allowed at order time (level 1)";
const FROM = `from ${W.entities.riverside.name}`;

/** Every gate's sentence, keyed as the page's `?msg=` carries it. */
const REFUSALS = {
  "no-seat": "no mediator seat on this asset",
  party: "you are a party to this settlement",
  decided: "decided already",
  cleared: "cleared — the engine's to affirm",
  "before-w1": "before W1 — the engine's",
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

/** The queue's rows, in the page's order. */
const queueRows = (html: string) => words(html).filter((line) => /^(issuance|external) · /.test(line));
/** The one queue row naming these parties and this amount. */
const rowOf = (html: string, piece: string) => {
  const found = queueRows(html).filter((line) => line.includes(piece));
  expect(found, `one row for "${piece}"`).toHaveLength(1);
  return found[0]!;
};
/**
 * The act's submit buttons on the Mediate tab, by their words — the TAB's, the
 * case file included: the desk header's own "Sign out" is a submit button too,
 * and a scan of the whole page counted it (W1 commit 6, declared harness fix).
 */
const actButtons = (html: string) =>
  [...(html.match(/<section aria-label="Mediate"[\s\S]*<\/section>/)?.[0] ?? "").matchAll(/<button\b[^>]*type="submit"[^>]*>([^<]*)<\/button>/g)].map((m) => m[1]);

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

  it("the Issue tab: the offering line in its three forms — required, pinned by its issuer at its clock; not required, with its reason; before W1", async () => {
    await ready();
    const lines = words(await open("martin", { tab: "issue" }));
    const venue = W.venue.name;
    expect(lines).toContain(
      `${D.offerings.required.name} · ${venue} · live · mediator: required — "${REQUIRED_REASON}" · pinned at publication by ${nameOf("martin")}, ${stamp(D.offerings.required.publishedAt)} UTC`,
    );
    expect(lines).toContain(`${D.offerings.notRequired.name} · ${venue} · live · mediator: not required — "${NO_REVIEW}"`);
    expect(lines).toContain(`${W.offerings.b.name} · ${venue} · live · mediator: not required (before W1)`);
  });

  it("the queue: three ground shapes, the hold column's three states, the decided rows — and the expired hold at the top", async () => {
    await ready();
    const html = await open("priya", { tab: "mediate" });
    const ivy = nameOf("ivy");
    const age = String.raw` · age \d+ h · `;
    const expect_ = (piece: string, tail: RegExp) => expect(rowOf(html, piece)).toMatch(tail);
    const esc = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

    expect_(`${FROM} to Tom T. · 100 tokens · £250.00`, new RegExp(`^issuance · pending · .* · ${esc(REFERRED)}${age}not held$`));
    expect_(
      `${FROM} to Tom T. · 20 tokens · £50.00`,
      new RegExp(`${esc(REFERRED)}${age}${esc(`held by Priya P. until ${hhmm(D.holds.live.expiresAt)} UTC — awaiting documents`)}$`),
    );
    expect_(`${FROM} to ${ivy} · 30 tokens · £75.00`, new RegExp(`${esc(REFERRED)}${age}${esc(`hold expired ${hhmm(D.holds.expired.expiresAt)} UTC — Priya P.`)}$`));
    expect_(`${FROM} to Tom T. · 40 tokens · £100.00`, new RegExp(`^issuance · settled · .*${esc(REFERRED)}${age}decided: affirmed by Priya P\\. · reviewed — no concern$`));
    expect_(`${FROM} to ${ivy} · 60 tokens · £150.00`, new RegExp(`^issuance · reverted · .*${esc(REFERRED)}${age}decided: refused by Priya P\\. · source of funds unclear$`));
    expect_(`${FROM} to Tom T. · 10 tokens · £25.00`, new RegExp(`${esc(CLEARED)}${age}not held$`));
    expect_(`${FROM} to Tom T. · 12 tokens · £30.00`, new RegExp(`${esc(CLEARED)}${age}not held$`));
    expect_(`${FROM} to Tom T. · 15 tokens · £37.50`, new RegExp(`${esc("before W1 · allowed at order time (level 1)")}${age}not held$`));

    // A HELD-AND-EXPIRED CASE COMES BACK TO THE TOP: nobody has it any more.
    expect(queueRows(html)[0], "the expired hold leads the queue").toContain(`to ${ivy} · 30 tokens`);
  });

  it("the case file: referral, holds and decision — and the act offered where, and only where, the gates admit it", async () => {
    await ready();
    const martin = nameOf("martin");
    const pinned = `pinned at publication by ${martin} (issuer), ${stamp(D.offerings.required.publishedAt)} UTC`;

    const referred = await open("priya", { tab: "mediate", case: S.sReferred.id });
    expect(words(referred)).toEqual(
      expect.arrayContaining([
        `referred: ${D.offerings.required.name} requires a mediator — "${REQUIRED_REASON}" — ${pinned}`,
        "settlement-time verdict: not yet judged — runs at the first act",
        "holds: none",
        "decision: none yet — yours to make",
      ]),
    );
    expect(actButtons(referred), "the act, offered").toEqual(["Affirm", "Refuse", "Hold"]);

    const live = D.holds.live;
    const heldFile = words(await open("priya", { tab: "mediate", case: S.sHeld.id }));
    expect(heldFile).toContain(`hold by Priya P. (mediator) · awaiting documents · "${live.note}" · ${stamp(live.createdAt)} – ${stamp(live.expiresAt)} UTC · in force`);
    const gone = D.holds.expired;
    const expiredFile = words(await open("priya", { tab: "mediate", case: S.sHoldExpired.id }));
    expect(expiredFile).toContain(`hold by Priya P. (mediator) · awaiting counterparty · "${gone.note}" · ${stamp(gone.createdAt)} – ${stamp(gone.expiresAt)} UTC · expired`);

    const affirmed = await open("priya", { tab: "mediate", case: S.sAffirmed.id });
    expect(words(affirmed)).toEqual(
      expect.arrayContaining([
        `decision recorded: affirmed by Priya P. (mediator) · reviewed — no concern · "${D.decisions.sAffirmed.note}" · ${stamp(D.decisions.sAffirmed.decidedAt)} UTC · verdict ${D.verdicts.vDecideAffirmed.id}`,
        // ITS MEDIATOR STEP'S BLOCK (the six steps from 8,300,040: the fourth).
        "the mediator's affirmation: signed at block 8300043",
      ]),
    );
    expect(actButtons(affirmed), "decided: no act").toEqual([]);

    const refused = await open("priya", { tab: "mediate", case: S.sRefused.id });
    expect(words(refused)).toEqual(
      expect.arrayContaining([
        `decision recorded: refused by Priya P. (mediator) · source of funds unclear · "${D.decisions.sRefused.note}" · ${stamp(D.decisions.sRefused.decidedAt)} UTC · verdict ${D.verdicts.vDecideRefused.id}`,
        "the mediator's refusal: signed at block 8300103",
        `the money's return: posted — order.refused:${D.orders.oRefused.id}`,
      ]),
    );

    // THE ENGINE'S CASES AND THE OPERATOR'S: no act, and the gate's own sentence where it would be.
    for (const [key, referral, sentence] of [
      [
        "sCleared",
        `cleared: ${D.offerings.notRequired.name} does not require a mediator — "${NO_REVIEW}" — pinned at publication by ${martin} (issuer), ${stamp(D.offerings.notRequired.publishedAt)} UTC`,
        REFUSALS.cleared,
      ],
      ["sClearedPreW1", `cleared: ${W.offerings.b.name} does not require a mediator (before W1)`, REFUSALS.cleared],
      ["sBeforeW1", "referral: none — the order was accepted before W1", REFUSALS["before-w1"]],
      ["sExternal", "referral: none — raised by others", REFUSALS.external],
    ] as const) {
      const html = await open("priya", { tab: "mediate", case: S[key].id });
      expect(words(html), key).toEqual(expect.arrayContaining([referral, sentence]));
      expect(actButtons(html), `${key}: no act`).toEqual([]);
    }

    // A PARTY SEES THE CASE AND NOT THE ACT (I-6).
    const party = await open("tom", { tab: "mediate", case: S.sReferred.id });
    expect(words(party)).toContain(REFUSALS.party);
    expect(actButtons(party), "Tom's own order: no act").toEqual([]);

    // THE RETIRED LINES ARE GONE.
    for (const html of [referred, affirmed, refused]) {
      const lines = words(html);
      for (const retired of [
        "referral: none — the referral policy is not built yet",
        "prior decisions and holds: none",
        "the mediator's own act — affirm, refuse, hold — arrives next.",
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

  it("what a decision still owes, in words: its mediate job found by its reference — the live row the job, a failed one its history — and a refusal's money, posted or owed (addendum 2)", async () => {
    await ready();
    const file = async (key: keyof typeof S) => words(await open("priya", { tab: "mediate", case: S[key].id }));

    // THE LIVE ROW IS THE JOB, whichever row a pick by heap or by newest would reach.
    expect(await file("sAffirmedQueued")).toContain(`the mediator's affirmation: queued (an earlier attempt failed: "${D.errors.notReady}")`);
    // NO LIVE ROW: the newest failed one is what the chain answered.
    expect(await file("sAffirmedFailed")).toContain(`the mediator's affirmation: failed after 3 attempts: "${D.errors.noSeat}"`);
    // NO ROW AT ALL: the decision stands and the raise is owed.
    expect(await file("sAffirmedUnraised")).toContain("the mediator's affirmation: not yet raised — the next attempt raises it");

    // THE MONEY'S RETURN, while it is owed — and once posted (above, on the refused case).
    const owed = await file("sRefusedOwed");
    expect(owed).toEqual(
      expect.arrayContaining([
        `decision recorded: refused by Priya P. (mediator) · sanctions concern · "${D.decisions.sRefusedOwed.note}" · ${stamp(D.decisions.sRefusedOwed.decidedAt)} UTC · verdict ${D.verdicts.vDecideRefusedOwed.id}`,
        "the mediator's refusal: signed at block 8300133",
        "the money's return: owed — the next attempt returns it",
      ]),
    );

    // AND THE QUEUE NAMES EACH DECISION FOR WHAT IT WAS.
    const html = await open("priya", { tab: "mediate" });
    for (const [piece, tail] of [
      [`${FROM} to Tom T. · 6 tokens · £15.00`, "decided: affirmed by Priya P. · counterparty known"],
      [`${FROM} to Tom T. · 7 tokens · £17.50`, "decided: affirmed by Priya P. · amount justified"],
      [`${FROM} to Tom T. · 8 tokens · £20.00`, "decided: affirmed by Priya P. · reviewed — no concern"],
      [`${FROM} to ${nameOf("ivy")} · 9 tokens · £22.50`, "decided: refused by Priya P. · sanctions concern"],
    ] as const) {
      expect(rowOf(html, piece).endsWith(` · ${tail}`), `${piece} → ${tail}`).toBe(true);
    }
  });

  it("the ratchet on the page: once the second run has refused, the form offers refuse and hold — never affirm (I-14)", async () => {
    await ready();
    const before = await open("priya", { tab: "mediate", case: S.sLapsed.id });
    expect(actButtons(before), "not yet judged: the full act").toEqual(["Affirm", "Refuse", "Hold"]);
    const desk = await resolveDesk(W.people.priya.id, SLUG);
    await expect(
      decide(desk, B, S.sLapsed.id, { actorUserId: W.people.priya.id, act: "affirm", reasonCode: "DECISION_REVIEWED_NO_CONCERN", note: "" }),
    ).rejects.toMatchObject({ name: "DecideRefusal" });
    const after = await open("priya", { tab: "mediate", case: S.sLapsed.id });
    expect(words(after)).toContain(
      `settlement-time verdict: SETTLE · refused · reasons: SUBJECT_JURISDICTION_UNDECLARED, SUBJECT_NOT_VERIFIED · ruleset ${W.rulesets.order}`,
    );
    expect(actButtons(after), "affirm closed").toEqual(["Refuse", "Hold"]);
  });

  it("every refusal is the page's sentence — `?msg=` parsed, never indexed", async () => {
    await ready();
    for (const [key, sentence] of Object.entries(REFUSALS)) {
      expect(words(await open("priya", { tab: "mediate", msg: key })), key).toContain(sentence);
    }
    // THE ISSUER, WHO HOLDS NO MEDIATOR SEAT, READS HIS REFUSAL ON THE PAGE HIS SEATS OPEN.
    expect(words(await open("martin", { tab: "mediate", msg: "no-seat" }))).toContain(REFUSALS["no-seat"]);
    // NOT A KEY, NOT A SENTENCE — an object's own names included.
    for (const key of ["toString", "__proto__", "constructor", "nonsense"]) {
      const lines = words(await open("priya", { tab: "mediate", msg: key }));
      for (const sentence of Object.values(REFUSALS)) expect(lines, `${key} → ${sentence}`).not.toContain(sentence);
    }
  });

  it("the Audit tab: a person's decision named for what it was, and their refusal held to its revert", async () => {
    await ready();
    const lines = words(await open("priya", { tab: "audit" }));
    expect(lines).toContain(
      `40 tokens · ${truncate(S.sAffirmed.ref)} · decided by Priya P. (DECIDE_SETTLEMENT · allowed) — ${D.offerings.required.name} requires a mediator`,
    );
    expect(lines).toContain(`60 tokens · ${truncate(S.sRefused.ref)} · sender: revert completed · receiver: revert completed`);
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
      await expect(actOnCase(form)).rejects.toThrow(`NEXT_REDIRECT /o/${SLUG}/assets/${B}?tab=mediate&case=${S.sRefuseTarget.id}&msg=money-owed`);
      expect(errors.mock.calls).toEqual([
        [`${SERVER_ERROR_SENTINEL} [platform] decide: completing the decision failed`, { name: "MixedCurrencyError", code: undefined, constraint: undefined }],
      ]);
    } finally {
      errors.mockRestore();
    }
  });
});
