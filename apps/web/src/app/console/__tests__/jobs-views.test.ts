/**
 * CONSOLE CHORE 1 — THE JOBS PAGE IN THREE LEVELS, AS THE VIEWS MAKE IT (the
 * order's stops 1–3; the reading, F2, F4–F7, F10, F12; addendum 1, A, D):
 * the sentence in each of its forms, a subject's own sentence, the chain on a
 * line, a subject's state, the *Show* row and the standing links with their
 * counts, the empty page's three lines, the cut with the size choice, the
 * level the address asks for. Pure: the reads are the console's own shape,
 * built here; the founder's database's rows where the order quotes them.
 */
import { describe, expect, it } from "vitest";
import type { JobCounts, JobRead } from "@/modules/chain";
import type { ConsoleSubject, ConsoleSubjects, JobsHeadline, JobSubject } from "@/modules/platform";
import { chainLine, jobRowView, jobsHref, jobsStateOf, jobsView, subjectRowView, subjectStateView } from "../_components/views";
import { JOBS_WORDS, jobsSentence, subjectSentence } from "../_components/words";

const at = (iso: string) => new Date(iso);
const NOW = at("2026-11-06T21:00:00.000Z");
const RECOVERY = { name: "Recovery — asset 36", slug: "recovery-asset-36" };
const HALFORD = { name: "Halford Demo Ltd", slug: "halford-demo" };
const SETTLEMENT = "616752de-0000-4000-8000-000000000001";
const SINCE = at("2026-09-26T13:02:47.000Z");

const NONE: JobCounts = {
  jobs: 0,
  queued: 0,
  running: 0,
  failing: 0,
  stopped: 0,
  awaiting: 0,
  done: 0,
  open: 0,
  failures24h: 0,
  subjects: 0,
  attentionSubjects: 0,
  awaitingSubjects: 0,
  stoppedSubjects: 0,
  personSubjects: 0,
  doneSubjects: 0,
  lastAt: null,
  lastDoneAt: null,
  oldest: null,
};
const counts = (overrides: Partial<JobCounts>): JobCounts => ({ ...NONE, ...overrides });
const words = (spans: readonly { text: string }[]) => spans.map((span) => span.text).join("");

/** THE FOUNDER'S DATABASE, AS THE ORDER QUOTES IT: 113 jobs, 112 done on 29 subjects, the Recovery affirm stopped (F1, F2). */
const HIS: JobsHeadline = {
  counts: counts({
    jobs: 113,
    done: 112,
    stopped: 1,
    subjects: 29,
    attentionSubjects: 1,
    stoppedSubjects: 1,
    personSubjects: 1,
    doneSubjects: 29,
    lastDoneAt: at("2026-11-02T15:33:02.000Z"),
    lastAt: at("2026-11-02T15:33:02.000Z"),
  }),
  oldest: { about: { kind: "settlement", id: SETTLEMENT }, operator: RECOVERY, standing: "stopped", since: SINCE },
};

const step = (n: number, overrides: Partial<JobRead> = {}): JobRead => ({
  id: `cc1e0000-0000-4000-8000-${String(n).padStart(12, "0")}`,
  tenantId: "cc1e0000-0001-4000-8000-000000000001",
  kind: "settle",
  domainRef: SETTLEMENT,
  settlementId: SETTLEMENT,
  subject: SETTLEMENT,
  standing: "done",
  attempts: 1,
  lastAttemptAt: at(`2026-11-02T11:2${n}:00.000Z`),
  nextAttemptAt: null,
  lastError: null,
  createdAt: at(`2026-11-02T11:1${n}:00.000Z`),
  ...overrides,
});

