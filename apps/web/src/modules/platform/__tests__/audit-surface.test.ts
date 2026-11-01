import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Pool } from "pg";
import { withUser } from "@/db";
import { ownerPool, plantDefaultPolicies } from "@/db/__tests__/helpers";
import { orders } from "@/db/schema";
import { readVerdict } from "@/modules/compliance";
import { InvalidAmountError, readPostingGroup, readStream } from "@/modules/ledger";
import { listOrdersForOffering, listOwnOrders, readOrderForOperator } from "../index";

/**
 * SPEC-0003 step 6 — the disclosure wall.
 *
 * The step's whole difficulty is that two people see two different amounts of
 * the same event, so what these tests pin is mostly what a reader CANNOT see.
 * The rendering is the easy half; this is the half that would fail silently,
 * because a policy that returns too much returns a page that looks correct.
 */
const TENANT_A = "8888aaaa-8888-4888-8888-888888888888";
const TENANT_B = "8888bbbb-8888-4888-8888-888888888888";
const OPERATOR_A = "8888ccc1-8888-4888-8888-888888888888";
const OPERATOR_B = "8888ccc2-8888-4888-8888-888888888888";
const INVESTOR_A = "8888ddd1-8888-4888-8888-888888888888";
const INVESTOR_B = "8888ddd2-8888-4888-8888-888888888888";
const MARKET_A = "8888eeee-8888-4888-8888-888888888888";
const SLUG_A = "audit-venue-a";

