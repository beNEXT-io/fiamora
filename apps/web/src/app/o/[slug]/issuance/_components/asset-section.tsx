import { redirect } from "next/navigation";
import { logDriverError } from "@/app/_lib/log";
import { getSession } from "@/auth";
import { currencyLabel } from "@/modules/ledger";
import {
  AssetNameTaken,
  AssetSupplyAboveCeilingError,
  type AssetSummary,
  InvalidRequestError,
  type LegalEntitySummary,
  UnknownLegalEntityError,
  createAsset,
  listAssets,
} from "@/modules/platform";
import { ChainSeam, isRefusal, type ChainPanelView } from "@/modules/chain";
import { ChainPanel } from "../../../_components/chain-panel";
import {
  Banner,
  type BannerCode,
  Blocked,
  Section,
  bannerFor,
  choiceOf,
  emptyClass,
  isStorableTokenCount,
  inputClass,
  labelClass,
  submitClass,
} from "../../../_components/shared";
import { issuanceAt, issuanceRefused, operatorFrom } from "../../../_components/operator-form";

/**
 * The chain's side of one asset row.
 *
 * THREE STATES, and the middle one is the reason this is not a boolean: not
 * tokenized, in flight, or on chain. A burst takes four extrinsics and about a
 * minute, so "in flight" is a state an operator will actually see — and a UI
 * that only knew "yes/no" would show nothing at all for the whole minute and
 * look broken.
 *
 * The words are the ones C25 names: the UI "renders whatever reconciliation
 * state the watcher has written and says so honestly".
 */
function ChainColumn({
  assetId,
  supply,
  chain,
  tokenize,
  slug,
}: {
  assetId: string;
  supply: bigint;
  chain: { code: string; onChainAssetId: number | null; burstState: string } | undefined;
  tokenize: (formData: FormData) => Promise<void>;
  /** The operator, for the form's hidden field — the action reads it back from the form (desk chore 1). */
  slug: string;
}) {
  if (chain?.onChainAssetId != null) {
    return (
      <span className="w-full font-mono text-xs text-neutral-600">
        {`on chain — asset ${chain.onChainAssetId}, code ${chain.code}`}
      </span>
    );
  }

  if (chain) {
    // In flight. The burst state is the watcher's own word for where it got to,
    // shown rather than translated — an operator reading a log alongside this
    // screen should see the same term in both.
    return (
      <span className="w-full text-xs text-neutral-600">
        {`tokenizing — ${chain.burstState}`}
      </span>
    );
  }

  return (
    <form action={tokenize} className="flex w-full items-baseline gap-2">
      <input type="hidden" name="slug" value={slug} />
      {/* EVERY VALUE FROM THE FORM, never closed over. A captured render value
          BINDS the action and Next then omits the `$ACTION_ID_…` field that
          `pnpm smoke` selects forms by — three occurrences in this repo.

          NAMED `tokenizeAssetId`, NOT `assetId`, and the smoke test is why: the
          offering form on the same page has a `<select name="assetId">`, and a
          second element sharing that name made the harness's lookup ambiguous —
          it found one and reported the other's options. A field name is part of
          a page's namespace, not just its form's. */}
      <input type="hidden" name="tokenizeAssetId" value={assetId} />
      {/* THE WHOLE SUPPLY, SHOWN AND NOT TYPED — ruling 21.
          
          This was an editable text input defaulted to the declared supply, and
          the founder's #119 gate induced exactly what that permits: 1,000,000
          declared, 1,000 minted. The panel called it a DISAGREEMENT, correctly,
          but the deeper defect is downstream — offerings allocate from the
          DOMAIN number, so a partial mint creates offering capacity that cannot
          settle (affirmation is bounded by balance). In a one-number model a
          partial tokenization is not a tranche; it is a contradiction.

          So there is nothing left to mistype. The number is still shown, and
          the button is still a deliberate act, because tokenizing is
          irreversible — but the value is a FACT OF THE ASSET, derived in the
          action from the row it already holds, exactly as `legalEntityId` is.
          C9 is intact: the job still carries the supply in its params; only the
          value's source changed. */}
      <span className="text-xs text-neutral-500">Tokenize</span>
      <span
        className="font-mono text-xs text-neutral-900"
        data-testid={`tokenize-supply-${assetId}`}
      >
        {supply.toLocaleString("en-GB")}
      </span>
      <span className="text-xs text-neutral-500">tokens</span>
      <button type="submit" className="rounded bg-neutral-900 px-3 py-1 text-xs text-white">
        Tokenize
      </button>
    </form>
  );
}

