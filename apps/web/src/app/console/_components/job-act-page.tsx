import type { ReactNode } from "react";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/auth";
import { readFormDraft } from "@/app/_lib/form-draft-cookie";
import { NO_PLATFORM_SEAT, REASON_FLOOR, readJobForAct } from "@/modules/platform";
import { cancelClass, formClass, inputClass, labelClass, submitClass } from "@/app/o/_components/shared";
import { retireStopped, retryStopped } from "../jobs/actions";
import { consoleAt } from "./console-reads";
import { CONSOLE_MESSAGES, CONSOLE_PATHS, JOB_ACT_REFUSED, JOB_ACT_WORDS, consoleMessageOf, jobFactsLine, refusedBy } from "./words";

const LINK = "text-neutral-900 underline underline-offset-4";

/** The draft's bound (`form-draft-cookie.ts`' `VALUE_BOUND`): a reason the form admits is a reason a refusal keeps whole. */
const REASON_BOUND = 400;

/**
 * A STOPPED JOB'S ACT PAGE (SPEC-0005 chain chore 5, stop 4 (a); the revoke page's shape) — *Retry* and *Retire*, one
 * page drawn by both routes (rule 9): the title; the facts line, *⟨subject⟩ at ⟨operator⟩ · ⟨kind⟩ · stopped on ⟨day⟩,
 * ⟨clock⟩ UTC after ⟨N⟩ attempts — "⟨last error⟩"*; one paragraph saying what the act does; a reason of at least
 * `REASON_FLOOR` characters with its helper; the button; *Cancel* to the jobs page. A refusal's sentence above it all,
 * and the form holding what was typed — the draft read back only where this act's own refusal came back for this job.
 *
 * THE JOB TRAVELS IN THE FORM'S OWN HIDDEN FIELD, resolved inside the action — never closed over (the bound-action
 * trap); the action is the module's, imported. A job that is not stopped, or that a person acted on — since it was
 * drawn or ever — has no act to take: `readJobForAct` answers null and the route's not-found says so (addendum 1, F).
 */
export async function JobActPage({
  act,
  params,
  searchParams,
}: {
  act: "retry" | "retire";
  params: Promise<{ jobId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<ReactNode> {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  if (!(await consoleAt(session.userId))) notFound();
  const { jobId } = await params;
  const read = await readJobForAct(session.userId, jobId);
  if (!read) notFound();
  const message = consoleMessageOf((await searchParams).msg);
  const draft = refusedBy(JOB_ACT_REFUSED, message) ? await readFormDraft(act === "retry" ? "retry-job" : "retire-job") : null;
  const typed = draft !== null && draft.jobId === read.job.id ? (draft.reason ?? "") : "";
  const words = act === "retry" ? JOB_ACT_WORDS.retryPage : JOB_ACT_WORDS.retirePage;

  return (
    <main className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">{words.title}</h1>
      {message ? (
        <p role="status" className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">
          {CONSOLE_MESSAGES[message]}
        </p>
      ) : null}
      <p className="text-sm [overflow-wrap:anywhere]">{jobFactsLine(read.job)}</p>
      {/* R2a (stop 6): WHAT THE ACT DOES, its opening phrase bold — the order's words. */}
      <p className="text-neutral-600">
        <strong className="font-semibold text-neutral-900">{words.lead.strong}</strong>
        {words.lead.rest}
      </p>
      <form action={act === "retry" ? retryStopped : retireStopped} className={formClass}>
        <input type="hidden" name="jobId" value={read.job.id} />
        <label className="flex flex-col gap-1">
          <span className={labelClass}>{JOB_ACT_WORDS.reason}</span>
          <textarea name="reason" required minLength={REASON_FLOOR} maxLength={REASON_BOUND} rows={2} defaultValue={typed} className={inputClass} />
          <span className="text-xs text-neutral-600">{words.reasonHint}</span>
        </label>
        <div className="flex items-center gap-4">
          <button type="submit" className={submitClass}>
            {words.submit}
          </button>
          <a href={CONSOLE_PATHS.jobs} className={cancelClass}>
            {JOB_ACT_WORDS.cancel}
          </a>
        </div>
      </form>
    </main>
  );
}

/**
 * AN ACT PAGE WITH NO ACT TO TAKE (chain chore 5, stop 4 (a)): to a person who holds a live platform seat, *This job is
 * not stopped.* and the way back to the jobs — for a job that does not exist, is not stopped, or was retried or retired
 * since its page was drawn; to anyone else, the console's one refusal — the revoke page's not-found's shape.
 */
export async function JobActNotFound(): Promise<ReactNode> {
  const session = await getSession();
  const seated = session !== null && (await consoleAt(session.userId)) !== null;
  return seated ? (
    <main className="flex flex-col gap-4">
      <p>{JOB_ACT_WORDS.notStopped}</p>
      <p>
        <a href={CONSOLE_PATHS.jobs} className={LINK}>
          {JOB_ACT_WORDS.backToJobs}
        </a>
      </p>
    </main>
  ) : (
    <main>
      <p>{NO_PLATFORM_SEAT}</p>
    </main>
  );
}
