import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Pool } from "pg";
import { ownerPool } from "@/db/__tests__/helpers";
import {
  MixedCurrencyError,
  UnbalancedPostingError,
  balances,
  moneyFromMinorUnits,
  post,
} from "../index";

/**
 * `ledger.post` — the double-entry writer (SPEC-0003 step 5).
 *
 * The invariant this file exists for cannot be a constraint: "debits equal
 * credits" is a property of a GROUP, and a cross-row sum is not expressible as
 * a row CHECK. So the schema does not hold it, `post` does, and these tests are
 * the only thing standing between that claim and wishful thinking.
 */
const TENANT = "5555eeee-5555-4555-8555-555555555555";
const OTHER_TENANT = "6666ffff-6666-4666-8666-666666666666";

describe("ledger.post", () => {
  let owner: Pool;
  beforeAll(() => {
    owner = ownerPool();
  });
  afterAll(async () => {
    await owner.end();
  });

  const gbp = (minor: bigint) => moneyFromMinorUnits(minor, "GBP");

  async function reset() {
    const ids = [[TENANT, OTHER_TENANT]];
    await owner.query(`delete from ledger_entries where tenant_id = any($1::uuid[])`, ids);
    await owner.query(`delete from ledger_accounts where tenant_id = any($1::uuid[])`, ids);
    await owner.query(`delete from tenants where id = any($1::uuid[])`, ids);
  }

  beforeEach(async () => {
    await reset();
    await owner.query(
      `insert into tenants (id, name, slug) values ($1,'ledger-one','post-tenant-one'), ($2,'ledger-two','post-tenant-two')`,
      [TENANT, OTHER_TENANT],
    );
  });
  afterEach(reset);

  const legs = (amount: bigint) => [
    {
      account: { kind: "participant_commitment" as const, externalRef: "participation-1" },
      direction: "debit" as const,
      money: gbp(amount),
    },
    {
      account: { kind: "offering_subscription" as const, externalRef: "offering-1" },
      direction: "credit" as const,
      money: gbp(amount),
    },
  ];

  /**
   * Returned as a STRING, not a number. ADR-0011's boundary guard refuses
   * `Number(` anywhere near the money path, and it is right to: a count is not
   * money, but a file that reaches for `Number` once has shown the next reader
   * that it is available here.
   */
  async function entryCount(): Promise<string> {
    const { rows } = await owner.query<{ n: string }>(
      `select count(*)::text as n from ledger_entries where tenant_id = $1`,
      [TENANT],
    );
    return rows[0]?.n ?? "0";
  }

  it("writes one balanced group, two legs, sharing a group id", async () => {
    const result = await post({
      tenantId: TENANT,
      reference: "order.accepted:one",
      kind: "order.accepted",
      legs: legs(5000n),
    });

    expect(result.deduplicated).toBe(false);

    const { rows } = await owner.query<{
      direction: string;
      amount_minor: string;
      currency: string;
      group_id: string;
      reference: string;
    }>(
      `select direction, amount_minor, currency, group_id, reference
         from ledger_entries where tenant_id = $1 order by direction`,
      [TENANT],
    );

    expect(rows).toHaveLength(2);
    expect(new Set(rows.map((r) => r.group_id))).toEqual(new Set([result.groupId]));
    expect(rows.map((r) => r.direction)).toEqual(["credit", "debit"]);
    expect(rows.every((r) => r.amount_minor === "5000")).toBe(true);
    expect(rows.every((r) => r.currency === "GBP")).toBe(true);
    // Per-leg references, derived from the posting's own (founder ruling, Q3).
    // The unique is per ROW, so one key across two legs could only ever admit
    // one of them.
    expect(rows.map((r) => r.reference).sort()).toEqual([
      "order.accepted:one#credit",
      "order.accepted:one#debit",
    ]);
  });

  /**
   * Q4's objection, neutralised rather than accepted.
   *
   * `post` upserts accounts, so a mistyped `external_ref` cannot error — it
   * quietly opens a new account. This asserts the population is EXACTLY the
   * expected tuple set, so a phantom account fails a census instead of sitting
   * there looking plausible.
   */
  it("creates exactly the accounts the legs name, and no others", async () => {
    await post({
      tenantId: TENANT,
      reference: "order.accepted:two",
      kind: "order.accepted",
      legs: legs(1000n),
    });
    // A second posting between the same two accounts must reuse them.
    await post({
      tenantId: TENANT,
      reference: "order.accepted:three",
      kind: "order.accepted",
      legs: legs(2000n),
    });

    const { rows } = await owner.query<{ kind: string; external_ref: string; currency: string }>(
      `select kind, external_ref, currency from ledger_accounts
        where tenant_id = $1 order by kind`,
      [TENANT],
    );
    expect(rows).toEqual([
      { kind: "offering_subscription", external_ref: "offering-1", currency: "GBP" },
      { kind: "participant_commitment", external_ref: "participation-1", currency: "GBP" },
    ]);
  });

  it("is idempotent on its reference: the same posting twice writes one group", async () => {
    const first = await post({
      tenantId: TENANT,
      reference: "order.accepted:same",
      kind: "order.accepted",
      legs: legs(750n),
    });
    const second = await post({
      tenantId: TENANT,
      reference: "order.accepted:same",
      kind: "order.accepted",
      legs: legs(750n),
    });

    expect(second.deduplicated).toBe(true);
    expect(second.groupId).toBe(first.groupId);
    expect(await entryCount()).toBe("2");
  });

  /**
   * M4 and M5. Both regressions WRITE if the check is removed, so both assert
   * zero rows afterwards — CLAUDE.md rule 10: re-running a mutation must leave
   * nothing behind, or the next run is debugging the last one's litter.
   */
  it("REFUSES an unbalanced group, and writes nothing", async () => {
    await expect(
      post({
        tenantId: TENANT,
        reference: "order.accepted:bad",
        kind: "order.accepted",
        legs: [legs(100n)[0]!, { ...legs(100n)[1]!, money: gbp(99n) }],
      }),
    ).rejects.toThrow(UnbalancedPostingError);
    expect(await entryCount()).toBe("0");
  });

  it("REFUSES a single-legged posting, and writes nothing", async () => {
    await expect(
      post({
        tenantId: TENANT,
        reference: "order.accepted:one-leg",
        kind: "order.accepted",
        legs: [legs(100n)[0]!, legs(100n)[0]!],
      }),
    ).rejects.toThrow(UnbalancedPostingError);
    expect(await entryCount()).toBe("0");
  });

  it("REFUSES a mixed-currency group rather than coercing it, and writes nothing", async () => {
    await expect(
      post({
        tenantId: TENANT,
        reference: "order.accepted:mixed",
        kind: "order.accepted",
        legs: [
          legs(100n)[0]!,
          { ...legs(100n)[1]!, money: moneyFromMinorUnits(100n, "USD") },
        ],
      }),
    ).rejects.toThrow(MixedCurrencyError);
    expect(await entryCount()).toBe("0");
  });

  it("reads a balance back: debits positive, credits negative", async () => {
    await post({
      tenantId: TENANT,
      reference: "order.accepted:bal",
      kind: "order.accepted",
      legs: legs(4200n),
    });
    const { rows } = await owner.query<{ id: string }>(
      `select id from ledger_accounts where tenant_id = $1 and kind = 'participant_commitment'`,
      [TENANT],
    );
    const accountId = rows[0]!.id;
    expect(await balances(TENANT, accountId)).toEqual([{ amount: 4200n, currency: "GBP" }]);
  });
});
