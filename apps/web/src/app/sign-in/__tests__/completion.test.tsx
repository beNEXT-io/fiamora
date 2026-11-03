/**
 * SPEC-0005 C1b — SIGN-IN'S COMPLETION: the no-tenant rule and the landing
 * (the brief's tests 1–3, and the two halves of test 4 that only the page can
 * answer — the invitee, and the "already signed in" redirect).
 *
 * THE RULE UNDER TEST IS THE PAGE'S FORK. Sign-in's completion used to
 * provision an operator tenant on every non-invite completion (#13's
 * behaviour), which is right for a stranger and wrong for anyone who already
 * holds a seat, a membership or a participation — the walkthrough found Priya
 * and Tom each handed a tenant of their own (M3 log row 31). The rule lives in
 * `submitCode`, so this drives `submitCode`: the page is rendered as a
 * function, its code form found in the markup, the form's own hidden inputs
 * carried as a browser carries them (never supplied by the test — the smoke's
 * lesson), and the action called with that body.
 *
 * FOUR THINGS ARE STOOD IN FOR, and only these: `@/auth` (the provider, the
 * pending attempt and the session cookie — there is no request here), the
 * cookie store, `next/navigation` (whose `redirect()` works by throwing, so
 * the stand-in throws too), and the invite hop's cookie. `@/modules/platform`
 * and the database are the real ones: whether a tenant is written is a fact
 * of the database, read back as the owner.
 *
 * COMMITTED RED (commit 1): `landingFor` throws until commit 3 and the page
 * does not call it until commit 4, so 1, 2 and the redirect are red for the
 * page's reason — the fork of the day landed everyone on the legacy issuer
 * page with a tenant. 3 and the invitee were green then and stayed green.
 *
 * DESK CHORE 1 (the order §2 and §4.4; addendum 1, items 1 and 13): the
 * legacy issuer page is retired. A stranger is provisioned exactly as before
 * and then lands on the desk of the tenant just made — the fork reads the
 * standing once, provisions on none at all, and asks `landingFor` again.
 *
 * SPEC-0005 W3 (decoy (e); the order §2, §4.7; addendum 1, rulings 2 and 7):
 * `flow=seat` is carried through the same five places `invite` is — the
 * marker read back from the form's own hidden field, never supplied here.
 * With the seat hop held, no tenant is provisioned; with none, `seat_lost` —
 * it never falls through to the branch that provisions. GATE CHORE 3 (R-36;
 * addendum 1, A3): the completion decides the redeem itself and answers in ONE
 * HOP — the asset holding the seat, or the chooser with the refusal's key —
 * the hop cleared beside the session it sets; handing the invitee on to
 * `/o/join/redeem` never completed in a browser, which Next answers by
 * following an action's redirect on the server. And a revoked
 * professional is not a stranger: a person whose only row is a revoked seat
 * signs in plainly and lands on the chooser, provisioned nothing (R-27 keeps
 * the invitation-only case for R1). The seat hop is read through the cookie
 * store stood in for below, by its base name — the real reader, unmocked.
 *
 * This file's own namespace (rule 27): ids `c1b51641-…`, slugs
 * `c1b-signin-…`, addresses `…@c1b-signin.invalid`.
 */
import { createHash } from "node:crypto";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ownerPool, plantDefaultPolicies } from "@/db/__tests__/helpers";

interface StoodIn {
  session: { userId: string; email: string } | null;
  pendingEmail: string | null;
  identity: { subject: string; email: string; issuer: string; emailVerified: boolean } | null;
  hop: { slug: string; token: string } | null;
  cookiesSet: string[];
  /** The cookie store's values by BASE name (W3: the seat hop, read by its real reader). */
  jar: Record<string, string>;
}

const stand = vi.hoisted((): StoodIn => ({
  session: null,
  pendingEmail: null,
  identity: null,
  hop: null,
  cookiesSet: [],
  jar: {},
}));

