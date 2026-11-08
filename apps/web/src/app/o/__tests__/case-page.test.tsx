/**
 * SPEC-0005 DESK CHORE 8a — THE CASE, A PAGE OF ITS OWN
 * (`/o/[slug]/assets/[assetId]/cases/[settlementId]`; the brief §3.2, §4.3;
 * the order §0.1, §3, §6; addendum 1, A3, §0.1's twelfth 404).
 *
 * The case file opened beneath the queue under `?case=` until this chore; it
 * is a page now, rendered against W1's desk and read from its markup
 * (RENDERED, NOT MAPPED — rule 15):
 *
 *   THE GATE, the asset page's and then the case file's own (§0.1): the
 *   session; the desk; `resolveAsset`; `readCaseFile` — since desk chore 8c
 *   the settlements' reader on THIS asset (the operator's owner or an admin,
 *   the mediator seat, the auditor seat), and the settlement among this
 *   asset's own. Anything else is the one 404, the desk's sentence: a
 *   stranger; a seat elsewhere; an id that is nobody's or not one; and
 *   ANOTHER ASSET'S SETTLEMENT under the same operator, asked for by a reader
 *   of both — the decoy planted to win (rule 16): it is the very id asked for,
 *   so a by-id find returns it unless the asset filters, and it opens under
 *   its own asset's address. 8a's twelfth 404 — a holder of the operator who
 *   holds no mediator seat — is inverted by desk chore 8c: they read the case,
 *   and the acts stay the mediator seat's.
 *
 *   THE HEAD: the crumb for a mediator who holds the operator — the asset's
 *   ancestors and the asset — and none for a seat holder; the heading naming
 *   the case for everyone; the facts line beneath it.
 *
 *   FOUR CARDS: *The case* (every sentence the case file printed, as rows —
 *   its keys at `w-40`, A3); *Legs* (a table, the statuses as text); *Evidence*
 *   (the evidence page's burst table, from the one row-maker); *The decision*
 *   (the decision and what it owes, the holds, the exceptions, the chain's
 *   answer for one raised by others, the gate's sentence where the act is
 *   closed — and in its head the acts the gates admit, AS LINKS to pages of
 *   their own). No form anywhere on the page (rule 2).
 *
 *   A PARTY sees the case and its state, never its grounds (I-6; addendum 3,
 *   #8). The act's answer, by its key, above the cards.
 *
 * THREE THINGS ARE STOOD IN FOR: the session, `next/navigation`, and the cookie
 * store, empty. The rest is real. UNDER THE GATE ONLY, as the desk's other
 * files: the ratchet's case runs an act.
 *
 * COMMITTED RED (desk chore 8a commit 1): the page is commit 1's stub; commit
 * 3 builds it and edits nothing here.
 *
 * This file's own namespace (rule 27): ids and key bytes `ca5e0a08-…`, slugs
 * `dc8-case-page-…`, addresses `…@dc8-case-page.invalid`, chain codes
 * `DC8CP…`, names `DC8 Case …`.
 */
import type { Pool } from "pg";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ownerPool } from "@/db/__tests__/helpers";
import { REASON_ORDER } from "@/modules/compliance";
import { HOLD_REASON_CODES, decide, readCaseFile, resolveDesk } from "@/modules/platform";
import { UNDER_GATE } from "@/test/gate";
import { cardOf, recordOf, tableOf } from "@/test/markup";
import { mediationWorld, plantDeskWorld, plantMediationWorld, sweepDeskWorld } from "@/test/mediation-world";
import { RecordList, truncate } from "../_components/shared";
import { REASON_WORDS, clock, evidenceBurstOf } from "../_components/words";

const who = vi.hoisted(() => ({ userId: null as string | null, email: "" }));

vi.mock("@/auth", () => ({
  getSession: async () =>
    who.userId === null
      ? null
      : { userId: who.userId, subject: "dc8-case-page", email: who.email, issuer: "urn:fiamora:test", absoluteExpiry: 0, issuedAt: 0 },
}));

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  redirect: (to: string) => {
    throw new Error(`NEXT_REDIRECT ${to}`);
  },
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, set: () => {} }),
}));

import DeskNotFound from "../[slug]/desk/not-found";
import CaseNotFound from "../[slug]/assets/[assetId]/cases/[settlementId]/not-found";
import CasePage from "../[slug]/assets/[assetId]/cases/[settlementId]/page";

const K = mediationWorld(
  { prefix: "ca5e0a08", slug: "dc8-case-page", domain: "dc8-case-page.invalid", code: "DC8CP", name: "DC8 Case" },
  Date.now() - 10 * 3_600_000,
);
const S = K.settlements;
const D = K.desk;
const DS = D.settlements;
const H = K.tenants.halford.slug;
type Person = keyof typeof K.people;

