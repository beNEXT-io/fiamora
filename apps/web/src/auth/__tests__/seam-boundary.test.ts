import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The seam is only worth having if nothing routes around it.
 *
 * ADR-0008's fallback — switch to Auth0 EU if the Cognito magic-link work
 * overruns — is only cheap while every caller depends on the interface rather
 * than a provider. That property degrades silently: one convenient import from
 * a route handler, and the swap quietly becomes a rewrite. So it is asserted,
 * not reviewed by eye.
 */

const SRC = path.resolve(import.meta.dirname, "../..");

/**
 * Comments are stripped before matching. The rule is "no provider-specific
 * code", not "never say Cognito" — seam.ts names both Cognito and Auth0 in its
 * rationale precisely to explain why the interface is shaped the way it is, and
 * a test that punished that would push out the documentation worth keeping.
 */
function code(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

async function sourceFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = await Promise.all(
    entries.map(async (entry) => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) return sourceFiles(full);
      return entry.name.endsWith(".ts") || entry.name.endsWith(".tsx") ? [full] : [];
    }),
  );
  return files.flat();
}

describe("auth seam boundary", () => {
  it("nothing outside src/auth imports a provider implementation", async () => {
    const files = await sourceFiles(SRC);
    const offenders: string[] = [];

    for (const file of files) {
      if (file.startsWith(path.join(SRC, "auth"))) continue;
      const contents = code(await readFile(file, "utf8"));
      if (/from\s+["'].*auth\/providers\//.test(contents)) {
        offenders.push(path.relative(SRC, file));
      }
    }

    expect(offenders, "files outside src/auth importing auth/providers/*").toEqual([]);
  });

  it("no provider name appears outside src/auth", async () => {
    // Catches the subtler leak: a route or component branching on "cognito",
    // which is provider coupling even without an import.
    const files = await sourceFiles(SRC);
    const offenders: string[] = [];

    for (const file of files) {
      if (file.startsWith(path.join(SRC, "auth"))) continue;
      const contents = code(await readFile(file, "utf8"));
      if (/\bcognito\b/i.test(contents) || /\bauth0\b/i.test(contents)) {
        offenders.push(path.relative(SRC, file));
      }
    }

    expect(offenders, "files outside src/auth naming a specific provider").toEqual([]);
  });

  it("the seam exposes no provider-specific types", async () => {
    const seam = code(await readFile(path.join(SRC, "auth/seam.ts"), "utf8"));
    expect(seam).not.toMatch(/\bcognito\b/i);
    expect(seam).not.toMatch(/id_token|access_token|refresh_token|jwks/i);
  });
});
