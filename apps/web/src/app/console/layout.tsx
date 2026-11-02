import type { ReactNode } from "react";

/** THE CONSOLE'S SHELL (SPEC-0005 R1a) — R1a, COMMIT 0: the page bare. */
export default async function ConsoleShell({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
