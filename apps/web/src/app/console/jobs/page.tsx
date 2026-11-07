import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/auth";
import { queryValue } from "@/app/o/_components/register";
import { listJobSubjects, listJobs, readJobActBanner } from "@/modules/platform";
import { CardRows } from "../_components/card-rows";
import { consoleAt } from "../_components/console-reads";
import { CountedLinks } from "../_components/counted-links";
import { JobsTable, StepsTable, SubjectsTable } from "../_components/jobs-table";
import { RegisterCut } from "../_components/register-cut";
import { Spans } from "../_components/spans";
import { type JobsRead, jobsStateOf, jobsView } from "../_components/views";
import { CONSOLE_MESSAGES, CONSOLE_PATHS, JOBS_WORDS, consoleMessageOf, jobRetiredBanner, jobRetriedBanner, subjectAt } from "../_components/words";

/**
 * THE CONSOLE'S JOBS (SPEC-0005 R1b, stop 6; addendum 1, G, N; R1c; console
 * chore 1, stops 1–3) — THREE LEVELS, opened only as far as asked:
 *
 *   - THE THREE ROWS first (addendum 3, B), in the home card's shape: what
 *     needs a person, what is moving, how much is done and when the last
 *     finished — at level three the subject's own sentence in their words;
 *   - THE SUBJECTS — *needs attention* (the default) or *every subject* — one
 *     row each, its chain on a line;
 *   - ONE SUBJECT, its own jobs first to last (`?subject=`), from any view.
 *
 * And *every job*, R1b's table at six columns, the standing links' and the
 * Kind's view. Each standing link and each view says its count beside it,
 * counted in the request. The operator applies to all three; the search
 * (addendum 1, D) to the subjects and the jobs; twenty-five a page with 25 ·
 * 50 · 100 offered (ruling 3.7).
 *
 * A STOPPED JOB'S TWO ACTS, AND NOTHING ELSE (chain chore 5; C-1): the first
 * row, level three's sentence and its stopped step offer *Retry* and *Retire*,
 * each a page of its own with a reason; a job that yielded to a hand stays
 * the desk's (P-4), and a failing one the gateway's. After an act, its banner
 * — the subject and operator read from the job the address names, a
 * stranger's id silent — or a refusal's sentence. Reading controls, links and
 * a GET form, no script.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

const LINK = "text-neutral-900 underline underline-offset-4";
const FIELD = "rounded border border-neutral-300 px-2 py-1";
const STATUS = "rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800";

/**
 * AN ACT'S BANNER (chain chore 5, stop 4 (b)): *Job retried — ⟨subject⟩ at ⟨operator⟩; the new attempt is queued.* by
 * the new job's id, *Job retired — ⟨subject⟩ at ⟨operator⟩.* by the job's — each named only where that act stands on
 * the job the address carries (`readJobActBanner`).
 */
async function actBanner(userId: string, query: Record<string, string | string[] | undefined>): Promise<string | null> {
  const retried = queryValue(query.retried);
  if (retried) {
    const named = await readJobActBanner(userId, "retry", retried);
    if (named) return jobRetriedBanner(subjectAt(named.about, named.operator));
  }
  const retired = queryValue(query.retired);
  if (retired) {
    const named = await readJobActBanner(userId, "retire", retired);
    if (named) return jobRetiredBanner(subjectAt(named.about, named.operator));
  }
  return null;
}

export default async function ConsoleJobsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  if (!(await consoleAt(session.userId))) notFound();

  const query = await searchParams;
  const state = jobsStateOf(query);
  const message = consoleMessageOf(query.msg);
  const banner = await actBanner(session.userId, query);
  const now = new Date();
  const scope = { ...(state.operator ? { operatorSlug: state.operator } : {}), ...(state.q ? { q: state.q } : {}), page: state.page, size: state.size };
  const read: JobsRead =
    state.view === "attention" || state.view === "subjects"
      ? { level: "subjects", read: await listJobSubjects(session.userId, { ...scope, attention: state.view === "attention" }) }
      : {
          level: "jobs",
          // LEVEL THREE IS THE SUBJECT'S OWN JOBS, EVERY ONE (the review, #4): a standing, a kind or the 24 hours an
          // address carries beside `?subject=` are every job's controls, not its — so the list and its sentence agree.
          read: await listJobs(
            session.userId,
            state.subject
              ? { ...scope, subject: state.subject, firstToLast: true }
              : {
                  ...scope,
                  ...(state.standing ? { standing: state.standing } : {}),
                  ...(state.kind ? { kind: state.kind } : {}),
                  ...(state.failures24h ? { failures24h: true } : {}),
                },
          ),
        };
  const view = jobsView(read, state, now);

  return (
    <main className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">{JOBS_WORDS.title}</h1>
      {banner ? (
        <p role="status" className={STATUS}>
          {banner}
        </p>
      ) : null}
      {message ? (
        <p role="status" className={STATUS}>
          {CONSOLE_MESSAGES[message]}
        </p>
      ) : null}
      {view.rows ? <CardRows rows={view.rows} /> : null}
      {view.sentence ? (
        <p className="text-sm">
          <Spans spans={view.sentence} />
        </p>
      ) : null}
      {view.views ? <CountedLinks label={JOBS_WORDS.show} links={view.views} /> : null}
      {view.states ? <CountedLinks label={JOBS_WORDS.state} links={view.states} /> : null}
      {view.heading !== null ? <p className="text-sm text-neutral-600">{view.heading}</p> : null}
      <form method="get" action={CONSOLE_PATHS.jobs} className="flex flex-wrap items-center gap-3 text-sm">
        {view.form.hidden.map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        {view.back ? (
          <>
            <a href={view.back.href} className={LINK}>
              {view.back.text}
            </a>
            <label className="flex items-center gap-2">
              <span className="text-neutral-600">{JOBS_WORDS.subject}</span>
              <input name="subject" defaultValue={view.form.subject ?? ""} className={`${FIELD} w-80`} />
            </label>
          </>
        ) : (
          <>
            <input
              type="search"
              name="q"
              defaultValue={view.form.q}
              placeholder={JOBS_WORDS.searchPlaceholder}
              aria-label={JOBS_WORDS.searchPlaceholder}
              className={`${FIELD} w-64`}
            />
            {view.kinds ? (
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
            ) : null}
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
          </>
        )}
        <button type="submit" className={FIELD}>
          {JOBS_WORDS.filter}
        </button>
      </form>
      {"empty" in view.table ? (
        <p className="text-neutral-600">{view.table.empty}</p>
      ) : "subjects" in view.table ? (
        <SubjectsTable rows={view.table.subjects} />
      ) : "steps" in view.table ? (
        <StepsTable rows={view.table.steps} />
      ) : (
        <JobsTable rows={view.table.jobs} withOperator />
      )}
      <RegisterCut cut={view.cut} />
    </main>
  );
}
