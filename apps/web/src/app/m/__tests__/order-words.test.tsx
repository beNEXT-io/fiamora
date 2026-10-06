/**
 * SPEC-0005 W1, ADDENDUM 4 — A RETURNED ORDER, IN THE INVESTOR'S WORDS.
 *
 * #10 — `returned` keeps the investor's word. A person's refusal after
 * acceptance returns the order (addendum 3, #5), and the investor's words are
 * unchanged (I-8): their order line still reads what it read, *Accepted*, and
 * the settlement line beside it says *Returned*. The pair that diverges most
 * (rule 20) is `returned` against the word it does NOT read — its own name —
 * so the map is pinned on exactly that, through the map the page renders.
 *
 * #3 — a stale resubmission of a returned order comes back as
 * `?msg=order_returned`, which the banner must be able to say: the ruled
 * sentence, in a party's words — no grounds.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { InvestorBanner, searchParamsSchema } from "../[slug]/invest/_components/messages";
import { ORDER_WORDS } from "../[slug]/invest/_words";

describe("a returned order, in the investor's words (W1, addendum 4)", () => {
  it("reads as it did when accepted — never its own name (#10)", () => {
    expect(ORDER_WORDS.returned).toBe(ORDER_WORDS.accepted);
    expect(ORDER_WORDS.returned).toBe("Accepted");
    expect(ORDER_WORDS.returned.toLowerCase()).not.toContain("return");
  });

  it("its resubmission's banner is a key the page parses, and says the ruled sentence — no grounds (#3)", () => {
    const parsed = searchParamsSchema.safeParse({ msg: "order_returned" });
    expect(parsed.success, "order_returned is one of the banner's own keys").toBe(true);
    const html = renderToStaticMarkup(<InvestorBanner code="order_returned" />);
    expect(html).toContain("this order was accepted and then returned — see its settlement; place a new order if you wish");
    for (const ground of ["refus", "reason", "sanction", "DECISION_", "SUBJECT_"]) expect(html, ground).not.toContain(ground);
  });
});
