"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { logDriverError } from "@/app/_lib/log";
import { logRefusal } from "@/log";
import { getSession } from "@/auth";
import { setSeatLink } from "@/app/_lib/seat-link-cookie";
import { type DraftValues, clearFormDraft, setFormDraft } from "@/app/_lib/form-draft-cookie";
import { ChainSeam, isRefusal } from "@/modules/chain";
import { RulesetNotSelectableError, UnknownRulesetError } from "@/modules/compliance";
import {
  AuditRefusal,
  DUTIES,
  DecideRefusal,
  DeskRefusal,
  type FindingSubject,
  InvalidRequestError,
  IssuerSeatRequiresMediatorError,
  OfferingAssetNotOnChainError,
  OfferingCurrencyMismatchError,
  OfferingNameTakenError,
  PolicyActRefusal,
  REFERRAL_GROUNDS,
  REFERRAL_SAMPLE_MAX,
  REFERRAL_SETTINGS,
  RulesetNotSelectedError,
  SeatActRefusal,
  SettlementNotRefusableError,
  SupplyExceededError,
  attest,
  completeDecided,
  decide,
  inviteToSeat,
  listAssets,
  parseTokenAmount,
  publishOffering,
  readOffering,
  recordFinding,
  recordPolicy,
  refuseIngestedSettlement,
  resolveDesk,
  revokeSeat,
  setExceptionStatus,
  tokenExponentOf,
  withdrawSeatInvitation,
} from "@/modules/platform";
import { renderAttestation } from "../../../_components/attestation-document";
import {
  CASE_ACTS,
  STATUS_OF_ACT,
  assetPath,
  attestPath,
  caseActPath,
  casePath,
  entitiesPath,
  exceptionActPath,
  groundField,
  issuerOrAdminFrom,
  operatorFrom,
  policyPath,
  publishPath,
  recordExceptionPath,
  refuseSettlementPath,
  revokeSeatPath,
  seatsPath,
  tokenizePath,
  withdrawInvitationPath,
} from "../../../_components/operator-form";
import { ACT_FORM_ANSWERS, AUDIT_FORM_ANSWERS, completionMessage, type ActMessage, type AuditMessage, type SeatMessage } from "../../../_components/words";

/**
 * THE ACT'S FORM, POSTED — SPEC-0005 W1: a person affirms, refuses or holds a
 * referred case, from the act's own page since desk chore 8a, and a page
 * answers in its `?msg=` sentence.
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
 *
 * WHERE IT ANSWERS (desk chore 8a, the order §3; §0.3): the form's own terms
 * and a fault BACK TO THE ACT PAGE that was filled (`ACT_FORM_ANSWERS`, the
 * list that page reads; chore 6's rule); no seat and a settlement not this
 * asset's on the MEDIATE TAB, the two whose case page is a 404 for their
 * reader (W1's rule; the reading's C3, amended); every success and every
 * other gate's refusal on THE CASE PAGE, which says it. ONE EMITTER, its
 * target decided before it (`banner-codes.test.ts`'s sixth). The body is
 * W1's; the act's closed list is the route's own, `CASE_ACTS`.
 */
