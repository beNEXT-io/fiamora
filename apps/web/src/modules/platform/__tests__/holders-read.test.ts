/**
 * SPEC-0005 DESK CHORE 9 — THE HOLDERS READ AND THE ONE NAMING READ (the
 * order §0.2, §0.3; addendum 1, A, C, I): `readHolders` returns an asset's
 * register at a block, every holder named and keyed, held, since, last
 * settled and settlements, with the totals and the block's basis — or the
 * refusal — and nothing about the view's order or cut, which are the page's;
 * `readsHolders` is its gate and the tab's rule; `nameParties` names what the
 * seam hands over as ids; `countHolders` is the live tab's label.
 *
 *   the gate — the owner or an admin, the issuer seat, the auditor seat; the
 *     mediator alone refused, a plain member refused, a seat elsewhere
 *     refused, another operator's asset and an id that is not one refused
 *     alike (ruling 9.1);
 *   the block — the cursor by default; a block at or below it, chosen; above
 *     it, refused, saying both blocks; not tokenised, said;
 *   the holders — D's at the cursor: Tom and a key no account of ours holds,
 *     the asset's own issuer the remainder and never a row; F's: another
 *     entity's issuer account a holder named by its entity, and 5 above the
 *     cursor counted nowhere;
 *   the totals — issued is Σ positions, unissued declared − issued, the
 *     issuer's name;
 *   the names — an investor by their person (the address where there is no
 *     display name), an issuer account by its entity, a stranger unknown; a
 *     participation this tenant does not hold is LOUD.
 *
 * COMMITTED RED (desk chore 9, commit 0): the reads are stubs until commit 1.
 *
 * THE CURSOR IS HELD for the file at block 8,000,400 (the harness).
 *
 * This file's own namespace (rule 27): ids and key bytes `dc9b0d01-…`, slugs
 * `dc9-holders-…`, addresses `…@dc9-holders.invalid`, chain codes `DC9HOL…`,
 * names `DC9 Holders …`; its on-chain span from `0d01`.
 */
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ownerPool } from "@/db/__tests__/helpers";
import { type AssetStanding, type Desk, DeskRefusal, countHolders, nameParties, readHolders, readsHolders, resolveDesk } from "@/modules/platform";
import { UNDER_GATE } from "@/test/gate";
import { type HeldCursor, holdCursor } from "@/test/interpreter-cursor";
import { mediationWorld, plantMediationWorld, sweepMediationWorld } from "@/test/mediation-world";

const T0 = Date.parse("2026-10-04T08:00:00.000Z");
const W = mediationWorld({ prefix: "dc9b0d01", slug: "dc9-holders", domain: "dc9-holders.invalid", code: "DC9HOL", name: "DC9 Holders" }, T0);
const H = W.tenants.halford;
const CURSOR = 8_000_400n;
const hex = (bytes: Buffer) => `0x${bytes.toString("hex")}`;
const byKey = <T extends { accountKey: string }>(rows: readonly T[]) => [...rows].sort((a, b) => (a.accountKey < b.accountKey ? -1 : 1));

/** A desk as the resolver returns one — the gate reads its seats and its membership, and nothing else. */
const desk = (seats: Desk["seats"], membership: Desk["membership"] = null): Desk => ({ tenantId: H.id, seats, membership }) as Desk;

describe("the holders' readers, without a database (ruling 9.1) — every standing", () => {
  const ROLES = ["issuer", "mediator", "auditor"] as const;
  const standings: AssetStanding[] = [false, true].flatMap((holdsOperator) =>
    Array.from({ length: 8 }, (_, mask) => ({ holdsOperator, roles: ROLES.filter((_, i) => (mask >> i) & 1) })),
  );
  it.each(standings)("%j", (standing) => {
    const expected = standing.holdsOperator || standing.roles.includes("issuer") || standing.roles.includes("auditor");
    expect(readsHolders(standing)).toBe(expected);
  });
});

