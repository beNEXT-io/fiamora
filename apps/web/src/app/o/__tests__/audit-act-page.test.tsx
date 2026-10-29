/**
 * SPEC-0005 DESK CHORE 8b — EVERY AUDITOR'S ACT A PAGE OF ITS OWN
 * (`/o/[slug]/assets/[assetId]/exceptions/[key]/[act]`, `…/exceptions/new`,
 * `…/attestations/new`; the brief §3.5, §4.7; the order §0.5–§0.7, §3, §4;
 * addendum 1, §B).
 *
 * Explain, close, reopen, record and attest were forms on the Audit tab; each
 * is a page now, rendered against the C3 world with on-chain ids and read from
 * its markup (RENDERED, NOT MAPPED — rule 15):
 *
 *   THE CLOSED LIST, BEFORE ANYTHING IS READ: an exception's act off
 *   `explain | close | reopen` — or a key that does not decode — is the 404,
 *   and the desk is never asked for (asserted by the reads: `deskAt` is not
 *   called).
 *
 *   THE GATE PER ROUTE: the auditor seat on this asset (`readAudit`'s own
 *   refusal) — a stranger, a mediator, an owner without the seat each the 404;
 *   the asset on chain; then the act's own — the key among the exceptions the
 *   checks raise or the history holds, the act among its status's
 *   (`ACTS_BY_STATUS`, the list the table draws its links from); attest with a
 *   cursor. A FINDING ON ANOTHER ASSET under the same operator is the decoy
 *   (rule 16): a lookup by key alone would reach it, and the page does not.
 *
 *   THE PAGE: the heading, the sentence that says what the act records, the
 *   record as a card (the exception's; the attest page's cursor and checks),
 *   the form — the note required; the subject and the detail; the two dates
 *   with their defaults and the finding — the one button and *Cancel* back to
 *   the Audit tab.
 *
 *   POSTED FROM THE PAGE'S OWN MARKUP — the hidden fields and the inputs'
 *   defaults read back, never supplied here (CLAUDE.md: a test may drive a
 *   form, not supply its parts). Where each answer lands (§0.6): the form's
 *   own terms (`AUDIT_FORM_ANSWERS`) back on the page that was filled, which
 *   says each; every success and every gate's refusal on the Audit tab.
 *
 * FOUR THINGS ARE STOOD IN FOR: the session, `next/navigation`, the cookie
 * store, empty — and, for ONE CALL in one case, the audit's cursor: "no
 * cursor" is a state no test can plant (a cursor is a row no test can delete,
 * `holdCursor`'s (b)), so that case hands the page the real read with its
 * cursor taken off. The desk's own read is watched, not replaced. The rest is
 * real. UNDER THE GATE ONLY: the world plants on-chain ids, and the acts write.
 *
 * COMMITTED RED (desk chore 8b commit 1): the three routes are commit 1's
 * stubs and `actOnAudit` still lands on the tab alone; commit 4 builds the
 * pages and re-homes the answers, and mends one reader here: `fieldOf`
 * decodes an attribute's entities, as a browser reads it.
 *
 * This file's own namespace (rule 27): ids and key bytes `a0d17a8b-…`, slugs
 * `dc8-audit-act-…`, addresses `…@dc8-audit-act.invalid`, chain codes
 * `DC8AA…`, names `DC8 Audit Act …`.
 */
import type { Pool } from "pg";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ownerPool } from "@/db/__tests__/helpers";
import { UNDER_GATE } from "@/test/gate";
import { type HeldCursor, holdCursor } from "@/test/interpreter-cursor";
import { cardOf, recordOf } from "@/test/markup";
import { liveSeat, mediationWorld, plantDeskWorld, plantMediationWorld, sweepDeskWorld } from "@/test/mediation-world";
import { truncate } from "../_components/shared";
import { AUDIT_MESSAGES } from "../_components/words";

const who = vi.hoisted(() => ({ userId: null as string | null, email: "" }));