describe("console chore 1 — the sentence (stop 2 (a)), in each of its forms", () => {
  it("his database: one subject stopped, nothing moving, 112 done on 29 subjects (F1, F2) — the first clause amber, the date with its year (F10)", () => {
    const sentence = jobsSentence(HIS, NOW);
    expect(words(sentence)).toBe(
      "1 subject needs a person — a settlement of Recovery — asset 36, stopped since 26 Sep 2026 (41 days). Nothing is queued, running or failing. 112 jobs are done on 29 subjects; the last at 2 Nov 2026, 15:33:02 UTC.",
    );
    expect(sentence[0]?.tone).toBe("amber");
    expect(sentence[1]?.tone).toBe("plain");
  });

  it("one awaiting a mediator; several, the oldest; none — and what is moving, said by number", () => {
    const awaiting = jobsSentence({ ...HIS, oldest: { ...HIS.oldest!, standing: "awaiting", operator: HALFORD } }, NOW);
    expect(words(awaiting).startsWith("1 subject needs a person — a settlement of Halford Demo Ltd, awaiting a mediator since 26 Sep 2026 (41 days).")).toBe(true);
    const several = jobsSentence({ counts: counts({ ...HIS.counts, personSubjects: 3, queued: 2, failing: 1 }), oldest: HIS.oldest }, NOW);
    expect(words(several)).toBe(
      "3 subjects need a person — the oldest waiting since 26 Sep 2026 (41 days). 2 queued, 0 running, 1 failing. 112 jobs are done on 29 subjects; the last at 2 Nov 2026, 15:33:02 UTC.",
    );
    const quiet = jobsSentence({ counts: counts({ jobs: 1, done: 1, subjects: 1, doneSubjects: 1, lastDoneAt: at("2026-11-06T20:00:00.000Z") }), oldest: null }, NOW);
    expect(words(quiet)).toBe("No subject needs a person. Nothing is queued, running or failing. 1 job is done on 1 subject; the last at 6 Nov 2026, 20:00:00 UTC.");
    expect(quiet[0]?.tone, "nothing amber where nothing needs a person").toBe("plain");
  });

  it("no job at all — the run's operator's, which the smoke reads under ?operator=", () => {
    expect(words(jobsSentence({ counts: NONE, oldest: null }, NOW))).toBe("No subject needs a person. Nothing is queued, running or failing. No job is done yet.");
  });

  it("a subject stopped today: *less than a day*, never *no days*", () => {
    const today = jobsSentence({ ...HIS, oldest: { ...HIS.oldest!, since: at("2026-11-06T09:00:00.000Z") } }, NOW);
    expect(words(today)).toContain("stopped since 6 Nov 2026 (less than a day).");
  });
});

describe("console chore 1 — one subject's sentence (stop 2 (d))", () => {
  const settlement: JobSubject = { kind: "settlement", id: "87f8e8de-0000-4000-8000-000000000001" };

  it("all done: its jobs and its last clock", () => {
    const sentence = subjectSentence(settlement, HALFORD, counts({ jobs: 6, done: 6, lastDoneAt: at("2026-11-02T11:28:50.000Z") }));
    expect(words(sentence)).toBe("Settlement 87f8e8de… of Halford Demo Ltd — 6 jobs, all done; its last at 2 Nov 2026, 11:28:50 UTC.");
  });

  it("one stopped: the person's clause amber, its since — the done step unsaid; an asset by its name; what is moving where nothing waits on a person", () => {
    const stopped = subjectSentence({ kind: "settlement", id: SETTLEMENT }, RECOVERY, counts({ jobs: 2, done: 1, stopped: 1, oldest: { tenantId: "t", kind: "affirm", settlementId: null, subject: SETTLEMENT, standing: "stopped", since: SINCE } }));
    expect(words(stopped)).toBe("Settlement 616752de… of Recovery — asset 36 — 2 jobs, 1 stopped since 26 Sep 2026.");
    expect(stopped.find((span) => span.text.startsWith("1 stopped"))?.tone).toBe("amber");
    const asset = subjectSentence({ kind: "asset", id: "a", name: "Riverside Loan Notes" }, HALFORD, counts({ jobs: 1, failing: 1 }));
    expect(words(asset)).toBe("Asset Riverside Loan Notes of Halford Demo Ltd — 1 job, 1 failing.");
  });
});

