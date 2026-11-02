/**
 * THE SHARED HARNESS — the browser-faithful driving of this app, in one place.
 *
 * `smoke.mjs` and `walkthrough.mjs` both sign a person in and post server-action
 * forms, and that is not two similar chores: it is ONE protocol, most of it
 * subtle. `submitForm` discovers the `$ACTION_ID_…` field React renders, picks
 * between several forms on a page, and carries the form's own hidden inputs the
 * way a browser does. `signInAs` knows the stub provider's two-step shape and
 * that the code arrives on the server's stdout.
 *
 * A SECOND COPY WOULD BE THE MIRROR IRON RULE 15 FORBIDS. Two harnesses driving
 * one app agree with each other forever — including about a form field the app
 * stopped rendering, which is precisely the failure `submitForm`'s hidden-input
 * carrying exists to catch. When sign-in changes, one file changes.
 *
 * A FACTORY RATHER THAN BARE EXPORTS, because these functions close over
 * per-run state: the origin, the server's captured output, and (for smoke) the
 * set of cookie names the app has been SEEN to issue. Passing that state in
 * keeps the functions identical between callers while letting each own its own
 * process.
 */
import { setTimeout as sleep } from "node:timers/promises";

const BOOT_TIMEOUT_MS = 120_000;
const READY_PROBES = 3;
const PROBE_INTERVAL_MS = 500;

export function assert(condition, message) {
  if (!condition) throw new Error(message);
}

export function selectMarkup(html, selectName) {
  const start = html.indexOf(`name="${selectName}"`);
  if (start === -1) return null;
  const open = html.lastIndexOf("<select", start);
  const end = html.indexOf("</select>", start);
  return open === -1 || end === -1 ? null : html.slice(open, end);
}

/**
 * The id in the link a page draws for `text` beneath `prefix` — an entity's
 * row on the entities list, an asset's card on its entity's page (desk chore
 * 4, where the pickers these ids were read from became addresses). Read off
 * the page's own link, as every step reads an id, never assembled: the link's
 * text exactly as React writes it, the href the prefix and one uuid.
 */
export function idLinkedAs(html, prefix, text) {
  const shown = text.replaceAll("&", "&amp;").replaceAll("'", "&#x27;");
  for (const [, href, label] of html.matchAll(/<a [^>]*href="([^"]*)"[^>]*>([^<]*)<\/a>/g)) {
    const id = href.startsWith(prefix) ? href.slice(prefix.length) : "";
    if (label === shown && /^[0-9a-f-]{36}$/.test(id)) return id;
  }
  throw new Error(`no link beneath ${prefix} for "${text}"`);
}

export function optionValueByLabel(html, selectName, label) {
  const select = html.indexOf(`name="${selectName}"`);
  if (select === -1) throw new Error(`no <select name="${selectName}"> on the page`);
  const end = html.indexOf("</select>", select);
  const options = [...html.slice(select, end).matchAll(/<option value="([^"]+)"[^>]*>([^<]*)/g)];
  const match = options.find(([, , text]) => text.includes(label));
  if (!match) {
    throw new Error(
      `no option labelled "${label}" in <select name="${selectName}"> (saw ${options
        .map(([, , t]) => t.trim())
        .join(", ")})`,
    );
  }
  return match[1];
}

/**
 * Every form on the page carries its `$ACTION_ID_…` field — the closure-capture
 * guard (CLAUDE.md, Framework traps).
 *
 * THE TRAP: an inline `"use server"` function that references a value from the
 * enclosing component's scope becomes a BOUND action, and Next then encodes it
 * without the hidden `$ACTION_ID_…` input an unbound form carries. It has cost
 * four debugging rounds, and every one of them started somewhere else entirely,
 * because a browser shows nothing wrong: the page renders, the button is there,
 * and only a harness that selects forms by that field notices.
 *
 * ASSERTED AT THE SYMPTOM, NOT THE CAUSE, deliberately. The cause is "captures
 * an identifier resolving to render scope rather than module scope", which is
 * scope analysis — params, locals, destructuring, shadowing, imports, the object
 * of a member expression. A regex approximating that either flags the eleven
 * correct sites until someone deletes it, or misses the twelfth while staying
 * green. The missing hidden field is the one thing that is unambiguous.
 *
 * WHAT IT DOES NOT COVER, stated so nobody reads more into a green run: only
 * forms present in the states smoke actually visits. A form reachable only from
 * a state this script never reaches is not swept.
 */
