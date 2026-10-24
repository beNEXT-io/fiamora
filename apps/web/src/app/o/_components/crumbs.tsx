import { ASSET_WORDS } from "./words";

/** One step of a crumb trail: an ancestor of the page, and the way to it. */
export interface Crumb {
  text: string;
  href: string;
}

/**
 * THE CRUMB TRAIL (desk chore 1, §2; desk chore 3, §5 and addendum 1): the
 * page's ANCESTORS below its section in the side menu, every step a link,
 * joined by `›`. The page's own name is never a step: it appears once, as the
 * page's heading, beneath the trail. An empty trail — a page directly beneath
 * its section — draws nothing.
 *
 * PLAIN ANCHORS, as the menu uses: a full navigation, and nothing for a test
 * that renders the page as a function to stand in for.
 */
export function Crumbs({ trail }: { trail: readonly Crumb[] }) {
  if (trail.length === 0) return null;
  return (
    <nav aria-label="Breadcrumb" className="text-sm text-neutral-600">
      {trail.map((crumb, index) => (
        <span key={`${index}-${crumb.href}`}>
          {index > 0 ? ` ${ASSET_WORDS.crumb} ` : null}
          <a href={crumb.href} className="underline underline-offset-4">
            {crumb.text}
          </a>
        </span>
      ))}
    </nav>
  );
}
