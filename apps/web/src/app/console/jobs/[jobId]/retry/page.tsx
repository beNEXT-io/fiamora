import type { Metadata } from "next";
import type { ReactNode } from "react";
import { JobActPage } from "../../../_components/job-act-page";

/**
 * RETRY A STOPPED JOB (SPEC-0005 chain chore 5, stop 4 (a); the founder's ruling 5.2 (a)): the act page, drawn by
 * `JobActPage` — the gateway runs the job again from the start as a new row, with a fresh count of attempts.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function RetryJobPage({
  params,
  searchParams,
}: {
  params: Promise<{ jobId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<ReactNode> {
  return JobActPage({ act: "retry", params, searchParams });
}
