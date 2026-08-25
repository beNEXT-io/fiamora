import type { Sidecar, SidecarHealth, SubmitRequest, SubmitResponse } from "@/modules/chain";
import { SidecarTransportError } from "@/modules/chain";

/**
 * THE SIDECAR THE APP DOES NOT TALK TO.
 *
 * `ChainSeam` takes a `Sidecar` because `serviceHealth()` needs one — that read
 * asks the process whether it is answering, and it is the seam's only outbound
 * call. Every COMMAND enqueues to `chain_jobs` and returns (C25); none of them
 * touches this.
 *
 * So the app wires an implementation that refuses. That is not a stub standing
 * in for something unfinished — it is the honest statement of the architecture
 * PR 4b built: there is no wire protocol between `apps/web` and
 * `services/chain`, because the outbox replaced it. The app writes intent, the
 * service drains it, and the two never speak.
 *
 * WHAT THIS MAKES TRUE, mechanically: if a command ever grew a call to the
 * sidecar, it would start failing here rather than quietly acquiring a network
 * dependency inside a page render. A permissive stub would have hidden that.
 *
 * `serviceHealth()` therefore reports `SidecarUnavailable` from the app, which
 * is accurate — the app genuinely cannot reach it — and the panel that needs
 * real health (C48, PR 5) will read it from the service's own writes rather
 * than by dialling.
 */
export class UnreachableSidecar implements Sidecar {
  async health(): Promise<SidecarHealth> {
    throw new SidecarTransportError(
      "SidecarUnavailable",
      "apps/web does not dial the chain service — commands enqueue to chain_jobs " +
        "and the service drains them (SPEC-0004 C25). Health comes from the " +
        "service's own writes.",
    );
  }

  async submit(_request: SubmitRequest): Promise<SubmitResponse> {
    throw new SidecarTransportError(
      "SidecarUnavailable",
      "nothing submits through the seam — the outbox is the channel. If this " +
        "threw, a command acquired a network dependency it must not have.",
    );
  }
}
