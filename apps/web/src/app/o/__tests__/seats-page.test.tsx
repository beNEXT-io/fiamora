/**
 * SPEC-0005 DESK CHORE 6 — THE SEATS PAGE AND ITS TWO ACT PAGES, RENDERED AND
 * POSTED (the brief §3.3–§3.7, §4.2–§4.4; the order §2, §3, §5; addendum 1).
 * Was `seat-strip.test.tsx` (W3 (d), (f)): the strip left the asset page, and
 * its seven cases came with it, re-aimed at the pages the seats now live on.
 *
 *   THE SEATS PAGE, `/o/[slug]/assets/[assetId]/seats`: the asset page's gate
 *   (a live seat on this asset or the membership, else the desk's one 404);
 *   three tables from the one component — Live seats (the person's name and
 *   address, the role as text, who granted it and when, *on acceptance* where
 *   an invitation became it), Invitations (its four states, each with the
 *   clock of its own event) and Revoked seats (who, when, why in quotes) —
 *   the last two only when they have rows (§6.4); the invite form in its own
 *   card for the owner or an admin alone; each act a LINK to its own page,
 *   never a form on a reading page. A seat holder reads every record and is
 *   offered nothing that writes: asked of the markup, never of a prop.
 *
 *   THE ACT PAGES, `…/seats/[seatId]/revoke` and
 *   `…/seats/invitations/[invitationId]/withdraw`: the owner or an admin
 *   alone, the thing proved this asset's and still open to the act — a live
 *   seat; a pending or expired invitation — else the one 404 with the owner's
 *   or an admin's sentence (addendum 1, A6); the record above the field; a
 *   reason required, four rows, capped at 1,000 (§6.6; addendum 1, A9).
 *
 *   POSTED: one module-level action, `actOnSeats`, unbound (Framework traps),
 *   each form's own hidden fields read back from its markup — never supplied
 *   here (CLAUDE.md: a test may drive a form, not supply its parts). It
 *   answers on the seats page (§3.7): success with no sentence, the record
 *   shows the change; a refusal with its `?msg=` sentence; a blank reason, or
 *   a fault, back on the act page the form was on.
 *
 *   THE LINK, SHOWN ONCE (W3 ruling 15): the invite sets the link cookie; the
 *   seats page of that asset under that operator shows its MASK beneath the
 *   form and a plain anchor to `/o/seat-link`; the token is in no markup here.
 *
 * THREE THINGS ARE STOOD IN FOR: the session, `next/navigation` (whose
 * `redirect()` and `notFound()` throw), and the cookie store — a jar the
 * action writes and the page reads, as a browser would carry it. The action
 * module's export is reached by a runtime lookup; `@/modules/platform` and
 * the database are the real ones.
 *
 * Rows the acts write are swept by this file's marks — every address under
 * its domain, every row under its tenants (rule 10: broader than the delete).
 *
 * This file's own namespace (rule 27): ids `5ea75e1f-…`, slugs `w3-strip-…`,
 * addresses `…@w3-strip.invalid`, names `W3 Strip …` — kept from the file it
 * was, so no fixture of another file meets it.
 */
import type { Pool } from "pg";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ownerPool, plantDefaultPolicies } from "@/db/__tests__/helpers";
import { SEAT_ACCEPTED_NOTE } from "@/modules/platform";
import { cellText, hrefsOf, tableOf } from "@/test/markup";
import { type W4Asset, type W4Person, leftOfW4World, plantW4World, recordAsOwner, resetPolicies, sweepW4World, w4World } from "@/test/w4-world";
import { ISSUER_WORDS, SEAT_COLUMNS, SEAT_WORDS, clock } from "../_components/words";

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

import DeskNotFound from "../[slug]/desk/not-found";
import OwnerOrAdminOnly from "../_components/owner-or-admin-only";
import SeatsPage from "../[slug]/assets/[assetId]/seats/page";
import SeatsNotFound from "../[slug]/assets/[assetId]/seats/not-found";
import RevokeSeatPage from "../[slug]/assets/[assetId]/seats/[seatId]/revoke/page";
import RevokeNotFound from "../[slug]/assets/[assetId]/seats/[seatId]/revoke/not-found";
import WithdrawInvitationPage from "../[slug]/assets/[assetId]/seats/invitations/[invitationId]/withdraw/page";
import WithdrawNotFound from "../[slug]/assets/[assetId]/seats/invitations/[invitationId]/withdraw/not-found";
import * as assetActions from "../[slug]/assets/[assetId]/actions";

/** The seats' one action (W3 §4.6), by name. */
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
  // DESK CHORE 6: the issuer seat on A, held by someone who is neither the owner nor an admin — the revoke page refuses her.
  iris: id("0002", "10"),
} as const;
type Person = keyof typeof PERSON;
const DISPLAY: Record<Person, string | null> = {
  martin: "Martin H.", rae: "Rae R.", tom: "Tom R.", priya: "Priya S.", nina: "Nina N.", sam: "Sam S.", vic: "Vic V.", ade: "Ade O.", stranger: null, iris: "Iris I.",
};
const EMAIL = Object.fromEntries(Object.keys(PERSON).map((name) => [name, `${name}@w3-strip.invalid`])) as Record<Person, string>;
const ENTITY = { halford: id("0003", "01"), abc: id("0003", "02") };
const ENTITY_NAME = { halford: "W3 Strip Issuer Ltd", abc: "W3 Strip Fund LP" };
// D (desk chore 6): an asset of Halford's that nobody holds a seat on — *No seats yet.*, and no Invitations or Revoked seats card.
const ASSET = { a: id("0004", "0a"), b: id("0004", "0b"), c: id("0004", "0c"), d: id("0004", "0d") };
const ASSET_NAME = {
  a: "W3 Strip Walkthrough Ordinaries",
  b: "W3 Strip Riverside Loan Notes",
  c: "W3 Strip Cinecity Fund units",
  d: "W3 Strip Quiet Units",
};
const SEAT = {
  tomA: id("0005", "01"),
  vicA: id("0005", "02"),
  priyaMediatorB: id("0005", "03"),
  priyaAuditorB: id("0005", "04"),
  ninaB: id("0005", "05"),
  samB: id("0005", "06"),
  adeC: id("0005", "07"),
  irisA: id("0005", "08"),
};
const INVITATION = { accepted: id("0006", "01"), withdrawn: id("0006", "02"), expired: id("0006", "03"), pending: id("0006", "04"), toWithdraw: id("0006", "05") };
const T0 = Date.parse("2026-10-12T09:00:00.000Z");
const at = (hours: number) => new Date(T0 + hours * 3_600_000);
/** The body's clock as a pattern (desk chore 5): `12 Oct 2026, 09:00 UTC`. */
const CLOCK = String.raw`\d+ [A-Z][a-z]{2} \d{4}, \d{2}:\d{2} UTC`;
/** THE ADDRESSES THE PAGES ARE AT — spelled here, the contract, never computed by the paths under test. */
const assetUrl = (slug: string, assetId: string) => `/o/${slug}/assets/${assetId}`;
const seatsUrl = (slug: string, assetId: string) => `${assetUrl(slug, assetId)}/seats`;
const revokeUrl = (slug: string, assetId: string, seatId: string) => `${seatsUrl(slug, assetId)}/${seatId}/revoke`;
const withdrawUrl = (slug: string, assetId: string, invitationId: string) => `${seatsUrl(slug, assetId)}/invitations/${invitationId}/withdraw`;
/** The eight keys the seats' acts answer with (§3.7). */
const SEAT_KEYS = ["seat_pending", "seat_held", "seat_reason", "seat_not_live", "seat_not_pending", "seat_owner_only", "seat_invalid", "seat_failed"] as const;

