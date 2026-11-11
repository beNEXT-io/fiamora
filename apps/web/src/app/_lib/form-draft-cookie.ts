import { cookies } from "next/headers";
import { clearCookie, hardenedCookie } from "@/auth/cookie";

/**
 * A REFUSED FORM KEEPS WHAT WAS TYPED (SPEC-0005 R1c, stop 8; the founder's
 * words at R1b's walk, where a taken slug cost him the whole form; the R1c
 * reading, F7) — and NO VALUE TRAVELS IN A URL: `?msg=<code>` stays what it
 * is, and the values come back in this cookie.
 *
 * THE SEAT LINK'S SHAPE (`seat-link-cookie.ts`): the refusing ACTION writes
 * it — an action may set a cookie, and the page it redirects to reads it —
 * and the page reads it into `defaultValue`, ONLY where its `?msg=` came back
 * and the draft is that form's: a fresh visit to the form opens empty whether
 * or not a draft is held. The form's next success clears it in its action;
 * signing out clears it with every other hardened cookie; otherwise it lapses
 * in five minutes. The house admits no client-side form state
 * (`no-client-js.test.ts`), so this is the one mechanism the forms have.
 *
 * WHAT IT HOLDS: the four fields the New operator and Invite an operator
 * forms share — a name, a slug, an owner's address, a note — or a stopped
 * job's act's reason with the job it was typed for (chain chore 5: the act
 * page reads it back only for its own job) — or, since R2a, the policy page's
 * choices with the asset they were made for: the duties, the referral's
 * setting, its grounds (space-separated), the threshold and the sample as
 * typed, and the reason — and which form they were typed into. Not a credential, but an address a person typed on a possibly shared
 * machine: so `hardenedCookie`'s prefix, `Secure` and `HttpOnly`, and a row in
 * `HARDENED_COOKIES` (its membership sentence says why).
 */
const FORM_DRAFT_TTL_SECONDS = 5 * 60;

/** The forms that keep a draft — since chain chore 5, a stopped job's two act pages; since R2a, the policy page. */
export const DRAFT_FORMS = ["new-operator", "invite-operator", "retry-job", "retire-job", "policy"] as const;
export type DraftForm = (typeof DRAFT_FORMS)[number];

/** The fields a draft carries — the operator forms' shared four; the job act's job and reason; the policy's asset and choices. */
export const DRAFT_FIELDS = ["name", "slug", "ownerEmail", "note", "jobId", "reason", "assetId", "duties", "referral", "grounds", "threshold", "sample"] as const;
export type DraftValues = Partial<Record<(typeof DRAFT_FIELDS)[number], string>>;

/** A value's bound in a draft: longer than any field admits, so a typed value is kept whole and a crafted cookie stays small. */
const VALUE_BOUND = 400;

export function formDraftCookie(): { name: string; options: Record<string, unknown> } {
  const { name, options } = hardenedCookie(
    "fiamora_form_draft",
    "a refused form's draft cookie",
    "It holds what a person typed into a refused form — an operator's name, its slug, its owner's address and a note, a job act's reason, or a policy's choices and reason.",
  );
  return { name, options: { ...options, maxAge: FORM_DRAFT_TTL_SECONDS } };
}

/** Stores what was typed, for `form`'s page to read back. Called from the refusing action. */
export async function setFormDraft(form: DraftForm, values: DraftValues): Promise<void> {
  const kept: DraftValues = {};
  for (const field of DRAFT_FIELDS) {
    const value = values[field];
    if (typeof value === "string" && value !== "") kept[field] = value.slice(0, VALUE_BOUND);
  }
  const cookie = formDraftCookie();
  const store = await cookies();
  store.set(cookie.name, Buffer.from(JSON.stringify({ form, values: kept }), "utf8").toString("base64url"), cookie.options);
}

/** Clears any draft. Called from the form's action when it succeeds. */
export async function clearFormDraft(): Promise<void> {
  clearCookie(await cookies(), formDraftCookie());
}

/**
 * `form`'s draft, where one is held — anything else, another form's draft, a
 * value that does not parse, a field that is not one of the four, reads as
 * nothing. The page asks it only when its `?msg=` came back.
 */
export async function readFormDraft(form: DraftForm): Promise<DraftValues | null> {
  const store = await cookies();
  const raw = store.get(formDraftCookie().name)?.value;
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
    if (typeof parsed !== "object" || parsed === null || (parsed as { form?: unknown }).form !== form) return null;
    const values = (parsed as { values?: unknown }).values;
    if (typeof values !== "object" || values === null) return null;
    const kept: DraftValues = {};
    for (const field of DRAFT_FIELDS) {
      const value = (values as Record<string, unknown>)[field];
      if (typeof value === "string") kept[field] = value.slice(0, VALUE_BOUND);
    }
    return kept;
  } catch {
    return null;
  }
}
