"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { logDriverError } from "@/app/_lib/log";
import { getSession } from "@/auth";
import {
  AuditRefusal,
  DecideRefusal,
  DeskRefusal,
  type FindingSubject,
  InvalidRequestError,
  attest,
  completeDecided,
  decide,
  recordFinding,
  resolveDesk,
  setExceptionStatus,
} from "@/modules/platform";
import { renderAttestation } from "../../../_components/attestation-document";
import type { ActMessage, AuditMessage } from "../../../_components/words";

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

/**
 * THE AUDITOR'S FORMS, POSTED — SPEC-0005 W2 (§4.13): a finding recorded, an
 * exception explained, closed or reopened, the asset attested; the page
 * answers on the Audit tab in its `?msg=` sentence.
 *
 * `actOnCase`'s shape, and for its reasons: MODULE-LEVEL AND UNBOUND, so every
 * form carries its `$ACTION_ID_…` field; everything arrives in the form and
 * none of it is trusted — the SESSION is the actor, `resolveDesk` proves the
 * person's place at the operator, and the three platform calls ask for the
 * auditor seat on the asset LIVE and every other gate themselves. The
 * attestation's renderer is the app's, handed in (addendum 1, ruling 3).
 *
 * NEVER A 500 FOR A REFUSAL: a gate's refusal comes back as its key, a desk
 * refusal as no seat, a malformed post as `invalid`; the redirect is decided
 * OUTSIDE the `try`. A fault that stopped the act reads `failed` and is
 * logged; one caught after the row stood — the heal's, an event's — rides
 * back on the result and is logged here, because `platform` never logs.
 *
 * AN ATTESTATION NAMES ITSELF in the redirect, and the page says the block
 * of the one it finds among this asset's — the record's figure, never the
 * address's.
 */
const auditFields = z.object({
  slug: z.string().min(1).max(200),
  assetId: z.string().uuid(),
  act: z.enum(["record", "explain", "close", "reopen", "attest"]),
  key: z.string().max(200),
  subject: z.string().max(100),
  note: z.string().max(2000),
  periodFrom: z.string().max(10),
  periodTo: z.string().max(10),
  finding: z.string().max(4000),
});

/** The record form's subject as the select spells it — `settlement:⟨id⟩`, `holder:⟨key⟩`, `asset` — or null; `recordFinding` validates the rest. */
function findingSubjectOf(value: string): FindingSubject | null {
  if (value === "asset") return { kind: "asset" };
  if (value.startsWith("settlement:")) return { kind: "settlement", settlementId: value.slice("settlement:".length) };
  if (value.startsWith("holder:")) return { kind: "holder", accountKey: value.slice("holder:".length) };
  return null;
}

export async function actOnAudit(formData: FormData): Promise<void> {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const fields = auditFields.safeParse({
    slug: formData.get("slug") ?? "",
    assetId: formData.get("assetId") ?? "",
    act: formData.get("act") ?? "",
    key: formData.get("key") ?? "",
    subject: formData.get("subject") ?? "",
    note: formData.get("note") ?? "",
    periodFrom: formData.get("periodFrom") ?? "",
    periodTo: formData.get("periodTo") ?? "",
    finding: formData.get("finding") ?? "",
  });
  // A POST THAT NAMES NO ASSET has nowhere to be answered: it is nobody's form.
  if (!fields.success) redirect("/");
  const { slug, assetId, act, key, subject, note, periodFrom, periodTo, finding } = fields.data;

  let message: AuditMessage;
  let attestationId: string | null = null;
  try {
    const desk = await resolveDesk(session.userId, slug);
    if (act === "record") {
      const named = findingSubjectOf(subject);
      if (!named) throw new InvalidRequestError("the subject is not one the form offers");
      const done = await recordFinding(desk, assetId, { actorUserId: session.userId, subject: named, note });
      for (const fault of done.faults) logDriverError("platform", "audit: recording a finding", fault);
      message = "recorded";
    } else if (act === "attest") {
      const done = await attest(desk, assetId, { actorUserId: session.userId, periodFrom, periodTo, finding }, renderAttestation);
      for (const fault of done.faults) logDriverError("platform", "audit: attesting", fault);
      message = "attested";
      attestationId = done.attestationId;
    } else {
      const status = act === "explain" ? "explained" : act === "close" ? "closed" : "open";
      const done = await setExceptionStatus(desk, assetId, { actorUserId: session.userId, key, status, note });
      for (const fault of done.faults) logDriverError("platform", "audit: setting a status", fault);
      message = act === "explain" ? "explained" : act === "close" ? "closed" : "reopened";
    }
  } catch (cause) {
    if (cause instanceof AuditRefusal) message = cause.key;
    else if (cause instanceof DeskRefusal) message = "no-seat";
    else if (cause instanceof InvalidRequestError) message = "invalid";
    else {
      logDriverError("platform", `audit: ${act}`, cause);
      message = "failed";
    }
  }
  redirect(
    `/o/${encodeURIComponent(slug)}/assets/${assetId}?tab=audit&msg=${message}${attestationId ? `&attestation=${attestationId}` : ""}`,
  );
}
