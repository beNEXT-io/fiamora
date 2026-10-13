/**
 * SPEC-0005 W3 — THE INBOX, RENDERED (`/o/[slug]/inbox`; decoy (b), the page
 * half). `modules/platform/__tests__/inbox.test.ts` pins the rows, the
 * invitations, the strangers' count and the shell's count; this renders the
 * page that shows them and reads its markup (rule 15):
 *
 *   the crumb *Desk › Inbox*; each awaiting case as the Mediate tab writes it,
 *   the asset's name first — `queueRowLine`'s line word for word, with
 *   `holderWords`' hold (the order §4.9) — each a link to its case file, as
 *   the tab links; *nothing is waiting for you* where nothing is; for the
 *   owner or an admin, the heading *seat invitations pending* with the
 *   operator's pending invitations, each a link to its asset's page, and the
 *   line *settlements raised by others awaiting your verdict: n*, a link to
 *   the issuance page; and for a person with no standing, the desk's own
 *   refusal (`notFound()`, the segment saying *You hold no seat here.*).
 *
 * The page draws no header: the shell does (decoy (a)).
 *
 * TWO THINGS ARE STOOD IN FOR, as on every desk page's test: the session and
 * `next/navigation`. The page is reached at its future path by a runtime
 * `import()`, so each test fails by name until commit 5 builds it.
 *
 * THE AGES ARE THE PAGE'S OWN CLOCK against a world planted 10.85 hours before
 * the file loads — chosen so every row read here sits at least six minutes
 * from the turn of its hour.
 *
 * This file's own namespace (rule 27): ids and key bytes `1b0cba9e-…`, slugs
 * `w3-inbox-page-…`, addresses `…@w3-inbox-page.invalid`, chain codes
 * `W3INBOXP…`, names `W3 Inbox Page …`.
 */
import type { Pool } from "pg";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ownerPool } from "@/db/__tests__/helpers";
import { listIngestedForRefusal } from "@/modules/platform";
import { mediationWorld, plantDeskWorld, plantInboxWorld, plantMediationWorld, sweepDeskWorld } from "@/test/mediation-world";
import DeskNotFound from "../[slug]/desk/not-found";
import { ASSET_WORDS, INBOX_WORDS, PARTY_WORDS, SHELL_WORDS } from "../_components/words";

const who = vi.hoisted(() => ({ userId: null as string | null, email: "" }));

vi.mock("@/auth", () => ({
  getSession: async () =>
    who.userId === null
      ? null
      : { userId: who.userId, subject: "w3-inbox-page", email: who.email, issuer: "urn:fiamora:test", absoluteExpiry: 0, issuedAt: 0 },
}));

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  redirect: (to: string) => {
    throw new Error(`NEXT_REDIRECT ${to}`);
  },
}));

type Page = (props: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string>> }) => Promise<ReactElement>;

/** The Inbox's segment, at its future path (W3 commit 5). */
async function segment<M>(file: "page" | "not-found"): Promise<M> {
  const specifier = `@/app/o/[slug]/inbox/${file}`;
  return (await import(/* @vite-ignore */ specifier)) as M;
}

const W = mediationWorld(
  { prefix: "1b0cba9e", slug: "w3-inbox-page", domain: "w3-inbox-page.invalid", code: "W3INBOXP", name: "W3 Inbox Page" },
  Date.now() - 10.85 * 3_600_000,
);
type Person = keyof typeof W.people;
const S = { ...W.settlements, ...W.desk.settlements, ...W.inbox.settlements };
const H = W.tenants.halford;
/** One pending invitation on B, by Martin — the owner's heading has a row to show. */
const INVITATION = { id: "1b0cba9e-0020-4000-8000-000000000001", email: `nina@${W.ns.domain}`, at: W.at(1.0) };

let owner: Pool;

async function open(person: Person, slug = H.slug): Promise<string> {
  who.userId = W.people[person].id;
  who.email = W.people[person].email;
  const { default: InboxPage } = await segment<{ default: Page }>("page");
  return renderToStaticMarkup(await InboxPage({ params: Promise.resolve({ slug }), searchParams: Promise.resolve({}) }));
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
  [...html.matchAll(/<a\b[^>]*href="([^"]*)"[^>]*>([^<]*)<\/a>/g)].map((m): [string, string] => [
    (m[1] ?? "").replaceAll("&amp;", "&"),
    (m[2] ?? "").replaceAll("&#x27;", "'").replaceAll("&amp;", "&"),
  ]);

const hhmm = (d: Date) => d.toISOString().slice(11, 16);
const caseAt = (assetId: string, settlementId: string) => `/o/${H.slug}/assets/${assetId}?tab=mediate&case=${settlementId}`;
const REFERRED = "referred: the offering requires a mediator";

/** Three of Priya's rows, as the page must write them — the tab's line with the asset in front. */
const ROW = {
  sHoldExpired: `${W.assets.b.name} · issuance · pending · from ${W.entities.riverside.name} to ${W.people.ivy.email} · 30 tokens · £75.00 · ${REFERRED} · age 8 h · hold expired ${hhmm(W.desk.holds.expired.expiresAt)} UTC — Priya P.`,
  sHeld: `${W.assets.b.name} · issuance · pending · from ${W.entities.riverside.name} to Tom T. · 20 tokens · £50.00 · ${REFERRED} · age 8 h · held by Priya P. until ${hhmm(W.desk.holds.live.expiresAt)} UTC — awaiting documents`,
  sA1: `${W.assets.a.name} · issuance · pending · from ${W.entities.walkthrough.name} to Tom T. · 100 tokens · £150.00 · ${REFERRED} · age 4 h · not held`,
} as const;

