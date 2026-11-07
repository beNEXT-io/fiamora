import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SRC, code, filesMatching, sourceFiles } from "@/test/source-scan";

/*
 * ⚠ This guard reads the source through `code()` in `@/test/source-scan`, which
 * has a KNOWN OPEN HOLE tracked in issue #74: a string containing the two
 * characters that open a block comment shields the rest of that region from
 * every scan here. No file in the tree currently trips it (bounded by the grep
 * in #74), and the parser-based replacement lands before the guard-integrity
 * re-review. Disclosed rather than carried quietly — a known hole a docblock
 * stopped mentioning is how this one was found.
 */

/**
 * SPEC-0002 B11 — the module boundaries, asserted rather than reviewed.
 *
 * Four modules, one process (ADR-0002). Each is a future service and the
 * boundaries exist so extraction is mechanical rather than a rewrite. B11 was
 * the only acceptance criterion in this slice with no test behind it — it read
 * "`fiamora-reviewer` passes", which is a person, and people stop being
 * available exactly when a deadline arrives.
 *
 * The rules are from `src/modules/README.md`. This file is what makes that
 * README true rather than aspirational, so the ownership map below is
 * duplicated from it deliberately: if the two disagree, one of them is wrong
 * and the disagreement should be loud.
 *
 * WHAT THIS CATCHES, AND WHAT IT DOES NOT. Read this before trusting it.
 *
 * It reads import statements. That makes it a good detector of the ACCIDENTAL
 * boundary break — the deep import reached for while wiring something up, the
 * foreign table pulled in because autocomplete offered it, a framework import
 * landing in a Rust-bound module. Every rule below is paired with a planted
 * violation proving it fires.
 *
 * It is NOT a guarantee against a deliberate one, and two limits are worth
 * naming rather than discovering:
 *
 *  - `db` is built as `drizzle(pool(), { schema })` with the WHOLE schema
 *    attached, so `db.query.offerings` reaches another module's table with no
 *    import statement at all. Neither this nor raw `sql\`select … from
 *    verdicts\`` is visible to any import scan. The structural fix is a
 *    per-module schema-scoped executor (ADR-0009 deferred register).
 *  - Dynamic `import()`, `export … from` re-exports, and a string containing
 *    `"/*"` that shields the rest of a file from the comment-stripper all slip
 *    past. Closing those needs real module-graph analysis, not regexes.
 *
 * This file has had holes twice — three found on a second read, and a further
 * set found by adversarial probing that planted violations and watched it stay
 * green. That history is why the scope above is stated rather than implied: an
 * enforcement test that passes proves nothing about what it never looks at.
 */

const MODULES = ["platform", "ledger", "compliance", "chain"] as const;
type ModuleName = (typeof MODULES)[number];

/**
 * Which tables each module owns (modules/README rule 2, extended by ADR-0012
 * with `legal_entities` and `assets` under platform, and reduced by ADR-0014,
 * which dropped the seven tables nothing wrote to).
 *
 * This lists tables that EXIST. `chain` owns nothing today, which is a fact
 * about the schema rather than about the boundary — the module is still a
 * module, and its tables return with the chain slice.
 *
 * Names are the `schema.ts` export identifiers, because that is what an import
 * statement actually carries.
 */
