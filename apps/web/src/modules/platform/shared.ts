/**
 * WHAT `index.ts` AND `console.ts` BOTH ASK, ONCE (SPEC-0005 R1a; rule 9).
 * Internal to the module: nothing outside `platform` imports this file, and
 * `index.ts` is still the module's one public face (modules/README rule 1).
 */

/**
 * Subdomain-safe: lowercase alphanumerics and interior hyphens, 1–63 chars.
 * This slug is a public URL segment today (`/m/<slug>`, `/o/<slug>`) and a
 * candidate subdomain later, so it is validated against the stricter of the
 * two — a marketplace's and an operator's alike, validated, never parsed.
 */
export const SLUG_PATTERN = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;

/**
 * A REASON'S FLOOR (desk chore 10, stop 4; the founder's ruling 3.4; item 80):
 * at least ten characters after trimming, *to catch a slip of the keyboard,
 * not to judge* — the desk's three reasons and, since R1c, a platform seat's
 * grant and revoke and an operator invitation's withdrawal. `index.ts`
 * re-exports it; the forms carry it as `minLength`, a courtesy.
 */
export const REASON_FLOOR = 10;

/** A unique violation on the named constraint, wherever in the cause chain the driver put it. */
export function isUniqueViolation(error: unknown, constraint: string): boolean {
  for (let cause: unknown = error; cause instanceof Error; cause = cause.cause) {
    const candidate = cause as { code?: unknown; constraint?: unknown };
    if (candidate.code === "23505" && candidate.constraint === constraint) return true;
  }
  return false;
}