vi.mock("@/auth", () => ({
  getSession: async () =>
    stand.session === null
      ? null
      : {
          userId: stand.session.userId,
          subject: "c1b-signin",
          email: stand.session.email,
          issuer: "urn:fiamora:test",
          absoluteExpiry: 0,
          issuedAt: 0,
        },
  getPendingSignIn: async () => (stand.pendingEmail === null ? null : { email: stand.pendingEmail }),
  completeSignIn: async (code: string) => {
    if (code !== "123456" || stand.identity === null) throw new Error("the test's code was not the one issued");
    return stand.identity;
  },
  createSession: async () => ({ value: "sealed-in-test", maxAge: 60 }),
  sessionCookie: () => ({ name: "fiamora_session", options: {} }),
  identityProvider: () => ({ name: "stub" }),
  startSignIn: async () => {},
  abandonSignIn: async () => {},
  InvalidSignInCodeError: class InvalidSignInCodeError extends Error {},
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    set: (name: string) => {
      stand.cookiesSet.push(name);
    },
    get: (name: string) => {
      const value = stand.jar[name.replace(/^__Host-/, "")];
      return value === undefined ? undefined : { name, value };
    },
  }),
}));

vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`NEXT_REDIRECT ${to}`);
  },
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

vi.mock("@/app/_lib/invite-cookie", () => ({
  readInviteHop: async () => stand.hop,
}));

import SignInPage from "../page";

const id = (group: string, n: string) => `c1b51641-${group}-4000-8000-0000000000${n}`;

const TENANT = { halford: id("0001", "01"), abc: id("0001", "02") };
const SLUG = { halford: "c1b-signin-halford", abc: "c1b-signin-abc" };
const PERSON = {
  priya: id("0002", "01"),
  ivy: id("0002", "02"),
  martin: id("0002", "03"),
  ade: id("0002", "04"),
  // W3: a professional whose one seat was revoked — and nothing else, anywhere.
  rex: id("0002", "05"),
  // R1a: platform staff — a live platform seat and nothing else, anywhere.
  sam: id("0002", "06"),
};
const EMAIL = {
  priya: "priya@c1b-signin.invalid",
  ivy: "ivy@c1b-signin.invalid",
  stranger: "stranger@c1b-signin.invalid",
  invitee: "invitee@c1b-signin.invalid",
  rex: "rex@c1b-signin.invalid",
  seatInvitee: "seat-invitee@c1b-signin.invalid",
  sam: "sam@c1b-signin.invalid",
  martin: "martin@c1b-signin.invalid",
};
const ENTITY = { halford: id("0003", "01"), abc: id("0003", "02") };
const ASSET = { walkthrough: id("0004", "01"), cinecity: id("0004", "02") };
const VENUE = { id: id("0005", "01"), slug: "c1b-signin-abc-market" };
const INVITATION = id("0006", "01");
/** A SEAT INVITATION FOR THE SEAT'S INVITEE (gate chore 3, A3): the token the hop carries, its hash the row's. */
const SEAT_INVITATION = id("0008", "01");
const SEAT_TOKEN = "c1b-signin-seat-token";
const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");
const PARTICIPATION = id("0007", "01");
const TENANTS = Object.values(TENANT);

let owner: Pool;
/** The clock at `beforeAll`, for the sweep's check of tenants the flow provisioned. */
let started: Date;

/** Rows a provisioning would write — counted broadly, before and after. */
async function census() {
  const { rows } = await owner.query(
    `select (select count(*) from tenants)::int as tenants,
            (select count(*) from memberships)::int as memberships,
            (select count(*) from events where type = 'TenantCreated')::int as created`,
  );
  return rows[0] as { tenants: number; memberships: number; created: number };
}

