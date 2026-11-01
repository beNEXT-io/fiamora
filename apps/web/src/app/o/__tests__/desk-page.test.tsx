/**
 * SPEC-0005 C1a — THE DESK'S ROUTE, RENDERED (`/o/[slug]/desk`); C1b — AS CARDS.
 *
 * `seats.test.ts` proves the resolver and `desk.test.ts` the cards. This
 * proves the page that joins them: session → `resolveDesk` → `listDeskCards`
 * → the header, the charter's sentence and the cards, or the empty desk's
 * sentence. The page is called as the function it is and its markup read
 * (RENDERED, NOT MAPPED — rule 15), against rows planted for it; the words are
 * read from `_components/words.ts`, their one home.
 *
 * TWO THINGS ARE STOOD IN FOR, and only these two: the session (`@/auth`
 * reads a cookie, and there is no request here) and `next/navigation`, whose
 * `redirect()` and `notFound()` work by throwing — the stand-ins throw too, so
 * the page's control flow is the one Next gives it. `@/modules/platform` and
 * the database are the real ones.
 *
 * WHAT THIS DOES NOT SEE: the Flight payload, and the HTTP status. Static
 * markup is the page's pixels, not its source (rule 19), and a 404 is Next's
 * to send. Both are read over HTTP by `scripts/shots.mjs`, against the
 * fixture.
 *
 * THE PAIRS THAT DIVERGE (rule 20): the asset here is tokenised and the one
 * elsewhere is not, so both of a card's chain lines are proven. (The header's
 * fallback to the address, proven here both ways until W3, is the shell's:
 * `shell.test.tsx` reads Martin by his address and Priya by her name.)
 *
 * C1c (test 8 of its brief): a card's title is a link to the asset's page,
 * `/o/<slug>/assets/<id>`, and nothing else on a card is a link — asserted
 * as the page's anchors, all of them, so a second link anywhere fails it.
 *
 * DESK CHORE 1 (the order §4.5; addendum 1, item 21): the desk gains two
 * plain links after the cards — Issuance · Marketplaces — for the operator's
 * owner or an admin, and for nobody else: not a seat, not a plain member.
 * ("member" in this file is the owner, as C1a named her; `admin` and
 * `plainMember` are desk chore 1's.)
 *
 * W3 (the order §4.1; decoy (a)): the header — the operator, the person,
 * *Sign out* — and the row are the SHELL's, drawn by `app/o/[slug]/layout.tsx`
 * around every page under the slug; this page draws the sentence and the
 * cards and nothing above them, and `shell.test.tsx` owns the header from
 * here. The desk's two links after the cards are gone, moved up into the
 * row: no reader is offered them here, the owner included.
 *
 * DESK CHORE 3 (the brief §5–§6; the order §5–§7): the Desk absorbs the
 * Inbox. The page gains its heading — *Desk*, the charter's sentence as its
 * facts — then *Awaiting you* and the queue the Inbox drew, moved not
 * rewritten (each case as the Mediate tab writes it, a link to its case file;
 * *nothing is waiting for you* where nothing is; for the owner or an admin the
 * pending seat invitations and the strangers' line, a link to the issuance
 * page where that act lives), then *Your seats, by asset* and the cards as
 * they were. `/inbox` is gone: a permanent redirect to `/desk`. The Inbox's
 * six cases moved here from `inbox-page.test.tsx`, on W3's Inbox world in
 * that file's namespace, which this file now holds beside its own.
 *
 * DESK CHORE 4 (addendum 1 §1.1): the strangers' line leads to the entities
 * list, where each asset's card says *Settlements awaiting · n* and leads to
 * its Settlements tab — the refusal queue is per asset now, and the long
 * issuance page that held it answers a redirect. The Desk's words do not
 * change; the address does.
 *
 * This file's own namespaces (rule 27): ids `de5cde5c-…`, slugs `desk-page-…`,
 * addresses `…@desk-page.invalid`, the chain code `DESKPAGE`; and, for the
 * Inbox's cases, ids and key bytes `1b0cba9e-…`, slugs `w3-inbox-page-…`,
 * addresses `…@w3-inbox-page.invalid`, chain codes `W3INBOXP…`, names
 * `W3 Inbox Page …`.
 */
import type { Pool } from "pg";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ownerPool, plantDefaultPolicies } from "@/db/__tests__/helpers";
import { awaitingInOrder, inboxFor, listIngestedForRefusal, resolveDesk } from "@/modules/platform";
import { mediationWorld, plantDeskWorld, plantInboxWorld, plantMediationWorld, sweepDeskWorld } from "@/test/mediation-world";
import {
  ASSET_WORDS,
  CARD_WORDS,
  DESK_SENTENCE,
  DESK_WORDS,
  INBOX_WORDS,
  ISSUER_WORDS,
  PARTY_WORDS,
  SHELL_WORDS,
} from "../_components/words";

