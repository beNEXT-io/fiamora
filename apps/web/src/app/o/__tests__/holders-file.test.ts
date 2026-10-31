/**
 * SPEC-0005 DESK CHORE 9 — THE REGISTER AS A FILE (the order §0.6; ruling 9.4;
 * addendum 1, H): `…/assets/[assetId]/holders.csv`, in the attestation file's
 * shape — a session or a 401; the desk, the asset and the read each behind
 * its gate, any refusal a bare 404 that says nothing about which; the file's
 * headers; the bytes `csvOf` makes of the view the table shows.
 *
 *   refused — no session 401; the mediator alone 404; a block above the
 *     cursor 404; an asset not on chain 404; an id that is not one 404;
 *   served — the owner: `text/csv; charset=utf-8`, an attachment named by
 *     the asset and the block the view read at, `private, no-store`,
 *     `nosniff`; the header line, then every holder in the view's order,
 *     the full key, the figures unformatted; a search and a sort carried.
 *
 * COMMITTED RED (desk chore 9, commit 0): the route answers 501 until commit 3.
 *
 * THE CURSOR IS HELD for the file at block 8,000,400 (the harness).
 *
 * This file's own namespace (rule 27): ids and key bytes `dc9b0d03-…`, slugs
 * `dc9-file-…`, addresses `…@dc9-file.invalid`, chain codes `DC9FIL…`, names
 * `DC9 File …`; its on-chain span from `0d03`.
 */
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ownerPool } from "@/db/__tests__/helpers";
import { UNDER_GATE } from "@/test/gate";
import { type HeldCursor, holdCursor } from "@/test/interpreter-cursor";
import { mediationWorld, plantDeskWorld, plantInboxWorld, plantMediationWorld, sweepDeskWorld } from "@/test/mediation-world";

const who = vi.hoisted(() => ({ userId: null as string | null, email: "" }));

vi.mock("@/auth", () => ({
  getSession: async () =>
    who.userId === null
      ? null
      : { userId: who.userId, subject: "dc9-file", email: who.email, issuer: "urn:fiamora:test", absoluteExpiry: 0, issuedAt: 0 },
}));

import { GET } from "../[slug]/assets/[assetId]/holders.csv/route";

const W = mediationWorld({ prefix: "dc9b0d03", slug: "dc9-file", domain: "dc9-file.invalid", code: "DC9FIL", name: "DC9 File" }, Date.now() - 10 * 3_600_000);
type Person = keyof typeof W.people;
const SLUG = W.tenants.halford.slug;
const CURSOR = 8_000_400n;
const hex = (bytes: Buffer) => `0x${bytes.toString("hex")}`;
const isoDay = (d: Date) => d.toISOString().slice(0, 10);

describe.runIf(UNDER_GATE)("the register as a file (desk chore 9) — under the gate only: the world plants on-chain ids", () => {
  let owner: Pool;
  let held: HeldCursor;

  const get = async (person: Person | null, assetId: string, query = "") => {
    who.userId = person === null ? null : W.people[person].id;
    who.email = person === null ? "" : W.people[person].email;
    return GET(new Request(`http://localhost/o/${SLUG}/assets/${assetId}/holders.csv${query}`), { params: Promise.resolve({ slug: SLUG, assetId }) });
  };

  beforeAll(async () => {
    owner = ownerPool();
    await plantMediationWorld(owner, W, { onChainIds: true });
    await plantDeskWorld(owner, W);
    // THE INBOX WORLD'S MEMBERSHIPS make Martin the operator's owner.
    await plantInboxWorld(owner, W);
    held = await holdCursor({ interpreter: { block: CURSOR, at: W.at(7) } });
  });

  afterAll(async () => {
    try {
      await held?.release();
      const left = await sweepDeskWorld(owner, W);
      expect(Object.entries(left).filter(([, n]) => n !== 0), "this file leaves nothing behind, counted by its marks").toEqual([]);
    } finally {
      await owner.end();
    }
  });

  it("refused without a word — no session 401; the mediator alone, a block above the cursor, an asset not on chain and an id that is not one, 404", async () => {
    expect((await get(null, W.assets.d.id)).status).toBe(401);
    // KAI MEDIATES A AND HOLDS NOTHING ELSE THERE: the page admits him, the register does not.
    const mediator = await get("kai", W.assets.a.id);
    expect(mediator.status).toBe(404);
    expect(await mediator.text()).toBe("Not Found");
    expect((await get("martin", W.assets.d.id, "?block=8000401")).status).toBe(404);
    expect((await get("tom", W.assets.g.id)).status).toBe(404);
    expect((await get("martin", "not-an-id")).status).toBe(404);
  });

  it("served — the owner's file: its headers and its name, the header line, then every holder in the view's order with the full key and the figures unformatted", async () => {
    const response = await get("martin", W.assets.d.id, "?block=8000400&sort=held&dir=desc");
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(response.headers.get("content-disposition")).toBe('attachment; filename="dc9-file-audit-ordinaries-holders-at-8000400.csv"');
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect((await response.text()).split("\r\n")).toEqual([
      "holder,account_key,held,of_issued,since,last_settled,settlements",
      `Tom T.,${hex(W.keys.tom)},55,84.6,${isoDay(W.at(1.2))},${isoDay(W.at(1.8))},2`,
      `,${hex(W.keys.stranger)},10,15.4,${isoDay(W.at(1.8))},${isoDay(W.at(1.8))},0`,
      "",
    ]);
  });

  it("served — a search and a sort carried, a chosen block read and named; with no block, the cursor's", async () => {
    const searched = await get("tom", W.assets.d.id, "?block=8000200&q=TOM&sort=holder&dir=asc");
    expect(searched.headers.get("content-disposition")).toBe('attachment; filename="dc9-file-audit-ordinaries-holders-at-8000200.csv"');
    expect((await searched.text()).split("\r\n").slice(1)).toEqual([`Tom T.,${hex(W.keys.tom)},65,100.0,${isoDay(W.at(1.2))},${isoDay(W.at(1.7))},2`, ""]);
    const ascending = await get("martin", W.assets.d.id, "?sort=held&dir=asc");
    expect(ascending.headers.get("content-disposition")).toBe('attachment; filename="dc9-file-audit-ordinaries-holders-at-8000400.csv"');
    expect((await ascending.text()).split("\r\n").slice(1, 3).map((line) => line.split(",")[2])).toEqual(["10", "55"]);
  });
});
