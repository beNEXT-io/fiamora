/**
 * How an issued invitation link is SHOWN, as distinct from how it is carried
 * (`invite-link-cookie.ts`) — SPEC-0004 P43.
 *
 * The link is a live credential. It used to be rendered in full into the
 * operator's issuance page, where it sat in every screenshot, every screen
 * left unlocked and every "view source". The page now shows a MASK — the
 * origin, the path, and the token's last six characters, enough to recognise
 * the link they copied — and hands the full link over only on request, through
 * the route `copy-invite-link.tsx` names.
 *
 * Pure functions of (link, origin), so the shape is unit-testable without a
 * request. The origin is the app's canonical one (`AUTH_URL`), passed in by the
 * caller rather than read here, so a test can pin the output byte for byte.
 */

/** The query key the token travels under, as `LINK_PATTERN` admits it. */
const TOKEN_KEY = "invite=";

/** Characters of the token a mask may reveal. Six of 43 base64url characters
 *  leaves the rest unguessable; a token too short for that reveals none. */
const REVEALED = 6;

/**
 * `https://…/m/<slug>/join?invite=……abc123` — recognisable, not usable.
 *
 * Tokens are 32 random bytes as base64url (43 characters), so six characters
 * are recognition, not disclosure. Anything short enough that six would be a
 * meaningful fraction shows only the ellipsis.
 */
export function maskIssuedInviteLink(link: string, origin: string): string {
  const at = link.indexOf(TOKEN_KEY);
  if (at === -1) return `${origin}${link}`;
  const token = link.slice(at + TOKEN_KEY.length);
  const tail = token.length > REVEALED * 2 ? token.slice(-REVEALED) : "";
  return `${origin}${link.slice(0, at + TOKEN_KEY.length)}……${tail}`;
}

/** The link an operator actually sends: absolute, on the app's own origin. */
export function absoluteIssuedInviteLink(link: string, origin: string): string {
  return new URL(link, origin).href;
}
