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
 * SLUGS THE ROUTES RESERVE (SPEC-0005 R1c, stop 8; the reading, F5): every
 * static segment that sits beside an operator's own — `/console/operators/new`
 * and `/console/operators/invite` beside `/console/operators/[slug]`, and
 * `/o/join`, `/o/seat-link` and `/o/invite-link` beside `/o/[slug]`. An
 * operator slugged `join` would have a desk nobody could reach. Sign-in's
 * provisioning once guaranteed none could be made (its six-hex suffix); since
 * R1a an operator's slug is typed, so the console refuses these by name,
 * `slug_reserved`. `reserved-slugs.test.ts` holds this list equal to the
 * static segments in the tree (rule 15).
 */
export const RESERVED_SLUGS: readonly string[] = ["invite", "invite-link", "join", "new", "seat-link"];

/**
 * A REASON'S FLOOR (desk chore 10, stop 4; the founder's ruling 3.4; item 80):
 * at least ten characters after trimming, *to catch a slip of the keyboard,
 * not to judge* — the desk's three reasons and, since R1c, a platform seat's
 * grant and revoke and an operator invitation's withdrawal. `index.ts`
 * re-exports it; the forms carry it as `minLength`, a courtesy.
 */
export const REASON_FLOOR = 10;

/**
 * A SEAT INVITATION RUNS SEVEN DAYS (SPEC-0005 W3, the brief) — and an
 * operator invitation the same: the founder's ruling 3 of 5 November, *as a
 * seat invitation does*, so one number for both (rule 9). The marketplace's
 * invitation runs fourteen, a different document.
 */
export const SEAT_INVITATION_TTL_DAYS = 7;

/** A unique violation on the named constraint, wherever in the cause chain the driver put it. */
export function isUniqueViolation(error: unknown, constraint: string): boolean {
  for (let cause: unknown = error; cause instanceof Error; cause = cause.cause) {
    const candidate = cause as { code?: unknown; constraint?: unknown };
    if (candidate.code === "23505" && candidate.constraint === constraint) return true;
  }
  return false;
}
