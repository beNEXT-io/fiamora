import config from "./server-error.json";

/**
 * THE ONE PLACE THIS APPLICATION REPORTS A SERVER-SIDE ERROR.
 *
 * `pnpm smoke` watches the server's output for errors, because a page can return
 * 200 while its render throws: React catches the failure, serves what it has,
 * and writes the error to the console where no status code and no HTML
 * assertion can see it.
 *
 * The net used to recognise those lines by substring luck — `⨯`,
 * `unhandledRejection`, one remembered React message, and a bare `Error:`. That
 * is a guess about how errors happen to be spelled, and it was wrong in both
 * directions at once:
 *
 *   MISSED — `logDriverError` prints `[platform] createAsset failed { name,
 *   code, constraint }`. No `⨯`, no `Error:`. The app's most common error path
 *   was invisible to the net built to watch it (#82).
 *
 *   MATCHED — a webpack cache warning, tagged `<w>`, reading `Restoring failed
 *   … Error: incorrect header check`. Cosmetic, not ours, and it reddened a
 *   whole run (#82 again).
 *
 * So the net stops guessing and the application declares instead: every error
 * this app reports goes through `logServerError`, which stamps a sentinel the
 * harness matches exactly. DERIVED, NOT CHECKED — and the direction matters. A
 * line without the sentinel is ignored because it carries no marker, not
 * because someone wrote it onto an exclusion list. Warnings, framework chatter
 * and cache noise need no entry anywhere; they are simply not ours.
 *
 * WHY THE SENTINEL LIVES IN JSON. The harness is a separate `.mjs` process that
 * cannot import TypeScript, so a literal spelled here and re-spelled there would
 * be two copies of one fact — and two copies agree with each other forever, which
 * is the mirror shape iron rule 15 forbids. Both sides read
 * `server-error.json`; there is one string, in one file. Change it and the net
 * changes with it, or nothing changes at all.
 *
 * WHY HERE AND NOT `app/_lib`. `src/auth` reports errors too and imports nothing
 * from `src/app` — a layering property worth keeping, and importing the logger
 * upward would have quietly spent it.
 */
export const SERVER_ERROR_SENTINEL = config.sentinel;

/**
 * Reports a server-side error, marked so the harness can see it.
 *
 * `detail` is passed to `console.error` exactly as given, because the call sites
 * have already decided what is safe to say: a driver error is narrowed to
 * name/code/constraint, an auth failure to the error's *name*, a currency
 * mismatch to three identifiers. This function adds a marker and takes nothing
 * away — narrowing belongs where the error's shape is known.
 */
export function logServerError(module: string, operation: string, detail?: unknown): void {
  const line = `${SERVER_ERROR_SENTINEL} [${module}] ${operation}`;
  // Not `console.error(line, detail ?? "")`: that appends an empty argument and
  // every no-detail line gains a trailing space it did not have before.
  if (detail === undefined) console.error(line);
  else console.error(line, detail);
}