/** The shell's sign-out form — drawn by the layout, never by a page under it (W3). */
const SIGN_OUT_FORM = 'action="/api/auth/sign-out"';

const who = vi.hoisted(() => ({ userId: null as string | null, email: "" }));

vi.mock("@/auth", () => ({
  getSession: async () =>
    who.userId === null
      ? null
      : {
          userId: who.userId,
          subject: "desk-page",
          email: who.email,
          issuer: "urn:fiamora:test",
          absoluteExpiry: 0,
          issuedAt: 0,
        },
}));

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  redirect: (to: string) => {
    throw new Error(`NEXT_REDIRECT ${to}`);
  },
  permanentRedirect: (to: string) => {
    throw new Error(`NEXT_PERMANENT_REDIRECT ${to}`);
  },
}));

import DeskNotFound from "../[slug]/desk/not-found";
import DeskPage from "../[slug]/desk/page";

const id = (group: string, n: string) => `de5cde5c-${group}-4000-8000-0000000000${n}`;

const TENANT = { here: id("0001", "01"), elsewhere: id("0001", "02") };
const SLUG = { here: "desk-page-here", elsewhere: "desk-page-elsewhere", nowhere: "desk-page-nowhere" };
const NAME = { here: "Desk Page Here Ltd", elsewhere: "Desk Page Elsewhere Ltd" };
const PERSON = {
  holder: id("0002", "01"),
  member: id("0002", "02"),
  stranger: id("0002", "03"),
  admin: id("0002", "04"),
  plainMember: id("0002", "05"),
};
const EMAIL = {
  holder: "holder@desk-page.invalid",
  member: "member@desk-page.invalid",
  stranger: "stranger@desk-page.invalid",
  admin: "admin@desk-page.invalid",
  plainMember: "plain-member@desk-page.invalid",
};
const ENTITY = { here: id("0003", "01"), elsewhere: id("0003", "02") };
const ASSET = { here: id("0004", "01"), elsewhere: id("0004", "02") };
const CHAIN = { here: id("0005", "01"), code: "DESKPAGE", onChainAssetId: 7 };
const TENANTS = Object.values(TENANT);
const PEOPLE = Object.values(PERSON);

const REFUSAL = "You hold no seat here.";
const EMPTY_DESK = "You belong to this operator but hold no seat on any of its assets.";

/**
 * THE GATEWAY'S ROW, THIS FILE'S OWN (chain chore 3; addendum 1, K5; rule 17):
 * `chain_service_status` is global and the Desk now reads it, so every case
 * here reads a row this file planted — fresh, the newest heartbeat, which the
 * read takes (`observation()` orders by it) — never whatever another file left.
 */
const PULSE = "desk-page";
/** 30 October's halt, as the watcher raised it. */
const HALT_TEXT =
  "HALTED: block 26495436 executed under runtime 8001030 — neither vendored 8001020 nor a proven-compatible prior spec; fix: vendor-metadata against 8001030, prove the roster's layouts, commit both";
const AMBER = "text-amber-800";

/** A fresh pulse under this file's instance — and, given hours, a halt that old at block 26,495,435. */
async function pulse(pool: Pool, haltHoursAgo: number | null = null): Promise<void> {
  const halt = haltHoursAgo === null ? [null, null, null] : [new Date(Date.now() - haltHoursAgo * 3_600_000), "26495435", HALT_TEXT];
  await pool.query(
    `insert into chain_service_status (instance, heartbeat_at, updated_at, watch_halted_at, watch_halt_block, watch_halt_text)
     values ($1, now(), now(), $2, $3, $4)
     on conflict (instance) do update set heartbeat_at = now(), updated_at = now(),
       watch_halted_at = excluded.watch_halted_at, watch_halt_block = excluded.watch_halt_block, watch_halt_text = excluded.watch_halt_text`,
    [PULSE, ...halt],
  );
}

let owner: Pool;

async function sweep(): Promise<void> {
  for (const table of ["chain_assets", "seats", "asset_policies", "assets", "legal_entities", "memberships"]) {
    await owner.query(`delete from ${table} where tenant_id = any($1::uuid[])`, [TENANTS]);
  }
  await owner.query(`delete from tenants where id = any($1::uuid[])`, [TENANTS]);
  await owner.query(`delete from users where id = any($1::uuid[])`, [PEOPLE]);
  await owner.query(`delete from chain_service_status where instance = $1`, [PULSE]);
}

