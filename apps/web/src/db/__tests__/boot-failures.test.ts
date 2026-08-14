import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The boot check must say what is wrong AND what to do.
 *
 * Without this, a stopped Postgres surfaced as an AggregateError with an EMPTY
 * message and a stack pointing into a query — naming neither the database, nor
 * docker, nor any fix. It cost a real debugging detour, on a day that had
 * already spent one on an equally silent auth failure.
 */

const query = vi.fn();
vi.mock("pg", () => ({ Pool: class { query = query; } }));

beforeEach(() => {
  query.mockReset();
  vi.stubEnv("APP_DATABASE_URL", "postgres://fiamora_app:secret@localhost:5432/fiamora");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

async function assertRuntimeRole() {
  const { assertRuntimeRole } = await import("../index");
  return assertRuntimeRole();
}

function pgError(code: string) {
  const error = new Error("") as Error & { code: string };
  error.code = code;
  return error;
}

describe("assertRuntimeRole — an unreachable database", () => {
  it("names Postgres and the command that starts it", async () => {
    query.mockRejectedValue(pgError("ECONNREFUSED"));

    const thrown = await assertRuntimeRole().catch((cause) => cause);
    expect(thrown.message).toMatch(/cannot reach the database/);
    expect(thrown.message).toMatch(/localhost:5432\/fiamora/);
    expect(thrown.message).toMatch(/pnpm db:up/);
    expect(thrown.message).toMatch(/Docker/);
  });

  it("NEVER puts the password in the message", async () => {
    // The connection string carries one, and this goes to a terminal, a log
    // aggregator, and frequently into a pasted bug report.
    query.mockRejectedValue(pgError("ECONNREFUSED"));

    const thrown = await assertRuntimeRole().catch((cause) => cause);
    expect(thrown.message).not.toContain("secret");
    expect(thrown.message).not.toContain("fiamora_app:");
  });

  it("gives different advice for rejected credentials", async () => {
    // A refused connection and a refused password share no fix.
    query.mockRejectedValue(pgError("28P01"));

    const thrown = await assertRuntimeRole().catch((cause) => cause);
    expect(thrown.message).toMatch(/rejected our credentials/);
    expect(thrown.message).toMatch(/01-app-role\.sh/);
    expect(thrown.message).not.toMatch(/pnpm db:up`\)/);
  });

  it("still refuses to start on an unrecognised failure", async () => {
    // Fail closed: an unknown fault must not become "carry on without checking".
    query.mockRejectedValue(pgError("SOMETHING_NEW"));

    const thrown = await assertRuntimeRole().catch((cause) => cause);
    expect(thrown.message).toMatch(/Refusing to start/);
    expect(thrown.message).toMatch(/row-level security unverified/);
  });

  it("keeps the original error as `cause`", async () => {
    const original = pgError("ECONNREFUSED");
    query.mockRejectedValue(original);

    const thrown = await assertRuntimeRole().catch((cause) => cause);
    expect(thrown.cause).toBe(original);
  });

  it("still refuses a privileged role, which is what A16 is actually for", async () => {
    query.mockResolvedValue({
      rows: [{ current_user: "fiamora", rolsuper: true, rolbypassrls: false }],
    });

    await expect(assertRuntimeRole()).rejects.toThrow(/is a SUPERUSER/);
  });

  it("passes for the least-privilege role", async () => {
    query.mockResolvedValue({
      rows: [{ current_user: "fiamora_app", rolsuper: false, rolbypassrls: false }],
    });

    await expect(assertRuntimeRole()).resolves.toBeUndefined();
  });
});
