"use server";

import { redirect } from "next/navigation";
import { getSession } from "@/auth";
import { clearFormDraft, setFormDraft } from "@/app/_lib/form-draft-cookie";
import { logDriverError } from "@/app/_lib/log";
import { ConsoleRefusal, JobActRefusal, retireJob, retryJob } from "@/modules/platform";
import { CONSOLE_PATHS, consoleJobRetirePath, consoleJobRetryPath, messageHref } from "../_components/words";

/** A form field as text — absent is empty, never `null`'s string. */
const field = (formData: FormData, name: string): string => {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
};

/** A job id as the act forms carry it — the one shape an id can be; anything else names no page. */
const JOB_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * A STOPPED JOB'S ACT (SPEC-0005 chain chore 5, stop 4 (b); `seats/actions.ts`' shape): the act for the session's
 * person, the job named by the form's own hidden field — resolved here, never closed over (the bound-action trap) —
 * then one redirect:
 *
 *   - done: the jobs page by id, in `?created=`'s shape — `?retried=⟨the new job⟩`, `?retired=⟨the job⟩` — whose
 *     banner names the subject and operator from the row it reads, a stranger's id silent;
 *   - `not_stopped` — not stopped, or acted on since the page was drawn: the JOBS page with its sentence, since such a
 *     job has no act page to come back to (the order's 4 (a): its page is the not-found's; addendum 1, F) — the seats'
 *     `not_live` shape;
 *   - `reason`, `superseded`: the act page again with its sentence, the reason kept in the draft cookie;
 *   - no live seat — a crafted post: the jobs page bare, whose gate answers the one sentence;
 *   - anything else: logged without its values, the act page with `job_act_failed`, the reason kept.
 *
 * DECIDED OUTSIDE THE `try` (`redirect()` throws — the framework trap).
 */
async function actOn(act: "retry" | "retire", formData: FormData): Promise<void> {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const jobId = field(formData, "jobId");
  const reason = field(formData, "reason");
  const page = JOB_ID.test(jobId) ? (act === "retry" ? consoleJobRetryPath(jobId) : consoleJobRetirePath(jobId)) : CONSOLE_PATHS.jobs;
  const draft = act === "retry" ? "retry-job" : "retire-job";
  let destination: string;
  try {
    if (act === "retry") {
      const { retriedAs } = await retryJob(session.userId, { jobId, reason });
      destination = `${CONSOLE_PATHS.jobs}?retried=${encodeURIComponent(retriedAs)}`;
    } else {
      await retireJob(session.userId, { jobId, reason });
      destination = `${CONSOLE_PATHS.jobs}?retired=${encodeURIComponent(jobId)}`;
    }
    await clearFormDraft();
  } catch (cause) {
    if (cause instanceof ConsoleRefusal) destination = CONSOLE_PATHS.jobs;
    else if (cause instanceof JobActRefusal && cause.code === "not_stopped") destination = messageHref(CONSOLE_PATHS.jobs, "job_act_not_stopped");
    else if (cause instanceof JobActRefusal) {
      // A REFUSED FORM KEEPS WHAT WAS TYPED (R1c, stop 8): the reason in the draft cookie, with the job it was typed for.
      await setFormDraft(draft, { jobId, reason });
      destination = messageHref(page, `job_act_${cause.code}`);
    } else {
      logDriverError("console", act === "retry" ? "retryJob" : "retireJob", cause);
      await setFormDraft(draft, { jobId, reason });
      destination = messageHref(page, "job_act_failed");
    }
  }
  redirect(destination);
}

/** RETRY'S ACT (chain chore 5): the stopped job run again as a new row, with a fresh count — `actOn`'s redirects. */
export async function retryStopped(formData: FormData): Promise<void> {
  await actOn("retry", formData);
}

/** RETIRE'S ACT (chain chore 5): the stopped job set aside for good — `actOn`'s redirects. */
export async function retireStopped(formData: FormData): Promise<void> {
  await actOn("retire", formData);
}
