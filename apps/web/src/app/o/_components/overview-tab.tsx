import { OnChainCard } from "./on-chain-card";
import { Card } from "./shared";
import { Table, type TableColumn } from "./table";
import { ASSET_WORDS, ISSUER_WORDS, SEAT_WORDS, type OnChainCardView } from "./words";

/** The Overview's Seats card (desk chore 6, §3.1), all finished words: a row per person — the person, the roles — and the link to the seats page. */
export interface SeatsCardView {
  rows: readonly { key: string; person: string; roles: string }[];
  link: { text: string; href: string };
}

/** The card's list: two columns no label names — a list of names, not a register — the first the drawing's 126 px, less the cell's 16 (A2). */
const SEATS_CARD: readonly TableColumn[] = [{ label: "", width: "110px" }, { label: "" }];

/** One line of *Rulesets in use*, and where it leads — the library's entry, for a holder of the operator; nowhere for a seat. */
export interface RulesetInUseView {
  text: string;
  href: string | null;
}

/**
 * THE OVERVIEW TAB (SPEC-0005 desk chore 4, §3) — open for anyone the page
 * admits. What the retired Issue tab read, and what the issuance page's asset
 * row did:
 *
 *   FIRST, A ROW OF TWO (desk chore 6, §3.1, §6.1): the SEATS CARD in the
 *   left cell — one row per person, the person muted and their roles, with
 *   *Manage seats* or *All seats* in its head to the seats page, *No seats
 *   yet.* where nobody holds one — and in the right cell THE ON CHAIN CARD
 *   (desk chore 7, §3.1), for everyone the page admits: on chain, four rows
 *   and the evidence one step away; not tokenised, one row and — for a holder
 *   of the operator — *Tokenize*, a link to the act's own page; in flight, the
 *   burst's own word, never a Tokenize mid-burst. The right cell is never
 *   empty (chore 6's addendum 1, A4, closed). The cells sit the drawing's 20
 *   px apart (`gap-5`), aligned to the row's top, each its own height
 *   (`items-start`): the drawing's two cards share a top and not a bottom.
 *   Supply, the burst and the service are professionals' facts, a seat's as
 *   the operator's (rule 12's line is the investor's); no form here writes.
 *
 *   THE ASSET'S DENOMINATION (addendum 3), for everyone the page admits,
 *   beneath the panel or the form: the currency every offering of it must be
 *   priced in — a fact the issuance page's asset row printed, re-homed.
 *
 *   *RULESETS IN USE* (the founder's ruling of 24 October), last: each
 *   version this asset's live offerings pin, its label and the offerings
 *   under it — a link to its entry in the library for a holder of the
 *   operator, the words alone for a seat, whom the library would refuse.
 *
 * Handed finished words and the act (rule 19): the translation is the page's.
 */
export function OverviewTab({
  onChain,
  denomination,
  rulesetsInUse,
  seats,
}: {
  /** The On chain card's aside, rows and link, finished on the server (rule 19). */
  onChain: OnChainCardView;
  /** `denominationLine` of the asset's own currency, finished on the server. */
  denomination: string;
  rulesetsInUse: readonly RulesetInUseView[];
  /** The Seats card's rows and link, finished on the server (rule 19). */
  seats: SeatsCardView;
}) {
  return (
    <section aria-label={ASSET_WORDS.tabs.overview} className="flex flex-col gap-3 text-sm">
      <div className="grid items-start gap-5 md:grid-cols-2">
        <Card
          title={SEAT_WORDS.seats}
          aside={
            // DRAWN DARK (desk chore 6, the reading's C): the card's aside is muted, the link is not.
            <a href={seats.link.href} className="text-neutral-900 underline underline-offset-4">
              {seats.link.text}
            </a>
          }
        >
          {seats.rows.length === 0 ? (
            <p className="text-neutral-600">{SEAT_WORDS.noSeats}</p>
          ) : (
            <Table cols={SEATS_CARD} rows={seats.rows.map((row) => ({ key: row.key, cells: [{ muted: row.person }, row.roles] }))} />
          )}
        </Card>
        <OnChainCard view={onChain} />
      </div>
      <p className="text-neutral-600">{denomination}</p>

      <div className="flex flex-col gap-1">
        <h2 className="font-semibold">{ISSUER_WORDS.rulesetsInUse}</h2>
        {rulesetsInUse.length === 0 ? (
          <p className="text-neutral-600">{ASSET_WORDS.noOfferings}</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {rulesetsInUse.map((line) => (
              <li key={line.text}>
                {line.href ? (
                  <a href={line.href} className="underline underline-offset-4">
                    {line.text}
                  </a>
                ) : (
                  line.text
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
