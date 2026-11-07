/**
 * CONSOLE CHORE 1, STOPS 6 AND 7 — THE SEATS AND THE INVITATIONS, AS THE
 * VIEWS MAKE THEM (ruling 3.5; the reading, F3, P3; addendum 1, B, H). Pure:
 * the rows are the console's own shape, built here — the founder's two seats
 * and his Africa123 invitation as drawings 7 and 8 show them, and every state
 * an invitation can stand in.
 */
import { describe, expect, it } from "vitest";
import type { OperatorInvitationRow, PlatformSeatRow } from "@/modules/platform";
import { daysAndHours } from "@/app/o/_components/words";
import { invitationsStateOf, invitationsView, seatsView } from "../_components/views";
import { seatsCountLine } from "../_components/words";

const at = (iso: string) => new Date(iso);
const OPS = { name: null, email: "ops@fiamora.demo" };
const NOW = at("2026-11-06T19:29:00.000Z");

const seat = (overrides: Partial<PlatformSeatRow>): PlatformSeatRow => ({
  seatId: "5ea70000-0000-4000-8000-000000000001",
  userId: "u",
  person: OPS,
  grantedBy: null,
  grantedAt: at("2026-11-03T09:12:40.000Z"),
  note: "the first platform seat",
  revokedBy: null,
  revokedAt: null,
  revokeNote: null,
  yours: true,
  ...overrides,
});
const HIS_SEATS = [
  seat({}),
  seat({
    seatId: "5ea70000-0000-4000-8000-000000000002",
    person: { name: null, email: "ops2@fiamora.demo" },
    grantedBy: OPS,
    grantedAt: at("2026-11-06T19:06:12.000Z"),
    note: "a second pair of hands for the walk",
    revokedBy: OPS,
    revokedAt: at("2026-11-06T19:11:48.000Z"),
    revokeNote: "the walk's test seat, no longer needed",
    yours: false,
  }),
];

describe("console chore 1, stop 6 — the platform seats at four columns of two lines", () => {
  it("the count line: live and former, *none former* where none is", () => {
    expect(seatsCountLine(1, 1)).toBe("1 live seat · 1 former");
    expect(seatsCountLine(2, 0)).toBe("2 live seats · none former");
    expect(seatsView(HIS_SEATS, { granted: null, revoked: null }).count).toBe("1 live seat · 1 former");
  });

  it("his seat live in the first table — granted by the bootstrap, its reason beneath the clock, *your seat*; ops2's under Former seats — its revocation the same shape", () => {
    const view = seatsView(HIS_SEATS, { granted: null, revoked: null });
    expect("rows" in view.live && view.live.rows).toEqual([
      {
        key: "5ea70000-0000-4000-8000-000000000001",
        person: "ops@fiamora.demo",
        granted: { lines: ["3 Nov 2026, 09:12 UTC"], beneath: ["the bootstrap, pnpm console:seat — the first platform seat"], oneLine: true },
        revoked: { live: "live" },
        act: { muted: "your seat" },
      },
    ]);
    expect(view.former?.title).toBe("Former seats");
    expect(view.former?.rows[0]).toMatchObject({
      person: "ops2@fiamora.demo",
      granted: { lines: ["6 Nov 2026, 19:06 UTC"], beneath: ["by ops@fiamora.demo — a second pair of hands for the walk"] },
      revoked: { lines: ["6 Nov 2026, 19:11 UTC"], beneath: ["by ops@fiamora.demo — the walk's test seat, no longer needed"] },
      act: null,
    });
    expect(seatsView([HIS_SEATS[0]!], { granted: null, revoked: null }).former, "no former seat: no second table").toBeNull();
  });

  it("THE BANNER NAMES THE PERSON (P3) — from the row read, by the seat's id; an id nobody has says nothing; a revoked banner only for a seat that is revoked", () => {
    expect(seatsView(HIS_SEATS, { granted: "5ea70000-0000-4000-8000-000000000002", revoked: null }).banner).toBe("Seat granted to ops2@fiamora.demo.");
    expect(seatsView(HIS_SEATS, { granted: null, revoked: "5ea70000-0000-4000-8000-000000000002" }).banner).toBe("Seat revoked from ops2@fiamora.demo.");
    expect(seatsView(HIS_SEATS, { granted: "5ea70000-0000-4000-8000-0000000000ff", revoked: null }).banner).toBeNull();
    expect(seatsView(HIS_SEATS, { granted: null, revoked: "5ea70000-0000-4000-8000-000000000001" }).banner, "his seat is live: no revoked banner").toBeNull();
  });
});

