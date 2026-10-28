/**
 * SPEC-0005 W1, ADDENDUM 4 #6 — A FAULT INSIDE "COMPLETE THE DECISION" SAYS
 * WHAT HAPPENED: the completion could not be attempted, and the decision
 * stands. The act's generic fault sentence — "nothing was decided" — would be
 * false on a case that is decided.
 *
 * The action is driven as it is, with `platform`'s door replaced by one that
 * faults: the fault's own path (a driver error, logged through
 * `logDriverError`'s marker) is what is under test, and no database is needed
 * to raise it.
 *
 * DESK CHORE 8a (the order §0.3; addendum 1): A FAULT GOES BACK TO THE FORM
 * THAT WAS FILLED — chore 6's rule — so `complete-failed` lands on the complete
 * page and the act's own `failed` on its act's page, each with its sentence;
 * every success and every gate's refusal lands on the case page instead.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

const SLUG = "w1-complete-failed";
const ASSET = "c0de0006-0000-4000-8000-000000000001";
const CASE = "c0de0006-0000-4000-8000-000000000002";
const USER = "c0de0006-0000-4000-8000-000000000003";

vi.mock("@/auth", () => ({
  getSession: async () => ({ userId: USER, subject: "complete-failed", email: "x@complete-failed.invalid", issuer: "urn:fiamora:test", absoluteExpiry: 0, issuedAt: 0 }),
}));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`NEXT_REDIRECT ${to}`);
  },
}));
vi.mock("@/modules/platform", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/modules/platform")>();
  return {
    ...actual,
    resolveDesk: async () => ({ tenantId: "c0de0006-0000-4000-8000-000000000004", seats: [{ assetId: ASSET, role: "mediator" }], membership: null }),
    // A DRIVER FAULT, as `pg` raises one: the connection gone mid-request.
    completeDecided: async () => {
      throw Object.assign(new Error("Connection terminated unexpectedly"), { code: "57P01" });
    },
    decide: async () => {
      throw Object.assign(new Error("Connection terminated unexpectedly"), { code: "57P01" });
    },
  };
});

import { SERVER_ERROR_SENTINEL } from "@/log";
import { actMessageOf } from "../_components/words";
import { actOnCase } from "../[slug]/assets/[assetId]/actions";

describe("a fault inside \"complete the decision\" (addendum 4, #6)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("comes back as `complete-failed`, in its own sentence — the decision stands — and is logged as a fault", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const form = new FormData();
    for (const [field, value] of Object.entries({ slug: SLUG, assetId: ASSET, settlementId: CASE, act: "complete", reasonCode: "", note: "", holdHours: "" })) {
      form.set(field, value);
    }
    // BACK TO THE FORM THAT WAS FILLED (desk chore 8a): the complete page, which says it.
    await expect(actOnCase(form)).rejects.toThrow(`NEXT_REDIRECT /o/${SLUG}/assets/${ASSET}/cases/${CASE}/complete?msg=complete-failed`);
    expect(actMessageOf("complete-failed")).toBe("the completion could not be attempted — the decision stands; try again");
    expect(errors).toHaveBeenCalledWith(`${SERVER_ERROR_SENTINEL} [platform] decide: completing the decision failed`, {
      name: "Error",
      code: "57P01",
      constraint: undefined,
    });
  });

  it("the act's own fault, `failed` — nothing was decided — back to the act's page it was posted from (desk chore 8a, §0.3)", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const form = new FormData();
    for (const [field, value] of Object.entries({
      slug: SLUG, assetId: ASSET, settlementId: CASE, act: "affirm", reasonCode: "DECISION_REVIEWED_NO_CONCERN", note: "", holdHours: "",
    })) {
      form.set(field, value);
    }
    await expect(actOnCase(form)).rejects.toThrow(`NEXT_REDIRECT /o/${SLUG}/assets/${ASSET}/cases/${CASE}/affirm?msg=failed`);
    expect(actMessageOf("failed")).toBe("the act could not be recorded — nothing was decided; try again");
    expect(errors).toHaveBeenCalledWith(`${SERVER_ERROR_SENTINEL} [platform] decide failed`, { name: "Error", code: "57P01", constraint: undefined });
  });
});
