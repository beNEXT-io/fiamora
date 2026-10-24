import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SRC, code } from "@/test/source-scan";
import {
  absoluteIssuedInviteLink,
  maskIssuedInviteLink,
} from "@/app/_lib/invite-link-display";
import { INVITE_LINK_ROUTE } from "@/app/o/_components/copy-invite-link";

/**
 * P43 — THE INVITE LINK IS NOT A BARE SECRET ON THE PAGE.
 *
 * The rendered half is `pnpm smoke`'s: it fetches the real page with the real
 * cookie and asserts the token is absent from the source and the mask present.
 * What this holds is the shape underneath — the mask function, the route the
 * copy control points at, and that the control is built to be handed nothing.
 */
const ORIGIN = "https://venue.example";
// 43 base64url characters, the shape of an issued token — and deliberately
// LOW-ENTROPY, so the secret scanner that guards every commit (iron rule 6) does
// not mistake a fixture for a credential. A random-looking 43-character string
// assigned to a name containing "token" is exactly what it exists to refuse.
const TOKEN = `${"a".repeat(37)}abc123`;
const LINK = `/m/acme-market/join?invite=${TOKEN}`;

describe("the issued invitation link's display (P43)", () => {
  it("masks the token down to its last six characters, on the app's origin", () => {
    const masked = maskIssuedInviteLink(LINK, ORIGIN);
    // Spelled out, not computed from the token: an expectation built with the
    // same slice the implementation uses would agree with it forever.
    expect(masked).toBe(`${ORIGIN}/m/acme-market/join?invite=……abc123`);
    expect(masked).not.toContain(TOKEN);
  });

  it("reveals nothing of a token too short for six characters to be safe", () => {
    const masked = maskIssuedInviteLink("/m/acme-market/join?invite=abcdefgh", ORIGIN);
    expect(masked).toBe(`${ORIGIN}/m/acme-market/join?invite=……`);
  });

  it("resolves the stored relative link to an absolute one on the same origin", () => {
    expect(absoluteIssuedInviteLink(LINK, ORIGIN)).toBe(`${ORIGIN}${LINK}`);
  });

  /**
   * ASKED OF THE FILESYSTEM (rule 15). The copy control names a path; a route
   * handler answers it only if a `route.ts` sits at that path under `app/`.
   * A renamed folder would leave the control fetching a 404 while the page
   * looked fine.
   */
  it("points the copy control at a route handler that exists and answers GET", () => {
    const routeFile = path.join(SRC, "app", ...INVITE_LINK_ROUTE.split("/").filter(Boolean), "route.ts");
    expect(existsSync(routeFile), `no route handler at ${routeFile}`).toBe(true);
    const source = code(readFileSync(routeFile, "utf8"));
    expect(source).toMatch(/export async function GET\b/);
    // And it answers from the cookie, refusing the two ways it can: no session,
    // no held link.
    expect(source).toContain("readIssuedInviteLink");
    expect(source).toMatch(/status:\s*401/);
    expect(source).toMatch(/status:\s*404/);
  });

  /**
   * BUILT TO BE HANDED NOTHING. A client component's props are serialised into
   * the RSC payload (rule 19), so the only copy control that cannot leak the
   * link is one with no props at all. Asserted on the source: a `props`
   * parameter appearing here is the leak's front door being fitted.
   */
  it("gives the copy control no props to leak through", () => {
    const source = code(readFileSync(path.join(SRC, "app", "o", "_components", "copy-invite-link.tsx"), "utf8"));
    expect(source).toMatch(/export function CopyInviteLink\(\)/);
    // And the box that renders it passes it nothing: the element is bare
    // (desk chore 4 moved the box out of the issuance page's section into
    // `IssuedInviteLink`, which the Invitations page draws).
    const box = code(readFileSync(path.join(SRC, "app", "o", "_components", "issued-invite-link.tsx"), "utf8"));
    expect(box).toMatch(/<CopyInviteLink\s*\/>/);
    // THE BOX NEVER HOLDS THE LINK. Under `next dev` React Flight publishes a
    // Server Component's props into the page source (measured — the
    // `issuedLink` prop appeared in the old section's debug row), so the page
    // masks at the root and the box is handed the mask alone. An `issuedLink`
    // identifier reappearing here is that prop coming back.
    expect(box, "the box must be handed the mask, never the link").not.toMatch(/\bissuedLink\b/);
    expect(box).toMatch(/export function IssuedInviteLink\(\{ mask \}: \{ mask: string \}\)/);
  });
});
