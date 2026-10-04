import type { AuditView } from "@/modules/platform";

/** C3's stub: committed red, built in the commits that follow. */
const C3_NOT_BUILT = "C3: not built";

/** THE AUDIT TAB'S BODY (SPEC-0005 C3): the cap table at a block, the four checks, the exceptions. */
export function AuditTab({ view, now }: { view: AuditView; now: Date }): never {
  void view;
  void now;
  throw new Error(C3_NOT_BUILT);
}
