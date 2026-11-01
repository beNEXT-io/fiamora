/**
 * SPEC-0005 DESK CHORE 8a — EACH ACT A PAGE OF ITS OWN
 * (`/o/[slug]/assets/[assetId]/cases/[settlementId]/[act]`; the brief §3.2,
 * §4.4; the order §0.2, §0.3, §3, §6; addendum 1, A5, A6, §0.3's landings).
 *
 * Affirm, refuse, hold and complete were forms on the case file; each is a page
 * now, one route with the act in its address, rendered against W1's desk and
 * read from its markup (RENDERED, NOT MAPPED — rule 15):
 *
 *   THE CLOSED LIST, BEFORE ANYTHING IS READ: an act off it — `/bless`, a
 *   capital, an object's own name — is the 404, and the desk is never asked
 *   for (asserted by the reads: `deskAt` is not called).
 *
 *   THE GATE PER ACT: the case page's, then the act's own — affirm, refuse and
 *   hold where `readCaseFile` offers the act open with it among its acts;
 *   complete where it offers the one control. A decided case that owes
 *   nothing has no complete page (§0.2); a ratcheted case no affirm page
 *   (I-14); a party, the engine's cases and the operator's, none at all.
 *
 *   THE PAGE: the crumb ending at the case for a holder of the operator, none
 *   for a seat; the heading; the sentence that says what the act does (A6:
 *   complete names the event); the record as a card; and the form in a row —
 *   a reason from the act's own list (the first option the prompt, disabled),
 *   a note with its hint, for a hold its hours with their default and ceiling
 *   and the hint that says them (A5), the one button and *Cancel*. Complete
 *   takes no reason and no note: it says what is owed.
 *
 *   POSTED FROM THE PAGE'S OWN MARKUP — the hidden fields read back, never
 *   supplied here (CLAUDE.md: a test may drive a form, not supply its parts).
 *   `actOnCase` keeps its body; its answers land (§0.3): every success and
 *   every gate's refusal on THE CASE PAGE with its key; the form's own terms
 *   — `invalid`, a reason off the list, a note, the hours — on THE ACT PAGE,
 *   which says each. `nothing-owed` is the stale complete's answer (§0.2).
 *
 * THREE THINGS ARE STOOD IN FOR: the session, `next/navigation`, and the
 * cookie store, empty — and the desk's own read is watched, not replaced. The
 * rest is real. UNDER THE GATE ONLY: the acts write, and raise jobs.
 *
 * COMMITTED RED (desk chore 8a commit 1): the route is commit 1's stub and
 * `actOnCase` still lands on `?tab=mediate&case=` (`?tab=settlements` since desk chore 8c); commit 4 builds the pages
 * and re-homes the answers, and edits nothing here.
 *
 * This file's own namespace (rule 27): ids and key bytes `ac7a0a08-…`, slugs
 * `dc8-case-act-…`, addresses `…@dc8-case-act.invalid`, chain codes
 * `DC8CA…`, names `DC8 Act …`.
 */
import type { Pool } from "pg";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ownerPool } from "@/db/__tests__/helpers";
import { ACT_REASONS, decide, resolveDesk } from "@/modules/platform";
import { UNDER_GATE } from "@/test/gate";
import { mediationWorld, plantDeskWorld, plantMediationWorld, sweepDeskWorld } from "@/test/mediation-world";
import { REASON_WORDS } from "../_components/words";

const who = vi.hoisted(() => ({ userId: null as string | null, email: "" }));