vi.mock("@/auth", () => ({
  getSession: async () =>
    who.userId === null
      ? null
      : { userId: who.userId, subject: "dc8-audit-act", email: who.email, issuer: "urn:fiamora:test", absoluteExpiry: 0, issuedAt: 0 },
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

// THE DESK'S OWN READ, WATCHED (the order §4): the real one, counted — so "nothing read" is a fact, not a hope.
vi.mock("../_components/offering-desk", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../_components/offering-desk")>();
  return { ...actual, deskAt: vi.fn(actual.deskAt) };
});

// THE AUDIT'S READ, WATCHED: the real one — replaced for one call in one case, its cursor taken off (above).
vi.mock("@/modules/platform", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/modules/platform")>();
  return { ...actual, readAudit: vi.fn(actual.readAudit) };
});

import { deskAt } from "../_components/offering-desk";
import { readAudit, recordFinding, resolveDesk, setExceptionStatus } from "@/modules/platform";
import { actOnAudit } from "../[slug]/assets/[assetId]/actions";
import AssetPage from "../[slug]/assets/[assetId]/page";
import ExceptionActPage from "../[slug]/assets/[assetId]/exceptions/[key]/[act]/page";
import RecordExceptionPage from "../[slug]/assets/[assetId]/exceptions/new/page";
import AttestPage from "../[slug]/assets/[assetId]/attestations/new/page";

const X = mediationWorld(
  { prefix: "a0d17a8b", slug: "dc8-audit-act", domain: "dc8-audit-act.invalid", code: "DC8AA", name: "DC8 Audit Act" },
  Date.now() - 10 * 3_600_000,
);
const S = X.settlements;
const H = X.tenants.halford.slug;
const A = X.assets.a.id;
const D = X.assets.d.id;
const E = X.assets.e.id;
const G = X.assets.g.id;
const CURSOR = 8_000_400n;
/** Two and a half hours back, read as "2 h" — half an hour of slack before a slow run reads "3 h" (the C3 review, nit 11). */
const CURSOR_AT = new Date(Date.now() - 150 * 60_000);
type Person = keyof typeof X.people;

/** THE ADDRESSES — spelled here, the contract, never computed by the paths under test. */
const assetAt = (assetId: string) => `/o/${H}/assets/${assetId}`;
const tabAt = (assetId: string) => `${assetAt(assetId)}?tab=audit`;
const actAt = (assetId: string, key: string, act: string) => `${assetAt(assetId)}/exceptions/${encodeURIComponent(key)}/${act}`;
const recordAt = (assetId: string) => `${assetAt(assetId)}/exceptions/new`;
const attestAt = (assetId: string) => `${assetAt(assetId)}/attestations/new`;
const onTab = (assetId: string, msg: string) => `${assetAt(assetId)}?msg=${msg}&tab=audit`;

/** E's coverage gap — open, raised by the checks — and two of its evidence gaps, explained and closed in `beforeAll`. */
const COVERAGE = `coverage:${S.sE2.id}`;
const EXPLAINED = `evidence:${S.sE1.id}:receiver_claim`;
const CLOSED = `evidence:${S.sE3.id}:mediator_affirmation`;
/** A's one exception, its supply readback — a key with one colon; E's evidence keys have two. */
const A_SUPPLY = "supply:readback-missing";
/** A key D's checks do not raise — its evidence is whole — held by an explanation staged in `beforeAll` (§0.5). */
const HELD = `evidence:${S.sD1.id}:receiver_claim`;

let owner: Pool;
let held: HeldCursor | undefined;
/** A finding recorded on E — the decoy asked under D's address (rule 16). */
let decoyKey = "";

function as(person: Person | null): void {
  who.userId = person === null ? null : X.people[person].id;
  who.email = person === null ? "" : X.people[person].email;
}

const render = async (page: Promise<unknown>) => renderToStaticMarkup((await page) as ReactElement);

/** An exception's act page, as `person` — its key handed ENCODED, as Next 15.5 hands a page its params (the order §10.2). */
async function openAct(person: Person | null, assetId: string, key: string, act: string, query: Record<string, string> = {}, raw = false): Promise<string> {
  as(person);
  const params = { slug: H, assetId, key: raw ? key : encodeURIComponent(key), act };
  return render(ExceptionActPage({ params: Promise.resolve(params), searchParams: Promise.resolve(query) }));
}
async function openRecord(person: Person | null, assetId: string, query: Record<string, string> = {}): Promise<string> {
  as(person);
  return render(RecordExceptionPage({ params: Promise.resolve({ slug: H, assetId }), searchParams: Promise.resolve(query) }));
}
async function openAttest(person: Person | null, assetId: string, query: Record<string, string> = {}): Promise<string> {
  as(person);
  return render(AttestPage({ params: Promise.resolve({ slug: H, assetId }), searchParams: Promise.resolve(query) }));
}
async function openTab(person: Person, assetId: string, query: Record<string, string>): Promise<string> {
  as(person);
  return render(AssetPage({ params: Promise.resolve({ slug: H, assetId }), searchParams: Promise.resolve({ tab: "audit", ...query }) }));
}

/** A page's refusal, read as the one 404 — or what rendered instead. */
async function outcome(page: () => Promise<string>): Promise<string> {
  try {
    await page();
  } catch (cause) {
    return cause instanceof Error ? cause.message : String(cause);
  }
  return "rendered";
}
const R = "rendered";
const N = "NEXT_NOT_FOUND";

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

/**
 * An element's attributes by its name, in any order — React 19 writes `name`
 * after the rest (8a's harness fix) — each value as a browser reads it, its
 * entities decoded (desk chore 8b commit 4, a harness fix: the finding's hint
 * carries quotes).
 */
const fieldOf = (form: string, tag: "input" | "textarea", name: string): Record<string, string> | null => {
  const attrs = [...form.matchAll(new RegExp(`<${tag}\\b([^>]*)>`, "g"))].map((m) => m[1] ?? "").find((a) => a.includes(` name="${name}"`));
  const decoded = (value: string) => value.replaceAll("&quot;", '"').replaceAll("&#x27;", "'").replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");
  return attrs === undefined ? null : Object.fromEntries([...attrs.matchAll(/([a-zA-Z-]+)="([^"]*)"/g)].map((m) => [m[1] ?? "", decoded(m[2] ?? "")]));
};

/** A form's hidden inputs, as a browser carries them. */
const hidden = (form: string): Record<string, string> =>
  Object.fromEntries(
    [...form.matchAll(/<input\b([^>]*)>/g)]
      .map((m) => m[1] ?? "")
      .filter((a) => a.includes('type="hidden"'))
      .map((a) => [a.match(/ name="([^"]*)"/)?.[1] ?? "", (a.match(/ value="([^"]*)"/)?.[1] ?? "").replaceAll("&amp;", "&")]),
  );

/** A select's options: each value, its words, and whether it is disabled. */
const optionsOf = (form: string, name: string): [string, string, boolean][] => {
  const select = form.match(new RegExp(`<select[^>]*name="${name}"[\\s\\S]*?</select>`))?.[0] ?? "";
  return [...select.matchAll(/<option([^>]*)value="([^"]*)"([^>]*)>([^<]*)<\/option>/g)].map((m) => [
    m[2] ?? "",
    (m[4] ?? "").replaceAll("&#x27;", "'"),
    `${m[1]}${m[3]}`.includes("disabled"),
  ]);
};

