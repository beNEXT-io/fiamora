/**
 * CONSOLE CHORE 1 — THE JOBS PAGE IN THREE LEVELS, AS THE VIEWS MAKE IT (the
 * order's stops 1–3; the reading, F2, F4–F7, F10, F12; addendum 1, A, D;
 * addendum 3, B, C, E; addendum 4, A1, A3, A4, B): the three rows in each of their forms, a subject's own
 * sentence in their words, the chain on a line, a state in one word, the
 * stacked subject, the *Show* row and the standing links with their counts,
 * the empty page's three lines, the cut with the size choice, the level the
 * address asks for. Pure: the reads are the console's own shape, built here;
 * the founder's database's rows where the orders quote them.
 */
import { describe, expect, it } from "vitest";
import type { JobCounts, JobRead } from "@/modules/chain";
import type { ConsoleSubject, ConsoleSubjects, JobsHeadline, JobSubject } from "@/modules/platform";
import { type BeneathLine, chainLine, jobRowView, jobsHref, jobsStateOf, jobsView, subjectRowView, subjectStateView } from "../_components/views";
import { type ConsoleSpan, JOBS_WORDS, jobFactsLine, jobRetiredBanner, jobRetriedBanner, jobsRows, spokenSpans, subjectAt, subjectSentence } from "../_components/words";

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
  retired: 0,
  retried: 0,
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
  nextRetryAt: null,
  oldest: null,
};
const counts = (overrides: Partial<JobCounts>): JobCounts => ({ ...NONE, ...overrides });
const words = (spans: readonly { text: string }[] | null) => (spans ?? []).map((span) => span.text).join("");
/** A card row's words as a person reads them — its spans joined (chain chore 5: the first row carries its act's links). */
const said = (says: string | readonly ConsoleSpan[]): string => (typeof says === "string" ? says : spokenSpans(says));
const row = (headline: JobsHeadline, label: string) => {
  const found = jobsRows(headline, NOW).find((candidate) => candidate.label === label);
  return found === undefined ? undefined : { ...found, says: said(found.says) };
};
/** A span's tone — a link has none of its own. */
const toneOf = (span: ConsoleSpan | undefined) => (span !== undefined && "tone" in span ? span.tone : undefined);
/** A line beneath a State, as a person reads it. */
const lineText = (line: BeneathLine | undefined) => (line === undefined ? undefined : "spans" in line ? spokenSpans(line.spans) : line.text);
/** The founder's stopped affirm, by an id of this file's — its Retry and Retire are links by it (chain chore 5). */
const STOPPED_JOB = "cc5e0000-0000-4000-8000-000000000036";
const RETRY = `/console/jobs/${STOPPED_JOB}/retry`;
const RETIRE = `/console/jobs/${STOPPED_JOB}/retire`;

/** THE FOUNDER'S DATABASE, AS THE ORDERS QUOTE IT: 113 jobs, 112 done on 29 subjects, the Recovery affirm stopped (F1, F2). */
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
  oldest: { jobId: STOPPED_JOB, about: { kind: "settlement", id: SETTLEMENT, assetName: null }, operator: RECOVERY, kind: "affirm", standing: "stopped", since: SINCE },
};

const step = (n: number, overrides: Partial<JobRead> = {}): JobRead => ({
  id: `cc1e0000-0000-4000-8000-${String(n).padStart(12, "0")}`,
  tenantId: "cc1e0000-0001-4000-8000-000000000001",
  kind: "settle",
  domainRef: SETTLEMENT,
  settlementId: SETTLEMENT,
  subject: SETTLEMENT,
  settlementAssetId: null,
  standing: "done",
  attempts: 1,
  lastAttemptAt: at(`2026-11-02T11:2${n}:00.000Z`),
  nextAttemptAt: null,
  lastError: null,
  act: null,
  createdAt: at(`2026-11-02T11:1${n}:00.000Z`),
  ...overrides,
});

