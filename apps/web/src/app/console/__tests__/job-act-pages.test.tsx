/**
 * SPEC-0005 CHAIN CHORE 5 — A STOPPED JOB'S TWO ACTS, AS THE PAGES DRAW THEM (the order's stop 4; addendum 1, C, F,
 * F9, F10): the first row's *Retry it, or Retire it*, level three's stopped step's *Retry · Retire*, the two act pages
 * and their not-found, each act through its own form — a refusal said where it lands with the reason kept, the done
 * act's banner on the jobs page, a retired or retried step's line — for Sam, who holds a live platform seat, and for
 * Max, who holds none.
 *
 * `console-pages.test.tsx`' shape: the session, `next/navigation` (whose `redirect()` and `notFound()` throw) and
 * `next/headers` (a cookie jar — the draft lives there) are stood in for; the module and the database are the real
 * ones. These acts COMMIT, as a page makes them, so the file sweeps everything it made — acts, then jobs — and asserts
 * it left nothing behind.
 *
 * This file's own namespace (rule 27): ids `c5af0000-…`, slugs `cc5-act-pages-…`, addresses
 * `…@cc5-act-pages.invalid`; every job reference begins `c5af`.
 */
import type { Pool } from "pg";
import type { ReactElement, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ownerPool } from "@/db/__tests__/helpers";
import { NO_PLATFORM_SEAT } from "@/modules/platform";
import { CONSOLE_MESSAGES, JOB_ACT_WORDS } from "../_components/words";

/** The signed-in person, and the browser's cookies (the draft lives here). */
const who = vi.hoisted(() => ({ userId: null as string | null, email: "", jar: new Map<string, string>() }));

vi.mock("@/auth", () => ({
  getSession: async () =>
    who.userId === null
      ? null
      : { userId: who.userId, subject: "cc5-act-pages", email: who.email, issuer: "urn:fiamora:test", absoluteExpiry: 0, issuedAt: 0 },
}));

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  redirect: (to: string) => {
    throw new Error(`NEXT_REDIRECT ${to}`);
  },
}));

vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  // A JAR, console-pages' shape: an action's cookie is what the page it redirects to reads.
  cookies: async () => ({
    get: (name: string) => {
      const value = who.jar.get(name.replace(/^__Host-/, ""));
      return value === undefined || value === "" ? undefined : { name, value };
    },
    set: (name: string, value: string, options?: { maxAge?: number }) => {
      if (value === "" || options?.maxAge === 0) who.jar.delete(name.replace(/^__Host-/, ""));
      else who.jar.set(name.replace(/^__Host-/, ""), value);
    },
    delete: (name: string) => {
      who.jar.delete(name.replace(/^__Host-/, ""));
    },
  }),
}));

import ConsoleJobsPage from "../jobs/page";
import RetryJobPage from "../jobs/[jobId]/retry/page";
import RetireJobPage from "../jobs/[jobId]/retire/page";
import RetryJobNotFound from "../jobs/[jobId]/retry/not-found";
import RetireJobNotFound from "../jobs/[jobId]/retire/not-found";
import { retireStopped, retryStopped } from "../jobs/actions";

const id = (group: string, n: string) => `c5af0000-${group}-4000-8000-0000000000${n}`;
const TENANT = { one: id("0001", "01"), two: id("0001", "02") };
const NAME = { one: "CC5 Act Pages One Ltd", two: "CC5 Act Pages Two Ltd" };
const SLUG = { one: "cc5-act-pages-one", two: "cc5-act-pages-two" };
const PERSON = { sam: id("0002", "01"), max: id("0002", "02") };
const EMAIL = { sam: "sam@cc5-act-pages.invalid", max: "max@cc5-act-pages.invalid" } as const;
/** Operator one: ONE stopped affirm beside a done job — the first row's one-job form, and level three's stopped step. */
const SETTLEMENT = "c5af00b0-0000-4000-8000-000000000001";
/** Operator two: a tokenise never attempted; a stopped settle beside its done twin (addendum 1, C's decoy). */
const ASSET = "c5af00a0-0000-4000-8000-000000000001";
const TWIN_REF = "c5af00d0-0000-4000-8000-000000000001";
const JOB = {
  affirm: id("0003", "01"),
  done: id("0003", "02"),
  tokenize: id("0003", "03"),
  settle: id("0003", "04"),
  twin: id("0003", "05"),
};
const STOPPED_LINE = "stopped after 24 attempts: NodeUnreachable";
const REASON = "the node is back and the data is right";

