/**
 * SPEC-0005 W2 — THE ATTESTATION'S FILE (decoy (g); the addendum's rulings 3,
 * 4 and 10): the document the REAL renderer makes from the read the row
 * freezes, stored with the sum of its bytes, and served by its route as
 * exactly those bytes — to the auditor seat on this asset, and to no one else.
 *
 *   - ruling 3: `renderAttestation` beside `auditLines`, handed to `attest`;
 *     on a row it made, `sha256(document) === document_sha256`; pure — two
 *     renders of one set of facts byte-identical; a second attestation on an
 *     unchanged world differs from the first only where it prints its id and
 *     its clock;
 *   - ruling 4: the route reaches no table — no session 401; no auditor seat
 *     404; another asset's attestation 404; else the stored bytes, verbatim,
 *     with the file's headers;
 *   - ruling 10: the file's name from the asset's name, as the private
 *     `slugify` makes a tenant's slug.
 *
 * COMMITTED RED (W2 commit 1): the renderer and `attest` are W2 commit 5's,
 * the route W2 commit 6's (it answers 501 until then).
 *
 * This file's own namespace (rule 27): ids and key bytes `a7e57a05-…`, slugs
 * `w2-file-…`, addresses `…@w2-file.invalid`, chain codes `W2FIL…`, names
 * `W2 File …`.
 */
import { createHash } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ownerPool } from "@/db/__tests__/helpers";
import { type AttestationFacts, attest, readAudit, recordFinding, resolveDesk } from "@/modules/platform";
import { UNDER_GATE } from "@/test/gate";
import { type HeldCursor, holdCursor } from "@/test/interpreter-cursor";
import { mediationWorld, plantMediationWorld, sweepMediationWorld } from "@/test/mediation-world";

const who = vi.hoisted(() => ({ userId: null as string | null, email: "" }));

vi.mock("@/auth", () => ({
  getSession: async () =>
    who.userId === null
      ? null
      : { userId: who.userId, subject: "attestation-file", email: who.email, issuer: "urn:fiamora:test", absoluteExpiry: 0, issuedAt: 0 },
}));

import { renderAttestation } from "../_components/attestation-document";
import { GET } from "../[slug]/assets/[assetId]/attestations/[attestationId]/route";

const W = mediationWorld(
  { prefix: "a7e57a05", slug: "w2-file", domain: "w2-file.invalid", code: "W2FIL", name: "W2 File" },
  Date.now() - 10 * 3_600_000,
);
const SLUG = W.tenants.halford.slug;
const CURSOR = 8_000_400n;
const today = () => new Date().toISOString().slice(0, 10);
const sha256 = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");
type Person = keyof typeof W.people;

