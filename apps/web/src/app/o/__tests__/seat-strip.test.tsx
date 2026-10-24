/**
 * SPEC-0005 W3 — THE SEAT STRIP, RENDERED AND POSTED: (d) invite, (f) withdraw
 * and revoke, from the asset page (the order §2, §4.6–4.7; addendum 1,
 * rulings 12, 14, 15).
 *
 *   READ: for the owner or an admin, each live seat with its revoke form —
 *   who, the role, who granted it and when, *on acceptance* where an
 *   invitation became it — and the invite form; for anyone who can open the
 *   page, the asset's invitations oldest first in their four states (pending
 *   and expired with *withdraw* for the owner or an admin; accepted, naming
 *   the person; withdrawn, with who, when and why) and its revoked seats as
 *   history. Nothing is hidden; only the acts are the owner's.
 *
 *   POSTED: one module-level action, `actOnSeats`, unbound (Framework traps),
 *   each form's own hidden fields read back from its markup — never supplied
 *   here (CLAUDE.md: a test may drive a form, not supply its parts). The
 *   operator is proven from the form's slug by `ownerOrAdminDesk`
 *   (`operatorFrom`), the asset read under that desk, the act in `platform`;
 *   a refusal comes back as its `?msg=` sentence on the asset page, never a
 *   500. A person with standing who forges a post — Tom — lands on the page
 *   with the one sentence; a stranger lands on the same address, where the
 *   page refuses him; an asset of another operator is nothing there.
 *
 *   THE LINK, SHOWN ONCE (ruling 15): the invite sets the link cookie naming
 *   the invitation; the asset page shows a MASK — *the link, for ⟨address⟩ —
 *   shown once* — and a plain anchor to `/o/seat-link`, the route that
 *   answers once (`seat-routes.test.ts`). The token is in no markup here, and
 *   the mask is on that asset's page under that operator only: another asset,
 *   another operator, a seat holder's view — nothing.
 *
 * THREE THINGS ARE STOOD IN FOR: the session, `next/navigation` (whose
 * `redirect()` and `notFound()` throw), and the cookie store — a jar the
 * action writes and the page reads, as a browser would carry it. The action
 * module's new export is reached by a runtime lookup; `@/modules/platform`
 * and the database are the real ones.
 *
 * Rows the acts write are swept by this file's marks — every address under
 * its domain, every row under its tenants (rule 10: broader than the delete).
 *
 * This file's own namespace (rule 27): ids `5ea75e1f-…`, slugs `w3-strip-…`,
 * addresses `…@w3-strip.invalid`, names `W3 Strip …`.
 */
import type { Pool } from "pg";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ownerPool } from "@/db/__tests__/helpers";
import { SEAT_ACCEPTED_NOTE } from "@/modules/platform";
import { ASSET_WORDS, SEAT_WORDS } from "../_components/words";

const who = vi.hoisted(() => ({ userId: null as string | null, email: "", jar: new Map<string, string>() }));

vi.mock("@/auth", () => ({
  getSession: async () =>
    who.userId === null
      ? null
      : { userId: who.userId, subject: "w3-strip", email: who.email, issuer: "urn:fiamora:test", absoluteExpiry: 0, issuedAt: 0 },
}));

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  redirect: (to: string) => {
    throw new Error(`NEXT_REDIRECT ${to}`);
  },
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      const value = who.jar.get(name.replace(/^__Host-/, ""));
      return value === undefined ? undefined : { name, value };
    },
    set: (name: string, value: string) => {
      who.jar.set(name.replace(/^__Host-/, ""), value);
    },
    delete: (name: string) => {
      who.jar.delete(name.replace(/^__Host-/, ""));
    },
  }),
}));

import AssetPage from "../[slug]/assets/[assetId]/page";
import * as assetActions from "../[slug]/assets/[assetId]/actions";

/** The strip's one action (W3 §4.6), by name: commit 3 declares it beside `actOnCase` and `actOnAudit`. */
const actOnSeats = async (body: FormData): Promise<void> => {
  const action = (assetActions as Record<string, unknown>).actOnSeats;
  if (typeof action !== "function") throw new Error("W3: actOnSeats is not declared");
  await (action as (body: FormData) => Promise<void>)(body);
};

