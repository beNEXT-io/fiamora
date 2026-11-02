/**
 * SPEC-0005 W3 — THE SEAT LINK'S JOURNEY, AT THE DESK'S ROOT: (e) the join
 * route and the redeem route, (d) the seat-link route (the order §2, §4.7;
 * addendum 1, rulings 2, 4, 15, 19).
 *
 *   `GET /o/join?invite=…` STORES AND REDIRECTS: the token into the seat hop
 *     — its own `__Host-` cookie, minutes long — and 303 to `/o/join/redeem`.
 *     It validates nothing and answers a guessed token exactly as a real one
 *     (CLAUDE.md: a landing route that stores a credential is no oracle); a
 *     token past 200 characters is dropped, as the marketplace's join drops it.
 *   `GET /o/join/redeem` DECIDES, the mirror of `/m/[slug]/invest/redeem`: no
 *     session → `/sign-in?flow=seat`, the hop left for the round trip; no hop
 *     → `/o?msg=seat_none`; otherwise `redeemSeatInvitation`, and the asset's
 *     page on acceptance, or the chooser with the refusal's key — the hop
 *     CLEARED ON EVERY OUTCOME it judged (ruling 2). Nothing is written behind
 *     a refusal; no tenant is ever created.
 *   `GET /o/seat-link` ANSWERS ONCE (ruling 15): the link cookie's invitation
 *     read by its token and confirmed to be the one the cookie names, then a
 *     plain page — the address and the link, nothing else, no header — and the
 *     cookie cleared in the same response; asked again, the sentence that it
 *     was shown once.
 *
 * DRIVEN AS A BROWSER DRIVES THEM: the cookie jar is stood in for, and each
 * response's `Set-Cookie` is applied back to it before the next request — so
 * "cleared" is a fact the next request meets, not a header a test admired.
 * The routes are reached at their future paths by a runtime `import()`; the
 * invitations are planted as the owner, so these decoys stand on 0060's table
 * and not on the mint.
 *
 * TWO THINGS ARE STOOD IN FOR: the session (`@/auth`) and the cookie store
 * (`next/headers`). `@/modules/platform` and the database are the real ones.
 *
 * This file's own namespace (rule 27): ids `5ea7c0de-…`, slugs
 * `w3-routes-…`, addresses `…@w3-routes.invalid`.
 */
import { createHash } from "node:crypto";
import type { Pool } from "pg";
import { NextRequest, type NextResponse } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ownerPool, plantDefaultPolicy } from "@/db/__tests__/helpers";
import { authEnv } from "@/auth/env";
import { SEAT_WORDS } from "../_components/words";
import { type W4Person, leftOfW4World, plantW4World, recordAsOwner, resetPolicies, sweepW4World, w4World } from "@/test/w4-world";

const who = vi.hoisted(() => ({ userId: null as string | null, email: "", jar: new Map<string, string>() }));

vi.mock("@/auth", () => ({
  getSession: async () =>
    who.userId === null
      ? null
      : { userId: who.userId, subject: "w3-routes", email: who.email, issuer: "urn:fiamora:test", absoluteExpiry: 0, issuedAt: 0 },
}));

/** The jar keys on the BASE name: over https the store is asked for `__Host-…`, over http for the bare name. */
const base = (name: string) => name.replace(/^__Host-/, "");

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      const value = who.jar.get(name.replace(/^__Host-/, ""));
      return value === undefined ? undefined : { name, value };
    },
    set: (name: string, value: string) => {
      who.jar.set(name.replace(/^__Host-/, ""), value);
    },
  }),
}));

// W4: THE POLICY PAGE'S GATE is read here too, and a page's `notFound()` works by throwing — the stand-in throws.
// The routes above answer with `NextResponse` and import nothing from `next/navigation`.
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  redirect: (to: string) => {
    throw new Error(`NEXT_REDIRECT ${to}`);
  },
  useSearchParams: () => new URLSearchParams(),
}));

type Route = (request: NextRequest) => Promise<NextResponse>;

/** A route at the desk's root, at its future path (W3 commits 3 and 4). */
async function route(at: "join" | "join/redeem" | "seat-link"): Promise<Route> {
  const specifier = `@/app/o/${at}/route`;
  return ((await import(/* @vite-ignore */ specifier)) as { GET: Route }).GET;
}

