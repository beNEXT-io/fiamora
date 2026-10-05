import { afterEach, describe, expect, it, vi } from "vitest";
import { createHarness } from "../_harness.mjs";

/**
 * `submitForm` CARRIES THE HIDDEN INPUTS OF THE FORM IT PICKED — not of the
 * first form that happens to share its server action.
 *
 * SPEC-0005 W1's act forms are three on one case file — Affirm, Refuse, Hold —
 * and all three post ONE module-level action, so React renders the same
 * `$ACTION_ID_…` field into each. The harness picked the right action by the
 * `near` marker and then read the hidden inputs from the action id's FIRST
 * occurrence on the page: driving Hold would have posted Affirm's `act`, and a
 * smoke asserting "a hold was recorded" would have been asserting against a
 * form it never submitted (the W1 review's #7, met while building its fix).
 *
 * No server runs: `fetch` is stubbed, and what it is handed is the assertion.
 */
describe("submitForm — the form the marker names, with that form's own hidden inputs", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const page = ["affirm", "refuse", "hold"]
    .map(
      (act) =>
        `<form action=""><input type="hidden" name="$ACTION_ID_0123abcd"/>` +
        `<input type="hidden" name="settlementId" value="s-1"/><input type="hidden" name="act" value="${act}"/>` +
        `<select name="reasonCode"></select><button type="submit">${act}</button></form>`,
    )
    .join("");

  async function posted(near) {
    const sent = [];
    vi.stubGlobal("fetch", async (url, init) => {
      sent.push({ url, body: init.body });
      return new Response(null, { status: 303, headers: { location: "/case?msg=ok" } });
    });
    const { submitForm } = createHarness({ origin: "http://harness.invalid" });
    const result = await submitForm(page, "", { reasonCode: "HOLD_ESCALATED" }, "/case", { near });
    expect(result.location).toBe("/case?msg=ok");
    expect(sent).toHaveLength(1);
    return sent[0].body;
  }

  it("the third of three forms sharing one action: its own act, never the first's", async () => {
    const body = await posted('name="act" value="hold"');
    expect(body.get("act")).toBe("hold");
    expect(body.get("settlementId")).toBe("s-1");
    expect(body.get("reasonCode"), "the field the person chose").toBe("HOLD_ESCALATED");
    expect(body.has("$ACTION_ID_0123abcd")).toBe(true);
  });

  it("and the first, picked by its own marker, is still the first", async () => {
    expect((await posted('name="act" value="affirm"')).get("act")).toBe("affirm");
  });
});
