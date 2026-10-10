import { ASSET_WORDS } from "./words";

/** One step of a crumb trail: a link, or — the last, the page itself — plain text. */
export interface Crumb {
  text: string;
  href?: string;
}

/**
 * THE CRUMB TRAIL the operator's own pages draw under the desk's header (desk
 * chore 1, §2): *Desk › Issuance*, *Desk › Marketplaces*, *Desk › Issuance ›
 * the offering*, and for a seat-only issuer *Desk › the asset › the
 * offering*. The asset page's *Desk › asset* has the same shape and keeps its
 * own (C1c); the shell with crumbs on every page is W3's.
 *
 * PLAIN ANCHORS, as the chooser and the desk use: a full navigation, and
 * nothing for a test that renders the page as a function to stand in for. The
 * step that is the page itself is text, not a link to where the reader is.
 */
export function Crumbs({ trail }: { trail: readonly Crumb[] }) {
  return (
    <nav aria-label="Breadcrumb" className="text-sm text-neutral-600">
      {trail.map((crumb, index) => (
        <span key={`${index}-${crumb.text}`}>
          {index > 0 ? ` ${ASSET_WORDS.crumb} ` : null}
          {crumb.href ? (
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