let owner: Pool;
type Query = Record<string, string | string[] | undefined>;

async function sweep(): Promise<void> {
  const tenants = Object.values(TENANT);
  await owner.query(`delete from chain_job_acts where tenant_id = any($1::uuid[])`, [tenants]);
  await owner.query(`delete from chain_jobs where tenant_id = any($1::uuid[])`, [tenants]);
  await owner.query(`delete from platform_seats where user_id = any($1::uuid[])`, [Object.values(PERSON)]);
  await owner.query(`delete from users where id = any($1::uuid[])`, [Object.values(PERSON)]);
  await owner.query(`delete from tenants where id = any($1::uuid[])`, [tenants]);
}

/** A job planted as the worker leaves it: stopped by the cap where `failed`, done where `done`. */
async function plant(job: string, tenant: string, kind: string, ref: string, state: "failed" | "done", attempted: boolean) {
  await owner.query(
    `insert into chain_jobs (id, tenant_id, kind, domain_ref, state, attempts, last_attempt_at, next_attempt_at, last_error, created_at)
     values ($1, $2, $3, $4, $5, $6, $7, null, $8, '2026-11-07T08:00:00Z')`,
    [job, tenant, kind, ref, state, attempted ? 24 : 0, attempted ? "2026-11-07T09:58:00Z" : null, state === "failed" && attempted ? STOPPED_LINE : null],
  );
}

function as(person: keyof typeof PERSON | null): void {
  who.userId = person === null ? null : PERSON[person];
  who.email = person === null ? "" : EMAIL[person];
}

/** The page's markup, or the thrown `NEXT_…` it answered with. */
async function render(page: () => Promise<ReactNode>): Promise<string> {
  try {
    return renderToStaticMarkup((await page()) as ReactElement);
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    if (message.startsWith("NEXT_")) return message;
    throw cause;
  }
}

const jobs = (query: Query = {}) => render(() => ConsoleJobsPage({ searchParams: Promise.resolve(query) }));
const retryPage = (jobId: string, query: Query = {}) => render(() => RetryJobPage({ params: Promise.resolve({ jobId }), searchParams: Promise.resolve(query) }));
const retirePage = (jobId: string, query: Query = {}) => render(() => RetireJobPage({ params: Promise.resolve({ jobId }), searchParams: Promise.resolve(query) }));

/** Posts a form's fields as a browser would, and returns where the action sent it. */
async function post(action: (formData: FormData) => Promise<void>, fields: Record<string, string>): Promise<string> {
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) body.set(name, value);
  try {
    await action(body);
  } catch (cause) {
    const match = /^NEXT_REDIRECT (.+)$/.exec(cause instanceof Error ? cause.message : String(cause));
    if (match) return match[1] as string;
    throw cause;
  }
  throw new Error("the action returned instead of redirecting");
}

const words = (html: string) =>
  html
    .replace(/<[^>]+>/g, "\n")
    .replaceAll("&#x27;", "'")
    .replaceAll("&quot;", '"')
    .replaceAll("&amp;", "&")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
/** The page's text as one string, the markup's own breaks between elements kept as spaces. */
const text = (html: string) => words(html).join(" ");
const anchors = (html: string) =>
  [...html.matchAll(/<a\b[^>]*href="([^"]*)"[^>]*>([^<]*)<\/a>/g)].map((m): [string, string] => [(m[1] ?? "").replaceAll("&amp;", "&"), m[2] ?? ""]);
const textarea = (html: string) => /<textarea\b[^>]*>([^<]*)<\/textarea>/.exec(html)?.[1] ?? null;
const acts = async () => ((await owner.query(`select count(*)::int as n from chain_job_acts where tenant_id = any($1::uuid[])`, [Object.values(TENANT)])).rows[0] as { n: number }).n;

