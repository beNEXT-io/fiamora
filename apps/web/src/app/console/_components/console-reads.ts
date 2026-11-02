import { cache } from "react";
import { ConsoleRefusal, resolveConsole } from "@/modules/platform";

/**
 * THE SEAT, ONCE PER REQUEST (SPEC-0005 R1a; addendum 1, L): the shell and the
 * page it wraps both ask it, and React's `cache` makes the second ask free —
 * the desk's `deskAt` shape. Null for a person with no live platform seat: the
 * shell then renders its page bare, and the page's own gate says the one
 * sentence through `console/not-found.tsx` (a layout's `notFound()` would be
 * caught by an ancestor's boundary, never its own segment's — W3's Q1).
 */
export const consoleAt = cache(async (userId: string) => {
  try {
    return await resolveConsole(userId);
  } catch (cause) {
    if (cause instanceof ConsoleRefusal) return null;
    throw cause;
  }
});