describe("W3 (b) — /o/[slug]/inbox, rendered", () => {
  beforeAll(async () => {
    owner = ownerPool();
    await plantMediationWorld(owner, W);
    await plantDeskWorld(owner, W);
    await plantInboxWorld(owner, W);
    await owner.query(
      `insert into seat_invitations (id, tenant_id, asset_id, role, email, token_hash, expires_at, state, invited_by, invited_at)
       values ($1, $2, $3, 'auditor', $4, $5, now() + interval '7 days', 'pending', $6, $7)`,
      [INVITATION.id, H.id, W.assets.b.id, INVITATION.email, "ab".repeat(32), W.people.martin.id, INVITATION.at],
    );
  });

  afterAll(async () => {
    try {
      const left = await sweepDeskWorld(owner, W);
      expect(Object.entries(left).filter(([, n]) => n !== 0), "this file leaves nothing behind, counted by its marks").toEqual([]);
    } finally {
      await owner.end();
    }
  });

  it("lists what awaits Priya across A and B — the crumb, then each case as the tab writes it with its asset first, each a link to its case file", async () => {
    const html = await open("priya");
    const said = words(html);
    expect(said.slice(0, 3)).toEqual([ASSET_WORDS.desk, ASSET_WORDS.crumb, SHELL_WORDS.inbox]);
    expect(said.slice(3, 4)).toEqual([ROW.sHoldExpired]);
    expect(said).toContain(ROW.sHeld);
    expect(said[said.length - 1]).toBe(ROW.sA1);
    // EVERY ROW A LINK TO ITS CASE, in the Inbox's order — and the crumb's one link before them.
    const order = [S.sHoldExpired, S.sReferred, S.sHeld, S.sLapsed, S.sRefuseTarget, S.sDeadAttempt, S.sLapseAfterHold];
    expect(anchors(html).map(([href]) => href)).toEqual([
      `/o/${H.slug}/desk`,
      ...order.map((s) => caseAt(W.assets.b.id, s.id)),
      caseAt(W.assets.a.id, S.sA1.id),
    ]);
    // THE NEGATIVE SWEEP: E's case, A's rejected and INVEST-born ones, ABC's — none of them here.
    for (const decoy of [S.sInboxE, S.sInboxRejected, S.sInboxCarries, S.sC1]) expect(html).not.toContain(decoy.id);
    expect(html).not.toContain(W.assets.e.name);
    // A seat holder is offered neither of the operator's two lines.
    expect(html).not.toContain(INBOX_WORDS.invitations);
    expect(html).not.toContain(INBOX_WORDS.strangers);
    expect(html).not.toContain(INBOX_WORDS.nothing);
  });

  it("withholds the grounds on a mediator's own case — Tom's held order reads the hold's who and when, never its why", async () => {
    const said = words(await open("tom"));
    expect(said).toContain(
      `${W.assets.b.name} · issuance · pending · from ${W.entities.riverside.name} to Tom T. · 20 tokens · £50.00 · ${REFERRED} · age 8 h · held by Priya P. until ${hhmm(W.desk.holds.live.expiresAt)} UTC — ${PARTY_WORDS.reason}`,
    );
    expect(said.join("\n")).not.toContain("awaiting documents");
  });

  it("gives the owner the cases he mediates, then the seat invitations pending and the strangers' line — each a link", async () => {
    const html = await open("martin");
    const said = words(html);
    const strangers = (await listIngestedForRefusal(H.id)).length;
    const invitationLine = `${W.assets.b.name} · ${INVITATION.email} · auditor · invited by ${W.people.martin.email} · age 9 h`;
    const strangersLine = `${INBOX_WORDS.strangers}: ${strangers}`;
    expect(said).toContain(INBOX_WORDS.invitations);
    expect(said.slice(said.indexOf(INBOX_WORDS.invitations))).toEqual([INBOX_WORDS.invitations, invitationLine, strangersLine]);
    expect(anchors(html)).toEqual([
      [`/o/${H.slug}/desk`, ASSET_WORDS.desk],
      [caseAt(W.assets.e.id, S.sInboxE.id), expect.stringMatching(new RegExp(`^${W.assets.e.name} · issuance · pending · `))],
      [caseAt(W.assets.a.id, S.sA1.id), expect.stringMatching(new RegExp(`^${W.assets.a.name} · issuance · pending · `))],
      [`/o/${H.slug}/assets/${W.assets.b.id}`, invitationLine],
      [`/o/${H.slug}/issuance`, strangersLine],
    ]);
    // The token's hash and the invitation's id are no reader's business.
    expect(html).not.toContain("ab".repeat(32));
    expect(html).not.toContain(INVITATION.id);
  });

  it("tells an auditor and a plain member that nothing is waiting — and nothing else", async () => {
    for (const person of ["ivy", "lee"] as const) {
      const html = await open(person);
      expect(words(html), person).toEqual([ASSET_WORDS.desk, ASSET_WORDS.crumb, SHELL_WORDS.inbox, INBOX_WORDS.nothing]);
    }
  });

  it("refuses a person with no standing at the slug in the desk's own sentence — Ade at Halford, Priya at a slug that is nobody's", async () => {
    await expect(open("ade")).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(open("priya", "w3-inbox-page-nobody")).rejects.toThrow("NEXT_NOT_FOUND");
    const { default: NotFound } = await segment<{ default: () => ReactElement }>("not-found");
    expect(renderToStaticMarkup(createElement(NotFound))).toBe(renderToStaticMarkup(<DeskNotFound />));
  });

  it("is rendered on demand and never indexed, as every desk page", async () => {
    const page = await segment<{ dynamic: string; metadata: { robots: { index: boolean; follow: boolean } } }>("page");
    expect(page.dynamic).toBe("force-dynamic");
    expect(page.metadata.robots).toEqual({ index: false, follow: false });
  });
});