const buttonsOf = (form: string) => [...form.matchAll(/<button\b[^>]*type="submit"[^>]*>([^<]*)<\/button>/g)].map((m) => m[1]);

/** The answer a page prints for the act's key: its status line's words. */
const status = (html: string) => [...html.matchAll(/<p role="status"[^>]*>([\s\S]*?)<\/p>/g)].map((m) => words(m[1] ?? "").join(" "));

/**
 * Posts an act page's own form as `person`: its hidden fields read back from
 * the markup, the person's choices typed beside them — and returns where the
 * action sent them.
 */
async function post(person: Person, page: string, typed: Record<string, string>): Promise<string> {
  as(person);
  const body = new FormData();
  for (const [name, value] of Object.entries({ ...hidden(formOf(page)), ...typed })) body.set(name, value);
  try {
    await actOnAudit(body);
  } catch (cause) {
    const match = /^NEXT_REDIRECT (.+)$/.exec(cause instanceof Error ? cause.message : String(cause));
    if (match) return match[1] as string;
    throw cause;
  }
  throw new Error("the act returned instead of redirecting");
}

const hex = (bytes: Buffer) => `0x${bytes.toString("hex")}`;
const rowsOn = async (assetId: string) =>
  (
    await owner.query<{ n: number }>(
      `select (select count(*) from exceptions where tenant_id = $1 and asset_id = $2)::int + (select count(*) from attestations where tenant_id = $1 and asset_id = $2)::int as n`,
      [X.tenants.halford.id, assetId],
    )
  ).rows[0]!.n;

