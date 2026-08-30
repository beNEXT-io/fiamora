import type { IngestedSettlementView } from "@/modules/chain";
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
 * # It says what it knows and no more (C49)
 *
 * "Awaiting a verdict" means no verdict row, not a chain state. The panel reads
 * only our database, so it never claims what the chain currently thinks.
 */
export function IngestedSection({
  settlements,
  refuse,
  msg,
}: {
  settlements: readonly IngestedSettlementView[];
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
          {settlements.map((s) => (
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
                </span>
              </div>

              {s.legs.length === 0 ? (
                <p className="text-xs text-neutral-600">
                  Its legs have not been read back yet, so who is on them is not known.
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
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