describe("addendum 3, B — the jobs page's three rows, in each of their forms", () => {
  it("his database: needs a person 1, the Recovery affirm said whole and amber; moving 0; done 112 on 29 subjects — and the three add up to every job", () => {
    const rows = jobsRows(HIS, NOW);
    expect(rows).toEqual([
      {
        label: "needs a person",
        number: "1",
        amber: true,
        // ADDENDUM 4, A1, B: the day, no *41 days ago* — then what happens next, and whose it is.
        // CHAIN CHORE 5 (C-1): the act inside the words — Retry and Retire, links to the stopped job's own pages.
        says: [
          { text: "an affirm on a settlement of Recovery — asset 36, stopped on 26 Sep 2026 — " },
          { text: "Retry", href: RETRY },
          { text: " it, or " },
          { text: "Retire", href: RETIRE },
          { text: " it" },
        ],
        link: null,
      },
      { label: "moving", number: "0", amber: false, says: "nothing queued, running or failing", link: null },
      { label: "done", number: "112", amber: false, says: "on 29 subjects; the last on 2 Nov 2026 at 15:33 UTC", link: null },
    ]);
    // THE ROWS COUNT JOBS: 1 + 0 + 112 = 113, the Show row's *every job*.
    const { stopped, awaiting, queued, running, failing, done, jobs } = HIS.counts;
    expect(stopped + awaiting + (queued + running + failing) + done).toBe(jobs);
  });

  it("one waiting for a mediator: the mediate said, its operator, since when, and whose mediator decides it — on their Desk (addendum 4, B)", () => {
    const waiting: JobsHeadline = {
      counts: counts({ ...HIS.counts, stopped: 0, awaiting: 1 }),
      oldest: { jobId: STOPPED_JOB, about: { kind: "settlement", id: SETTLEMENT, assetName: null }, operator: HALFORD, kind: "mediate", standing: "awaiting", since: SINCE },
    };
    expect(row(waiting, "needs a person")).toMatchObject({
      number: "1",
      amber: true,
      says: "a mediate on a settlement of Halford Demo Ltd, waiting since 26 Sep 2026 for Halford Demo Ltd's mediator to decide the case on their Desk",
    });
  });

  it("more than one: each standing counted, the oldest's day; moving with its next retry — the clock alone where it is today, the day with it where not", () => {
    const busy: JobsHeadline = { counts: counts({ ...HIS.counts, awaiting: 2, queued: 2, failing: 1, nextRetryAt: at("2026-11-06T21:05:00.000Z") }), oldest: HIS.oldest };
    expect(row(busy, "needs a person")).toMatchObject({ number: "3", amber: true, says: "2 waiting for a mediator, 1 stopped — each offers Retry or Retire on its page — the oldest since 26 Sep 2026 (41 days)" });
    // ADDENDUM 4, B: the failing said with what the gateway does next, and what to do if it keeps on.
    expect(row(busy, "moving")).toMatchObject({ number: "3", amber: false, says: "2 queued, 0 running, 1 failing — the gateway is retrying, the next at 21:05 UTC; if it keeps failing, open the subject for its error" });
    const tomorrow: JobsHeadline = { ...busy, counts: { ...busy.counts, nextRetryAt: at("2026-11-07T00:30:00.000Z") } };
    expect(row(tomorrow, "moving")?.says).toBe("2 queued, 0 running, 1 failing — the gateway is retrying, the next at 7 Nov 2026, 00:30 UTC; if it keeps failing, open the subject for its error");
  });

  it("a retry overdue THREE LAPS — due fifteen seconds and more, unclaimed: said, and the row amber; fourteen seconds is a healthy gateway still coming round (addendum 4, A4)", () => {
    const overdue: JobsHeadline = { counts: counts({ jobs: 1, failing: 1, nextRetryAt: at("2026-11-06T20:59:00.000Z") }), oldest: null };
    expect(row(overdue, "moving")).toMatchObject({ amber: true, says: "0 queued, 0 running, 1 failing — a retry was due at 20:59 UTC and the gateway has not picked it up" });
    const due = (seconds: number): JobsHeadline => ({ ...overdue, counts: { ...overdue.counts, nextRetryAt: new Date(NOW.getTime() - seconds * 1_000) } });
    // THE EDGE, PINNED AT FOURTEEN AND SIXTEEN: `serve` drains every five seconds, so three laps is fifteen.
    expect(row(due(14), "moving")).toMatchObject({ amber: false, says: "0 queued, 0 running, 1 failing — the gateway is retrying, the next at 20:59 UTC; if it keeps failing, open the subject for its error" });
    expect(row(due(16), "moving")).toMatchObject({ amber: true, says: "0 queued, 0 running, 1 failing — a retry was due at 20:59 UTC and the gateway has not picked it up" });
    // The clock just reached is no longer amber — the queue card's *next due now* is its words, not this row's amber.
    expect(row({ ...overdue, counts: { ...overdue.counts, nextRetryAt: new Date(NOW.getTime() + 400) } }, "moving")?.amber).toBe(false);
  });

  it("no job at all — the run's operator's, which the smoke reads under ?operator=: the three none-words, nothing amber", () => {
    const rows = jobsRows({ counts: NONE, oldest: null }, NOW);
    expect(rows.map((candidate) => [candidate.label, candidate.number, said(candidate.says), candidate.amber])).toEqual([
      ["needs a person", "0", "nothing is waiting on anyone", false],
      ["moving", "0", "nothing queued, running or failing", false],
      ["done", "0", "no job is done yet", false],
    ]);
  });

  it("stopped today: the day alone — no *ago* (addendum 4, A1); one done subject in the singular", () => {
    const today: JobsHeadline = { counts: counts({ jobs: 2, stopped: 1, done: 1, doneSubjects: 1, lastDoneAt: at("2026-11-06T20:00:00.000Z") }), oldest: { ...HIS.oldest!, since: at("2026-11-06T09:00:00.000Z") } };
    expect(row(today, "needs a person")?.says).toContain("stopped on 6 Nov 2026 — Retry it, or Retire it");
    expect(row(today, "needs a person")?.says).not.toContain(" ago");
    expect(row(today, "done")?.says).toBe("on 1 subject; the last on 6 Nov 2026 at 20:00 UTC");
  });

  it("addendum 3, D (0067): the subject in words names its asset where the console reads one — a settlement of ⟨asset⟩ at ⟨operator⟩; an asset by its name; unnamed, the addendum's words", () => {
    const named: JobsHeadline = { ...HIS, oldest: { ...HIS.oldest!, about: { kind: "settlement", id: SETTLEMENT, assetName: "Riverside Loan Notes" } } };
    expect(row(named, "needs a person")?.says).toBe(
      "an affirm on a settlement of Riverside Loan Notes at Recovery — asset 36, stopped on 26 Sep 2026 — Retry it, or Retire it",
    );
    const asset: JobsHeadline = { ...HIS, oldest: { ...HIS.oldest!, kind: "tokenize", about: { kind: "asset", id: "a", name: "Walkthrough Ordinaries" }, operator: HALFORD } };
    expect(row(asset, "needs a person")?.says).toBe("a tokenise on Walkthrough Ordinaries at Halford Demo Ltd, stopped on 26 Sep 2026 — Retry it, or Retire it");
    const order: JobsHeadline = { ...HIS, oldest: { ...HIS.oldest!, kind: "settle", about: { kind: "order", id: "o" } } };
    expect(row(order, "needs a person")?.says.startsWith("a settle on an order of Recovery — asset 36, stopped on ")).toBe(true);
  });

  it("a decided yield is in none of the three — the rows count what a person or the gateway still owes, and the done", () => {
    // Five jobs: three done, one awaiting, one decided. The rows say 1 + 0 + 3; the decided is the difference.
    const rows = jobsRows({ counts: counts({ jobs: 5, done: 3, awaiting: 1, doneSubjects: 2, lastDoneAt: NOW }), oldest: { ...HIS.oldest!, kind: "mediate", standing: "awaiting" } }, NOW);
    expect(rows.map((candidate) => candidate.number)).toEqual(["1", "0", "3"]);
  });
});

