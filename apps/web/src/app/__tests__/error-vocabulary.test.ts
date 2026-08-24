import { readFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SRC, code, sourceFiles } from "@/test/source-scan";
import { SERVER_ERROR_SENTINEL, logRefusal, logServerError } from "@/log";
import { BANNERS } from "@/app/signed-in/issuance/_components/shared";
import { MESSAGES } from "@/app/m/[slug]/invest/_components/messages";

/*
 * ⚠ The source-reading guard below goes through `code()` in
 * `@/test/source-scan`, which has a KNOWN OPEN HOLE tracked in issue #74: a
 * string containing the two characters that open a block comment shields the
 * rest of that region from every scan here. Disclosed rather than carried
 * quietly — a known hole a docblock stopped mentioning is how this one was found.
 */

/**
 * ISSUE #92 — two sentinels, two meanings, asserted rather than reviewed.
 *
 * SPEC-0004 C27 is house doctrine: a **refusal** says *we decided* — calm,
 * expected, and it carries no sentinel. A **fault** says *we could not decide*,
 * and `FIAMORA_SERVER_ERROR` marks an unexpected printed line, which is why
 * `pnpm smoke` fails a run on it. **Tone follows class, never the reverse.**
 *
 * The chain seam enforces this with types: `Refusal` declares `sentinel?: never`
 * so the compiler refuses the mix-up. SPEC-0003's older vocabulary has no
 * refusal type to hang that on — its messages are string keys with a tone — so
 * the property is held here instead, at three layers that fail for different
 * reasons.
 */
