import type { ReactNode } from "react";
import { Card } from "./shared";
import { Table, type TableColumn } from "./table";
import { Toned } from "./toned";
import { HOLDERS_WORDS, type HiddenField, type HoldersTabView } from "./words";

/**
 * THE COLUMNS' WIDTHS (desk chore 9, the order §0.5; rule 8): each its widest
 * content, measured (WebKit, Tailwind's sans stack, cells at 14 px tabular
 * figures, heads at 12 px semibold with the sorted one's arrow beside it), the
 * `<col>` adding the cell's 16 px — Held 69 (`1,000,000`, 68.7); Of issued 72
 * (its head and arrow, 71.9, past `100.0%`'s 51.5); Since 86 (`24 Dec 2026`,
 * 85.1); Last settled 87 (its head and arrow, 86.9); Settlements 89 (its head
 * and arrow, 88.5). The Holder column takes the rest: a name over its key.
 */
const WIDTHS = [undefined, "69px", "72px", "86px", "87px", "89px"] as const;

const LINK = "text-neutral-900 underline underline-offset-4";
const FIELD = "rounded border border-neutral-300 px-2 py-1";
const BUTTON = "rounded border border-neutral-300 px-2 py-1";

/** A form's hidden inputs: the other control's value, the tab and the sort — what a GET form keeps of the view it leaves. */
function hidden(fields: readonly HiddenField[]): ReactNode {
  return fields.map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />);
}

/**
 * THE HOLDERS TAB (SPEC-0005 desk chore 9, the order §0.5; addendum 1, H; the
 * brief §2.C): one card titled *Holders*, its aside the block — or, where the
 * block is refused, the Audit's sentence in the Audit's tone. Beneath its
 * head ONE ROW OF READING CONTROLS, native and script-free: two `GET` forms to
 * the page itself — the search, *as at block* — each carrying the other's
 * value and the sort as hidden inputs, so a search keeps the block and a block
 * keeps the search; and *Download CSV* at the right where there is a register
 * to file. These are reading controls on a reading tab, not acts — nothing is
 * written — so rule 2 does not move them to a page of their own. Then the
 * register as a table (rule 8), every header a link that sorts by it, each
 * holder over its key's short form, the full key the cell's title (ruling
 * 9.2) — or, in its place, the one sentence; the totals line; the cut, with
 * *earlier* and *later* as links, where the view is cut.
 */
export function HoldersTab({ view }: { view: HoldersTabView }): ReactNode {
  if (view.kind === "sentence") {
    return (
      <Card title={HOLDERS_WORDS.title}>
        <p className="text-neutral-600">{view.text}</p>
      </Card>
    );
  }
  const { controls, table } = view;
  const columns: readonly TableColumn[] | null =
    table !== null && "heads" in table ? table.heads.map((head, i) => ({ label: head, width: WIDTHS[i] })) : null;
  return (
    <Card title={HOLDERS_WORDS.title} aside={<Toned line={view.aside} />}>
      <div className="flex flex-wrap items-center gap-4">
        <form method="get" className="flex items-center gap-2">
          {hidden(controls.search.hidden)}
          <input
            type="search"
            name="q"
            defaultValue={controls.search.q}
            placeholder={HOLDERS_WORDS.searchPlaceholder}
            aria-label={HOLDERS_WORDS.searchPlaceholder}
            className={FIELD}
          />
          <button type="submit" className={BUTTON}>
            {HOLDERS_WORDS.search}
          </button>
        </form>
        <form method="get" className="flex items-center gap-2">
          {hidden(controls.block.hidden)}
          <label className="flex items-center gap-2">
            <span className="text-neutral-600">{HOLDERS_WORDS.asAtBlock}</span>
            <input type="text" inputMode="numeric" name="block" defaultValue={controls.block.value} className={`${FIELD} w-32 tabular-nums`} />
          </label>
          <button type="submit" className={BUTTON}>
            {HOLDERS_WORDS.read}
          </button>
        </form>
        {controls.csvHref ? (
          <a href={controls.csvHref} className={`ml-auto ${LINK}`}>
            {HOLDERS_WORDS.download}
          </a>
        ) : null}
      </div>
      {table === null ? null : "empty" in table ? (
        <p className="text-neutral-600">{table.empty}</p>
      ) : (
        <Table
          cols={columns ?? []}
          rows={table.rows.map((row) => ({
            key: row.key,
            cells: [
              <span key="holder" title={row.fullKey} className="flex flex-col">
                <span>{row.name}</span>
                <span className="text-neutral-600">{row.shortKey}</span>
              </span>,
              row.held,
              row.ofIssued,
              row.since,
              row.lastSettled,
              row.settlements,
            ],
          }))}
        />
      )}
      {view.totals !== null ? <p>{view.totals}</p> : null}
      {view.cut !== null ? (
        <p className="flex gap-3 text-neutral-600">
          <span>{view.cut.line}</span>
          {view.cut.earlier ? (
            <a href={view.cut.earlier} className={LINK}>
              {HOLDERS_WORDS.earlier}
            </a>
          ) : null}
          {view.cut.later ? (
            <a href={view.cut.later} className={LINK}>
              {HOLDERS_WORDS.later}
            </a>
          ) : null}
        </p>
      ) : null}
    </Card>
  );
}
