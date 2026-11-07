import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/auth";
import { TonedRow } from "@/app/o/_components/toned";
import { listJobSubjects, listJobs } from "@/modules/platform";
import { CardRows } from "../_components/card-rows";
import { consoleAt } from "../_components/console-reads";
import { CountedLinks } from "../_components/counted-links";
import { JobsTable, StepsTable, SubjectsTable } from "../_components/jobs-table";
import { RegisterCut } from "../_components/register-cut";
import { type JobsRead, jobsStateOf, jobsView } from "../_components/views";
import { CONSOLE_PATHS, JOBS_WORDS } from "../_components/words";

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
 * READ-ONLY: no retry, no requeue — the gateway retries, and a job that
 * yielded to a hand is the desk's. Reading controls, links and a GET form, no
 * script.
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
      {view.rows ? <CardRows rows={view.rows} /> : null}
      {view.sentence ? (
        <p className="text-sm">
          <TonedRow row={{ lines: [view.sentence] }} />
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
