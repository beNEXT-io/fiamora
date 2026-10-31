/**
 * SPEC-0005 DESK CHORE 4 — THE ASSET'S ORDERS AND SETTLEMENTS TABS, RENDERED
 * (the order §3; addendum 1 §2), on the mediation world, which carries what
 * `asset-page.test.tsx`'s world does not: three offerings on B with their
 * orders, and settlements others raised in B, E, F and C — awaiting a verdict
 * and judged. With the desk world and the Inbox world, as the shell's test
 * plants them: the Inbox world's memberships make Martin the operator's owner.
 *
 *   THE ORDERS TAB: every order across the asset's offerings, NEWEST FIRST —
 *   one merged list, not one list per offering — each row its offering, the
 *   investor's address, the tokens, the status and the day it was placed, a
 *   link to the order's page beneath the asset. The expectation is read from
 *   the database itself (rule 15), and the read the tab must not be is shown
 *   to differ from it: grouped by offering, the same orders read in another
 *   order (rule 16 — the decoy is shown to win).
 *
 *   DESK CHORE 5 (the brief §3.7): the list is a TABLE — Placed · Offering ·
 *   Investor · Tokens · Amount · Status — every cell checked against the
 *   database row it came from, the amount through the ledger's formatter, and
 *   each row's evidence one step away; the tab carries the count of all B's
 *   orders, from the database.
 *
 *   THE SETTLEMENTS TAB (desk chore 8c, §3.1): THIS asset's every settlement,
 *   one card, for its three readers — the operator's owner or an admin, the
 *   mediator seat, the auditor seat — each row a link to its case, a
 *   stranger's settlement awaiting our verdict amber for the operator; and
 *   none of another asset's. The expectation is the module's own queue; the
 *   decoys (E's, F's and ABC's C's) are shown to be in the operator's
 *   tenant-wide reads before they are shown to be absent from the tab.
 *
 * THREE THINGS ARE STOOD IN FOR, as on every desk page's test: the session,
 * `next/navigation` and the cookie store. The page and the database are real.
 *
 * This file's own namespace (rule 27): ids and key bytes `dc4fab50-…`, slugs
 * `dc4-tabs-…`, addresses `…@dc4-tabs.invalid`, chain codes `DC4TABS…`, names
 * `DC4 Tabs …`.
 */
import type { Pool } from "pg";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ownerPool } from "@/db/__tests__/helpers";
import { formatMoney, moneyFromMinorUnits, multiplyMoney } from "@/modules/ledger";
import { listIngestedForRefusal, listJudgedExternal, listMediationQueue, resolveDesk } from "@/modules/platform";
import { cardOf, hrefsOf, tableOf } from "@/test/markup";
import { mediationWorld, plantDeskWorld, plantInboxWorld, plantMediationWorld, sweepDeskWorld } from "@/test/mediation-world";
import { ASSET_WORDS, TABLE_WORDS, day, num } from "../_components/words";

const who = vi.hoisted(() => ({ userId: null as string | null, email: "" }));

