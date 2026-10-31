/**
 * SPEC-0005 DESK CHORE 8a — REFUSE, A PAGE OF ITS OWN
 * (`/o/[slug]/assets/[assetId]/settlements/[settlementId]/refuse`; the brief
 * §3.3, §4.5; the order §0.7, §4, §6; addendum 1, §0.7's change).
 *
 * The one act the Settlements tab offered was a button per row; it is a page
 * now, in the act pages' shape, rendered against C2's world and read from its
 * markup (RENDERED, NOT MAPPED — rule 15):
 *
 *   THE GATE: the session; the desk; the operator's owner or an admin; the
 *   asset among the desk's; THE SETTLEMENT THIS ASSET'S AND AWAITING —
 *   `listIngestedForRefusal`'s own answer, our refusal not yet recorded. Else
 *   the one 404, the operator's own pages' sentence: a seat holder; a
 *   stranger; a settlement already refused by us, or judged; an id nobody's or
 *   not one; another operator's; and ANOTHER ASSET'S, the decoy planted to win
 *   (rule 16) — the operator's queue is tenant-wide, so a pick by id from it
 *   reaches E's settlement unless the page asks whose asset it is.
 *
 *   THE PAGE: the crumb — the asset's ancestors and the asset; the heading;
 *   ruling 31's two truths said at the act; the record as a card; the one
 *   button and *Cancel* back to the tab.
 *
 *   POSTED FROM THE PAGE'S OWN MARKUP (CLAUDE.md: a test may drive a form, not
 *   supply its parts). `refuseSettlement` keeps its body and its landings, all
 *   on the tab: refused; already refused, from the page left open; and — §0.7,
 *   addendum 1 — THE THING ACTED ON IS THIS ASSET'S: a post naming B with E's
 *   settlement is not refusable there, and nothing is recorded.
 *
 * THREE THINGS ARE STOOD IN FOR: the session, `next/navigation`, and the
 * cookie store, empty. The rest is real. UNDER THE GATE ONLY: the act writes a
 * verdict and raises a job. Every row it writes is swept with the world's
 * tenants and counted by its marks.
 *
 * COMMITTED RED (desk chore 8a commit 1): the page is commit 1's stub, and the
 * refusal is the tenant's, whatever asset the form names; commit 5 builds the
 * page and the asset's proof, and edits nothing here.
 *
 * This file's own namespace (rule 27): ids and key bytes `4ef05e08-…`, slugs
 * `dc8-refuse-…`, addresses `…@dc8-refuse.invalid`, chain codes `DC8RF…`,
 * names `DC8 Refuse …`.
 */
import type { Pool } from "pg";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ownerPool } from "@/db/__tests__/helpers";
import { listIngestedForRefusal } from "@/modules/platform";
import { UNDER_GATE } from "@/test/gate";
import { mediationWorld, plantMediationWorld, sweepMediationWorld } from "@/test/mediation-world";
import { truncate } from "../_components/shared";
import { clock } from "../_components/words";

const who = vi.hoisted(() => ({ userId: null as string | null, email: "" }));