const id = (group: string, n: string) => `5ea7c0de-${group}-4000-8000-0000000000${n}`;
const TENANT = id("0001", "01");
const SLUG = "w3-routes-halford";
const PERSON = { martin: id("0002", "01"), nina: id("0002", "02"), tom: id("0002", "03"), oli: id("0002", "04") };
type Person = keyof typeof PERSON;
const EMAIL = Object.fromEntries(Object.keys(PERSON).map((name) => [name, `${name}@w3-routes.invalid`])) as Record<Person, string>;
const ENTITY = id("0003", "01");
const ASSET = id("0004", "0b");
/** A token as the mint makes one — 32 bytes, base64url, 43 characters — from a label, so the test can hold it. */
const token = (label: string) => createHash("sha256").update(`w3-routes:${label}`).digest("base64url");
const sha256 = (t: string) => createHash("sha256").update(t).digest("hex");
const TOKEN = { nina: token("nina"), tom: token("tom"), late: token("late"), gone: token("gone"), shown: token("shown") };
const INVITATION = { nina: id("0005", "01"), tom: id("0005", "02"), late: id("0005", "03"), gone: id("0005", "04"), shown: id("0005", "05") };
const ORIGIN = "http://localhost:3000";

let owner: Pool;

function as(person: Person | null): void {
  who.userId = person === null ? null : PERSON[person];
  who.email = person === null ? "" : EMAIL[person];
}

/** GETs `path` on `at`'s route, then applies the response's cookies to the jar, as a browser would. */
async function get(at: "join" | "join/redeem" | "seat-link", path: string): Promise<NextResponse> {
  const handler = await route(at);
  const response = await handler(new NextRequest(`${ORIGIN}${path}`));
  for (const cookie of response.cookies.getAll()) {
    if (cookie.value === "" || cookie.maxAge === 0) who.jar.delete(base(cookie.name));
    else who.jar.set(base(cookie.name), cookie.value);
  }
  return response;
}

/** Where a redirect sends the browser, as a path and query on this origin. */
const location = (response: NextResponse) => {
  const to = new URL(response.headers.get("location") ?? "", ORIGIN);
  return `${to.pathname}${to.search}`;
};

/** The cookies a response set, by base name. */
const setOn = (response: NextResponse) => Object.fromEntries(response.cookies.getAll().map((cookie) => [base(cookie.name), cookie]));

const words = (html: string) =>
  html
    .replace(/<[^>]+>/g, "\n")
    .replaceAll("&#x27;", "'")
    .replaceAll("&amp;", "&")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

async function census() {
  const { rows } = await owner.query(
    `select (select count(*) from tenants)::int as tenants, (select count(*) from memberships)::int as memberships,
            (select count(*) from seats where tenant_id = $1)::int as seats`,
    [TENANT],
  );
  return rows[0] as { tenants: number; memberships: number; seats: number };
}

async function sweep(): Promise<void> {
  for (const table of ["events", "seat_invitations", "seats", "asset_policies", "assets", "legal_entities", "memberships"]) {
    const { rows } = await owner.query<{ present: boolean }>(`select to_regclass($1) is not null as present`, [`public.${table}`]);
    if (!rows[0]?.present) continue;
    await owner.query(`delete from ${table} where tenant_id = $1`, [TENANT]);
  }
  await owner.query(`delete from tenants where id = $1`, [TENANT]);
  await owner.query(`delete from users where id = any($1::uuid[]) or email like '%@w3-routes.invalid'`, [Object.values(PERSON)]);
}

