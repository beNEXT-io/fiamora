import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Pool } from "pg";
import { recordEvent, recordedReferences } from "../index";
import { TENANT_A, TENANT_B, cleanup, ownerPool, seedTwoTenants } from "@/db/__tests__/helpers";

/**
 * SPEC-0005 W2, ADDENDUM 1 RULING 7 — `ledger.recordedReferences`: which of
 * these references are recorded, in one read under the tenant.
 *
 * The desk's `event` check (R-22) asks whether a decision's `SettlementDecided`,
 * a returned order's `OrderReturned` and each of the auditor's rows' events
 * were recorded. Every one of them carries a reference unique in its tenant
 * (`events_tenant_reference_key`), so the answer is one query by reference —
 * never a stream read per settlement. Under the tenant: another tenant's
 * reference is never seen, whatever the caller asks.
 *
 * COMMITTED RED (W2 commit 1): a throwing stub; W2 commit 3 builds it.
 */
describe("ledger.recordedReferences (SPEC-0005 W2, ruling 7)", () => {
  let owner: Pool;
  const mine = ["w2-refs:a-1", "w2-refs:a-2"];
  const theirs = "w2-refs:b-1";

  beforeAll(async () => {
    owner = ownerPool();
    await seedTwoTenants(owner);
    await owner.query(`delete from events where reference like 'w2-refs:%'`);
    for (const reference of mine) {
      await recordEvent({ tenantId: TENANT_A, stream: `tenant:${TENANT_A}`, type: "W2ReferenceProbe", payload: {}, reference });
    }
    await recordEvent({ tenantId: TENANT_B, stream: `tenant:${TENANT_B}`, type: "W2ReferenceProbe", payload: {}, reference: theirs });
  });

  afterAll(async () => {
    await owner.query(`delete from events where reference like 'w2-refs:%'`);
    await cleanup(owner);
    await owner.end();
  });

  it("answers the recorded ones among those asked, as a set — a missing one absent, a repeat once", async () => {
    const found = await recordedReferences(TENANT_A, [...mine, "w2-refs:a-missing", mine[0] as string]);
    expect([...found].sort()).toEqual([...mine].sort());
  });

  it("never sees another tenant's reference, whatever is asked", async () => {
    expect([...(await recordedReferences(TENANT_A, [theirs]))]).toEqual([]);
    expect([...(await recordedReferences(TENANT_B, [theirs, ...mine]))]).toEqual([theirs]);
  });

  it("an empty list is an empty set", async () => {
    expect((await recordedReferences(TENANT_A, [])).size).toBe(0);
  });
});
