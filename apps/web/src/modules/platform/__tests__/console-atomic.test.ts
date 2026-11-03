/**
 * SPEC-0005 R1a — `createOperator` IS ONE TRANSACTION (the order's stop 4; the
 * register's R-1, closed here; addendum 1, C).
 *
 * THE FAULT IS INJECTED AFTER THE TENANT'S INSERT: the ledger's
 * transaction-taking writer, `recordEventIn`, is the last write inside the
 * transaction — after the owner's user row, the tenant and the membership —
 * and here it is stood in for by one that throws when the test says so. A
 * fault there must leave no tenant, no membership, no event and no owner's
 * user row: the event and the operator land together or not at all, which is
 * the gap R-1 named (a crash between provisioning's two transactions left a
 * tenant with no `TenantCreated`, and nothing ever repaired it).
 *
 * THE MUTATION IT EXISTS FOR: the event moved out of the transaction — written
 * by `recordEvent` after the operator commits. Then the stand-in is never
 * asked (the ledger's own `recordEvent` calls its writer inside the module,
 * past this mock), `createOperator` resolves, and the first assertion is red.
 *
 * The control beside it: with the fault off, the same make succeeds and
 * writes all four — so the test's world can make an operator at all.
 *
 * This file's own namespace (rule 27): ids `c0a503e0-…`, slugs
 * `r1a-atomic-…`, addresses `…@r1a-atomic.invalid`.
 */
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ownerPool } from "@/db/__tests__/helpers";

const fault = vi.hoisted(() => ({ on: false, asked: 0 }));

vi.mock("@/modules/ledger", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/modules/ledger")>();
  return {
    ...real,
    recordEventIn: async (...args: Parameters<typeof real.recordEventIn>) => {
      fault.asked += 1;
      if (fault.on) throw new Error("the fault this test injected, after the tenant's insert");
      return real.recordEventIn(...args);
    },
  };
});

import { createOperator } from "@/modules/platform";

const SAM = "c0a503e0-0002-4000-8000-000000000001";
const SAM_EMAIL = "sam@r1a-atomic.invalid";
const OWNER = "owner@r1a-atomic.invalid";

let owner: Pool;

async function sweep(): Promise<void> {
  const { rows } = await owner.query(`select id from tenants where slug like 'r1a-atomic-%'`);
  const made = rows.map((row: { id: string }) => row.id);
  for (const table of ["events", "memberships"]) {
    await owner.query(`delete from ${table} where tenant_id = any($1::uuid[])`, [made]);
  }
  await owner.query(`delete from tenants where id = any($1::uuid[])`, [made]);
  await owner.query(`delete from platform_seats where user_id in (select id from users where email like '%@r1a-atomic.invalid')`);
  await owner.query(`delete from users where email like '%@r1a-atomic.invalid'`);
}

/** Everything a make would write, counted by this file's own names. */
async function written() {
  const { rows } = await owner.query(
    `select (select count(*) from tenants where slug like 'r1a-atomic-%')::int as tenants,
            (select count(*) from memberships m join tenants t on t.id = m.tenant_id where t.slug like 'r1a-atomic-%')::int as memberships,
            (select count(*) from events e join tenants t on t.id = e.tenant_id where t.slug like 'r1a-atomic-%')::int as events,
            (select count(*) from events where type = 'TenantCreated' and actor_user_id = $1)::int as by_sam,
            (select count(*) from users where email = $2)::int as owners`,
    [SAM, OWNER],
  );
  return rows[0] as { tenants: number; memberships: number; events: number; by_sam: number; owners: number };
}

beforeAll(async () => {
  owner = ownerPool();
  await sweep();
  await owner.query(`insert into users (id, email, display_name) values ($1, $2, 'Sam A.')`, [SAM, SAM_EMAIL]);
  await owner.query(`insert into platform_seats (user_id, granted_by, note) values ($1, null, 'the atomic test')`, [SAM]);
});

afterAll(async () => {
  try {
    await sweep();
    const { rows } = await owner.query(
      `select (select count(*) from tenants where slug like 'r1a-atomic-%')::int as tenants,
              (select count(*) from users where email like '%@r1a-atomic.invalid')::int as users`,
    );
    expect(rows, "this file leaves nothing behind").toEqual([{ tenants: 0, users: 0 }]);
  } finally {
    await owner.end();
  }
});

describe("R1a — createOperator is one transaction: a fault after the tenant's insert leaves nothing (R-1)", () => {
  it("the event's writer fails inside the transaction → no tenant, no membership, no event, no owner's row", async () => {
    fault.on = true;
    fault.asked = 0;
    try {
      await expect(
        createOperator({ name: "R1a Atomic Ltd", slug: "r1a-atomic-one", ownerEmail: OWNER, note: null }, SAM),
      ).rejects.toThrow("the fault this test injected");
    } finally {
      fault.on = false;
    }
    // The writer WAS asked — inside the make, after the tenant was written — and its failure took everything with it.
    expect(fault.asked).toBe(1);
    expect(await written()).toEqual({ tenants: 0, memberships: 0, events: 0, by_sam: 0, owners: 0 });
  });

  it("the control: with no fault the same make writes all four, the event among them", async () => {
    const made = await createOperator({ name: "R1a Atomic Ltd", slug: "r1a-atomic-one", ownerEmail: OWNER, note: null }, SAM);
    expect(made.slug).toBe("r1a-atomic-one");
    expect(await written()).toEqual({ tenants: 1, memberships: 1, events: 1, by_sam: 1, owners: 1 });
  });
});