async function sweep(): Promise<void> {
  // The tenants the flow provisioned for this file's people, captured by id
  // through their memberships before those go (as `sweep-fixtures.mjs` does).
  const { rows: owned } = await owner.query(
    `select distinct m.tenant_id from memberships m join users u on u.id = m.user_id
      where u.email like '%@c1b-signin.invalid'`,
  );
  const provisioned = owned.map((row: { tenant_id: string }) => row.tenant_id);
  const all = [...TENANTS, ...provisioned];
  for (const table of ["events", "seat_invitations", "seats", "participations", "invitations", "marketplaces", "asset_policies", "assets", "legal_entities", "memberships"]) {
    await owner.query(`delete from ${table} where tenant_id = any($1::uuid[])`, [all]);
  }
  await owner.query(`delete from tenants where id = any($1::uuid[])`, [all]);
  await owner.query(
    `delete from platform_seats where user_id in (select id from users where email like '%@c1b-signin.invalid' or id::text like 'c1b51641-%')`,
  );
  await owner.query(`delete from users where email like '%@c1b-signin.invalid' or id::text like 'c1b51641-%'`);
}

/** The code form's action, found in the element tree the page returned. */
function codeFormAction(node: ReactNode): (formData: FormData) => Promise<void> {
  const found = findForm(node);
  if (!found) throw new Error("the page rendered no form carrying a code input");
  return found;
}

function findForm(node: ReactNode): ((formData: FormData) => Promise<void>) | null {
  if (Array.isArray(node)) {
    for (const child of node) {
      const hit = findForm(child);
      if (hit) return hit;
    }
    return null;
  }
  if (!isValidElement(node)) return null;
  const element = node as ReactElement<{ children?: ReactNode; action?: unknown; name?: unknown }>;
  if (element.type === "form" && holdsInput(element.props.children, "code")) {
    if (typeof element.props.action !== "function") throw new Error("the code form's action is not a function");
    return element.props.action as (formData: FormData) => Promise<void>;
  }
  return findForm(element.props.children ?? null);
}

function holdsInput(node: ReactNode, name: string): boolean {
  if (Array.isArray(node)) return node.some((child) => holdsInput(child, name));
  if (!isValidElement(node)) return false;
  const element = node as ReactElement<{ children?: ReactNode; name?: unknown }>;
  if (element.type === "input" && element.props.name === name) return true;
  return holdsInput(element.props.children ?? null, name);
}

/**
 * Completes sign-in as `email`, through the page's own form, and returns where
 * it sent the browser. `flow` is the page's query parameter, as the link the
 * invitee followed sets it — the hidden field it becomes is read back from the
 * rendered markup, never written by this test.
 */
async function complete(email: string, flow?: "invite" | "seat"): Promise<{ landed: string; carried: Record<string, string> }> {
  stand.pendingEmail = email;
  stand.identity = { subject: `c1b-signin:${email}`, email, issuer: "urn:fiamora:test", emailVerified: true };
  const page = await SignInPage({ searchParams: Promise.resolve(flow ? { sent: "1", flow } : { sent: "1" }) });

  const html = renderToStaticMarkup(page);
  const forms = html.split("<form").slice(1).map((rest) => rest.slice(0, rest.indexOf("</form>")));
  const codeForm = forms.find((form) => form.includes('name="code"'));
  if (codeForm === undefined) throw new Error("the rendered page carries no code form");
  const carried: Record<string, string> = {};
  for (const [, name, value] of codeForm.matchAll(/<input[^>]*type="hidden"[^>]*name="([^"]+)"[^>]*value="([^"]*)"/g)) {
    carried[name as string] = value as string;
  }
  const body = new FormData();
  for (const [name, value] of Object.entries(carried)) body.set(name, value);
  body.set("code", "123456");

  let landed: string | null = null;
  try {
    await codeFormAction(page)(body);
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    const match = /^NEXT_REDIRECT (.+)$/.exec(message);
    if (!match) throw cause;
    landed = match[1] as string;
  }
  if (landed === null) throw new Error("the completion returned instead of redirecting");
  return { landed, carried };
}

