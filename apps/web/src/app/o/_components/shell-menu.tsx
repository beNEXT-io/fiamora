import { assetPath, assetsPrefix, entitiesPath, entityPath, invitationsPath, marketplacesPath, operatorPath, rulesetsPath } from "./operator-form";
import { ISSUER_WORDS, PROFILE_TICK, SHELL_WORDS } from "./words";

/**
 * One word of the side menu: the page it opens, what it says, the addresses
 * beneath it — on which it stays a link, marked as the way back — and how
 * deep in the tree it sits: an asset's word beneath its entity's is indented
 * (desk chore 4, §1).
 */
export interface MenuWord {
  href: string;
  text: string;
  beneath?: readonly string[];
  depth?: 0 | 1;
}

/** A group of the menu's words under its label; the first, *Desk*, has none. */
export interface MenuSection {
  label: string | null;
  words: readonly MenuWord[];
}

/** An asset the menu lists — a seat holder's, as the Desk's card names it, or one in the owner's tree. */
export interface MenuAsset {
  assetId: string;
  name: string;
}

/** An entity in the owner's tree: its page and its legal name. */
export interface MenuEntity {
  entityId: string;
  name: string;
}

/** An asset in the owner's tree, beneath the entity that issues it. */
export interface MenuTreeAsset extends MenuAsset {
  entityId: string;
}

/** What the menu is drawn from: the operator's tree for its owner or an admin; the assets their seats are on for everyone else. */
export type MenuStanding =
  | { holdsOperator: true; entities: readonly MenuEntity[]; assets: readonly MenuTreeAsset[] }
  | { holdsOperator: false; assets: readonly MenuAsset[] };

/**
 * THE MENU'S WORDS FOR A DESK (desk chore 3, §2; desk chore 4, §1): *Desk*
 * for everyone with standing, the count of what awaits them after it only
 * above zero (*Desk · 3*, the row's convention). Then, for the operator's
 * owner or an admin, the TREE: ISSUANCE lists *Legal entities*, each entity
 * with its assets beneath it, indented, then *Rulesets*; MARKETPLACES lists
 * *Marketplaces* and *Invitations*. In the lists' own order — by name, as
 * `listLegalEntities` and `listAssets` return them; an entity with no asset
 * lists nothing beneath it. For everyone else **Your assets**, one word per
 * asset they hold a seat on, in the cards' order (oldest first, the Desk's
 * convention), and nothing at all for a member who holds no seat.
 *
 * EVERY WORD KNOWS WHAT IS BENEATH IT, so `markOf` marks every ancestor by
 * the pathname alone: *Legal entities* is bold beneath an entity's page and
 * beneath every asset's; an entity beneath its own pages and its assets'; an
 * asset beneath its offerings and orders, which sit under its address (§2.5)
 * — a seat holder's asset word too. *Console* is never a word of the desk's
 * menu (R1a): a person who holds a platform seat finds it in the profile
 * block, and the console's own shell draws its own sections.
 */