vi.mock("@/auth", () => ({
  getSession: async () =>
    who.userId === null
      ? null
      : { userId: who.userId, subject: "dc4-tabs", email: who.email, issuer: "urn:fiamora:test", absoluteExpiry: 0, issuedAt: 0 },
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

import AssetPage from "../[slug]/assets/[assetId]/page";

const W = mediationWorld({ prefix: "dc4fab50", slug: "dc4-tabs", domain: "dc4-tabs.invalid", code: "DC4TABS", name: "DC4 Tabs" }, Date.now() - 10 * 3_600_000);
type Person = keyof typeof W.people;
const H = W.tenants.halford;
const B = W.assets.b;

/** The tabs' words, read from their home. */
const TAB = ASSET_WORDS.tabs;

let owner: Pool;

async function open(person: Person, assetId: string, query: Record<string, string>): Promise<string> {
  who.userId = W.people[person].id;
  who.email = W.people[person].email;
  return renderToStaticMarkup(await AssetPage({ params: Promise.resolve({ slug: H.slug, assetId }), searchParams: Promise.resolve(query) }));
}

const words = (html: string) =>
  html
    .replace(/<script\b[\s\S]*?<\/script>/g, "")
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

/** The open tab's body: everything after the tab strip. */
const body = (html: string) => {
  const start = html.indexOf('<nav aria-label="Tabs"');
  expect(start, "the tabs").toBeGreaterThanOrEqual(0);
  return html.slice(html.indexOf("</nav>", start) + "</nav>".length);
};

const actionForms = (html: string) =>
  html
    .split("<form")
    .slice(1)
    .map((rest) => rest.slice(0, rest.indexOf("</form>")));


const orderAt = (assetId: string, orderId: string) => `/o/${H.slug}/assets/${assetId}/orders/${orderId}`;

describe("desk chore 4 — the asset's Orders and Settlements tabs, on the mediation world", () => {
  beforeAll(async () => {
    owner = ownerPool();
    await plantMediationWorld(owner, W);
    await plantDeskWorld(owner, W);
    // THE INBOX WORLD'S MEMBERSHIPS make Martin the operator's owner: the Settlements tab is the owner's or an admin's.
    await plantInboxWorld(owner, W);
  });

  afterAll(async () => {
    try {
      const left = await sweepDeskWorld(owner, W);
      expect(Object.entries(left).filter(([, n]) => n !== 0), "this file leaves nothing behind, counted by its marks").toEqual([]);
    } finally {
      await owner.end();
    }
  });

  it("the Orders tab is a table of every order across B's offerings, newest first — one list, not one per offering — each row its evidence one step away, and the tab says how many (desk chore 4; desk chore 5)", async () => {
    // THE TRUTH, FROM THE DATABASE: B's orders across all its offerings, newest first, with what each row says.
    const { rows } = await owner.query<{
      id: string;
      offering: string;
      name: string;
      email: string;
      tokens: string;
      price: string;
      currency: string;
      status: string;
      created_at: Date;
    }>(
      `select o.id, o.offering_id as offering, f.name, u.email, o.tokens::text as tokens, o.price_per_token_minor::text as price,
              o.currency, o.status, o.created_at
         from orders o join offerings f on f.id = o.offering_id
         join participations p on p.id = o.participation_id join users u on u.id = p.user_id
        where f.asset_id = $1 order by o.created_at desc, o.id desc`,
      [B.id],
    );
    const offerings = new Set(rows.map((row) => row.offering));
    expect(offerings.size, "B carries orders under more than one offering").toBeGreaterThan(1);
    // THE DECOY WINS UNLESS THE TAB MERGES: grouped by offering, the same orders read in another order.
    const grouped = [...offerings].flatMap((offering) => rows.filter((row) => row.offering === offering).map((row) => row.id));
    expect(grouped, "a per-offering read would differ from the merged one").not.toEqual(rows.map((row) => row.id));
    // AND THE STATUSES DIVERGE: more than one stored word among them, so a pill that printed one word for all would say so.
    expect(new Set(rows.map((row) => row.status)).size, "B's orders carry more than one status").toBeGreaterThan(1);

    const html = await open("martin", B.id, { tab: "orders" });
    // THE COUNT ON THE TAB, from the database — every order of B's, never the list's page.
    expect(html).toContain(`>${TAB.orders} · ${rows.length}</a>`);
    const table = tableOf(body(html));
    expect(table?.heads, "the Orders table's columns").toEqual([...TABLE_WORDS.orders]);
    // EACH ROW SAYS what it is: placed (the day), the offering, the investor's address, the tokens, the amount through the ledger, the stored word.
    expect(table?.rows.map((row) => row.cells)).toEqual(
      rows.map((row) => [
        day(row.created_at),
        row.name,
        row.email,
        num(BigInt(row.tokens)),
        formatMoney(multiplyMoney(moneyFromMinorUnits(BigInt(row.price), row.currency), BigInt(row.tokens))),
        row.status,
      ]),
    );
    // EACH ROW'S EVIDENCE IS ONE STEP AWAY, and its offering's page beside it (the charter's §2a rule 1).
    for (const [i, row] of rows.entries()) {
      expect(hrefsOf(table!.rows[i]!.html), row.id).toEqual(expect.arrayContaining([orderAt(B.id, row.id), `/o/${H.slug}/assets/${B.id}/offerings/${row.offering}`]));
    }
    expect(table?.rows.map((row) => row.html).join("")).not.toContain("font-mono");
    // Nothing of another asset's orders: A's referred order is A's.
    expect(html).not.toContain(W.orders.oA1.id);
  });

  it("the Settlements tab is B's every settlement, one card — each row a link to its case, the strangers awaiting our verdict amber for the operator — and none of E's, F's or ABC's (desk chore 8c, §3.1, §0.4)", async () => {
    // THE OPERATOR'S READS NAME OTHER ASSETS' SETTLEMENTS — the decoys a tenant-wide read would show.
    const awaiting = await listIngestedForRefusal(H.id);
    const judged = await listJudgedExternal(H.id);
    const others = [...awaiting, ...judged].filter((row) => row.settlement.assetId !== B.id);
    expect(others.length, "another asset's settlements are in the operator's reads").toBeGreaterThan(0);
    // THE QUEUE, as the platform reads it for Martin: B's every settlement, oldest first.
    const queue = (await listMediationQueue(await resolveDesk(W.people.martin.id, H.slug), B.id, W.people.martin.id)).rows;
    const strangers = queue.filter((row) => row.kind === "external" && row.verdict === null);
    expect(strangers.length, "B holds strangers' settlements awaiting our verdict").toBeGreaterThan(0);
    expect(queue.some((row) => row.kind === "external" && row.verdict !== null), "and strangers' settlements judged").toBe(true);

    const html = await open("martin", B.id, { tab: "settlements" });
    const tab = body(html);
    const card = cardOf(tab, "Settlements");
    const table = tableOf(card);
    // ONE ROW EACH, IN THE QUEUE'S ORDER — the case one step away from its Settlement cell.
    expect(table?.rows.map((row) => hrefsOf(row.html))).toEqual(queue.map((row) => [`/o/${H.slug}/assets/${B.id}/cases/${row.settlementId}`]));
    // THE STRANGER'S ROW BY ITS READER (§0.4): Martin holds the operator — amber, his to judge.
    for (const row of strangers) {
      const at = queue.indexOf(row);
      const verdict = table!.rows[at]!.html.match(/<td\b[^>]*>([\s\S]*?)<\/td>/g)?.[4] ?? "";
      expect(table!.rows[at]!.cells[4], row.settlementId).toBe("raised by others — awaiting your verdict");
      expect(verdict, row.settlementId).toContain("text-amber-800");
    }
    for (const row of others) {
      expect(tab, row.settlement.id).not.toContain(row.settlement.id);
      if (row.settlement.settlementRef) expect(tab, row.settlement.id).not.toContain(row.settlement.settlementRef.slice(2, 12));
    }
    // RULE 2: THE TAB MOUNTS NO FORM, and the two tables of 8a are gone — the refusal is the case page's link now.
    expect(actionForms(tab)).toEqual([]);
    expect(hrefsOf(tab).filter((href) => href.endsWith("/refuse"))).toEqual([]);
    expect(words(tab)).not.toContain("Awaiting your verdict");
    expect(words(tab)).not.toContain("Refused");
  });

  it("Orders is the issuer's and the operator's; Settlements its three readers' — a mediator on B opens Settlements and not Orders; a plain member opens neither (desk chore 8c, §0.3)", async () => {
    const orders = await open("priya", B.id, { tab: "orders" });
    expect(orders).toMatch(new RegExp(`<a [^>]*aria-current="page"[^>]*>${TAB.overview}</a>`));
    expect(anchors(body(orders)).filter(([href]) => href.includes("/orders/"))).toEqual([]);
    const settlements = await open("priya", B.id, { tab: "settlements" });
    expect(settlements).toMatch(new RegExp(`<a [^>]*aria-current="page"[^>]*>${TAB.settlements}</a>`));
    expect(tableOf(cardOf(body(settlements), "Settlements"))?.rows.length).toBeGreaterThan(0);
    // LEE IS A PLAIN MEMBER: no seat, not the operator's owner or an admin — Overview, and nothing of the queue.
    const lee = await open("lee", B.id, { tab: "settlements" });
    expect(lee).toMatch(new RegExp(`<a [^>]*aria-current="page"[^>]*>${TAB.overview}</a>`));
    expect(words(lee)).toContain("Settlements · owner, mediator or auditor");
    expect(hrefsOf(body(lee)).filter((href) => href.includes("/cases/"))).toEqual([]);
  });

  /**
   * DESK CHORE 9 (the order §0.4; ruling 9.3; addendum 1, E): SIX TABS, AS EACH READER SEES THE ROW — Holders between
   * Orders and Settlements, live for the owner or an admin, the issuer seat or the auditor seat; the ghosts in 9.3's
   * words. B carries no on-chain id in this file's world, so a live Holders carries no count (addendum 1, A); the
   * list tabs' counts are read as `n`.
   */
  it("six tabs by standing, rendered — the owner, a mediator and auditor, a plain member, the mediator alone (desk chore 9)", async () => {
    const row = async (person: Person, assetId: string) => {
      const html = await open(person, assetId, {});
      const start = html.indexOf('<nav aria-label="Tabs"');
      return words(html.slice(start, html.indexOf("</nav>", start))).map((label) => label.replace(/ · \d+$/, " · n"));
    };
    expect(await row("martin", B.id)).toEqual(["Overview", "Offerings · n", "Orders · n", "Holders", "Settlements", "Audit · no seat"]);
    expect(await row("priya", B.id)).toEqual(["Overview", "Offerings · issuer or admin", "Orders · issuer or admin", "Holders", "Settlements", "Audit"]);
    expect(await row("lee", B.id)).toEqual([
      "Overview",
      "Offerings · issuer or admin",
      "Orders · issuer or admin",
      "Holders · issuer, auditor or admin",
      "Settlements · owner, mediator or auditor",
      "Audit · no seat",
    ]);
    expect(await row("kai", W.assets.a.id)).toEqual([
      "Overview",
      "Offerings · issuer or admin",
      "Orders · issuer or admin",
      "Holders · issuer, auditor or admin",
      "Settlements",
      "Audit · no seat",
    ]);
  });
});