beforeAll(async () => {
  owner = ownerPool();
  await sweep();
  const { rows } = await owner.query(`select count(*)::int as n from chain_jobs where domain_ref like 'c5af%'`);
  expect(rows, "THE PARTITION (rule 27): no other file's reference begins c5af").toEqual([{ n: 0 }]);
  await owner.query(`insert into tenants (id, name, slug) values ($1, $2, $3), ($4, $5, $6)`, [TENANT.one, NAME.one, SLUG.one, TENANT.two, NAME.two, SLUG.two]);
  // SAM HAS A DISPLAY NAME — so the act's line naming his ADDRESS proves the address, never the name, is read (F10).
  await owner.query(`insert into users (id, email, display_name) values ($1, $2, 'Sam P.'), ($3, $4, null)`, [PERSON.sam, EMAIL.sam, PERSON.max, EMAIL.max]);
  await owner.query(`insert into platform_seats (user_id, note) values ($1, 'the chain chore 5 act pages test')`, [PERSON.sam]);
  await plant(JOB.affirm, TENANT.one, "affirm", `${SETTLEMENT}:issuer`, "failed", true);
  // The same settlement's other affirm, done — keyed as the settlement, as an affirm is (a `settle` keys on its order).
  await plant(JOB.done, TENANT.one, "affirm", `${SETTLEMENT}:mediator`, "done", true);
  await plant(JOB.tokenize, TENANT.two, "tokenize", ASSET, "failed", false);
  await plant(JOB.settle, TENANT.two, "settle", TWIN_REF, "failed", true);
  await plant(JOB.twin, TENANT.two, "settle", TWIN_REF, "done", true);
});

afterAll(async () => {
  try {
    await sweep();
    const { rows } = await owner.query(
      `select (select count(*) from tenants where slug like 'cc5-act-pages-%')::int as tenants,
              (select count(*) from users where email like '%@cc5-act-pages.invalid')::int as users,
              (select count(*) from chain_jobs where domain_ref like 'c5af%')::int as jobs,
              (select count(*) from chain_job_acts where tenant_id = any($1::uuid[]))::int as acts`,
      [Object.values(TENANT)],
    );
    expect(rows, "this file leaves nothing behind").toEqual([{ tenants: 0, users: 0, jobs: 0, acts: 0 }]);
  } finally {
    await owner.end();
  }
});