export function shellMenu(slug: string, awaiting: number, standing: MenuStanding): MenuSection[] {
  const desk: MenuSection = {
    label: null,
    words: [{ href: `${operatorPath(slug)}/desk`, text: awaiting > 0 ? `${SHELL_WORDS.desk} · ${awaiting}` : SHELL_WORDS.desk }],
  };
  if (standing.holdsOperator) {
    const entities = entitiesPath(slug);
    const tree: MenuWord[] = [{ href: entities, text: ISSUER_WORDS.legalEntities, beneath: [`${entities}/`, assetsPrefix(slug)] }];
    for (const entity of standing.entities) {
      const page = entityPath(slug, entity.entityId);
      const owned = standing.assets.filter((asset) => asset.entityId === entity.entityId);
      tree.push({ href: page, text: entity.name, beneath: [`${page}/`, ...owned.map((asset) => assetPath(slug, asset.assetId))] });
      for (const asset of owned) {
        const at = assetPath(slug, asset.assetId);
        tree.push({ href: at, text: asset.name, beneath: [`${at}/`], depth: 1 });
      }
    }
    const rulesets = rulesetsPath(slug);
    tree.push({ href: rulesets, text: ISSUER_WORDS.rulesets, beneath: [`${rulesets}/`] });
    const marketplaces = marketplacesPath(slug);
    const invitations = invitationsPath(slug);
    return [
      desk,
      { label: SHELL_WORDS.issuanceSection, words: tree },
      {
        label: SHELL_WORDS.marketplacesSection,
        words: [
          { href: marketplaces, text: ISSUER_WORDS.marketplaces, beneath: [`${marketplaces}/`] },
          { href: invitations, text: ISSUER_WORDS.invitations, beneath: [`${invitations}/`] },
        ],
      },
    ];
  }
  if (standing.assets.length === 0) return [desk];
  return [
    desk,
    {
      label: SHELL_WORDS.yourAssets,
      words: standing.assets.map((asset) => {
        const at = assetPath(slug, asset.assetId);
        return { href: at, text: asset.name, beneath: [`${at}/`] };
      }),
    },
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
  /**
   * Whether the session holds a live platform seat (R1a, stop 5; ruling 3.2's combined case): the block then draws
   * *Console* above *Sign out*, a plain anchor to `/console`. The console's own shell passes false — it is there.
   */
  console: boolean;
}

/**
 * How a word is marked, from the pathname alone (§3): the page itself is
 * TEXT, `aria-current="page"`; an ancestor's word on a page beneath it stays
 * a LINK, `aria-current="true"`; anything else is a plain link. The two marks
 * LOOK different too (addendum 2): the page tinted and bold — where you are;
 * every ancestor bold only — the way back, not where you are.
 */
function markOf(word: MenuWord, current: string | null): "page" | "beneath" | null {
  if (current === null) return null;
  if (word.href === current) return "page";
  return word.beneath?.some((prefix) => current.startsWith(prefix)) ? "beneath" : null;
}

/** A word's row, by its depth: an asset's word beneath its entity's carries a left padding of its own; every other word none. */
const ROW = { 0: "block rounded px-2 py-1", 1: "block rounded py-1 pr-2 pl-6" } as const;
/** The page itself: tinted and bold. */
const CURRENT = "bg-neutral-200 font-semibold";
/** An ancestor's word beneath the page: bold, no tint — a link like the others, hover and all. */
const BENEATH = "font-semibold hover:bg-neutral-200";
/** Any other word: a plain link. */
const PLAIN = "hover:bg-neutral-200";

/**
 * THE SIDE MENU (desk chore 3, §1–§4), down the left of every page under the
 * slug: the profile block at the top, then *Desk*, then the sections.
 *
 * MARKED BY THE PATHNAME AND NOTHING ELSE. `current` is the request's
 * pathname as the middleware hands it over (a layout is given `params`
 * alone). An offering's and an order's pages sit under their asset's
 * address (desk chore 4, §2.5), so the pathname carries the asset and its
 * word is marked there — for a seat holder too — with no read the layout
 * does not have.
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
 * the closure trap to bind. One more row for a session holding a live
 * platform seat (R1a): *Console*, above *Sign out*, a plain anchor. The
 * operators' heading is drawn over a list and never over nothing — the
 * console's own block, for staff who stand in no operator, has none. No other
 * rows: *Profile & settings* and *Preferences* wait for their pages.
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
          {profile.operators.length > 0 ? (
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
          ) : null}
          {profile.console ? (
            <a href="/console" className="block underline underline-offset-4">
              {SHELL_WORDS.console}
            </a>
          ) : null}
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
              const row = ROW[word.depth ?? 0];
              return (
                <li key={word.href}>
                  {mark === "page" ? (
                    <span aria-current="page" className={`${row} ${CURRENT}`}>
                      {word.text}
                    </span>
                  ) : mark === "beneath" ? (
                    <a href={word.href} aria-current="true" className={`${row} ${BENEATH}`}>
                      {word.text}
                    </a>
                  ) : (
                    <a href={word.href} className={`${row} ${PLAIN}`}>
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
