/**
 * THE CONSOLE'S WORDS (SPEC-0005 R1a) — R1a, COMMIT 0: every word a stub.
 */
import type { OperatorRow } from "@/modules/platform";

export const CONSOLE_WORDS = {
  section: "",
  home: "",
  operators: "",
  newOperator: "",
  platform: "",
  role: "",
  gateway: "",
  queue: "",
  operatorsCard: "",
  platformSeats: "",
  beforeConsole: "",
  noInstance: "",
} as const;

export const QUEUE_WORDS = {
  queued: "",
  running: "",
  failedRetrying: "",
  failedForHand: "",
  oldest: "",
  none: "",
} as const;

export const OPERATOR_COLUMNS = [] as readonly string[];

export const OPERATOR_FORM = {
  title: "",
  name: "",
  slug: "",
  slugHint: "",
  ownerEmail: "",
  note: "",
  submit: "",
  cancel: "",
} as const;

export const CONSOLE_MESSAGES: Record<string, string> = {};

export function operatorMadeBanner(name: string, ownerEmail: string): string {
  void name;
  void ownerEmail;
  return "";
}

export function madeCell(row: Pick<OperatorRow, "madeBy" | "madeAt">): string {
  void row;
  return "";
}

export function assetsCell(row: Pick<OperatorRow, "assets" | "onChain">): string {
  void row;
  return "";
}
