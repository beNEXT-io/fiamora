import type { IngestDisposition, IngestedForRefusal } from "@/modules/platform";
import { Banner, type BannerCode } from "./shared";

/**
 * INGESTED SETTLEMENTS AWAITING A VERDICT — SPEC-0004 R2, ruling 31.
 *
 * A stranger raised a settlement in one of our assets. We hold a mediator seat,
 * so it cannot execute without our affirmation, and the ruled posture is to
 * withhold it. This is where an operator sees that queue and acts on it.
 *
 * # There is only a refusal button, deliberately
 *
 * No approve path for external settlements is chartered in this slice, so the
 * screen offers none. That is the difference between a POSTURE and a filter: a
 * settlement between two of our own investors is still refused, and the screen
 * says so rather than offering an approval it has no authority to record.
 *
 * # Tenant-scoped, not per-asset
 *
 * The other panels hang off one asset because their facts do. These settlements
 * arrive from outside and are only ever tenant-scoped — they are grouped under
 * the asset they name, but the queue itself belongs to the venue.
 *
 * # It says what it knows and no more (C48a)
 *
 * "Awaiting a verdict" means no verdict row, not a chain state. The panel reads
 * only our database, so it never claims what the chain currently thinks.
 *
 * # BOTH TRUTHS, each shown as itself — ruling 31
 *
 * Clicking refuse does not empty this queue, and that is the architecture being
 * honest rather than a gap. The refusal is OURS to record; the signature is the
 * CHAIN'S to land; the row leaves only when the runner writes `verdict_id`, on
 * the chain's say-so, under ruling 25's gate.
 *
 * So a settlement whose refusal we have recorded is still listed — and says so.
 * THE MARK REPLACES THE FORM: the fact replaces the invitation, because an
 * operator offered the same button twice cannot tell whether the first press
 * worked. Nothing here is a new state; `refusalRecorded` is derived from a
 * verdict row that exists.
 */
/**
 * THE DISPOSITION IN THE OPERATOR'S WORDS — ruling 36.
 *
 * Mapped HERE rather than passed as a domain literal: the same discipline the
 * investor surface learned under ruling 31, one rank up. This is the operator's
 * screen, so the words may be specific — but they still say what happened and
 * what it means for them, never the column's value.
 */
/**
 * THE CHAIN'S FOUR STATES, in the operator's words — founder decision 1.
 *
 * Shown BESIDE the record's word, never instead of it. Our word and the chain's
 * state answer different questions, and the panel is the one surface where a
 * divergence between them has to be visible — the investor sees only ours
 * (C52), which is why this map lives here and nothing on `/m/[slug]/invest`
 * imports it.
 */
const CHAIN_STATUS_WORDS: Record<number, string> = {
  0: "chain: pending",
  1: "chain: executed",
  2: "chain: rejected",
  3: "chain: finalized",
};

const INGEST_WORDS: Record<IngestDisposition, string> = {
  recorded: "Legs read back — every party is one you hold.",
  unindexed: "A party is not indexed by the chain, and will not be. Recorded from what the chain published.",
  cleared: "Already closed on chain when it was read. Recorded from the harvest as history.",
};

