import type { ReactNode } from "react";
import { headers } from "next/headers";
import { PATHNAME_HEADER } from "@/app/_lib/pathname-header";
import { getSession } from "@/auth";
import { displayNameOf } from "@/modules/platform";
import { standingAt } from "@/app/o/_components/offering-desk";
import { type MenuSection, ShellMenu } from "@/app/o/_components/shell-menu";
import { standingLine } from "@/app/o/_components/words";
import { consoleAt } from "./_components/console-reads";
import { CONSOLE_PATHS, CONSOLE_WORDS } from "./_components/words";

/**
 * THE CONSOLE'S SHELL (SPEC-0005 R1a, stop 5; addendum 1, G, L): the desk's
 * side menu reused — the profile block at the top, then the console's one
 * section, *Console* › *Home*, *Operators*, *Jobs* (R1b) — and the page beside it in the
 * working pane, at the shell's one width.
 *
 * THE PROFILE BLOCK: *The platform* above the person, *platform seat* as the
 * role, the operators they stand in as on a desk (each a link to its Desk, none
 * ticked — the console is no operator's), and *Sign out*. No operators heading
 * over nothing: staff who stand in no operator see none.
 *
 * IT NEVER REFUSES (W3's Q1; `o/[slug]/layout.tsx`): a `notFound()` thrown in a
 * layout is caught by an ancestor's boundary, never its own segment's, so with
 * no session or no live platform seat it renders its page BARE, and the page's
 * own gate answers — `console/not-found.tsx`, the one sentence.
 *
 * NOTHING OF AN OPERATOR'S: no desk word, no tree. The console reads an
 * operator, it never enters one (the charter's P-4).
 */
export default async function ConsoleShell({ children }: { children: ReactNode }) {
  const session = await getSession();
  if (!session) return <>{children}</>;
  const seat = await consoleAt(session.userId);
  if (!seat) return <>{children}</>;

  const [displayName, requested, standing] = await Promise.all([displayNameOf(session.userId), headers(), standingAt(session.userId)]);
  const sections: MenuSection[] = [
    {
      label: CONSOLE_WORDS.section,
      words: [
        { href: CONSOLE_PATHS.home, text: CONSOLE_WORDS.home },
        { href: CONSOLE_PATHS.operators, text: CONSOLE_WORDS.operators, beneath: [`${CONSOLE_PATHS.operators}/`] },
        // R1b (stop 6): the jobs page, every operator's — the queue card's *see the jobs* lands here too.
        { href: CONSOLE_PATHS.jobs, text: CONSOLE_WORDS.jobs },
        // R1c (stop 2): what the platform holds, per operator.
        { href: CONSOLE_PATHS.custody, text: CONSOLE_WORDS.custody },
        // R1c (stop 3): the platform seats, their grant and revoke pages beneath.
        { href: CONSOLE_PATHS.seats, text: CONSOLE_WORDS.seats, beneath: [`${CONSOLE_PATHS.seats}/`] },
        // R1c (stop 4): the operator invitations, their withdraw pages beneath.
        { href: CONSOLE_PATHS.invitations, text: CONSOLE_WORDS.invitations, beneath: [`${CONSOLE_PATHS.invitations}/`] },
      ],
    },
  ];
  const profile = {
    operator: CONSOLE_WORDS.platform,
    name: displayName,
    email: session.email,
    role: CONSOLE_WORDS.role,
    operators: standing.operators.map((operator) => ({
      name: operator.name,
      href: `/o/${encodeURIComponent(operator.slug)}/desk`,
      line: standingLine(operator),
      current: false,
    })),
    // The console's own block: it is there, so no row to it.
    console: false,
  };

  return (
    <div className="flex min-h-screen">
      <ShellMenu sections={sections} current={requested.get(PATHNAME_HEADER)} profile={profile} />
      <div className="min-w-0 max-w-5xl flex-1 p-8">{children}</div>
    </div>
  );
}