vi.mock("@/auth", () => ({
  getSession: async () =>
    who.userId === null
      ? null
      : { userId: who.userId, subject: "dc8-case-act", email: who.email, issuer: "urn:fiamora:test", absoluteExpiry: 0, issuedAt: 0 },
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

// THE DESK'S OWN READ, WATCHED (the order §6): the real one, counted — so "nothing read" is a fact, not a hope.
vi.mock("../_components/offering-desk", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../_components/offering-desk")>();
  return { ...actual, deskAt: vi.fn(actual.deskAt) };
});

import { deskAt } from "../_components/offering-desk";
import { actOnCase } from "../[slug]/assets/[assetId]/actions";
import CaseActPage from "../[slug]/assets/[assetId]/cases/[settlementId]/[act]/page";
import CasePage from "../[slug]/assets/[assetId]/cases/[settlementId]/page";

const X = mediationWorld(
  { prefix: "ac7a0a08", slug: "dc8-case-act", domain: "dc8-case-act.invalid", code: "DC8CA", name: "DC8 Act" },
  Date.now() - 10 * 3_600_000,
);
const D = X.desk;
const DS = D.settlements;
const H = X.tenants.halford.slug;
const B = X.assets.b.id;
type Person = keyof typeof X.people;

/** THE ADDRESSES — spelled here, the contract, never computed by the paths under test. */
const caseAt = (settlementId: string) => `/o/${H}/assets/${B}/cases/${settlementId}`;
const actAt = (settlementId: string, act: string) => `${caseAt(settlementId)}/${act}`;

let owner: Pool;

function as(person: Person | null): void {
  who.userId = person === null ? null : X.people[person].id;
  who.email = person === null ? "" : X.people[person].email;
}

/** An act page, as `person` — null is nobody. */
async function open(person: Person | null, settlementId: string, act: string, query: Record<string, string> = {}, assetId = B): Promise<string> {
  as(person);
  return renderToStaticMarkup(
    (await CaseActPage({ params: Promise.resolve({ slug: H, assetId, settlementId, act }), searchParams: Promise.resolve(query) })) as unknown as ReactElement,
  );
}

/** The page's refusal, read as the one 404 — or what rendered instead. */
async function refused(person: Person | null, settlementId: string, act: string, assetId = B): Promise<string> {
  try {
    await open(person, settlementId, act, {}, assetId);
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

function crumbOf(html: string): [string, string][] {
  const start = html.indexOf('<nav aria-label="Breadcrumb"');
  return start < 0 ? [] : anchors(html.slice(start, html.indexOf("</nav>", start)));
}

/** The page's one form, as markup. */
function formOf(html: string): string {
  const forms = html.split("<form").slice(1).map((rest) => rest.slice(0, rest.indexOf("</form>")));
  expect(forms, "one form on an act page").toHaveLength(1);
  return forms[0]!;
}

/** A form's hidden inputs, as a browser carries them. */
const hidden = (form: string): Record<string, string> =>
  Object.fromEntries([...form.matchAll(/<input[^>]*type="hidden"[^>]*name="([^"]+)"[^>]*value="([^"]*)"/g)].map((m) => [m[1] ?? "", m[2] ?? ""]));

/** A select's options: each value, its words, and whether it is disabled. */
const optionsOf = (form: string, name: string): [string, string, boolean][] => {
  const select = form.match(new RegExp(`<select[^>]*name="${name}"[\\s\\S]*?</select>`))?.[0] ?? "";
  return [...select.matchAll(/<option([^>]*)value="([^"]*)"([^>]*)>([^<]*)<\/option>/g)].map((m) => [m[2] ?? "", m[4] ?? "", `${m[1]}${m[3]}`.includes("disabled")]);
};

/**
 * An input's attributes by its name, in any order — React 19 writes `name`
 * after the rest, so a pattern in JSX order never matches (desk chore 8a
 * commit 4, a harness fix, declared).
 */
const inputOf = (form: string, name: string): Record<string, string> | null => {
  const attrs = [...form.matchAll(/<input\b([^>]*)>/g)].map((m) => m[1] ?? "").find((a) => a.includes(` name="${name}"`));
  return attrs === undefined ? null : Object.fromEntries([...attrs.matchAll(/([a-zA-Z-]+)="([^"]*)"/g)].map((m) => [m[1] ?? "", m[2] ?? ""]));
};

/** The answer a page prints for the act's key: its status line's words. */
const status = (html: string) => [...html.matchAll(/<p role="status"[^>]*>([\s\S]*?)<\/p>/g)].map((m) => words(m[1] ?? "").join(" "));

/**
 * Posts an act page's own form as `person`, its hidden fields read back from
 * the markup and the person's choices typed beside them — and returns where
 * the action sent them.
 */
async function post(person: Person, page: string, typed: Record<string, string>): Promise<string> {
  as(person);
  const body = new FormData();
  for (const [name, value] of Object.entries({ ...hidden(formOf(page)), ...typed })) body.set(name, value);
  try {
    await actOnCase(body);
  } catch (cause) {
    const match = /^NEXT_REDIRECT (.+)$/.exec(cause instanceof Error ? cause.message : String(cause));
    if (match) return match[1] as string;
    throw cause;
  }
  throw new Error("the act returned instead of redirecting");
}

/** The case page, as `person`, with the act's answer in its address. */
async function casePage(person: Person, settlementId: string, msg: string): Promise<string> {
  as(person);
  return renderToStaticMarkup(
    (await CasePage({ params: Promise.resolve({ slug: H, assetId: B, settlementId }), searchParams: Promise.resolve({ msg }) })) as unknown as ReactElement,
  );
}

describe.runIf(UNDER_GATE)("desk chore 8a — each act a page of its own: the closed list, the gate per act, the page, the post and where it lands (§3.2) — under the gate only", () => {
  beforeAll(async () => {
    owner = ownerPool();
    await plantMediationWorld(owner, X);
    await plantDeskWorld(owner, X);
  });

  beforeEach(() => {
    vi.mocked(deskAt).mockClear();
  });

  afterAll(async () => {
    try {
      const left = await sweepDeskWorld(owner, X);
      expect(Object.entries(left).filter(([, n]) => n !== 0), "this file leaves nothing behind, counted by its marks").toEqual([]);
    } finally {
      await owner.end();
    }
  });

  it("the closed list — an act off it is the 404, decided before the desk is read; the four on it read it", async () => {
    for (const act of ["bless", "Affirm", "affirm ", "__proto__", "toString", "constructor", "approve", ""]) {
      vi.mocked(deskAt).mockClear();
      expect(await refused("priya", DS.sReferred.id, act), JSON.stringify(act)).toBe("NEXT_NOT_FOUND");
      expect(vi.mocked(deskAt).mock.calls, `${JSON.stringify(act)}: nothing read`).toHaveLength(0);
    }
    // NOBODY: the sign-in page first — with no session there is nobody to refuse.
    expect(await refused(null, DS.sReferred.id, "bless")).toBe("NEXT_REDIRECT /sign-in");
    // THE POSITIVE CONTROL: an act on the list is a page the desk is read for.
    vi.mocked(deskAt).mockClear();
    expect(await refused("priya", DS.sReferred.id, "affirm")).toBe("rendered");
    expect(vi.mocked(deskAt).mock.calls.length).toBeGreaterThan(0);
  });

  it("the gate per act — open: affirm, refuse, hold; decided and owing: complete alone; decided and owing nothing: none (§0.2); the engine's, the operator's, a party's, a stranger's: none", async () => {
    const pages = async (person: Person, settlementId: string, assetId = B) =>
      Object.fromEntries(await Promise.all(["affirm", "refuse", "hold", "complete"].map(async (act) => [act, await refused(person, settlementId, act, assetId)])));
    const R = "rendered";
    const N = "NEXT_NOT_FOUND";
    expect(await pages("priya", DS.sReferred.id)).toEqual({ affirm: R, refuse: R, hold: R, complete: N });
    expect(await pages("priya", DS.sAffirmedUnraised.id)).toEqual({ affirm: N, refuse: N, hold: N, complete: R });
    expect(await pages("priya", DS.sAffirmed.id), "decided, nothing owed: no complete page").toEqual({ affirm: N, refuse: N, hold: N, complete: N });
    // CHAIN CHORE 4 (ruling 9.4): A CLEARED CASE IS A PERSON'S TO TAKE — its three act pages, as a referred case's.
    expect(await pages("priya", DS.sCleared.id), "cleared: the three acts").toEqual({ affirm: R, refuse: R, hold: R, complete: N });
    for (const key of ["sBeforeW1", "sExternal"] as const) {
      expect(await pages("priya", DS[key].id), key).toEqual({ affirm: N, refuse: N, hold: N, complete: N });
    }
    expect(await pages("tom", DS.sReferred.id), "a party (I-6)").toEqual({ affirm: N, refuse: N, hold: N, complete: N });
    expect(await pages("ade", DS.sReferred.id), "a stranger").toEqual({ affirm: N, refuse: N, hold: N, complete: N });
    expect(await pages("martin", DS.sReferred.id), "B's issuer, no mediator seat").toEqual({ affirm: N, refuse: N, hold: N, complete: N });
    // ANOTHER ASSET'S ADDRESS: Kai mediates A, and B's case is nothing there.
    expect(await pages("kai", DS.sReferred.id, X.assets.a.id), "B's case under A's address").toEqual({ affirm: N, refuse: N, hold: N, complete: N });
  });

  it("the case's readers are not its actors (desk chore 8c, §0.1; ruling 6.1) — B's auditor and an owner without the mediator seat read the case page, and every act page is the 404 for them", async () => {
    const N = "NEXT_NOT_FOUND";
    const none = { affirm: N, refuse: N, hold: N, complete: N };
    const pages = async (person: Person, settlementId: string) =>
      Object.fromEntries(await Promise.all(["affirm", "refuse", "hold", "complete"].map(async (act) => [act, await refused(person, settlementId, act)])));
    // MARTIN OWNS HALFORD from here (swept with the tenant): B's issuer, and no mediator seat on B.
    await owner.query(`insert into memberships (tenant_id, user_id, role) values ($1, $2, 'owner')`, [X.tenants.halford.id, X.people.martin.id]);
    for (const person of ["ivy", "martin"] as const) {
      // THE POSITIVE CONTROL: the case page opens for them — so the 404s below are the act's, never the read's.
      expect(words(await casePage(person, DS.sReferred.id, "")), person).toContain("Case · issuance → Tom T.");
      expect(await pages(person, DS.sReferred.id), `${person}: an open case`).toEqual(none);
      expect(await pages(person, DS.sAffirmedUnraised.id), `${person}: a decided case that owes`).toEqual(none);
    }
  });

  it("the ratchet: once the second run has refused, affirm has no page — refuse and hold do (I-14)", async () => {
    await expect(
      decide(await resolveDesk(X.people.priya.id, H), B, DS.sLapsed.id, {
        actorUserId: X.people.priya.id,
        act: "affirm",
        reasonCode: "DECISION_REVIEWED_NO_CONCERN",
        note: "",
      }),
    ).rejects.toMatchObject({ name: "DecideRefusal" });
    expect(await refused("priya", DS.sLapsed.id, "affirm")).toBe("NEXT_NOT_FOUND");
    expect(await refused("priya", DS.sLapsed.id, "refuse")).toBe("rendered");
    expect(await refused("priya", DS.sLapsed.id, "hold")).toBe("rendered");
  });

  it.each([
    ["affirm", "Affirm the case", "Affirming records your decision with its reason and queues the mediator's affirmation on chain; it cannot be undone.", "Affirm"],
    ["refuse", "Refuse the case", "Refusing records your decision with its reason, queues the mediator's refusal and posts the money's return; it cannot be undone.", "Refuse"],
    ["hold", "Hold the case", "Holding keeps the case for the hours you give; nothing moves on chain, and another mediator sees who has it and until when.", "Hold"],
  ] as const)("the %s page — no crumb for a seat; the heading, the sentence, the record; the form: the act's own reasons, the note, the hours on a hold alone; the button and Cancel", async (act, heading, sentence, button) => {
    const html = await open("priya", DS.sReferred.id, act);
    expect(crumbOf(html), "a seat holder's way in is the menu's").toEqual([]);
    const said = words(html);
    expect(said).toContain(heading);
    expect(said).toContain(sentence);
    // THE RECORD, A CARD TITLED FOR THE CASE (§3.2).
    expect(html).toMatch(/<section aria-label="The case"/);
    expect(said).toEqual(expect.arrayContaining(["settlement", "issuance → Tom T.", "order", "100 tokens · £250.00", "raised", "referral"]));
    const form = formOf(html);
    expect(hidden(form)).toEqual({ slug: H, assetId: B, settlementId: DS.sReferred.id, act });
    // THE REASON: the act's own list, in words — the first option the prompt, disabled, so nothing is chosen by accident.
    expect(optionsOf(form, "reasonCode")).toEqual([
      ["", "reason", true],
      ...ACT_REASONS[act].map((code): [string, string, boolean] => [code, REASON_WORDS[code as keyof typeof REASON_WORDS], false]),
    ]);
    expect(inputOf(form, "note")).toMatchObject({ placeholder: "a note — required when the reason is other" });
    if (act === "hold") {
      // A5: THE HOURS, THEIR DEFAULT AND THEIR CEILING FROM THE PLATFORM — and the hint that says them; the button says Hold.
      expect(inputOf(form, "holdHours")).toMatchObject({ type: "number", min: "1", max: "120", value: "24" });
      expect(words(form)).toContain("hours — 24 unless you change it, at most 120");
    } else {
      expect(inputOf(form, "holdHours")).toBeNull();
      expect(form).not.toContain('name="holdHours"');
    }
    expect([...form.matchAll(/<button\b[^>]*type="submit"[^>]*>([^<]*)<\/button>/g)].map((m) => m[1])).toEqual([button]);
    expect(anchors(form)).toEqual([[caseAt(DS.sReferred.id), "Cancel"]]);
  });

  it("the complete page — no reason, no note: the sentence naming the event (A6), what is owed, the button and Cancel", async () => {
    const html = await open("priya", DS.sAffirmedUnraised.id, "complete");
    const said = words(html);
    expect(said).toContain("Complete the decision");
    expect(said).toContain("Completing records what the decision still owes — its event, the mediator's act, the money's return — and nothing else.");
    expect(said).toContain(`the mediator's affirmation: not yet raised — "complete the decision" raises it`);
    const form = formOf(html);
    expect(hidden(form)).toEqual({ slug: H, assetId: B, settlementId: DS.sAffirmedUnraised.id, act: "complete" });
    expect(form).not.toContain('name="reasonCode"');
    expect(form).not.toContain('name="note"');
    expect([...form.matchAll(/<button\b[^>]*type="submit"[^>]*>([^<]*)<\/button>/g)].map((m) => m[1])).toEqual(["Complete the decision"]);
  });

  it("the form's own terms come back to the act page, which says each — a blank reason, a reason off the act's list, a note owed, the hours out of range; nothing written", async () => {
    const target = DS.sDeadAttempt.id;
    const affirm = await open("priya", target, "affirm");
    expect(await post("priya", affirm, { reasonCode: "", note: "" })).toBe(`${actAt(target, "affirm")}?msg=invalid`);
    expect(status(await open("priya", target, "affirm", { msg: "invalid" }))).toEqual(["the act was not understood — choose a reason and try again"]);
    // A REASON OFF THE ACT'S LIST — refuse's "other", posted from the affirm page (commit 4, a harness fix, declared:
    // commit 1 had it owe a note, and affirm takes no "other" — the reason is refused first).
    expect(await post("priya", affirm, { reasonCode: "DECISION_OTHER", note: "  " })).toBe(`${actAt(target, "affirm")}?msg=reason`);
    expect(status(await open("priya", target, "affirm", { msg: "reason" }))).toEqual(["choose a reason from this act's own list"]);
    // A NOTE OWED: "other" with a blank note, from the refuse page, whose list it is on.
    const refuse = await open("priya", target, "refuse");
    expect(await post("priya", refuse, { reasonCode: "DECISION_OTHER", note: "  " })).toBe(`${actAt(target, "refuse")}?msg=note`);
    expect(status(await open("priya", target, "refuse", { msg: "note" }))).toEqual(["a note is required when the reason is other"]);
    const hold = await open("priya", target, "hold");
    expect(await post("priya", hold, { reasonCode: "HOLD_ESCALATED", note: "", holdHours: "999" })).toBe(`${actAt(target, "hold")}?msg=hours`);
    expect(status(await open("priya", target, "hold", { msg: "hours" }))).toEqual(["a hold lasts between 1 and 120 hours"]);
    // NOTHING WRITTEN: no hold, no decision on the case.
    const { rows } = await owner.query(
      `select (select count(*) from holds where settlement_id = $1)::int as holds, (select count(*) from decisions where settlement_id = $1)::int as decisions`,
      [target],
    );
    expect(rows).toEqual([{ holds: 0, decisions: 0 }]);
  });

  it("success lands on the case page with its key — a hold, an affirm, a refusal; a gate's refusal there too; the case page says each", async () => {
    // A HOLD, through the hold page: one hour.
    const held = DS.sDeadAttempt.id;
    expect(await post("priya", await open("priya", held, "hold"), { reasonCode: "HOLD_AWAITING_DOCUMENTS", note: "asked for the source of funds", holdHours: "1" })).toBe(
      `${caseAt(held)}?msg=held`,
    );
    expect(status(await casePage("priya", held, "held"))).toEqual(["held — a note for people: nothing moves on chain, and a second mediator sees who has it"]);
    // AN AFFIRM, through the affirm page.
    const affirmPage = await open("priya", DS.sReferred.id, "affirm");
    expect(await post("priya", affirmPage, { reasonCode: "DECISION_REVIEWED_NO_CONCERN", note: "checked" })).toBe(`${caseAt(DS.sReferred.id)}?msg=affirmed`);
    expect(status(await casePage("priya", DS.sReferred.id, "affirmed"))).toEqual(["decision recorded: affirmed — the mediator's affirmation is queued"]);
    // A GATE'S REFUSAL, from the page left open: the case is decided now, and the case page says so.
    expect(await post("priya", affirmPage, { reasonCode: "DECISION_REVIEWED_NO_CONCERN", note: "again" })).toBe(`${caseAt(DS.sReferred.id)}?msg=decided`);
    expect(status(await casePage("priya", DS.sReferred.id, "decided"))).toEqual(["decided already"]);
    // A REFUSAL, through the refuse page: the money's return posted beside it.
    expect(
      await post("priya", await open("priya", DS.sRefuseTarget.id, "refuse"), { reasonCode: "DECISION_SOURCE_OF_FUNDS_UNCLEAR", note: "" }),
    ).toBe(`${caseAt(DS.sRefuseTarget.id)}?msg=refused`);
  });

  it("complete, through its page: completed on the case page; the same page posted again finds nothing owed (§0.2) — and the page is gone", async () => {
    const target = DS.sAffirmedUnraised.id;
    const page = await open("priya", target, "complete");
    expect(await post("priya", page, {})).toBe(`${caseAt(target)}?msg=completed-affirmation`);
    expect(status(await casePage("priya", target, "completed-affirmation"))).toEqual(["completed: the mediator's affirmation raised"]);
    // THE STALE PAGE, posted again: nothing is owed — on the case page, which says so.
    expect(await post("priya", page, {})).toBe(`${caseAt(target)}?msg=nothing-owed`);
    expect(status(await casePage("priya", target, "nothing-owed"))).toEqual(["nothing is owed — the decision is complete"]);
    // AND THE PAGE IS GONE: a decided case that owes nothing has no complete page.
    expect(await refused("priya", target, "complete")).toBe("NEXT_NOT_FOUND");
  });

  it("the crumb for a mediator who holds the operator ends at the case — its ancestors, the asset, the case (last in the file: it gives Priya a membership)", async () => {
    await owner.query(`insert into memberships (tenant_id, user_id, role) values ($1, $2, 'admin')`, [X.tenants.halford.id, X.people.priya.id]);
    const html = await open("priya", DS.sLapseAfterHold.id, "hold");
    expect(crumbOf(html)).toEqual([
      [`/o/${H}/entities`, "Legal entities"],
      [`/o/${H}/entities/${X.entities.riverside.id}`, X.entities.riverside.name],
      [`/o/${H}/assets/${B}`, X.assets.b.name],
      [caseAt(DS.sLapseAfterHold.id), "the case"],
    ]);
  });
});
