import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { REPO_ROOT, SRC } from "@/test/source-scan";

/**
 * DESK CHORE 1 — ONE ROOT FOR THE DESK: the retired root stays retired.
 *
 * The operator's own pages moved under `/o/[slug]/…`, and the root they lived
 * under was removed, not redirected — no outside user holds a link to it, and
 * a redirect is a second spelling of a retired address (the brief, "Removed,
 * not redirected"). This keeps it from coming back by any of the ways the
 * brief names: an address, a redirect, a link, an import, a comment.
 *
 * ASKED OF THE LIVE SYSTEM (rule 15). The files are git's own list, so a new
 * file is in the scan the moment it is staged (rule 32), whatever directory it
 * lands in; and the route's directory is asked of the filesystem, which is
 * what makes the old doors answer the app's 404.
 *
 * RAW BYTES, NOT `code()`. The house's scans strip comments, and a comment is
 * one of the ways back; `code()` also carries #74's open hole. So every byte
 * of every tracked file is read as it is.
 *
 * THE NEEDLES ARE BUILT FROM PARTS, so this file does not match itself. Three:
 * the path, and the bare segment quoted either way — `path.join(SRC, "app",
 * …)` spells the old directory with no slash at all, and two files did
 * (addendum 1, items 11 and 14). ONE WAY IT CANNOT SEE: the segment spelled
 * inside a regular expression, beside regex punctuation rather than a slash
 * or a quote — the harness's inline-redirect pattern was such a line until
 * desk chore 1's commit 5, found in the architect's audit; the bare word is
 * not a needle, because it reads eleven lines of prose.
 *
 * THE WALK IS PINNED TO BOTH SCOPES. A walk narrowed to one of them would find
 * nothing in the other and pass; so each scope's own sentinel must be in the
 * list the test read — the smoke for the scripts, this file for the source.
 */
const WORD = ["signed", "in"].join("-");
const NEEDLES = [`/${WORD}`, `"${WORD}"`, `'${WORD}'`];
const SCOPES = ["apps/web/src", "apps/web/scripts"] as const;

/** The tracked files under the two scopes, as git lists them, relative to the repository. */
function tracked(): string[] {
  return execFileSync("git", ["ls-files", "-z", "--", ...SCOPES], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
  })
    .split("\0")
    .filter((file) => file.length > 0);
}

describe("one root for the desk — the retired root stays retired (desk chore 1)", () => {
  it("walks every tracked file of both scopes — the app's source and its scripts", () => {
    const files = tracked();
    expect(files, "the scripts' sentinel").toContain("apps/web/scripts/smoke.mjs");
    expect(files, "the source's sentinel").toContain("apps/web/src/app/__tests__/one-root.test.ts");
    for (const scope of SCOPES) {
      expect(files.filter((file) => file.startsWith(`${scope}/`)).length, scope).toBeGreaterThan(20);
    }
  });

  it("finds the retired root in no tracked file of either scope — not as an address, a quoted segment, or a comment", () => {
    const hits: string[] = [];
    for (const file of tracked()) {
      const lines = readFileSync(path.join(REPO_ROOT, file), "utf8").split("\n");
      lines.forEach((line, index) => {
        if (NEEDLES.some((needle) => line.includes(needle))) hits.push(`${file}:${index + 1}`);
      });
    }
    expect(hits).toEqual([]);
  });

  it("finds no route directory for it under the app — asked of the filesystem", () => {
    expect(existsSync(path.join(SRC, "app", WORD))).toBe(false);
  });
});
