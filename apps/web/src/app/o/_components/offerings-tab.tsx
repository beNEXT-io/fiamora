import { Blocked, Card, actionClass, emptyClass } from "./shared";
import { Table, type TableRow } from "./table";
import { ASSET_WORDS, ISSUER_WORDS, TABLE_WORDS } from "./words";

/**
 * The Offerings table's columns (desk chore 5, §3.5; the order §0.9): the
 * order's widths in px — status, offering, marketplace, price, tokens,
 * ruleset — then the Mediator column taking the rest. The unlabelled last
 * column, a draft's *Publish*, the eighth the order's seven did not size,
 * takes no width of its own: empty on every row it shrinks to its padding, as
 * the drawing (which has no draft) shows no eighth column, and with a draft
 * it is as wide as its one word.
 */
const WIDTHS = ["60px", "220px", "100px", "60px", "60px", "110px", undefined, undefined] as const;
const COLUMNS = TABLE_WORDS.offerings.map((label, index) => ({ label, width: WIDTHS[index] }));

/**
 * THE OFFERINGS TAB (SPEC-0005 desk chore 4, §3; desk chore 5, §3.5) — the
 * owner's, an admin's or the issuer seat's. A card *Offerings*, and in its
 * head *New offering* for a holder of the operator where a marketplace exists
 * to make it on; then the TABLE, one row per offering of this asset, its
 * cells finished on the server (`offeringCells`): the stored word in a pill,
 * the name (a link to its page, for anything but a draft), the marketplace,
 * the price, the tokens, the pinned version and the mediator requirement
 * without its reason — summary first, the reason on the offering's page.
 *
 * THE TAB WRITES NOTHING (the charter's §2a rule 2): a draft's last cell is
 * *Publish*, a link to the form's own page, for a holder of the operator,
 * and empty for the issuer seat, which reads and does not write (W4's
 * question). Where a write cannot happen yet, the sentence beneath the table
 * says what comes first, with the way to it.
 */
export function OfferingsTab({
  rows,
  newOffering,
  compileFirst,
  marketplaceFirst,
}: {
  /** Each offering's row, `offeringCells`' — the words and the links finished on the server (rule 19). */
  rows: readonly TableRow[];
  /** *New offering*'s page — a holder's, where a marketplace exists to make it on. */
  newOffering: string | null;
  /** The compiler's page, where a draft waits and nothing is on the shelf to pin. */
  compileFirst: string | null;
  /** The marketplace's form page, where none exists yet. */
  marketplaceFirst: string | null;
}) {
  return (
    <Card
      title={ASSET_WORDS.tabs.offerings}
      aside={
        newOffering ? (
          <a href={newOffering} className={actionClass}>
            {ISSUER_WORDS.newOffering}
          </a>
        ) : null
      }
    >
      {rows.length > 0 ? <Table cols={COLUMNS} rows={rows} /> : <p className={emptyClass}>{TABLE_WORDS.noneYet}</p>}

      {compileFirst ? (
        <Blocked>
          {ISSUER_WORDS.compileFirst}{" "}
          <a href={compileFirst} className="underline underline-offset-4">
            {ISSUER_WORDS.compileRuleset}
          </a>
        </Blocked>
      ) : null}
      {marketplaceFirst ? (
        <Blocked>
          {ISSUER_WORDS.marketplaceFirst}{" "}
          <a href={marketplaceFirst} className="underline underline-offset-4">
            {ISSUER_WORDS.newMarketplace}
          </a>
        </Blocked>
      ) : null}
    </Card>
  );
}
