"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { logDriverError } from "@/app/_lib/log";
import { getSession } from "@/auth";
import { DecideRefusal, DeskRefusal, InvalidRequestError, completeDecided, decide, resolveDesk } from "@/modules/platform";
import type { ActMessage } from "../../../_components/words";

/**
 * THE ACT'S FORM, POSTED — SPEC-0005 W1: a person affirms, refuses or holds a
 * referred case from its file, and the page answers in its `?msg=` sentence.
 *
 * A MODULE-LEVEL SERVER ACTION, AND UNBOUND ON PURPOSE (Framework traps): it
 * closes over nothing a render made, so the form carries its `$ACTION_ID_…`
 * field and the harness can drive it as a browser does. Everything it needs
 * arrives in the form — the operator's slug, the asset, the settlement, the
 * act and its terms — and none of it is trusted: the SESSION is the actor,
 * `resolveDesk` proves the person's place at that operator, and `decide` reads
 * the mediator seat on the asset LIVE and asks every other gate itself.
 *
 * NEVER A 500 FOR A REFUSAL: a gate's refusal comes back as its key, a desk
 * refusal as no seat, a malformed post as `invalid` — and the redirect is
 * decided OUTSIDE the `try`, because `redirect()` throws and a `catch` would
 * swallow it (CLAUDE.md). Only a fault is logged: one that stopped the act
 * reads `failed`; one that left a decision owing something — its event, the
 * raise, the money — rides back on the result or the refusal and is logged
 * here, because `platform` returns causes and never logs them.
 *
 * "COMPLETE THE DECISION" (addendum 3, #3) posts here too, as the act
 * `complete`: `completeDecided` alone, and its answer by key — completed, and
 * what; still owed, said by the decision's lines under the attempt's own clock
 * (addendum 4, #5); or nothing owed. A fault inside it reads `complete-failed`
 * — the decision stands — never `failed`'s "nothing was decided" (#6).
 */
const actFields = z.object({
  slug: z.string().min(1).max(200),
  assetId: z.string().uuid(),
  settlementId: z.string().uuid(),
  act: z.enum(["affirm", "refuse", "hold", "complete"]),
  reasonCode: z.string().max(64),
  note: z.string().max(1000),
  holdHours: z.string().max(4),
});

export async function actOnCase(formData: FormData): Promise<void> {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const fields = actFields.safeParse({
    slug: formData.get("slug") ?? "",
    assetId: formData.get("assetId") ?? "",
    settlementId: formData.get("settlementId") ?? "",
    act: formData.get("act") ?? "",
    reasonCode: formData.get("reasonCode") ?? "",
    note: formData.get("note") ?? "",
    holdHours: formData.get("holdHours") ?? "",
  });
  // A POST THAT NAMES NO CASE has nowhere to be answered: it is nobody's form.
  if (!fields.success) redirect("/");
  const { slug, assetId, settlementId, act, reasonCode, note, holdHours } = fields.data;

  let message: ActMessage;
  try {
    const desk = await resolveDesk(session.userId, slug);
    // A HOLD'S HOURS, a whole number or nothing: anything else is out of range,
    // and `decide` says so in its own sentence.
    const hours = holdHours === "" ? undefined : /^\d+$/.test(holdHours) && holdHours.length <= 3 ? Number.parseInt(holdHours, 10) : -1;
    if (act === "complete") {
      const done = await completeDecided(desk, assetId, settlementId, { actorUserId: session.userId });
      for (const fault of done.faults) logDriverError("platform", "decide: completing the decision", fault);
      message =
        done.owed.raise || done.owed.money
          ? "still-owed"
          : done.completed.raise && done.completed.money
            ? "completed-refusal-money"
            : done.completed.raise
              ? done.act === "affirm"
                ? "completed-affirmation"
                : "completed-refusal"
              : done.completed.money
                ? "completed-money"
                : "nothing-owed";
    } else {
      const result = await decide(desk, assetId, settlementId, {
        actorUserId: session.userId,
        act,
        reasonCode,
        note,
        ...(act === "hold" && hours !== undefined ? { holdHours: hours } : {}),
      });
      for (const fault of result.faults) logDriverError("platform", "decide: completing the decision", fault);
      message =
        result.act === "hold"
          ? "held"
          : result.owed.money
            ? "money-owed"
            : result.owed.raise
              ? "raise-owed"
              : result.act === "affirm"
                ? "affirmed"
                : "refused";
    }
  } catch (cause) {
    if (cause instanceof DecideRefusal) {
      for (const fault of cause.faults) logDriverError("platform", "decide: completing the decision", fault);
      message = cause.key;
    } else if (cause instanceof DeskRefusal) message = "no-seat";
    else if (cause instanceof InvalidRequestError) message = "invalid";
    else if (act === "complete") {
      logDriverError("platform", "decide: completing the decision", cause);
      message = "complete-failed";
    } else {
      logDriverError("platform", "decide", cause);
      message = "failed";
    }
  }
  redirect(`/o/${encodeURIComponent(slug)}/assets/${assetId}?tab=mediate&case=${settlementId}&msg=${message}`);
}
