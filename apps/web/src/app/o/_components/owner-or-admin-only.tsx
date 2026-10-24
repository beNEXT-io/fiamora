import { OWNER_OR_ADMIN_ONLY } from "@/modules/platform";

/**
 * The operator's own pages' one refusal (desk chore 1, §4.3): every page the
 * owner or an admin alone may open — the tree under ISSUANCE and
 * MARKETPLACES, its form pages, an offering's orders and an order's
 * evidence (desk chore 4).
 *
 * The same words and the same status whatever the reason — no standing at the
 * slug, the wrong role, the wrong seat, nothing there — so it is true in each
 * case and names nothing (the order §2 amended the brief here: one
 * `not-found.tsx` cannot say two things). It links nowhere and carries no
 * field: a refusal that carries a field can carry the answer. Every such
 * segment's `not-found.tsx` re-exports this one — each segment its own, so a
 * page nested beneath the asset's never inherits the asset page's sentence —
 * and the sentence has one home and one set of bytes, as the asset page's
 * refusal is the desk's. Moved here from the issuance page's segment when
 * that page split into the tree (desk chore 4).
 */
export default function OwnerOrAdminOnly() {
  return (
    <main>
      <p>{OWNER_OR_ADMIN_ONLY}</p>
    </main>
  );
}