export function IngestedSection({
  settlements,
  refuse,
  msg,
}: {
  settlements: readonly IngestedForRefusal[];
  refuse: (formData: FormData) => Promise<void>;
  msg: BannerCode | undefined;
}) {
  return (
    <section className="flex flex-col gap-3">
      <div>
        <h2 className="text-lg font-medium">Settlements raised by others</h2>
        <p className="text-sm text-neutral-600">
          Settlements in your assets that someone else raised. They cannot proceed without
          your mediator&rsquo;s affirmation.
        </p>
      </div>

      {msg ? <Banner code={msg} /> : null}

      {settlements.length === 0 ? (
        /* SAYS SO, rather than rendering nothing. An empty section that simply
           disappears is indistinguishable from a section that failed to load —
           on a surface whose purpose is to be believed, that difference
           matters. */
        <p className="text-sm text-neutral-600">
          None awaiting a verdict.
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {settlements.map(({ settlement: s, refusalRecorded }) => (
            <li
              key={s.id}
              className="flex flex-col gap-2 rounded border border-neutral-300 bg-neutral-50 p-3"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-mono text-xs break-all">
                  {/* ABSENT, NOT BLANK. A settlement the chain has not yet named
                      has no reference, and saying so beats an empty span that
                      reads as a rendering fault. */}
                  {s.settlementRef ?? "reference not yet recorded"}
                </span>
                <span className="text-xs text-neutral-600">
                  raised {s.createdAt.toISOString().slice(0, 16).replace("T", " ")}
                  {s.chainStatus !== null ? (
                    <>
                      {" · "}
                      <span className="font-mono">
                        {CHAIN_STATUS_WORDS[s.chainStatus] ?? `chain: ${s.chainStatus}`}
                      </span>
                      {/* A QUIET MARK, not a banner. `03` means the chain is
                          done with this settlement and has cleared its storage;
                          it changes nothing about our record and the operator
                          should be able to see that it changed nothing. */}
                      {s.chainStatus === 3 ? (
                        <span className="ml-1 text-neutral-500">· cleared</span>
                      ) : null}
                    </>
                  ) : null}
                </span>
              </div>

              {/* WHAT THE INGEST CONCLUDED, in words — ruling 36.
                  Before this, a settlement whose party the chain will never
                  index showed "not read back yet" for ever: the same sentence
                  for "we are still looking" and "there is nothing more to
                  find". They are opposite facts and an operator acts on them
                  differently, so they get different words. */}
              {s.ingestDisposition ? (
                <p className="text-xs text-neutral-600">
                  {INGEST_WORDS[s.ingestDisposition]}
                </p>
              ) : null}

              {s.legs.length === 0 ? (
                <p className="text-xs text-neutral-600">
                  {s.ingestDisposition
                    ? "No leg of this settlement opens under a seat you hold."
                    : "Its legs have not been read back yet, so who is on them is not known."}
                </p>
              ) : (
                <ul className="flex flex-col gap-1">
                  {s.legs.map((leg) => (
                    <li key={leg.legId} className="text-xs text-neutral-700">
                      <span className="font-mono">leg {leg.legId}</span>
                      {" · "}
                      <span className="font-mono">{leg.amount.toString()}</span> tokens
                      {" · from "}
                      {/* THE PLAIN WORD FOR EACH SIDE. A participation id is
                          shown where we have one and "not one of ours" where we
                          do not — never a raw key, which tells an operator
                          nothing they can act on. */}
                      {leg.senderParticipationId ? (
                        <span className="font-mono">{leg.senderParticipationId}</span>
                      ) : (
                        <span className="text-neutral-500">someone not on your books</span>
                      )}
                      {" to "}
                      {leg.receiverParticipationId ? (
                        <span className="font-mono">{leg.receiverParticipationId}</span>
                      ) : (
                        <span className="text-neutral-500">someone not on your books</span>
                      )}
                    </li>
                  ))}
                </ul>
              )}

              {refusalRecorded ? (
                /* THE FACT REPLACES THE INVITATION. Our half is done and the
                   chain's half is not, so the row says exactly that — and
                   offers no second button, because a button that does nothing
                   new reads as one that did nothing at all. */
                <p className="text-xs text-neutral-700">
                  Refusal recorded — awaiting the chain.
                </p>
              ) : (
              <form action={refuse} className="flex items-baseline gap-2">
                {/* EVERY VALUE FROM THE FORM, never closed over. A captured
                    render value BINDS the action, and Next then omits the
                    `$ACTION_ID_…` field that `pnpm smoke` selects forms by —
                    three occurrences in this repo already.

                    NAMED `refuseSettlementId`, not `settlementId`: a field name
                    is part of the PAGE's namespace, not just its form's, and a
                    generic name is how the tokenize field collided with the
                    offering select. */}
                <input type="hidden" name="refuseSettlementId" value={s.id} />
                <button
                  type="submit"
                  className="rounded border border-neutral-400 px-2 py-1 text-xs hover:bg-neutral-100"
                >
                  Refuse this settlement
                </button>
              </form>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