/** Opens the desk as `person` — null is nobody — and returns its markup. */
async function open(person: keyof typeof PERSON | null, slug: string): Promise<string> {
  who.userId = person === null ? null : PERSON[person];
  who.email = person === null ? "" : EMAIL[person];
  return renderToStaticMarkup(await DeskPage({ params: Promise.resolve({ slug }) }));
}

/** Everything a reader sees, tag by tag, with the markup taken away. */
const words = (html: string) =>
  html
    .replace(/<[^>]+>/g, "\n")
    .replaceAll("&#x27;", "'")
    .replaceAll("&quot;", '"')
    .replaceAll("&amp;", "&")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

/** Every anchor on the page: its href and its text. */
const anchors = (html: string) =>
  [...html.matchAll(/<a\b[^>]*href="([^"]*)"[^>]*>([^<]*)<\/a>/g)].map((m): [string, string] => [
    (m[1] ?? "").replaceAll("&amp;", "&"),
    (m[2] ?? "").replaceAll("&#x27;", "'").replaceAll("&amp;", "&"),
  ]);

/** The Desk's head and its first heading, as every reader sees them (desk chore 3). */
const HEAD = [SHELL_WORDS.desk, DESK_SENTENCE];

describe("/o/[slug]/desk — the header, the sentence, the cards (SPEC-0005 C1a, C1b)", () => {
  beforeAll(async () => {
    owner = ownerPool();
    await sweep();

    await owner.query(
      `insert into tenants (id, name, slug) values ($1, $2, $3), ($4, $5, $6)`,
      [TENANT.here, NAME.here, SLUG.here, TENANT.elsewhere, NAME.elsewhere, SLUG.elsewhere],
    );
    for (const [name, userId] of Object.entries(PERSON)) {
      await owner.query(`insert into users (id, email, display_name) values ($1, $2, $3)`, [
        userId,
        EMAIL[name as keyof typeof PERSON],
        name === "member" ? "Member M." : null,
      ]);
    }
    await owner.query(
      `insert into memberships (tenant_id, user_id, role) values ($1, $2, 'owner'), ($1, $3, 'admin'), ($1, $4, 'member')`,
      [TENANT.here, PERSON.member, PERSON.admin, PERSON.plainMember],
    );
    await owner.query(
      `insert into legal_entities (id, tenant_id, legal_name, entity_kind, jurisdiction, registration_ref)
       values ($1, $2, 'Desk Page Issuer Ltd', 'company', 'GB', 'DE5C0001'),
              ($3, $4, 'Desk Page Other Issuer Ltd', 'company', 'GB', 'DE5C0002')`,
      [ENTITY.here, TENANT.here, ENTITY.elsewhere, TENANT.elsewhere],
    );
    await owner.query(
      `insert into assets (id, tenant_id, legal_entity_id, name, instrument_type, total_supply)
       values ($1, $2, $3, 'Desk Page Ordinaries', 'equity_share', 1000),
              ($4, $5, $6, 'Desk Page Elsewhere Notes', 'bond_note', 1000)`,
      [ASSET.here, TENANT.here, ENTITY.here, ASSET.elsewhere, TENANT.elsewhere, ENTITY.elsewhere],
    );
    // W4 (addendum 1, A): each asset's v1, as 0064 would have written it — `permit`, the platform's.
    await plantDefaultPolicies(owner, [TENANT.here, TENANT.elsewhere]);
    // The asset here is on the chain; the one elsewhere is not.
    await owner.query(
      `insert into chain_assets (id, tenant_id, asset_id, on_chain_asset_id, code, decimals, supply, burst_state)
       values ($1, $2, $3, $4, $5, 0, 1000, 'complete')`,
      [CHAIN.here, TENANT.here, ASSET.here, CHAIN.onChainAssetId, CHAIN.code],
    );
    // THE HOLDER'S SEAT ELSEWHERE GOES FIRST — the same person, the other
    // tenant — and the auditor's seat before the mediator's, so a card that
    // reads its roles in grant order says "auditor · mediator".
    for (const [tenantId, assetId, role] of [
      [TENANT.elsewhere, ASSET.elsewhere, "mediator"],
      [TENANT.here, ASSET.here, "auditor"],
      [TENANT.here, ASSET.here, "mediator"],
    ] as const) {
      await owner.query(
        `insert into seats (tenant_id, asset_id, user_id, role, granted_by) values ($1, $2, $3, $4, $5)`,
        [tenantId, assetId, PERSON.holder, role, PERSON.member],
      );
    }
    // A LIVE GATEWAY, AND QUIET (chain chore 3): every case below reads the normal state unless it plants otherwise.
    await pulse(owner);
  });

  afterAll(async () => {
    try {
      await sweep();
      const { rows } = await owner.query(
        `select (select count(*) from tenants where slug like 'desk-page-%')::int as tenants,
                (select count(*) from users where email like '%@desk-page.invalid')::int as users,
                (select count(*) from chain_assets where code = $1)::int as chain,
                (select count(*) from chain_service_status where instance like 'desk-page%')::int as pulse`,
        [CHAIN.code],
      );
      expect(rows, "this file leaves nothing behind").toEqual([{ tenants: 0, users: 0, chain: 0, pulse: 0 }]);
    } finally {
      await owner.end();
    }
  });

  it("sends a visitor with no session to sign in, before anything about the slug is decided", async () => {
    await expect(open(null, SLUG.here)).rejects.toThrow("NEXT_REDIRECT /sign-in");
    await expect(open(null, SLUG.nowhere)).rejects.toThrow("NEXT_REDIRECT /sign-in");
  });

  it("renders the sentence and one card per asset held here — issuer of record, instrument, supply, the chain, the pills — and nothing else: the header is the shell's (W3)", async () => {
    const html = await open("holder", SLUG.here);
    // DESK CHORE 3: the page's own heading and facts, then what awaits — nothing here — then the cards.
    expect(html).toMatch(new RegExp(`<h1[^>]*>${SHELL_WORDS.desk}</h1>`));
    expect(words(html)).toEqual([
      ...HEAD,
      DESK_WORDS.awaiting,
      INBOX_WORDS.nothing,
      DESK_WORDS.seats,
      "Desk Page Ordinaries",
      `Desk Page Issuer Ltd · ordinary shares · ${CARD_WORDS.supply} 1,000 · ${CARD_WORDS.chainAsset} #${CHAIN.onChainAssetId} · ${CHAIN.code}`,
      "mediator",
      "·",
      "auditor",
    ]);
    // THE SEAT ROLES IN THE ONE PILL (desk chore 5; the charter's §2a rule 5): the stored word, one style — the Desk's pill is the pill.
    for (const role of ["mediator", "auditor"]) {
      expect(html, role).toContain(`<span class="rounded-full bg-neutral-100 px-2 py-0.5 text-xs text-neutral-900">${role}</span>`);
    }
    // NO HEADER OF ITS OWN (W3): the operator's name and Sign out are the shell's.
    expect(html).not.toContain(SIGN_OUT_FORM);
    expect(html).not.toContain(NAME.here);
    // THE CARD'S TITLE IS A LINK TO THE ASSET'S PAGE, AND NOTHING ELSE ON A
    // CARD IS (SPEC-0005 C1c, test 8): one anchor on the whole page, around
    // the name, to this operator's route for this asset.
    expect(anchors(html)).toEqual([[`/o/${SLUG.here}/assets/${ASSET.here}`, "Desk Page Ordinaries"]]);

    // THE NEGATIVE SWEEP. Her seat elsewhere is hers too: it is not on this
    // page, and neither is any id this file planted — save the asset's own,
    // in its link.
    expect(html).not.toContain("Elsewhere");
    expect(html.replaceAll(ASSET.here, "")).not.toContain("de5cde5c-");

    // Elsewhere: the other issuer of record, loan notes, not yet tokenised —
    // and nothing of the chain row that belongs to the asset here.
    const elsewhere = await open("holder", SLUG.elsewhere);
    expect(words(elsewhere)).toEqual([
      ...HEAD,
      DESK_WORDS.awaiting,
      INBOX_WORDS.nothing,
      DESK_WORDS.seats,
      "Desk Page Elsewhere Notes",
      `Desk Page Other Issuer Ltd · loan notes · ${CARD_WORDS.supply} 1,000 · ${CARD_WORDS.notYetTokenised}`,
      "mediator",
    ]);
    expect(elsewhere).not.toContain(CHAIN.code);
    expect(elsewhere).not.toContain(CARD_WORDS.chainAsset);
    expect(anchors(elsewhere)).toEqual([
      [`/o/${SLUG.elsewhere}/assets/${ASSET.elsewhere}`, "Desk Page Elsewhere Notes"],
    ]);
  });

  it("opens for a member who holds no seat — the owner's queue lines, no cards, and why; nothing else", async () => {
    const html = await open("member", SLUG.here);
    // The owner ("member" in this file): nothing waits, no invitation is pending, no stranger's settlement — and no seat.
    const OWNERS = [INBOX_WORDS.invitations, ASSET_WORDS.none];
    expect(words(html)).toEqual([...HEAD, DESK_WORDS.awaiting, INBOX_WORDS.nothing, ...OWNERS, DESK_WORDS.seats, EMPTY_DESK]);
    expect(html).not.toContain("<li");
    // DESK CHORE 8c (§0.6): THE STRANGERS' COUNT LINE AND ITS LINK TO THE ENTITIES LIST ARE RETIRED — a stranger's
    // settlement awaiting the owner's verdict is a row under *Awaiting you*, and here there is none: no link at all.
    expect(anchors(html)).toEqual([]);
    expect(html).not.toContain(STRANGERS_LINE);
    expect(html).not.toContain(EMAIL.member);
  });

  it("links to no menu page in its body — the operator's pages are the menu's; and since desk chore 8c no line to the entities list, for anyone (W3; desk chore 3; desk chore 8c)", async () => {
    for (const person of ["member", "admin", "plainMember", "holder"] as const) {
      const html = await open(person, SLUG.here);
      expect(anchors(html).filter(([href]) => !href.includes("/assets/")), person).toEqual([]);
      expect(words(html), person).not.toContain(ISSUER_WORDS.issuance);
      expect(words(html), person).not.toContain(ISSUER_WORDS.marketplaces);
    }
    // An admin reads the page the owner reads; a plain member, the queue's one line and why there are no cards.
    const OWNERS = [INBOX_WORDS.invitations, ASSET_WORDS.none];
    expect(words(await open("admin", SLUG.here))).toEqual([...HEAD, DESK_WORDS.awaiting, INBOX_WORDS.nothing, ...OWNERS, DESK_WORDS.seats, EMPTY_DESK]);
    expect(words(await open("plainMember", SLUG.here))).toEqual([...HEAD, DESK_WORDS.awaiting, INBOX_WORDS.nothing, DESK_WORDS.seats, EMPTY_DESK]);
  });

  it("refuses an operator the person holds nothing in exactly as one that does not exist", async () => {
    await expect(open("stranger", SLUG.here)).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(open("stranger", SLUG.nowhere)).rejects.toThrow("NEXT_NOT_FOUND");
    // A member of one operator is a stranger at the other.
    await expect(open("member", SLUG.elsewhere)).rejects.toThrow("NEXT_NOT_FOUND");

    // And what Next renders for it is the one sentence, with nothing beside it.
    expect(words(renderToStaticMarkup(<DeskNotFound />))).toEqual([REFUSAL]);
  });

  /**
   * CHAIN CHORE 3 — THE DESK'S ONE LINE (ruling 9.1; addendum 1, D). The
   * operator's owner or an admin, where the operator has something on chain,
   * reads `The chain gateway needs a person — ⟨the findings⟩` in amber between
   * the head and *Awaiting you*; nobody else ever does; and the normal state is
   * silent (§2a rule 7).
   */
  const LINE = `${DESK_WORDS.gateway} — the watcher halted 2 h ago at block 26,495,435 — chain-derived state is stale; the fix is the gateway's README (vendor-metadata)`;
  /** The line's paragraph, whole, or null — its class read with its words. */
  const gatewayParagraph = (html: string) =>
    [...html.matchAll(/<p\b[^>]*>(?:<span[^>]*>)?([^<]*)(?:<\/span>)?<\/p>/g)].find((m) => (m[1] ?? "").startsWith(DESK_WORDS.gateway))?.[0] ?? null;

  it("says the halt to the owner and an admin, in amber, between the head and Awaiting you — chain chore 3 (ruling 9.1)", async () => {
    await pulse(owner, 2.1);
    try {
      for (const person of ["member", "admin"] as const) {
        const html = await open(person, SLUG.here);
        const said = words(html).map((line) => line.replaceAll("&#x27;", "'"));
        expect(said.slice(0, 3), `${person}: the head, then the line`).toEqual([...HEAD, LINE]);
        expect(said[3], "then what awaits").toBe(DESK_WORDS.awaiting);
        expect(gatewayParagraph(html), `${person}: amber`).toContain(AMBER);
      }
    } finally {
      await pulse(owner);
    }
  });

  it("never says it to a seat holder or a plain member, however the gateway stands — chain chore 3 (addendum 1, D)", async () => {
    await pulse(owner, 2.1);
    try {
      for (const person of ["holder", "plainMember"] as const) {
        const html = await open(person, SLUG.here);
        expect(gatewayParagraph(html), person).toBeNull();
        expect(html, person).not.toContain(DESK_WORDS.gateway);
      }
    } finally {
      await pulse(owner);
    }
  });

  it("is silent in the normal state — a fresh pulse, no halt, no failing job: no line at all (§2a rule 7)", async () => {
    await pulse(owner);
    for (const person of ["member", "admin"] as const) {
      const html = await open(person, SLUG.here);
      expect(gatewayParagraph(html), person).toBeNull();
      expect(html, person).not.toContain(DESK_WORDS.gateway);
    }
  });

  it("is silent for an operator with nothing on chain and nothing queued, under the same halt (addendum 1, D(a))", async () => {
    // AN OWNER ELSEWHERE, where the one asset is not tokenised and no job was ever raised.
    await owner.query(`insert into memberships (tenant_id, user_id, role) values ($1, $2, 'owner')`, [TENANT.elsewhere, PERSON.admin]);
    await pulse(owner, 2.1);
    try {
      const html = await open("admin", SLUG.elsewhere);
      expect(words(html).slice(0, 2), "the Desk opens for its owner").toEqual(HEAD);
      expect(gatewayParagraph(html)).toBeNull();
      expect(html).not.toContain(DESK_WORDS.gateway);
      // THE PAIR THAT DIVERGES (rule 20): the same person, the same halt, the operator with something on chain.
      expect(gatewayParagraph(await open("admin", SLUG.here))).not.toBeNull();
    } finally {
      await pulse(owner);
      await owner.query(`delete from memberships where tenant_id = $1 and user_id = $2`, [TENANT.elsewhere, PERSON.admin]);
    }
  });
});