const OWNED: Record<ModuleName, string[]> = {
  platform: [
    "tenants",
    "users",
    "memberships",
    "marketplaces",
    "legalEntities",
    "assets",
    "offerings",
    "invitations",
    "participations",
    // SPEC-0003 step 5. An order is a product event — who committed to what, at
    // which venue, and what was decided — so it belongs to `platform`. What it
    // COSTS belongs to `ledger`, and the two are joined by nothing but an
    // opaque string in `ledger_accounts.external_ref`, which `ledger` never
    // resolves.
    "orders",
    // SPEC-0005 C1a. A person's seats on the desk — `platform`'s, and not to be
    // read as `chainAssetSeats`, which is key material and `chain`'s. Claimed
    // with the table rather than with its first reader: the README lists what
    // EXISTS, and the agreement test below holds the two to each other.
    "seats",
    // SPEC-0005 W1 (0058). The desk's first writes — what the requirement said
    // at acceptance, a person's hold, a person's decision — are product facts,
    // so `platform`'s; claimed with the tables, as `seats` was.
    "referrals",
    "decisions",
    "holds",
    // SPEC-0005 W2 (0059). The auditor's two writes — a status set on an
    // exception's key, a finding, an attestation — are product facts, so
    // `platform`'s; claimed with their first reader, one commit after the
    // migration that made them (declared in W2 commit 3).
    "exceptions",
    "attestations",
    // SPEC-0005 W3 (0060). A seat invitation is a product fact — who invited
    // whom to which seat, and what became of it — so `platform`'s, claimed
    // with its first reader in the commit that makes it.
    "seatInvitations",
    // SPEC-0005 W4 (0064). An asset's duties policy — who may hold which seats,
    // recorded with its author and its reason — is a product fact, so
    // `platform`'s, beside the seats it governs; claimed with its first reader.
    "assetPolicies",
    // SPEC-0005 R1a (0065). A platform seat — a person's power over the
    // console — is a product fact, so `platform`'s, as `seats` is; claimed with
    // the table, the README beside it.
    "platformSeats",
    // SPEC-0005 R1c (0066). An operator invitation — who the platform invited to
    // make which operator, and what became of it — is a product fact, so
    // `platform`'s, as `seatInvitations` is; claimed with the table.
    "operatorInvitations",
  ],
  /**
   * SPEC-0003 step 5. `ledger_entries` joins `events` in the append-only
   * family; `ledger_accounts` is the identity those entries move between.
   * Neither references a `platform` table, and that is the boundary rather
   * than an omission — this is the module scheduled to become a Rust service,
   * and a foreign key into another service's storage is a join that cannot
   * survive the move.
   */
  ledger: ["events", "ledgerAccounts", "ledgerEntries"],
  compliance: ["rulesets", "kycCases", "verdicts"],
  /**
   * SPEC-0004 PR 1 created these seven; PR 2 is the first code to read them, and
   * claiming them here is part of that.
   *
   * WHY THE EMPTY LIST WAS NOT SAFE. `chain: []` passed for a day with the
   * tables already in the database, because nothing imported them yet — a guard
   * agreeing with a module that had not started. The first import is what turns
   * an ownership map from a description into a constraint, and this is it.
   */
  chain: [
    "chainAssets",
    // Added by SPEC-0004 PR 4b (#104) and claimed here by PR 5, which is the
    // first code to READ it. The guard caught the omission, which is the
    // ownership map behaving as a constraint rather than a description.
    "chainEvidence",
    // #108's five homes: the seats the chain enforces, and the service's own
    // self-report. The status table has no tenant column — it is the estate's
    // first table that is not a tenant's fact.
    "chainAssetSeats",
    "chainServiceStatus",
    "chainIssuerAccounts",
    "chainInvestorAccounts",
    "chainSettlements",
    "chainSettlementLegs",
    "chainHoldingsEvents",
    "chainJobs",
    // SPEC-0005 C3, claimed by its first reader: the interpreter's cursor,
    // readable by the app since 0057 (the ruling of 4 Oct) — the interpreter's
    // row alone, through the seam. The guard caught the read before the claim.
    "chainWatcherCursor",
    // SPEC-0005 chain chore 4 (0063), claimed by its first reader and writer:
    // a person's hand on a settlement, laid through the seam (`layHand`) in the
    // desk's act's transaction — `platform` writes it through `chain`, never
    // directly, and the interpreter reads it.
    "chainMediationHands",
    // SPEC-0005 chain chore 5 (0069; the reading's F4), claimed with the table: a platform seat's act on a stopped
    // job — an act on `chain`'s outbox, read beside each job by the seam, written by the two definer doors the seam
    // calls. `platform`'s console acts reach it through `chain`, never directly.
    "chainJobActs",
  ],
};

const SELF = "module-boundaries.test.ts";

/** Module source files, excluding their tests — a test may reach anywhere. */
async function moduleSources(moduleName: ModuleName): Promise<string[]> {
  const files = await sourceFiles(path.join(SRC, "modules", moduleName));
  // Segment, not substring: `f` is absolute, so a checkout under any path
  // containing "__tests__" would have exempted the entire module.
  return files.filter((f) => !f.split(path.sep).includes("__tests__"));
}