describe.runIf(UNDER_GATE)("the holders read and the one naming read (desk chore 9) — under the gate only: the world plants on-chain ids", () => {
  let owner: Pool;
  let held: HeldCursor;
  let tom: Desk;
  let priya: Desk;
  let martin: Desk;

  beforeAll(async () => {
    owner = ownerPool();
    await plantMediationWorld(owner, W, { onChainIds: true });
    // A ROUND TRIP ON F THAT NETS TO ZERO (the review's finding, commit 6): 3 to a key no account of ours holds and 3
    // back, below the cursor — so a zero position stands in F's register, and a read that kept it as a holder would
    // show it, and count it. This file's own rows, under its namespace's keys; swept with the world.
    for (const [delta, block] of [[3n, 8_000_360n], [-3n, 8_000_370n]] as const) {
      await owner.query(
        `insert into chain_holdings_events (tenant_id, chain_asset_id, account_public_key, delta, block_number, event_index, observed_at, block_time, created_at)
         values ($1, $2, $3, $4, $5, 1, $6, $6, $6)`,
        [H.id, W.assets.f.chainId, W.keys.stranger, delta.toString(), block.toString(), W.at(5.97)],
      );
    }
    held = await holdCursor({ interpreter: { block: CURSOR, at: W.at(7) } });
    tom = await resolveDesk(W.people.tom.id, H.slug);
    priya = await resolveDesk(W.people.priya.id, H.slug);
    martin = await resolveDesk(W.people.martin.id, H.slug);
  });

  afterAll(async () => {
    try {
      await held?.release();
      const left = await sweepMediationWorld(owner, W);
      expect(left, "this file leaves nothing behind, counted by its marks").toEqual({
        tenants: 0, users: 0, chain_assets: 0, settlements: 0, investor_accounts: 0, issuer_accounts: 0, verdicts: 0, orders: 0, holdings: 0, jobs: 0,
      });
    } finally {
      await owner.end();
    }
  });

  const D = () => W.assets.d.id;
  const tomOnD = { accountKey: hex(W.keys.tom), party: { kind: "investor", name: "Tom T." } };
  const strangerOnD = { accountKey: hex(W.keys.stranger), party: { kind: "unknown" } };

  it("the gate — the owner or an admin, the issuer seat and the auditor seat read the register; the mediator alone, a plain member, a seat elsewhere, another operator's asset and an id that is not one are refused alike", async () => {
    // ADMITTED: the resolver's own desks, and the standings the resolver can return.
    for (const reader of [
      tom,
      martin,
      desk([], "owner"),
      desk([], "admin"),
      desk([{ assetId: D(), role: "issuer" }]),
      desk([{ assetId: D(), role: "auditor" }]),
    ]) {
      expect((await readHolders(reader, D())).tokenised, JSON.stringify(reader.seats)).toBe(true);
    }
    // REFUSED, ONE REFUSAL FOR EVERY REASON.
    for (const [why, reader, assetId] of [
      ["Priya: no seat on D", priya, D()],
      ["the mediator alone", desk([{ assetId: D(), role: "mediator" }]), D()],
      ["a plain member", desk([], "member"), D()],
      ["an auditor's seat on E, not D", desk([{ assetId: W.assets.e.id, role: "auditor" }]), D()],
      ["another operator's asset, for the owner", desk([], "owner"), W.assets.c.id],
      ["an id that is not one", desk([], "owner"), "not-an-id"],
    ] as const) {
      await expect(readHolders(reader, assetId), why).rejects.toBeInstanceOf(DeskRefusal);
    }
  });

  it("the block — the cursor by default, every holder named, keyed and dated, the asset's own issuer the remainder and never a row, the totals", async () => {
    const view = await readHolders(tom, D());
    expect(view).toMatchObject({
      tokenised: true,
      assetId: D(),
      assetName: W.assets.d.name,
      decimals: 0,
      declared: 1000n,
      issuer: W.entities.walkthrough.name,
      cursor: { block: CURSOR },
      register: { kind: "read", block: CURSOR, basis: "cursor", issued: 65n, unissued: 935n },
    });
    if (!view.tokenised || view.register.kind !== "read") throw new Error("read");
    expect(byKey(view.register.holders)).toEqual(
      byKey([
        { ...tomOnD, held: 55n, since: W.at(1.2), lastSettled: W.at(1.8), settlements: 2 },
        // A KEY NO ACCOUNT OF OURS HOLDS, by its key — and the transfer that brought it there was no settlement.
        { ...strangerOnD, held: 10n, since: W.at(1.8), lastSettled: W.at(1.8), settlements: 0 },
      ]),
    );
  });

  it("the block — chosen at or below the cursor; before the first row, none; above the cursor, refused with both blocks; not tokenised, said", async () => {
    expect(await readHolders(tom, D(), { block: W.blocks.middle })).toMatchObject({
      register: {
        kind: "read", block: W.blocks.middle, basis: "chosen", issued: 65n, unissued: 935n,
        holders: [{ ...tomOnD, held: 65n, since: W.at(1.2), lastSettled: W.at(1.7), settlements: 2 }],
      },
    });
    // THE CURSOR'S OWN BLOCK, ASKED FOR, IS CHOSEN (blockFor's rule).
    expect(await readHolders(tom, D(), { block: CURSOR })).toMatchObject({ register: { kind: "read", block: CURSOR, basis: "chosen" } });
    expect(await readHolders(tom, D(), { block: W.blocks.first - 1n })).toMatchObject({
      register: { kind: "read", block: W.blocks.first - 1n, basis: "chosen", holders: [], issued: 0n, unissued: 1000n },
    });
    expect(await readHolders(tom, D(), { block: CURSOR + 1n })).toMatchObject({
      tokenised: true,
      register: { kind: "refused", reason: "above-cursor", requested: CURSOR + 1n, cursor: CURSOR },
    });
    // G: a chain row whose burst never gave it an id — not tokenised, and Tom audits it.
    expect(await readHolders(tom, W.assets.g.id)).toEqual({ tokenised: false, assetId: W.assets.g.id });
  });

  it("the holders — another entity's issuer account is a holder named by its entity, never the remainder; 5 above the cursor counted nowhere; a position that nets to zero no holder", async () => {
    const view = await readHolders(tom, W.assets.f.id);
    if (!view.tokenised || view.register.kind !== "read") throw new Error("read");
    expect(byKey(view.register.holders)).toEqual(
      byKey([
        { accountKey: hex(W.keys.tom), party: { kind: "investor", name: "Tom T." }, held: 20n, since: W.at(5.95), lastSettled: W.at(5.95), settlements: 0 },
        { accountKey: hex(W.keys.riverside), party: { kind: "entity", name: W.entities.riverside.name }, held: 10n, since: W.at(5.95), lastSettled: W.at(5.95), settlements: 0 },
      ]),
    );
    expect(view.register).toMatchObject({ issued: 30n, unissued: 970n });
  });

  it("the label's count — the holders at the cursor, for a reader the tab is live for; none where the asset is not tokenised", async () => {
    expect(await countHolders(tom, D())).toBe(2);
    // F: Tom and the other entity — the stranger's round trip, netting to zero, counted nowhere.
    expect(await countHolders(tom, W.assets.f.id)).toBe(2);
    expect(await countHolders(tom, W.assets.g.id)).toBeNull();
    await expect(countHolders(priya, D())).rejects.toBeInstanceOf(DeskRefusal);
  });

  it("nameParties — an investor by their person, the address where there is no display name; an issuer account by its entity; a stranger unknown; a participation this tenant does not hold is loud", async () => {
    const named = await nameParties(H.id, [
      { kind: "investor", participationId: W.participations.tom.id },
      { kind: "investor", participationId: W.participations.ivy.id },
      { kind: "issuer", legalEntityId: W.entities.riverside.id },
      { kind: "issuer", legalEntityId: W.entities.walkthrough.id },
      { kind: "unknown" },
    ]);
    expect(named({ kind: "investor", participationId: W.participations.tom.id })).toEqual({ kind: "investor", name: "Tom T." });
    expect(named({ kind: "investor", participationId: W.participations.ivy.id })).toEqual({ kind: "investor", name: W.people.ivy.email });
    expect(named({ kind: "issuer", legalEntityId: W.entities.riverside.id })).toEqual({ kind: "entity", name: W.entities.riverside.name });
    expect(named({ kind: "issuer", legalEntityId: W.entities.walkthrough.id })).toEqual({ kind: "entity", name: W.entities.walkthrough.name });
    expect(named({ kind: "unknown" })).toEqual({ kind: "unknown" });
    // UNDER ANOTHER TENANT, THE SAME IDS ARE NOBODY'S: loud, never blank.
    const elsewhere = await nameParties(W.tenants.abc.id, [{ kind: "investor", participationId: W.participations.tom.id }]);
    expect(() => elsewhere({ kind: "investor", participationId: W.participations.tom.id })).toThrow(/participation/);
  });
});
