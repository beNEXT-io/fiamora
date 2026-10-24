import { issuanceAt, marketplacesAt } from "./operator-form";
import { ISSUER_WORDS, PROFILE_TICK, SHELL_WORDS } from "./words";

/**
 * One word of the side menu: the page it opens, what it says, and — for a
 * section's word — the addresses beneath it, on which it stays a link marked
 * as the way back.
 */
export interface MenuWord {
  href: string;
  text: string;
  beneath?: readonly string[];
}

/** A group of the menu's words under its label; the first, *Desk*, has none. */
export interface MenuSection {
  label: string | null;
  words: readonly MenuWord[];
}

/** An asset a seat holder's menu lists: what the Desk's card says it is. */
export interface MenuAsset {
  assetId: string;
  name: string;
}

/**
 * THE MENU'S WORDS FOR A DESK (desk chore 3, §2; W3's row before it): *Desk*
 * for everyone with standing, the count of what awaits them after it only
 * above zero (*Desk · 3*, the row's convention); then, for the operator's owner
 * or an admin — who alone are admitted to those two pages — **Issuance** and
 * **Marketplaces**, each a section of one word; otherwise **Your assets**, one
 * word per asset they hold a seat on, in the cards' order (oldest first, the
 * Desk's convention), and nothing at all for a member who holds no seat. No
 * *Console* until R1 builds it; the entity › asset tree under Issuance and
 * *Invitations* are desk chore 4's.
 */
export function shellMenu(slug: string, holdsOperator: boolean, awaiting: number, assets: readonly MenuAsset[]): MenuSection[] {
  const at = `/o/${encodeURIComponent(slug)}`;
  const desk: MenuSection = {
    label: null,
    words: [{ href: `${at}/desk`, text: awaiting > 0 ? `${SHELL_WORDS.desk} · ${awaiting}` : SHELL_WORDS.desk }],
  };
  if (holdsOperator) {
    return [
      desk,
      {
        label: SHELL_WORDS.issuanceSection,
        // AN ASSET, AN OFFERING, AN ORDER sit beneath Issuance for the owner or an admin (§3).
        words: [{ href: issuanceAt(slug), text: ISSUER_WORDS.issuance, beneath: [`${at}/assets/`, `${at}/offerings/`, `${at}/orders/`] }],
      },
      { label: SHELL_WORDS.marketplacesSection, words: [{ href: marketplacesAt(slug), text: ISSUER_WORDS.marketplaces }] },
    ];
  }
  if (assets.length === 0) return [desk];
  return [
    desk,
    { label: SHELL_WORDS.yourAssets, words: assets.map((asset) => ({ href: `${at}/assets/${asset.assetId}`, text: asset.name })) },
  ];
}

/** One operator in the profile block's list: its name, its desk, the chooser's line for it, and whether it is this one. */
export interface ProfileOperator {
  name: string;
  href: string;
  line: string;
  current: boolean;
}

/** What the profile block says, every word finished on the server (rule 19). */
export interface Profile {
  /** This operator's name, small above the person. */
  operator: string;
  /** The person's display name, or null for none. */
  name: string | null;
  email: string;
  /** Their role here, as `profileRole` writes it. */
  role: string;
  /** Every operator they stand in, oldest first (`listStanding`). */
  operators: readonly ProfileOperator[];
}

/**
 * How a word is marked, from the pathname alone (§3): the page itself is
 * TEXT, `aria-current="page"`; a section's word on a page beneath it stays a
 * LINK, `aria-current="true"`; anything else is a plain link. The two marks
 * LOOK different too (addendum 2): the page tinted and bold — where you are;
 * the section's word bold only — the way back, not where you are.
 */
function markOf(word: MenuWord, current: string | null): "page" | "beneath" | null {
  if (current === null) return null;
  if (word.href === current) return "page";
  return word.beneath?.some((prefix) => current.startsWith(prefix)) ? "beneath" : null;
}

const ROW = "block rounded px-2 py-1";
/** The page itself: tinted and bold. */
const CURRENT = `${ROW} bg-neutral-200 font-semibold`;
/** A section's word beneath the page: bold, no tint — a link like the others, hover and all. */
const BENEATH = `${ROW} font-semibold hover:bg-neutral-200`;