describe("issue #92: the platform's two error voices", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  /**
   * LAYER 1 — the channel, at runtime.
   *
   * The sentinel is stamped by exactly one function, so the choice of function
   * IS the classification. This calls both for real and reads what they print,
   * rather than asserting anything about how they are written.
   */
  describe("the reporting channel", () => {
    it("stamps a fault and does NOT stamp a refusal", () => {
      const errors = vi.spyOn(console, "error").mockImplementation(() => {});
      const infos = vi.spyOn(console, "info").mockImplementation(() => {});

      logServerError("platform", "a fault");
      logRefusal("platform", "a decision");

      const faultOutput = errors.mock.calls.flat().join(" ");
      const refusalOutput = infos.mock.calls.flat().join(" ");

      expect(faultOutput, "a fault must carry the sentinel").toContain(SERVER_ERROR_SENTINEL);
      expect(refusalOutput, "a refusal must not").not.toContain(SERVER_ERROR_SENTINEL);
      // And a refusal must not reach console.error at all — the harness watches
      // that stream, so a refusal printed there is a refusal in the fault lane
      // even without the marker.
      expect(errors.mock.calls, "a refusal must not print to console.error").toHaveLength(1);
    });

    it("carries the detail it was given, both ways", () => {
      // A refusal that logged nothing would pass the test above and lose the
      // three fields the typed error existed to carry.
      const infos = vi.spyOn(console, "info").mockImplementation(() => {});
      logRefusal("platform", "publishOffering refused a currency mismatch", {
        offeringCurrency: "USD",
      });
      expect(infos.mock.calls.flat().join(" ")).toContain("currency mismatch");
      expect(JSON.stringify(infos.mock.calls)).toContain("USD");
    });
  });

  /**
   * LAYER 2 — class derived from the EMITTER, compared against the map.
   *
   * This is the anti-mirror half. The question "is this code a fault?" is not
   * answered by a list in this file; it is answered by **what the application
   * does before redirecting to it**. A `?msg=X` reached immediately after a
   * sentinel-logging call is a fault by the app's own construction — the same
   * "the application declares, the net stops guessing" doctrine `@/log` already
   * rests on.
   *
   * So the guard scans the live source for those pairings, then asks the live
   * imported map what tone that code declares. Two independent sources; neither
   * is a copy of the other, and a new fault path added tomorrow is covered
   * without anyone editing this test.
   */
  describe("class follows the emitter", () => {
    /** `?msg=CODE` or `?error=CODE` inside a redirect. */
    const REDIRECT = /redirect\(\s*[`"'][^`"']*[?&](?:msg|error)=([a-z_]+)/g;
    /** The two calls that stamp the sentinel. */
    const STAMPS = /log(?:ServerError|DriverError)\s*\(/;

    /**
     * The lines from a sentinel-logging call to the END OF ITS CATCH BLOCK.
     *
     * BOUNDED AT THE BRACE, and the first version was not — it took a flat
     * six-line window, which walked straight past `}` into the success redirect
     * that follows every one of these actions. It reported `offering_created`
     * and `offering_published` as fault-class, which is the opposite of true.
     *
     * Recorded because it is the failure mode this guard is most exposed to: a
     * scan whose window is wrong produces confident nonsense, and two of its
     * four findings were its own. Stopping at the closing brace is what makes
     * the pairing mean "reached on the fault path" rather than "appears nearby".
     */
    function catchWindow(lines: string[], from: number): string {
      const out: string[] = [];
      // THE BRACE IS THE TERMINATOR; the count is only a runaway bound, and it
      // was 12 — which a mutation proved too small. `code()` strips comment TEXT
      // but keeps the lines, so a stamp separated from its redirect by an
      // eight-line docblock sat 13 lines away and fell outside the window. The
      // guard passed while a refusal was being stamped, which is the exact
      // shape it exists to catch.
      for (const line of lines.slice(from, from + 80)) {
        out.push(line);
        // A bare `}` at any indentation closes the catch. `});` — the end of an
        // argument object — deliberately does not match, or the window would
        // stop inside the log call itself.
        if (line.trim() === "}") break;
      }
      return out.join("\n");
    }

    async function appSources(): Promise<string[]> {
      const files = await sourceFiles(path.join(SRC, "app"));
      return files.filter((f) => !f.split(path.sep).includes("__tests__"));
    }

    it("declares every sentinel-logged redirect target as a fault", async () => {
      const misdeclared: string[] = [];
      let pairingsFound = 0;

      for (const file of await appSources()) {
        const contents = code(await readFile(file, "utf8"));
        const lines = contents.split("\n");

        for (const [index, line] of lines.entries()) {
          if (!STAMPS.test(line)) continue;
          const window = catchWindow(lines, index);
          for (const match of window.matchAll(REDIRECT)) {
            const codeName = match[1] ?? "";
            pairingsFound += 1;
            const declared =
              (BANNERS as Record<string, { tone: string } | undefined>)[codeName]?.tone ??
              (MESSAGES as Record<string, { tone: string } | undefined>)[codeName]?.tone;
            // A code in neither map is not this guard's business — sign-in has
            // its own vocabulary and is out of issue #92's scope.
            if (declared === undefined) continue;
            if (declared !== "fault") {
              misdeclared.push(
                `${path.relative(SRC, file)}: ${codeName} is reached after a sentinel log but declares tone "${declared}"`,
              );
            }
          }
        }
      }

      // NOT VACUOUS. A scan that found no pairings would pass this trivially,
      // and that is precisely how a guard ends up green while its property is
      // unexamined.
      expect(pairingsFound, "sentinel-log → redirect pairings found in src/app").toBeGreaterThan(0);
      expect(misdeclared, "codes whose declared tone contradicts their emitter").toEqual([]);
    });

    it("routes no refusal-toned code through a sentinel log", async () => {
      // The same property from the other side, and it catches what the first
      // test cannot: a NEW refusal code introduced on a sentinel-logged path.
      // Stated separately because the two fail for different reasons and a
      // reader deserves to know which.
      const refusalCodes = new Set(
        [
          ...Object.entries(BANNERS as Record<string, { tone: string }>),
          ...Object.entries(MESSAGES as Record<string, { tone: string }>),
        ]
          .filter(([, v]) => v.tone === "refusal")
          .map(([k]) => k),
      );

      expect(refusalCodes.size, "there must be refusal codes to check").toBeGreaterThan(0);

      const offenders: string[] = [];
      for (const file of await appSources()) {
        const contents = code(await readFile(file, "utf8"));
        const lines = contents.split("\n");
        for (const [index, line] of lines.entries()) {
          if (!STAMPS.test(line)) continue;
          const window = catchWindow(lines, index);
          for (const match of window.matchAll(REDIRECT)) {
            const codeName = match[1] ?? "";
            if (refusalCodes.has(codeName)) {
              offenders.push(`${path.relative(SRC, file)}: refusal ${codeName} after a sentinel log`);
            }
          }
        }
      }

      expect(offenders, "refusal codes emitted on a sentinel-logged path").toEqual([]);
    });
  });

  /**
   * LAYER 3 — every declared tone is renderable, and the three are distinct.
   *
   * The failure this catches is the one a map-reading test cannot see. Both
   * renderers were binary ternaries — `plain`, or else the red box — so
   * `refusal` was never named, it was merely everything that was not plain.
   * Adding `fault` to such a shape changes nothing on screen: the new value
   * silently takes the `else` branch, a fault renders as a refusal, the fix
   * lands and the tests stay green.
   *
   * Asserted against the STYLE TABLES the renderers actually index, which is
   * the live artefact — not against a list of class names written here.
   */
  describe("every class renders as itself", () => {
    it("gives the three tones three distinct renderings, on both surfaces", async () => {
      for (const file of [
        path.join(SRC, "app", "signed-in", "issuance", "_components", "shared.tsx"),
        path.join(SRC, "app", "m", "[slug]", "invest", "_components", "messages.tsx"),
      ]) {
        const contents = code(await readFile(file, "utf8"));
        const table = contents.match(/const TONE_STYLES = \{([\s\S]*?)\} satisfies/);
        expect(table, `${path.basename(file)} must index a total tone table`).not.toBeNull();

        const styles = [...(table?.[1] ?? "").matchAll(/^\s*(\w+):\s*"([^"]*)"/gm)].map((m) => [
          m[1],
          m[2],
        ]);
        const names = styles.map(([n]) => n).sort();
        expect(names, `${path.basename(file)} tone table keys`).toEqual([
          "fault",
          "plain",
          "refusal",
        ]);

        const rendered = styles.map(([, v]) => v);
        expect(
          new Set(rendered).size,
          `${path.basename(file)}: each tone must render distinctly — two tones sharing a style ` +
            `is the binary-ternary bug wearing a table`,
        ).toBe(3);
      }
    });

    it("declares a tone the renderer knows for every message, on both surfaces", async () => {
      // The census, derived from the live maps rather than restated. A message
      // whose tone has no style entry would throw at render time — for that one
      // code, on the one screen that shows it, which is where nobody is looking.
      const known = new Set(["plain", "refusal", "fault"]);
      const unknown: string[] = [];
      for (const [name, map] of [
        ["BANNERS", BANNERS],
        ["MESSAGES", MESSAGES],
      ] as const) {
        for (const [key, value] of Object.entries(map as Record<string, { tone: string }>)) {
          if (!known.has(value.tone)) unknown.push(`${name}.${key}: ${value.tone}`);
        }
      }
      expect(unknown, "messages declaring a tone no renderer handles").toEqual([]);
    });
  });
});
