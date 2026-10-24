import { SHELL_WORDS } from "./words";

/**
 * The chooser's header (SPEC-0005 C1b): whose desk, who is looking, and the
 * way out. The shell drew it around every page under the slug from W3 until
 * desk chore 3, whose side menu carries the same three in its profile block;
 * the chooser at `/o`, which sits outside the shell, keeps it.
 * The sign-out form posts to the route handler as that page's did: a plain
 * form naming a path,
 * not a server action, so there is nothing here for the closure trap to bind
 * and nothing for `assertActionsUnbound` to mistake for one.
 */
export function DeskHeader({ title, person }: { title: string; person: string | null }) {
  return (
    <header className="flex flex-wrap items-baseline justify-between gap-2">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {person ? <p className="text-sm text-neutral-600">{person}</p> : null}
      </div>
      <form action="/api/auth/sign-out" method="post">
        <button type="submit" className="rounded border border-neutral-300 p-2 text-sm">
          {SHELL_WORDS.signOut}
        </button>
      </form>
    </header>
  );
}