let owner: Pool;

function as(person: Person | null): void {
  who.userId = person === null ? null : PERSON[person];
  who.email = person === null ? "" : EMAIL[person];
}

type Query = Record<string, string>;
const render = async (page: Promise<unknown>) => renderToStaticMarkup((await page) as ReactElement);

/** The seats page, as `person` — null is nobody. */
async function open(person: Person | null, slug: string, assetId: string, query: Query = {}): Promise<string> {
  as(person);
  return render(SeatsPage({ params: Promise.resolve({ slug, assetId }), searchParams: Promise.resolve(query) }));
}

/** A seat's revoke page, as `person`. */
async function openRevoke(person: Person | null, slug: string, assetId: string, seatId: string, query: Query = {}): Promise<string> {
  as(person);
  return render(RevokeSeatPage({ params: Promise.resolve({ slug, assetId, seatId }), searchParams: Promise.resolve(query) }));
}

/** An invitation's withdraw page, as `person`. */
async function openWithdraw(person: Person | null, slug: string, assetId: string, invitationId: string, query: Query = {}): Promise<string> {
  as(person);
  return render(WithdrawInvitationPage({ params: Promise.resolve({ slug, assetId, invitationId }), searchParams: Promise.resolve(query) }));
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

/** One card of a page, by its title — `<section aria-label=…>` to its close; a card holds no section of its own. Null where it is not drawn. */
function card(html: string, title: string): string | null {
  const start = html.indexOf(`<section aria-label="${title}"`);
  return start < 0 ? null : html.slice(start, html.indexOf("</section>", start) + "</section>".length);
}

/** A card's table, as a reader reads it. */
function tableIn(html: string, title: string) {
  const markup = card(html, title);
  expect(markup, `the ${title} card`).not.toBeNull();
  const table = tableOf(markup as string);
  expect(table, `the ${title} card's table`).not.toBeNull();
  return table as NonNullable<ReturnType<typeof tableOf>>;
}

/** A record card's rows: each `dt` and its `dd`, as text. */
const recordOf = (markup: string): [string, string][] =>
  [...markup.matchAll(/<dt\b[^>]*>([\s\S]*?)<\/dt>\s*<dd\b[^>]*>([\s\S]*?)<\/dd>/g)].map((m) => [cellText(m[1] ?? ""), cellText(m[2] ?? "")]);

/** The crumb: every step a link — or none at all. */
function crumbOf(html: string): [string, string][] {
  const start = html.indexOf('<nav aria-label="Breadcrumb"');
  return start < 0 ? [] : anchors(html.slice(start, html.indexOf("</nav>", start)));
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
  for (const table of ["events", "seat_invitations", "seats", "asset_policies", "assets", "legal_entities", "memberships"]) {
    const { rows } = await owner.query<{ present: boolean }>(`select to_regclass($1) is not null as present`, [`public.${table}`]);
    if (!rows[0]?.present) continue;
    await owner.query(`delete from ${table} where tenant_id = any($1::uuid[])`, [tenants]);
  }
  await owner.query(`delete from tenants where id = any($1::uuid[])`, [tenants]);
  await owner.query(`delete from users where id = any($1::uuid[]) or email like '%@w3-strip.invalid'`, [Object.values(PERSON)]);
}

describe("desk chore 6 — the seats page and its two act pages: read, and the three acts posted from their pages", () => {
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
       values ($1, $2, $3, 'company', 'GB', 'W3ST0001'), ($4, $5, $6, 'fund', 'GB', 'W3ST0002')`,
      [ENTITY.halford, TENANT.halford, ENTITY_NAME.halford, ENTITY.abc, TENANT.abc, ENTITY_NAME.abc],
    );
    await owner.query(
      `insert into assets (id, tenant_id, legal_entity_id, name, instrument_type, total_supply)
       values ($1, $2, $3, $4, 'equity_share', 5000), ($5, $2, $3, $6, 'bond_note', 1000), ($7, $8, $9, $10, 'fund_unit', 100000),
              ($11, $2, $3, $12, 'equity_share', 300)`,
      [ASSET.a, TENANT.halford, ENTITY.halford, ASSET_NAME.a, ASSET.b, ASSET_NAME.b, ASSET.c, TENANT.abc, ENTITY.abc, ASSET_NAME.c, ASSET.d, ASSET_NAME.d],
    );
    // W4 (addendum 1, A): each asset's v1, as 0064 would have written it — `permit`, the platform's.
    await plantDefaultPolicies(owner, Object.values(TENANT));
    // THE SEATS. B's live three are granted oldest first; Nina's came from an invitation; Sam's was revoked with a reason.
    for (const [seatId, tenantId, assetId, userId, role, by, hours, note] of [
      [SEAT.irisA, TENANT.halford, ASSET.a, PERSON.iris, "issuer", PERSON.martin, 0.75, null],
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

  it("(d)(f) the owner reads the three tables and the form — each live seat with its revoke link, the invitations in their four states with withdraw on the pending and the expired only, the revoked seats with their reasons in quotes; an admin the same", async () => {
    const html = await open("martin", SLUG.halford, ASSET.b);
    expect(html).toMatch(new RegExp(`<h1[^>]*>Seats on ${ASSET_NAME.b}</h1>`));
    expect(words(html)).toContain(SEAT_WORDS.pageSentence);

    // LIVE SEATS, oldest grant first: the name and the address, the role as text, who granted it — on acceptance for Nina's.
    const live = tableIn(html, SEAT_WORDS.liveSeats);
    expect(live.heads).toEqual([...SEAT_COLUMNS.live]);
    expect(live.rows.map((row) => row.cells)).toEqual([
      [`Priya S. · ${EMAIL.priya}`, "mediator", `by Martin H. · ${clock(at(2))}`, SEAT_WORDS.revoke],
      [`Priya S. · ${EMAIL.priya}`, "auditor", `by Martin H. · ${clock(at(3))}`, SEAT_WORDS.revoke],
      [`Nina N. · ${EMAIL.nina}`, "auditor", `on acceptance · ${clock(at(4))}`, SEAT_WORDS.revoke],
    ]);
    // EACH REVOKE A LINK TO THE SEAT'S OWN PAGE — never a form on this one.
    expect(live.rows.map((row) => hrefsOf(row.html))).toEqual([
      [revokeUrl(SLUG.halford, ASSET.b, SEAT.priyaMediatorB)],
      [revokeUrl(SLUG.halford, ASSET.b, SEAT.priyaAuditorB)],
      [revokeUrl(SLUG.halford, ASSET.b, SEAT.ninaB)],
    ]);

    // INVITE TO A SEAT: the form, in one card — the address, the role (issuer first), Invite, the helper.
    const invite = card(html, SEAT_WORDS.inviteTitle);
    expect(invite, "the invite card").not.toBeNull();
    expect(hidden(invite as string)).toEqual({ slug: SLUG.halford, assetId: ASSET.b, act: "invite" });
    expect(invite).toMatch(/<input(?=[^>]*\bname="email")(?=[^>]*\btype="email")(?=[^>]*\brequired)(?=[^>]*\bplaceholder="address")[^>]*>/);
    expect([...(invite as string).matchAll(/<option value="([^"]+)"/g)].map((m) => m[1])).toEqual(["issuer", "mediator", "auditor"]);
    expect(words(invite as string)).toEqual(expect.arrayContaining([SEAT_WORDS.invite, SEAT_WORDS.inviteHelper]));

    // INVITATIONS, oldest first, each in its state with the clock of its own event; withdraw on the expired and the pending.
    const invitations = tableIn(html, SEAT_WORDS.invitations);
    expect(invitations.heads).toEqual([...SEAT_COLUMNS.invitations]);
    expect(invitations.rows.map((row) => row.cells)).toEqual([
      [EMAIL.nina, "auditor", `${SEAT_WORDS.acceptedBy} Nina N.`, clock(at(4)), ""],
      ["quin@w3-strip.invalid", "mediator", `${SEAT_WORDS.withdrawnBy} Rae R. — "sent to the wrong address"`, clock(at(5)), ""],
      ["pat@w3-strip.invalid", "issuer", `${SEAT_WORDS.expired} · ${SEAT_WORDS.invitedBy} Rae R.`, clock(at(5.5)), SEAT_WORDS.withdraw],
      ["oli@w3-strip.invalid", "auditor", `${SEAT_WORDS.pending} · ${SEAT_WORDS.invitedBy} Martin H. · ${SEAT_WORDS.expiresIn} 7 days`, clock(at(6.5)), SEAT_WORDS.withdraw],
    ]);
    expect(invitations.rows.map((row) => hrefsOf(row.html))).toEqual([
      [],
      [],
      [withdrawUrl(SLUG.halford, ASSET.b, INVITATION.expired)],
      [withdrawUrl(SLUG.halford, ASSET.b, INVITATION.pending)],
    ]);

    // REVOKED SEATS: who, the role, who revoked it and when, and why in quotes.
    const revoked = tableIn(html, SEAT_WORDS.revoked);
    expect(revoked.heads).toEqual([...SEAT_COLUMNS.revoked]);
    expect(revoked.rows.map((row) => row.cells)).toEqual([[`Sam S. · ${EMAIL.sam}`, "auditor", `by Martin H. · ${clock(at(6))}`, '"engagement ended"']]);

    // NO FORM BUT THE INVITE'S; the token's hash no reader's business.
    expect(forms(html)).toHaveLength(1);
    expect(html).not.toContain(INVITATION.pending.slice(-2).repeat(32));

    // AN ADMIN reads the owner's page.
    const admin = await open("rae", SLUG.halford, ASSET.b);
    for (const title of [SEAT_WORDS.liveSeats, SEAT_WORDS.invitations, SEAT_WORDS.revoked]) {
      expect(tableIn(admin, title), title).toEqual(tableIn(html, title));
    }
    expect(hidden(card(admin, SEAT_WORDS.inviteTitle) ?? "")).toEqual({ slug: SLUG.halford, assetId: ASSET.b, act: "invite" });
  });

  it("(d)(f) a seat holder reads every record and is offered nothing that writes — the act column empty, no form, no act's address; the crumb none", async () => {
    const html = await open("priya", SLUG.halford, ASSET.b);
    expect(tableIn(html, SEAT_WORDS.liveSeats).rows.map((row) => row.cells.at(-1))).toEqual(["", "", ""]);
    expect(tableIn(html, SEAT_WORDS.invitations).rows.map((row) => row.cells.at(-1))).toEqual(["", "", "", ""]);
    expect(tableIn(html, SEAT_WORDS.revoked).rows.map((row) => row.cells[0])).toEqual([`Sam S. · ${EMAIL.sam}`]);
    // ASKED OF THE MARKUP (the order §10): nothing posts, nothing leads to an act.
    expect(card(html, SEAT_WORDS.inviteTitle)).toBeNull();
    expect(html).not.toContain("<form");
    expect(html).not.toMatch(/\baction=/);
    expect(hrefsOf(html).filter((href) => /\/(revoke|withdraw)$/.test(href))).toEqual([]);
    expect(crumbOf(html)).toEqual([]);
  });

  it("the gate is the asset page's — no session to sign in; a stranger, a seat elsewhere at the operator, another operator's owner, an asset of another operator, an id that is not one: the one 404, the desk's sentence", async () => {
    await expect(open(null, SLUG.halford, ASSET.b)).rejects.toThrow("NEXT_REDIRECT /sign-in");
    for (const [person, slug, assetId, why] of [
      ["stranger", SLUG.halford, ASSET.b, "a stranger"],
      ["tom", SLUG.halford, ASSET.b, "a seat elsewhere at the operator"],
      ["ade", SLUG.halford, ASSET.b, "another operator's owner"],
      ["martin", SLUG.halford, ASSET.c, "an asset of another operator, under this slug"],
      ["martin", SLUG.halford, "not-an-id", "an id that is not one"],
    ] as const) {
      await expect(open(person, slug, assetId), why).rejects.toThrow("NEXT_NOT_FOUND");
    }
    // THE ONE SENTENCE IS THE DESK'S (addendum 1, A6): the asset page's, re-exported.
    expect(renderToStaticMarkup(<SeatsNotFound />)).toBe(renderToStaticMarkup(<DeskNotFound />));
  });

  it("the crumb, for a holder of the operator: the asset's ancestors and the asset, every step a link; an asset nobody holds a seat on says so, with no table and no empty cards (§6.4)", async () => {
    expect(crumbOf(await open("martin", SLUG.halford, ASSET.b))).toEqual([
      [`/o/${SLUG.halford}/entities`, ISSUER_WORDS.legalEntities],
      [`/o/${SLUG.halford}/entities/${ENTITY.halford}`, ENTITY_NAME.halford],
      [assetUrl(SLUG.halford, ASSET.b), ASSET_NAME.b],
    ]);
    const quiet = await open("martin", SLUG.halford, ASSET.d);
    const live = card(quiet, SEAT_WORDS.liveSeats);
    expect(live, "Live seats, always").not.toBeNull();
    expect(words(live as string)).toEqual([SEAT_WORDS.liveSeats, SEAT_WORDS.noSeats]);
    expect(card(quiet, SEAT_WORDS.inviteTitle), "the invite form, always").not.toBeNull();
    expect(card(quiet, SEAT_WORDS.invitations), "no Invitations card without an invitation").toBeNull();
    expect(card(quiet, SEAT_WORDS.revoked), "no Revoked seats card without a revoked seat").toBeNull();
  });

  it("(d) invite, posted from the page's own form: the invitation written, the link cookie naming it, and the seats page shows the MASK beneath the form — never the token — on that asset of that operator only", async () => {
    const carried = formWith(await open("martin", SLUG.halford, ASSET.a), { act: "invite" });
    expect(carried).toEqual({ slug: SLUG.halford, assetId: ASSET.a, act: "invite" });
    who.jar.clear();
    const landed = await post("martin", carried, { email: "New@W3-Strip.invalid", role: "auditor" });
    expect(landed).toBe(seatsUrl(SLUG.halford, ASSET.a));
    const [minted] = await invitationsFor("new@w3-strip.invalid");
    expect(minted).toMatchObject({ asset_id: ASSET.a, role: "auditor", state: "pending" });
    const cookie = who.jar.get("fiamora_seat_link") ?? "";
    expect(cookie).toMatch(new RegExp(`^${minted!.id}:[A-Za-z0-9_-]{43}$`));
    const token = cookie.split(":")[1]!;

    const shown = await open("martin", SLUG.halford, ASSET.a);
    const invite = card(shown, SEAT_WORDS.inviteTitle) ?? "";
    expect(words(invite)).toContain(`${SEAT_WORDS.linkFor} new@w3-strip.invalid — ${SEAT_WORDS.shownOnce}`);
    expect(anchors(invite)).toContainEqual(["/o/seat-link", SEAT_WORDS.showLink]);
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

  it("(d) answers a refused invite on the seats page with its sentence — already pending, a seat already held, a form not understood — and writes nothing", async () => {
    const carried = formWith(await open("martin", SLUG.halford, ASSET.b), { act: "invite" });
    for (const [typed, key] of [
      [{ email: "oli@w3-strip.invalid", role: "auditor" }, "seat_pending"],
      [{ email: EMAIL.priya, role: "mediator" }, "seat_held"],
      [{ email: "not an address", role: "auditor" }, "seat_invalid"],
      [{ email: "role@w3-strip.invalid", role: "owner" }, "seat_invalid"],
    ] as const) {
      expect(await post("martin", carried, typed), key).toBe(`${seatsUrl(SLUG.halford, ASSET.b)}?msg=${key}`);
      expect(words(await open("martin", SLUG.halford, ASSET.b, { msg: key })), key).toContain(SEAT_WORDS[key]);
    }
    expect(await invitationsFor("oli@w3-strip.invalid")).toHaveLength(1);
    expect(await invitationsFor("role@w3-strip.invalid")).toEqual([]);
  });

  it("(d) refuses a forged post on the seats page: Tom, with standing, reads the one sentence there; a stranger lands where the page refuses him; another operator's asset under the owner's slug is nothing there — nothing written", async () => {
    const carried = formWith(await open("martin", SLUG.halford, ASSET.b), { act: "invite" });
    const typed = { email: "forged@w3-strip.invalid", role: "auditor" };
    expect(await post("tom", carried, typed)).toBe(`${seatsUrl(SLUG.halford, ASSET.b)}?msg=seat_owner_only`);
    // Tom reads it on the seats page his own seat opens: A's.
    expect(words(await open("tom", SLUG.halford, ASSET.a, { msg: "seat_owner_only" }))).toContain(SEAT_WORDS.seat_owner_only);
    expect(await post("stranger", carried, typed)).toBe(`${seatsUrl(SLUG.halford, ASSET.b)}?msg=seat_owner_only`);
    await expect(open("stranger", SLUG.halford, ASSET.b, { msg: "seat_owner_only" })).rejects.toThrow("NEXT_NOT_FOUND");
    expect(await post("martin", { ...carried, assetId: ASSET.c }, typed)).toBe(seatsUrl(SLUG.halford, ASSET.c));
    expect(await post("martin", { ...carried, slug: SLUG.abc, assetId: ASSET.c }, typed)).toBe(`${seatsUrl(SLUG.abc, ASSET.c)}?msg=seat_owner_only`);
    expect(await invitationsFor("forged@w3-strip.invalid")).toEqual([]);
  });

  it("the banner (desk chore 8a, addendum 1, A2): the invite's four answers beneath the invite form, the other four in the page's head — each in its place and never the other's; an act page says the two its form comes back with, and no other", async () => {
    // THE INVITE'S OWN: its refusals, its form not understood, its fault — a revoke's or a withdraw's fault goes back to its own page.
    const INVITE_KEYS = ["seat_pending", "seat_held", "seat_invalid", "seat_failed"] as const;
    // THE OTHERS: the revoke's and the withdraw's, which land here when their pages are gone; the owner-only refusal,
    // whose reader may hold no invite card; and the reason's, which lands here only by a hand-typed address.
    const HEAD_KEYS = ["seat_reason", "seat_not_live", "seat_not_pending", "seat_owner_only"] as const;
    expect([...INVITE_KEYS, ...HEAD_KEYS].sort(), "the split names every key the page answers").toEqual([...SEAT_KEYS].sort());
    const line = (key: (typeof SEAT_KEYS)[number]) =>
      new RegExp(`<p role="status"[^>]*>${SEAT_WORDS[key].replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replaceAll("'", "&#x27;")}</p>`);
    /** The page's head — everything before its first card — and the invite card, beneath its form. */
    const parts = (html: string) => {
      const invite = html.match(new RegExp(`<section aria-label="${SEAT_WORDS.inviteTitle}"[\\s\\S]*?</section>`))?.[0] ?? "";
      return { head: html.slice(0, html.indexOf("<section")), invite, beneathForm: invite.slice(invite.indexOf("</form>")) };
    };
    for (const key of INVITE_KEYS) {
      const { head, invite, beneathForm } = parts(await open("martin", SLUG.halford, ASSET.b, { msg: key }));
      expect(invite, `${key}: the invite card renders`).not.toBe("");
      expect(beneathForm, `${key}: beneath the invite form`).toMatch(line(key));
      expect(head, `${key}: not in the head`).not.toMatch(line(key));
    }
    for (const key of HEAD_KEYS) {
      const { head, invite } = parts(await open("martin", SLUG.halford, ASSET.b, { msg: key }));
      expect(head, `${key}: in the head`).toMatch(line(key));
      expect(invite, `${key}: not beneath the invite form`).not.toMatch(line(key));
    }
    // THE SEAT HOLDER, who has no invite card: the owner-only refusal in the head is theirs to read.
    const tom = await open("tom", SLUG.halford, ASSET.a, { msg: "seat_owner_only" });
    expect(parts(tom).invite).toBe("");
    expect(parts(tom).head).toMatch(line("seat_owner_only"));
    for (const key of ["seat_reason", "seat_failed"] as const) {
      expect(words(await openRevoke("martin", SLUG.halford, ASSET.a, SEAT.tomA, { msg: key })), key).toContain(SEAT_WORDS[key]);
      expect(words(await openWithdraw("martin", SLUG.halford, ASSET.b, INVITATION.pending, { msg: key })), key).toContain(SEAT_WORDS[key]);
    }
    expect(words(await openRevoke("martin", SLUG.halford, ASSET.a, SEAT.tomA, { msg: "seat_held" }))).not.toContain(SEAT_WORDS.seat_held);
    expect(words(await openWithdraw("martin", SLUG.halford, ASSET.b, INVITATION.pending, { msg: "seat_pending" }))).not.toContain(SEAT_WORDS.seat_pending);
  });

  it("the revoke page — the record above the field for the owner or an admin; the issuer seat, a seat holder, a stranger, another operator's owner, a seat of another asset, a seat already revoked, another operator's seat, a made-up id: the one 404 (§3.5)", async () => {
    const html = await openRevoke("martin", SLUG.halford, ASSET.a, SEAT.tomA);
    expect(html).toMatch(new RegExp(`<h1[^>]*>${SEAT_WORDS.revokeTitle}</h1>`));
    expect(words(html)).toContain(`The auditor seat Tom R. holds on ${ASSET_NAME.a} ends when you revoke it. The record keeps who, when and why.`);
    expect(crumbOf(html)).toEqual([
      [`/o/${SLUG.halford}/entities`, ISSUER_WORDS.legalEntities],
      [`/o/${SLUG.halford}/entities/${ENTITY.halford}`, ENTITY_NAME.halford],
      [assetUrl(SLUG.halford, ASSET.a), ASSET_NAME.a],
      [seatsUrl(SLUG.halford, ASSET.a), SEAT_WORDS.seats],
    ]);
    // THE RECORD, above the field.
    expect(recordOf(card(html, SEAT_WORDS.theSeat) ?? "")).toEqual([
      [SEAT_WORDS.person, `Tom R. · ${EMAIL.tom}`],
      [SEAT_WORDS.role, "auditor"],
      [SEAT_WORDS.granted, `by Martin H. · ${clock(at(1))}`],
    ]);
    expect(html.indexOf(`aria-label="${SEAT_WORDS.theSeat}"`)).toBeLessThan(html.indexOf(`aria-label="${SEAT_WORDS.reason}"`));
    // THE FIELD: a reason, required, four rows (addendum 1, A9), at most 1,000; the helper; Revoke the seat and Cancel back.
    const field = card(html, SEAT_WORDS.reason) ?? "";
    expect(field).toMatch(
      /<textarea(?=[^>]*\bname="reason")(?=[^>]*\brequired)(?=[^>]*\bminLength="10")(?=[^>]*\bmaxLength="1000")(?=[^>]*\brows="4")(?=[^>]*\bplaceholder="Why the seat ends — one sentence is enough\.")[^>]*>/,
    );
    expect(words(field)).toEqual(expect.arrayContaining([SEAT_WORDS.revokeHelper, SEAT_WORDS.revokeButton, ISSUER_WORDS.cancel]));
    expect(anchors(field)).toContainEqual([seatsUrl(SLUG.halford, ASSET.a), ISSUER_WORDS.cancel]);
    expect(hidden(field)).toEqual({ slug: SLUG.halford, assetId: ASSET.a, act: "revoke", seatId: SEAT.tomA });
    expect(forms(html)).toHaveLength(1);
    // AN ADMIN: the same page.
    expect(await openRevoke("rae", SLUG.halford, ASSET.a, SEAT.tomA)).toBe(html);

    await expect(openRevoke(null, SLUG.halford, ASSET.a, SEAT.tomA)).rejects.toThrow("NEXT_REDIRECT /sign-in");
    for (const [person, slug, assetId, seatId, why] of [
      ["iris", SLUG.halford, ASSET.a, SEAT.tomA, "the issuer seat"],
      ["tom", SLUG.halford, ASSET.a, SEAT.tomA, "a seat holder, on his own seat"],
      ["stranger", SLUG.halford, ASSET.a, SEAT.tomA, "a stranger"],
      ["ade", SLUG.halford, ASSET.a, SEAT.tomA, "another operator's owner"],
      ["martin", SLUG.halford, ASSET.a, SEAT.priyaMediatorB, "a seat of another asset"],
      ["martin", SLUG.halford, ASSET.b, SEAT.samB, "a seat already revoked"],
      ["martin", SLUG.halford, ASSET.c, SEAT.adeC, "another operator's asset and seat, under this slug"],
      ["martin", SLUG.halford, ASSET.a, id("0005", "ff"), "a made-up id"],
      ["martin", SLUG.halford, ASSET.a, "not-a-uuid", "an id that is not one"],
    ] as const) {
      await expect(openRevoke(person, slug, assetId, seatId), why).rejects.toThrow("NEXT_NOT_FOUND");
    }
    // THE ONE SENTENCE IS THE OPERATOR'S OWN PAGES' (addendum 1, A6), as the publish page's.
    expect(renderToStaticMarkup(<RevokeNotFound />)).toBe(renderToStaticMarkup(<OwnerOrAdminOnly />));
  });

  it("(f) revoke, posted from its own page: a blank reason back to the page with its sentence; then the seat leaves Live seats and joins Revoked seats with the reason, the actor and the clock; a seat no longer live answered on the seats page, its page gone", async () => {
    const carried = formWith(await openRevoke("martin", SLUG.halford, ASSET.a, SEAT.vicA), { act: "revoke" });
    expect(carried).toEqual({ slug: SLUG.halford, assetId: ASSET.a, act: "revoke", seatId: SEAT.vicA });
    expect(await post("martin", carried, { reason: "" })).toBe(`${revokeUrl(SLUG.halford, ASSET.a, SEAT.vicA)}?msg=seat_reason`);
    expect(words(await openRevoke("martin", SLUG.halford, ASSET.a, SEAT.vicA, { msg: "seat_reason" }))).toContain(SEAT_WORDS.seat_reason);
    // THE FLOOR (desk chore 10, ruling 3.4): nine characters past the field's courtesy, refused by the platform, said by the same sentence.
    expect(await post("martin", carried, { reason: "ninechars" })).toBe(`${revokeUrl(SLUG.halford, ASSET.a, SEAT.vicA)}?msg=seat_reason`);
    expect(await post("martin", carried, { reason: "engagement ended" })).toBe(seatsUrl(SLUG.halford, ASSET.a));

    const after = await open("martin", SLUG.halford, ASSET.a);
    expect(tableIn(after, SEAT_WORDS.liveSeats).rows.map((row) => row.cells[0])).not.toContain(`Vic V. · ${EMAIL.vic}`);
    const history = tableIn(after, SEAT_WORDS.revoked).rows.map((row) => row.cells);
    expect(history).toHaveLength(1);
    expect(history[0]).toEqual([`Vic V. · ${EMAIL.vic}`, "auditor", expect.stringMatching(new RegExp(`^by Martin H\\. · ${CLOCK}$`)), '"engagement ended"']);

    expect(await post("martin", carried, { reason: "again, from a stale page" })).toBe(`${seatsUrl(SLUG.halford, ASSET.a)}?msg=seat_not_live`);
    await expect(openRevoke("martin", SLUG.halford, ASSET.a, SEAT.vicA)).rejects.toThrow("NEXT_NOT_FOUND");
    // HIS STANDING GOES WITH IT: the seat was his only one.
    await expect(open("vic", SLUG.halford, ASSET.a)).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("the withdraw page — a pending and an expired invitation admitted, the record above the field; an accepted one, a withdrawn one, another asset's, a made-up id, a seat holder, another operator's owner: the one 404 (§3.6)", async () => {
    const html = await openWithdraw("martin", SLUG.halford, ASSET.b, INVITATION.pending);
    expect(html).toMatch(new RegExp(`<h1[^>]*>${SEAT_WORDS.withdrawTitle}</h1>`));
    expect(words(html)).toContain(
      `The invitation to oli@w3-strip.invalid for the auditor seat on ${ASSET_NAME.b} ends when you withdraw it, and its link stops working. The record keeps who, when and why.`,
    );
    expect(crumbOf(html)).toEqual([
      [`/o/${SLUG.halford}/entities`, ISSUER_WORDS.legalEntities],
      [`/o/${SLUG.halford}/entities/${ENTITY.halford}`, ENTITY_NAME.halford],
      [assetUrl(SLUG.halford, ASSET.b), ASSET_NAME.b],
      [seatsUrl(SLUG.halford, ASSET.b), SEAT_WORDS.seats],
    ]);
    expect(recordOf(card(html, SEAT_WORDS.theInvitation) ?? "")).toEqual([
      [SEAT_WORDS.address, "oli@w3-strip.invalid"],
      [SEAT_WORDS.role, "auditor"],
      [SEAT_WORDS.invited, `by Martin H. · ${clock(at(6.5))}`],
      [SEAT_WORDS.state, `${SEAT_WORDS.pending} · ${SEAT_WORDS.expiresIn} 7 days`],
    ]);
    const field = card(html, SEAT_WORDS.reason) ?? "";
    expect(field).toMatch(
      /<textarea(?=[^>]*\bname="reason")(?=[^>]*\brequired)(?=[^>]*\bminLength="10")(?=[^>]*\bmaxLength="1000")(?=[^>]*\brows="4")(?=[^>]*\bplaceholder="Why the invitation ends — one sentence is enough\.")[^>]*>/,
    );
    expect(words(field)).toEqual(expect.arrayContaining([SEAT_WORDS.withdrawHelper, SEAT_WORDS.withdrawButton, ISSUER_WORDS.cancel]));
    expect(anchors(field)).toContainEqual([seatsUrl(SLUG.halford, ASSET.b), ISSUER_WORDS.cancel]);
    expect(hidden(field)).toEqual({ slug: SLUG.halford, assetId: ASSET.b, act: "withdraw", invitationId: INVITATION.pending });

    // EXPIRED, admitted: a pending row past its time, which the platform still ends; its state says so.
    const expired = await openWithdraw("rae", SLUG.halford, ASSET.b, INVITATION.expired);
    expect(recordOf(card(expired, SEAT_WORDS.theInvitation) ?? "").at(-1)).toEqual([SEAT_WORDS.state, SEAT_WORDS.expired]);

    for (const [person, slug, assetId, invitationId, why] of [
      ["martin", SLUG.halford, ASSET.b, INVITATION.accepted, "an accepted invitation"],
      ["martin", SLUG.halford, ASSET.b, INVITATION.withdrawn, "a withdrawn one"],
      ["martin", SLUG.halford, ASSET.a, INVITATION.pending, "another asset's"],
      ["martin", SLUG.halford, ASSET.b, id("0006", "ff"), "a made-up id"],
      ["priya", SLUG.halford, ASSET.b, INVITATION.pending, "a seat holder"],
      ["ade", SLUG.halford, ASSET.b, INVITATION.pending, "another operator's owner"],
      ["stranger", SLUG.halford, ASSET.b, INVITATION.pending, "a stranger"],
    ] as const) {
      await expect(openWithdraw(person, slug, assetId, invitationId), why).rejects.toThrow("NEXT_NOT_FOUND");
    }
    expect(renderToStaticMarkup(<WithdrawNotFound />)).toBe(renderToStaticMarkup(<OwnerOrAdminOnly />));
  });

  it("(f) withdraw, posted by an admin from its own page: a blank reason back to the page; then who, when, why on the row; an invitation no longer pending answered on the seats page, its page gone", async () => {
    const carried = formWith(await openWithdraw("rae", SLUG.halford, ASSET.a, INVITATION.toWithdraw), { act: "withdraw" });
    expect(carried).toEqual({ slug: SLUG.halford, assetId: ASSET.a, act: "withdraw", invitationId: INVITATION.toWithdraw });
    expect(await post("rae", carried, { reason: "  " })).toBe(`${withdrawUrl(SLUG.halford, ASSET.a, INVITATION.toWithdraw)}?msg=seat_reason`);
    // THE FLOOR (desk chore 10, ruling 3.4): nine characters, refused by the platform, said by the same sentence.
    expect(await post("rae", carried, { reason: "ninechars" })).toBe(`${withdrawUrl(SLUG.halford, ASSET.a, INVITATION.toWithdraw)}?msg=seat_reason`);
    expect(await post("rae", carried, { reason: "no longer needed" })).toBe(seatsUrl(SLUG.halford, ASSET.a));
    const { rows } = await owner.query(`select state, withdrawn_by, withdrawn_reason from seat_invitations where id = $1`, [INVITATION.toWithdraw]);
    expect(rows).toEqual([{ state: "withdrawn", withdrawn_by: PERSON.rae, withdrawn_reason: "no longer needed" }]);
    // AGAIN, from the stale form — and the accepted one, forged into it.
    expect(await post("rae", carried, { reason: "again, from a stale page" })).toBe(`${seatsUrl(SLUG.halford, ASSET.a)}?msg=seat_not_pending`);
    expect(await post("rae", { ...carried, invitationId: INVITATION.accepted }, { reason: "forged into the form" })).toBe(
      `${seatsUrl(SLUG.halford, ASSET.a)}?msg=seat_not_pending`,
    );
    await expect(openWithdraw("rae", SLUG.halford, ASSET.a, INVITATION.toWithdraw)).rejects.toThrow("NEXT_NOT_FOUND");
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * SPEC-0005 W4 — THE DUTIES CARD, THE WARNING BENEATH THE LIVE SEATS, THE
 * BANNER AFTER THE ACT, AND THE INVITATION REFUSED UNDER FORBID (the order's
 * stops 3, 5, 6; addendum 1, F, I). The duties world under this file's prefix,
 * `d07e4a02` (rule 27). Asked of the markup a person sees.
 * ══════════════════════════════════════════════════════════════════════════ */
describe("W4 — the seats page: the Policy card (R2a: both keys) for the owner or an admin, the overlap said beneath the live seats, the policy's banner and its sentence", () => {
  const W = w4World("d07e4a02");
  let w4owner: Pool;
  const slug = W.tenants.halford.slug;
  const seatsAt = (asset: W4Asset) => `/o/${slug}/assets/${W.assets[asset].id}/seats`;

  async function openW(person: W4Person, asset: W4Asset, query: Query = {}): Promise<string> {
    who.userId = W.people[person].id;
    who.email = W.people[person].email;
    return render(SeatsPage({ params: Promise.resolve({ slug, assetId: W.assets[asset].id }), searchParams: Promise.resolve(query) }));
  }

  async function postW(person: W4Person, carried: Record<string, string>, typed: Record<string, string>): Promise<string> {
    who.userId = W.people[person].id;
    who.email = W.people[person].email;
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

  /** The amber lines of a markup, as a reader reads them. */
  const amberIn = (markup: string): string[] =>
    [...markup.matchAll(/<[a-z]+ class="[^"]*text-amber-800[^"]*"[^>]*>([^<]*)</g)].map((m) => (m[1] ?? "").replaceAll("&#x27;", "'"));

  /** A card's head — its aside after the title — word by word, and its anchors. */
  function headOf(markup: string): { words: string; links: [string, string][] } {
    const head = markup.slice(markup.indexOf("</h2>") + "</h2>".length, markup.indexOf("</div>", markup.indexOf("</h2>")));
    return { words: words(head).join(" "), links: anchors(head) };
  }

  const PERMIT_YOU = "you hold the issuer and mediator seats on this asset — this operator permits it; a real operator would not";
  const PERMIT_MARTIN = "Martin H. holds the issuer and mediator seats on this asset — this operator permits it; a real operator would not";
  const FORBID_YOU = "you hold the issuer and mediator seats on this asset — the policy forbids it since v2; revoke one";

  beforeAll(async () => {
    w4owner = ownerPool();
    await plantW4World(w4owner, W);
  });

  afterAll(async () => {
    await sweepW4World(w4owner, W);
    expect(await leftOfW4World(w4owner, W)).toEqual({ tenants: 0, users: 0, policies: 0 });
    await w4owner.end();
  });

  it("(stop 3; R2a) the owner reads a fifth card, *Policy*, between Live seats and the invite form — its head *Change the policy* and *the report* alone (addendum 3), its body the history with the referral stacked and the top row *in force*; an admin the same", async () => {
    for (const person of ["martin", "rae"] as const) {
      const html = await openW(person, "a");
      const policy = card(html, "Policy");
      expect(policy, `${person}: the Policy card`).not.toBeNull();
      expect(card(html, "Duties"), "the card was renamed, not doubled").toBeNull();
      expect(html.indexOf('<section aria-label="Live seats"'), "Live seats first").toBeLessThan(html.indexOf('<section aria-label="Policy"'));
      expect(html.indexOf('<section aria-label="Policy"'), "then Policy, then the invite form").toBeLessThan(html.indexOf('<section aria-label="Invite to a seat"'));
      const head = headOf(policy as string);
      // ADDENDUM 3: THE HEAD KEEPS WHAT THE TABLE CANNOT SAY — the two links; the facts would repeat the top row.
      expect(head.words).toBe("Change the policy · the report");
      // R2a (stop 5 (d)): AND THE REPORT beside the dial.
      expect(head.links).toEqual([
        [`${seatsAt("a")}/policy`, "Change the policy"],
        [`${seatsAt("a")}/policy/report`, "the report"],
      ]);
      const history = tableIn(html, "Policy");
      expect(history.heads).toEqual(["Version", "Duties", "Referral", "By", "Reason", "Recorded"]);
      // THE REFERRAL STACKED (drawing 1): the setting, and its level beneath — one cell, read as its two lines; and the
      // version in force says so beneath its number (addendum 3).
      expect(history.rows.map((row) => row.cells.slice(0, 5))).toEqual([["v1 in force", "permit with warning", "the offering decides level 1", "the platform", '"the default, written by a test"']]);
      expect(history.rows[0]?.cells[5]).toMatch(new RegExp(`^${CLOCK}$`));
    }
  });

  it("(stop 3) the history newest first, each version with its recorder and its reason in quotes; the top row *in force*, the second not (addendum 3)", async () => {
    await recordAsOwner(w4owner, W, "a", "forbid", "two firms now share this asset");
    try {
      const html = await openW("martin", "a");
      expect(headOf(card(html, "Policy") as string).words).toBe("Change the policy · the report");
      expect(tableIn(html, "Policy").rows.map((row) => row.cells.slice(0, 5))).toEqual([
        ["v2 in force", "forbid", "the offering decides level 1", "Martin H.", '"two firms now share this asset"'],
        ["v1", "permit with warning", "the offering decides level 1", "the platform", '"the default, written by a test"'],
      ]);
      // ONLY THE TOP ROW CARRIES IT: the words nowhere else on the card.
      expect((card(html, "Policy") as string).split("in force").length - 1, "once on the card").toBe(1);
    } finally {
      await resetPolicies(w4owner, W);
    }
  });

  it("(stop 3) a seat holder reaches the seats page and reads no Policy card and no way to the policy — Priya, Tom, Nadia", async () => {
    for (const [person, asset] of [["priya", "a"], ["tom", "a"], ["nadia", "b"]] as const) {
      const html = await openW(person, asset);
      expect(card(html, "Policy"), person).toBeNull();
      expect(anchors(html).some(([href]) => href.endsWith("/seats/policy")), `${person}: no link to the policy page`).toBe(false);
    }
  });

  it("(stop 5) beneath the live seats on A, the overlap in amber — *you hold …* to Martin, *Martin H. holds …* to Priya and Tom; on B, nothing", async () => {
    expect(amberIn(card(await openW("martin", "a"), "Live seats") as string)).toEqual([PERMIT_YOU]);
    for (const person of ["priya", "tom"] as const) {
      expect(amberIn(card(await openW(person, "a"), "Live seats") as string), person).toEqual([PERMIT_MARTIN]);
    }
    const onB = await openW("martin", "b");
    expect(amberIn(onB)).toEqual([]);
    expect(words(onB).some((line) => line.includes("the issuer and mediator seats")), "no overlap on B, no sentence").toBe(false);
  });

  it("(stop 5) under forbid with the overlap in place: *the policy forbids it since v2; revoke one* — reported, and no seat revoked", async () => {
    await recordAsOwner(w4owner, W, "a", "forbid", "two firms now share this asset");
    try {
      const html = await openW("martin", "a");
      expect(amberIn(card(html, "Live seats") as string)).toEqual([FORBID_YOU]);
      const { rows } = await w4owner.query(`select count(*)::int as n from seats where asset_id = $1 and revoked_at is null`, [W.assets.a.id]);
      expect(rows, "the flip writes nothing to seats").toEqual([{ n: 4 }]);
    } finally {
      await resetPolicies(w4owner, W);
    }
  });

  it("(stop 3; addendum 1, I; R2a) the banner after the act reads the version from the history — *Policy recorded — v2: forbid · the offering decides.* — and a version that is not there prints nothing", async () => {
    await recordAsOwner(w4owner, W, "a", "forbid", "two firms now share this asset");
    try {
      expect(words(await openW("martin", "a", { msg: "policy_recorded", version: "2" }))).toContain("Policy recorded — v2: forbid · the offering decides.");
      for (const version of ["9", "0", "two", ""]) {
        expect(words(await openW("martin", "a", { msg: "policy_recorded", version })).some((line) => line.startsWith("Policy recorded")), `version ${JSON.stringify(version)}`).toBe(false);
      }
    } finally {
      await resetPolicies(w4owner, W);
    }
  });

  it("R2a: a version where conditions decide reads them in the stacked cell, beside *in force*, and the banner — the threshold through the one formatter", async () => {
    await w4owner.query(
      `insert into asset_policies (tenant_id, asset_id, version, duties, referral, referral_grounds, referral_threshold, referral_sample, author_user_id, reason)
       values ($1, $2, 2, 'permit', 'grounds', array['first-time', 'threshold', 'sample']::text[], 25000, 20, $3, 'first ones and large ones to a person')`,
      [W.tenants.halford.id, W.assets.a.id, W.people.martin.id],
    );
    try {
      const html = await openW("martin", "a", { msg: "policy_recorded", version: "2" });
      expect(headOf(card(html, "Policy") as string).words).toBe("Change the policy · the report");
      expect(tableIn(html, "Policy").rows.map((row) => row.cells.slice(0, 3))).toEqual([
        ["v2 in force", "permit with warning", "conditions decide first-time counterparty · above 25,000 units · a sample of one in 20"],
        ["v1", "permit with warning", "the offering decides level 1"],
      ]);
      expect(words(html)).toContain("Policy recorded — v2: permit with warning · conditions decide.");
    } finally {
      await resetPolicies(w4owner, W);
    }
  });

  it("(stop 6) under forbid, inviting A's mediator to A's issuer seat is refused beneath the form with the policy's sentence — and nothing is written", async () => {
    await recordAsOwner(w4owner, W, "a", "forbid", "two firms now share this asset");
    try {
      const page = await openW("martin", "a");
      const carried = formWith(page, { act: "invite" });
      expect(await postW("martin", carried, { email: W.people.priya.email, role: "issuer" })).toBe(`${seatsAt("a")}?msg=seat_duties`);
      const answered = card(await openW("martin", "a", { msg: "seat_duties" }), "Invite to a seat") as string;
      expect(words(answered)).toContain("The policy forbids one person holding the issuer and mediator seats on this asset.");
      const { rows } = await w4owner.query(`select count(*)::int as n from seat_invitations where email = $1`, [W.people.priya.email]);
      expect(rows).toEqual([{ n: 0 }]);
    } finally {
      await resetPolicies(w4owner, W);
    }
  });
});