describe("sign-in's completion — the no-tenant rule and the landing (SPEC-0005 C1b)", () => {
  beforeAll(async () => {
    owner = ownerPool();
    await sweep();
    started = new Date();

    await owner.query(
      `insert into tenants (id, name, slug) values
         ($1, 'C1b Sign-in Halford Demo Ltd', $2), ($3, 'C1b Sign-in ABC Fintech Ltd', $4)`,
      [TENANT.halford, SLUG.halford, TENANT.abc, SLUG.abc],
    );
    for (const [name, userId] of Object.entries(PERSON)) {
      await owner.query(`insert into users (id, email) values ($1, $2)`, [userId, `${name}@c1b-signin.invalid`]);
    }
    await owner.query(
      `insert into memberships (tenant_id, user_id, role) values ($1, $2, 'owner'), ($3, $4, 'owner')`,
      [TENANT.halford, PERSON.martin, TENANT.abc, PERSON.ade],
    );
    await owner.query(
      `insert into legal_entities (id, tenant_id, legal_name, entity_kind, jurisdiction, registration_ref)
       values ($1, $2, 'C1b Sign-in Issuer Ltd', 'company', 'GB', 'C1B51641'),
              ($3, $4, 'C1b Sign-in Fund LP', 'fund', 'GB', 'C1B51642')`,
      [ENTITY.halford, TENANT.halford, ENTITY.abc, TENANT.abc],
    );
    await owner.query(
      `insert into assets (id, tenant_id, legal_entity_id, name, instrument_type, total_supply)
       values ($1, $2, $3, 'Walkthrough Ordinaries', 'equity_share', 5000),
              ($4, $5, $6, 'Cinecity Fund units', 'fund_unit', 100000)`,
      [ASSET.walkthrough, TENANT.halford, ENTITY.halford, ASSET.cinecity, TENANT.abc, ENTITY.abc],
    );
    // W4 (addendum 1, A): each asset's v1, as 0064 would have written it — `permit`, the platform's.
    await plantDefaultPolicies(owner, [TENANT.halford, TENANT.abc]);
    // Priya: seats at both operators and no membership anywhere — the person
    // today's fork hands a tenant to.
    await owner.query(
      `insert into seats (tenant_id, asset_id, user_id, role, granted_by) values
         ($1, $2, $3, 'mediator', $4), ($5, $6, $3, 'mediator', $7)`,
      [TENANT.halford, ASSET.walkthrough, PERSON.priya, PERSON.martin, TENANT.abc, ASSET.cinecity, PERSON.ade],
    );
    // Ivy: one participation, on ABC's venue, and nothing else.
    await owner.query(
      `insert into marketplaces (id, tenant_id, name, slug) values ($1, $2, 'C1b Sign-in ABC Market', $3)`,
      [VENUE.id, TENANT.abc, VENUE.slug],
    );
    await owner.query(
      `insert into invitations
         (id, tenant_id, marketplace_id, email, token_hash, expires_at, invited_by, status, redeemed_at, redeemed_by)
       values ($1, $2, $3, $4, 'c1b-signin-ivy', now() + interval '7 days', $5, 'redeemed', now(), $6)`,
      [INVITATION, TENANT.abc, VENUE.id, EMAIL.ivy, PERSON.ade, PERSON.ivy],
    );
    await owner.query(
      `insert into participations (id, tenant_id, marketplace_id, user_id, invitation_id)
       values ($1, $2, $3, $4, $5)`,
      [PARTICIPATION, TENANT.abc, VENUE.id, PERSON.ivy, INVITATION],
    );
    // Rex: one auditor seat at Halford, REVOKED — his only row anywhere (W3, §2's none-at-all branch).
    await owner.query(
      `insert into seats (tenant_id, asset_id, user_id, role, granted_by, revoked_at, revoked_by, note)
       values ($1, $2, $3, 'auditor', $4, now(), $4, 'engagement ended')`,
      [TENANT.halford, ASSET.walkthrough, PERSON.rex, PERSON.martin],
    );
    await owner.query(
      `insert into seat_invitations (id, tenant_id, asset_id, role, email, token_hash, expires_at, state, invited_by)
       values ($1, $2, $3, 'auditor', $4, $5, now() + interval '7 days', 'pending', $6)`,
      [SEAT_INVITATION, TENANT.halford, ASSET.walkthrough, EMAIL.seatInvitee, sha256(SEAT_TOKEN), PERSON.martin],
    );
  });

  beforeEach(() => {
    stand.session = null;
    stand.pendingEmail = null;
    stand.identity = null;
    stand.hop = null;
    stand.cookiesSet = [];
    stand.jar = {};
  });

  afterAll(async () => {
    try {
      await sweep();
      // Broader than the delete: this file's namespaces, every address under
      // its domain, and any tenant provisioned since it started that nobody
      // belongs to any more.
      const { rows } = await owner.query(
        `select (select count(*) from tenants
                  where slug like 'c1b-signin-%' or id::text like 'c1b51641-%')::int as tenants,
                (select count(*) from users
                  where email like '%@c1b-signin.invalid' or id::text like 'c1b51641-%')::int as users,
                (select count(*) from tenants t
                  where t.created_at >= $1
                    and not exists (select 1 from memberships m where m.tenant_id = t.id))::int as orphans`,
        [started],
      );
      expect(rows, "this file leaves nothing behind").toEqual([{ tenants: 0, users: 0, orphans: 0 }]);
    } finally {
      await owner.end();
    }
  });

  it("1 · Priya completes sign-in and no tenants row, no memberships row and no TenantCreated is written — she lands on the chooser", async () => {
    const before = await census();
    const { landed } = await complete(EMAIL.priya);
    expect(landed).toBe("/o");
    expect(await census()).toEqual(before);
    const { rows } = await owner.query(
      `select (select count(*) from memberships where user_id = $1)::int as memberships,
              (select count(*) from events where type = 'TenantCreated' and actor_user_id = $1)::int as created`,
      [PERSON.priya],
    );
    expect(rows).toEqual([{ memberships: 0, created: 0 }]);
    // The session was still issued: the rule is about tenants, not about her.
    expect(stand.cookiesSet).toEqual(["fiamora_session"]);
  });

  it("2 · a person with only a participation completes sign-in and nothing is provisioned — she lands on her venue", async () => {
    const before = await census();
    const { landed } = await complete(EMAIL.ivy);
    expect(landed).toBe(`/m/${VENUE.slug}`);
    expect(await census()).toEqual(before);
    const { rows } = await owner.query(`select count(*)::int as memberships from memberships where user_id = $1`, [
      PERSON.ivy,
    ]);
    expect(rows).toEqual([{ memberships: 0 }]);
  });

  it("3 · R1a — sign-in provisions nothing (R-27): a stranger completes sign-in and lands on the chooser — no tenant, no membership, no TenantCreated written", async () => {
    const before = await census();
    const { landed } = await complete(EMAIL.stranger);
    expect(landed).toBe("/o");
    expect(await census()).toEqual(before);
    const { rows } = await owner.query(
      `select (select count(*) from memberships m join users u on u.id = m.user_id where u.email = $1)::int as memberships,
              (select count(*) from events e join users u on u.id = e.actor_user_id where u.email = $1)::int as events`,
      [EMAIL.stranger],
    );
    expect(rows).toEqual([{ memberships: 0, events: 0 }]);
    // The session was still issued, and the user row made — the rule is about operators, not about them.
    expect(stand.cookiesSet).toEqual(["fiamora_session"]);
  });

  it("8 · R1a — platform staff, a live platform seat and nothing else: sign-in lands on /console, and provisions nothing", async () => {
    await owner.query(`insert into platform_seats (user_id, note) values ($1, 'the sign-in test')`, [PERSON.sam]);
    const before = await census();
    const { landed } = await complete(EMAIL.sam);
    expect(landed).toBe("/console");
    expect(await census()).toEqual(before);
  });

  it("9 · R1a — the combined case: an operator's owner who also holds a platform seat lands on his desk, as always (ruling 3.2)", async () => {
    const { rows } = await owner.query(`insert into platform_seats (user_id, note) values ($1, 'the sign-in test') returning id`, [PERSON.martin]);
    try {
      const { landed } = await complete(EMAIL.martin);
      expect(landed).toBe(`/o/${SLUG.halford}/desk`);
    } finally {
      await owner.query(`delete from platform_seats where id = $1`, [(rows[0] as { id: string }).id]);
    }
  });

  it("4 · the invitee — the marker carried by the form's own hidden field, the hop's venue, and no tenant", async () => {
    stand.hop = { slug: VENUE.slug, token: "c1b-signin-token" };
    const before = await census();
    const { landed, carried } = await complete(EMAIL.invitee, "invite");
    // The hidden field came from the rendered markup, not from this test.
    expect(carried).toEqual({ flow: "invite" });
    expect(landed).toBe(`/m/${VENUE.slug}/invest`);
    expect(await census()).toEqual(before);
  });

  it("5 · W3 — the seat invitee: the marker carried by the form's own hidden field, no tenant — and the seat accepted in ONE HOP, the asset holding it, the hop cleared (gate chore 3, R-36)", async () => {
    stand.jar.fiamora_seat_hop = SEAT_TOKEN;
    const before = await census();
    const { landed, carried } = await complete(EMAIL.seatInvitee, "seat");
    expect(carried).toEqual({ flow: "seat" });
    expect(landed).toBe(`/o/${SLUG.halford}/assets/${ASSET.walkthrough}`);
    expect(await census()).toEqual(before);
    // THE SESSION SET AND THE HOP CLEARED ON THE ONE RESPONSE that ends the acceptance.
    expect(stand.cookiesSet).toEqual(["fiamora_session", "fiamora_seat_hop"]);
    const { rows } = await owner.query(
      `select i.state, s.role, s.user_id = i.accepted_by as the_seat_is_theirs
         from seat_invitations i join seats s on s.id = i.seat_id
        where i.id = $1`,
      [SEAT_INVITATION],
    );
    expect(rows).toEqual([{ state: "accepted", role: "auditor", the_seat_is_theirs: true }]);
  });

  it("5b · gate chore 3 — a seat hop whose token names nothing: the chooser's seat_none in one hop, the hop cleared, nothing written", async () => {
    stand.jar.fiamora_seat_hop = "c1b-signin-seat-token-nobody-minted";
    const before = await census();
    const { landed } = await complete(EMAIL.seatInvitee, "seat");
    expect(landed).toBe("/o?msg=seat_none");
    expect(await census()).toEqual(before);
    expect(stand.cookiesSet).toEqual(["fiamora_session", "fiamora_seat_hop"]);
  });

  it("6 · W3 — marked for the seat with no hop held: seat_lost, never the branch that provisions", async () => {
    const before = await census();
    const { landed } = await complete(EMAIL.seatInvitee, "seat");
    expect(landed).toBe("/sign-in?error=seat_lost");
    expect(await census()).toEqual(before);
  });

  it("7 · W3 — a revoked professional is not a stranger: his plain sign-in lands on the chooser and provisions nothing", async () => {
    const before = await census();
    const { landed } = await complete(EMAIL.rex);
    expect(landed).toBe("/o");
    expect(await census()).toEqual(before);
    const { rows } = await owner.query(`select count(*)::int as memberships from memberships where user_id = $1`, [PERSON.rex]);
    expect(rows).toEqual([{ memberships: 0 }]);
  });

  it("4 · already signed in, /sign-in sends a person where their standing does — Priya to the chooser", async () => {
    stand.session = { userId: PERSON.priya, email: EMAIL.priya };
    await expect(SignInPage({ searchParams: Promise.resolve({}) })).rejects.toThrow("NEXT_REDIRECT /o");
  });
});