/* ------------------------------------------------------------------ */
/* The Inbox, absorbed (W3 (b), moved here by desk chore 3)            */
/* ------------------------------------------------------------------ */

/**
 * THE INBOX'S SIX CASES, ON THE DESK (the order §6, §7). Moved from
 * `inbox-page.test.tsx` with their world, their namespace and their rows: the
 * queue reads as the Inbox read it, under *Awaiting you · n* and before
 * *Your seats, by asset*. THE AGES ARE THE PAGE'S OWN CLOCK against a world
 * planted 10.85 hours before the file loads — chosen so every row read here
 * sits at least six minutes from the turn of its hour.
 */
const W = mediationWorld(
  { prefix: "1b0cba9e", slug: "w3-inbox-page", domain: "w3-inbox-page.invalid", code: "W3INBOXP", name: "W3 Inbox Page" },
  Date.now() - 10.85 * 3_600_000,
);
type Person = keyof typeof W.people;
const S = { ...W.settlements, ...W.desk.settlements, ...W.inbox.settlements };
const H = W.tenants.halford;
/** One pending invitation on B, by Martin — the owner's heading has a row to show. */
const INVITATION = { id: "1b0cba9e-0020-4000-8000-000000000001", email: `nina@${W.ns.domain}`, at: W.at(1.0) };

