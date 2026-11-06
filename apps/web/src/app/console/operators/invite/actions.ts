"use server";

import { redirect } from "next/navigation";
import { getSession } from "@/auth";
import { clearFormDraft, setFormDraft } from "@/app/_lib/form-draft-cookie";
import { logDriverError } from "@/app/_lib/log";
import { setOperatorLink } from "@/app/_lib/operator-link-cookie";
import { ConsoleRefusal, OperatorInvitationRefusal, OperatorRefusal, issueOperatorInvitation } from "@/modules/platform";
import { CONSOLE_PATHS, messageHref } from "../../_components/words";

/** A form field as text — absent is empty, never `null`'s string. */
const field = (formData: FormData, name: string): string => {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
};

/**
 * INVITE AN OPERATOR'S ACT (SPEC-0005 R1c, stop 4; the brief's 3.7 (a)):
 * `issueOperatorInvitation` for the session's person, then one redirect —
 *
 *   - issued: the link stored in the operator link cookie (shown once, by
 *     `/console/operator-link`; never in a URL, a log or a page), and the
 *     invitations page with its banner and the link's mask;
 *   - a refusal by name — the four fields' (`operator_<code>`, the New
 *     operator form's own sentences) or the invitation's (`slug_invited`) —
 *     the form page with its sentence, the form holding what was typed (the
 *     draft cookie, stop 8);
 *   - no live seat — a crafted post: the form page bare, whose gate answers;
 *   - anything else: logged without its values, `operator_invitation_failed`.
 *
 * DECIDED OUTSIDE THE `try`; a module's action, closing over nothing rendered.
 */
export async function issueInvitation(formData: FormData): Promise<void> {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const typed = { name: field(formData, "name"), slug: field(formData, "slug"), ownerEmail: field(formData, "ownerEmail"), note: field(formData, "note") };
  const form = CONSOLE_PATHS.inviteOperator;
  let destination: string;
  try {
    const issued = await issueOperatorInvitation(session.userId, typed);
    await setOperatorLink({ invitationId: issued.invitationId, token: issued.token });
    await clearFormDraft();
    destination = messageHref(CONSOLE_PATHS.invitations, "operator_invitation_created");
  } catch (cause) {
    if (cause instanceof ConsoleRefusal) destination = form;
    else {
      await setFormDraft("invite-operator", typed);
      if (cause instanceof OperatorRefusal) destination = messageHref(form, `operator_${cause.code}`);
      else if (cause instanceof OperatorInvitationRefusal) destination = messageHref(form, `operator_invitation_${cause.code}`);
      else {
        logDriverError("console", "issueOperatorInvitation", cause);
        destination = messageHref(form, "operator_invitation_failed");
      }
    }
  }
  redirect(destination);
}
