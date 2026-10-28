/**
 * THE PAGE'S SOURCE AS THE PAGE MEANS IT: the markup, plus the RSC payload
 * decoded and re-joined — and the investor sweep that reads it (rule 30).
 *
 * Moved out of smoke.mjs verbatim (PR 9b, F8): smoke.mjs exports nothing and
 * runs top-level, so no sweep inside it could be driven by a unit test, and
 * the one sweep that mattered — the investor page's negative sweep, the guard
 * rule 30 was written about — was still searching the RAW HTML while the
 * reassembly sat unused beside it. A domain word that straddled a Flight
 * chunk cut was invisible to it. Now the sweep is one function over the
 * reassembled source, proven on a payload cut in the middle of the word.
 */
import { assert } from "./_harness.mjs";

/*
 * NEXT'S DEV SERVER PUBLISHES THE REQUEST'S COOKIE JAR — measured 2026-09-08 on
 * Next 15.5 under `next dev`, fetching the issuance page (at its legacy address,
 * retired in desk chore 1) with a session. The
 * page source carried this row (value elided here, 397 characters in the run):
 *
 *   6b:[\"fiamora_session\",{\"name\":\"fiamora_session\",\"value\":\"eyJhbGciOi…\"}]
 *
 * It is React Flight's DEBUG INFO for the `cookies()` promise the page awaited —
 * it sits beside `webpack-internal:///(rsc)/…` owner-stack frames, which only a
 * dev build emits — and it carries every request cookie's name and value, ours
 * included; a crafted `fiamora_invite_link` appeared the same way on a page
 * that rendered no box for it. Two negative sweeps (P43: no invitation token in
 * the source; P44: no session value in the source) would fail in dev on that
 * row alone, for a reason that is Next's and not the app's.
 *
 * So in dev mode, and ONLY in dev mode, those sweeps look at the page with
 * exactly those rows removed. The carve-out is the row's own shape — a cookie's
 * name twice, then its value — so a value rendered into markup or serialised
 * as a prop is NOT inside it and still fails. Under `--start` nothing is
 * removed and the sweeps make the production claim about the whole source.
 * (`--start` cannot currently serve a page at all — the stub identity provider
 * refuses to construct in production — which is recorded in commit 22's report
 * rather than papered over here.) A guard-the-guard check at the first use in
 * smoke.mjs asserts the row is still there to be carved out; the day it is
 * not, the carve-out is retired rather than widened.
 *
 * MATCHED AGAINST THE PAYLOAD REASSEMBLED, not the raw HTML — see `pageSource`.
 * The row example above is the decoded form; in the HTML it sits inside a JSON
 * string literal, split across script tags wherever the stream flushed.
 */
export const DEV_COOKIE_ROW = /"([A-Za-z_][\w-]*)",\{"name":"\1","value":"[^"\\]*"\}/g;

/**
 * THE PAGE'S SOURCE AS THE PAGE MEANS IT: the markup, plus the RSC payload
 * decoded and re-joined.
 *
 * Next streams the Flight payload into the HTML as a run of
 * `<script>self.__next_f.push([1,"…"])</script>` tags, cut wherever the stream
 * happened to flush. A value — or Next's cookie-jar row — that straddles a cut
 * is not a contiguous string in the raw HTML, so a search over the raw HTML is
 * right only when the cut falls somewhere harmless. With identical code the
 * guard-the-guard passed twice and failed twice; that was the cut moving. So the
 * chunks are decoded (each argument is a JSON array; `[1, text]` is a text
 * chunk, `[3, base64]` bytes that did not decode alone) and re-joined, the
 * dev carve-out runs on the joined payload, and the sweeps read markup plus
 * payload. A token split across two chunks is found; a cookie row split across
 * two chunks is carved. Neither was true before.
 *
 * `mode` is the smoke's: `"dev"` carves the cookie rows, `"start"` removes
 * nothing.
 */
export function pageSource(html, mode) {
  const flight = flightOf(html);
  return `${markupOf(html)}\n${mode === "dev" ? flight.replace(DEV_COOKIE_ROW, "") : flight}`;
}