describe.runIf(UNDER_GATE)("the attestation's file (SPEC-0005 W2, decoy g) — under the gate only", () => {
  let owner: Pool;
  let held: HeldCursor | undefined;
  let first: { attestationId: string; documentSha256: string };
  let second: { attestationId: string; documentSha256: string };
  /**
   * THE ATTESTATIONS, MADE ONCE AND AWAITED BY EACH TEST rather than in a hook
   * — C1a's lesson: a set-up that fails in `beforeAll` reports every test
   * beneath it as SKIPPED, and under the gate a skipped test is a failed test
   * (rule 28). Awaited here, a failure is each test's own, by name.
   */
  let made: Promise<void> | undefined;
  const setUp = () =>
    (made ??= (async () => {
      const tom = await resolveDesk(W.people.tom.id, SLUG);
      const input = { actorUserId: W.people.tom.id, periodFrom: "2026-10-01", periodTo: today(), finding: "first attestation of D: two settled, both covered; nothing missing" };
      first = await attest(tom, W.assets.d.id, input, capturing);
      second = await attest(tom, W.assets.d.id, input, capturing);
    })());
  const facts: AttestationFacts[] = [];
  const capturing = (f: AttestationFacts) => {
    facts.push(f);
    return renderAttestation(f);
  };

  const get = async (person: Person | null, assetId: string, attestationId: string) => {
    who.userId = person === null ? null : W.people[person].id;
    who.email = person === null ? "" : W.people[person].email;
    return GET(new Request(`http://localhost/o/${SLUG}/assets/${assetId}/attestations/${attestationId}`), {
      params: Promise.resolve({ slug: SLUG, assetId, attestationId }),
    });
  };
  const rowOf = async (id: string) =>
    (await owner.query<{ document: string; document_sha256: string; block: string; created_at: Date }>(`select * from attestations where id = $1`, [id])).rows[0]!;

  beforeAll(async () => {
    owner = ownerPool();
    await plantMediationWorld(owner, W, { onChainIds: true });
    held = await holdCursor({ interpreter: { block: CURSOR, at: W.at(7) } });
  });

  afterAll(async () => {
    try {
      await held?.release();
      const left = await sweepMediationWorld(owner, W);
      expect(left, "this file leaves nothing behind, counted by its marks").toMatchObject({ tenants: 0, users: 0 });
    } finally {
      await owner.end();
    }
  });

  it("ruling 3 — on a row the real renderer made: the stored sum is the sum of the stored bytes; the document is the asset's, with the checks as the tab prints them", async () => {
    await setUp();
    const row = await rowOf(first.attestationId);
    expect(row.document_sha256).toBe(sha256(row.document));
    expect(first.documentSha256).toBe(row.document_sha256);
    expect(row.document.startsWith(`# Attestation — ${W.assets.d.name}\n`)).toBe(true);
    expect(row.document).toContain(`attestation ${first.attestationId}`);
    expect(row.document).toContain(`block ${CURSOR.toString()}`);
    // THE FINDING FENCED (W2 addendum 2, nit b — declared): the auditor's words inside a ```text block.
    expect(row.document).toContain("## Finding\n\n```text\nfirst attestation of D: two settled, both covered; nothing missing\n```\n");
    expect(row.document.endsWith(`rendered from the record at ${row.created_at.toISOString().slice(0, 16).replace("T", " ")} UTC; the Audit tab prints this file's SHA-256\n`)).toBe(true);
  });

  it("ruling 3 — pure: two renders of one set of facts are byte-identical", async () => {
    await setUp();
    const [f] = facts as [AttestationFacts];
    expect(renderAttestation(f)).toBe(renderAttestation(f));
  });

  it("(g) a second attestation on an unchanged world differs from the first only where it prints its id and its clock", async () => {
    await setUp();
    const [a, b] = [await rowOf(first.attestationId), await rowOf(second.attestationId)];
    const neutral = (row: { document: string; created_at: Date }, id: string) =>
      row.document.replaceAll(id, "⟨id⟩").replaceAll(row.created_at.toISOString().slice(0, 16).replace("T", " "), "⟨clock⟩");
    expect(neutral(b, second.attestationId)).toBe(neutral(a, first.attestationId));
    expect(second.documentSha256).not.toBe(first.documentSha256);
  });

  it("ruling 4 — the route serves the stored bytes, verbatim, with the file's headers and its name (ruling 10)", async () => {
    await setUp();
    const response = await get("tom", W.assets.d.id, first.attestationId);
    expect(response.status).toBe(200);
    const body = await response.text();
    const row = await rowOf(first.attestationId);
    expect(body).toBe(row.document);
    expect(sha256(body)).toBe(row.document_sha256);
    expect(response.headers.get("content-type")).toBe("text/markdown; charset=utf-8");
    expect(response.headers.get("content-disposition")).toBe(`attachment; filename="attestation-w2-file-audit-ordinaries-${row.block}.md"`);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    // ADDENDUM 2, NIT (d): the auditor's words are served as the type they are, never sniffed into another.
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("ruling 4 — refused without a word: no session 401; no auditor seat 404; another asset's attestation 404; an id that is not one 404", async () => {
    await setUp();
    expect((await get(null, W.assets.d.id, first.attestationId)).status).toBe(401);
    expect((await get("martin", W.assets.d.id, first.attestationId)).status).toBe(404);
    // TOM AUDITS E TOO — but this attestation is D's.
    expect((await get("tom", W.assets.e.id, first.attestationId)).status).toBe(404);
    expect((await get("tom", W.assets.d.id, "not-a-uuid")).status).toBe(404);
  });

  it("addendum 2, nit (b) — the auditor's words are fenced: a note or a finding carrying a heading forges none", async () => {
    await setUp();
    const tom = await resolveDesk(W.people.tom.id, SLUG);
    await recordFinding(tom, W.assets.d.id, { actorUserId: W.people.tom.id, subject: { kind: "asset" }, note: "a note\n\n## forged\n\nwith a heading inside" });
    const done = await attest(
      tom,
      W.assets.d.id,
      { actorUserId: W.people.tom.id, periodFrom: "2026-10-01", periodTo: today(), finding: "a finding\n\n## forged too\n```\n## and out of a fence" },
      renderAttestation,
    );
    const row = await rowOf(done.attestationId);
    // THE DOCUMENT'S HEADINGS, read as Markdown reads them: outside any fence, and only the renderer's own.
    const headings: string[] = [];
    let fence: string | null = null;
    for (const line of row.document.split("\n")) {
      if (fence !== null) {
        if (line.trim().startsWith(fence) && /^`+$/.test(line.trim())) fence = null;
        continue;
      }
      const opens = line.match(/^(`{3,})/);
      if (opens) {
        fence = opens[1]!;
        continue;
      }
      if (line.startsWith("#")) headings.push(line);
    }
    expect(headings).toEqual([
      `# Attestation — ${W.assets.d.name}`,
      "## Cap table",
      "## Supply check",
      "## Verdict coverage",
      "## Evidence completeness",
      "## Exceptions in scope",
      "## Finding",
    ]);
    // THE WORDS ARE KEPT — inside their fences — and the sum is still of the bytes.
    expect(row.document).toContain("## forged too");
    expect(row.document_sha256).toBe(sha256(row.document));
  });

  it("(n) a read of the file writes nothing", async () => {
    await setUp();
    const count = async () =>
      (await owner.query<{ n: number }>(
        `select (select count(*) from attestations where tenant_id = $1)::int + (select count(*) from events where tenant_id = $1)::int as n`,
        [W.tenants.halford.id],
      )).rows[0]?.n;
    const before = await count();
    await get("tom", W.assets.d.id, first.attestationId);
    await readAudit(await resolveDesk(W.people.tom.id, SLUG), W.assets.d.id);
    expect(await count()).toBe(before);
  });
});
