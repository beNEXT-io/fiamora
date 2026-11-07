import type { Metadata } from "next";
import type { ReactNode } from "react";
import { JobActPage } from "../../../_components/job-act-page";

/**
 * RETIRE A STOPPED JOB (SPEC-0005 chain chore 5, stop 4 (a); the founder's ruling 5.3 (a)): the act page, drawn by
 * `JobActPage` — the job set aside for good; it reads *retired*, never amber, and counts among the done.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function RetireJobPage({
  params,
  searchParams,
}: {
  params: Promise<{ jobId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<ReactNode> {
  return JobActPage({ act: "retire", params, searchParams });
}