describe("addendum 3, C — one subject's sentence, in the rows' words (stop 2 (d))", () => {
  const settlement: JobSubject = { kind: "settlement", id: "87f8e8de-0000-4000-8000-000000000001", assetName: null };

  it("all done: its jobs and its last, as the done row says it — and, where its asset is read (0067), the asset at its head", () => {
    const sentence = subjectSentence(settlement, HALFORD, counts({ jobs: 6, done: 6, lastDoneAt: at("2026-11-02T11:28:50.000Z") }), NOW);
    expect(words(sentence)).toBe("Settlement 87f8e8de… of Halford Demo Ltd — 6 jobs, all done; the last on 2 Nov 2026 at 11:28 UTC.");
    const named = subjectSentence({ ...settlement, assetName: "Riverside Loan Notes" }, HALFORD, counts({ jobs: 6, done: 6, lastDoneAt: at("2026-11-02T11:28:50.000Z") }), NOW);
    expect(words(named)).toBe("Settlement 87f8e8de… of Riverside Loan Notes at Halford Demo Ltd — 6 jobs, all done; the last on 2 Nov 2026 at 11:28 UTC.");
  });

  it("one stopped and one done: *1 needs a person*, the step said as the first row says it — amber — then the done", () => {
    const stopped = subjectSentence(
      { kind: "settlement", id: SETTLEMENT, assetName: null },
      RECOVERY,
      counts({ jobs: 2, done: 1, stopped: 1, lastDoneAt: at("2026-09-26T13:00:00.000Z"), oldest: { id: STOPPED_JOB, tenantId: "t", kind: "affirm", settlementId: null, subject: SETTLEMENT, settlementAssetId: null, standing: "stopped", since: SINCE } }),
      NOW,
    );
    expect(words(stopped)).toBe(
      "Settlement 616752de… of Recovery — asset 36 — 2 jobs; 1 needs a person: an affirm, stopped on 26 Sep 2026 — Retry it, or Retire it; 1 done, the last on 26 Sep 2026 at 13:00 UTC.",
    );
    expect(toneOf(stopped.find((span) => span.text.startsWith("1 needs a person")))).toBe("amber");
    // CHAIN CHORE 5 (C-1): the clause's two words are links to the stopped job's act pages, and nothing else in it links.
    expect(stopped.filter((span) => "href" in span)).toEqual([
      { text: "Retry", href: RETRY },
      { text: "Retire", href: RETIRE },
    ]);
  });

  it("two needing a person — *need*; an asset by its name; what is moving where nothing waits on a person", () => {
    const two = subjectSentence(settlement, HALFORD, counts({ jobs: 2, stopped: 1, awaiting: 1, oldest: { id: STOPPED_JOB, tenantId: "t", kind: "affirm", settlementId: null, subject: SETTLEMENT, settlementAssetId: null, standing: "stopped", since: SINCE } }), NOW);
    expect(words(two)).toBe("Settlement 87f8e8de… of Halford Demo Ltd — 2 jobs; 2 need a person: 1 waiting for a mediator, 1 stopped — each offers Retry or Retire on its page — the oldest since 26 Sep 2026 (41 days).");
    const asset = subjectSentence({ kind: "asset", id: "a", name: "Riverside Loan Notes" }, HALFORD, counts({ jobs: 1, failing: 1 }), NOW);
    expect(words(asset)).toBe("Asset Riverside Loan Notes of Halford Demo Ltd — 1 job; 0 queued, 0 running, 1 failing.");
  });

  it("addendum 4, B — level three says whose each one is: the waiting case its operator's mediator's, on their Desk; the failing step the gateway's, its retry in the rows' clock — and no *open the subject*: the subject is open", () => {
    const waiting = subjectSentence(
      settlement,
      HALFORD,
      counts({ jobs: 1, awaiting: 1, oldest: { id: STOPPED_JOB, tenantId: "t", kind: "mediate", settlementId: null, subject: SETTLEMENT, settlementAssetId: null, standing: "awaiting", since: SINCE } }),
      NOW,
    );
    expect(words(waiting)).toBe("Settlement 87f8e8de… of Halford Demo Ltd — 1 job; 1 needs a person: a mediate, waiting since 26 Sep 2026 for Halford Demo Ltd's mediator to decide the case on their Desk.");
    const failing = subjectSentence({ kind: "asset", id: "a", name: "Riverside Loan Notes" }, HALFORD, counts({ jobs: 1, failing: 1, nextRetryAt: at("2026-11-06T21:05:00.000Z") }), NOW);
    expect(words(failing)).toBe("Asset Riverside Loan Notes of Halford Demo Ltd — 1 job; 0 queued, 0 running, 1 failing — the gateway is retrying, the next at 21:05 UTC.");
    // Overdue at level three: said so and amber, as the moving row — one predicate.
    const late = subjectSentence({ kind: "asset", id: "a", name: "Riverside Loan Notes" }, HALFORD, counts({ jobs: 1, failing: 1, nextRetryAt: new Date(NOW.getTime() - 16_000) }), NOW);
    expect(toneOf(late.find((span) => span.text.includes("a retry was due at 20:59 UTC and the gateway has not picked it up")))).toBe("amber");
  });
});