const id = (group: string, n: string) => `5ea75e1f-${group}-4000-8000-0000000000${n}`;
const TENANT = { halford: id("0001", "01"), abc: id("0001", "02") };
const SLUG = { halford: "w3-strip-halford", abc: "w3-strip-abc" };
const PERSON = {
  martin: id("0002", "01"),
  rae: id("0002", "02"),
  tom: id("0002", "03"),
  priya: id("0002", "04"),
  nina: id("0002", "05"),
  sam: id("0002", "06"),
  vic: id("0002", "07"),
  ade: id("0002", "08"),
  stranger: id("0002", "09"),
} as const;
type Person = keyof typeof PERSON;
const DISPLAY: Record<Person, string | null> = {
  martin: "Martin H.", rae: "Rae R.", tom: "Tom R.", priya: "Priya S.", nina: "Nina N.", sam: "Sam S.", vic: "Vic V.", ade: "Ade O.", stranger: null,
};
const EMAIL = Object.fromEntries(Object.keys(PERSON).map((name) => [name, `${name}@w3-strip.invalid`])) as Record<Person, string>;
const ENTITY = { halford: id("0003", "01"), abc: id("0003", "02") };
const ASSET = { a: id("0004", "0a"), b: id("0004", "0b"), c: id("0004", "0c") };
const ASSET_NAME = { a: "W3 Strip Walkthrough Ordinaries", b: "W3 Strip Riverside Loan Notes", c: "W3 Strip Cinecity Fund units" };
const SEAT = {
  tomA: id("0005", "01"),
  vicA: id("0005", "02"),
  priyaMediatorB: id("0005", "03"),
  priyaAuditorB: id("0005", "04"),
  ninaB: id("0005", "05"),
  samB: id("0005", "06"),
  adeC: id("0005", "07"),
};
const INVITATION = { accepted: id("0006", "01"), withdrawn: id("0006", "02"), expired: id("0006", "03"), pending: id("0006", "04"), toWithdraw: id("0006", "05") };
const T0 = Date.parse("2026-10-12T09:00:00.000Z");
const at = (hours: number) => new Date(T0 + hours * 3_600_000);
/** `2026-10-12 09:00` — the desk's stamp. */
const stamp = (d: Date) => d.toISOString().slice(0, 16).replace("T", " ");
const page = (slug: string, assetId: string) => `/o/${slug}/assets/${assetId}`;

let owner: Pool;

function as(person: Person | null): void {
  who.userId = person === null ? null : PERSON[person];
  who.email = person === null ? "" : EMAIL[person];
}