describe("audit surface", () => {
  let owner: Pool;
  beforeAll(() => {
    owner = ownerPool();
  });
  afterAll(async () => {
    await owner.end();
  });

  const ids = [[TENANT_A, TENANT_B]];
  const people = [[OPERATOR_A, OPERATOR_B, INVESTOR_A, INVESTOR_B]];

  async function reset() {
    for (const t of [
      "ledger_entries",
      "ledger_accounts",
      "orders",
      "events",
      "verdicts",
      "participations",
      "invitations",
      "offerings",
      "asset_policies",
      "assets",
      "legal_entities",
      "rulesets",
      "marketplaces",
    ]) {
      await owner.query(`delete from ${t} where tenant_id = any($1::uuid[])`, ids);
    }
    await owner.query(`delete from memberships where user_id = any($1::uuid[])`, people);
    await owner.query(`delete from tenants where id = any($1::uuid[])`, ids);
    await owner.query(`delete from users where id = any($1::uuid[])`, people);
  }

  /** Two investors at ONE venue, each with an order. The setup M1 needs. */
  async function seed() {
    await owner.query(
      `insert into tenants (id, name, slug) values ($1,'A','audit-a'), ($2,'B','audit-b')`,
      [TENANT_A, TENANT_B],
    );
    await owner.query(
      `insert into users (id, email) values
         ($1,'audit-op-a@example.com'), ($2,'audit-op-b@example.com'),
         ($3,'audit-inv-a@example.com'), ($4,'audit-inv-b@example.com')`,
      [OPERATOR_A, OPERATOR_B, INVESTOR_A, INVESTOR_B],
    );
    await owner.query(
      `insert into memberships (tenant_id, user_id, role) values ($1,$3,'owner'), ($2,$4,'owner')`,
      [TENANT_A, TENANT_B, OPERATOR_A, OPERATOR_B],
    );
    await owner.query(
      `insert into marketplaces (id, tenant_id, name, slug) values ($1,$2,'Venue A',$3)`,
      [MARKET_A, TENANT_A, SLUG_A],
    );
    await owner.query(
      `insert into legal_entities (id, tenant_id, legal_name, entity_kind, jurisdiction, registration_ref)
       values ('8888f001-8888-4888-8888-888888888888',$1,'E','company','GB','R1')`,
      [TENANT_A],
    );
    await owner.query(
      `insert into assets (id, tenant_id, legal_entity_id, name, instrument_type, total_supply, denomination_currency)
       values ('8888f002-8888-4888-8888-888888888888',$1,'8888f001-8888-4888-8888-888888888888','A','equity_share',1000,'GBP')`,
      [TENANT_A],
    );
    // W4 (addendum 1, A): each asset's v1, as 0064 would have written it — `permit`, the platform's.
    await plantDefaultPolicies(owner, [TENANT_A]);
    await owner.query(
      `insert into offerings (id, tenant_id, marketplace_id, asset_id, name, status, ruleset_version, price_per_token_minor, currency, tokens_offered)
       values ('8888f003-8888-4888-8888-888888888888',$1,$2,'8888f002-8888-4888-8888-888888888888','Tranche','live','v1',100,'GBP',500)`,
      [TENANT_A, MARKET_A],
    );

    const orderIds: Record<string, string> = {};
    for (const [i, investor] of [INVESTOR_A, INVESTOR_B].entries()) {
      const invitation = `8888f10${i}-8888-4888-8888-888888888888`;
      const participation = `8888f20${i}-8888-4888-8888-888888888888`;
      await owner.query(
        `insert into invitations (id, tenant_id, marketplace_id, email, token_hash, invited_by, expires_at)
         values ($1,$2,$3,$4,$5,$6, now() + interval '7 days')`,
        [invitation, TENANT_A, MARKET_A, `audit-inv-${i}@example.com`, `h${i}`, OPERATOR_A],
      );
      await owner.query(
        `insert into participations (id, tenant_id, marketplace_id, user_id, invitation_id, investor_category, jurisdiction, verified_at)
         values ($1,$2,$3,$4,$5,'professional','GB', now())`,
        [participation, TENANT_A, MARKET_A, investor, invitation],
      );
      const { rows } = await owner.query<{ id: string }>(
        `insert into verdicts (tenant_id, subject_id, action, allowed, reasons, ruleset_version, context)
         values ($1,$2,'INVEST',true,'[]'::jsonb,'v1','{}'::jsonb) returning id`,
        [TENANT_A, investor],
      );
      const { rows: made } = await owner.query<{ id: string }>(
        `insert into orders (tenant_id, participation_id, offering_id, verdict_id, status, tokens,
                             price_per_token_minor, currency, client_ref, decided_at)
         values ($1,$2,'8888f003-8888-4888-8888-888888888888',$3,'accepted',10,100,'GBP',$4, now())
         returning id`,
        [TENANT_A, participation, rows[0]!.id, `ref-${i}`],
      );
      orderIds[investor] = made[0]!.id;
    }
    return orderIds;
  }

  beforeEach(async () => {
    await reset();
  });
  afterEach(reset);

  /**
   * M1. The property `orders_participant_read` exists for, and the one that
   * fails SILENTLY if the policy is wrong: investor B would simply see more
   * rows, and the page would look entirely correct.
   */
  it("shows an investor their own orders and no one else's", async () => {
    const orderIds = await seed();

    const mine = await listOwnOrders(INVESTOR_A, SLUG_A);
    expect(mine.rows).toHaveLength(1);
    expect(mine.rows[0]?.id).toBe(orderIds[INVESTOR_A]);

    const theirs = await listOwnOrders(INVESTOR_B, SLUG_A);
    expect(theirs.rows).toHaveLength(1);
    expect(theirs.rows[0]?.id).toBe(orderIds[INVESTOR_B]);

    // Stated as an identity rather than only as a count: two rows of one each is
    // also what a broken policy returning "the first row" would produce.
    expect(mine.rows[0]?.id).not.toBe(theirs.rows[0]?.id);
  });

  /**
   * THE POLICY ITSELF, with no application filter in front of it.
   *
   * Written after the mutation that widens the predicate — dropping
   * `p.id = orders.participation_id`, so the EXISTS asks only "does this person
   * have ANY participation" — sailed past the test above. It passed because
   * `listOwnOrders` ALSO filters by participation in its query, so the
   * application was doing the isolating and the policy could have been anything.
   *
   * That double filter is good defence in depth and stays. But a test that
   * cannot tell which layer is holding the line is a test of the wrong thing, so
   * this one reads the table directly under `withUser` and asserts on the rows
   * RLS admits.
   */
  it("admits only the caller's own orders through the POLICY, not the query", async () => {
    const orderIds = await seed();

    const seen = await withUser(INVESTOR_A, async (tx) => {
      const rows = await tx.select({ id: orders.id }).from(orders);
      return rows.map((r) => r.id);
    });

    expect(seen).toEqual([orderIds[INVESTOR_A]]);
    expect(seen).not.toContain(orderIds[INVESTOR_B]);
  });

  /**
   * The ceiling as TAMPER EVIDENCE, which is the claim `considerationOf`'s
   * comment makes and would otherwise be making unaided.
   *
   * These products were judged at submission, so on a read path there is nothing
   * left to refuse a person for. A failure here means a stored row no longer
   * multiplies to something this system can represent — a row that changed after
   * it was judged, or a column that moved underneath it. Rendering it anyway
   * would put a number on a screen that the same module refuses to parse back,
   * which is the one thing an audit surface must not do.
   *
   * Planted directly, because no journey can produce it: `submitOrder` computes
   * the same product through the same function before writing the row.
   */
  it("REFUSES to render an order whose stored terms no longer multiply", async () => {
    await seed();
    // 10^8 tokens at 10^7 minor units is 10^15, past GBP's 10^14 ceiling.
    await owner.query(
      `update orders set tokens = 100000000, price_per_token_minor = 10000000
        where participation_id = '8888f200-8888-4888-8888-888888888888'`,
    );

    await expect(listOwnOrders(INVESTOR_A, SLUG_A)).rejects.toThrow(InvalidAmountError);
  });

  it("returns nothing to someone with no participation at the venue", async () => {
    await seed();
    const stranger = await listOwnOrders(OPERATOR_A, SLUG_A);
    expect(stranger.rows).toEqual([]);
  });

  /**
   * The disclosure wall, asserted on the DATA rather than the markup: the
   * investor's row type has no field that could carry grounds, so a future
   * renderer cannot leak what it was never given.
   */
  it("gives the investor no verdict, no reasons and no ruleset version", async () => {
    await seed();
    const [row] = (await listOwnOrders(INVESTOR_A, SLUG_A)).rows;
    expect(Object.keys(row ?? {}).sort()).toEqual([
      "amountMinor",
      "createdAt",
      "currency",
      "id",
      "status",
      "tokens",
    ]);
  });

  /** M2. Tenant isolation on every table the operator surface reads. */
  it("shows tenant B's operator nothing of tenant A's evidence", async () => {
    const orderIds = await seed();
    const orderId = orderIds[INVESTOR_A]!;

    // BOTH investors' orders, because this is the operator's view of one
    // offering — asserted as a set rather than by position, since the two are
    // seeded microseconds apart and `created_at desc` does not promise which
    // lands first.
    const mine = await listOrdersForOffering(TENANT_A, "8888f003-8888-4888-8888-888888888888");
    expect(mine.rows.map((r) => r.id).sort()).toEqual(Object.values(orderIds).sort());
    const foreign = await listOrdersForOffering(TENANT_B, "8888f003-8888-4888-8888-888888888888");
    expect(foreign.rows).toEqual([]);
    const own = mine.rows.find((r) => r.id === orderId);

    expect(await readOrderForOperator(TENANT_A, orderId)).not.toBeNull();
    // The route renders a not-found from exactly this null — a foreign id in the
    // path is a lookup key with no authority, and the policy answers it.
    expect(await readOrderForOperator(TENANT_B, orderId)).toBeNull();

    const verdictId = own!.verdictId!;
    expect(await readVerdict(TENANT_A, verdictId)).not.toBeNull();
    expect(await readVerdict(TENANT_B, verdictId)).toBeNull();
  });

  it("reads a posting group and a stream only under their own tenant", async () => {
    const orderIds = await seed();
    const orderId = orderIds[INVESTOR_A]!;
    await owner.query(
      `insert into ledger_accounts (id, tenant_id, kind, currency, external_ref) values
         ('8888f30a-8888-4888-8888-888888888888',$1,'participant_commitment','GBP','p'),
         ('8888f30b-8888-4888-8888-888888888888',$1,'offering_subscription','GBP','o')`,
      [TENANT_A],
    );
    await owner.query(
      `insert into ledger_entries (tenant_id, group_id, account_id, direction, amount_minor, currency, reference, kind) values
         ($1,'8888f40a-8888-4888-8888-888888888888','8888f30a-8888-4888-8888-888888888888','debit',1000,'GBP',$2,'order.accepted'),
         ($1,'8888f40a-8888-4888-8888-888888888888','8888f30b-8888-4888-8888-888888888888','credit',1000,'GBP',$3,'order.accepted')`,
      [TENANT_A, `order.accepted:${orderId}#debit`, `order.accepted:${orderId}#credit`],
    );
    await owner.query(
      `insert into events (tenant_id, stream, type, payload) values ($1,$2,'OrderAccepted','{}'::jsonb)`,
      [TENANT_A, `order:${orderId}`],
    );

    const legs = await readPostingGroup(TENANT_A, `order.accepted:${orderId}`);
    expect(legs.map((l) => l.direction).sort()).toEqual(["credit", "debit"]);
    // The claim the screen makes visually: debits equal credits.
    expect(legs.find((l) => l.direction === "debit")?.money.amount).toBe(
      legs.find((l) => l.direction === "credit")?.money.amount,
    );
    expect(await readPostingGroup(TENANT_B, `order.accepted:${orderId}`)).toEqual([]);

    expect(await readStream(TENANT_A, `order:${orderId}`)).toHaveLength(1);
    expect(await readStream(TENANT_B, `order:${orderId}`)).toEqual([]);
  });
});