describe.runIf(UNDER_GATE)("desk chore 8b — every auditor's act a page of its own: the closed list, the gate per route, the page, the post and where it lands (§3.5) — under the gate only", () => {
  beforeAll(async () => {
    owner = ownerPool();
    await plantMediationWorld(owner, X, { onChainIds: true });
    await plantDeskWorld(owner, X);
    // STAGED AS THE OWNER: Martin owns the operator — issuer and mediator on A, D and E, and auditor of nothing.
    await owner.query(`insert into memberships (tenant_id, user_id, role) values ($1, $2, 'owner')`, [X.tenants.halford.id, X.people.martin.id]);
    held = await holdCursor({ interpreter: { block: CURSOR, at: CURSOR_AT } });
    // E's STATUSES: one gap explained, one closed — each a status whose acts the gate must read.
    const tom = await resolveDesk(X.people.tom.id, H);
    await setExceptionStatus(tom, E, { actorUserId: X.people.tom.id, key: EXPLAINED, status: "explained", note: "the claim landed late" });
    await setExceptionStatus(tom, E, { actorUserId: X.people.tom.id, key: CLOSED, status: "closed", note: "the mediator's leg is on chain" });
    const decoy = await recordFinding(tom, E, { actorUserId: X.people.tom.id, subject: { kind: "asset" }, note: "the decoy: a finding on E" });
    decoyKey = decoy.key;
    // STAGED AS THE OWNER: an explanation on a gap D's evidence does not show — a key the history holds and the checks do not raise.
    const seat = await liveSeat(owner, X, "d", "tom", "auditor");
    await owner.query(
      `insert into exceptions (tenant_id, asset_id, key, kind, settlement_id, status, note, seat_id, user_id)
       values ($1, $2, $3, 'evidence', $4, 'explained', 'the claim landed late', $5, $6)`,
      [X.tenants.halford.id, D, HELD, S.sD1.id, seat, X.people.tom.id],
    );
  });

  beforeEach(() => {
    vi.mocked(deskAt).mockClear();
  });

  afterAll(async () => {
    try {
      await held?.release();
      const left = await sweepDeskWorld(owner, X);
      expect(Object.entries(left).filter(([, n]) => n !== 0), "this file leaves nothing behind, counted by its marks").toEqual([]);
    } finally {
      await owner.end();
    }
  });

  it("the closed list — an act off it, or a key that does not decode, is the 404, decided before the desk is read; the three on it read it", async () => {
    for (const act of ["bless", "Explain", "explain ", "__proto__", "toString", "constructor", "record", "attest", ""]) {
      vi.mocked(deskAt).mockClear();
      expect(await outcome(() => openAct("tom", E, COVERAGE, act)), JSON.stringify(act)).toBe(N);
      expect(vi.mocked(deskAt).mock.calls, `${JSON.stringify(act)}: nothing read`).toHaveLength(0);
    }
    // A MALFORMED ESCAPE IS NO KEY: decoded once, inside a `try` — and nothing read.
    vi.mocked(deskAt).mockClear();
    expect(await outcome(() => openAct("tom", E, "coverage%3A%E0%A4%A", "explain", {}, true))).toBe(N);
    expect(vi.mocked(deskAt).mock.calls).toHaveLength(0);
    // NOBODY: the sign-in page first — with no session there is nobody to refuse.
    expect(await outcome(() => openAct(null, E, COVERAGE, "bless"))).toBe("NEXT_REDIRECT /sign-in");
    expect(await outcome(() => openRecord(null, D))).toBe("NEXT_REDIRECT /sign-in");
    expect(await outcome(() => openAttest(null, D))).toBe("NEXT_REDIRECT /sign-in");
    // THE POSITIVE CONTROL: an act on the list is a page the desk is read for.
    vi.mocked(deskAt).mockClear();
    expect(await outcome(() => openAct("tom", E, COVERAGE, "explain"))).toBe(R);
    expect(vi.mocked(deskAt).mock.calls.length).toBeGreaterThan(0);
  });

  it("the gate per route — the auditor seat on this asset, the asset on chain, the key among the raised and the held, the act among its status's; a stranger, a mediator, an owner without the seat: none", async () => {
    const acts = async (person: Person, assetId: string, key: string) =>
      Object.fromEntries(await Promise.all(["explain", "close", "reopen"].map(async (act) => [act, await outcome(() => openAct(person, assetId, key, act))])));
    // BY STATUS — `ACTS_BY_STATUS`, the list the table draws its links from.
    expect(await acts("tom", E, COVERAGE), "open").toEqual({ explain: R, close: R, reopen: N });
    expect(await acts("tom", E, EXPLAINED), "explained").toEqual({ explain: N, close: R, reopen: R });
    expect(await acts("tom", E, CLOSED), "closed").toEqual({ explain: N, close: N, reopen: R });
    expect(await acts("tom", A, A_SUPPLY), "A's own, one colon").toEqual({ explain: R, close: R, reopen: N });
    // A KEY NOBODY RAISES: well spelled, and nothing on E.
    expect(await acts("tom", E, "coverage:00000000-0000-4000-8000-000000000000")).toEqual({ explain: N, close: N, reopen: N });
    // BY SEAT: a stranger, A's mediator, the owner — none holds the auditor seat on A.
    for (const person of ["ade", "kai", "martin"] as const) {
      expect(await acts(person, A, A_SUPPLY), person).toEqual({ explain: N, close: N, reopen: N });
      expect(await outcome(() => openRecord(person, A)), `${person}: record`).toBe(N);
      expect(await outcome(() => openAttest(person, A)), `${person}: attest`).toBe(N);
    }
    // THE ASSET ON CHAIN: Tom audits G, whose burst never gave it an id — nothing to record or attest.
    expect(await outcome(() => openRecord("tom", G))).toBe(N);
    expect(await outcome(() => openAttest("tom", G))).toBe(N);
    expect(await outcome(() => openRecord("tom", D))).toBe(R);
    expect(await outcome(() => openAttest("tom", D))).toBe(R);
  });

  it("the decoy (rule 16) — a finding on E, asked under D's address by an auditor of both: the 404; a lookup by key alone would reach it, and under E it opens", async () => {
    // THE DECOY WINS A GUESS: the one row its key names in the tenant is E's.
    const { rows } = await owner.query<{ asset_id: string }>(`select asset_id from exceptions where tenant_id = $1 and key = $2`, [X.tenants.halford.id, decoyKey]);
    expect(rows.map((row) => row.asset_id)).toEqual([E]);
    expect(await outcome(() => openAct("tom", E, decoyKey, "explain"))).toBe(R);
    expect(await outcome(() => openAct("tom", D, decoyKey, "explain"))).toBe(N);
    expect(await outcome(() => openAct("tom", D, decoyKey, "close"))).toBe(N);
  });

  it("a key the checks no longer raise, held by its rows — its pages by the newest row's status (§0.5; addendum 1, §B); its record says it is no longer raised", async () => {
    const acts = Object.fromEntries(await Promise.all(["explain", "close", "reopen"].map(async (act) => [act, await outcome(() => openAct("tom", D, HELD, act))])));
    expect(acts, "explained: close and reopen").toEqual({ explain: N, close: R, reopen: R });
    const rows = recordOf(cardOf(await openAct("tom", D, HELD, "close"), "The exception"));
    expect(rows.slice(0, 4)).toEqual([
      ["kind", ["evidence"]],
      ["subject", [`40 tokens · ${truncate(S.sD1.ref)}`]],
      ["detail", ["no longer raised by the checks"]],
      ["status", ["explained"]],
    ]);
    expect(rows[4]?.[1][0]).toMatch(/^explained by Tom T\. \(auditor\) · \d+ [A-Z][a-z]{2} \d{4}, \d{2}:\d{2} UTC — "the claim landed late"$/);
    // HELD ON D ALONE: the same key under E's address is nothing there.
    expect(await outcome(() => openAct("tom", E, HELD, "close"))).toBe(N);
  });

  it("no cursor, no block to attest at — the attest page is the 404 (the Attestations card says why); the record page stands", async () => {
    const actual = await vi.importActual<typeof import("@/modules/platform")>("@/modules/platform");
    const withoutCursor: typeof actual.readAudit = async (...args) => {
      const view = await actual.readAudit(...args);
      return view.tokenised ? { ...view, cursor: null } : view;
    };
    vi.mocked(readAudit).mockImplementationOnce(withoutCursor);
    expect(await outcome(() => openAttest("tom", D))).toBe(N);
    vi.mocked(readAudit).mockImplementationOnce(withoutCursor);
    expect(await outcome(() => openRecord("tom", D))).toBe(R);
  });

  it.each([
    ["explain", "Explain an exception", "Explaining records why this exception stands, in your note; it stays on the list until it is closed, and every change keeps who, when and why.", "Explain"],
    ["close", "Close an exception", "Closing records that this exception needs nothing more, in your note; it can be reopened, and every change keeps who, when and why.", "Close"],
  ] as const)("the %s page — no crumb for a seat; the heading, the sentence; the exception's record as a card; the note required; the button and Cancel to the Audit tab", async (act, heading, sentence, button) => {
    const html = await openAct("tom", E, COVERAGE, act);
    expect(crumbOf(html), "a seat holder's way in is the menu's").toEqual([]);
    const said = words(html);
    expect(said).toContain(heading);
    expect(said).toContain(sentence);
    expect(recordOf(cardOf(html, "The exception"))).toEqual([
      ["kind", ["coverage"]],
      ["subject", [`15 tokens · ${truncate(S.sE2.ref)}`]],
      ["block", ["8,000,400"]],
      ["detail", ["settled without a recorded decision"]],
      ["status", ["open"]],
      ["last", ["nobody yet — raised by the checks"]],
    ]);
    const form = formOf(html);
    expect(hidden(form)).toEqual({ slug: H, assetId: E, act, key: COVERAGE });
    expect(fieldOf(form, "input", "note")).toMatchObject({ placeholder: "a note — required", required: "" });
    expect(form).not.toContain('name="reasonCode"');
    expect(buttonsOf(form)).toEqual([button]);
    expect(anchors(form)).toEqual([[tabAt(E), "Cancel"]]);
  });

  it("the reopen page — a closed gap's record: who closed it, when, and why", async () => {
    const html = await openAct("tom", E, CLOSED, "reopen");
    expect(words(html)).toContain("Reopen an exception");
    const rows = recordOf(cardOf(html, "The exception"));
    expect(rows.find(([key]) => key === "status")).toEqual(["status", ["closed"]]);
    expect(rows.find(([key]) => key === "last")?.[1][0]).toMatch(
      new RegExp(`^closed by Tom T\\. \\(auditor\\) · \\d+ [A-Z][a-z]{2} \\d{4}, \\d{2}:\\d{2} UTC — "the mediator's leg is on chain"$`),
    );
    expect(buttonsOf(formOf(html))).toEqual(["Reopen"]);
  });

  it("the record page — the subjects as the tab's form offered them (ruling 12): D's settlements, its holders today by name and key, the asset; the detail required; Record and Cancel", async () => {
    const html = await openRecord("tom", D);
    const said = words(html);
    expect(said).toContain("Record an exception");
    expect(said).toContain("A finding of yours, on a settlement, a holder or the asset; it stands until you close it, and every change keeps who, when and why.");
    const form = formOf(html);
    expect(hidden(form)).toEqual({ slug: H, assetId: D, act: "record" });
    expect(optionsOf(form, "subject")).toEqual([
      ["", "subject", true],
      [`settlement:${S.sD1.id}`, `${truncate(S.sD1.ref)} · ${S.sD1.id.slice(0, 8)}`, false],
      [`settlement:${S.sD2.id}`, `${truncate(S.sD2.ref)} · ${S.sD2.id.slice(0, 8)}`, false],
      [`holder:${hex(X.keys.tom)}`, `Tom T. · ${truncate(hex(X.keys.tom))}`, false],
      [`holder:${hex(X.keys.stranger)}`, `a holder known only by key ${truncate(hex(X.keys.stranger))}`, false],
      ["asset", "the asset", false],
    ]);
    // A KEY HOLDING NOTHING TODAY IS NOT OFFERED: Riverside holds F, not D.
    expect(form).not.toContain(`value="holder:${hex(X.keys.riverside)}"`);
    expect(fieldOf(form, "input", "note")).toMatchObject({ placeholder: "a detail in your words", required: "" });
    expect(buttonsOf(form)).toEqual(["Record"]);
    expect(anchors(form)).toEqual([[tabAt(D), "Cancel"]]);
  });

  it("the attest page — the cursor it attests at and the four checks' results as a card; from and to as date inputs with their defaults (§0.7); the finding required; Attest and Cancel", async () => {
    const html = await openAttest("tom", D);
    const said = words(html);
    expect(said).toContain("Attest");
    expect(said).toContain(
      "Attesting freezes the cap table and the four checks at the cursor, with the exceptions in scope and your finding, as a document with its sum; it cannot be changed, only followed by another.",
    );
    expect(recordOf(cardOf(html, "The checks"))).toEqual([
      ["cursor", ["at block 8,000,400 — the projection's cursor, 2 h ago"]],
      ["cap table", ["at block 8,000,400 — the cursor"]],
      ["supply", ["the four agree"]],
      ["coverage", ["2 of 2 carry their decision"]],
      ["evidence", ["nothing missing"]],
    ]);
    const form = formOf(html);
    expect(hidden(form)).toEqual({ slug: H, assetId: D, act: "attest" });
    const today = new Date().toISOString().slice(0, 10);
    const from = fieldOf(form, "input", "periodFrom");
    expect(from).toMatchObject({ type: "date", required: "" });
    expect(from?.value).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect((from?.value ?? "") <= today, "the period begins on or before today").toBe(true);
    expect(fieldOf(form, "input", "periodTo")).toMatchObject({ type: "date", required: "", value: today });
    expect(fieldOf(form, "textarea", "finding")).toMatchObject({ placeholder: 'a finding — "no findings" is one', required: "" });
    expect(buttonsOf(form)).toEqual(["Attest"]);
    expect(anchors(form)).toEqual([[tabAt(D), "Cancel"]]);
  });

  it("the form's own terms come back to the page that was filled, which says each — a blank note, a subject off the list or not a holder, a period out of order, a finding missing; nothing written", async () => {
    const before = await rowsOn(D);
    const explain = await openAct("tom", A, A_SUPPLY, "explain");
    expect(await post("tom", explain, { note: "   " })).toBe(`${actAt(A, A_SUPPLY, "explain")}?msg=invalid`);
    expect(status(await openAct("tom", A, A_SUPPLY, "explain", { msg: "invalid" }))).toEqual([AUDIT_MESSAGES.invalid]);

    const record = await openRecord("tom", D);
    expect(await post("tom", record, { subject: `holder:${hex(X.keys.riverside)}`, note: "x" })).toBe(`${recordAt(D)}?msg=not-a-holder`);
    expect(status(await openRecord("tom", D, { msg: "not-a-holder" }))).toEqual([AUDIT_MESSAGES["not-a-holder"]]);
    expect(await post("tom", record, { subject: `settlement:${S.sB1.id}`, note: "x" })).toBe(`${recordAt(D)}?msg=not-this-asset`);
    expect(await post("tom", record, { subject: "asset", note: "  " })).toBe(`${recordAt(D)}?msg=invalid`);

    const attest = await openAttest("tom", D);
    const today = new Date().toISOString().slice(0, 10);
    expect(await post("tom", attest, { periodFrom: today, periodTo: "2026-01-01", finding: "x" })).toBe(`${attestAt(D)}?msg=period`);
    expect(status(await openAttest("tom", D, { msg: "period" }))).toEqual([AUDIT_MESSAGES.period]);
    const defaults = { periodFrom: fieldOf(formOf(attest), "input", "periodFrom")!.value!, periodTo: fieldOf(formOf(attest), "input", "periodTo")!.value! };
    expect(await post("tom", attest, { ...defaults, finding: "   " })).toBe(`${attestAt(D)}?msg=finding-required`);
    expect(status(await openAttest("tom", D, { msg: "finding-required" }))).toEqual([AUDIT_MESSAGES["finding-required"]]);

    // A KEY THE TAB ANSWERS IS NOT THE PAGE'S: ignored here as any unknown key is.
    expect(status(await openRecord("tom", D, { msg: "recorded" }))).toEqual([]);
    expect(status(await openAttest("tom", D, { msg: "__proto__" }))).toEqual([]);
    expect(await rowsOn(D), "nothing written").toBe(before);
  });

  it("success and the gates' refusals land on the Audit tab, which says each — explain through its page, then the same page again: already; record; attest with the page's own defaults", async () => {
    const explain = await openAct("tom", E, COVERAGE, "explain");
    expect(await post("tom", explain, { note: "the decision row was lost; the operator recovered it" })).toBe(onTab(E, "explained"));
    expect(status(await openTab("tom", E, { msg: "explained" }))).toEqual([AUDIT_MESSAGES.explained]);
    // THE STALE PAGE, posted again: already explained — a gate's refusal, on the tab; and the explain page is gone.
    expect(await post("tom", explain, { note: "again" })).toBe(onTab(E, "already"));
    expect(status(await openTab("tom", E, { msg: "already" }))).toEqual([AUDIT_MESSAGES.already]);
    expect(await outcome(() => openAct("tom", E, COVERAGE, "explain"))).toBe(N);
    expect(await outcome(() => openAct("tom", E, COVERAGE, "close"))).toBe(R);

    const record = await openRecord("tom", D);
    expect(await post("tom", record, { subject: "asset", note: "a finding through its page" })).toBe(onTab(D, "recorded"));

    const attest = await openAttest("tom", D);
    const form = formOf(attest);
    const to = await post("tom", attest, {
      periodFrom: fieldOf(form, "input", "periodFrom")!.value!,
      periodTo: fieldOf(form, "input", "periodTo")!.value!,
      finding: "no findings",
    });
    const id = to.match(/&attestation=([0-9a-f-]{36})$/)?.[1];
    expect(to).toBe(`${onTab(D, "attested")}&attestation=${id}`);
    expect(status(await openTab("tom", D, { msg: "attested", attestation: id! }))).toEqual(["attested at block 8,000,400 — a new attestation never edits an old one"]);
  });
});