const invitation = (overrides: Partial<OperatorInvitationRow>): OperatorInvitationRow => ({
  id: "1a7e0000-0000-4000-8000-000000000001",
  name: "Africa123",
  slug: "africa123",
  ownerEmail: "info@africa123.demo",
  note: null,
  state: "pending",
  expiresAt: at("2026-11-13T19:28:05.000Z"),
  invitedBy: OPS,
  invitedAt: at("2026-11-06T19:28:05.000Z"),
  acceptedAt: null,
  operator: null,
  withdrawnBy: null,
  withdrawnAt: null,
  withdrawNote: null,
  ...overrides,
});

describe("console chore 1, stop 7 — the operator invitations as one register", () => {
  const ALL = [
    // THE PAIR THAT DIVERGES (rule 20): a pending invitation OLDER than the accepted and the withdrawn ones — newest first
    // alone would set it below them; pending first sets it above.
    invitation({ id: "1a7e0000-0000-4000-8000-000000000005", name: "Older Pending Ltd", slug: "older-pending", invitedAt: at("2026-11-04T09:00:00.000Z"), expiresAt: at("2026-11-11T09:00:00.000Z") }),
    invitation({ id: "1a7e0000-0000-4000-8000-000000000002", name: "Accepted Ltd", slug: "accepted", state: "accepted", acceptedAt: at("2026-11-05T10:00:00.000Z"), operator: { name: "Accepted Ltd", slug: "accepted" }, invitedAt: at("2026-11-05T09:00:00.000Z") }),
    invitation({ id: "1a7e0000-0000-4000-8000-000000000003", name: "Withdrawn Ltd", slug: "withdrawn", state: "withdrawn", withdrawnBy: OPS, withdrawnAt: at("2026-11-06T12:00:00.000Z"), withdrawNote: "sent to the wrong firm", invitedAt: at("2026-11-06T11:00:00.000Z") }),
    invitation({ id: "1a7e0000-0000-4000-8000-000000000004", name: "Expired Ltd", slug: "expired", state: "expired", expiresAt: at("2026-10-30T08:00:00.000Z"), invitedAt: at("2026-10-23T08:00:00.000Z") }),
    invitation({}),
  ];
  const view = (state = invitationsStateOf({}), rows = ALL) => invitationsView(rows, null, "/console/operator-link", state, NOW);

  it("pending first, then newest issued first; the count line, *pending* amber where any; the State filter with its counts over the whole register", () => {
    const shown = view();
    expect("rows" in shown.table && shown.table.rows.map((row) => row.operator.slug)).toEqual(["africa123", "older-pending", "withdrawn", "accepted", "expired"]);
    expect(shown.count.map((span) => span.text).join("")).toBe("2 pending · 1 accepted · 1 withdrawn · 1 expired");
    expect(shown.count[0]).toEqual({ text: "2 pending", tone: "amber" });
    expect(shown.filters.map((filter) => `${filter.text} ${filter.count}`)).toEqual(["all 5", "pending 2", "accepted 1", "withdrawn 1", "expired 1"]);
    // His page after Africa123's owner signed in: none pending, said with a capital.
    expect(view(invitationsStateOf({}), [ALL[1]!]).count.map((span) => span.text).join("")).toBe("None pending · 1 accepted · none withdrawn · none expired");
    expect(view(invitationsStateOf({}), [ALL[1]!]).count[0]?.tone).toBe("plain");
  });

  it("the stacked State: pending with its time left to the hour over its expiry; accepted over *by its owner, at sign-in*; withdrawn over who and why; expired its clock — Withdraw on pending and expired", () => {
    const rows = "rows" in view().table ? (view().table as { rows: { operator: { slug: string }; state: unknown; act: unknown }[] }).rows : [];
    const of = (slug: string) => rows.find((row) => row.operator.slug === slug);
    expect(of("africa123")?.state).toEqual({ lines: ["pending · 6 days 23 h left"], beneath: ["expires 13 Nov 2026, 19:28 UTC"] });
    expect(of("accepted")?.state).toEqual({ lines: ["accepted 5 Nov 2026, 10:00 UTC"], beneath: ["by its owner, at sign-in"] });
    expect(of("withdrawn")?.state).toEqual({ lines: ["withdrawn 6 Nov 2026, 12:00 UTC"], beneath: ["by ops@fiamora.demo — sent to the wrong firm"] });
    expect(of("expired")?.state).toEqual({ lines: ["expired 30 Oct 2026, 08:00 UTC"], beneath: [] });
    expect([of("africa123")?.act, of("expired")?.act].map((act) => (act as { text: string } | null)?.text)).toEqual(["Withdraw", "Withdraw"]);
    expect([of("accepted")?.act, of("withdrawn")?.act]).toEqual([null, null]);
  });

  it("the operator: its name over its slug, the accepted one's name its page in the console; the issue's clock over who", () => {
    const rows = "rows" in view().table ? view().table : { rows: [] };
    const accepted = (rows as { rows: { operator: unknown; issued: unknown }[] }).rows[3];
    expect(accepted?.operator).toEqual({ name: { text: "Accepted Ltd", href: "/console/operators/accepted" }, slug: "accepted" });
    expect(accepted?.issued).toEqual({ lines: ["5 Nov 2026, 09:00 UTC"], beneath: ["by ops@fiamora.demo"], oneLine: true });
  });

  it("the filter lists its own; THE WITHDRAWN BANNER NAMES THE OPERATOR from the row, by id — an id nobody has, or one not withdrawn, says nothing; twenty-five a page", () => {
    const withdrawn = view(invitationsStateOf({ show: "withdrawn" }));
    expect("rows" in withdrawn.table && withdrawn.table.rows.map((row) => row.operator.slug)).toEqual(["withdrawn"]);
    expect(withdrawn.filters.find((filter) => filter.current)?.text).toBe("withdrawn");
    expect(view(invitationsStateOf({ withdrawn: "1a7e0000-0000-4000-8000-000000000003" })).banner).toBe("Invitation withdrawn — Withdrawn Ltd.");
    expect(view(invitationsStateOf({ withdrawn: "1a7e0000-0000-4000-8000-0000000000ff" })).banner).toBeNull();
    expect(view(invitationsStateOf({ withdrawn: "1a7e0000-0000-4000-8000-000000000001" })).banner, "Africa123 is pending").toBeNull();
    expect(view().cut).toMatchObject({ line: "invitations 1–5 of 5", sizes: [{ text: "25", href: null }, { text: "50", href: "/console/invitations?size=50" }, { text: "100", href: "/console/invitations?size=100" }] });
    expect(view(invitationsStateOf({}), []).table).toEqual({ empty: "No invitations." });
  });

  it("ADDENDUM 4, D — a filter with nothing in it says its own word; *No invitations.* only where the platform has none at all", () => {
    // HIS DATABASE'S CASE: one accepted, `?show=pending` — it read *No invitations.*.
    const his = [ALL[1]!];
    expect(view(invitationsStateOf({ show: "pending" }), his).table).toEqual({ empty: "None pending." });
    const pendingOnly = [ALL[0]!];
    expect(["accepted", "withdrawn", "expired"].map((show) => view(invitationsStateOf({ show }), pendingOnly).table)).toEqual([
      { empty: "None accepted." },
      { empty: "None withdrawn." },
      { empty: "None expired." },
    ]);
    // None at all: the platform's own word, whatever the filter.
    expect(view(invitationsStateOf({ show: "pending" }), []).table).toEqual({ empty: "No invitations." });
  });
});

describe("console chore 1 — daysAndHours (addendum 1, B): whole days and hours, floored", () => {
  it("6 days 23 h · 1 day · 23 h · less than an hour — never a minute, never rounded up", () => {
    expect(daysAndHours(7 * 86_400 - 1)).toBe("6 days 23 h");
    expect(daysAndHours(86_400)).toBe("1 day");
    expect(daysAndHours(86_400 + 3_599)).toBe("1 day");
    expect(daysAndHours(23 * 3_600 + 3_599)).toBe("23 h");
    expect(daysAndHours(3_599)).toBe("less than an hour");
    expect(daysAndHours(-5)).toBe("less than an hour");
    expect(daysAndHours(2 * 86_400 + 3_600)).toBe("2 days 1 h");
  });
});
