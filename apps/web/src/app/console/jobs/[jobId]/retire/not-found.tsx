import type { ReactNode } from "react";
import { JobActNotFound } from "../../../_components/job-act-page";

/** A RETIRE PAGE WITH NO ACT TO TAKE (chain chore 5, stop 4 (a)): `JobActNotFound`'s words. */
export default async function RetireJobNotFound(): Promise<ReactNode> {
  return JobActNotFound();
}