async function open(person: Person, slug: string, assetId: string, query: Record<string, string> = {}): Promise<string> {
  as(person);
  return renderToStaticMarkup(
    (await AssetPage({ params: Promise.resolve({ slug, assetId }), searchParams: Promise.resolve(query) })) as ReactElement,
  );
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

/** The strip's lines: after the live line, before the tabs. */
function strip(html: string): string[] {
  const said = words(html);
  const from = said.findIndex((line) => line.startsWith(`${ASSET_WORDS.seatsOnAsset}:`));
  // THE FIRST TAB'S WORD — Overview since desk chore 4 retired Issue.
  const to = said.findIndex((line, i) => i > from && line.startsWith(ASSET_WORDS.tabs.overview));
  expect(from, "the live line").toBeGreaterThan(-1);
  return said.slice(from + 1, to);
}

/** Every form on the page, as markup. */
const forms = (html: string) =>
  html
    .split("<form")
    .slice(1)
    .map((rest) => rest.slice(0, rest.indexOf("</form>")));

/** A form's hidden inputs, as a browser carries them. */
const hidden = (form: string): Record<string, string> =>
  Object.fromEntries([...form.matchAll(/<input[^>]*type="hidden"[^>]*name="([^"]+)"[^>]*value="([^"]*)"/g)].map((m) => [m[1] ?? "", m[2] ?? ""]));

/** The one form whose hidden fields include `match` — found in the markup the reader was given. */
function formWith(html: string, match: Record<string, string>): Record<string, string> {
  const found = forms(html).map(hidden).filter((fields) => Object.entries(match).every(([k, v]) => fields[k] === v));
  expect(found, `one form carrying ${JSON.stringify(match)}`).toHaveLength(1);
  return found[0]!;
}

/** Posts `carried` and `typed` as `person`, and returns where the action sent them. */
async function post(person: Person | null, carried: Record<string, string>, typed: Record<string, string>): Promise<string> {
  as(person);
  const body = new FormData();
  for (const [name, value] of Object.entries({ ...carried, ...typed })) body.set(name, value);
  try {
    await actOnSeats(body);
  } catch (cause) {
    const match = /^NEXT_REDIRECT (.+)$/.exec(cause instanceof Error ? cause.message : String(cause));
    if (match) return match[1] as string;
    throw cause;
  }
  throw new Error("the action returned instead of redirecting");
}

async function invitationsFor(email: string) {
  const { rows } = await owner.query(`select id, asset_id, role, state from seat_invitations where email = $1 order by invited_at, id`, [email]);
  return rows as { id: string; asset_id: string; role: string; state: string }[];
}

async function sweep(): Promise<void> {
  const tenants = Object.values(TENANT);
  for (const table of ["events", "seat_invitations", "seats", "assets", "legal_entities", "memberships"]) {
    const { rows } = await owner.query<{ present: boolean }>(`select to_regclass($1) is not null as present`, [`public.${table}`]);
    if (!rows[0]?.present) continue;
    await owner.query(`delete from ${table} where tenant_id = any($1::uuid[])`, [tenants]);
  }
  await owner.query(`delete from tenants where id = any($1::uuid[])`, [tenants]);
  await owner.query(`delete from users where id = any($1::uuid[]) or email like '%@w3-strip.invalid'`, [Object.values(PERSON)]);
}

describe("W3 (d), (f) — the seat strip on the asset page: read, and its three acts posted", () => {
  beforeAll(async () => {
    owner = ownerPool();
    await sweep();
    await owner.query(`insert into tenants (id, name, slug) values ($1, 'W3 Strip Halford Demo Ltd', $2), ($3, 'W3 Strip ABC Fintech Ltd', $4)`, [
      TENANT.halford, SLUG.halford, TENANT.abc, SLUG.abc,
    ]);
    for (const [name, userId] of Object.entries(PERSON) as [Person, string][]) {
      await owner.query(`insert into users (id, email, display_name) values ($1, $2, $3)`, [userId, EMAIL[name], DISPLAY[name]]);
    }
    await owner.query(`insert into memberships (tenant_id, user_id, role) values ($1, $2, 'owner'), ($1, $3, 'admin'), ($4, $5, 'owner')`, [
      TENANT.halford, PERSON.martin, PERSON.rae, TENANT.abc, PERSON.ade,
    ]);
    await owner.query(
      `insert into legal_entities (id, tenant_id, legal_name, entity_kind, jurisdiction, registration_ref)
       values ($1, $2, 'W3 Strip Issuer Ltd', 'company', 'GB', 'W3ST0001'), ($3, $4, 'W3 Strip Fund LP', 'fund', 'GB', 'W3ST0002')`,
      [ENTITY.halford, TENANT.halford, ENTITY.abc, TENANT.abc],
    );
    await owner.query(
      `insert into assets (id, tenant_id, legal_entity_id, name, instrument_type, total_supply)
       values ($1, $2, $3, $4, 'equity_share', 5000), ($5, $2, $3, $6, 'bond_note', 1000), ($7, $8, $9, $10, 'fund_unit', 100000)`,
      [ASSET.a, TENANT.halford, ENTITY.halford, ASSET_NAME.a, ASSET.b, ASSET_NAME.b, ASSET.c, TENANT.abc, ENTITY.abc, ASSET_NAME.c],
    );
    // THE SEATS. B's live three are granted oldest first; Nina's came from an invitation; Sam's was revoked with a reason.
    for (const [seatId, tenantId, assetId, userId, role, by, hours, note] of [
      [SEAT.tomA, TENANT.halford, ASSET.a, PERSON.tom, "auditor", PERSON.martin, 1, null],
      [SEAT.vicA, TENANT.halford, ASSET.a, PERSON.vic, "auditor", PERSON.martin, 1.5, null],
      [SEAT.priyaMediatorB, TENANT.halford, ASSET.b, PERSON.priya, "mediator", PERSON.martin, 2, null],
      [SEAT.priyaAuditorB, TENANT.halford, ASSET.b, PERSON.priya, "auditor", PERSON.martin, 3, null],
      [SEAT.ninaB, TENANT.halford, ASSET.b, PERSON.nina, "auditor", PERSON.martin, 4, `${SEAT_ACCEPTED_NOTE} ${INVITATION.accepted}`],
      [SEAT.adeC, TENANT.abc, ASSET.c, PERSON.ade, "issuer", PERSON.ade, 1, null],
    ] as const) {
      await owner.query(
        `insert into seats (id, tenant_id, asset_id, user_id, role, granted_by, granted_at, note) values ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [seatId, tenantId, assetId, userId, role, by, at(hours), note],
      );
    }
    await owner.query(
      `insert into seats (id, tenant_id, asset_id, user_id, role, granted_by, granted_at, revoked_at, revoked_by, note)
       values ($1, $2, $3, $4, 'auditor', $5, $6, $7, $5, 'engagement ended')`,
      [SEAT.samB, TENANT.halford, ASSET.b, PERSON.sam, PERSON.martin, at(0.5), at(6)],
    );
    // B'S INVITATIONS, in their four states, and A's one to withdraw.
    for (const [invId, assetId, email, role, state, by, hours, expires] of [
      [INVITATION.accepted, ASSET.b, EMAIL.nina, "auditor", "accepted", PERSON.martin, 3.5, "7 days"],
      [INVITATION.withdrawn, ASSET.b, "quin@w3-strip.invalid", "mediator", "withdrawn", PERSON.martin, 4.5, "7 days"],
      [INVITATION.expired, ASSET.b, "pat@w3-strip.invalid", "issuer", "pending", PERSON.rae, 5.5, "-1 hour"],
      [INVITATION.pending, ASSET.b, "oli@w3-strip.invalid", "auditor", "pending", PERSON.martin, 6.5, "7 days"],
      [INVITATION.toWithdraw, ASSET.a, "wd@w3-strip.invalid", "mediator", "pending", PERSON.martin, 7, "7 days"],
    ] as const) {
      await owner.query(
        `insert into seat_invitations (id, tenant_id, asset_id, role, email, token_hash, expires_at, state, invited_by, invited_at,
                                       accepted_at, accepted_by, seat_id, withdrawn_by, withdrawn_at, withdrawn_reason)
         values ($1, $2, $3, $4, $5, $6, now() + $7::interval, $8, $9, $10, $11, $12, $13, $14, $15, $16)`,
        [
          invId, TENANT.halford, assetId, role, email, invId.slice(-2).repeat(32), expires, state, by, at(hours),
          state === "accepted" ? at(4) : null, state === "accepted" ? PERSON.nina : null, state === "accepted" ? SEAT.ninaB : null,
          state === "withdrawn" ? PERSON.rae : null, state === "withdrawn" ? at(5) : null, state === "withdrawn" ? "sent to the wrong address" : null,
        ],
      );
    }
  });

  afterAll(async () => {
    try {
      await sweep();
      const { rows } = await owner.query(
        `select (select count(*) from tenants where slug like 'w3-strip-%' or id::text like '5ea75e1f-%')::int as tenants,
                (select count(*) from users where email like '%@w3-strip.invalid' or id::text like '5ea75e1f-%')::int as users,
                (select count(*) from seat_invitations where email like '%@w3-strip.invalid')::int as invitations`,
      );
      expect(rows, "this file leaves nothing behind").toEqual([{ tenants: 0, users: 0, invitations: 0 }]);
    } finally {
      who.jar.clear();
      await owner.end();
    }
  });

  /** B's invitations and history, as anyone who opens B reads them — the owner's acts aside. */
  const B_RECORD = (withdraw: boolean) => [
    SEAT_WORDS.invitations,
    `${EMAIL.nina} · auditor · ${SEAT_WORDS.acceptedBy} Nina N. · ${stamp(at(4))} UTC`,
    `quin@w3-strip.invalid · mediator · ${SEAT_WORDS.withdrawnBy} Rae R. · ${stamp(at(5))} UTC — "sent to the wrong address"`,
    `pat@w3-strip.invalid · issuer · ${SEAT_WORDS.expired} · ${SEAT_WORDS.invitedBy} Rae R. · ${stamp(at(5.5))} UTC`,
    ...(withdraw ? [SEAT_WORDS.reason, SEAT_WORDS.withdraw] : []),
    `oli@w3-strip.invalid · auditor · ${SEAT_WORDS.pending} · ${SEAT_WORDS.invitedBy} Martin H. · ${stamp(at(6.5))} UTC · ${SEAT_WORDS.expiresIn} 7 days`,
    ...(withdraw ? [SEAT_WORDS.reason, SEAT_WORDS.withdraw] : []),
    SEAT_WORDS.revoked,
    `Sam S. · auditor · ${SEAT_WORDS.revokedBy} Martin H. · ${stamp(at(6))} UTC — "engagement ended"`,
  ];

  it("(d)(f) the owner reads the strip — each live seat with revoke, the invite form, the invitations in their four states with withdraw where pending, the revoked seats as history", async () => {
    const html = await open("martin", SLUG.halford, ASSET.b);
    expect(words(html)).toContain(`${ASSET_WORDS.seatsOnAsset}: Priya S. · mediator, auditor · Nina N. · auditor`);
    expect(strip(html)).toEqual([
      `Priya S. · mediator · ${SEAT_WORDS.grantedBy} Martin H. · ${stamp(at(2))} UTC`, SEAT_WORDS.reason, SEAT_WORDS.revoke,
      `Priya S. · auditor · ${SEAT_WORDS.grantedBy} Martin H. · ${stamp(at(3))} UTC`, SEAT_WORDS.reason, SEAT_WORDS.revoke,
      `Nina N. · auditor · ${SEAT_WORDS.grantedBy} Martin H. ${SEAT_WORDS.onAcceptance} · ${stamp(at(4))} UTC`, SEAT_WORDS.reason, SEAT_WORDS.revoke,
      SEAT_WORDS.inviteTitle, SEAT_WORDS.address, SEAT_WORDS.role, "issuer", "mediator", "auditor", SEAT_WORDS.invite,
      ...B_RECORD(true),
    ]);
    // The token's hash and the invitations' ids are no reader's business — but each act's form carries its own id.
    expect(html).not.toContain(INVITATION.pending.slice(-2).repeat(32));
    // AN ADMIN reads the owner's strip.
    expect(strip(await open("rae", SLUG.halford, ASSET.b))).toEqual(strip(html));
  });

  it("(d)(f) a seat holder reads the invitations and the history, and is offered no act", async () => {
    const html = await open("priya", SLUG.halford, ASSET.b);
    expect(strip(html)).toEqual(B_RECORD(false));
    expect(forms(html).filter((form) => hidden(form).act !== undefined), "a seat act offered to a seat holder").toEqual([]);
  });

  it("(d) invite, posted from the owner's own form: the invitation written, the link cookie naming it, and the page shows the MASK once — never the token — on that asset of that operator only", async () => {
    const carried = formWith(await open("martin", SLUG.halford, ASSET.a), { act: "invite" });
    expect(carried).toEqual({ slug: SLUG.halford, assetId: ASSET.a, act: "invite" });
    who.jar.clear();
    const landed = await post("martin", carried, { email: "New@W3-Strip.invalid", role: "auditor" });
    expect(landed).toBe(page(SLUG.halford, ASSET.a));
    const [minted] = await invitationsFor("new@w3-strip.invalid");
    expect(minted).toMatchObject({ asset_id: ASSET.a, role: "auditor", state: "pending" });
    const cookie = who.jar.get("fiamora_seat_link") ?? "";
    expect(cookie).toMatch(new RegExp(`^${minted!.id}:[A-Za-z0-9_-]{43}$`));
    const token = cookie.split(":")[1]!;

    const shown = await open("martin", SLUG.halford, ASSET.a);
    expect(words(shown)).toContain(`${SEAT_WORDS.linkFor} new@w3-strip.invalid — ${SEAT_WORDS.shownOnce}`);
    expect(anchors(shown)).toContainEqual(["/o/seat-link", SEAT_WORDS.showLink]);
    expect(shown).not.toContain(token);

    // THE SAME BROWSER ON ANOTHER ASSET, ANOTHER OPERATOR, AND A SEAT HOLDER'S VIEW: no mask.
    for (const [person, slug, assetId] of [
      ["martin", SLUG.halford, ASSET.b],
      ["ade", SLUG.abc, ASSET.c],
      ["vic", SLUG.halford, ASSET.a],
    ] as const) {
      const elsewhere = await open(person, slug, assetId);
      expect(elsewhere, `${person} on ${assetId}`).not.toContain(SEAT_WORDS.linkFor);
      expect(elsewhere, `${person} on ${assetId}`).not.toContain("/o/seat-link");
      expect(elsewhere, `${person} on ${assetId}`).not.toContain(token);
    }
    who.jar.clear();
  });

  it("(d) answers a refused invite with its sentence on the asset page — already pending, a seat already held, a form not understood — and writes nothing", async () => {
    const carried = formWith(await open("martin", SLUG.halford, ASSET.b), { act: "invite" });
    for (const [typed, key] of [
      [{ email: "oli@w3-strip.invalid", role: "auditor" }, "seat_pending"],
      [{ email: EMAIL.priya, role: "mediator" }, "seat_held"],
      [{ email: "not an address", role: "auditor" }, "seat_invalid"],
      [{ email: "role@w3-strip.invalid", role: "owner" }, "seat_invalid"],
    ] as const) {
      expect(await post("martin", carried, typed), key).toBe(`${page(SLUG.halford, ASSET.b)}?msg=${key}`);
      expect(words(await open("martin", SLUG.halford, ASSET.b, { msg: key })), key).toContain(SEAT_WORDS[key]);
    }
    expect(await invitationsFor("oli@w3-strip.invalid")).toHaveLength(1);
    expect(await invitationsFor("role@w3-strip.invalid")).toEqual([]);
  });

  it("(d) refuses a forged post: Tom, with standing, back to the page with the one sentence; a stranger to the same address, which refuses him; another operator's asset under the owner's slug, nothing there — nothing written", async () => {
    const carried = formWith(await open("martin", SLUG.halford, ASSET.b), { act: "invite" });
    const typed = { email: "forged@w3-strip.invalid", role: "auditor" };
    expect(await post("tom", carried, typed)).toBe(`${page(SLUG.halford, ASSET.b)}?msg=seat_owner_only`);
    expect(words(await open("tom", SLUG.halford, ASSET.a, { msg: "seat_owner_only" }))).toContain(SEAT_WORDS.seat_owner_only);
    expect(await post("stranger", carried, typed)).toBe(`${page(SLUG.halford, ASSET.b)}?msg=seat_owner_only`);
    await expect(open("stranger", SLUG.halford, ASSET.b, { msg: "seat_owner_only" })).rejects.toThrow("NEXT_NOT_FOUND");
    expect(await post("martin", { ...carried, assetId: ASSET.c }, typed)).toBe(page(SLUG.halford, ASSET.c));
    expect(await post("martin", { ...carried, slug: SLUG.abc, assetId: ASSET.c }, typed)).toBe(`${page(SLUG.abc, ASSET.c)}?msg=seat_owner_only`);
    expect(await invitationsFor("forged@w3-strip.invalid")).toEqual([]);
  });

  it("(f) withdraw, posted by an admin from the invitation's own form: who, when, why — a reason required, and only what is pending", async () => {
    const html = await open("rae", SLUG.halford, ASSET.a);
    const carried = formWith(html, { act: "withdraw", invitationId: INVITATION.toWithdraw });
    expect(await post("rae", carried, { reason: "  " })).toBe(`${page(SLUG.halford, ASSET.a)}?msg=seat_reason`);
    expect(await post("rae", carried, { reason: "no longer needed" })).toBe(page(SLUG.halford, ASSET.a));
    const { rows } = await owner.query(`select state, withdrawn_by, withdrawn_reason from seat_invitations where id = $1`, [INVITATION.toWithdraw]);
    expect(rows).toEqual([{ state: "withdrawn", withdrawn_by: PERSON.rae, withdrawn_reason: "no longer needed" }]);
    // AGAIN, from the stale form — and the accepted one, forged into it.
    expect(await post("rae", carried, { reason: "again" })).toBe(`${page(SLUG.halford, ASSET.a)}?msg=seat_not_pending`);
    expect(await post("rae", { ...carried, invitationId: INVITATION.accepted }, { reason: "forged" })).toBe(
      `${page(SLUG.halford, ASSET.a)}?msg=seat_not_pending`,
    );
  });

  it("(f) revoke, posted from the seat's own form: the seat leaves the live line and joins the history — a reason required, and only a live seat", async () => {
    const carried = formWith(await open("martin", SLUG.halford, ASSET.a), { act: "revoke", seatId: SEAT.vicA });
    expect(await post("martin", carried, { reason: "" })).toBe(`${page(SLUG.halford, ASSET.a)}?msg=seat_reason`);
    expect(await post("martin", carried, { reason: "engagement ended" })).toBe(page(SLUG.halford, ASSET.a));
    const after = await open("martin", SLUG.halford, ASSET.a);
    expect(words(after).find((line) => line.startsWith(`${ASSET_WORDS.seatsOnAsset}:`))).not.toContain("Vic V.");
    expect(strip(after)).toContain(SEAT_WORDS.revoked);
    expect(strip(after).find((line) => line.startsWith("Vic V."))).toMatch(
      new RegExp(`^Vic V\\. · auditor · ${SEAT_WORDS.revokedBy} Martin H\\. · \\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2} UTC — "engagement ended"$`),
    );
    expect(await post("martin", carried, { reason: "again" })).toBe(`${page(SLUG.halford, ASSET.a)}?msg=seat_not_live`);
    // HIS DESK REFUSES HIM NOW: the seat was his only standing.
    await expect(open("vic", SLUG.halford, ASSET.a)).rejects.toThrow("NEXT_NOT_FOUND");
  });
});
