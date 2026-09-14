/**
 * THE GATE SAYS WHICH DATABASE IT IS ABOUT TO TOUCH — by name and by source,
 * never by URL.
 *
 * Register item 5(g) of Sitting Five (PR 9b, the architect's §6): with both
 * database URLs present in `.env`, a scratch run that forgot to override them
 * fell through to the shared database SILENTLY, and nothing on the terminal
 * said which database the gate had chosen. The founder's sealed checkpoint
 * database was one forgotten variable away from a replay. So the gate's first
 * database step prints, before it touches anything:
 *
 *     gate database : fiamora_scratch (from the shell)
 *
 * The name, and where the URL came from. Never the URL — it carries a password,
 * and this line lands in every gate log and every pasted report.
 *
 * `process.loadEnvFile` sets only ABSENT keys (measured on Node 24, see the
 * README's scratch-database recipe), so a value that was present BEFORE the
 * load came from the shell; one that appeared only after it came from `.env`.
 * That distinction is the whole point of the line: "from the shell" is the
 * recipe working, "from .env" is the fall-through the seal forbids.
 *
 * Refusing the fall-through (rather than saying it) is PR 10's.
 */

/** The database a URL points at — its path segment, and nothing else. */
export function databaseName(url) {
  const pathname = new URL(url).pathname.replace(/^\//, "");
  return pathname || "(default database)";
}

/**
 * Where a variable came from. `shellValue` is the reading taken BEFORE `.env`
 * was loaded; `loadedValue` the reading after. An empty string in the shell is
 * treated as unset, which is what `loadEnvFile` does too.
 */
export function sourceOf(shellValue, loadedValue) {
  if (shellValue) return "from the shell";
  if (loadedValue) return "from .env";
  return "unset";
}

/** The line itself: `<step> database : <name> (<source>)`. */
export function targetLine(step, url, source) {
  return `${step} database : ${databaseName(url)} (${source})`;
}