describe("console chore 1 — a subject's chain on a line and its state (stop 2 (c); F4)", () => {
  it("f3d2d834…'s chain as drawn: the attempts after the mark where more than one, the run of affirms folded", () => {
    const chain = chainLine([
      step(1, { kind: "settle", attempts: 4 }),
      step(2, { kind: "affirm" }),
      step(3, { kind: "affirm" }),
      step(4, { kind: "mediate", attempts: 4 }),
      step(5, { kind: "claim", attempts: 2 }),
      step(6, { kind: "counter_update", attempts: 12 }),
    ]);
    expect(words(chain)).toBe("settle ✓ 4 attempts · affirm ✓ ✓ · mediate ✓ 4 attempts · claim ✓ 2 attempts · counter update ✓ 12 attempts");
    expect(chain.filter((span) => span.text.endsWith("attempts")).every((span) => span.tone === "muted")).toBe(true);
  });

  it("the Recovery settlement: settle ✓ · affirm — amber; a failing step its retry's clock; a decided mediate muted; queued and running in words", () => {
    const recovery = chainLine([step(1), step(2, { kind: "affirm", standing: "stopped", lastAttemptAt: null })]);
    expect(words(recovery)).toBe("settle ✓ · affirm —");
    expect(recovery.find((span) => span.text === "affirm —")?.tone).toBe("amber");
    const mixed = chainLine([
      step(1, { kind: "tokenize", standing: "failed", nextAttemptAt: at("2026-11-06T14:03:20.000Z"), attempts: 3 }),
      step(2, { kind: "mediate", standing: "decided" }),
      step(3, { kind: "claim", standing: "queued", attempts: 0 }),
      step(4, { kind: "provision_investor_account", standing: "running" }),
    ]);
    expect(words(mixed)).toBe("tokenise retry at 14:03:20 UTC 3 attempts · mediate — decided · claim queued · investor account running");
    expect(mixed.find((span) => span.text === "mediate — decided")?.tone).toBe("muted");
  });

  it("the state: the worst step's — awaiting, stopped, failing amber with since beneath; decided reads with done; the soonest retry", () => {
    expect(subjectStateView([step(1), step(2, { kind: "affirm", standing: "stopped", lastAttemptAt: null, createdAt: SINCE })])).toEqual({
      line: { text: "failed — no retry scheduled", tone: "amber" },
      beneath: "since 26 Sep 2026, 13:02:47 UTC",
    });
    expect(subjectStateView([step(1), step(2, { standing: "awaiting" })]).line).toEqual({ text: "awaiting a mediator", tone: "amber" });
    expect(subjectStateView([step(1), step(2, { kind: "mediate", standing: "decided" })])).toEqual({ line: { text: "done", tone: "plain" }, beneath: null });
    const failing = subjectStateView([
      step(1, { standing: "failed", nextAttemptAt: at("2026-11-06T14:05:00.000Z") }),
      step(2, { standing: "failed", nextAttemptAt: at("2026-11-06T14:03:20.000Z") }),
      step(3, { standing: "queued" }),
    ]);
    expect(failing.line).toEqual({ text: "failing — retry at 14:03:20 UTC", tone: "amber" });
    expect(subjectStateView([step(1, { standing: "queued" }), step(2, { standing: "running" })])).toEqual({ line: { text: "running", tone: "plain" }, beneath: null });
  });

  it("a subject's row: its words, its kind beneath, the link to its own jobs with the size kept; its operator; its last clock — never `—` (F12)", () => {
    const subject: ConsoleSubject = { tenantId: "t", subject: SETTLEMENT, about: { kind: "settlement", id: SETTLEMENT }, operator: RECOVERY, steps: [step(1), step(2, { kind: "affirm", standing: "stopped", lastAttemptAt: null, createdAt: SINCE })] };
    const view = subjectRowView(subject, 50);
    expect(view.subject).toEqual({ text: "616752de…", title: SETTLEMENT, href: `/console/jobs?subject=${SETTLEMENT}&size=50`, kind: "settlement" });
    expect(view.operator).toEqual({ text: "Recovery — asset 36", href: "/console/operators/recovery-asset-36" });
    expect(view.last).toBe("2 Nov 2026, 11:21:00 UTC");
  });
});

