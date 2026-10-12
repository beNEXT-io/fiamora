import { redirect } from "next/navigation";
import { getSession } from "@/auth";
import { landingFor } from "@/modules/platform";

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
 * send people where they were going: a session where its standing lands it —
 * its desk, the chooser, its venue — through the one function sign-in uses
 * (desk chore 1), and no session to sign in.
 *
 * IT DOES NOT RENEW, and no longer needs a sentence explaining which helper it
 * declined to call. Renewal moved to middleware, which is the only context that
 * sees an ordinary page view AND can write a cookie — this page is a Server
 * Component and could never have done it. The helper this paragraph used to
 * name had no caller anywhere and is gone.
 */
export default async function Home() {
  const session = await getSession();
  redirect(session ? await landingFor(session.userId) : "/sign-in");
}
