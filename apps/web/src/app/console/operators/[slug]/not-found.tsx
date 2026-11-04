import { getSession } from "@/auth";
import { NO_PLATFORM_SEAT } from "@/modules/platform";
import { consoleAt } from "../../_components/console-reads";
import { OPERATOR_PAGE_WORDS } from "../../_components/words";

/**
 * AN OPERATOR'S PAGE THAT IS NOT THERE (SPEC-0005 R1b, stop 5): to a person
 * who holds a live platform seat, that no operator has the address — a slug
 * nobody holds, or one that is no slug; to anyone else, the console's one
 * refusal, the same sentence whoever asks, as every console page says it. It
 * says nothing more and links nowhere.
 */
export default async function ConsoleOperatorNotFound() {
  const session = await getSession();
  const seated = session !== null && (await consoleAt(session.userId)) !== null;
  return (
    <main>
      <p>{seated ? OPERATOR_PAGE_WORDS.noOperator : NO_PLATFORM_SEAT}</p>
    </main>
  );
}
