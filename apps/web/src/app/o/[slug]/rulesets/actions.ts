"use server";

import { redirect } from "next/navigation";
import { logDriverError } from "@/app/_lib/log";
import { getSession } from "@/auth";
import { InvalidRulesetError, UnknownRulesetError, archiveRuleset, unarchiveRuleset } from "@/modules/compliance";
import { operatorFrom, rulesetsPath } from "../../_components/operator-form";

/**
 * THE LIBRARY'S TWO ACTS (ADR-0016; desk chore 4, §4): a version taken off
 * the shelf and put back, moved from the issuance page's ruleset section with
 * their bodies unchanged. Archiving never deletes and never touches an
 * offering already pinned — the shelf decides only what can be chosen next.
 * The operator proven from the form (`operatorFrom`); the answer on the
 * library, in its banner codes.
 */

/** Where a refused post lands: the library of the operator the form named, whose gate says the one sentence. */
const refused = (slug: string): string => `${rulesetsPath(slug)}?msg=no_tenant`;

export async function archiveVersion(formData: FormData): Promise<void> {
  await shelve(formData, archiveRuleset, "ruleset_archived", "archiveRuleset");
}

export async function unarchiveVersion(formData: FormData): Promise<void> {
  await shelve(formData, unarchiveRuleset, "ruleset_unarchived", "unarchiveRuleset");
}

/**
 * What archive and unarchive both do, minus the one call that differs. A
 * plain function, called BY the two actions and never handed to a form;
 * `redirect` throws a control-flow signal Next catches, so it works the same
 * from here as from the action itself.
 */
async function shelve(formData: FormData, move: typeof archiveRuleset, banner: string, operation: string): Promise<never> {
  const actor = await getSession();
  if (!actor) redirect("/sign-in");
  const { desk, slug } = await operatorFrom(formData, actor.userId, refused);

  try {
    await move({
      tenantId: desk.tenantId,
      actorUserId: actor.userId,
      version: String(formData.get("version") ?? ""),
    });
  } catch (cause) {
    if (cause instanceof UnknownRulesetError) redirect(`${rulesetsPath(slug)}?msg=ruleset_unknown`);
    if (cause instanceof InvalidRulesetError) redirect(`${rulesetsPath(slug)}?msg=ruleset_invalid`);
    logDriverError("compliance", operation, cause);
    redirect(`${rulesetsPath(slug)}?msg=failed`);
  }

  redirect(`${rulesetsPath(slug)}?msg=${banner}`);
}