/** Every module specifier a file imports from, comments stripped. */
function importSpecifiers(contents: string): string[] {
  return [...contents.matchAll(/from\s*["']([^"']+)["']/g)].map((m) => m[1] ?? "");
}

/** Absolute path a specifier resolves to: `@/x` → src/x, `./y` → sibling. */
function resolveSpecifier(fromFile: string, specifier: string): string | null {
  // EXTENSION STRIPPED FIRST. The comparison below is against an extensionless
  // path, and `moduleResolution: "bundler"` resolves every spelling to the same
  // file — so Phase A defeated this rule with two characters, `@/db/schema.js`,
  // which `tsc --noEmit` accepted and an independent resolver actually imported
  // while this file reported eleven tests passing.
  const bare = specifier.replace(/\.(m|c)?[jt]sx?$/, "");
  if (bare.startsWith("@/")) return path.join(SRC, bare.slice(2));
  if (bare.startsWith(".")) return path.resolve(path.dirname(fromFile), bare);
  return null;
}

/** True when a specifier points at `src/db/schema`, however it is spelled.
 *
 *  Matching the literal "@/db/schema" was the same alias-only mistake this file
 *  already made once for cross-module imports: `../../db/schema` names the same
 *  file and was invisible to both the ownership and namespace rules. */
function isSchemaSpecifier(fromFile: string, specifier: string): boolean {
  const resolved = resolveSpecifier(fromFile, specifier);
  return resolved === path.join(SRC, "db", "schema");
}

/** The module a path belongs to, or null if it is outside `src/modules`. */
function moduleOf(absolutePath: string): ModuleName | null {
  const rel = path.relative(path.join(SRC, "modules"), absolutePath);
  if (rel.startsWith("..") || path.isAbsolute(rel)) return null;
  const first = rel.split(path.sep)[0];
  return MODULES.includes(first as ModuleName) ? (first as ModuleName) : null;
}

/**
 * The declared layering. A module may import only STRICTLY BELOW its own rank.
 *
 * TOTAL OVER THE MODULE SET, including `chain`, which imports nothing today —
 * and that is exactly why it is ranked now. Left undeclared, the first chain
 * import would pick a direction in silence and this test would ratify whatever
 * it happened to be, which is a guard describing the code rather than
 * constraining it. Ranked in advance, that import lands against a declared edge
 * and either fits or fails loudly.
 *
 * Equal ranks cannot import each other: `compliance` and `chain` are siblings,
 * and a sibling edge is the shape that becomes a cycle as soon as the other
 * direction looks convenient.
 *
 * Nothing enforced this before step 3. The existing checks police HOW a module
 * is imported — through its index, not by a relative path — and are indifferent
 * to WHO imports WHOM, so `compliance → platform` through the public interface
 * was the legal spelling of a cycle. Step 3 is the slice that made that
 * reachable (a verification outcome touches both modules), so the guard lands
 * with the hazard rather than after it.
 */
const RANK: Record<ModuleName, number> = {
  platform: 3,
  compliance: 2,
  chain: 2,
  ledger: 1,
};