describe("chain chore 5 — a stopped job offers Retry and Retire, and the console takes either with a reason", () => {
  it("the first row, one stopped job: *… stopped on ⟨day⟩ — Retry it, or Retire it*, the two words links to its act pages (C-1); level three's stopped step ends *Retry · Retire*", async () => {
    as("sam");
    const page = await jobs({ operator: SLUG.one });
    expect(text(page)).toContain("an affirm on a settlement of CC5 Act Pages One Ltd, stopped on 7 Nov 2026 — Retry it, or Retire it");
    expect(anchors(page)).toEqual(expect.arrayContaining([[`/console/jobs/${JOB.affirm}/retry`, "Retry"], [`/console/jobs/${JOB.affirm}/retire`, "Retire"]]));
    const level3 = await jobs({ operator: SLUG.one, subject: SETTLEMENT });
    expect(text(level3)).toContain("on 7 Nov 2026, 09:58 UTC — the gateway has given up on it — Retry · Retire");
    // The sentence and the step both offer the acts — four links, two to each page, and none to any other job's.
    expect(anchors(level3).filter(([href]) => href.endsWith("/retry") || href.endsWith("/retire"))).toEqual([
      [`/console/jobs/${JOB.affirm}/retry`, "Retry"],
      [`/console/jobs/${JOB.affirm}/retire`, "Retire"],
      [`/console/jobs/${JOB.affirm}/retry`, "Retry"],
      [`/console/jobs/${JOB.affirm}/retire`, "Retire"],
    ]);
  });

  it("the act pages: the title; the facts line — the subject at its operator, the kind, when it stopped and after how many attempts, the error quoted — what the act does; the reason at the floor; the button; Cancel", async () => {
    as("sam");
    const retry = await retryPage(JOB.affirm);
    expect(words(retry)).toEqual(
      expect.arrayContaining([
        JOB_ACT_WORDS.retryPage.title,
        `settlement c5af00b0… at ${NAME.one} · affirm · stopped on 7 Nov 2026, 09:58 UTC after 24 attempts — "${STOPPED_LINE}"`,
        // R2a (stop 6): THE PARAGRAPH, its bold phrase and the rest after it.
        JOB_ACT_WORDS.retryPage.lead.strong,
        JOB_ACT_WORDS.retryPage.lead.rest.trim(),
        JOB_ACT_WORDS.reason,
        JOB_ACT_WORDS.retryPage.reasonHint,
        JOB_ACT_WORDS.retryPage.submit,
      ]),
    );
    expect(retry).toContain(`<input type="hidden" name="jobId" value="${JOB.affirm}"/>`);
    expect(retry).toMatch(/<textarea name="reason" required="" minLength="10" maxLength="400"/);
    expect(anchors(retry)).toContainEqual(["/console/jobs", JOB_ACT_WORDS.cancel]);
    const retire = await retirePage(JOB.tokenize);
    // THE FOUNDER'S ROW'S SHAPE (the order's §4): never attempted, no error — the clause in its place.
    expect(words(retire)).toEqual(
      expect.arrayContaining([
        JOB_ACT_WORDS.retirePage.title,
        `asset c5af00a0… at ${NAME.two} · tokenise · never attempted`,
        JOB_ACT_WORDS.retirePage.lead.strong,
        JOB_ACT_WORDS.retirePage.lead.rest.trim(),
        JOB_ACT_WORDS.retirePage.submit,
      ]),
    );
    // THE PHRASE BOLD (R2a, stop 6): drawn as the order writes it.
    expect(retire).toContain(`<strong class="font-semibold text-neutral-900">${JOB_ACT_WORDS.retirePage.lead.strong}</strong>`);
  });

  it("a job with no act to take: a done job's act page is the not-found — *This job is not stopped.* and the way back — and a person with no seat reads the console's one refusal", async () => {
    as("sam");
    expect(await retryPage(JOB.done)).toBe("NEXT_NOT_FOUND");
    expect(await retirePage("not-a-job")).toBe("NEXT_NOT_FOUND");
    const seated = await render(() => RetryJobNotFound());
    expect(words(seated)).toEqual([JOB_ACT_WORDS.notStopped, JOB_ACT_WORDS.backToJobs]);
    expect(anchors(seated)).toEqual([["/console/jobs", JOB_ACT_WORDS.backToJobs]]);
    as("max");
    expect(await retryPage(JOB.affirm)).toBe("NEXT_NOT_FOUND");
    expect(words(await render(() => RetireJobNotFound()))).toEqual([NO_PLATFORM_SEAT]);
  });

  it("Max, with no seat: a crafted post is sent to the jobs page bare and writes nothing; nobody signed in is sent to sign in", async () => {
    as("max");
    expect(await post(retireStopped, { jobId: JOB.affirm, reason: REASON })).toBe("/console/jobs");
    expect(await post(retryStopped, { jobId: JOB.affirm, reason: REASON })).toBe("/console/jobs");
    as(null);
    expect(await post(retryStopped, { jobId: JOB.affirm, reason: REASON })).toBe("/sign-in");
    expect(await acts()).toBe(0);
  });

  it("refused where it lands, the reason kept: nine characters — the act page with its sentence, the form holding what was typed; a fresh visit opens empty; retry beside a live twin — superseded, by name", async () => {
    as("sam");
    const short = "too short";
    expect(short).toHaveLength(9);
    const back = await post(retireStopped, { jobId: JOB.tokenize, reason: short });
    expect(back).toBe(`/console/jobs/${JOB.tokenize}/retire?msg=job_act_reason`);
    const refused = await retirePage(JOB.tokenize, { msg: "job_act_reason" });
    expect(words(refused)).toContain(CONSOLE_MESSAGES.job_act_reason);
    expect(textarea(refused), "the form holds what was typed").toBe(short);
    expect(textarea(await retirePage(JOB.tokenize)), "a fresh visit opens empty").toBe("");
    // The draft is its job's: another job's retire page, even with the same refusal, opens empty.
    expect(textarea(await retirePage(JOB.settle, { msg: "job_act_reason" }))).toBe("");
    expect(await post(retryStopped, { jobId: JOB.settle, reason: REASON })).toBe(`/console/jobs/${JOB.settle}/retry?msg=job_act_superseded`);
    expect(words(await retryPage(JOB.settle, { msg: "job_act_superseded" }))).toContain(CONSOLE_MESSAGES.job_act_superseded);
    expect(await acts()).toBe(0);
  });

  it("RETIRE: the jobs page with its banner naming the subject at its operator; the step *retired*, its line naming Sam's ADDRESS, the day and the reason; the act page gone to the not-found; the same post again — the jobs page's *not stopped*", async () => {
    as("sam");
    expect(await post(retireStopped, { jobId: JOB.tokenize, reason: REASON })).toBe(`/console/jobs?retired=${JOB.tokenize}`);
    const landed = await jobs({ retired: JOB.tokenize });
    expect(words(landed)).toContain(`Job retired — asset c5af00a0… at ${NAME.two}.`);
    const level3 = text(await jobs({ operator: SLUG.two, subject: ASSET }));
    expect(level3).toMatch(/tokenise retired retired by sam@cc5-act-pages\.invalid on \d+ \w{3} \d{4} — "the node is back and the data is right"/);
    expect(level3).not.toContain("Sam P.");
    expect(await retirePage(JOB.tokenize)).toBe("NEXT_NOT_FOUND");
    expect(await post(retireStopped, { jobId: JOB.tokenize, reason: REASON })).toBe("/console/jobs?msg=job_act_not_stopped");
    expect(words(await jobs({ msg: "job_act_not_stopped" }))).toContain(CONSOLE_MESSAGES.job_act_not_stopped);
    // A STRANGER'S ID IS SILENT: no banner names a job the act did not touch.
    expect(text(await jobs({ retired: JOB.done }))).not.toContain(JOB_ACT_WORDS.retiredBanner);
  });

  it("RETRY: the jobs page with its banner by the NEW job's id; level three — the old step *retried*, its line ending *the new attempt is below*, the new step queued and never attempted; the first row *nothing is waiting on anyone*", async () => {
    as("sam");
    const landed = await post(retryStopped, { jobId: JOB.affirm, reason: REASON });
    const match = /^\/console\/jobs\?retried=([0-9a-f-]{36})$/.exec(landed);
    expect(match, landed).not.toBeNull();
    const copy = match![1] as string;
    expect(copy).not.toBe(JOB.affirm);
    expect(words(await jobs({ retried: copy }))).toContain(`Job retried — settlement c5af00b0… at ${NAME.one}; the new attempt is queued.`);
    expect(text(await jobs({ retried: JOB.affirm })), "the source's id is no copy: silent").not.toContain(JOB_ACT_WORDS.retriedBanner);
    const level3 = text(await jobs({ operator: SLUG.one, subject: SETTLEMENT }));
    expect(level3).toContain(`Settlement c5af00b0… of ${NAME.one} — 3 jobs; 1 queued, 0 running, 0 failing; 1 done, 1 retried, the last on `);
    expect(level3).toMatch(/affirm retried retried by sam@cc5-act-pages\.invalid on \d+ \w{3} \d{4} — "the node is back and the data is right" — the new attempt is below/);
    expect(level3).toMatch(/affirm queued \d+ \w{3} \d{4} \d{2}:\d{2}:\d{2} UTC never attempted/);
    expect(text(await jobs({ operator: SLUG.one }))).toContain("nothing is waiting on anyone");
    const { rows } = await owner.query(`select kind, domain_ref, state, attempts from chain_jobs where id = $1`, [copy]);
    expect(rows).toEqual([{ kind: "affirm", domain_ref: `${SETTLEMENT}:issuer`, state: "queued", attempts: 0 }]);
  });
});
