"use server";

import { redirect } from "next/navigation";
import { getSession } from "@/auth";
import { clearFormDraft, setFormDraft } from "@/app/_lib/form-draft-cookie";
import { logDriverError } from "@/app/_lib/log";
import { ConsoleRefusal, OperatorRefusal, createOperator } from "@/modules/platform";
import { CONSOLE_PATHS, type ConsoleMessage } from "../../_components/words";

/** The form page, where every refusal is said. */
const FORM = "/console/operators/new";

/** A form field as text — absent is empty, never `null`'s string. */
const field = (formData: FormData, name: string): string => {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
};

/**
 * NEW OPERATOR'S ACT (SPEC-0005 R1a, stop 5; the charter's P-3): `createOperator`
 * for the session's person, then one redirect —
 *
 *   - created: the Operators register with `?created=<slug>` (R1b, stop 7), whose banner names the owner;
 *   - a refusal by name: the form page with `?msg=operator_<code>`;
 *   - no live platform seat — a crafted post: the form page bare, whose own
 *     gate answers the one sentence (the seats refusal's shape); nothing written;
 *   - anything else: logged without its values, and `?msg=operator_failed` —
 *     true, because the act is one transaction and a failure wrote nothing.
 *
 * DECIDED OUTSIDE THE `try`: `redirect()` works by throwing, so a redirect
 * inside the `try` would be caught by its own `catch` and rewritten
 * (CLAUDE.md's framework traps). The destination is chosen in the `try`, the
 * one redirect made after it. It closes over nothing rendered: it is a
 * module's action, so the bound-action trap cannot fire.
 */
export async function makeOperator(formData: FormData): Promise<void> {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const typed = { name: field(formData, "name"), slug: field(formData, "slug"), ownerEmail: field(formData, "ownerEmail"), note: field(formData, "note") };
  let destination: string;
  try {
    const made = await createOperator(typed, session.userId);
    // R1c (stop 8): a success leaves no draft behind for a later visit to find.
    await clearFormDraft();
    // R1b (stop 7; addendum 1, O): the code follows the act — `?created=`.
    destination = `${CONSOLE_PATHS.operators}?created=${encodeURIComponent(made.slug)}`;
  } catch (cause) {
    if (cause instanceof ConsoleRefusal) destination = FORM;
    else if (cause instanceof OperatorRefusal) {
      // A REFUSED FORM KEEPS WHAT WAS TYPED (R1c, stop 8): the values in the draft cookie, never in the URL.
      await setFormDraft("new-operator", typed);
      // TYPED AS A KEY OF THE MAP THE FORM PAGE READS BACK (banner-codes' tenth decision): a code nothing can say does not compile.
      const message: ConsoleMessage = `operator_${cause.code}`;
      destination = `${FORM}?msg=${message}`;
    } else {
      logDriverError("console", "createOperator", cause);
      await setFormDraft("new-operator", typed);
      destination = `${FORM}?msg=operator_failed`;
    }
  }
  redirect(destination);
}