describe("module boundaries (B11)", () => {
  /**
   * THREE CHANNELS THAT REACH A TABLE WITHOUT AN IMPORT, banned rather than
   * analysed. Each was disclosed in this file's own docblock as a hole needing
   * "real module-graph analysis"; each has zero uses today, and a channel with
   * no legitimate use is cheapest closed by prohibition.
   *
   * THE FIRST LEGITIMATE NEED REOPENS THIS DECISION, deliberately. There is no
   * allowlist, because an empty prohibition that fails loud is not a list
   * somebody maintains — it is a refusal argued at the door, on purpose, the
   * first time a module genuinely needs one of these.
   *
   * Verified unused before banning rather than assumed: `db.query.` has no live
   * call site anywhere; dynamic `import()` has fifteen, all in
   * `instrumentation.ts` (the edge-runtime workaround) and test module-resets,
   * none under `src/modules`; and no dynamic import anywhere names the schema.
   */
  it("reaches no table through db.query, a dynamic import, or a dynamic schema import", async () => {
    const offenders: string[] = [];

    // MODULE SOURCE, not their tests — `moduleSources`' own scope, and for its
    // own reason: "a test may reach anywhere". Verified before scoping it that
    // way rather than assumed: the three dynamic imports inside module tests
    // pull `@/db/__tests__/helpers` and `node:crypto`, which are scaffolding,
    // not table access.
    for (const moduleName of MODULES) {
      for (const file of await moduleSources(moduleName)) {
        const contents = code(await readFile(file, "utf8"));
        // `db` is built with the WHOLE schema attached, so `db.query.offerings`
        // reaches another module's table with no import statement at all.
        if (/\bdb\s*\.\s*query\s*\./.test(contents)) {
          offenders.push(`${path.relative(SRC, file)}: db.query`);
        }
        // Inside module source a dynamic import is a static import the scan
        // cannot see. Outside one it is legitimate — `instrumentation.ts` needs
        // it for the edge-runtime workaround — which is why this is scoped.
        if (/\bimport\s*\(/.test(contents)) {
          offenders.push(`${path.relative(SRC, file)}: dynamic import()`);
        }
      }
    }

    // Tree-wide: a page or a script importing the schema dynamically evades the
    // ownership rule from outside the directory it polices.
    for (const file of await sourceFiles(SRC)) {
      const contents = code(await readFile(file, "utf8"));
      for (const m of contents.matchAll(/\bimport\s*\(\s*["']([^"']+)["']/g)) {
        if (isSchemaSpecifier(file, m[1] ?? "")) {
          offenders.push(`${path.relative(SRC, file)}: dynamic import of the schema`);
        }
      }
    }

    expect(offenders, "table access through a channel no import scan can see").toEqual([]);
  });

  it("keeps the module graph acyclic, by rank", async () => {
    const offenders: string[] = [];

    for (const file of await sourceFiles(path.join(SRC, "modules"))) {
      const importer = moduleOf(file);
      if (!importer || file.endsWith(SELF)) continue;

      for (const specifier of importSpecifiers(code(await readFile(file, "utf8")))) {
        const resolved = resolveSpecifier(file, specifier);
        const imported = resolved ? moduleOf(resolved) : null;
        if (!imported || imported === importer) continue;

        if (RANK[imported] >= RANK[importer]) {
          offenders.push(
            `${path.relative(SRC, file)}: ${importer}(${RANK[importer]}) → ${imported}(${RANK[imported]})`,
          );
        }
      }
    }

    expect(offenders, "imports that do not go strictly down the declared layering").toEqual([]);
  });

  it("imports other modules only through their index.ts", async () => {
    // `@/modules/ledger` is the public interface; `@/modules/ledger/money` is
    // reaching past it. At extraction time the first becomes an RPC client and
    // the second becomes a problem.
    const offenders = await filesMatching(/from\s*["']@\/modules\/[a-z]+\/[^"']+["']/, {
      excluding: (file) => file.endsWith(SELF),
    });

    expect(offenders, "files importing past a module's index.ts").toEqual([]);
  });

  it("does not let a relative path smuggle one module into another", async () => {
    // The alias check above misses `../ledger/money`, which is the more natural
    // thing to type from inside `src/modules` and exactly as much a violation.
    // Resolved rather than pattern-matched, so `../../modules/ledger/money`
    // cannot walk around it either.
    const offenders: string[] = [];

    for (const moduleName of MODULES) {
      for (const file of await moduleSources(moduleName)) {
        const contents = code(await readFile(file, "utf8"));
        for (const specifier of importSpecifiers(contents)) {
          if (!specifier.startsWith(".")) continue;
          const resolved = path.resolve(path.dirname(file), specifier);
          const target = moduleOf(resolved);
          if (target && target !== moduleName) {
            offenders.push(`${path.relative(SRC, file)} → ${specifier} (${target})`);
          }
        }
      }
    }

    expect(offenders, "relative imports crossing a module boundary").toEqual([]);
  });

  for (const moduleName of ["ledger", "compliance"] as const) {
    it(`${moduleName} imports no framework — it is rewritten in Rust (ADR-0003)`, async () => {
      // Plain TypeScript, zod and the db executor only (modules/README rule 4).
      // A Next or React import here is not a style question: it is work that
      // has to be undone before the module can move.
      const offenders: string[] = [];
      for (const file of await moduleSources(moduleName)) {
        const contents = code(await readFile(file, "utf8"));
        if (/from\s*["'](next|react)(-dom)?(\/[^"']*)?["']/.test(contents)) {
          offenders.push(path.relative(SRC, file));
        }
      }

      expect(offenders, `${moduleName} files importing next or react`).toEqual([]);
    });
  }

  it("refuses a namespace import of the schema, which no check could read", async () => {
    // `import * as schema from "@/db/schema"` defeats the ownership check
    // below: the specifier list is empty, so `schema.offerings` inside `ledger`
    // would pass unnoticed. Rather than try to trace member access, refuse the
    // form — named imports are what makes ownership reviewable at all.
    const offenders: string[] = [];
    for (const moduleName of MODULES) {
      for (const file of await moduleSources(moduleName)) {
        const contents = code(await readFile(file, "utf8"));
        for (const m of contents.matchAll(/import\s+\*\s+as\s+\w+\s+from\s*["']([^"']+)["']/g)) {
          if (isSchemaSpecifier(file, m[1] ?? "")) offenders.push(path.relative(SRC, file));
        }
      }
    }

    expect(offenders, "modules importing the schema as a namespace").toEqual([]);
  });

  for (const moduleName of MODULES) {
    it(`${moduleName} reads only the tables it owns`, async () => {
      // The rule that makes extraction possible: a module's data is reachable
      // only through the module that owns it. Importing another's table is the
      // coupling that turns a service boundary into a shared database.
      const foreign: string[] = [];

      for (const file of await moduleSources(moduleName)) {
        const contents = code(await readFile(file, "utf8"));
        // The whole `import { … } from "@/db/schema"` specifier list, which may
        // span lines — a negated class matches newlines.
        for (const match of contents.matchAll(
          /import\s*(?:type\s*)?\{([^}]*)\}\s*from\s*["']([^"']+)["']/g,
        )) {
          if (!isSchemaSpecifier(file, match[2] ?? "")) continue;
          const imported = (match[1] ?? "")
            .split(",")
            .map((name) => name.replace(/\s+as\s+.*$/, "").trim())
            .filter(Boolean);

          for (const name of imported) {
            if (!OWNED[moduleName].includes(name)) {
              foreign.push(`${path.relative(SRC, file)} imports ${name}`);
            }
          }
        }
      }

      expect(foreign, `${moduleName} reaching into another module's tables`).toEqual([]);
    });
  }

  it("keeps the ownership map and modules/README in agreement, both ways", async () => {
    // The map above is duplicated from the README on purpose — two statements
    // of the same rule, so drift is visible. This is the test that noticed the
    // README still listed platform without `legal_entities` and `assets` after
    // ADR-0012 added them.
    //
    // Compared as sets rather than by containment: the first version only
    // checked that every owned table appeared in the README, so a README
    // claiming `platform` owns `verdicts` would have stayed green.
    const readme = await readFile(path.join(SRC, "modules", "README.md"), "utf8");
    const disagreements: string[] = [];

    for (const moduleName of MODULES) {
      const row = readme.split("\n").find((line) => line.includes(`\`${moduleName}/\``));
      if (!row) {
        disagreements.push(`${moduleName}: no row in the README table`);
        continue;
      }

      // Markdown row: | `module/` | Future service | table, table, … |
      const cell = row.split("|")[3] ?? "";
      const listed = new Set(
        cell
          .split(",")
          .map((t) => t.trim())
          .filter((t) => /^[a-z_]+$/.test(t)),
      );
      const owned = new Set(
        OWNED[moduleName].map((t) => t.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)),
      );

      for (const table of owned) {
        if (!listed.has(table)) disagreements.push(`${moduleName}: README omits ${table}`);
      }
      for (const table of listed) {
        if (!owned.has(table)) disagreements.push(`${moduleName}: README claims ${table}`);
      }
    }

    expect(disagreements, "modules/README disagrees with the ownership map").toEqual([]);
  });
});