describe("console chore 1 — the level the address asks for, and its addresses (stop 2 (b); F6)", () => {
  it("needs attention by default; ?view= the other two; a standing, the 24 hours or a kind select every job; a subject level three from any view", () => {
    expect(jobsStateOf({}).view).toBe("attention");
    expect(jobsStateOf({ view: "subjects" }).view).toBe("subjects");
    expect(jobsStateOf({ view: "jobs" }).view).toBe("jobs");
    expect(jobsStateOf({ view: "nonsense" }).view).toBe("attention");
    expect(jobsStateOf({ state: "stopped" }).view).toBe("jobs");
    expect(jobsStateOf({ failures: "24h" }).view, "the queue card's link, unchanged in form").toBe("jobs");
    expect(jobsStateOf({ kind: "affirm" }).view).toBe("jobs");
    expect(jobsStateOf({ kind: "not_a_kind" }).view, "a kind the table does not declare selects nothing").toBe("attention");
    expect(jobsStateOf({ view: "jobs", subject: SETTLEMENT }).view).toBe("subject");
    expect(jobsStateOf({ size: "100", q: "  riverside  " })).toMatchObject({ size: 100, q: "riverside" });
  });

  it("an address writes only what it names: the default view, the first page and twenty-five unwritten", () => {
    expect(jobsHref({})).toBe("/console/jobs");
    expect(jobsHref({ view: "attention", size: 25, page: 1 })).toBe("/console/jobs");
    expect(jobsHref({ operator: "halford-demo", view: "subjects", q: "riverside", size: 50, page: 2 })).toBe("/console/jobs?operator=halford-demo&view=subjects&q=riverside&size=50&page=2");
    expect(jobsHref({ view: "jobs", standing: "stopped" }), "the queue card's stopped link (P2)").toBe("/console/jobs?view=jobs&state=stopped");
  });
});

