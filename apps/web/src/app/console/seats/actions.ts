"use server";

import { redirect } from "next/navigation";
import { getSession } from "@/auth";
import { logDriverError } from "@/app/_lib/log";
import { ConsoleRefusal, PlatformSeatRefusal, grantPlatformSeat, revokePlatformSeat } from "@/modules/platform";
import { CONSOLE_PATHS, consoleSeatRevokePath, messageHref } from "../_components/words";

/** A form field as text — absent is empty, never `null`'s string. */
const field = (formData: FormData, name: string): string => {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
};

/** A seat id as the revoke form carries it — the one shape an id can be; anything else names no page. */
const SEAT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * GRANT A SEAT'S ACT (SPEC-0005 R1c, stop 3): `grantPlatformSeat` for the
 * session's person, then one redirect — granted: the seats page with its
 * banner; a refusal by name: the form page with its sentence; no live seat —
 * a crafted post: the form page bare, whose gate answers the one sentence;
 * anything else logged without its values, `platform_seat_failed`.
 *
 * DECIDED OUTSIDE THE `try` (`redirect()` throws — the framework trap), and a
 * module's action closing over nothing rendered (the bound-action trap).
 */
export async function grantSeat(formData: FormData): Promise<void> {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  let destination: string;
  try {
    // THE BANNER NAMES THE PERSON (console chore 1, stop 6; P3): the seat's id, in `?created=`'s shape — the page reads the row.
    const { seatId } = await grantPlatformSeat(session.userId, { email: field(formData, "email"), reason: field(formData, "reason") });
    destination = `${CONSOLE_PATHS.seats}?granted=${encodeURIComponent(seatId)}`;
  } catch (cause) {
    if (cause instanceof ConsoleRefusal) destination = CONSOLE_PATHS.newSeat;
    else if (cause instanceof PlatformSeatRefusal) destination = messageHref(CONSOLE_PATHS.newSeat, `platform_seat_${cause.code}`);
    else {
      logDriverError("console", "grantPlatformSeat", cause);
      destination = messageHref(CONSOLE_PATHS.newSeat, "platform_seat_failed");
    }
  }
  redirect(destination);
}

/**
 * REVOKE'S ACT (SPEC-0005 R1c, stop 3): `revokePlatformSeat` for the
 * session's person, the seat named by the form's own hidden field — resolved
 * here, never closed over — then one redirect: revoked, the seats page with
 * its banner; `not_live`, the seats page with its sentence (the seat is not
 * there to revoke); `reason_too_short` and `own_seat`, the act page again
 * with theirs; a crafted post, the seats page bare.
 */
export async function revokeSeat(formData: FormData): Promise<void> {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const seatId = field(formData, "seatId");
  const page = SEAT_ID.test(seatId) ? consoleSeatRevokePath(seatId) : CONSOLE_PATHS.seats;
  let destination: string;
  try {
    await revokePlatformSeat(session.userId, { seatId, reason: field(formData, "reason") });
    destination = `${CONSOLE_PATHS.seats}?revoked=${encodeURIComponent(seatId)}`;
  } catch (cause) {
    if (cause instanceof ConsoleRefusal) destination = CONSOLE_PATHS.seats;
    else if (cause instanceof PlatformSeatRefusal) {
      destination = messageHref(cause.code === "not_live" ? CONSOLE_PATHS.seats : page, `platform_seat_${cause.code}`);
    } else {
      logDriverError("console", "revokePlatformSeat", cause);
      destination = messageHref(page, "platform_seat_failed");
    }
  }
  redirect(destination);
}