/**
 * THE SIDE MENU (desk chore 3, §1–§4), down the left of every page under the
 * slug: the profile block at the top, then *Desk*, then the sections.
 *
 * MARKED BY THE PATHNAME AND NOTHING ELSE. `current` is the request's
 * pathname as the middleware hands it over (a layout is given `params`
 * alone). A seat holder's offering or order marks nothing — the layout knows
 * no offering's asset, and the page's crumb carries it.
 *
 * EVERY WORD A PLAIN ANCHOR — a full navigation, so the layout runs again and
 * the count and the marking are never stale (a `next/link` hop would skip a
 * layout whose segment did not change; W3's order §2).
 *
 * THE PROFILE BLOCK IS A NATIVE `<details>` — no client JavaScript on a desk
 * page: the browser opens and closes it. Its panel FLOATS (addendum 2): the
 * `<details>` is the anchor and the panel is laid over the menu beneath the
 * summary, so nothing in the menu moves when it opens. It closes by the click
 * that opened it or by the next navigation; closing on a click elsewhere would
 * need a script, which a desk page does not carry. Inside, who the person is, their role
 * here, the operators they stand in — this one text with a tick, every other
 * a plain anchor to its Desk, the switch a navigation — and *Sign out*: a
 * plain form naming the route, not a server action, so there is nothing for
 * the closure trap to bind. No other rows: *Profile & settings* and
 * *Preferences* wait for their pages.
 */
export function ShellMenu({ sections, current, profile }: { sections: readonly MenuSection[]; current: string | null; profile: Profile }) {
  return (
    <nav aria-label="Menu" className="flex w-60 shrink-0 flex-col gap-4 bg-neutral-100 p-4 text-sm">
      <details className="relative">
        <summary aria-label={SHELL_WORDS.profile} className="flex cursor-pointer list-none items-center justify-between gap-2 rounded px-2 py-1 hover:bg-neutral-200">
          <span className="min-w-0">
            <span className="block truncate text-xs text-neutral-600">{profile.operator}</span>
            <span className="block truncate font-semibold">{profile.name ?? profile.email}</span>
          </span>
          <svg aria-hidden="true" viewBox="0 0 16 16" className="h-4 w-4 shrink-0 text-neutral-600">
            <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" />
          </svg>
        </summary>
        <div className="absolute left-0 top-full z-10 mt-1 flex w-64 flex-col gap-3 rounded border border-neutral-300 bg-white p-3 shadow-lg">
          <div>
            {profile.name ? <p className="font-semibold">{profile.name}</p> : null}
            <p className="text-neutral-600">{profile.email}</p>
            <p className="text-xs text-neutral-600">{profile.role}</p>
          </div>
          <div className="flex flex-col gap-1">
            <p className="text-xs uppercase tracking-wide text-neutral-600">{SHELL_WORDS.operator}</p>
            <ul className="flex flex-col gap-1">
              {profile.operators.map((operator) => (
                <li key={operator.href}>
                  {operator.current ? (
                    <span aria-current="true" className="block font-semibold">
                      {`${operator.name} ${PROFILE_TICK}`}
                    </span>
                  ) : (
                    <a href={operator.href} className="block underline underline-offset-4">
                      {operator.name}
                    </a>
                  )}
                  <span className="block text-xs text-neutral-600">{operator.line}</span>
                </li>
              ))}
            </ul>
          </div>
          <form action="/api/auth/sign-out" method="post">
            <button type="submit" className="rounded border border-neutral-300 px-2 py-1">
              {SHELL_WORDS.signOut}
            </button>
          </form>
        </div>
      </details>

      {sections.map((section) => (
        <div key={section.label ?? "desk"} className="flex flex-col gap-1">
          {section.label ? <p className="px-2 text-xs uppercase tracking-wide text-neutral-600">{section.label}</p> : null}
          <ul className="flex flex-col gap-1">
            {section.words.map((word) => {
              const mark = markOf(word, current);
              return (
                <li key={word.href}>
                  {mark === "page" ? (
                    <span aria-current="page" className={CURRENT}>
                      {word.text}
                    </span>
                  ) : mark === "beneath" ? (
                    <a href={word.href} aria-current="true" className={BENEATH}>
                      {word.text}
                    </a>
                  ) : (
                    <a href={word.href} className={`${ROW} hover:bg-neutral-200`}>
                      {word.text}
                    </a>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
