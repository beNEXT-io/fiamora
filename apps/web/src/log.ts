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

/**
 * Reports a DECISION the system made. Deliberately unmarked.
 *
 * THE OTHER VOICE, and the reason this function exists rather than a comment
 * asking people not to use the one above.
 *
 * `logServerError` marks a line the app did not expect to print, and `pnpm
 * smoke` FAILS A RUN on that marker. A typed domain refusal is the opposite of
 * unexpected: an offering whose currency does not match its asset's
 * denomination is a rule working, and the system has an answer for it. Stamping
 * it with the alarm says a bug occurred where a policy was enforced — and the
 * cost is not only cosmetic, because it makes the net's own signal ambiguous.
 * A net that fires on correct behaviour is a net people learn to discount.
 *
 * SPEC-0004 C27 states the discipline the chain seam enforces by type: a
 * refusal says *we decided*, a fault says *we could not decide*. This module is
 * where SPEC-0003's older, untyped vocabulary gets the same two voices — the
 * marker is the whole difference, so the choice of function IS the
 * classification.
 *
 * It still LOGS. Nothing about a refusal is secret from the operator, and
 * diagnosis is exactly why the typed error carried its fields in the first
 * place; what changes is that the line no longer claims to be a fault.
 */
export function logRefusal(module: string, decision: string, detail?: unknown): void {
  // No sentinel. That absence is the entire content of this function, so it is
  // asserted at runtime rather than left to review — see
  // `src/app/__tests__/error-vocabulary.test.ts`.
  const line = `[${module}] ${decision}`;
  if (detail === undefined) console.info(line);
  else console.info(line, detail);
}
