/**
 * THE CONSOLE'S WORDS (SPEC-0005 R1a, stop 5; addendum 1, G) — its one home:
 * the sections and the profile block's two lines, the home's cards, the
 * Operators page's columns and cells, the New operator form, its refusals and
 * the banner. Every sentence here is in `words-table.test.ts`, by name.
 *
 * THE GATEWAY'S WORDS ARE THE DESK'S, READ, NEVER COPIED (rule 9): a card is
 * `serviceFindings` and the evidence page's own rows — the version pair, the
 * heartbeat, the watcher, the replica root — from `o/_components/words.ts`.
 * None of an operator's words: the console reads an operator, it never
 * enters one.
 */
import type { GatewayInstance, QueueAcross } from "@/modules/chain";
import type { OperatorRefusalCode, OperatorRow } from "@/modules/platform";
import { ON_CHAIN_WORDS, type ToneLine, clock, durationWords, num, serviceFindings, versionPairRow, workerRows } from "@/app/o/_components/words";

export const CONSOLE_WORDS = {
  /** The menu's one section, and its two words. */
  section: "Console",
  home: "Home",
  operators: "Operators",
  newOperator: "New operator",
  /** The profile block: the line above the name, and the role beneath it (addendum 1, G). */
  platform: "The platform",
  role: "platform seat",
  /** The home's four cards. */
  gateway: "The gateway",
  queue: "The queue",
  operatorsCard: "Operators",
  platformSeats: "Platform seats",
  /** The Made cell of an operator no `TenantCreated` names. */
  beforeConsole: "before the console",
  /** The gateway card where no worker has ever reported — the Desk's head, read. */
  noInstance: ON_CHAIN_WORDS.noWorker,
} as const;

/** The queue's five numbers, in their order (stop 4). */
export const QUEUE_WORDS = {
  queued: "queued",
  running: "running",
  failedRetrying: "failed, a retry scheduled",
  failedForHand: "failed, for a person's hand",
  oldest: "the oldest queued",
  none: "nothing queued",
} as const;

/** The Operators page's columns, in their order. */
export const OPERATOR_COLUMNS = ["Operator", "Owner", "Made", "Assets", "Marketplaces", "People", "Open jobs"] as const;

/** The New operator form. */
export const OPERATOR_FORM = {
  title: "New operator",
  name: "Name",
  slug: "Slug",
  slugHint: "lower-case letters, digits and hyphens — the operator's address, /o/<slug>",
  ownerEmail: "Owner's address",
  note: "Note",
  submit: "Make the operator",
  cancel: "Cancel",
} as const;

/** The form page's sentence for each `?msg=` the action redirects with — one a refusal code, and the fault's. */
export const CONSOLE_MESSAGES = {
  operator_name_required: "A name is required — at most 120 characters; nothing was made.",
  operator_slug_invalid: "The slug is lower-case letters, digits and hyphens, beginning and ending with a letter or a digit; nothing was made.",
  // The review pass: a form posted twice meets its own first post here, so the sentence points at the list
  // rather than saying nothing was made — the first post may have made it.
  operator_slug_taken: "That slug is taken — the Operators page shows who holds it; nothing new was made.",
  operator_email_invalid: "The owner's address is not an e-mail address; nothing was made.",
  operator_note_too_long: "The note is at most 200 characters; nothing was made.",
  // One transaction (R-1): a failure wrote nothing, so the sentence may say so.
  operator_failed: "The operator was not made — nothing was written; try again.",
} as const satisfies Record<`operator_${OperatorRefusalCode}` | "operator_failed", string>;
export type ConsoleMessage = keyof typeof CONSOLE_MESSAGES;

/** A `?msg=` the form page knows, or nothing — an own key, never one off the prototype. */
export function consoleMessageOf(value: string | string[] | undefined): ConsoleMessage | null {
  return typeof value === "string" && Object.hasOwn(CONSOLE_MESSAGES, value) ? (value as ConsoleMessage) : null;
}

/** The Operators page's banner after a make (stop 5). */
export function operatorMadeBanner(name: string, ownerEmail: string): string {
  return `Operator made — ${name}; ${ownerEmail} signs in with this address and lands on its desk.`;
}

/** A person as the console names them: the display name, else the address. */
export function personWords(person: { name: string | null; email: string }): string {
  return person.name ?? person.email;
}

/** The Made cell: *made by ⟨person⟩ · ⟨clock⟩*, or *before the console* where no `TenantCreated` names one. */
export function madeCell(row: Pick<OperatorRow, "madeBy" | "madeAt">): string {
  if (row.madeBy === null || row.madeAt === null) return CONSOLE_WORDS.beforeConsole;
  return `made by ${personWords(row.madeBy)} · ${clock(row.madeAt)}`;
}

/** The Assets cell: the count, and how many are on chain where any is. */
export function assetsCell(row: Pick<OperatorRow, "assets" | "onChain">): string {
  return row.onChain > 0 ? `${num(row.assets)} · ${num(row.onChain)} on chain` : num(row.assets);
}

/** One gateway card, finished on the server: the instance, what needs a person (amber), and the rows. */
export interface GatewayCard {
  instance: string;
  findings: string[];
  rows: ({ key: string } & ToneLine)[];
}

/** THE GATEWAY'S CARD FOR ONE INSTANCE (stop 5): the Desk's findings, then the evidence page's own rows — read, not copied. */
export function gatewayCard(instance: GatewayInstance, now: Date): GatewayCard {
  return { instance: instance.instance, findings: serviceFindings(instance, now), rows: [versionPairRow(instance), ...workerRows(instance, now)] };
}

/** The queue's five numbers as rows, in their order: the oldest queued in the Desk's duration words, or *nothing queued*. */
export function queueRows(queue: QueueAcross): (readonly [string, string])[] {
  return [
    [QUEUE_WORDS.queued, num(queue.queued)],
    [QUEUE_WORDS.running, num(queue.running)],
    [QUEUE_WORDS.failedRetrying, num(queue.failedRetrying)],
    [QUEUE_WORDS.failedForHand, num(queue.failedForHand)],
    [QUEUE_WORDS.oldest, queue.oldestQueuedAgeSeconds === null ? QUEUE_WORDS.none : durationWords(queue.oldestQueuedAgeSeconds * 1000)],
  ];
}