vi.mock("@/auth", () => ({
  getSession: async () =>
    who.userId === null
      ? null
      : { userId: who.userId, subject: "dc8-refuse", email: who.email, issuer: "urn:fiamora:test", absoluteExpiry: 0, issuedAt: 0 },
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

import OwnerOrAdminOnly from "../_components/owner-or-admin-only";
import RefuseNotFound from "../[slug]/assets/[assetId]/settlements/[settlementId]/refuse/not-found";
import RefusePage from "../[slug]/assets/[assetId]/settlements/[settlementId]/refuse/page";
import { refuseSettlement } from "../[slug]/assets/[assetId]/actions";

const R = mediationWorld(
  { prefix: "4ef05e08", slug: "dc8-refuse", domain: "dc8-refuse.invalid", code: "DC8RF", name: "DC8 Refuse" },
  Date.now() - 10 * 3_600_000,
);
const S = R.settlements;
const H = R.tenants.halford.slug;
const B = R.assets.b.id;
const E = R.assets.e.id;
type Person = keyof typeof R.people;

/** THE ADDRESSES — spelled here, the contract, never computed by the paths under test. */
const tabAt = (assetId: string) => `/o/${H}/assets/${assetId}?tab=settlements`;
/** The settlement's case — where the refusal lands since desk chore 8c (§0.5), and where Cancel goes. */
const caseAt = (assetId: string, settlementId: string) => `/o/${H}/assets/${assetId}/cases/${settlementId}`;

let owner: Pool;

function as(person: Person | null): void {
  who.userId = person === null ? null : R.people[person].id;
  who.email = person === null ? "" : R.people[person].email;
}

async function open(person: Person | null, slug: string, assetId: string, settlementId: string, query: Record<string, string> = {}): Promise<string> {
  as(person);
  return renderToStaticMarkup(
    (await RefusePage({ params: Promise.resolve({ slug, assetId, settlementId }), searchParams: Promise.resolve(query) })) as unknown as ReactElement,
  );
}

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

function crumbOf(html: string): [string, string][] {
  const start = html.indexOf('<nav aria-label="Breadcrumb"');
  return start < 0 ? [] : anchors(html.slice(start, html.indexOf("</nav>", start)));
}

function formOf(html: string): string {
  const forms = html.split("<form").slice(1).map((rest) => rest.slice(0, rest.indexOf("</form>")));
  expect(forms, "one form on the refuse page").toHaveLength(1);
  return forms[0]!;
}

const hidden = (form: string): Record<string, string> =>
  Object.fromEntries([...form.matchAll(/<input[^>]*type="hidden"[^>]*name="([^"]+)"[^>]*value="([^"]*)"/g)].map((m) => [m[1] ?? "", m[2] ?? ""]));

/** Posts fields as `person`, and returns where the act sent them. */
async function post(person: Person, fields: Record<string, string>): Promise<string> {
  as(person);
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) body.set(name, value);
  try {
    await refuseSettlement(body);
  } catch (cause) {
    const match = /^NEXT_REDIRECT (.+)$/.exec(cause instanceof Error ? cause.message : String(cause));
    if (match) return match[1] as string;
    throw cause;
  }
  throw new Error("the act returned instead of redirecting");
}

/** Our refusals recorded on a settlement — the verdict its reference names. */
async function refusalsOf(settlementId: string): Promise<number> {
  const { rows } = await owner.query(`select count(*)::int as n from verdicts where reference = $1`, [`settlement.refused:${settlementId}`]);
  return rows[0].n as number;
}

describe.runIf(UNDER_GATE)("desk chore 8a — the refuse page: the gate, the record, the act posted from it, and the asset's proof (§3.3; §0.7) — under the gate only", () => {
  beforeAll(async () => {
    owner = ownerPool();
    await plantMediationWorld(owner, R);
    // THE OPERATOR'S OWNER AND AN ADMIN, for this file — the world gives Halford neither (swept with the tenant).
    await owner.query(`insert into memberships (tenant_id, user_id, role) values ($1, $2, 'owner'), ($1, $3, 'admin')`, [
      R.tenants.halford.id,
      R.people.martin.id,
      R.people.rae.id,
    ]);
  });

  afterAll(async () => {
    try {
      const left = await sweepMediationWorld(owner, R);
      expect(left, "this file leaves nothing behind, counted by its marks").toEqual({
        tenants: 0, users: 0, chain_assets: 0, settlements: 0, investor_accounts: 0, issuer_accounts: 0, verdicts: 0, orders: 0, holdings: 0, jobs: 0,
      });
    } finally {
      await owner.end();
    }
  });

  it("the gate — the owner and an admin open it; every other asking is the one 404 with the operator's own sentence; another asset's settlement, which a pick from the tenant's queue would reach, among them", async () => {
    expect(await refused("martin", H, B, S.sB4.id)).toBe("rendered");
    expect(await refused("rae", H, B, S.sB4.id)).toBe("rendered");
    expect(await refused(null, H, B, S.sB4.id)).toBe("NEXT_REDIRECT /sign-in");
    // THE DECOY WOULD WIN (rule 16): the operator's queue is the tenant's, and E's settlement is in it, awaiting.
    const queue = await listIngestedForRefusal(R.tenants.halford.id);
    expect(queue.find((row) => row.settlement.id === S.sE7.id)?.refusalRecorded, "E's settlement is in the tenant's queue, not yet refused").toBe(false);
    for (const [person, slug, assetId, settlementId, why] of [
      ["priya", H, B, S.sB4.id, "a seat holder — B's mediator"],
      ["tom", H, B, S.sB4.id, "a seat elsewhere — A's auditor"],
      ["ade", H, B, S.sB4.id, "a stranger to Halford — ABC's owner"],
      ["martin", H, B, S.sB3.id, "our refusal already recorded — the tab says so instead"],
      ["martin", H, B, S.sB2.id, "judged — the chain has answered"],
      ["martin", H, B, S.sA1.id, "ours, not raised by others"],
      ["martin", H, B, S.sE7.id, "ANOTHER ASSET'S, under the same operator"],
      ["martin", H, B, S.sC1.id, "another operator's"],
      ["martin", H, B, "4ef05e08-ffff-4000-8000-0000000000ff", "an id that is nobody's"],
      ["martin", H, B, "not-an-id", "an id that is not one"],
    ] as const) {
      expect(await refused(person, slug, assetId, settlementId), why).toBe("NEXT_NOT_FOUND");
    }
    // THE DECOY OPENS WHERE IT BELONGS — and ABC's own owner refuses ABC's.
    expect(await refused("martin", H, E, S.sE7.id)).toBe("rendered");
    expect(await refused("ade", R.tenants.abc.slug, R.assets.c.id, S.sC1.id)).toBe("rendered");
    // ONE SENTENCE: the operator's own pages', as the Tokenize page's — re-exported, never copied.
    expect(renderToStaticMarkup(RefuseNotFound())).toBe(renderToStaticMarkup(OwnerOrAdminOnly()));
  });

  it("the page — the crumb, the heading, ruling 31's two truths at the act, the record, the one button and Cancel back to the case (desk chore 8c, §0.5)", async () => {
    const html = await open("martin", H, B, S.sB4.id);
    expect(crumbOf(html)).toEqual([
      [`/o/${H}/entities`, "Legal entities"],
      [`/o/${H}/entities/${R.entities.riverside.id}`, R.entities.riverside.name],
      [`/o/${H}/assets/${B}`, R.assets.b.name],
    ]);
    const said = words(html);
    expect(said).toContain("Refuse a settlement raised by others");
    expect(said).toContain(
      "Refusing records your verdict now; the chain's rejection lands when the runner signs it, and the row stays listed until the chain says so.",
    );
    expect(html).toMatch(/<section aria-label="The settlement"/);
    expect(said).toEqual(
      expect.arrayContaining([
        "reference",
        truncate(S.sB4.ref),
        "raised",
        `${clock(S.sB4.createdAt)} (our clock — no block time on this row)`,
        "legs",
        "not yet read back",
        "chain status",
        "none published yet",
      ]),
    );
    const form = formOf(html);
    // THE PAGE'S NAMESPACE (the order §0.7): the field keeps `refuseSettlementId`'s name.
    expect(hidden(form)).toEqual({ slug: H, assetId: B, refuseSettlementId: S.sB4.id });
    expect([...form.matchAll(/<button\b[^>]*type="submit"[^>]*>([^<]*)<\/button>/g)].map((m) => m[1])).toEqual(["Refuse this settlement"]);
    expect(anchors(form)).toEqual([[caseAt(B, S.sB4.id), "Cancel"]]);
  });

  // DESK CHORE 9 (R-43; addendum 1, C): THE LEGS NAMED AS THE QUEUE NAMES THEM — a party of ours by name, never by its
  // participation id; a key no account of ours holds in the words for one. Read on E's stranger, the one with a leg.
  it("the record's legs name their parties — Tom by his name, never his participation's id; the stranger in the words for one (R-43)", async () => {
    const html = await open("martin", H, E, S.sE7.id);
    const said = words(html);
    expect(said).toContain("leg 0 · 4 tokens · from Tom T. to someone not on your books");
    expect(html).not.toContain(R.participations.tom.id);
  });

  it("the form's own answer comes back to it (desk chore 8c, §0.5; addendum 1, §B) — a fault, in the page-wide banner's words; every other key is another page's, and says nothing here", async () => {
    const banner = (html: string) => words(html).filter((line) => line === "Something went wrong on our side. Try again.");
    expect(banner(await open("martin", H, B, S.sB4.id, { msg: "failed" }))).toEqual(["Something went wrong on our side. Try again."]);
    for (const key of ["settlement_refused", "settlement_already_refused", "settlement_not_refusable", "no_tenant", "__proto__", "nonsense"]) {
      const html = await open("martin", H, B, S.sB4.id, { msg: key });
      expect(html, key).not.toMatch(/role="(status|alert)"/);
      expect(words(html), key).not.toContain("settlement refused — the chain's rejection lands when the runner signs it");
    }
  });

  it("§0.7 — the thing acted on is this asset's: a post naming B with E's settlement is not refusable there, and nothing is recorded; from E's own page, refused", async () => {
    // E'S OWN PAGE, its form as drawn — then the same form naming B, as a crafted post would.
    const own = hidden(formOf(await open("martin", H, E, S.sE7.id)));
    expect(own).toEqual({ slug: H, assetId: E, refuseSettlementId: S.sE7.id });
    expect(await post("martin", { ...own, assetId: B })).toBe(`${tabAt(B)}&msg=settlement_not_refusable`);
    expect(await refusalsOf(S.sE7.id), "nothing recorded on E's settlement").toBe(0);
    // THE CONTROL: the form as drawn refuses it — landing on its case, beneath its own asset (desk chore 8c, §0.5).
    expect(await post("martin", own)).toBe(`${caseAt(E, S.sE7.id)}?msg=settlement_refused`);
    expect(await refusalsOf(S.sE7.id)).toBe(1);
  });

  it("posted from the page — refused, on the case page with its sentence; the page left open, posted again, already refused, on the case too; and the page is gone (desk chore 8c, §0.5)", async () => {
    const page = await open("martin", H, B, S.sB4.id);
    const fields = hidden(formOf(page));
    expect(await post("martin", fields)).toBe(`${caseAt(B, S.sB4.id)}?msg=settlement_refused`);
    expect(await refusalsOf(S.sB4.id)).toBe(1);
    // A STALE PAGE — painted before the first press landed — says the refusal was already recorded, and records nothing new.
    expect(await post("martin", fields)).toBe(`${caseAt(B, S.sB4.id)}?msg=settlement_already_refused`);
    expect(await refusalsOf(S.sB4.id)).toBe(1);
    // OUR HALF DONE: the page is gone, and the case says so in its decision card instead.
    expect(await refused("martin", H, B, S.sB4.id)).toBe("NEXT_NOT_FOUND");
  });
});