const actFields = z.object({
  slug: z.string().min(1).max(200),
  assetId: z.string().uuid(),
  settlementId: z.string().uuid(),
  act: z.enum(CASE_ACTS),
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
      // THE ANSWER IN ITS ONE HOME (R-42, chain chore 3): `completionMessage`, its table a test.
      message = completionMessage(done);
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
  const toForm = (ACT_FORM_ANSWERS as readonly string[]).includes(message);
  const toTab = message === "no-seat" || message === "unknown";
  const target = toForm ? caseActPath(slug, assetId, settlementId, act) : toTab ? assetPath(slug, assetId) : casePath(slug, assetId, settlementId);
  // THE TWO WHOSE CASE PAGE IS GONE FOR THEIR READER land on the Settlements tab — the Mediate tab's until desk chore 8c.
  redirect(`${target}?msg=${message}${toTab ? "&tab=settlements" : ""}`);
}

/**
 * THE AUDITOR'S FORMS, POSTED — SPEC-0005 W2 (§4.13): a finding recorded, an
 * exception explained, closed or reopened, the asset attested; the page
 * answers on the Audit tab in its `?msg=` sentence.
 *
 * WHERE IT ANSWERS (desk chore 8b, §0.6): every act is a page of its own now,
 * and the form's own terms — not understood, a subject off the list, not a
 * holder, a period out of order, a finding missing, a fault
 * (`AUDIT_FORM_ANSWERS`) — go BACK TO THE PAGE THAT WAS FILLED: the record
 * page, the attest page, or the exception's act page by its key and act.
 * Every success and every gate's refusal — no seat, no such exception,
 * already, no cursor, not tokenised — land on the Audit tab, with the
 * attestation named. One emitter, its target decided first, so
 * `banner-codes` stays at nine.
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
      // THE ACT'S STATUS FROM ITS ONE MAP (R-45, chain chore 3) — the platform refuses what the status does not admit.
      const status = STATUS_OF_ACT[act];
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
  const toForm = (AUDIT_FORM_ANSWERS as readonly string[]).includes(message);
  const target = !toForm
    ? assetPath(slug, assetId)
    : act === "record"
      ? recordExceptionPath(slug, assetId)
      : act === "attest"
        ? attestPath(slug, assetId)
        : exceptionActPath(slug, assetId, key, act);
  redirect(`${target}?msg=${message}${toForm ? "" : `&tab=audit${attestationId ? `&attestation=${attestationId}` : ""}`}`);
}

/**
 * THE SEATS' THREE ACTS, POSTED — SPEC-0005 W3 §4.6; desk chore 6, §3.7:
 * invite a professional to a seat on this asset, withdraw a pending or
 * expired invitation, revoke a live seat. One action with an `act`, as the
 * case's and the audit's are — its body, its fields and its three platform
 * calls W3's; what desk chore 6 changed is where it answers.
 *
 * THE OPERATOR FROM THE FORM, PROVEN (`operatorFrom`, desk chore 1's
 * helper): `ownerOrAdminDesk` resolves the slug against the person's own
 * standing and asks for the owner's or an admin's membership there. A person
 * the form does not admit — a seat holder with standing, a stranger, another
 * operator's owner — is sent to this asset's SEATS PAGE with the one
 * sentence, which admits a seat holder to read it and answers a stranger
 * with its 404. Then the act in `platform`, which reads the asset, the
 * invitation or the seat UNDER THE DESK and, for withdraw and revoke, UNDER
 * THIS ASSET (addendum 1 §5): another operator's, or another asset's, is
 * nothing there.
 *
 * WHERE IT ANSWERS (§3.7): on the seats page — success with no sentence, the
 * record itself shows the change (the mask after an invite, the row moved
 * after the others); every refusal there with its sentence; a `DeskRefusal`
 * there with none, whose gate answers — save `seat_reason` and `seat_failed`,
 * which go back to the page the form was on: the revoke page, the withdraw
 * page, or for an invite the seats page itself. ONE EMITTER, its target
 * decided before it (`banner-codes.test.ts`'s eighth).
 *
 * NEVER A 500 FOR A REFUSAL: a seat refusal is its key, a malformed field
 * `seat_invalid`, a fault `seat_failed` (logged); the redirect decided
 * outside the `try` (CLAUDE.md). After an invite, the link cookie names the
 * invitation, so the seats page shows its mask once — the token travels
 * nowhere else (W3 addendum 1, ruling 15).
 */
const seatFields = z.object({
  slug: z.string().min(1).max(200),
  assetId: z.string().uuid(),
  act: z.enum(["invite", "withdraw", "revoke"]),
  email: z.string().max(320),
  role: z.string().max(16),
  reason: z.string().max(1000),
  invitationId: z.string().max(64),
  seatId: z.string().max(64),
});

/** Where a post the form does not admit is answered: this asset's seats page, with the one sentence. */
const seatRefused = (slug: string, formData: FormData): string =>
  `${seatsPath(encodeURIComponent(slug), encodeURIComponent(String(formData.get("assetId") ?? "")))}?msg=seat_owner_only`;

export async function actOnSeats(formData: FormData): Promise<void> {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const fields = seatFields.safeParse({
    slug: formData.get("slug") ?? "",
    assetId: formData.get("assetId") ?? "",
    act: formData.get("act") ?? "",
    email: formData.get("email") ?? "",
    role: formData.get("role") ?? "",
    reason: formData.get("reason") ?? "",
    invitationId: formData.get("invitationId") ?? "",
    seatId: formData.get("seatId") ?? "",
  });
  // A POST THAT NAMES NO ASSET has nowhere to be answered: it is nobody's form.
  if (!fields.success) redirect("/");
  const { assetId, act, email, role, reason, invitationId, seatId } = fields.data;

  // Decided outside any `try`: the refusal is a redirect, and `redirect()` throws.
  const { desk, slug } = await operatorFrom(formData, session.userId, seatRefused);
  // THE TWO PAGES IT CAN ANSWER ON: the seats page, and the page the form was on — each id encoded, as it came from a form.
  const at = encodeURIComponent(slug);
  const seats = seatsPath(at, assetId);
  const formPage =
    act === "revoke"
      ? revokeSeatPath(at, assetId, encodeURIComponent(seatId))
      : act === "withdraw"
        ? withdrawInvitationPath(at, assetId, encodeURIComponent(invitationId))
        : seats;

  let message: SeatMessage | null = null;
  let nothingThere = false;
  let minted: { invitationId: string; token: string } | null = null;
  try {
    if (act === "invite") {
      const done = await inviteToSeat(desk, { actorUserId: session.userId, assetId, email, role: role as "issuer" | "mediator" | "auditor" });
      minted = { invitationId: done.invitationId, token: done.token };
    } else if (act === "withdraw") {
      await withdrawSeatInvitation(desk, { actorUserId: session.userId, assetId, invitationId, reason });
    } else {
      await revokeSeat(desk, { actorUserId: session.userId, assetId, seatId, reason });
    }
  } catch (cause) {
    if (cause instanceof SeatActRefusal) message = cause.reason === "not-live" ? "seat_not_live" : cause.reason === "not-pending" ? "seat_not_pending" : `seat_${cause.reason}`;
    // ANOTHER OPERATOR'S ASSET, under this one's slug: nothing there — the seats page says so in its own way.
    else if (cause instanceof DeskRefusal) nothingThere = true;
    else if (cause instanceof InvalidRequestError) message = "seat_invalid";
    else {
      logDriverError("platform", `seats: ${act}`, cause);
      message = "seat_failed";
    }
  }
  if (minted) await setSeatLink(minted);
  // A BLANK REASON, OR A FAULT, BACK TO THE FORM THAT WAS FILLED; everything else on the seats page, where the record shows it.
  const target = message === "seat_reason" || message === "seat_failed" ? formPage : seats;
  redirect(nothingThere || message === null ? seats : `${target}?msg=${message}`);
}

const policyFields = z.object({
  slug: z.string().min(1).max(200),
  assetId: z.string().uuid(),
  duties: z.string().max(16),
  // R2a: THE SECOND KEY — its setting, and the two numbers as typed (each read only where its ground is ticked).
  referral: z.string().max(16),
  threshold: z.string().max(64),
  sample: z.string().max(32),
  reason: z.string().max(1000),
});

/** A sample as typed: a whole number of at most ten digits, under the column's ceiling — else not understood. */
function sampleOf(typed: string): number | null {
  const trimmed = typed.trim();
  if (!/^\d{1,10}$/.test(trimmed)) return null;
  const n = Number.parseInt(trimmed, 10);
  return n <= REFERRAL_SAMPLE_MAX ? n : null;
}

/**
 * THE POLICY'S ACT (SPEC-0005 W4, ruling 6.4; stop 3 — R2a, stop 2 (b): both keys) — posted from the policy page. The
 * operator from the form, proven (`operatorFrom`): the owner or an admin; anyone else is answered on this asset's
 * seats page with the owner-only sentence, as the seats' own acts answer them. The recorder is the session's, never
 * the form's.
 *
 * THE SECOND KEY AS THE FORM POSTS IT (R2a): the setting a known word; the grounds read by their own fields
 * (`groundField`), and only where the setting reads grounds — a box left ticked under *every* is not a ground of
 * *every*; the threshold parsed as whole units of the asset by the house's one parser (`parseTokenAmount`, F7) and
 * the sample as a whole number, each only where its ground is ticked — a number typed beside an unticked box is not a
 * ground. A ticked ground whose number is not one is the grounds' refusal before the act; the module judges the rest.
 *
 * WHERE IT ANSWERS (chore 4's rule): a refusal of the form — a word that is neither, a blank reason, grounds not
 * understood, the agent, a version someone recorded a moment ago, a fault — back to the policy page with its
 * sentence, and, but for the version, WHAT WAS TYPED KEPT (R1c's draft cookie): the page reads it back. Success to the
 * seats page with the version recorded, whose banner reads that version from the history (addendum 1, I), and the
 * draft cleared. Another operator's asset under this slug is nothing there: the seats page, with nothing said. Every
 * `redirect()` outside a `try`, or in its `catch` (Framework traps).
 */
export async function recordAssetPolicy(formData: FormData): Promise<void> {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const fields = policyFields.safeParse({
    slug: formData.get("slug") ?? "",
    assetId: formData.get("assetId") ?? "",
    duties: formData.get("duties") ?? "",
    referral: formData.get("referral") ?? "",
    threshold: formData.get("threshold") ?? "",
    sample: formData.get("sample") ?? "",
    reason: formData.get("reason") ?? "",
  });
  // A POST THAT NAMES NO ASSET has nowhere to be answered: it is nobody's form.
  if (!fields.success) redirect("/");
  const { assetId, duties, referral, threshold: thresholdTyped, sample: sampleTyped, reason } = fields.data;

  // Decided outside any `try`: the refusal is a redirect, and `redirect()` throws.
  const { desk, slug } = await operatorFrom(formData, session.userId, seatRefused);
  const at = encodeURIComponent(slug);
  const seats = seatsPath(at, assetId);
  const formPage = policyPath(at, assetId);

  // LITERAL REDIRECTS, NOT AN INTERPOLATED CODE: `banner-codes` reads codes only as literal text, so each is written
  // out where it is emitted — each a key of `POLICY_WORDS`, read back on the page it lands on.
  const word = z.enum(DUTIES).safeParse(duties);
  if (!word.success) redirect(`${formPage}?msg=policy_invalid`);
  // THE VERSION THE PAGE SHOWED (W4's review): the act refuses a form drawn before someone else recorded.
  const basedOn = z.coerce.number().int().min(1).safeParse(formData.get("basedOn") ?? "");
  if (!basedOn.success) redirect(`${formPage}?msg=policy_invalid`);
  const setting = z.enum(REFERRAL_SETTINGS).safeParse(referral);
  if (!setting.success) redirect(`${formPage}?msg=policy_invalid`);

  // EVERY BOX TICKED, for the draft; THE GROUNDS, only those the chosen setting reads.
  const boxes = REFERRAL_GROUNDS.filter((ground) => formData.get(groundField(ground)) !== null);
  const grounds = setting.data === "grounds" || setting.data === "agent" ? boxes : [];
  const typed: DraftValues = { assetId, duties, referral, grounds: boxes.join(" "), threshold: thresholdTyped, sample: sampleTyped, reason };
  // THE EXPONENT AT RECORD TIME, 0 where the asset has no chain row: safe while `chain_assets_decimals_zero` holds — a
  // chain row's decimals are 0 today, so a threshold read with either exponent names the same minor units (F7).
  const exponent = await tokenExponentOf(desk.tenantId, assetId);
  const threshold = grounds.includes("threshold") ? parseTokenAmount(thresholdTyped, exponent) : null;
  const sample = grounds.includes("sample") ? sampleOf(sampleTyped) : null;
  // A TICKED GROUND WHOSE NUMBER IS NOT ONE: the grounds' refusal, before the act — but the agent first, as the module
  // judges it, since nothing else about the form matters while its setting is refused.
  if ((grounds.includes("threshold") && threshold === null) || (grounds.includes("sample") && sample === null)) {
    await setFormDraft("policy", typed);
    if (setting.data === "agent") redirect(`${formPage}?msg=policy_agent`);
    redirect(`${formPage}?msg=policy_referral`);
  }

  let recorded: { version: number } | undefined;
  try {
    recorded = await recordPolicy(desk, assetId, {
      duties: word.data,
      referral: { setting: setting.data, grounds, threshold, sample },
      reason,
      actorUserId: session.userId,
      basedOn: basedOn.data,
    });
  } catch (cause) {
    // ANOTHER OPERATOR'S ASSET, under this one's slug: nothing there — the seats page says so in its own way.
    if (cause instanceof DeskRefusal) redirect(seats);
    // THE POLICY IN FORCE MOVED: the page draws the new one, and its reader chooses again from what is now true.
    if (cause instanceof PolicyActRefusal && cause.reason === "version") redirect(`${formPage}?msg=policy_version`);
    if (cause instanceof InvalidRequestError) redirect(`${formPage}?msg=policy_invalid`);
    // A REFUSED FORM KEEPS WHAT WAS TYPED (R1c's draft; R2a): the reason's floor, the agent, the grounds, a fault.
    await setFormDraft("policy", typed);
    if (cause instanceof PolicyActRefusal && cause.reason === "reason") redirect(`${formPage}?msg=policy_reason`);
    if (cause instanceof PolicyActRefusal && cause.reason === "agent") redirect(`${formPage}?msg=policy_agent`);
    if (cause instanceof PolicyActRefusal && cause.reason === "referral") redirect(`${formPage}?msg=policy_referral`);
    logDriverError("platform", "recordPolicy", cause);
    redirect(`${formPage}?msg=policy_failed`);
  }
  if (!recorded) redirect(`${formPage}?msg=policy_failed`);
  await clearFormDraft();
  // THE VERSION RIDES ALONG, NEVER ITS WORDS: the seats page reads that version from the history (addendum 1, I).
  redirect(`${seats}?msg=policy_recorded&version=${recorded.version}`);
}

/**
 * THE ISSUANCE PAGE'S THREE ACTS ON AN ASSET, MOVED TO ITS TABS (desk chore
 * 4, §3): Tokenize on the Overview — on a page of its own since desk chore 7
 * (§3.4) — Publish on the Offerings tab, the refusal of a settlement others
 * raised on the Settlements tab. Their bodies as the issuance page had them;
 * their answers where each act's own rule puts them, in the banner codes they
 * always spoke (`BANNERS`, `shared.tsx`).
 *
 * THE OPERATOR FROM THE FORM, PROVEN (`operatorFrom`): the owner or an
 * admin, as on the page they moved from. A person the form does not admit is
 * answered on this asset's page, on the tab the form was on, with
 * `no_tenant` — and the page's own gate answers first: a stranger meets its
 * 404, a seat holder a tab that is a ghost for them, so Overview.
 *
 * THE THING ACTED ON IS THIS ASSET'S (the order §11): Tokenize derives the
 * asset — its supply and its entity — from the desk's own rows, never the
 * form (ruling 21; the entity, C16); Publish reads the offering under the
 * desk and refuses one whose asset is not the form's; the refusal is the
 * module's, which reads the settlement under the desk. Every `redirect()` is
 * decided outside a `try`, or in its `catch`.
 */
const assetFormFields = z.object({ slug: z.string().min(1).max(200), assetId: z.string().uuid() });

/** Where a post the form does not admit is answered: this asset's page, on its tab. */
const tabRefused =
  (assetId: string, tab: "overview" | "offerings" | "settlements") =>
  (slug: string): string =>
    `${assetPath(slug, assetId, tab)}&msg=no_tenant`;

/**
 * TOKENIZE — SPEC-0004 C9, from its own page (desk chore 7, §3.4). An operator
 * act carrying a supply: it ENQUEUES AND RETURNS (C25) — the seam writes intent
 * to `chain_jobs` in this request's own transaction and the sidecar picks it up.
 *
 * NO SUPPLY IS READ FROM THE FORM (ruling 21): the whole declared supply,
 * from the asset's row. THE ISSUING ENTITY IS RESOLVED, NEVER SUBMITTED
 * (C16): from the same row, read under this desk's tenant — a posted entity
 * would be a tenancy hole wearing the shape of a form value (#111).
 *
 * NAMED `tokenizeAssetId`, as it always was: a field name is part of the
 * page's namespace, and the harness selects by it.
 */
export async function tokenizeAsset(formData: FormData): Promise<void> {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const posted = z.string().uuid().safeParse(formData.get("tokenizeAssetId"));
  // A POST THAT NAMES NO ASSET has nowhere to be answered: it is nobody's form.
  if (!posted.success) redirect("/");
  const assetId = posted.data;
  // W4 (ruling 6.5): THE ISSUER SEAT TOKENISES ITS OWN ASSET, beside the owner or an admin.
  const { desk, slug } = await issuerOrAdminFrom(formData, session.userId, assetId, tabRefused(assetId, "overview"));
  const overview = assetPath(slug, assetId, "overview");

  const asset = (await listAssets(desk.tenantId)).find((row) => row.id === assetId);
  // NOT THIS DESK'S: its own page would only say the page is not here, so the entities list says so.
  if (!asset) redirect(`${entitiesPath(slug)}?msg=asset_tokenize_unknown`);

  const outcome = await new ChainSeam().tokenize({ tenantId: desk.tenantId, assetId }, asset.totalSupply, asset.legalEntityId);
  if (isRefusal(outcome)) {
    // LITERAL REDIRECTS, NOT AN INTERPOLATED CODE: `banner-codes` reads codes
    // only as literal text, so each is written out where it is emitted.
    // ALREADY ON THE OVERVIEW (addendum 1, A2): the Tokenize page 404s for an asset with a chain row — the very state this
    // reports, from a second tab or a second press — and a page that is gone does not answer; the card there says where
    // the burst got to. THE OTHER TWO ON THE FORM'S OWN PAGE (chore 4's rule): the seam's declared answers, which the
    // schema's CHECKs on an asset's supply keep this act from ever reaching.
    if (outcome.code === "AlreadyTokenized") redirect(`${overview}&msg=asset_tokenize_already`);
    if (outcome.code === "SupplyAboveCeiling") redirect(`${tokenizePath(slug, assetId)}?msg=asset_tokenize_ceiling`);
    redirect(`${tokenizePath(slug, assetId)}?msg=asset_tokenize_supply`);
  }
  redirect(`${overview}&msg=asset_tokenize_queued`);
}

/**
 * PUBLISH A DRAFT — the owner's or an admin's: it pins the ruleset version and
 * the mediator requirement (W1), and enforces the supply invariant. B8's
 * successors and P42 answered in their own codes, as on the issuance page.
 *
 * ITS FORM IS A PAGE OF ITS OWN since desk chore 5 (§3.5), beneath the
 * offering (`publishPath`), and a REFUSAL OF THE FORM GOES BACK TO IT, with
 * its banner — chore 4's rule: a refusal to the form page, success to the
 * owner's page, here the Offerings tab. That page exists only for a draft of
 * this asset, so the offering is proved FIRST, before the form is judged:
 * one that is not this asset's — another asset's, another operator's,
 * nobody's — is answered on the tab, as is a person the form does not admit;
 * one PAST DRAFT — a second press, a stale tab, a crafted post — is answered
 * on the tab too, whatever the form says: live, in the module's own answer
 * to a live offering; paused or completed, by its pill there. And a refusal
 * from the act itself is said on the publish page only while the offering
 * is still a draft (`refusedAt`): if another press landed first, or the
 * publish committed before its event did (`publishOffering` records the
 * event after its transaction), that page is gone and the tab says it.
 */
export async function publishDraft(formData: FormData): Promise<void> {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const fields = assetFormFields.safeParse({ slug: formData.get("slug") ?? "", assetId: formData.get("assetId") ?? "" });
  if (!fields.success) redirect("/");
  const { assetId } = fields.data;
  // W4 (ruling 6.5): THE ISSUER SEAT PUBLISHES ITS OWN ASSET'S DRAFT, beside the owner or an admin.
  const { desk, slug } = await issuerOrAdminFrom(formData, session.userId, assetId, tabRefused(assetId, "offerings"));
  const offeringsTab = assetPath(slug, assetId, "offerings");

  // THE OFFERING IS THIS ASSET'S, read under the desk — FIRST (desk chore 5): another asset's, another operator's
  // or nobody's is refused before the act, on the tab, for it has no publish page here.
  const offeringId = String(formData.get("offeringId") ?? "");
  const offering = await readOffering(desk, offeringId);
  if (!offering || offering.assetId !== assetId) redirect(`${offeringsTab}&msg=offering_not_on_asset`);
  // PAST DRAFT, ITS PUBLISH PAGE IS GONE: answered on the tab, whatever the form says, and nothing written.
  if (offering.status !== "draft") redirect(offering.status === "live" ? `${offeringsTab}&msg=offering_published` : offeringsTab);
  // THE FORM'S OWN PAGE: a refusal of the form goes back to it.
  const formPage = publishPath(slug, assetId, offeringId);
  // …A REFUSAL FROM THE ACT, WHILE THE OFFERING IS STILL A DRAFT — read again, once, on the refusal's own path; else the tab.
  const refusedAt = async (onPage: string, onTab: string): Promise<string> =>
    (await readOffering(desk, offeringId).catch(() => null))?.status === "draft" ? onPage : onTab;

  // THE REQUIREMENT, STATED (SPEC-0005 W1): the issuer's switch and the regime in words, both required.
  const switched = formData.get("mediatorRequired");
  const reason = String(formData.get("mediatorRequirementReason") ?? "").trim();
  if ((switched !== "true" && switched !== "false") || reason === "") redirect(`${formPage}?msg=offering_no_requirement`);

  try {
    await publishOffering({
      tenantId: desk.tenantId,
      actorUserId: session.userId,
      offeringId,
      rulesetVersion: String(formData.get("rulesetVersion") ?? ""),
      mediatorRequired: switched === "true",
      mediatorRequirementReason: reason,
    });
  } catch (cause) {
    // B8's three successors under ADR-0016, told apart because they send an
    // operator to three different places.
    if (cause instanceof RulesetNotSelectedError) redirect(await refusedAt(`${formPage}?msg=offering_no_ruleset`, `${offeringsTab}&msg=offering_no_ruleset`));
    if (cause instanceof UnknownRulesetError) redirect(await refusedAt(`${formPage}?msg=offering_unknown_ruleset`, `${offeringsTab}&msg=offering_unknown_ruleset`));
    if (cause instanceof RulesetNotSelectableError) redirect(await refusedAt(`${formPage}?msg=offering_ruleset_archived`, `${offeringsTab}&msg=offering_ruleset_archived`));
    if (cause instanceof SupplyExceededError) redirect(await refusedAt(`${formPage}?msg=offering_supply`, `${offeringsTab}&msg=offering_supply`));
    // P42 — a decision about a name, not a supply problem and not a fault.
    if (cause instanceof OfferingNameTakenError) redirect(await refusedAt(`${formPage}?msg=offering_name_taken`, `${offeringsTab}&msg=offering_name_taken`));
    // R-55, RULED (W4, addendum 2, C): a crafted *not required* from the issuer seat is refused by name, never read as
    // *required* — the seat's own page offers it no such choice.
    if (cause instanceof IssuerSeatRequiresMediatorError) {
      redirect(await refusedAt(`${formPage}?msg=offering_requires_mediator`, `${offeringsTab}&msg=offering_requires_mediator`));
    }
    // DESK CHORE 10 (R-56): the asset is not on chain — a crafted post past the page's sentence, refused by name.
    if (cause instanceof OfferingAssetNotOnChainError) {
      redirect(await refusedAt(`${formPage}?msg=offering_not_on_chain`, `${offeringsTab}&msg=offering_not_on_chain`));
    }
    if (cause instanceof InvalidRequestError) redirect(await refusedAt(`${formPage}?msg=offering_invalid`, `${offeringsTab}&msg=offering_invalid`));
    // ADR-0012 invariant 4: a DECISION, logged as a refusal with its own
    // fields — never through `logServerError`, whose sentinel the smoke fails
    // a run on (#92, defect 1) — and its own banner.
    if (cause instanceof OfferingCurrencyMismatchError) {
      logRefusal("platform", "publishOffering refused a currency mismatch", {
        assetId: cause.assetId,
        offeringCurrency: cause.offeringCurrency,
        denominationCurrency: cause.denominationCurrency,
      });
      redirect(await refusedAt(`${formPage}?msg=offering_currency_mismatch`, `${offeringsTab}&msg=offering_currency_mismatch`));
    }
    logDriverError("platform", "publishOffering", cause);
    redirect(await refusedAt(`${formPage}?msg=failed`, `${offeringsTab}&msg=failed`));
  }
  redirect(`${offeringsTab}&msg=offering_published`);
}

/**
 * THE REFUSAL — ruling 31: a settlement someone else raised in this asset,
 * refused — from its own page since desk chore 8a (§3.3), reached since desk
 * chore 8c from the case page's *Refuse*, and answered where the act pages'
 * rule puts it (§0.5): the success on the case page. The module reads the
 * settlement under the desk AND UNDER THE ASSET THE FORM NAMES (addendum 1,
 * §0.7): another asset's, or one that is not awaiting a verdict, is an ANSWER
 * (`settlement_not_refusable`) on the named asset's tab, not a fault. A STALE
 * FORM — painted in another tab before the first click landed — says the
 * refusal was already recorded rather than reporting a second success, on
 * the case page too. A fault goes back to the form.
 */
export async function refuseSettlement(formData: FormData): Promise<void> {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const fields = assetFormFields.safeParse({ slug: formData.get("slug") ?? "", assetId: formData.get("assetId") ?? "" });
  if (!fields.success) redirect("/");
  const { assetId } = fields.data;
  const { desk, slug } = await operatorFrom(formData, session.userId, tabRefused(assetId, "settlements"));
  const settlementsTab = assetPath(slug, assetId, "settlements");

  const settlementId = String(formData.get("refuseSettlementId") ?? "");
  if (!settlementId) redirect(`${settlementsTab}&msg=settlement_refuse_invalid`);

  let outcome: "refused" | "already" | "not_refusable" | "failed";
  try {
    const result = await refuseIngestedSettlement({ tenantId: desk.tenantId, assetId, settlementId });
    outcome = result.deduplicated ? "already" : "refused";
  } catch (cause) {
    outcome = cause instanceof SettlementNotRefusableError ? "not_refusable" : "failed";
  }

  // WHERE EACH ANSWER LANDS (desk chore 8c, §0.5; addendum 1, §B): the refusal recorded — and a stale form's
  // already — on the case, where its link stands; one that is not refusable here, whose case may be another asset's,
  // on the tab; a fault, the form's own answer, back on the refuse page. Each a literal: `banner-codes` reads them.
  const caseAt = casePath(slug, assetId, settlementId);
  if (outcome === "refused") redirect(`${caseAt}?msg=settlement_refused`);
  if (outcome === "already") redirect(`${caseAt}?msg=settlement_already_refused`);
  if (outcome === "not_refusable") redirect(`${settlementsTab}&msg=settlement_not_refusable`);
  // THE FAULT GOES BACK TO THE FORM — whose address the posted id makes, so only an id that is one makes it.
  if (z.string().uuid().safeParse(settlementId).success) redirect(`${refuseSettlementPath(slug, assetId, settlementId)}?msg=failed`);
  redirect(`${settlementsTab}&msg=failed`);
}