/** The Flight payload, re-joined from every chunk the page inlined. */
export function flightOf(html) {
  const parts = [];
  for (const [, body] of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)) {
    if (!body.includes("__next_f")) continue;
    for (const literal of pushArgumentsOf(body)) {
      const [kind, payload] = JSON.parse(literal);
      if (kind === 1) parts.push(Buffer.from(payload, "utf8"));
      else if (kind === 3) parts.push(Buffer.from(payload, "base64"));
    }
  }
  return Buffer.concat(parts).toString("utf8");
}

/**
 * Each `.push(<json array>)` argument in a script body. Found by scanning
 * brackets OUTSIDE strings: the array carries arbitrary page text, so there is
 * no delimiter a regex could safely stop at.
 */
export function pushArgumentsOf(body) {
  const out = [];
  let at = 0;
  for (;;) {
    const start = body.indexOf(".push([", at);
    if (start === -1) return out;
    let i = start + ".push(".length;
    let depth = 0;
    let inString = false;
    for (; i < body.length; i += 1) {
      const ch = body[i];
      if (inString) {
        if (ch === "\\") i += 1;
        else if (ch === '"') inString = false;
      } else if (ch === '"') inString = true;
      else if (ch === "[") depth += 1;
      else if (ch === "]") {
        depth -= 1;
        if (depth === 0) break;
      }
    }
    out.push(body.slice(start + ".push(".length, i + 1));
    at = i + 1;
  }
}

/** The HTML with the Flight script tags removed — what a reader sees, plus
 *  every other script the page carries. */
export function markupOf(html) {
  return html.replace(/<script(?:\s[^>]*)?>[\s\S]*?<\/script>/g, (tag) =>
    tag.includes("__next_f") ? "" : tag,
  );
}

/**
 * THE CASES THE DESK'S LIST DRAWS — R-30 (gate chore 3, §0.3): every case the
 * markup links, once each, in the order drawn. Not the source: under `next
 * dev` the payload carries the previous request's params as debug data, so the
 * decided case's id sat in the Desk's source while no case was listed (desk
 * chore 6's read, 27 October). The parse is the smoke's own, run on the
 * markup alone.
 *
 * EITHER SPELLING (desk chore 8a): the Desk's rows link a case's own page,
 * `/cases/<id>`; the retired `?case=<id>` is read too, so a Desk that drew the
 * old link by mistake still lists its case — the parse broader than the page
 * it reads, and the smoke's "no longer listed" true of every spelling.
 */
export function casesListedOf(html) {
  return [...new Set([...markupOf(html).matchAll(/(?:\/cases\/|case=)([0-9a-f-]{36})/g)].map((match) => match[1]))];
}

/**
 * THE INVESTOR SWEEP (P39, C52; rule 30): every way the operator's vocabulary
 * could reach the investor's page, searched over the page as the page means
 * it — markup plus the payload re-joined — and returned as a list of leaks,
 * empty when the surface is clean.
 *
 *  - the operator's chain words and the cleared mark, as substrings: nothing
 *    on an investor's page has any business containing "chain: pending";
 *  - the raw settlement states, as WORDS, case-sensitive: "Settled" is the
 *    investor's word for `settled` and stays allowed, while a lowercase
 *    `settled` in the source is the column's value showing through;
 *  - the planted state, as a SUBSTRING: `reverted_at` and `revertedAt` are
 *    what a raw row or a view would carry, and `\b` cannot see either — so
 *    the state the smoke planted is swept twice, on purpose;
 *  - the operator's evidence words, lowercased.
 *
 * A page with no Flight payload is refused: the sweep would be reading markup
 * alone, and a sweep over nothing agrees with everything.
 */
export function investorVocabularyLeaks(html, { chainWords, stateWords, evidenceWords, plantedState, mode }) {
  assert(flightOf(html).length > 0, "no Flight payload was found on the page — the sweep would be reading markup alone");
  assert(stateWords.includes(plantedState), "the planted state is not one the chain module names");
  const source = pageSource(html, mode);
  const leaks = [];
  for (const word of [...chainWords, "· cleared", "cleared"]) {
    if (source.includes(word)) leaks.push({ kind: "operator's chain word", word });
  }
  for (const state of stateWords) {
    if (new RegExp(`\\b${state}\\b`).test(source)) leaks.push({ kind: "raw settlement state", word: state });
  }
  if (source.includes(plantedState)) leaks.push({ kind: "planted state (substring)", word: plantedState });
  for (const word of evidenceWords) {
    if (source.toLowerCase().includes(word)) leaks.push({ kind: "operator evidence", word });
  }
  return leaks;
}