export function assertActionsUnbound(html, where) {
  const forms = html.split("<form").slice(1);
  forms.forEach((rest, i) => {
    const tag = rest.slice(0, rest.indexOf(">") + 1);
    const body = rest.slice(0, rest.indexOf("</form>"));

    // ONLY server-action forms. A plain form posting to a route handler — the
    // sign-out button is one — carries no action id and never should, so
    // sweeping it would make this guard cry wolf on correct code and get itself
    // deleted. The two are distinguishable in the rendered HTML, measured
    // rather than assumed:
    //
    //   server action  action="" encType="multipart/form-data" method="POST"
    //   plain form     action="/api/auth/sign-out" method="post"
    //
    // The empty action is the marker. A BOUND action renders it too — that is
    // exactly the case being caught — while a plain form always names a path.
    if (!tag.includes('action=""')) return;

    assert(
      body.includes("$ACTION_ID_"),
      `form #${i + 1} on ${where} carries no $ACTION_ID_ field — its action is BOUND, ` +
        "which means it closes over a render value. Resolve that value inside the action.",
    );
  });
}

/**
 * Binds the driving functions to one run's origin, server output and cookie ledger.
 *
 * `readOutput` returns everything the server has printed so far — a function
 * rather than a string because the buffer grows as the run proceeds, and a
 * snapshot passed once would go stale before the first sign-in code appeared.
 *
 * `noteCookies` is called with every Set-Cookie list this harness inspects.
 * smoke uses it to build the ledger its sign-out check asserts against — a list
 * of cookie names written in the harness would agree with itself forever, which
 * is the defect that check exists to catch. The walkthrough passes nothing.
 *
 * `isAlive` lets `waitForBoot` fail fast when the child process has already
 * exited, instead of probing a port nothing is listening on for two minutes.
 */