describe("W3 (e), (d) — the seat link's routes at the desk's root: join stores, redeem decides, seat-link answers once", () => {
  beforeAll(async () => {
    owner = ownerPool();
    await sweep();
    await owner.query(`insert into tenants (id, name, slug) values ($1, 'W3 Routes Halford Demo Ltd', $2)`, [TENANT, SLUG]);
    for (const [name, userId] of Object.entries(PERSON)) {
      await owner.query(`insert into users (id, email) values ($1, $2)`, [userId, EMAIL[name as Person]]);
    }
    await owner.query(`insert into memberships (tenant_id, user_id, role) values ($1, $2, 'owner')`, [TENANT, PERSON.martin]);
    await owner.query(
      `insert into legal_entities (id, tenant_id, legal_name, entity_kind, jurisdiction, registration_ref) values ($1, $2, 'W3 Routes Issuer Ltd', 'company', 'GB', 'W3RO0001')`,
      [ENTITY, TENANT],
    );
    await owner.query(
      `insert into assets (id, tenant_id, legal_entity_id, name, instrument_type, total_supply) values ($1, $2, $3, 'W3 Routes Riverside Loan Notes', 'bond_note', 1000)`,
      [ASSET, TENANT, ENTITY],
    );
    // W4 (addendum 1, A): each asset's v1, as 0064 would have written it — `permit`, the platform's.
    await plantDefaultPolicy(owner, { tenantId: TENANT, assetId: ASSET });
    // FIVE INVITATIONS, each to be met once: Nina's to accept; one for an address Tom does not hold; one past its time; one withdrawn; one whose link is shown.
    for (const [key, email, state, expires] of [
      ["nina", EMAIL.nina, "pending", "7 days"],
      ["tom", "someone-else@w3-routes.invalid", "pending", "7 days"],
      ["late", EMAIL.oli, "pending", "-1 minute"],
      ["gone", "gone@w3-routes.invalid", "withdrawn", "7 days"],
      ["shown", "shown@w3-routes.invalid", "pending", "7 days"],
    ] as const) {
      await owner.query(
        `insert into seat_invitations (id, tenant_id, asset_id, role, email, token_hash, expires_at, state, invited_by,
                                       withdrawn_by, withdrawn_at, withdrawn_reason)
         values ($1, $2, $3, 'auditor', $4, $5, now() + $6::interval, $7, $8, $9, $10, $11)`,
        [
          INVITATION[key], TENANT, ASSET, email, sha256(TOKEN[key]), expires, state, PERSON.martin,
          state === "withdrawn" ? PERSON.martin : null, state === "withdrawn" ? new Date() : null, state === "withdrawn" ? "sent in error" : null,
        ],
      );
    }
  });

  beforeEach(() => {
    who.jar.clear();
    as(null);
  });

  afterAll(async () => {
    try {
      await sweep();
      const { rows } = await owner.query(
        `select (select count(*) from tenants where slug like 'w3-routes-%' or id::text like '5ea7c0de-%')::int as tenants,
                (select count(*) from users where email like '%@w3-routes.invalid' or id::text like '5ea7c0de-%')::int as users`,
      );
      expect(rows, "this file leaves nothing behind").toEqual([{ tenants: 0, users: 0 }]);
    } finally {
      await owner.end();
    }
  });

  it("join stores the token in the seat hop and sends the visitor to the redeem — validating nothing: a guessed token is answered the same", async () => {
    for (const presented of [TOKEN.nina, "a-guess-nobody-minted"]) {
      who.jar.clear();
      const response = await get("join", `/o/join?invite=${presented}`);
      expect(response.status).toBe(303);
      expect(location(response)).toBe("/o/join/redeem");
      expect(setOn(response).fiamora_seat_hop).toMatchObject({ value: presented, httpOnly: true, path: "/", sameSite: "lax" });
      expect(setOn(response).fiamora_seat_hop?.maxAge).toBeLessThanOrEqual(15 * 60);
    }
    // Past 200 characters, and none at all: the redirect, and no hop.
    for (const path of [`/o/join?invite=${"x".repeat(201)}`, "/o/join"]) {
      const response = await get("join", path);
      expect(location(response)).toBe("/o/join/redeem");
      expect(setOn(response).fiamora_seat_hop).toBeUndefined();
    }
  });

  it("redeem sends a visitor with no session to sign in marked for the seat — the hop left standing for the round trip", async () => {
    who.jar.set("fiamora_seat_hop", TOKEN.nina);
    const response = await get("join/redeem", "/o/join/redeem");
    expect(response.status).toBe(303);
    expect(location(response)).toBe("/sign-in?flow=seat");
    expect(who.jar.get("fiamora_seat_hop")).toBe(TOKEN.nina);
  });

  it("redeem with a session and no hop says no invitation is being redeemed", async () => {
    as("nina");
    expect(location(await get("join/redeem", "/o/join/redeem"))).toBe("/o?msg=seat_none");
  });

  it("accepts the invited address — the asset's page under its operator, the seat written, the hop spent, no tenant made — and answers a second use by its state", async () => {
    as("nina");
    const before = await census();
    who.jar.set("fiamora_seat_hop", TOKEN.nina);
    const accepted = await get("join/redeem", "/o/join/redeem");
    expect(accepted.status).toBe(303);
    expect(location(accepted)).toBe(`/o/${SLUG}/assets/${ASSET}`);
    expect(who.jar.has("fiamora_seat_hop")).toBe(false);
    expect(await census()).toEqual({ ...before, seats: before.seats + 1 });
    const { rows } = await owner.query(`select state, accepted_by from seat_invitations where id = $1`, [INVITATION.nina]);
    expect(rows).toEqual([{ state: "accepted", accepted_by: PERSON.nina }]);

    // THE LINK OPENED TWICE: the join stores it again; the redeem answers by the state, and writes nothing.
    await get("join", `/o/join?invite=${TOKEN.nina}`);
    const again = await get("join/redeem", "/o/join/redeem");
    expect(location(again)).toBe("/o?msg=seat_accepted");
    expect(who.jar.has("fiamora_seat_hop")).toBe(false);
    expect(await census()).toEqual({ ...before, seats: before.seats + 1 });
  });

  it("refuses another address, a lapsed invitation, a withdrawn one and a guessed token — each by its key, nothing written, the hop spent every time", async () => {
    const before = await census();
    for (const [person, presented, key] of [
      ["tom", TOKEN.tom, "seat_address"],
      ["oli", TOKEN.late, "seat_expired"],
      ["oli", TOKEN.gone, "seat_withdrawn"],
      ["oli", "a-guess-nobody-minted", "seat_none"],
    ] as const) {
      as(person);
      who.jar.set("fiamora_seat_hop", presented);
      const refused = await get("join/redeem", "/o/join/redeem");
      expect([key, location(refused)]).toEqual([key, `/o?msg=${key}`]);
      expect(who.jar.has("fiamora_seat_hop"), key).toBe(false);
    }
    expect(await census()).toEqual(before);
    const { rows } = await owner.query(`select id, state from seat_invitations where id = any($1::uuid[]) order by id`, [
      [INVITATION.tom, INVITATION.late, INVITATION.gone],
    ]);
    expect(rows).toEqual([
      { id: INVITATION.tom, state: "pending" },
      { id: INVITATION.late, state: "pending" },
      { id: INVITATION.gone, state: "withdrawn" },
    ]);
  });

  it("seat-link answers once — the address and the link, nothing else, never cached — and clears its cookie in the same response; asked again, the sentence", async () => {
    as("martin");
    who.jar.set("fiamora_seat_link", `${INVITATION.shown}:${TOKEN.shown}`);
    const shown = await get("seat-link", "/o/seat-link");
    expect(shown.status).toBe(200);
    expect(shown.headers.get("content-type")).toMatch(/^text\/html/);
    expect(shown.headers.get("cache-control")).toBe("no-store");
    expect(words(await shown.text())).toEqual(["shown@w3-routes.invalid", `${authEnv().AUTH_URL}/o/join?invite=${TOKEN.shown}`]);
    expect(who.jar.has("fiamora_seat_link")).toBe(false);

    const again = await get("seat-link", "/o/seat-link");
    expect(again.status).toBe(200);
    const said = await again.text();
    expect(words(said)).toEqual([SEAT_WORDS.linkGone]);
    expect(said).not.toContain(TOKEN.shown);
  });

  it("seat-link shows nothing for a cookie whose token is not the invitation it names, nor to a visitor with no session", async () => {
    as("martin");
    who.jar.set("fiamora_seat_link", `${INVITATION.tom}:${TOKEN.shown}`);
    const forged = await get("seat-link", "/o/seat-link");
    const said = await forged.text();
    expect(words(said)).toEqual([SEAT_WORDS.linkGone]);
    expect(said).not.toContain(TOKEN.shown);

    as(null);
    who.jar.set("fiamora_seat_link", `${INVITATION.shown}:${TOKEN.shown}`);
    const anonymous = await get("seat-link", "/o/seat-link");
    expect(anonymous.status).toBe(303);
    expect(location(anonymous)).toBe("/sign-in");
    expect(await anonymous.text()).not.toContain(TOKEN.shown);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * SPEC-0005 W4 — THE POLICY PAGE'S ONE REFUSAL, AND THE REDEEM'S SIXTH KEY
 * (the order's stops 3 and 6; addendum 1, F). The duties world under this
 * file's prefix, `d07e4a05` (rule 27).
 * ══════════════════════════════════════════════════════════════════════════ */
describe("W4 — the policy page 404s for anyone but the owner or an admin; the redeem refused by the policy at acceptance answers `seat_forbidden`", () => {
  const W = w4World("d07e4a05");
  let w4owner: Pool;
  const slug = W.tenants.halford.slug;
  const FORBIDDEN_TOKEN = token("w4-forbidden");

  async function openPolicy(person: W4Person | null, assetId: string): Promise<string> {
    const specifier = "@/app/o/[slug]/assets/[assetId]/seats/policy/page";
    const { default: page } = (await import(/* @vite-ignore */ specifier)) as {
      default: (props: { params: Promise<{ slug: string; assetId: string }>; searchParams: Promise<Record<string, string>> }) => Promise<unknown>;
    };
    who.userId = person === null ? null : W.people[person].id;
    who.email = person === null ? "" : W.people[person].email;
    await page({ params: Promise.resolve({ slug, assetId }), searchParams: Promise.resolve({}) });
    return "rendered";
  }

  beforeAll(async () => {
    w4owner = ownerPool();
    await plantW4World(w4owner, W);
  });

  afterAll(async () => {
    try {
      await sweepW4World(w4owner, W);
      expect(await leftOfW4World(w4owner, W)).toEqual({ tenants: 0, users: 0, policies: 0 });
    } finally {
      await w4owner.end();
    }
  });

  it("the policy page: the owner and an admin read it; a seat holder, the issuer seat, a plain member, a stranger, another operator's asset under this slug — the one 404", async () => {
    await expect(openPolicy("martin", W.assets.a.id)).resolves.toBe("rendered");
    await expect(openPolicy("rae", W.assets.b.id)).resolves.toBe("rendered");
    for (const [person, asset] of [["priya", "a"], ["tom", "a"], ["nadia", "b"], ["lee", "a"], ["stranger", "a"], ["martin", "c"]] as const) {
      await expect(openPolicy(person, W.assets[asset].id), `${person} on ${asset}`).rejects.toThrow("NEXT_NOT_FOUND");
    }
    await expect(openPolicy("martin", "not-an-id")).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(openPolicy(null, W.assets.a.id)).rejects.toThrow("NEXT_REDIRECT /sign-in");
  });

  it("the redeem refused by the policy as it stands at acceptance answers by its own key — `seat_forbidden`, the chooser's sentence — nothing written, the invitation pending", async () => {
    // B's mediator invited to B's issuer seat while B permitted it; forbid recorded before she accepts.
    await w4owner.query(
      `insert into seat_invitations (id, tenant_id, asset_id, role, email, token_hash, expires_at, state, invited_by)
       values ($1, $2, $3, 'issuer', $4, $5, now() + interval '7 days', 'pending', $6)`,
      [W.id("0008", "01"), W.tenants.halford.id, W.assets.b.id, W.people.priya.email, sha256(FORBIDDEN_TOKEN), W.people.martin.id],
    );
    await recordAsOwner(w4owner, W, "b", "forbid", "recorded between the mint and the acceptance");
    try {
      who.jar.clear();
      who.userId = W.people.priya.id;
      who.email = W.people.priya.email;
      await get("join", `/o/join?invite=${FORBIDDEN_TOKEN}`);
      expect(location(await get("join/redeem", "/o/join/redeem"))).toBe("/o?msg=seat_forbidden");
      expect(SEAT_WORDS.seat_forbidden).toBe("this invitation cannot be accepted — the asset's policy forbids one person holding its issuer and mediator seats");
      const { rows } = await w4owner.query(
        `select (select state from seat_invitations where id = $1) as state,
                (select count(*)::int from seats where user_id = $2 and asset_id = $3 and role = 'issuer') as seats`,
        [W.id("0008", "01"), W.people.priya.id, W.assets.b.id],
      );
      expect(rows).toEqual([{ state: "pending", seats: 0 }]);
    } finally {
      await w4owner.query(`delete from seat_invitations where id = $1`, [W.id("0008", "01")]);
      await resetPolicies(w4owner, W);
    }
  });
});