let worldOwner: Pool;

async function openAs(person: Person, slug = H.slug): Promise<string> {
  who.userId = W.people[person].id;
  who.email = W.people[person].email;
  return renderToStaticMarkup(await DeskPage({ params: Promise.resolve({ slug }) }));
}

type InboxSegment = { default: (props: { params: Promise<{ slug: string }> }) => Promise<ReactElement>; dynamic: string };

/** What is left of `/inbox`: a permanent redirect to the Desk (desk chore 3). */
async function inbox(): Promise<InboxSegment> {
  const specifier = "@/app/o/[slug]/inbox/page";
  return (await import(/* @vite-ignore */ specifier)) as InboxSegment;
}

const hhmm = (d: Date) => d.toISOString().slice(11, 16);
// DESK CHORE 8a (the reading's C1): a row links to its case's own page — `?case=` is retired from the asset page.
const caseAt = (assetId: string, settlementId: string) => `/o/${H.slug}/assets/${assetId}/cases/${settlementId}`;
const assetAt = (assetId: string) => `/o/${H.slug}/assets/${assetId}`;
const REFERRED = "referred: the offering requires a mediator";
const awaiting = (n: number) => (n > 0 ? `${DESK_WORDS.awaiting} · ${n}` : DESK_WORDS.awaiting);
/** The strangers' count line desk chore 8c retired (§0.6) — spelled here for the sweeps that it never returns. */
const STRANGERS_LINE = "settlements raised by others awaiting your verdict";

