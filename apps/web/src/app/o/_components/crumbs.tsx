import { ASSET_WORDS } from "./words";

/** One step of a crumb trail: a link, or — the last, the page itself — plain text. */
export interface Crumb {
  text: string;
  href?: string;
}

/**
 * THE CRUMB TRAIL (desk chore 1, §2; desk chore 3, §5). A crumb begins below
 * the page's section in the side menu and appears only where a level sits
 * between the section and the page — so the callers pass the whole trail
 * below their section and this decides, by one rule (rule 9): a trail draws
 * NOTHING unless a link stands before its last step; otherwise every step
 * before the last is a link where it has one, and the last — the page itself
 * — is text, whatever it was handed, never a link to where the reader is.
 *
 * PLAIN ANCHORS, as the menu uses: a full navigation, and nothing for a test
 * that renders the page as a function to stand in for.
 */
export function Crumbs({ trail }: { trail: readonly Crumb[] }) {
  const last = trail.length - 1;
  if (!trail.slice(0, Math.max(last, 0)).some((crumb) => crumb.href)) return null;
  return (
    <nav aria-label="Breadcrumb" className="text-sm text-neutral-600">
      {trail.map((crumb, index) => (
        <span key={`${index}-${crumb.text}`}>
          {index > 0 ? ` ${ASSET_WORDS.crumb} ` : null}
          {index < last && crumb.href ? (
            <a href={crumb.href} className="underline underline-offset-4">
              {crumb.text}
            </a>
          ) : (
            <span className="font-semibold text-neutral-900">{crumb.text}</span>
          )}
        </span>
      ))}
    </nav>
  );
}
