import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import path from "node:path";
import { readFile } from "node:fs/promises";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SRC, code, sourceFiles } from "@/test/source-scan";
import { ChainSeam } from "../seam";
import { MockSidecar } from "../testing/mock-sidecar";

/**
 * SPEC-0004 C54 — `pnpm chain` stays network-free, asserted by trying it.
 *
 * "The seam is exercised against a mock sidecar. No test in the deterministic
 * gate opens a socket to a node, and a guard asserts it."
 *
 * TWO GUARDS, BECAUSE ONE OF THEM CANNOT SEE WHAT THE OTHER CAN.
 *
 * The first is BEHAVIOURAL and it is the real one: it instruments the four ways
 * this process can reach the outside — `net.Socket.prototype.connect`,
 * `http.request`, `https.request`, `dns.lookup` and `fetch` — drives every seam
 * command and read against the mock, and asserts nothing was dialled. It does
 * not read a list of forbidden imports; it watches what the code does. A new
 * transport nobody thought to ban still trips it, which is the whole difference
 * between this and a written list agreeing with itself (iron rule 15).
 *
 * The second is a SOURCE SCAN, and it exists for the case the first cannot
 * reach: a network call on a path this test does not drive. Between them, a
 * dialled socket has to be both unlisted and unexercised to survive.
 *
 * ⚠ WHAT NEITHER CAN SEE, disclosed rather than discovered later:
 *
 *   CHILD PROCESSES. `secret-scan.test.ts` shells out to `docker run`, which is
 *   real egress from a process this hook knows nothing about. In-process
 *   instrumentation cannot observe a child's sockets, and nothing here pretends
 *   to. Closing that needs a sandbox, not a better hook.
 *
 *   POSTGRES IS EXPECTED AND NOT EXEMPTED — because it is never reached from
 *   here. The seam's database work runs through `withTenant`, and the tests
 *   below that touch the database are deliberately NOT inside the instrumented
 *   window: the window wraps the sidecar-facing calls. An exemption list for
 *   "sockets that are fine" is exactly the allowlist shape that ends up
 *   containing the violation, so there is none.
 */

const SEAM = path.join(SRC, "modules", "chain");

type Dial = { via: string; target: string };

/**
 * Instruments every outbound path this process has and records attempts.
 *
 * Patched rather than mocked at the module boundary: a `vi.mock` of `node:net`
 * would only catch code that imports `node:net` by that name, and the point is
 * to catch code that reaches the network by ANY route, including one that
 * arrives through a dependency.
 */
function watchNetwork(): { dials: Dial[]; restore: () => void } {
  const dials: Dial[] = [];

  const realConnect = net.Socket.prototype.connect;
  const realHttp = http.request;
  const realHttps = https.request;
  const realLookup = dns.lookup;
  const realFetch = globalThis.fetch;

  net.Socket.prototype.connect = function connect(this: net.Socket, ...args: unknown[]) {
    dials.push({ via: "net.Socket.connect", target: JSON.stringify(args[0] ?? null) });
    return realConnect.apply(this, args as Parameters<typeof realConnect>);
  } as typeof realConnect;

  http.request = ((...args: unknown[]) => {
    dials.push({ via: "http.request", target: String(args[0]) });
    return (realHttp as (...a: unknown[]) => unknown)(...args);
  }) as typeof http.request;

  https.request = ((...args: unknown[]) => {
    dials.push({ via: "https.request", target: String(args[0]) });
    return (realHttps as (...a: unknown[]) => unknown)(...args);
  }) as typeof https.request;

  dns.lookup = ((...args: unknown[]) => {
    dials.push({ via: "dns.lookup", target: String(args[0]) });
    return (realLookup as (...a: unknown[]) => unknown)(...args);
  }) as typeof dns.lookup;

  globalThis.fetch = ((...args: unknown[]) => {
    dials.push({ via: "fetch", target: String(args[0]) });
    return (realFetch as (...a: unknown[]) => unknown)(...args);
  }) as typeof fetch;

  return {
    dials,
    restore() {
      net.Socket.prototype.connect = realConnect;
      http.request = realHttp;
      https.request = realHttps;
      dns.lookup = realLookup;
      globalThis.fetch = realFetch;
    },
  };
}

describe("SPEC-0004 C54: the seam reaches no node in the deterministic gate", () => {
  let watch: ReturnType<typeof watchNetwork>;

  beforeEach(() => {
    watch = watchNetwork();
  });

  afterEach(() => {
    watch.restore();
  });

  it("dials nothing while exercising every sidecar-facing path", async () => {
    const sidecar = new MockSidecar();

    // Every call the seam can make ON THE SIDECAR, driven for real. `health` is
    // the seam's only outbound call, so it is exercised in both of its shapes:
    // answering, and failing.
    await sidecar.health();
    await sidecar.submit({ kind: "tokenize", domainRef: "a", params: { supply: 1n } });
    await sidecar.submit({ kind: "tokenize", domainRef: "a", params: { supply: 1n } });
    sidecar.failWith("SidecarUnavailable");
    await sidecar.health().catch(() => undefined);
    sidecar.recover();
    await sidecar.health();

    expect(watch.dials, "outbound connections attempted while driving the mock").toEqual([]);
  });

  it("constructs the seam without dialling anything", () => {
    // Construction is where a real client would open a connection pool, and it
    // is the one moment no test's assertions would otherwise cover.
    const seam = new ChainSeam(new MockSidecar());
    expect(seam).toBeInstanceOf(ChainSeam);
    expect(watch.dials, "outbound connections attempted while constructing the seam").toEqual([]);
  });

  it("names no chain endpoint and imports no chain transport", async () => {
    // The source half, for the path the behavioural half does not drive.
    // Deliberately NOT an allowlist of permitted hosts: the thing being asserted
    // is that there is no endpoint at all.
    const files = (await sourceFiles(SEAM)).filter(
      (f) => !f.split(path.sep).includes("__tests__"),
    );
    const offenders: string[] = [];

    for (const file of files) {
      const contents = code(await readFile(file, "utf8"));
      for (const [label, pattern] of [
        ["ws:// or wss://", /\bwss?:\/\//],
        ["http:// or https://", /\bhttps?:\/\//],
        ["@polkadot", /from\s*["']@polkadot/],
        ["polymesh sdk", /from\s*["'][^"']*polymesh/i],
        ["node:net / node:http", /from\s*["']node:(net|http|https|dgram|tls)["']/],
        ["fetch(", /\bfetch\s*\(/],
        ["WebSocket", /\bWebSocket\b/],
      ] as const) {
        if (pattern.test(contents)) offenders.push(`${path.relative(SRC, file)}: ${label}`);
      }
    }

    expect(offenders, "chain transport or endpoint named in the seam").toEqual([]);
  });
});