describe("console chore 1 — the page's controls and its table, by level (stops 1 (a), (d), 2 (b)–(e); F5–F7)", () => {
  const subjectsRead = (rows: ConsoleSubject[], over: Partial<ConsoleSubjects> = {}): ConsoleSubjects => ({
    rows,
    total: rows.length,
    page: 1,
    pageSize: 25,
    operators: [HALFORD, RECOVERY],
    headline: HIS,
    shown: HIS.counts,
    ...over,
  });
  const recovery: ConsoleSubject = { tenantId: "t", subject: SETTLEMENT, about: { kind: "settlement", id: SETTLEMENT }, operator: RECOVERY, steps: [step(1), step(2, { kind: "affirm", standing: "stopped" })] };

  it("the Show row: each view, its count beside it from the counts over the operator and the search, the current one marked", () => {
    const view = jobsView({ level: "subjects", read: subjectsRead([recovery]) }, jobsStateOf({}), NOW);
    expect(view.views).toEqual([
      { text: "needs attention", count: "1", href: "/console/jobs", current: true },
      { text: "every subject", count: "29", href: "/console/jobs?view=subjects", current: false },
      { text: "every job", count: "113", href: "/console/jobs?view=jobs", current: false },
    ]);
  });

  it("the standing links (stop 1 (d)): his line — queued 0 · running 0 · failed, a retry scheduled 0 · stopped 1 · awaiting a mediator 0 · done 112 · failures, last 24 h 0 — each selecting every job, the operator and the search kept", () => {
    const view = jobsView({ level: "subjects", read: subjectsRead([recovery]) }, jobsStateOf({ operator: "recovery-asset-36", q: "616752de" }), NOW);
    expect(view.states?.map((link) => `${link.text} ${link.count}`)).toEqual([
      "queued 0",
      "running 0",
      "failed, a retry scheduled 0",
      "stopped 1",
      "awaiting a mediator 0",
      "done 112",
      "failures, last 24 h 0",
    ]);
    expect(view.states?.find((link) => link.text === "stopped")?.href).toBe("/console/jobs?operator=recovery-asset-36&view=jobs&state=stopped&q=616752de");
    expect(view.states?.at(-1)?.href).toBe("/console/jobs?operator=recovery-asset-36&view=jobs&failures=24h&q=616752de");
    expect(view.states?.some((link) => link.text === "all"), "every job is the Show row's").toBe(false);
  });

  it("the subjects table at levels one and two; the Kind select the jobs view's alone, its words the kinds' and its values the enum's", () => {
    const view = jobsView({ level: "subjects", read: subjectsRead([recovery]) }, jobsStateOf({}), NOW);
    expect("subjects" in view.table && view.table.subjects.map((row) => row.subject.text)).toEqual(["616752de…"]);
    expect(view.kinds).toBeNull();
    const jobs = jobsView({ level: "jobs", read: { rows: [], total: 0, subjects: 0, page: 1, pageSize: 25, operators: [], headline: HIS, shown: HIS.counts, filtered: HIS.counts } }, jobsStateOf({ view: "jobs" }), NOW);
    expect(jobs.kinds).toContainEqual({ value: "counter_update", text: "counter update" });
    expect(jobs.kinds).toContainEqual({ value: "provision_investor_account", text: "investor account" });
    expect(jobs.kinds?.[0]).toEqual({ value: "", text: JOBS_WORDS.everyKind });
  });

  it("THE EMPTY PAGE (F7): no job at all, *No jobs.* in every view; jobs and nothing outstanding, *Nothing needs attention.*; a search that found nothing, said", () => {
    const nothing: JobsHeadline = { counts: NONE, oldest: null };
    for (const view of ["attention", "subjects"] as const) {
      expect(jobsView({ level: "subjects", read: subjectsRead([], { headline: nothing, shown: NONE }) }, jobsStateOf({ view }), NOW).table).toEqual({ empty: "No jobs." });
    }
    const quiet = counts({ jobs: 4, done: 4, subjects: 2, doneSubjects: 2, lastDoneAt: NOW });
    expect(jobsView({ level: "subjects", read: subjectsRead([], { headline: { counts: quiet, oldest: null }, shown: quiet }) }, jobsStateOf({}), NOW).table).toEqual({ empty: "Nothing needs attention." });
    expect(jobsView({ level: "subjects", read: subjectsRead([], { shown: NONE }) }, jobsStateOf({ q: "zz" }), NOW).table).toEqual({ empty: 'no subject matches "zz"' });
  });

  it("the cut with the size choice, carrying the operator, the view and the search; a page past the first's link back", () => {
    const view = jobsView({ level: "subjects", read: subjectsRead([recovery], { total: 29, page: 2 }) }, jobsStateOf({ operator: "halford-demo", view: "subjects", q: "a", page: "2" }), NOW);
    expect(view.cut).toEqual({
      line: "subjects 26–26 of 29",
      earlier: "/console/jobs?operator=halford-demo&view=subjects&q=a",
      later: null,
      sizes: [
        { text: "25", href: null },
        { text: "50", href: "/console/jobs?operator=halford-demo&view=subjects&q=a&size=50" },
        { text: "100", href: "/console/jobs?operator=halford-demo&view=subjects&q=a&size=100" },
      ],
    });
  });

  it("level three: the subject's own sentence, its steps, no Show row and no standing links, the way back", () => {
    const rows = [step(1), step(2, { kind: "affirm", standing: "stopped" })].map((job) => ({ ...job, about: { kind: "settlement" as const, id: SETTLEMENT }, operator: RECOVERY }));
    const view = jobsView(
      { level: "jobs", read: { rows, total: 2, subjects: 1, page: 1, pageSize: 25, operators: [], headline: HIS, shown: HIS.counts, filtered: counts({ jobs: 2, done: 1, stopped: 1, oldest: HIS.counts.oldest ?? { tenantId: "t", kind: "affirm", settlementId: null, subject: SETTLEMENT, standing: "stopped", since: SINCE } }) } },
      jobsStateOf({ subject: SETTLEMENT }),
      NOW,
    );
    expect(words(view.sentence)).toBe("Settlement 616752de… of Recovery — asset 36 — 2 jobs, 1 stopped since 26 Sep 2026.");
    expect("steps" in view.table && view.table.steps.map((row) => [row.kind, row.state.text])).toEqual([
      ["settle", "done"],
      ["affirm", "failed — no retry scheduled"],
    ]);
    expect([view.views, view.states, view.kinds]).toEqual([null, null, null]);
  });

  it("every job's row: the kind in words; each clock a date over a time on one line — `—` where none is recorded; the error beneath only where there is one", () => {
    const row = jobRowView({ ...step(1, { kind: "counter_update", attempts: 12, lastAttemptAt: at("2026-10-09T16:06:49.000Z"), createdAt: at("2026-10-09T14:06:52.000Z") }), about: { kind: "settlement", id: SETTLEMENT } }, HALFORD);
    expect(row.kind).toBe("counter update");
    expect(row.state.text).toBe("done after 12 attempts");
    expect(row.lastAttempt).toEqual({ lines: ["9 Oct 2026", "16:06:49 UTC"], beneath: [], oneLine: true });
    expect(row.created).toEqual({ lines: ["9 Oct 2026", "14:06:52 UTC"], beneath: [], oneLine: true });
    expect(row.error).toBeNull();
    const queued = jobRowView({ ...step(2, { standing: "queued", lastAttemptAt: null, lastError: "the investor's account is not provisioned yet" }), about: { kind: "order", id: "o" } }, null);
    expect(queued.lastAttempt).toBeNull();
    expect(queued.error).toEqual({ text: "waiting — the investor's account is not provisioned yet", tone: "muted" });
  });
});
