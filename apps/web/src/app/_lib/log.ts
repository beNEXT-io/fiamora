import { logServerError } from "@/log";

/**
 * Server-action error logging — one narrowing, in one place.
 *
 * Every server action ends the same way: a typed error from a module becomes a
 * banner, and anything else is a driver error that becomes a generic failure
 * plus a log line. That log line is the dangerous part, and it was written out
 * by hand seven times across five files.
 *
 * WHAT THE NARROWING IS FOR. A Postgres driver error carries `detail`, which
 * embeds the offending values — harmless for a slug, not harmless the first
 * time this pattern is copied onto orders or KYC cases. `message` is excluded
 * for the same reason, and that one was found by review rather than by design:
 * drizzle wraps every query error in `DrizzleQueryError`, whose message is
 * `"Failed query: <sql>\nparams: <bound values>"`. Logging it put the bound
 * parameters straight back into the log the narrowing exists to keep them out
 * of.
 *
 * Fixing that meant editing five copies by hand, which is the whole argument
 * for this function (ADR-0009, and now CLAUDE.md workflow rule 9, *a fix applied by hand in more than two places*):
 * a safety fix
 * applied five times is one that gets missed the sixth. Widen the shape here
 * and every call site widens with it; widen it in one file and the other six
 * quietly keep leaking.
 *
 * `name`, `code` and `constraint` are diagnosis without disclosure — they say
 * which rule the database refused and never what was handed to it.
 *
 * The narrowing stays here; the REPORTING goes through `logServerError`, which
 * marks the line so `pnpm smoke` can see it. This function's output was the
 * exact line the old net missed — `[platform] createAsset failed { … }` carries
 * neither `⨯` nor `Error:`, so the app's most common error path was invisible to
 * the harness watching for errors (#82).
 */
export function logDriverError(module: string, operation: string, cause: unknown): void {
  const { name, code, constraint } = cause as Record<string, unknown>;
  logServerError(module, `${operation} failed`, { name, code, constraint });
}