/** A person as the desk names them: the display name, else the address. */
const nameOf = (person: Person) => K.people[person].display ?? K.people[person].email;

/** THE ADDRESSES — spelled here, the contract, never computed by the paths under test. */
const caseAt = (slug: string, assetId: string, settlementId: string) => `/o/${slug}/assets/${assetId}/cases/${settlementId}`;

let owner: Pool;

function as(person: Person | null): void {
  who.userId = person === null ? null : K.people[person].id;
  who.email = person === null ? "" : K.people[person].email;
}

/** The case page, as `person` — null is nobody. */
async function open(person: Person | null, slug: string, assetId: string, settlementId: string, query: Record<string, string> = {}): Promise<string> {
  as(person);
  return renderToStaticMarkup(
    (await CasePage({ params: Promise.resolve({ slug, assetId, settlementId }), searchParams: Promise.resolve(query) })) as unknown as ReactElement,
  );
}

/** A page's refusal, read as the one 404 — or what rendered instead. */
async function refused(person: Person | null, slug: string, assetId: string, settlementId: string): Promise<string> {
  try {
    await open(person, slug, assetId, settlementId);
  } catch (cause) {
    return cause instanceof Error ? cause.message : String(cause);
  }
  return "rendered";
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

const anchors = (html: string) =>
  [...html.matchAll(/<a\b[^>]*href="([^"]*)"[^>]*>([^<]*)<\/a>/g)].map((m): [string, string] => [(m[1] ?? "").replaceAll("&amp;", "&"), m[2] ?? ""]);

/** The crumb: every step a link — or none at all. */
function crumbOf(html: string): [string, string][] {
  const start = html.indexOf('<nav aria-label="Breadcrumb"');
  return start < 0 ? [] : anchors(html.slice(start, html.indexOf("</nav>", start)));
}

/** The key column's width class on a record card — one per card (A3). */
const keyWidthOf = (card: string) => [...new Set([...card.matchAll(/<dt\b[^>]*class="([^"]*)"/g)].map((m) => (m[1] ?? "").split(" ").find((c) => /^w-\d+$/.test(c))))];

/** The decision card's acts: the links in its head. */
function actsOf(html: string): [string, string][] {
  const card = cardOf(html, "The decision");
  return anchors(card.slice(0, card.indexOf("<dl")));
}

describe.runIf(UNDER_GATE)("desk chore 8a — the case, a page of its own: the gate, the head, four cards, the acts as links (§3.2) — under the gate only", () => {
  beforeAll(async () => {
    owner = ownerPool();
    await plantMediationWorld(owner, K);
    await plantDeskWorld(owner, K);
    // A HOLDER OF THE OPERATOR (§0.1): Martin owns Halford for this file — a mediator on A, D and E; on B, its issuer and no mediator.
    await owner.query(`insert into memberships (tenant_id, user_id, role) values ($1, $2, 'owner')`, [K.tenants.halford.id, K.people.martin.id]);
  });

  afterAll(async () => {
    try {
      const left = await sweepDeskWorld(owner, K);
      expect(Object.entries(left).filter(([, n]) => n !== 0), "this file leaves nothing behind, counted by its marks").toEqual([]);
    } finally {
      await owner.end();
    }
  });

  it("the gate — every refusal the one 404 with the desk's sentence; another asset's settlement, asked for by a mediator seated on both, is the decoy that would win a pick by id", async () => {
    const B = K.assets.b.id;
    // THE POSITIVE CONTROL: the mediator opens the case.
    expect(await refused("priya", H, B, DS.sReferred.id)).toBe("rendered");
    // NOBODY: the sign-in page, before anything is read.
    expect(await refused(null, H, B, DS.sReferred.id)).toBe("NEXT_REDIRECT /sign-in");
    // DESK CHORE 8c (§0.1; ruling 6.1): THE THREE READERS OPEN IT — the auditor seat, and a holder of the operator with no
    // mediator seat on B (8a's twelfth 404, inverted).
    expect(await refused("ivy", H, B, DS.sReferred.id), "Ivy audits B").toBe("rendered");
    expect(await refused("martin", H, B, DS.sReferred.id), "Martin owns Halford, B's issuer and no mediator there").toBe("rendered");
    for (const [person, slug, assetId, settlementId, why] of [
      ["ade", H, B, DS.sReferred.id, "a stranger to Halford — ABC's owner"],
      ["kai", H, B, DS.sReferred.id, "a seat elsewhere — Kai mediates A alone"],
      ["priya", H, B, "ca5e0a08-ffff-4000-8000-0000000000ff", "an id that is nobody's"],
      ["priya", H, B, "not-an-id", "an id that is not one"],
      ["priya", H, B, S.sC1.id, "another operator's settlement — Priya mediates ABC's C"],
      ["martin", H, K.assets.a.id, S.sE8.id, "ANOTHER ASSET'S SETTLEMENT under the same operator — Martin mediates A and E"],
      // RULE 16 (desk chore 8c): A STRANGER'S SETTLEMENT OF ANOTHER ASSET under this asset's address, asked by the
      // operator's owner — who reads both assets — is nothing here.
      ["martin", H, B, S.sE7.id, "E's stranger's settlement under B's address — Martin owns Halford and reads both"],
    ] as const) {
      expect(await refused(person, slug, assetId, settlementId), why).toBe("NEXT_NOT_FOUND");
    }
    // THE DECOYS OPEN WHERE THEY BELONG: each is a case its asker may read — under its own asset's address.
    expect(await refused("martin", H, K.assets.e.id, S.sE8.id)).toBe("rendered");
    expect(await refused("martin", H, K.assets.e.id, S.sE7.id)).toBe("rendered");
    expect(await refused("priya", K.tenants.abc.slug, K.assets.c.id, S.sC1.id)).toBe("rendered");
    // ONE SENTENCE: the asset page's, which is the desk's — re-exported, never copied.
    expect(renderToStaticMarkup(CaseNotFound())).toBe(renderToStaticMarkup(DeskNotFound()));
  });

  it("the head — no crumb for a seat holder, the asset's ancestors for a mediator who holds the operator; the heading naming the case; the facts line", async () => {
    const referred = await open("priya", H, K.assets.b.id, DS.sReferred.id);
    expect(crumbOf(referred), "a seat holder's way in is the menu's").toEqual([]);
    const said = words(referred);
    expect(said).toContain("Case · issuance → Tom T.");
    expect(said).toContain(
      `raised ${clock(DS.sReferred.createdAt)} (our clock — no block time on this row) · 100 tokens · £250.00 · reference ${truncate(DS.sReferred.ref)}`,
    );
    const owned = await open("martin", H, K.assets.a.id, S.sA1.id);
    expect(crumbOf(owned)).toEqual([
      [`/o/${H}/entities`, "Legal entities"],
      [`/o/${H}/entities/${K.entities.walkthrough.id}`, K.entities.walkthrough.name],
      [`/o/${H}/assets/${K.assets.a.id}`, K.assets.a.name],
    ]);
    expect(words(owned)).toContain("Case · issuance → Tom T.");
  });

  it("The case — every sentence the case file printed, as rows under their keys, the keys at w-40 (A3); R-21's reading as its own row", async () => {
    const card = cardOf(await open("priya", H, K.assets.b.id, DS.sReferred.id), "The case");
    const rows = recordOf(card);
    expect(rows.slice(0, 6)).toEqual([
      ["chain status", ["none published yet"]],
      ["order", [`100 tokens · £250.00 · by Tom T. · placed ${clock(D.orders.oReferred.createdAt)}`]],
      ["order-time verdict", [`INVEST · allowed · reasons: none · ruleset ${K.rulesets.order}`]],
      ["settlement-time verdict", ["not yet judged — runs when a decision is made"]],
      ["drift", ["not assessable — no settlement-time verdict yet"]],
      [
        "referral",
        [
          `referred: ${D.offerings.required.name} requires a mediator — "this offering's regime requires a review of every subscription" — pinned at publication by ${nameOf("martin")} (issuer), ${clock(D.offerings.required.publishedAt)}`,
        ],
      ],
    ]);
    // R-21: THE RULES' ANSWER NOW, recorded nowhere — on a referred case nobody has decided, for a mediator who is no party.
    expect(rows[6]?.[0]).toBe("provisional");
    expect(rows[6]?.[1].join(" ")).toMatch(/^if decided now, the rules would say: SETTLE · .* — provisional: recorded nowhere; the run that binds is made at the decision$/);
    expect(rows).toHaveLength(7);
    // A3: THE CASE CARD'S KEYS MEASURE PAST w-32 — `settlement-time verdict`, 152 px — so the card sets w-40; the decision card keeps the default.
    expect(keyWidthOf(card)).toEqual(["w-40"]);
    expect(keyWidthOf(cardOf(await open("priya", H, K.assets.b.id, DS.sReferred.id), "The decision"))).toEqual(["w-32"]);
  });

  it("Legs — a table, the statuses as the chain's words in text, never a pill; the card's sentence where none is read back", async () => {
    const legs = cardOf(await open("priya", H, K.assets.b.id, DS.sReferred.id), "Legs");
    const table = tableOf(legs);
    expect(table?.heads).toEqual(["Leg", "Tokens", "From", "To", "Sender", "Receiver", "Mediator"]);
    expect(table?.rows.map((row) => row.cells)).toEqual([["0", "100", K.entities.riverside.name, "Tom T.", "affirmed", "affirmed", "pending"]]);
    expect(legs, "a leg's status is the chain's word, not a stored state of ours (§0.6)").not.toContain("rounded-full");
    const none = cardOf(await open("priya", H, K.assets.b.id, S.sB4.id), "Legs");
    expect(words(none)).toEqual(["Legs", "legs: not yet read back"]);
    expect(tableOf(none)).toBeNull();
  });

  it("Evidence — the evidence page's burst table, from the one row-maker (§0.4): the step, the block with its hash beneath, the ISO stamp with a correction beneath, the extrinsic, subscan by block number", async () => {
    const html = await open("priya", H, K.assets.b.id, S.sB1.id);
    const evidence = cardOf(html, "Evidence");
    const table = tableOf(evidence);
    expect(table?.heads).toEqual(["Step", "Block", "First observed", "Extrinsic", ""]);
    // THE ONE ROW-MAKER (rule 9): the rows the page draws are the rows `evidenceBurstOf` makes of the case's own evidence.
    const file = await readCaseFile(await resolveDesk(K.people.priya.id, H), K.assets.b.id, S.sB1.id, K.people.priya.id);
    const made = evidenceBurstOf(file!.evidence);
    expect(table?.rows.map((row) => row.cells)).toEqual(
      made.rows.map((row) => [row.step, `${row.block} ${row.blockHash}`, row.corrected ? `${row.firstObserved} ${row.corrected}` : row.firstObserved, row.extrinsic, "subscan"]),
    );
    // AND READ AS A PERSON READS IT: the steps, the blocks through num, the correction counted, the witness by number.
    expect(table?.rows.map((row) => row.cells[0])).toEqual(["create_settlement", "mediator_affirmation"]);
    expect(table?.rows[0]?.cells[1]).toMatch(/^7,000,010 block hash 0x[0-9a-f]{8}…[0-9a-f]{6}$/);
    expect(table?.rows[0]?.cells[2]).toMatch(/ · 1 earlier row superseded$/);
    expect(anchors(evidence)).toContainEqual(["https://polymesh-testnet.subscan.io/block/7000010", "subscan"]);
    for (const line of made.events) expect(words(evidence)).toContain(line);
    // NONE YET: the card's sentence, no table.
    const none = cardOf(await open("priya", H, K.assets.b.id, S.sB4.id), "Evidence");
    expect(words(none)).toEqual(["Evidence", "evidence: none yet"]);
  });

  it("The decision — the acts the gates admit as links in its head, to pages of their own; one control on a decided case that owes; nothing, and the gate's sentence, where the gates refuse", async () => {
    const B = K.assets.b.id;
    const at = (id: string, act: string) => `${caseAt(H, B, id)}/${act}`;
    const referred = await open("priya", H, B, DS.sReferred.id);
    expect(actsOf(referred)).toEqual([
      [at(DS.sReferred.id, "affirm"), "Affirm"],
      [at(DS.sReferred.id, "refuse"), "Refuse"],
      [at(DS.sReferred.id, "hold"), "Hold"],
    ]);
    expect(recordOf(cardOf(referred, "The decision"))).toEqual([
      ["decision", ["none yet — yours to make"]],
      ["holds", ["none"]],
      ["exceptions", ["none"]],
    ]);
    expect(actsOf(await open("priya", H, B, DS.sAffirmedUnraised.id))).toEqual([[at(DS.sAffirmedUnraised.id, "complete"), "Complete the decision"]]);

    const affirmed = await open("priya", H, B, DS.sAffirmed.id);
    expect(actsOf(affirmed), "decided, nothing owed: no act").toEqual([]);
    expect(recordOf(cardOf(affirmed, "The decision"))[0]).toEqual([
      "decision",
      [
        `affirmed by Priya P. (mediator) · reviewed — no concern · "${D.decisions.sAffirmed.note}" · ${clock(D.decisions.sAffirmed.decidedAt)} · verdict ${D.verdicts.vDecideAffirmed.id}`,
        "the mediator's affirmation: signed at block 8300043",
      ],
    ]);

    // CHAIN CHORE 4 (ruling 9.4): A CLEARED CASE IS A PERSON'S TO TAKE — its three acts, and the sentence saying so.
    const cleared = await open("priya", H, B, DS.sCleared.id);
    expect(actsOf(cleared).map(([, text]) => text), "cleared: the three acts").toEqual(["Affirm", "Refuse", "Hold"]);
    expect(recordOf(cardOf(cleared, "The decision")).at(-1)).toEqual([
      "act",
      ["cleared by the engine — yours to take; the engine affirms it when both parties have affirmed, unless you act first"],
    ]);

    // THE OPERATOR'S CASES: no act, and the gate's own sentence as the card's last row.
    for (const [key, sentence] of [
      ["sBeforeW1", "before W1 — not a person's: the engine's where it carries a verdict, the operator's recovery where it carries none"],
      ["sExternal", "raised by others — the operator's to refuse"],
    ] as const) {
      const html = await open("priya", H, B, DS[key].id);
      expect(actsOf(html), key).toEqual([]);
      expect(recordOf(cardOf(html, "The decision")).at(-1), key).toEqual(["act", [sentence]]);
    }

    // RULE 2: AN ACT LIVES ON ITS OWN PAGE — the case page carries no form, whatever the case.
    for (const html of [referred, affirmed]) {
      expect(html).not.toMatch(/<form\b/);
      expect(html).not.toMatch(/<button\b/);
    }
  });

  it("the ratchet on the page: once the second run has refused, the acts offered are refuse and hold — never affirm (I-14)", async () => {
    const B = K.assets.b.id;
    expect(actsOf(await open("priya", H, B, DS.sLapsed.id)).map(([, text]) => text)).toEqual(["Affirm", "Refuse", "Hold"]);
    await expect(
      decide(await resolveDesk(K.people.priya.id, H), B, DS.sLapsed.id, {
        actorUserId: K.people.priya.id,
        act: "affirm",
        reasonCode: "DECISION_REVIEWED_NO_CONCERN",
        note: "",
      }),
    ).rejects.toMatchObject({ name: "DecideRefusal" });
    expect(actsOf(await open("priya", H, B, DS.sLapsed.id))).toEqual([
      [`${caseAt(H, B, DS.sLapsed.id)}/refuse`, "Refuse"],
      [`${caseAt(H, B, DS.sLapsed.id)}/hold`, "Hold"],
    ]);
  });

  it("a party sees the case and its state, never its grounds — no reason code, no note, no hold's reason; and no act (I-6; addendum 3, #8)", async () => {
    const B = K.assets.b.id;
    const referred = await open("tom", H, B, DS.sReferred.id);
    expect(actsOf(referred), "Tom's own order: no act").toEqual([]);
    expect(recordOf(cardOf(referred, "The decision")).at(-1)).toEqual(["act", ["you are a party to this settlement"]]);

    const pages = await Promise.all((["sHeld", "sAffirmedQueued", "sAffirmed"] as const).map(async (key) => [key, await open("tom", H, B, DS[key].id)] as const));
    const held = recordOf(cardOf(pages[0]![1], "The decision"));
    expect(held.find(([key]) => key === "holds")?.[1][0]).toMatch(/— the reason is not shown to a party$/);
    expect(held.find(([key]) => key === "exceptions")?.[1]).toEqual(["not shown to a party"]);
    const [decisionKey, decisionLines] = recordOf(cardOf(pages[1]![1], "The decision"))[0] ?? ["", []];
    expect(decisionKey).toBe("decision");
    expect(decisionLines[0]).toBe("recorded — the grounds are not shown to a party");
    // THE JOB STANDS FOR THE PARTY TOO: its state, and the earlier attempt beside it (addendum 2).
    expect(decisionLines[1]).toMatch(/^the mediator's affirmation: queued \(an earlier attempt failed: /);
    // THE SWEEP READS ITS VOCABULARY FROM ITS HOMES (rule 30): every code compliance and the desk can write, every code's
    // words, every note the world wrote on Tom's cases — none on his pages.
    const codes = [...REASON_ORDER, ...HOLD_REASON_CODES];
    const reasonWords = Object.values(REASON_WORDS).map((w) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`));
    const notes = [D.holds.live.note, ...(["sAffirmedQueued", "sAffirmed"] as const).map((k) => D.decisions[k].note)];
    for (const [key, html] of [["sReferred", referred] as const, ...pages]) {
      const text = words(html).join("\n");
      for (const c of codes) expect(text, `${key}: ${c}`).not.toContain(c);
      for (const w of reasonWords) expect(text, `${key}: ${w}`).not.toMatch(w);
      for (const note of notes) expect(text, `${key}: a note`).not.toContain(note);
    }
  });

  it("a settlement raised by others — one verdict, no order, the chain's answer beside ours with our reject's block by number; recorded and not yet on chain; not yet ingested", async () => {
    const B = K.assets.b.id;
    const html = await open("priya", H, B, S.sB2.id);
    expect(words(html)).toContain("Case · external · from Tom T. to someone not on your books");
    expect(recordOf(cardOf(html, "The case"))).toEqual(
      expect.arrayContaining([
        ["order", ["none — raised by others"]],
        ["order-time verdict", ["none — raised by others"]],
        ["the operator's verdict", ["REFUSE_SETTLEMENT · refused · reasons: UNKNOWN_COUNTERPARTY · no ruleset"]],
        ["drift", ["not applicable — raised by others, one verdict"]],
        ["referral", ["none — raised by others"]],
      ]),
    );
    expect(tableOf(cardOf(html, "Legs"))?.rows.map((row) => row.cells)).toEqual([["0", "25", "Tom T.", "someone not on your books", "affirmed", "pending", "rejected"]]);
    const decision = cardOf(html, "The decision");
    const rows = recordOf(decision);
    expect(rows.find(([key]) => key === "decision")?.[1]).toEqual(["REFUSE_SETTLEMENT · refused — the operator's refusal"]);
    expect(rows.find(([key]) => key === "ours")?.[1]).toEqual(["unauthorized settlement attempted — refused"]);
    expect(rows.find(([key]) => key === "the chain")?.[1].join(" ")).toMatch(/^rejected on chain · open on subscan · block hash 0x[0-9a-f]{8}…[0-9a-f]{6}$/);
    expect(anchors(decision)).toContainEqual(["https://polymesh-testnet.subscan.io/block/7000020", "open on subscan"]);

    // RECORDED, NOT YET ON CHAIN: ours stands, the chain has not answered.
    const recorded = recordOf(cardOf(await open("priya", H, B, S.sB3.id), "The decision"));
    expect(recorded.find(([key]) => key === "ours")?.[1]).toEqual(["unauthorized settlement attempted — refused"]);
    expect(recorded.find(([key]) => key === "the chain")?.[1]).toEqual(["refused · reject not yet on chain"]);
    // NOT YET INGESTED: nothing decided, nothing to compare.
    const fresh = await open("priya", H, B, S.sB4.id);
    expect(recordOf(cardOf(fresh, "The case"))).toContainEqual(["the operator's verdict", ["none yet — awaiting a verdict"]]);
    expect(recordOf(cardOf(fresh, "The decision"))[0]).toEqual(["decision", ["none recorded yet"]]);
  });

  it("R-11 on the page — born under INVEST: the decision waiting on the mediator's leg; the same case, its leg affirmed, the platform's (the pair that diverges, rule 20)", async () => {
    const E = K.assets.e.id;
    const caseRows = recordOf(cardOf(await open("martin", H, E, S.sE8.id), "The case"));
    expect(caseRows).toEqual(
      expect.arrayContaining([
        ["settlement-time verdict", ["not yet judged — level 1 judges by the order-time verdict"]],
        ["drift", ["not assessable — no settlement-time verdict"]],
      ]),
    );
    const decisionOf = async () => recordOf(cardOf(await open("martin", H, E, S.sE8.id), "The decision"))[0];
    expect(await decisionOf()).toEqual(["decision", ["pending — level 1 affirms against the order-time verdict once both parties have affirmed"]]);
    await owner.query(`update chain_settlement_legs set mediator_status = 'affirmed' where settlement_id = $1`, [S.sE8.id]);
    try {
      expect(await decisionOf()).toEqual(["decision", ["INVEST · allowed — the platform affirmed against it (level 1)"]]);
    } finally {
      await owner.query(`update chain_settlement_legs set mediator_status = 'pending' where settlement_id = $1`, [S.sE8.id]);
    }
  });

  it("the act's answer above the cards, by its key — a success, a gate's refusal; an unknown key, or an object's own name, nothing", async () => {
    const B = K.assets.b.id;
    const status = (html: string) => [...html.matchAll(/<p role="status"[^>]*>([\s\S]*?)<\/p>/g)].map((m) => words(m[1] ?? "").join(" "));
    expect(status(await open("priya", H, B, DS.sHeld.id, { msg: "held" }))).toEqual([
      "held — a note for people: nothing moves on chain, and a second mediator sees who has it",
    ]);
    expect(status(await open("priya", H, B, DS.sAffirmed.id, { msg: "decided" }))).toEqual(["decided already"]);
    // DESK CHORE 8c (§0.5; addendum 1, §B): THE REFUSAL LANDS HERE NOW — its success and a stale form's answer, in the
    // case page's one map. 8a's assertion that `settlement_refused` said nothing here, inverted, said as such.
    expect(status(await open("martin", H, B, DS.sExternal.id, { msg: "settlement_refused" }))).toEqual([
      "settlement refused — the chain's rejection lands when the runner signs it",
    ]);
    expect(status(await open("martin", H, B, DS.sExternal.id, { msg: "settlement_already_refused" }))).toEqual([
      "refusal already recorded — nothing was recorded twice; the chain's rejection lands when the runner signs it",
    ]);
    for (const key of ["nonsense", "toString", "__proto__", "constructor", "settlement_not_refusable"]) {
      expect(status(await open("priya", H, B, DS.sReferred.id, { msg: key })), key).toEqual([]);
    }
  });

  it("the three readers (desk chore 8c, §0.2; ruling 6.1) — the owner without the seat and the auditor read the case, no mediator's link, the last row the gate's no-seat, no provisional reading; the crumb the operator's alone", async () => {
    const B = K.assets.b.id;
    for (const person of ["martin", "ivy"] as const) {
      const html = await open(person, H, B, DS.sReferred.id);
      expect(words(html), person).toContain("Case · issuance → Tom T.");
      expect(actsOf(html), `${person}: no mediator's act`).toEqual([]);
      expect(recordOf(cardOf(html, "The decision")).at(-1), person).toEqual(["act", ["no mediator seat on this asset"]]);
      // R-21 STAYS THE MEDIATOR'S (addendum 1, §B): no provisional row.
      expect(recordOf(cardOf(html, "The case")).map(([key]) => key), person).not.toContain("provisional");
      expect(html, person).not.toMatch(/<form\b/);
    }
    // THE CONTROL: the mediator reads the provisional row the others do not.
    expect(recordOf(cardOf(await open("priya", H, B, DS.sReferred.id), "The case")).map(([key]) => key)).toContain("provisional");
    // THE CRUMB, 8a's rule: for the reader who holds the operator; none for the auditor, whose way in is the menu's.
    expect(crumbOf(await open("martin", H, B, DS.sReferred.id))).toEqual([
      [`/o/${H}/entities`, "Legal entities"],
      [`/o/${H}/entities/${K.entities.riverside.id}`, K.entities.riverside.name],
      [`/o/${H}/assets/${B}`, K.assets.b.name],
    ]);
    expect(crumbOf(await open("ivy", H, B, DS.sReferred.id))).toEqual([]);
  });

  it("the operator's Refuse (desk chore 8c, §0.5; addendum 1, A2) — in the decision card's head, a link to the refuse page, for the reader who holds the operator, on a stranger's settlement with no verdict of ours; nothing for the mediator or the auditor; nothing once ours is recorded", async () => {
    const B = K.assets.b.id;
    const refuseAt = (id: string) => `/o/${H}/assets/${B}/settlements/${id}/refuse`;
    // AWAITING OUR VERDICT, read back and not — each a Refuse for Martin, whose last row is the gate's: he holds no mediator seat on B.
    for (const s of [DS.sExternal, S.sB4]) {
      const html = await open("martin", H, B, s.id);
      expect(actsOf(html), s.id).toEqual([[refuseAt(s.id), "Refuse"]]);
      expect(recordOf(cardOf(html, "The decision")).at(-1), s.id).toEqual(["act", ["no mediator seat on this asset"]]);
    }
    // THE MEDIATOR: no act of hers on one raised by others, and the gate says whose it is.
    const priya = await open("priya", H, B, DS.sExternal.id);
    expect(actsOf(priya)).toEqual([]);
    expect(recordOf(cardOf(priya, "The decision")).at(-1)).toEqual(["act", ["raised by others — the operator's to refuse"]]);
    // THE AUDITOR: read-only by construction.
    const ivy = await open("ivy", H, B, DS.sExternal.id);
    expect(actsOf(ivy)).toEqual([]);
    expect(recordOf(cardOf(ivy, "The decision")).at(-1)).toEqual(["act", ["no mediator seat on this asset"]]);
    // OURS RECORDED — under its reference, not yet linked (sB3), or linked and rejected on chain (sB2): no Refuse.
    for (const s of [S.sB3, S.sB2]) expect(actsOf(await open("martin", H, B, s.id)), s.id).toEqual([]);
    // RULE 2: the link, never a form.
    expect(await open("martin", H, B, DS.sExternal.id)).not.toMatch(/<form\b/);
  });

  it("W4 (stop 5; addendum 1, H): the *duties* row is the decision card's second, beneath the decision, for the reader whose act is open and who issues — on a referred case and a cleared one; Priya's card as before", async () => {
    const B = K.assets.b.id;
    const keys = (html: string) => recordOf(cardOf(html, "The decision")).map(([key]) => key);
    // PRIYA: B's mediator, no issuer seat — the card's rows as chain chore 4 left them.
    expect(keys(await open("priya", H, B, DS.sReferred.id))).toEqual(["decision", "holds", "exceptions"]);
    expect(keys(await open("priya", H, B, DS.sCleared.id))).toEqual(["decision", "holds", "exceptions", "act"]);
    // MARTIN: B's issuer, given B's mediator seat here and relieved of it by its id after.
    const { rows } = await owner.query<{ id: string }>(
      `insert into seats (tenant_id, asset_id, user_id, role, granted_by) values ($1, $2, $3, 'mediator', $3) returning id`,
      [K.tenants.halford.id, B, K.people.martin.id],
    );
    try {
      expect(keys(await open("martin", H, B, DS.sReferred.id))).toEqual(["decision", "duties", "holds", "exceptions"]);
      expect(keys(await open("martin", H, B, DS.sCleared.id))).toEqual(["decision", "duties", "holds", "exceptions", "act"]);
    } finally {
      await owner.query(`delete from seats where id = $1`, [rows[0]!.id]);
    }
  });

  it("R2a (stop 4 (b), (c); F4): a cleared case nobody took leads its decision card with the rules; the case file's referral line the row's own words, the issuer's pin kept under the offering — and none of it for its party, markup or payload", async () => {
    const B = K.assets.b.id;
    const halford = K.tenants.halford.id;
    // THE ROWS AS R2a WRITES THEM: B's v2 (conditions decide), the cleared case judged under it; the referred case under v1 (the offering decides).
    await owner.query(
      `insert into asset_policies (tenant_id, asset_id, version, duties, referral, referral_grounds, reason)
       values ($1, $2, 2, 'permit', 'grounds', array['first-time']::text[], 'an R2a case-page test''s version')`,
      [halford, B],
    );
    try {
      await owner.query(`update referrals set grounds = '{}', policy_asset_id = $2, policy_version = 2 where order_id = $1`, [D.orders.oCleared.id, B]);
      await owner.query(`update referrals set grounds = array['offering']::text[], policy_asset_id = $2, policy_version = 1 where order_id = $1`, [D.orders.oReferred.id, B]);

      const cleared = await open("priya", H, B, DS.sCleared.id);
      const decision = recordOf(cardOf(cleared, "The decision"))[0];
      expect(decision?.[0]).toBe("decision");
      expect(decision?.[1][0], "who, then why — the rules first").toBe("cleared by the rules — none of the conditions held (policy v2)");
      expect(decision?.[1].length, "the lines that were there follow").toBeGreaterThan(1);
      expect(recordOf(cardOf(cleared, "The case")).find(([key]) => key === "referral")).toEqual(["referral", ["cleared: none of the conditions held · policy v2"]]);

      const referred = await open("priya", H, B, DS.sReferred.id);
      expect(recordOf(cardOf(referred, "The case")).find(([key]) => key === "referral")).toEqual([
        "referral",
        [`referred: the offering requires a mediator · policy v1 — pinned at publication by ${nameOf("martin")} (issuer), ${clock(D.offerings.required.publishedAt)}`],
      ]);

      // TOM IS THE PARTY behind both (I-6): neither the rules' line nor the grounds — in the markup or anywhere in the page (rule 19).
      for (const key of ["sCleared", "sReferred"] as const) {
        const party = await open("tom", H, B, DS[key].id);
        for (const word of ["by the rules", "none of the conditions held", "policy v2", "policy v1", "the offering requires a mediator ·"]) {
          expect(party, `${key}: ${word}`).not.toContain(word);
        }
      }
    } finally {
      await owner.query(`update referrals set grounds = '{}', policy_asset_id = null, policy_version = null where order_id = any($1::uuid[])`, [
        [D.orders.oCleared.id, D.orders.oReferred.id],
      ]);
      await owner.query(`delete from asset_policies where tenant_id = $1 and asset_id = $2 and version = 2`, [halford, B]);
    }
  });
});

/**
 * A3 — A RECORD LIST'S KEY COLUMN (`RecordList`, `shared.tsx`): one component,
 * one default — `w-32`, the desk's widest key (`issuer encryption`, 112 px)
 * and 8 px, and more — and the one card that measures past it says so.
 */
describe("desk chore 8a — RecordList's key width (addendum 1, A3; the order §5)", () => {
  const dt = (html: string) => html.match(/<dt\b[^>]*class="([^"]*)"/)?.[1] ?? "";
  it("w-32 by default; the width a card names where its longest key measures past it", () => {
    expect(dt(renderToStaticMarkup(<RecordList rows={[["issuer encryption", "0x80feb083…68ad26"]]} />)).split(" ")).toContain("w-32");
    expect(dt(renderToStaticMarkup(<RecordList rows={[["settlement-time verdict", "not yet judged"]]} keyWidth="w-40" />)).split(" ")).toContain("w-40");
    expect(dt(renderToStaticMarkup(<RecordList rows={[["k", "v"]]} />))).not.toContain("w-28");
  });
});