describe("console chore 1 — a subject's chain on a line and its state (stop 2 (c); F4; addendum 3, C)", () => {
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

  it("the state, ONE WORD: the worst step's — stopped and waiting amber, failing plain, decided with done — and the clock: the moment it stopped, else the newest", () => {
    // THE PAIR THAT DIVERGES (rule 20): a stopped subject's clock is its stopped step's — 26 Sep — never the newest, 2 Nov.
    expect(subjectStateView([step(1), step(2, { kind: "affirm", standing: "stopped", lastAttemptAt: null, createdAt: SINCE })])).toEqual({
      state: { text: "stopped", tone: "amber" },
      last: SINCE,
    });
    // THE DECOYS WIN EVERY WRONG READING (rule 16): a done step before, two stopped, a done step after — the earliest of
    // all is 1 Oct, the newest 2 Nov, the later stopped 9 Oct; the moment it stopped is the EARLIER stopped step's, 5 Oct.
    const between = subjectStateView([
      step(1, { lastAttemptAt: at("2026-10-01T09:00:00.000Z") }),
      step(2, { kind: "affirm", standing: "stopped", lastAttemptAt: at("2026-10-05T09:00:00.000Z") }),
      step(3, { kind: "affirm", standing: "stopped", lastAttemptAt: at("2026-10-09T09:00:00.000Z") }),
      step(4, { kind: "claim", lastAttemptAt: at("2026-11-02T09:00:00.000Z") }),
    ]);
    expect(between.last).toEqual(at("2026-10-05T09:00:00.000Z"));
    expect(subjectStateView([step(1), step(2, { standing: "awaiting" })]).state).toEqual({ text: "waiting", tone: "amber" });
    expect(subjectStateView([step(1), step(2, { kind: "mediate", standing: "decided" })])).toEqual({ state: { text: "done", tone: "plain" }, last: at("2026-11-02T11:22:00.000Z") });
    const failing = subjectStateView([step(1, { standing: "failed", nextAttemptAt: at("2026-11-06T14:05:00.000Z") }), step(2, { standing: "queued" })]);
    expect(failing.state).toEqual({ text: "failing", tone: "plain" });
    expect(subjectStateView([step(1, { standing: "queued" }), step(2, { standing: "running" })]).state).toEqual({ text: "running", tone: "plain" });
  });

  it("a subject's row: stacked — its words over its kind; the link to its own jobs with the size kept; its operator; one word; the one clock, no seconds (F12)", () => {
    const subject: ConsoleSubject = { tenantId: "t", subject: SETTLEMENT, about: { kind: "settlement", id: SETTLEMENT, assetName: null }, operator: RECOVERY, steps: [step(1), step(2, { kind: "affirm", standing: "stopped", lastAttemptAt: null, createdAt: SINCE })] };
    const view = subjectRowView(subject, 50);
    expect(view.subject).toEqual({ text: "settlement 616752de…", beneath: "settlement", title: SETTLEMENT, href: `/console/jobs?subject=${SETTLEMENT}&size=50` });
    expect(view.operator).toEqual({ text: "Recovery — asset 36", href: "/console/operators/recovery-asset-36" });
    expect(view.state).toEqual({ text: "stopped", tone: "amber" });
    expect(view.last).toBe("26 Sep 2026, 13:02 UTC");
    const asset = subjectRowView({ ...subject, about: { kind: "asset", id: "a", name: "Walkthrough Ordinaries" }, steps: [step(1)] }, 25);
    expect([asset.subject.text, asset.subject.beneath, asset.last]).toEqual(["Walkthrough Ordinaries", "asset", "2 Nov 2026, 11:21 UTC"]);
    // ADDENDUM 3, D (0067): the founder's drawing — *Riverside Loan Notes* over *settlement 87f8e8de…*.
    const named = subjectRowView({ ...subject, about: { kind: "settlement", id: SETTLEMENT, assetName: "Riverside Loan Notes" } }, 25);
    expect([named.subject.text, named.subject.beneath]).toEqual(["Riverside Loan Notes", "settlement 616752de…"]);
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
    expect(jobsHref({ view: "jobs", standing: "stopped" }), "the queue card's stopped row's link (addendum 3, A)").toBe("/console/jobs?view=jobs&state=stopped");
  });
});