/** Three of Priya's rows, as the page must write them — the tab's line with the asset in front. */
const ROW = {
  sHoldExpired: `${W.assets.b.name} · issuance · pending · from ${W.entities.riverside.name} to ${W.people.ivy.email} · 30 tokens · £75.00 · ${REFERRED} · age 8 h · hold expired ${hhmm(W.desk.holds.expired.expiresAt)} UTC — Priya P.`,
  sHeld: `${W.assets.b.name} · issuance · pending · from ${W.entities.riverside.name} to Tom T. · 20 tokens · £50.00 · ${REFERRED} · age 8 h · held by Priya P. until ${hhmm(W.desk.holds.live.expiresAt)} UTC — awaiting documents`,
  sA1: `${W.assets.a.name} · issuance · pending · from ${W.entities.walkthrough.name} to Tom T. · 100 tokens · £150.00 · ${REFERRED} · age 4 h · not held`,
} as const;

describe("/o/[slug]/desk — what awaits you, the Inbox absorbed (W3 (b); desk chore 3)", () => {
  beforeAll(async () => {
    worldOwner = ownerPool();
    await plantMediationWorld(worldOwner, W);
    await plantDeskWorld(worldOwner, W);
    await plantInboxWorld(worldOwner, W);
    await worldOwner.query(
      `insert into seat_invitations (id, tenant_id, asset_id, role, email, token_hash, expires_at, state, invited_by, invited_at)
       values ($1, $2, $3, 'auditor', $4, $5, now() + interval '7 days', 'pending', $6, $7)`,
      [INVITATION.id, H.id, W.assets.b.id, INVITATION.email, "ab".repeat(32), W.people.martin.id, INVITATION.at],
    );
    // A LIVE GATEWAY, AND QUIET (chain chore 3): Martin's Desk reads the normal state.
    await pulse(worldOwner);
  });

  afterAll(async () => {
    try {
      await worldOwner.query(`delete from chain_service_status where instance = $1`, [PULSE]);
      const left = await sweepDeskWorld(worldOwner, W);
      expect(Object.entries(left).filter(([, n]) => n !== 0), "this file leaves nothing behind, counted by its marks").toEqual([]);
    } finally {
      await worldOwner.end();
    }
  });

  it("lists what awaits Priya across A and B under *Awaiting you · 8* — each case as the tab writes it with its asset first, each a link to its case file — then her cards", async () => {
    const html = await openAs("priya");
    const said = words(html);
    expect(said.slice(0, 4)).toEqual([...HEAD, awaiting(8), ROW.sHoldExpired]);
    expect(said).toContain(ROW.sHeld);
    expect(said[said.indexOf(DESK_WORDS.seats) - 1]).toBe(ROW.sA1);
    // EVERY ROW A LINK TO ITS CASE, in the queue's order — then her two cards; no crumb before them.
    const order = [S.sHoldExpired, S.sReferred, S.sHeld, S.sLapsed, S.sRefuseTarget, S.sDeadAttempt, S.sLapseAfterHold];
    expect(anchors(html).map(([href]) => href)).toEqual([
      ...order.map((s) => caseAt(W.assets.b.id, s.id)),
      caseAt(W.assets.a.id, S.sA1.id),
      assetAt(W.assets.a.id),
      assetAt(W.assets.b.id),
    ]);
    // THE NEGATIVE SWEEP: E's case, A's rejected and INVEST-born ones, ABC's — none of them here.
    for (const decoy of [S.sInboxE, S.sInboxRejected, S.sInboxCarries, S.sC1]) expect(html).not.toContain(decoy.id);
    expect(html).not.toContain(W.assets.e.name);
    // A seat holder is offered none of the operator's: no invitations, and no stranger's settlement (desk chore 8c).
    expect(html).not.toContain(INBOX_WORDS.invitations);
    expect(html).not.toContain(STRANGERS_LINE);
    expect(html).not.toContain("raised by others · awaiting your verdict");
    expect(html).not.toContain(INBOX_WORDS.nothing);
  });

  it("withholds the grounds on a mediator's own case — Tom's held order reads the hold's who and when, never its why", async () => {
    const said = words(await openAs("tom"));
    expect(said).toContain(
      `${W.assets.b.name} · issuance · pending · from ${W.entities.riverside.name} to Tom T. · 20 tokens · £50.00 · ${REFERRED} · age 8 h · held by Priya P. until ${hhmm(W.desk.holds.live.expiresAt)} UTC — ${PARTY_WORDS.reason}`,
    );
    expect(said.join("\n")).not.toContain("awaiting documents");
  });

  it("gives the owner ONE LIST under Awaiting you — the cases he mediates and the strangers awaiting his verdict, in the queue's order across both, each a link to its case — then the seat invitations pending, then his cards; no line to the entities list (desk chore 8c, §0.6)", async () => {
    const html = await openAs("martin");
    const said = words(html);
    // THE ACT'S OWN SET (addendum 1, A2): no verdict linked, no refusal recorded — the decoy, a refusal recorded and not yet linked, in the same read.
    const queue = await listIngestedForRefusal(H.id);
    const strangers = queue.filter((row) => !row.refusalRecorded);
    expect(strangers.length, "Halford holds strangers' settlements awaiting a verdict").toBeGreaterThan(0);
    const recorded = queue.filter((row) => row.refusalRecorded);
    expect(recorded.length, "and one whose refusal is recorded, not yet linked").toBeGreaterThan(0);
    // THE ORDER IS THE PLATFORM'S ONE MAKER (`awaitingInOrder`), the queue's rule across both kinds.
    const listed = awaitingInOrder(await inboxFor(await resolveDesk(W.people.martin.id, H.slug), W.people.martin.id));
    expect(listed).toHaveLength(2 + strangers.length);
    const invitationLine = `${W.assets.b.name} · ${INVITATION.email} · auditor · invited by ${W.people.martin.email} · age 9 h`;
    // THE GATEWAY'S LINE FIRST (chain chore 3): this world plants jobs that failed in Halford's queue, and the owner is
    // told — the count the world's own, asked of the table rather than typed (rule 17).
    const failing = (await worldOwner.query<{ n: number }>(`select count(*)::int as n from chain_jobs where tenant_id = $1 and state = 'failed'`, [H.id])).rows[0]?.n ?? 0;
    expect(failing, "the world plants failed jobs in Halford's queue").toBeGreaterThan(0);
    const gatewaySaid = `${DESK_WORDS.gateway} — ${failing} job${failing === 1 ? "" : "s"} failing in the operator's queue`;
    // THE HEADING COUNTS BOTH.
    expect(said.slice(0, 4)).toEqual([...HEAD, gatewaySaid, awaiting(2 + strangers.length)]);
    expect(said.slice(said.indexOf(INBOX_WORDS.invitations), said.indexOf(DESK_WORDS.seats))).toEqual([INBOX_WORDS.invitations, invitationLine]);
    const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    expect(anchors(html)).toEqual([
      ...listed.map((row): [string, unknown] => [
        caseAt(row.assetId, row.settlementId),
        row.kind === "stranger"
          ? expect.stringMatching(new RegExp(`^${escaped(row.assetName)} · raised by others · awaiting your verdict · age \\d+ (h|min)$`))
          : expect.stringMatching(new RegExp(`^${escaped(row.assetName)} · issuance · pending · `)),
      ]),
      [assetAt(W.assets.b.id), invitationLine],
      ...(["a", "b", "d", "e"] as const).map((asset): [string, string] => [assetAt(W.assets[asset].id), W.assets[asset].name]),
    ]);
    // THE RECORDED REFUSAL IS NOT AWAITING: nowhere on the page.
    for (const row of recorded) expect(html, row.settlement.id).not.toContain(row.settlement.id);
    expect(html).not.toContain(STRANGERS_LINE);
    // The token's hash and the invitation's id are no reader's business.
    expect(html).not.toContain("ab".repeat(32));
    expect(html).not.toContain(INVITATION.id);
  });

  it("tells an auditor and a plain member that nothing is waiting — then the auditor's card, and the member's reason for none", async () => {
    const ivy = words(await openAs("ivy"));
    expect(ivy.slice(0, 6)).toEqual([...HEAD, DESK_WORDS.awaiting, INBOX_WORDS.nothing, DESK_WORDS.seats, W.assets.b.name]);
    expect(ivy[ivy.length - 1]).toBe("auditor");
    expect(words(await openAs("lee"))).toEqual([...HEAD, DESK_WORDS.awaiting, INBOX_WORDS.nothing, DESK_WORDS.seats, EMPTY_DESK]);
  });

  it("refuses a person with no standing at the slug in the desk's own sentence — Ade at Halford, Priya at a slug that is nobody's", async () => {
    await expect(openAs("ade")).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(openAs("priya", "w3-inbox-page-nobody")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(words(renderToStaticMarkup(<DeskNotFound />))).toEqual([REFUSAL]);
  });

  it("is rendered on demand and never indexed, as every desk page", async () => {
    const page = await import("../[slug]/desk/page");
    expect(page.dynamic).toBe("force-dynamic");
    expect(page.metadata.robots).toEqual({ index: false, follow: false });
  });

  it("/inbox redirects to /desk, permanently — after the session check, for anyone signed in; the Desk decides the rest", async () => {
    const { default: InboxPage, dynamic } = await inbox();
    expect(dynamic).toBe("force-dynamic");
    const visit = async (person: Person | null, slug: string) => {
      who.userId = person === null ? null : W.people[person].id;
      who.email = person === null ? "" : W.people[person].email;
      return InboxPage({ params: Promise.resolve({ slug }) });
    };
    await expect(visit(null, H.slug)).rejects.toThrow("NEXT_REDIRECT /sign-in");
    await expect(visit("priya", H.slug)).rejects.toThrow(`NEXT_PERMANENT_REDIRECT /o/${H.slug}/desk`);
    // The same answer at a slug the person stands nowhere in: the Desk refuses it, so this route discloses nothing.
    await expect(visit("ade", H.slug)).rejects.toThrow(`NEXT_PERMANENT_REDIRECT /o/${H.slug}/desk`);
    await expect(visit("priya", "w3-inbox-page-nobody")).rejects.toThrow("NEXT_PERMANENT_REDIRECT /o/w3-inbox-page-nobody/desk");
  });
});
