"use client";

import { useSearchParams } from "next/navigation";
import { useEffect } from "react";

/**
 * THE FLASH IS SHOWN ONCE — SPEC-0004 P41.
 *
 * Every issuance action ends in a redirect to its page with `?msg=…`, and
 * the code then sits in the URL: reload, and the banner re-shows; bookmark, and
 * "Offering is live." greets you every morning. One piece for every page of
 * the tree that answers with a banner (desk chore 4 moved it here from the
 * issuance page's components); `no-client-js.test.ts` names each one. A cookie flash would be the
 * classic fix, but the page is a Server Component and a render may not clear a
 * cookie — so the URL is cleaned from the one place that can touch it after the
 * banner has rendered: the browser.
 *
 * AN ENHANCEMENT, NOT A DEPENDENCY. The banner is server-rendered from the URL
 * and shows with scripting off exactly as before; without this component the
 * only difference is that the flash re-shows on reload, which is the behaviour
 * P41 retires. `no-client-js.test.ts` names this file with that no-JS story.
 *
 * WHY `useSearchParams` AND NOT A MOUNT EFFECT. Two consecutive flashes with the
 * same code — draft an offering, draft another — keep this component mounted
 * at the same position, so an effect keyed on mount would run once and leave
 * the second `?msg=` in place. Next syncs `useSearchParams` with
 * `history.replaceState`, so the dependency goes present → absent → present and
 * the effect fires for each flash.
 *
 * `replaceState`, never `pushState`: a second history entry would make Back
 * re-show the flash, which is the defect in a different coat. The current
 * `history.state` is passed through because Next keeps its router tree in it.
 */
export function ClearFlash() {
  const msg = useSearchParams().get("msg");

  useEffect(() => {
    if (msg === null) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("msg");
    window.history.replaceState(window.history.state, "", url);
  }, [msg]);

  return null;
}
