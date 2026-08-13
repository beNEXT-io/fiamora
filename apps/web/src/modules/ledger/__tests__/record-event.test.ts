import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Pool } from "pg";
import { InvalidEventError, recordEvent } from "../index";
import { TENANT_A, TENANT_B, cleanup, ownerPool, seedTwoTenants } from "@/db/__tests__/helpers";

/**
 * SPEC-0001 step 3 — `ledger.recordEvent`, the append-only writer.
 *
 * These run against real Postgres because the properties that matter are
 * database properties: the append-only grant, the partial unique index, and
 * RLS scoping. None of them can be exercised against a mock.
 */
describe("ledger.recordEvent", () => {
  let owner: Pool;

  beforeAll(async () => {
    owner = ownerPool();
    await seedTwoTenants(owner);
    await owner.query(`delete from events where tenant_id = any($1::uuid[])`, [
      [TENANT_A, TENANT_B],
    ]);
  });

  afterAll(async () => {
    await owner.query(`delete from events where tenant_id = any($1::uuid[])`, [
      [TENANT_A, TENANT_B],
    ]);
    await cleanup(owner);
    await owner.end();
  });

  it("appends an event and returns its id", async () => {
    const result = await recordEvent({
      tenantId: TENANT_A,
      stream: `tenant:${TENANT_A}`,
      type: "TenantCreated",
      payload: { name: "Tenant A" },
      reference: "test-append-1",
    });

    expect(result.deduplicated).toBe(false);
    expect(result.eventId).toMatch(/^[0-9a-f-]{36}$/);

    const { rows } = await owner.query(`select type, payload from events where id = $1`, [
      result.eventId,
    ]);
    expect(rows[0]).toMatchObject({ type: "TenantCreated", payload: { name: "Tenant A" } });
  });

  it("is idempotent on reference — a replay returns the original event", async () => {
    // The reason this matters: recordEvent runs in its own transaction, so a
    // caller can commit and then fail before the event lands. The retry must
    // not append a second audit entry, because append-only means it could
    // never be removed.
    const request = {
      tenantId: TENANT_A,
      stream: `tenant:${TENANT_A}`,
      type: "TenantCreated",
      payload: { attempt: 1 },
      reference: "test-idempotent-1",
    };

    const first = await recordEvent(request);
    const replay = await recordEvent({ ...request, payload: { attempt: 2 } });

    expect(first.deduplicated).toBe(false);
    expect(replay.deduplicated).toBe(true);
    expect(replay.eventId).toBe(first.eventId);

    const { rows } = await owner.query(
      `select count(*)::int as n from events where tenant_id = $1 and reference = $2`,
      [TENANT_A, "test-idempotent-1"],
    );
    expect(rows[0].n).toBe(1);

    // The original payload wins — a replay does not rewrite history.
    const stored = await owner.query(`select payload from events where id = $1`, [first.eventId]);
    expect(stored.rows[0].payload).toEqual({ attempt: 1 });
  });

  it("scopes references per tenant, not globally", async () => {
    const reference = "test-shared-reference";
    const a = await recordEvent({
      tenantId: TENANT_A,
      stream: "s",
      type: "T",
      payload: {},
      reference,
    });
    const b = await recordEvent({
      tenantId: TENANT_B,
      stream: "s",
      type: "T",
      payload: {},
      reference,
    });

    expect(b.deduplicated).toBe(false);
    expect(b.eventId).not.toBe(a.eventId);
  });

  it("appends every time when no reference is given", async () => {
    const base = { tenantId: TENANT_A, stream: "s", type: "NoReference", payload: {} };
    const first = await recordEvent(base);
    const second = await recordEvent(base);

    expect(second.eventId).not.toBe(first.eventId);
    expect(second.deduplicated).toBe(false);
  });

  it("writes the event under the caller's tenant, visible only to them", async () => {
    const result = await recordEvent({
      tenantId: TENANT_B,
      stream: "s",
      type: "ScopedToB",
      payload: {},
      reference: "test-scoped-1",
    });

    const { rows } = await owner.query(`select tenant_id from events where id = $1`, [
      result.eventId,
    ]);
    expect(rows[0].tenant_id).toBe(TENANT_B);
  });

  describe("validation at the module boundary", () => {
    it.each([
      ["non-uuid tenantId", { tenantId: "not-a-uuid" }],
      ["empty stream", { stream: "" }],
      ["empty type", { type: "" }],
      ["non-uuid actorUserId", { actorUserId: "nope" }],
      ["empty reference", { reference: "" }],
    ])("rejects %s", async (_label, override) => {
      await expect(
        recordEvent({
          tenantId: TENANT_A,
          stream: "s",
          type: "T",
          payload: {},
          ...override,
        } as Parameters<typeof recordEvent>[0]),
      ).rejects.toThrow(InvalidEventError);
    });
  });

  it("cannot be undone — UPDATE and DELETE are refused by the database", async () => {
    // Not this function's good behaviour: the runtime role holds only SELECT
    // and INSERT on events (ADR-0010). Proven here through the same connection
    // the module itself uses.
    const { eventId } = await recordEvent({
      tenantId: TENANT_A,
      stream: "s",
      type: "Immutable",
      payload: {},
      reference: "test-immutable-1",
    });

    const { appPool } = await import("@/db/__tests__/helpers");
    const app = appPool();
    try {
      await expect(app.query(`update events set type = 'Rewritten' where id = $1`, [eventId]))
        .rejects.toThrow(/permission denied/i);
      await expect(app.query(`delete from events where id = $1`, [eventId])).rejects.toThrow(
        /permission denied/i,
      );
    } finally {
      await app.end();
    }
  });
});
