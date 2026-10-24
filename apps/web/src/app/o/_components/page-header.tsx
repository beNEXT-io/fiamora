import type { ReactNode } from "react";
import { type Crumb, Crumbs } from "./crumbs";

/**
 * EVERY DESK PAGE'S HEAD, IN ONE ORDER (desk chore 3, §1 and §5): the crumb
 * if one draws; then a row with the page's one `h1` and, beside it, its
 * status as a word in a pill (the Desk's pill), the page's actions at the
 * row's right; then the facts beneath. It draws only what it is given — no
 * crumb for an empty trail (`Crumbs`: the ancestors, every step a link, never
 * the page's own name, which is the `h1`), no pill without a status, no facts
 * line without facts. One `h1` a page: the shell
 * draws none.
 */
export function PageHeader({
  crumb,
  title,
  status,
  actions,
  facts,
}: {
  crumb?: readonly Crumb[];
  title: string;
  status?: string;
  actions?: ReactNode;
  facts?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      {crumb ? <Crumbs trail={crumb} /> : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          {status ? <span className="rounded-full border border-neutral-300 px-2 py-1 text-xs">{status}</span> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2 text-sm">{actions}</div> : null}
      </div>
      {facts ? <p className="text-sm text-neutral-600">{facts}</p> : null}
    </div>
  );
}