describe("console chore 1 — the page's controls and its table, by level (stops 1 (a), (d), 2 (b)–(e); F5–F7; addendum 3)", () => {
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
  const recovery: ConsoleSubject = { tenantId: "t", subject: SETTLEMENT, about: { kind: "settlement", id: SETTLEMENT, assetName: null }, operator: RECOVERY, steps: [step(1), step(2, { kind: "affirm", standing: "stopped" })] };

  it("the rows above the Show row at levels one and two, over the operator's whole queue — the search narrows the list, never the rows; no sentence", () => {
    const view = jobsView({ level: "subjects", read: subjectsRead([recovery], { shown: counts({ jobs: 2, subjects: 1 }) }) }, jobsStateOf({ q: "616752de" }), NOW);
    expect(view.rows).toEqual(jobsRows(HIS, NOW));
    expect(view.sentence).toBeNull();
  });

  it("the Show row: each view, its count beside it from the counts over the operator and the search, the current one marked", () => {
    const view = jobsView({ level: "subjects", read: subjectsRead([recovery]) }, jobsStateOf({}), NOW);
    expect(view.views).toEqual([
      { text: "needs attention", count: "1", href: "/console/jobs", current: true },
      { text: "every subject", count: "29", href: "/console/jobs?view=subjects", current: false },
      { text: "every job", count: "113", href: "/console/jobs?view=jobs", current: false },
    ]);
  });

  it("the standing links (stop 1 (d)) keep their longer words: his line — queued 0 · running 0 · failed, a retry scheduled 0 · stopped 1 · awaiting a mediator 0 · done 112 · retired 0 · retried 0 · failures, last 24 h 0 — each selecting every job, the operator and the search kept", () => {
    const view = jobsView({ level: "subjects", read: subjectsRead([recovery]) }, jobsStateOf({ operator: "recovery-asset-36", q: "616752de" }), NOW);
    expect(view.states?.map((link) => `${link.text} ${link.count}`)).toEqual([
      "queued 0",
      "running 0",
      "failed, a retry scheduled 0",
      "stopped 1",
      "awaiting a mediator 0",
      "done 112",
      // CHAIN CHORE 5 (stop 3 (b)): the two acts' standings beside done.
      "retired 0",
      "retried 0",
      "failures, last 24 h 0",
    ]);
    expect(view.states?.find((link) => link.text === "stopped")?.href).toBe("/console/jobs?operator=recovery-asset-36&view=jobs&state=stopped&q=616752de");
    expect(view.states?.at(-1)?.href).toBe("/console/jobs?operator=recovery-asset-36&view=jobs&failures=24h&q=616752de");
    expect(view.states?.some((link) => link.text === "all"), "every job is the Show row's").toBe(false);
  });

  it("the subjects table at levels one and two; the Kind select the jobs view's alone, its words the kinds' and its values the enum's", () => {
    const view = jobsView({ level: "subjects", read: subjectsRead([recovery]) }, jobsStateOf({}), NOW);
    expect("subjects" in view.table && view.table.subjects.map((candidate) => candidate.subject.text)).toEqual(["settlement 616752de…"]);
    expect(view.kinds).toBeNull();
    const jobs = jobsView({ level: "jobs", read: { rows: [], total: 0, subjects: 0, page: 1, pageSize: 25, operators: [], headline: HIS, shown: HIS.counts, filtered: HIS.counts } }, jobsStateOf({ view: "jobs" }), NOW);
    expect(jobs.kinds).toContainEqual({ value: "counter_update", text: "counter update" });
    expect(jobs.kinds).toContainEqual({ value: "provision_investor_account", text: "investor account" });
    expect(jobs.kinds?.[0]).toEqual({ value: "", text: JOBS_WORDS.everyKind });
    expect(jobs.rows, "every job draws the rows too").toEqual(jobsRows(HIS, NOW));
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

  it("level three: the subject's own sentence and no rows; its steps one word each, the stopped step's clock, *the gateway has given up on it* and its *Retry · Retire* links beneath, amber (chain chore 5); no Show row and no standing links", () => {
    const rows = [step(1), step(2, { kind: "affirm", standing: "stopped" })].map((job) => ({ ...job, about: { kind: "settlement" as const, id: SETTLEMENT, assetName: null }, operator: RECOVERY }));
    const filtered = counts({ jobs: 2, done: 1, stopped: 1, lastDoneAt: at("2026-11-02T11:21:00.000Z"), oldest: { id: STOPPED_JOB, tenantId: "t", kind: "affirm", settlementId: null, subject: SETTLEMENT, settlementAssetId: null, standing: "stopped", since: at("2026-11-02T11:22:00.000Z") } });
    const view = jobsView({ level: "jobs", read: { rows, total: 2, subjects: 1, page: 1, pageSize: 25, operators: [], headline: HIS, shown: HIS.counts, filtered } }, jobsStateOf({ subject: SETTLEMENT }), NOW);
    expect(view.rows).toBeNull();
    expect(words(view.sentence)).toBe(
      "Settlement 616752de… of Recovery — asset 36 — 2 jobs; 1 needs a person: an affirm, stopped on 2 Nov 2026 — Retry it, or Retire it; 1 done, the last on 2 Nov 2026 at 11:21 UTC.",
    );
    expect("steps" in view.table && view.table.steps.map((candidate) => [candidate.kind, candidate.state, candidate.beneath])).toEqual([
      ["settle", { text: "done", tone: "plain" }, []],
      [
        "affirm",
        { text: "stopped", tone: "amber" },
        [
          {
            tone: "amber",
            spans: [
              { text: "on 2 Nov 2026, 11:22 UTC — the gateway has given up on it — " },
              { text: "Retry", href: "/console/jobs/cc1e0000-0000-4000-8000-000000000002/retry" },
              { text: " · " },
              { text: "Retire", href: "/console/jobs/cc1e0000-0000-4000-8000-000000000002/retire" },
            ],
          },
        ],
      ],
    ]);
    expect([view.views, view.states, view.kinds]).toEqual([null, null, null]);
  });

  it("level three where nothing matches the subject: the rows stand — there is no subject to say a sentence about", () => {
    const view = jobsView({ level: "jobs", read: { rows: [], total: 0, subjects: 0, page: 1, pageSize: 25, operators: [], headline: HIS, shown: HIS.counts, filtered: NONE } }, jobsStateOf({ subject: "not-a-subject" }), NOW);
    expect([view.rows === null, view.sentence]).toEqual([false, null]);
  });

  it("every job's row: the kind in words; ONE WORD, *after ⟨N⟩ attempts* beneath where more than one; each clock a date over a time; *never attempted*; the error beneath only where there is one", () => {
    const done = jobRowView({ ...step(1, { kind: "counter_update", attempts: 12, lastAttemptAt: at("2026-10-09T16:06:49.000Z"), createdAt: at("2026-10-09T14:06:52.000Z") }), about: { kind: "settlement", id: SETTLEMENT, assetName: null } }, HALFORD);
    expect(done.kind).toBe("counter update");
    expect(done.state).toEqual({ text: "done", tone: "plain" });
    expect(done.beneath).toEqual([{ text: "after 12 attempts", tone: "muted" }]);
    expect(done.subject).toMatchObject({ text: "settlement 616752de…", beneath: "settlement" });
    expect(done.lastAttempt).toEqual({ lines: ["9 Oct 2026", "16:06:49 UTC"], beneath: [], oneLine: true });
    expect(done.created).toEqual({ lines: ["9 Oct 2026", "14:06:52 UTC"], beneath: [], oneLine: true });
    const queued = jobRowView({ ...step(2, { standing: "queued", attempts: 0, lastAttemptAt: null, lastError: "the investor's account is not provisioned yet" }), about: { kind: "order", id: "o" } }, null);
    expect(queued.lastAttempt).toBe("never attempted");
    expect(queued.beneath).toEqual([{ text: "waiting — the investor's account is not provisioned yet", tone: "muted" }]);
    // EVERY JOB DROPS LEVEL THREE'S DETAIL: a stopped job is *stopped*, amber, and its error — the clock and its meaning are the step's.
    const stopped = { ...step(3, { kind: "affirm", standing: "stopped", lastError: "Inner(InvalidTransaction)" }), about: { kind: "settlement" as const, id: SETTLEMENT, assetName: null } };
    expect(jobRowView(stopped, null).beneath).toEqual([{ text: "Inner(InvalidTransaction)", tone: "plain" }]);
    expect(jobRowView(stopped, null, { now: NOW }).beneath).toEqual([
      {
        tone: "amber",
        spans: [
          { text: "on 2 Nov 2026, 11:23 UTC — the gateway has given up on it — " },
          { text: "Retry", href: "/console/jobs/cc1e0000-0000-4000-8000-000000000003/retry" },
          { text: " · " },
          { text: "Retire", href: "/console/jobs/cc1e0000-0000-4000-8000-000000000003/retire" },
        ],
      },
      { text: "Inner(InvalidTransaction)", tone: "plain" },
    ]);
  });

  it("level three's other steps: the waiting one since its clock and whose mediator decides it; the failing one its retry in the rows' clock, amber once three laps overdue (addendum 4, A3, A4, B); *decided* one word", () => {
    const about = { kind: "settlement" as const, id: SETTLEMENT, assetName: null };
    const waiting = { ...step(4, { kind: "mediate", standing: "awaiting" as const }), about };
    expect(jobRowView(waiting, HALFORD, { now: NOW }).beneath).toEqual([
      { text: "since 2 Nov 2026, 11:24 UTC — waiting for Halford Demo Ltd's mediator to decide the case on their Desk", tone: "amber" },
    ]);
    expect(lineText(jobRowView(waiting, null, { now: NOW }).beneath[0]), "an operator nobody holds").toBe("since 2 Nov 2026, 11:24 UTC — waiting for its operator's mediator to decide the case on their Desk");
    const failingAt = (next: Date) => jobRowView({ ...step(5, { standing: "failed", attempts: 3, nextAttemptAt: next, lastError: "NodeUnreachable" }), about }, null, { now: NOW });
    const failing = failingAt(at("2026-11-06T21:03:20.000Z"));
    expect([failing.state, failing.beneath]).toEqual([
      { text: "failing", tone: "plain" },
      [
        { text: "the gateway is retrying, the next at 21:03 UTC", tone: "plain" },
        { text: "after 3 attempts", tone: "muted" },
        { text: "NodeUnreachable", tone: "plain" },
      ],
    ]);
    // THE ROWS' CLOCK (A3): the day with it where the retry is not today.
    expect(failingAt(at("2026-11-07T00:30:00.000Z")).beneath[0]).toEqual({ text: "the gateway is retrying, the next at 7 Nov 2026, 00:30 UTC", tone: "plain" });
    // THE MOVING ROW'S ONE PREDICATE (A3, A4): fourteen seconds overdue plain; sixteen amber, and said so.
    expect(failingAt(new Date(NOW.getTime() - 14_000)).beneath[0]).toEqual({ text: "the gateway is retrying, the next at 20:59 UTC", tone: "plain" });
    expect(failingAt(new Date(NOW.getTime() - 16_000)).beneath[0]).toEqual({ text: "a retry was due at 20:59 UTC and the gateway has not picked it up", tone: "amber" });
    expect(jobRowView({ ...step(6, { kind: "mediate", standing: "decided" }), about }, null).state).toEqual({ text: "decided", tone: "plain" });
  });
});

/**
 * CHAIN CHORE 5 — A STOPPED JOB'S TWO ACTS, AS THE VIEWS SAY THEM (stops 3 (b), 4 (a)–(c)): the done row counts the
 * jobs that will not move again and says the parts; level three says a retired step among the done, never *all done*;
 * a retired or retried step's line names the seat's address, the day and the reason; the two standings one word each,
 * never amber; their filters; the act page's facts line; the banners. Pure, as the rest of this file.
 */
describe("chain chore 5 — retired and retried, as the jobs page says them", () => {
  const ACTED_AT = at("2026-11-07T10:00:00.000Z");
  const retire = { act: "retire" as const, byUserId: "u", at: ACTED_AT, reason: "the settlement was abandoned", retriedAs: null };
  const retry = { act: "retry" as const, byUserId: "u", at: ACTED_AT, reason: "the node is back and the data is right", retriedAs: "cc5e0000-0000-4000-8000-0000000000c0" };
  const about = { kind: "settlement" as const, id: SETTLEMENT, assetName: null };
  const ops = { name: null, email: "ops@fiamora.demo" };

  it("the done row: the jobs that will not move again — 112 done and 1 retired is 113, the parts said first; the three rows still add up to every job", () => {
    const retired: JobsHeadline = { counts: { ...HIS.counts, stopped: 0, stoppedSubjects: 0, personSubjects: 0, attentionSubjects: 0, retired: 1 }, oldest: null };
    expect(row(retired, "done")).toMatchObject({ number: "113", amber: false, says: "112 done, 1 retired; on 29 subjects; the last on 2 Nov 2026 at 15:33 UTC" });
    expect(row(retired, "needs a person")).toMatchObject({ number: "0", amber: false, says: "nothing is waiting on anyone" });
    const { stopped, awaiting, queued, running, failing, done, jobs } = retired.counts;
    expect(stopped + awaiting + (queued + running + failing) + done + retired.counts.retired + retired.counts.retried).toBe(jobs);
    // Both acts, and a retried one's copy done: each part where it is not zero.
    const both: JobsHeadline = { counts: counts({ jobs: 4, done: 2, retired: 1, retried: 1, doneSubjects: 2, lastDoneAt: at("2026-11-07T11:00:00.000Z") }), oldest: null };
    expect(row(both, "done")).toMatchObject({ number: "4", says: "2 done, 1 retired, 1 retried; on 2 subjects; the last on 7 Nov 2026 at 11:00 UTC" });
    // Nothing done, one retired: no *last* to say, and never *no job is done yet* over a number that is not zero.
    const onlyRetired: JobsHeadline = { counts: counts({ jobs: 1, retired: 1, doneSubjects: 1 }), oldest: null };
    expect(row(onlyRetired, "done")).toMatchObject({ number: "1", says: "1 retired; on 1 subject" });
  });

  it("level three: a retired step among the done, never *all done*; a retried step beside its copy still queued", () => {
    const retiredOne = subjectSentence(about, RECOVERY, counts({ jobs: 2, done: 1, retired: 1, lastDoneAt: at("2026-11-02T11:21:00.000Z") }), NOW);
    expect(words(retiredOne)).toBe("Settlement 616752de… of Recovery — asset 36 — 2 jobs; 1 done, 1 retired, the last on 2 Nov 2026 at 11:21 UTC.");
    const retriedOne = subjectSentence(about, RECOVERY, counts({ jobs: 2, queued: 1, retried: 1 }), NOW);
    expect(words(retriedOne)).toBe("Settlement 616752de… of Recovery — asset 36 — 2 jobs; 1 queued, 0 running, 0 failing; 1 retried.");
    // THE DECOY (rule 20): the same subject with no act still says *all done* — the act, not the count, changed the words.
    expect(words(subjectSentence(about, RECOVERY, counts({ jobs: 2, done: 2, lastDoneAt: at("2026-11-02T11:21:00.000Z") }), NOW))).toContain(", all done; ");
  });

  it("a retired step's line beneath its one word — the seat's address, the day, the reason, muted; the word never amber; in every view", () => {
    const retired = { ...step(7, { kind: "affirm", standing: "retired", attempts: 24, lastError: "stopped after 24 attempts: NodeUnreachable", act: retire }), about, actor: ops };
    const atSubject = jobRowView(retired, RECOVERY, { now: NOW });
    expect(atSubject.state).toEqual({ text: "retired", tone: "plain" });
    expect(atSubject.beneath).toEqual([
      { text: 'retired by ops@fiamora.demo on 7 Nov 2026 — "the settlement was abandoned"', tone: "muted" },
      { text: "after 24 attempts", tone: "muted" },
      { text: "stopped after 24 attempts: NodeUnreachable", tone: "plain" },
    ]);
    expect(jobRowView(retired, RECOVERY).beneath[0], "every job carries the act's line too").toEqual(atSubject.beneath[0]);
  });

  it("a retried step: its line ends *the new attempt is below* at level three — first to last, so it is — and nowhere else; the copy reads as any other step", () => {
    const retried = { ...step(8, { kind: "affirm", standing: "retried", attempts: 24, act: retry }), about, actor: ops };
    expect(lineText(jobRowView(retried, RECOVERY, { now: NOW }).beneath[0])).toBe('retried by ops@fiamora.demo on 7 Nov 2026 — "the node is back and the data is right" — the new attempt is below');
    expect(lineText(jobRowView(retried, RECOVERY).beneath[0]), "every job is newest first: the copy is not below").toBe('retried by ops@fiamora.demo on 7 Nov 2026 — "the node is back and the data is right"');
    expect(jobRowView(retried, RECOVERY).state).toEqual({ text: "retried", tone: "plain" });
    const copy = { ...step(9, { kind: "affirm", standing: "queued", attempts: 0, lastAttemptAt: null }), about };
    expect(jobRowView(copy, RECOVERY, { now: NOW }).beneath).toEqual([]);
    // The chain on a line: the retried step by its word, then its copy.
    expect(words(chainLine([step(8, { kind: "affirm", standing: "retried" }), step(9, { kind: "affirm", standing: "queued", attempts: 0 })]))).toBe("affirm retried · affirm queued");
  });

  it("a subject's State: the worst of its steps, retired and retried ranked with done — done beside a retired step reads done; a retired step alone, retired; never amber", () => {
    expect(subjectStateView([step(1), step(2, { standing: "retired", act: retire })]).state).toEqual({ text: "done", tone: "plain" });
    expect(subjectStateView([step(2, { standing: "retired", act: retire })]).state).toEqual({ text: "retired", tone: "plain" });
    expect(subjectStateView([step(2, { standing: "retried", act: retry }), step(3, { standing: "queued" })]).state).toEqual({ text: "queued", tone: "plain" });
  });

  it("the standing filters: ?state=retired and ?state=retried select every job, each a link with its count", () => {
    expect(jobsStateOf({ state: "retired" })).toMatchObject({ view: "jobs", standing: "retired" });
    expect(jobsStateOf({ state: "retried" })).toMatchObject({ view: "jobs", standing: "retried" });
    expect(jobsHref({ view: "jobs", standing: "retired" })).toBe("/console/jobs?view=jobs&state=retired");
    const acted: JobsHeadline = { counts: counts({ ...HIS.counts, stopped: 0, retired: 1, retried: 2 }), oldest: null };
    const read: ConsoleSubjects = { rows: [], total: 0, page: 1, pageSize: 25, operators: [HALFORD, RECOVERY], headline: acted, shown: acted.counts };
    const view = jobsView({ level: "subjects", read }, jobsStateOf({}), NOW);
    expect(view.states?.filter((link) => link.text === "retired" || link.text === "retried").map((link) => [link.text, link.count, link.href])).toEqual([
      ["retired", "1", "/console/jobs?view=jobs&state=retired"],
      ["retried", "2", "/console/jobs?view=jobs&state=retried"],
    ]);
  });

  it("the act page's facts line: the subject at its operator, the kind in words, when it stopped and after how many attempts, the error quoted — *never attempted* in the clause's place where none is recorded", () => {
    const named = { about: { kind: "settlement" as const, id: SETTLEMENT, assetName: "Walkthrough Ordinaries 5AFF1677" }, operator: RECOVERY };
    expect(jobFactsLine({ ...named, kind: "affirm", attempts: 24, lastAttemptAt: at("2026-11-07T09:58:00.000Z"), lastError: "stopped after 24 attempts: NodeUnreachable" })).toBe(
      'Walkthrough Ordinaries 5AFF1677 at Recovery — asset 36 · affirm · stopped on 7 Nov 2026, 09:58 UTC after 24 attempts — "stopped after 24 attempts: NodeUnreachable"',
    );
    // THE FOUNDER'S ROW (the order's §4): planted, never attempted, no error.
    expect(jobFactsLine({ ...named, kind: "affirm", attempts: 0, lastAttemptAt: null, lastError: null })).toBe("Walkthrough Ordinaries 5AFF1677 at Recovery — asset 36 · affirm · never attempted");
    expect(jobFactsLine({ about: { kind: "asset", id: "a", name: null }, operator: null, kind: "tokenize", attempts: 1, lastAttemptAt: at("2026-11-07T09:58:00.000Z"), lastError: null })).toBe(
      "asset a at an operator nobody holds · tokenise · stopped on 7 Nov 2026, 09:58 UTC after 1 attempt",
    );
  });

  it("the banners: the subject at its operator — *Job retried — …; the new attempt is queued.* and *Job retired — ….*", () => {
    const named = subjectAt({ kind: "settlement", id: SETTLEMENT, assetName: "Walkthrough Ordinaries 5AFF1677" }, RECOVERY);
    expect(jobRetriedBanner(named)).toBe("Job retried — Walkthrough Ordinaries 5AFF1677 at Recovery — asset 36; the new attempt is queued.");
    expect(jobRetiredBanner(named)).toBe("Job retired — Walkthrough Ordinaries 5AFF1677 at Recovery — asset 36.");
  });
});
