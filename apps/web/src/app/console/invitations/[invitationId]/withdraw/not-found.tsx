import { getSession } from "@/auth";
import { NO_PLATFORM_SEAT } from "@/modules/platform";
import { consoleAt } from "../../../_components/console-reads";
import { INVITATIONS_WORDS } from "../../../_components/words";

/**
 * AN INVITATION'S WITHDRAW PAGE THAT IS NOT THERE (SPEC-0005 R1c, stop 4): to
 * a person who holds a live platform seat, that no invitation has the
 * address; to anyone else, the console's one refusal. Nothing more.
 */
export default async function WithdrawInvitationNotFound() {
  const session = await getSession();
  const seated = session !== null && (await consoleAt(session.userId)) !== null;
  return (
    <main>
      <p>{seated ? INVITATIONS_WORDS.noInvitation : NO_PLATFORM_SEAT}</p>
    </main>
  );
}