/**
 * What `createAsset` applies when the form names no currency, stated here so
 * the screen and the module cannot drift apart silently. Not sent as a field —
 * see the note beside it in the form.
 */
const DEFAULT_DENOMINATION = "GBP";

/**
 * One fungible class of security, issued by exactly one entity (ADR-0012).
 *
 * Grouped by issuer rather than listed flat: ordinaries and a bond from the
 * same company are two assets, and an issuer heading is what makes that legible
 * the moment a second one exists. The demo shows one; the shape does not assume
 * it.
 */
export function AssetSection({
  assets,
  entities,
  chainAssets,
  chainPanels,
  msg,
  slug,
}: {
  assets: AssetSummary[];
  entities: LegalEntitySummary[];
  /** What the watcher has written, by domain asset id. Read-only (C23). */
  chainAssets: Map<string, { code: string; onChainAssetId: number | null; burstState: string }>;
  /** The panel's read, per tokenized asset (C48). Postgres only. */
  chainPanels: Map<string, ChainPanelView | null>;
  msg: BannerCode | undefined;
  /** The operator this page is for: rendered into every form's hidden field, and read back by each action from the form — never from this prop, which would bind the action (desk chore 1). */
  slug: string;
}) {
  async function create(formData: FormData) {
    "use server";

    const actor = await getSession();
    if (!actor) redirect("/sign-in");
    const { desk, slug } = await operatorFrom(formData, actor.userId, issuanceRefused);

    const supply = String(formData.get("totalSupply") ?? "");
    if (!isStorableTokenCount(supply)) redirect(`${issuanceAt(slug)}?msg=asset_invalid`);

    let created: boolean;
    try {
      const result = await createAsset({
        tenantId: desk.tenantId,
        actorUserId: actor.userId,
        legalEntityId: String(formData.get("legalEntityId") ?? ""),
        name: String(formData.get("name") ?? ""),
        instrumentType: String(formData.get("instrumentType") ?? ""),
        // Token units, so BigInt — a Number would lose precision on a large
        // supply, and the string came straight off a form field.
        totalSupply: BigInt(supply),
      });
      created = result.created;
    } catch (cause) {
      if (cause instanceof AssetNameTaken) redirect(`${issuanceAt(slug)}?msg=asset_name_taken`);
      // Ruling 21: refused at declaration, and the banner names the ceiling.
      if (cause instanceof AssetSupplyAboveCeilingError) {
        redirect(`${issuanceAt(slug)}?msg=asset_supply_ceiling`);
      }
      if (cause instanceof UnknownLegalEntityError) {
        redirect(`${issuanceAt(slug)}?msg=asset_unknown_entity`);
      }
      if (cause instanceof InvalidRequestError) redirect(`${issuanceAt(slug)}?msg=asset_invalid`);
      logDriverError("platform", "createAsset", cause);
      redirect(`${issuanceAt(slug)}?msg=failed`);
    }

    redirect(`${issuanceAt(slug)}?msg=${created ? "asset_created" : "asset_exists"}`);
  }

  /**
   * TOKENIZE — SPEC-0004 C9. An operator act carrying a supply.
   *
   * "Initiated from the existing asset detail screen by an operator with the
   * tenant's authority. It is never a side effect of any other flow, and there
   * is no code path that tokenizes implicitly." This is that path, and it is the
   * only one.
   *
   * IT ENQUEUES AND RETURNS (C25). Nothing here awaits a node — the seam writes
   * intent to `chain_jobs` in this request's own transaction and the sidecar
   * picks it up. That is why tokenizing works with the sidecar stopped: the
   * outbox is what survives it, and a command that blocked on the chain would
   * make the queue decorative.
   *
   * EVERY VALUE FROM THE FORM. Closing over a render value BINDS a server
   * action, Next then omits the `$ACTION_ID_…` hidden field, and `pnpm smoke`
   * — which selects forms by exactly that field — stops seeing it. Three
   * occurrences in this repo already (CLAUDE.md's framework traps).
   */
  async function tokenize(formData: FormData) {
    "use server";

    const actor = await getSession();
    if (!actor) redirect("/sign-in");
    const { desk, slug } = await operatorFrom(formData, actor.userId, issuanceRefused);

    const assetId = String(formData.get("tokenizeAssetId") ?? "");

    // NO SUPPLY IS READ FROM THE FORM — ruling 21, and the omission is the
    // mechanism. A posted `tokenizeSupply` is ignored BY CONSTRUCTION rather
    // than validated away: there is no line here that reads it, so there is no
    // check to get wrong and nothing to keep in step with the markup.
    //
    // Derivation, not validation. The declared supply is a fact of the asset,
    // and the asset row is already loaded below inside this tenant's RLS scope
    // for `legalEntityId` — the same shape, for the same reason (iron rule 2).

    // THE ISSUING ENTITY IS RESOLVED, NEVER SUBMITTED.
    //
    // C16 anchors the issuer's confidential account to the legal entity, so the
    // service needs the entity id — and the obvious way to give it one is a
    // hidden field beside `tokenizeAssetId`. That would be a tenancy hole
    // wearing the shape of a form value: nothing stops a caller posting another
    // tenant's entity uuid, and the service would then derive `issuer/<that
    // entity>` and register the two tenants onto ONE confidential account. The
    // shared-account defect #111 exists to close, re-opened and steerable.
    //
    // So it comes from the asset, inside this tenant's own RLS scope. Iron rule
    // 2's shape exactly — derive it, do not accept it.
    const asset = (await listAssets(desk.tenantId)).find((a) => a.id === assetId);
    if (!asset) redirect(`${issuanceAt(slug)}?msg=asset_tokenize_unknown`);

    // THE WHOLE SUPPLY, from the row (ruling 21). The chain mints exactly what
    // the domain declares — offerings allocate from this same number, so a
    // partial mint would create offering capacity that cannot settle.
    const seam = new ChainSeam();
    const outcome = await seam.tokenize(
      { tenantId: desk.tenantId, assetId },
      asset.totalSupply,
      asset.legalEntityId,
    );

    if (isRefusal(outcome)) {
      // The taxonomy's two voices (#92): a refusal is a decision and renders in
      // refusal tone. `SupplyAboveCeiling` names the ceiling, so the operator
      // gets a number rather than a shrug.
      //
      // LITERAL REDIRECTS, NOT AN INTERPOLATED CODE. The first draft built the
      // code in a ternary and interpolated it — and `banner-codes` counts
      // emitters its static scan cannot resolve, asking for a decision rather
      // than a bumped number. This is the decision: written out, the three codes
      // are visible to the scan, so the orphan check covers them and a code
      // renamed in one place fails rather than 404-ing a banner.
      if (outcome.code === "SupplyAboveCeiling") {
        redirect(`${issuanceAt(slug)}?msg=asset_tokenize_ceiling`);
      }
      if (outcome.code === "AlreadyTokenized") {
        redirect(`${issuanceAt(slug)}?msg=asset_tokenize_already`);
      }
      redirect(`${issuanceAt(slug)}?msg=asset_tokenize_supply`);
    }

    redirect(`${issuanceAt(slug)}?msg=asset_tokenize_queued`);
  }

  // One issuer means no choice to make; two or more means the form must not
  // answer on the operator's behalf. See `choiceOf`.
  const issuer = choiceOf(entities.length, "Select an issuer…");

  const byEntity = entities.map((entity) => ({
    entity,
    owned: assets.filter((asset) => asset.legalEntityId === entity.id),
  }));

  return (
    <Section
      title="Assets"
      hint="A class of security an entity has issued. Total supply is how much exists; offerings allocate from it."
    >
      <Banner code={bannerFor(msg, "asset_")} />

      {assets.length > 0 ? (
        <ul className="flex flex-col gap-3 text-sm">
          {byEntity
            .filter((group) => group.owned.length > 0)
            .map((group) => (
              <li key={group.entity.id} className="flex flex-col gap-2">
                <span className="text-xs font-medium text-neutral-500">
                  {group.entity.legalName}
                </span>
                <ul className="flex flex-col gap-2">
                  {group.owned.map((asset) => (
                    <li
                      key={asset.id}
                      className="flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded border border-neutral-300 p-3"
                    >
                      <span className="flex-1 font-medium">{asset.name}</span>
                      <span className="text-xs text-neutral-600">
                        {asset.instrumentType.replace("_", " ")}
                      </span>
                      <span className="font-mono text-xs text-neutral-600">
                        {asset.totalSupply.toLocaleString("en-GB")} tokens
                      </span>
                      {/* Shown, not implied. Every offering of this asset must
                          price in this currency (ADR-0012 invariant 4), so it
                          is a term of the instrument rather than a display
                          preference — and the reader should not have to assume
                          it from the price on a different row. */}
                      {/* One expression, not `{code} ({symbol})`: React splits
                          adjacent dynamic and static text with `<!-- -->`
                          markers, so the label a reader sees as one phrase
                          would not exist as one string in the markup — which
                          the smoke test discovered by failing to find it. */}
                      <span className="text-xs text-neutral-600">
                        {`${asset.denominationCurrency} (${currencyLabel(asset.denominationCurrency)})`}
                      </span>

                      {/* THE CHAIN COLUMN — SPEC-0004 C9, C25.
                          Whatever the watcher has written, said honestly. Not a
                          spinner waiting on a node: this page reads Postgres, so
                          a stopped sidecar shows stale progress rather than
                          failing to render. */}
                      <ChainColumn
                        assetId={asset.id}
                        supply={asset.totalSupply}
                        chain={chainAssets.get(asset.id)}
                        tokenize={tokenize}
                        slug={slug}
                      />

                      {/* THE PANEL (C48), on the asset it describes. Operator
                          surface only — rule 12 keeps grounds, codes and chain
                          identifiers off the investor's screen. */}
                      {chainPanels.get(asset.id) ? (
                        <ChainPanel panel={chainPanels.get(asset.id)!} />
                      ) : null}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
        </ul>
      ) : (
        <p className={emptyClass}>None yet.</p>
      )}

      {entities.length === 0 ? (
        <Blocked>Record a legal entity first — an asset is issued by someone.</Blocked>
      ) : (
        <form action={create} className="flex flex-col gap-3">
          <input type="hidden" name="slug" value={slug} />
          <label htmlFor="legalEntityId" className={labelClass}>
            Issued by
          </label>
          <select
            id="legalEntityId"
            name="legalEntityId"
            required
            defaultValue={issuer.defaultValue}
            className={inputClass}
          >
            {issuer.placeholder}
            {entities.map((entity) => (
              <option key={entity.id} value={entity.id}>
                {entity.legalName}
              </option>
            ))}
          </select>

          <label htmlFor="assetName" className={labelClass}>
            Asset name
          </label>
          <input id="assetName" name="name" required maxLength={200} className={inputClass} />
          <p className="-mt-1 text-xs text-neutral-500">
            One issuer cannot have two asset classes with the same name — it would make every
            statement that names an asset ambiguous.
          </p>

          <label htmlFor="instrumentType" className={labelClass}>
            Instrument
          </label>
          <select
            id="instrumentType"
            name="instrumentType"
            required
            defaultValue="equity_share"
            className={inputClass}
          >
            <option value="equity_share">Equity share</option>
            <option value="bond_note">Bond / note</option>
            <option value="fund_unit">Fund unit</option>
            <option value="revenue_share">Revenue share</option>
            <option value="other">Other</option>
          </select>

          <label htmlFor="totalSupply" className={labelClass}>
            Total supply (tokens)
          </label>
          <input
            id="totalSupply"
            name="totalSupply"
            required
            inputMode="numeric"
            pattern="[0-9]+"
            className={`${inputClass} font-mono`}
          />

          {/* Stated rather than chosen. The model puts the choice with the
              issuer (ADR-0012), but a picker over currencies the platform
              cannot settle would let someone record an asset whose offerings
              can never be published — so the choosing UI arrives with the first
              non-GBP offerable currency, and until then this says plainly what
              the default is instead of leaving it to be discovered later.

              Text, not a hidden input: the module applies the same default, and
              a field the form never varies is a value pretending to be a
              decision. */}
          <p className="text-xs text-neutral-500">
            {`Denominated in ${DEFAULT_DENOMINATION} (${currencyLabel(DEFAULT_DENOMINATION)})`} — the
            currency every offering of this asset must be priced in.
          </p>

          <button type="submit" className={submitClass}>
            Record asset
          </button>
        </form>
      )}
    </Section>
  );
}
