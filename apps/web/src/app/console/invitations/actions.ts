"use server";

import { redirect } from "next/navigation";
import { getSession } from "@/auth";
import { logDriverError } from "@/app/_lib/log";
import { ConsoleRefusal, OperatorInvitationRefusal, withdrawOperatorInvitation } from "@/modules/platform";
import { CONSOLE_PATHS, consoleInvitationWithdrawPath, messageHref } from "../_components/words";

/** A form field as text — absent is empty, never `null`'s string. */
const field = (formData: FormData, name: string): string => {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
};

const INVITATION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * WITHDRAW'S ACT (SPEC-0005 R1c, stop 4): `withdrawOperatorInvitation` for the
 * session's person, the invitation named by the form's own hidden field —
 * resolved here, never closed over — then one redirect: withdrawn, the
 * invitations page with its banner; `not_pending`, the invitations page with
 * its sentence; `reason_too_short`, the act page again with its; a crafted
 * post, the invitations page bare.
 */
export async function withdrawInvitation(formData: FormData): Promise<void> {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const invitationId = field(formData, "invitationId");
  const page = INVITATION_ID.test(invitationId) ? consoleInvitationWithdrawPath(invitationId) : CONSOLE_PATHS.invitations;
  let destination: string;
  try {
    await withdrawOperatorInvitation(session.userId, { invitationId, reason: field(formData, "reason") });
    // THE BANNER NAMES THE OPERATOR (console chore 1, stop 7; P3): the invitation's id — the page reads the row.
    destination = `${CONSOLE_PATHS.invitations}?withdrawn=${encodeURIComponent(invitationId)}`;
  } catch (cause) {
    if (cause instanceof ConsoleRefusal) destination = CONSOLE_PATHS.invitations;
    else if (cause instanceof OperatorInvitationRefusal) {
      destination = messageHref(cause.code === "not_pending" ? CONSOLE_PATHS.invitations : page, `operator_invitation_${cause.code}`);
    } else {
      logDriverError("console", "withdrawOperatorInvitation", cause);
      destination = messageHref(page, "operator_invitation_failed");
    }
  }
  redirect(destination);
}
