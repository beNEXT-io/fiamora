import { getSession } from "@/auth";
import { NO_PLATFORM_SEAT } from "@/modules/platform";
import { consoleAt } from "../../../_components/console-reads";
import { SEATS_WORDS } from "../../../_components/words";

/**
 * A SEAT'S REVOKE PAGE THAT IS NOT THERE (SPEC-0005 R1c, stop 3): to a person
 * who holds a live platform seat, that no platform seat has the address; to
 * anyone else, the console's one refusal — the operator page's not-found's
 * shape. It says nothing more and links nowhere.
 */
export default async function RevokeSeatNotFound() {
  const session = await getSession();
  const seated = session !== null && (await consoleAt(session.userId)) !== null;
  return (
    <main>
      <p>{seated ? SEATS_WORDS.noSeat : NO_PLATFORM_SEAT}</p>
    </main>
  );
}
