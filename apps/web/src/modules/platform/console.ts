/**
 * THE CONSOLE (SPEC-0005 R1a): the platform's reads, admitted by the seat,
 * never a tenant's. R1a, COMMIT 0 — the shapes and the refusals; every reader
 * and the one writer are stubs.
 */

/** The console's one refusal: one sentence, the same status, whoever asks (the desk's `NO_SEAT_HERE` shape). */
export const NO_PLATFORM_SEAT = "You hold no platform seat.";

/** Thrown when the person holds no live platform seat — nothing about why. */
export class ConsoleRefusal extends Error {
  readonly name = "ConsoleRefusal";
  constructor() {
    super(NO_PLATFORM_SEAT);
  }
}

/** Why `createOperator` made nothing — each a key the form page says a sentence for. */
export const OPERATOR_REFUSALS = ["name_required", "slug_invalid", "slug_taken", "email_invalid", "note_too_long"] as const;
export type OperatorRefusalCode = (typeof OPERATOR_REFUSALS)[number];

/** A refusal by name: nothing was written. */
export class OperatorRefusal extends Error {
  readonly name = "OperatorRefusal";
  readonly code: OperatorRefusalCode;
  constructor(code: OperatorRefusalCode) {
    super(`the operator was not made: ${code}`);
    this.code = code;
  }
}

/** A person's live platform seat. */
export interface ConsoleSeat {
  seatId: string;
  userId: string;
  grantedAt: Date;
}

/** A person as the console names them: their display name, else their address. */
export interface ConsolePerson {
  name: string | null;
  email: string;
}

/** One operator, as the console's Operators page reads it. */
export interface OperatorRow {
  tenantId: string;
  name: string;
  slug: string;
  createdAt: Date;
  /** The owner memberships' people, oldest first. */
  owners: ConsolePerson[];
  /** Who made it, from its `TenantCreated` — null where none exists: *before the console*. */
  madeBy: ConsolePerson | null;
  madeAt: Date | null;
  assets: number;
  /** Of them, on chain — the settle interlock's predicate, the seam's to answer. */
  onChain: number;
  marketplaces: number;
  /** Distinct people with a membership or a live seat there. */
  people: number;
  /** Queued, running, and failed with a retry scheduled. */
  openJobs: number;
}

/** What the console's home counts, in the request that draws it. */
export interface ConsoleHome {
  operators: number;
  platformSeats: number;
}

/** What `createOperator` made. */
export interface OperatorMade {
  tenantId: string;
  name: string;
  slug: string;
  ownerUserId: string;
  ownerEmail: string;
  /** Whether the owner's user row was made here, or found by address. */
  ownerCreated: boolean;
}

export async function resolveConsole(userId: string): Promise<ConsoleSeat> {
  void userId;
  throw new Error("R1a, COMMIT 0: resolveConsole");
}

export async function listOperators(viewerUserId: string): Promise<OperatorRow[]> {
  void viewerUserId;
  throw new Error("R1a, COMMIT 0: listOperators");
}

export async function readConsoleHome(viewerUserId: string): Promise<ConsoleHome> {
  void viewerUserId;
  throw new Error("R1a, COMMIT 0: readConsoleHome");
}

export async function createOperator(
  request: { name: string; slug: string; ownerEmail: string; note?: string | null },
  actorUserId: string,
): Promise<OperatorMade> {
  void request;
  void actorUserId;
  throw new Error("R1a, COMMIT 0: createOperator");
}
