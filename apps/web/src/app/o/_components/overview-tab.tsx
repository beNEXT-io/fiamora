import { OnChainCard } from "./on-chain-card";
import { Card } from "./shared";
import { Table, type TableColumn } from "./table";
import { TermsCard } from "./terms-card";
import { Toned } from "./toned";
import { ASSET_WORDS, SEAT_WORDS, type OnChainCardView, type TermsCardView } from "./words";

/**
 * The Overview's Seats card (desk chore 6, §3.1), all finished words: a row per person — the person, the roles — and
 * the link to the seats page; since W4 (ruling 6.4; addendum 1, G) the asset's duties policy, its word, in the aside
 * before the link, for everyone who reads the card — it concerns every seat holder.
 */
export interface SeatsCardView {
  rows: readonly { key: string; person: string; roles: string }[];
  link: { text: string; href: string };
  /** *duties: permit with warning* — finished on the server. */
  duties: string;
  /** The overlap, one line per person, beneath the rows — none where nobody holds the issuer and mediator seats (§3.3). */
  warning: readonly string[];
}

/** The card's list: two columns no label names — a list of names, not a register — the first the drawing's 126 px, less the cell's 16 (A2). */
const SEATS_CARD: readonly TableColumn[] = [{ label: "", width: "110px" }, { label: "" }];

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
 *   BENEATH THE ROW, THE TERMS CARD (desk chore 7, §3.3, §6.9), for everyone
 *   the page admits: *denominated in*, *rules* — each version this asset's
 *   live offerings pin, a link to the library for a holder of the operator
 *   and words for a seat — and *units*. The denomination line and *Rulesets
 *   in use* that sat here retired into it. The drawing's 20 px beneath the
 *   row (`gap-5`), the row's own gap.
 *
 * Handed finished words and links (rule 19): the translation is the page's.
 */
export function OverviewTab({
  onChain,
  terms,
  seats,
}: {
  /** The On chain card's aside, rows and link, finished on the server (rule 19). */
  onChain: OnChainCardView;
  /** The Terms card's three rows, finished on the server. */
  terms: TermsCardView;
  /** The Seats card's rows and link, finished on the server (rule 19). */
  seats: SeatsCardView;
}) {
  return (
    <section aria-label={ASSET_WORDS.tabs.overview} className="flex flex-col gap-5 text-sm">
      <div className="grid items-start gap-5 md:grid-cols-2">
        <Card
          title={SEAT_WORDS.seats}
          aside={
            // THE POLICY'S WORD, MUTED, THEN THE LINK DRAWN DARK (W4, addendum 1, G; desk chore 6, the reading's C).
            <>
              <span>{seats.duties}</span> ·{" "}
              <a href={seats.link.href} className="text-neutral-900 underline underline-offset-4">
                {seats.link.text}
              </a>
            </>
          }
        >
          {seats.rows.length === 0 ? (
            <p className="text-neutral-600">{SEAT_WORDS.noSeats}</p>
          ) : (
            <Table cols={SEATS_CARD} rows={seats.rows.map((row) => ({ key: row.key, cells: [{ muted: row.person }, row.roles] }))} />
          )}
          {/* W4 (§3.3): THE OVERLAP, ONE LINE, on the page a person lands on — amber, never modal. */}
          {seats.warning.map((line) => (
            <p key={line}>
              <Toned line={{ text: line, tone: "amber" }} />
            </p>
          ))}
        </Card>
        <OnChainCard view={onChain} />
      </div>
      <TermsCard view={terms} />
    </section>
  );
}