export function createHarness({ origin, readOutput = () => "", noteCookies, isAlive = () => true }) {
  /**
   * Blocks until the server is STABLY SERVING, or fails loud.
   *
   * A GATE, NOT A DELAY, AND NOT A RETRY. The distinction this slice is built on:
   * polling a readiness surface before the run begins is a gate; re-running an
   * assertion until it goes green is a lie. Nothing below retries an assertion,
   * and nothing sleeps for a fixed guess at how long a boot takes.
   *
   * WHY THREE PROBES AND NOT ONE. There was already a gate here, and it was not
   * enough: it returned on the FIRST answer, which proves "it replied once", not
   * "it is serving". #81's chain saw `pnpm smoke` exit 1 with `fetch failed`
   * immediately after boot — a connection-level failure, raised after the old gate
   * had already returned — and two consecutive re-runs passed clean. A server that
   * answers one probe and then drops the socket satisfied the old guarantee.
   *
   * So the claim this makes is exactly: STABLY SERVING ACROSS THREE PROBE
   * INTERVALS. Not "ready", which would be a stronger claim than three probes can
   * support.
   *
   * `Connection: close` on every probe so the gate asks for a socket it does not
   * leave behind. The probes exist to answer a question, not to warm a pool, and
   * a probe socket the first real request might inherit is a way for the gate's
   * own success to become the next call's failure. Measured: the header is sent
   * and arrives (the server sees `close`, not `keep-alive`). NOT measured, and so
   * not claimed: whether the driver would otherwise have reused it here — asking
   * for `close` removes the question rather than answering it.
   *
   * RESIDUAL, STATED RATHER THAN CLAIMED AWAY: the chain boots `next dev` (MODE is
   * `start` only under `--start`, which no chain script passes). A dev server may
   * legitimately restart itself on first compile, so this MITIGATES the race
   * rather than killing it. If `fetch failed` recurs across the three chains, this
   * reopens. Under a production build the same symptom would be the APP dropping a
   * connection after three stable probes, which is something the chain SHOULD go
   * red on — that path arrives with the deploy slice (#60).
   */
  async function waitForBoot() {
    const started = Date.now();
    const deadline = started + BOOT_TIMEOUT_MS;
    let consecutive = 0;

    while (Date.now() < deadline) {
      const exited = isAlive();
      if (exited !== true) throw new Error(`server exited with code ${exited}`);
      try {
        // Any HTTP answer means it is listening; status is checked by the caller.
        await fetch(`${origin}/sign-in`, { headers: { connection: "close" } });
        if (++consecutive >= READY_PROBES) return;
      } catch {
        // One refusal resets the count: three CONSECUTIVE answers is the claim,
        // and a server that flaps has not made it.
        consecutive = 0;
      }
      await sleep(PROBE_INTERVAL_MS);
    }

    const elapsed = Date.now() - started;
    throw new Error(
      `server did not serve ${READY_PROBES} consecutive probes within ${BOOT_TIMEOUT_MS}ms ` +
        `(gave up after ${elapsed}ms, ${consecutive} consecutive at the end). ` +
        `Last of its own output:\n${readOutput().trimEnd().split("\n").slice(-12).join("\n")}`,
    );
  }

  /**
   * Submits a server-action form the way a browser with JavaScript disabled does:
   * a multipart POST back to the same URL, carrying the hidden `$ACTION_ID_…`
   * field React renders into the form.
   *
   * Driving forms this way rather than calling the modules directly is the point.
   * Sign-in and marketplace creation are both server actions with no JSON route
   * behind them, so this is the only path that exercises the cookies, the tenant
   * derivation and the redirects together.
   *
   * `formUrl` is where the form posts back to — the page it was rendered on.
   */
  async function submitForm(html, cookie, fields, formUrl = "/sign-in", formIndex = 0) {
    // `formIndex` picks between multiple server-action forms on one page — the
    // code screen carries three (submit, resend, abandon), and they are told
    // apart only by their action ids, in document order.
    //
    // It may also be `{ near: "text" }`, which picks the action owning the form
    // that contains that text. The issuance page grows and shrinks forms as the
    // chain fills in — publishing a draft inserts one ahead of the create form —
    // so a positional index there would silently submit the wrong thing the
    // moment the page changed shape.
    const matches = [...html.matchAll(/name="(\$ACTION_ID_[a-z0-9]+)"/g)];
    let actionId;
    // WHERE THE CHOSEN FORM'S ACTION FIELD SITS — its form's body starts there.
    // Not `html.indexOf(actionId)`: one action can serve several forms (SPEC-0005
    // W1's Affirm, Refuse and Hold all post `actOnCase`), and the first
    // occurrence of its id is the FIRST such form, whichever one was picked —
    // so a Hold was posted with Affirm's hidden `act` (the W1 review's #7).
    let actionAt;

    if (formIndex && typeof formIndex === "object" && formIndex.near) {
      const marker = html.indexOf(formIndex.near);
      if (marker === -1) {
        throw new Error(`"${formIndex.near}" is not on the page at ${formUrl}`);
      }
      // The hidden action field is emitted at the top of its own form, so the
      // owning action is the last one declared before the marker.
      const before = matches.filter((m) => m.index < marker);
      const owning = before.length ? before[before.length - 1] : undefined;
      actionId = owning?.[1];
      actionAt = owning?.index;
      if (!actionId) {
        throw new Error(`no server action precedes "${formIndex.near}" at ${formUrl}`);
      }
    } else {
      const unique = [...new Set(matches.map((m) => m[1]))];
      actionId = unique[formIndex];
      if (!actionId) {
        throw new Error(
          `no server-action field #${formIndex} in the form at ${formUrl} (found ${unique.length})`,
        );
      }
      actionAt = html.indexOf(actionId);
    }

    const body = new FormData();
    body.set(actionId, "");

    // Carry the form's own hidden inputs, as a browser does.
    //
    // Not convenience — it is what stops a check from being vacuous. The sign-in
    // fork depends on a hidden `flow` field surviving two round trips, and when
    // smoke supplied that value itself the field could have been absent from the
    // markup entirely and every assertion would still have passed, while a real
    // invitee fell through to the issuer path. A test may drive a form; it may not
    // supply the form's own parts.
    const formEnd = html.indexOf("</form>", actionAt);
    const formBody = formEnd === -1 ? "" : html.slice(actionAt, formEnd);
    for (const [, name, value] of formBody.matchAll(
      /<input[^>]*type="hidden"[^>]*name="([^"]+)"[^>]*value="([^"]*)"/g,
    )) {
      if (!name.startsWith("$ACTION_ID_")) body.set(name, value);
    }

    for (const [key, value] of Object.entries(fields)) body.set(key, value);

    const response = await fetch(`${origin}${formUrl}`, {
      method: "POST",
      headers: cookie ? { cookie } : {},
      body,
      redirect: "manual",
    });

    // getSetCookie(), not get(): a response may set more than one cookie — the
    // code step issues a session AND clears the pending attempt — and get() joins
    // them into one string in which no single cookie's attributes can be read.
    const cookies = response.headers.getSetCookie();

    // A server action's redirect arrives as a header on the 303 for the no-JS
    // path; on the RSC path it is in the streamed payload instead.
    const header = response.headers.get("location");
    if (header) return { status: response.status, location: header, cookies };

    const text = await response.text();
    // The addresses the actions redirect to: an operator's page beneath its slug — any of the tree's
    // since desk chore 4, the entities, an asset and its tab, the library, the form pages — the console's
    // pages (R1a: New operator's act lands on the operators page or back on its form), or sign-in.
    const inline = text.match(/\/(?:o\/[a-z0-9-]+(?:\/[a-z0-9-]+)+|console(?:\/[a-z0-9-]+)*|sign-in)\?[a-z_0-9=&-]+/);
    if (inline) return { status: response.status, location: inline[0], cookies };
    throw new Error(`the form at ${formUrl} returned ${response.status} with no redirect`);
  }

  function cookieNamed(cookies, name) {
    for (const line of cookies) {
      const base = line.split("=")[0].replace(/^__Host-/, "");
      if (base.startsWith("fiamora_")) noteCookies?.(base);
    }
    return cookies.find((line) => line.startsWith(name) || line.startsWith(`__Host-${name}`));
  }

  /**
   * `from` is where in the captured output to start looking. Without it a second
   * sign-in would match the FIRST user's code, redeem it, and silently assert
   * everything about the wrong session.
   */
  async function waitForCode(from = 0) {
    const deadline = Date.now() + 30_000;
    while (Date.now() < deadline) {
      // {4,10}, not {6}: the length belongs to the provider. Cognito sends eight.
      const match = readOutput().slice(from).match(/\[auth:stub\] sign-in code for \S+\s+([0-9]{4,10})/);
      if (match) return match[1];
      await sleep(250);
    }
    throw new Error("no sign-in code appeared in the server output within 30s");
  }

  /**
   * Drives both sign-in steps for `address` and returns its session cookie and
   * where the completion sent it — the `Location` is how a caller learns the
   * slug of a desk sign-in just provisioned (desk chore 1, addendum 1 item 2).
   */
  async function signInAs(address) {
    const from = readOutput().length;
    const form = await (await fetch(`${origin}/sign-in`)).text();

    const started = await submitForm(form, "", { email: address });
    const pending = cookieNamed(started.cookies, "fiamora_pending");
    assert(pending !== undefined, `no pending cookie issued for ${address}`);
    const pendingValue = pending.split(";")[0];

    const code = await waitForCode(from);
    const codeForm = await (
      await fetch(`${origin}/sign-in?sent=1`, { headers: { cookie: pendingValue } })
    ).text();

    const completed = await submitForm(codeForm, pendingValue, { code });
    const session = cookieNamed(completed.cookies, "fiamora_session");
    assert(session !== undefined, `no session cookie issued for ${address}`);
    return { cookie: session.split(";")[0], location: completed.location };
  }
  return { waitForBoot, submitForm, cookieNamed, waitForCode, signInAs };
}
