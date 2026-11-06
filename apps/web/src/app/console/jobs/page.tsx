import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/auth";
import { listJobs } from "@/modules/platform";
import { consoleAt } from "../_components/console-reads";
import { JobsTable } from "../_components/jobs-table";
import { jobsStateOf, jobsView } from "../_components/views";
import { CONSOLE_PATHS, JOBS_WORDS } from "../_components/words";

/**
 * THE CONSOLE'S JOBS (SPEC-0005 R1b, stop 6; addendum 1, G, N): every
 * operator's jobs, newest first, a hundred a page — filtered by standing
 * (queued · running · failed, a retry scheduled · awaiting a mediator · done),
 * by the failures of the last 24 hours (exactly the queue card's number), by
 * kind (the table's nine) and by operator. Each row names its operator, a link
 * to its page in the console; its reference as the gateway keys it; its
 * standing in words, the yield told apart; its attempts and their clocks; the
 * gateway's own error as written, a queued row's wait muted.
 *
 * READ-ONLY: no retry, no requeue — the gateway retries, and a job that
 * yielded to a hand is the desk's. The standings are links; the kind and the
 * operator a GET form keeping them — reading controls, no script.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

const LINK = "text-neutral-900 underline underline-offset-4";
const FIELD = "rounded border border-neutral-300 px-2 py-1";

export default async function ConsoleJobsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  if (!(await consoleAt(session.userId))) notFound();

  const state = jobsStateOf(await searchParams);
  const jobs = await listJobs(session.userId, {
    ...(state.standing ? { standing: state.standing } : {}),
    ...(state.kind ? { kind: state.kind } : {}),
    ...(state.operator ? { operatorSlug: state.operator } : {}),
    ...(state.failures24h ? { failures24h: true } : {}),
    ...(state.subject ? { subject: state.subject } : {}),
    page: state.page,
  });
  const view = jobsView(jobs, state);

  return (
    <main className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">{JOBS_WORDS.title}</h1>
      {view.heading !== null ? <p className="text-sm text-neutral-600">{view.heading}</p> : null}
      <p className="flex flex-wrap items-center gap-3 text-sm text-neutral-600">
        <span>{JOBS_WORDS.state}</span>
        {view.states.map((link) => (
          <a key={link.href} href={link.href} aria-current={link.current ? "page" : undefined} className={`${LINK}${link.current ? " font-semibold" : ""}`}>
            {link.text}
          </a>
        ))}
      </p>
      <form method="get" action={CONSOLE_PATHS.jobs} className="flex flex-wrap items-center gap-3 text-sm">
        {view.form.hidden.map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        <label className="flex items-center gap-2">
          <span className="text-neutral-600">{JOBS_WORDS.kind}</span>
          <select name="kind" defaultValue={view.form.kind} className={FIELD}>
            {view.kinds.map((kind) => (
              <option key={kind.value} value={kind.value}>
                {kind.text}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2">
          <span className="text-neutral-600">{JOBS_WORDS.operator}</span>
          <select name="operator" defaultValue={view.form.operator} className={FIELD}>
            {view.operators.map((operator) => (
              <option key={operator.value} value={operator.value}>
                {operator.text}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className={FIELD}>
          {JOBS_WORDS.filter}
        </button>
      </form>
      {"empty" in view.table ? <p className="text-neutral-600">{view.table.empty}</p> : <JobsTable rows={view.table.rows} withOperator />}
      {view.cut !== null ? (
        <p className="flex gap-3 text-sm text-neutral-600">
          <span>{view.cut.line}</span>
          {view.cut.earlier ? (
            <a href={view.cut.earlier} className={LINK}>
              {JOBS_WORDS.earlier}
            </a>
          ) : null}
          {view.cut.later ? (
            <a href={view.cut.later} className={LINK}>
              {JOBS_WORDS.later}
            </a>
          ) : null}
        </p>
      ) : null}
    </main>
  );
}
