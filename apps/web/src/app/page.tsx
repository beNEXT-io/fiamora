import { redirect } from "next/navigation";
import { getSession } from "@/auth";

/**
 * The root is a signpost, not a page.
 *
 * It previously rendered a scaffold placeholder naming `docs/specs/`,
 * `docs/demo-script.md`, `CLAUDE.md` and `docs/adr/` — internal repository
 * paths, published to the open internet on the one route with no auth in front
 * of it. That is free reconnaissance: it tells a reader what the codebase is
 * called, how it is organised, and where the design decisions are written down.
 * None of it is secret, and none of it belonged on a public URL either.
 *
 * A marketing site is a later and separate thing. In this domain the PUBLIC
 * faces are the marketplaces at `/m/<slug>` — each issuer's own branded surface
 * — and offerings are never anonymously viewable at all (ADR-0013: showing
 * deals to anonymous visitors is a financial promotion under s21 FSMA). So the
 * root has nothing of its own to say yet, and the honest thing for it to do is
 * send people where they were going.
 *
 * `getSession` rather than `getSessionAndRenew`: this is a redirect, not
 * activity worth extending a session for, and renewing on an unauthenticated
 * bounce would write a cookie on a route that never renders anything.
 */
export default async function Home() {
  const session = await getSession();
  redirect(session ? "/signed-in" : "/sign-in");
}
