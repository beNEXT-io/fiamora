/**
 * A CHECK ASKS WHAT A PERSON SEES — GATE CHORE 3 (R-30, R-33; the order §0.9;
 * addendum 1, §B and A1).
 *
 * Under `next dev` a page's source carries a Flight payload: the values a
 * server component awaited, and debug data carried over from the request
 * before. A search of the whole response therefore passes on text no reader
 * sees (R-33: the denomination line, removed, still found as a prop) and fails
 * on text no reader sees (R-30: the decided case's id, sitting in the payload
 * as the previous request's `searchParams`). So a check about what a page SAYS
 * asks the markup — `says`, `markupOf`, `casesListedOf` — and only a check
 * about what a page LEAKS asks the whole source, through a source reader whose
 * call names its reason at the site.
 *
 * ASKED OF THE TREE (rule 15): `smoke.mjs` is read by TypeScript's own parser
 * and checker, never by line patterns, and a page is FOUND, not named — the
 * smoke keeps no naming convention for its pages. A page is:
 *  - a response's `.text()`;
 *  - what a function of the smoke's returns when it returns one (`readPage`,
 *    `pageAs`, `seatsOf`, … — found by this rule, never listed here);
 *  - a cut of one: `.slice`, `.trim`, `selectMarkup`'s cut, a piece of
 *    `.split(…)` and the row an iteration over those pieces is handed;
 *  - a parameter handed one at any call site.
 * A reader's answer is no raw page.
 *
 * THE RULE, three halves:
 *  1. A text search of a page — `includes`, `indexOf`, `lastIndexOf`,
 *     `startsWith`, `endsWith`, `match`, `matchAll`, `search`, or a pattern's
 *     `test`/`exec` handed a page — fails unless its pattern is MARKUP-ONLY BY
 *     ITS OWN SPELLING: a literal holding `<`, `>`, `&`, or `="` before more
 *     text. Next writes every payload chunk through `htmlEscapeJsonString`
 *     (`use-flight-response.js`), so inside the payload's scripts those three
 *     never appear and every quote is `\"`: such a pattern can match the markup
 *     alone (measured three ways on a live run, the reading of 27 Oct, §0.1).
 *     EVERY search counts, not only those inside an `assert(`: a check can live
 *     in the extraction that feeds an assert (a row picked by a text predicate,
 *     a list parsed for a message).
 *  2. A page handed to any function that is neither the smoke's own (followed),
 *     a reader, `assert` itself, nor one of the HARNESS functions named below,
 *     fails: the page went somewhere this test cannot see read.
 *  3. Every call of a source reader names its reason at the site — a comment
 *     `[source: <reason>]` before the statement — from the closed list below,
 *     and each reason's count is asserted: a new exception is an edit to this
 *     file, never a line a reviewer has to notice. The marker, not a line
 *     number: a list of lines is a hand-kept mirror that every edit above it
 *     breaks (rule 15).
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const here = path.dirname(fileURLToPath(import.meta.url));
const SMOKE = path.resolve(here, "..", "smoke.mjs");

/** What a person sees: the markup. A page through one of these is no longer raw. */
const MARKUP_READERS = ["says", "markupOf", "casesListedOf"];
/** What the page carries: the source, decoded and re-joined. Each call names its reason. */
const SOURCE_READERS = ["sourceSays", "drawsMenu", "pageSource", "flightOf", "investorVocabularyLeaks"];

/**
 * THE HARNESS FUNCTIONS HANDED A PAGE AND NOT FOLLOWED THERE — this test's
 * stated limit (addendum 1, §B: so that one more is an edit to this file). Each
 * reads the page by tags and attributes the payload cannot spell
 * (`_harness.mjs`). The reading named four; the tree hands a page to five —
 * `submitForm` reads its form's fields too.
 */
const HARNESS = {
  submitForm: "the form's own fields, by `name=\"…\"` — `$ACTION_ID_`, the hidden inputs, the marker before `near`",
  assertActionsUnbound: "the page cut at `<form`, each form's `action=\"\"` and its `$ACTION_ID_` field",
  idLinkedAs: "`<a …href=\"…\">label</a>`, the label as React writes it",
  selectMarkup: "the cut from `<select` to `</select>` around `name=\"…\"`",
  optionValueByLabel: "`<option value=\"…\">` inside the named `<select>`",
};

/**
 * THE CLOSED LIST: why a check reads the source, and how many sites say so.
 * Gate chore 3 made the fourth (addendum 1, A1).
 */
const REASONS = {
  "a 404": {
    count: 15,
    why: "a 404 under `next dev` draws nothing in markup — its sentence, and for a person with standing its shell, live in the payload alone (desk chore 4; the `/m` 404's measured in gate chore 3; the evidence page's and the Tokenize page's by state, desk chore 7; the refuse page once our half is done, the complete page once nothing is owed, an act off the closed list, desk chore 8a; an exception's act off its list or refused by its status, one site in a loop, desk chore 8b)",
  },
  P43: { count: 4, why: "a token in the payload is the leak, and the dev cookie-jar carve-out must leave the rest standing (P43)" },
  P44: { count: 1, why: "a session value in the payload is the leak (P44)" },
  "the investor sweep": { count: 1, why: "the operator's vocabulary anywhere in the investor's page is the leak (P39, C52; rule 30)" },
  "what must not reach the wire": {
    count: 10,
    why: "rule 19: the payload is published, so a Postgres message, a UUID, a status, a path, a reason code, a draft or an entity there is the defect",
  },
};

const SEARCHES = new Set(["includes", "indexOf", "lastIndexOf", "startsWith", "endsWith", "match", "matchAll", "search"]);
const CUTS = new Set(["slice", "substring", "trim", "trimStart", "trimEnd"]);
const ITERATIONS = new Set(["find", "findLast", "filter", "some", "every", "map", "forEach", "findIndex"]);
const MARKER = /\[source: ([^\]]+)\]/;

/** `<`, `>`, `&`, or `="` before more text: the payload's scripts can spell none of them. */
const markupOnlyText = (text) => /[<>&]/.test(text) || /="[\s\S]/.test(text);

function analyse(file) {
  const program = ts.createProgram([file], {
    allowJs: true,
    checkJs: false,
    noEmit: true,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    resolveJsonModule: true,
  });
  const checker = program.getTypeChecker();
  const sf = program.getSourceFile(file);
  if (!sf) throw new Error(`the parser did not load ${file}`);
  const text = sf.getFullText();
  const lineOf = (node) => sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
  const visit = (fn) => (function walk(node) { fn(node); ts.forEachChild(node, walk); })(sf);

  const unwrap = (node) => {
    let e = node;
    while (e && (ts.isParenthesizedExpression(e) || ts.isAwaitExpression(e) || ts.isNonNullExpression(e))) e = e.expression;
    return e;
  };
  /** Where an identifier was bound, in this file — the checker's answer, never a name. */
  const declOf = (id) => {
    const declaration = checker.getSymbolAtLocation(id)?.declarations?.[0];
    return declaration && declaration.getSourceFile() === sf ? declaration : null;
  };
  const functionOf = (declaration) => {
    if (!declaration) return null;
    if (ts.isFunctionDeclaration(declaration)) return declaration;
    if (ts.isVariableDeclaration(declaration) && declaration.initializer) {
      const init = unwrap(declaration.initializer);
      if (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) return init;
    }
    return null;
  };
  const readers = new Set([...MARKUP_READERS, ...SOURCE_READERS]);

  const pages = new Set(); // declarations holding a page, or a cut of one
  const pieces = new Set(); // declarations holding a page's `.split(…)`
  const pageFunctions = new Set(); // the smoke's functions that return a page

  /** "page", "pieces" or null — what an expression holds. */
  function kindOf(node) {
    const e = unwrap(node);
    if (!e) return null;
    if (ts.isIdentifier(e)) {
      const declaration = declOf(e);
      return declaration && pages.has(declaration) ? "page" : declaration && pieces.has(declaration) ? "pieces" : null;
    }
    if (ts.isConditionalExpression(e)) return kindOf(e.whenTrue) ?? kindOf(e.whenFalse);
    if (ts.isBinaryExpression(e) && [ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.BarBarToken].includes(e.operatorToken.kind)) {
      return kindOf(e.left) ?? kindOf(e.right);
    }
    if (ts.isElementAccessExpression(e)) return kindOf(e.expression) === "pieces" ? "page" : null;
    if (ts.isArrayLiteralExpression(e)) return e.elements.some((el) => ts.isSpreadElement(el) && kindOf(el.expression) === "pieces") ? "pieces" : null;
    if (ts.isCallExpression(e)) {
      const callee = e.expression;
      if (ts.isIdentifier(callee)) {
        if (readers.has(callee.text)) return null; // a reader's answer is no raw page
        if (callee.text === "selectMarkup" && kindOf(e.arguments[0]) === "page") return "page";
        const fn = functionOf(declOf(callee));
        return fn && pageFunctions.has(fn) ? "page" : null;
      }
      if (ts.isPropertyAccessExpression(callee)) {
        const method = callee.name.text;
        if (method === "text" && e.arguments.length === 0) return "page"; // a response's body
        const receiver = kindOf(callee.expression);
        if (receiver === "page" && CUTS.has(method)) return "page";
        if (receiver === "page" && method === "split") return "pieces";
        if (receiver === "pieces" && (method === "slice" || method === "filter")) return "pieces";
        if (receiver === "pieces" && (method === "find" || method === "findLast" || method === "at")) return "page";
      }
    }
    return null;
  }
  function returnsPage(fn) {
    if (ts.isArrowFunction(fn) && !ts.isBlock(fn.body)) return kindOf(fn.body) === "page";
    let found = false;
    (function walk(node) {
      if (ts.isReturnStatement(node) && node.expression && kindOf(node.expression) === "page") found = true;
      if (node === fn || !ts.isFunctionLike(node)) ts.forEachChild(node, walk);
    })(fn);
    return found;
  }

  // THE FIXED POINT: bindings, assignments, returns, parameters and rows, until nothing new is a page.
  for (let changed = true; changed; ) {
    changed = false;
    const mark = (set, node) => {
      if (node && !set.has(node)) {
        set.add(node);
        changed = true;
      }
    };
    visit((node) => {
      if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
        const kind = kindOf(node.initializer);
        if (kind === "page") mark(pages, node);
        if (kind === "pieces") mark(pieces, node);
      }
      if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isIdentifier(node.left)) {
        if (kindOf(node.right) === "page") mark(pages, declOf(node.left));
      }
      if ((ts.isFunctionDeclaration(node) || ts.isArrowFunction(node) || ts.isFunctionExpression(node)) && returnsPage(node)) mark(pageFunctions, node);
      if (ts.isCallExpression(node)) {
        const callee = node.expression;
        if (ts.isIdentifier(callee) && !readers.has(callee.text)) {
          const fn = functionOf(declOf(callee));
          if (fn) node.arguments.forEach((arg, i) => kindOf(arg) === "page" && mark(pages, fn.parameters[i]));
        }
        if (ts.isPropertyAccessExpression(callee) && ITERATIONS.has(callee.name.text) && kindOf(callee.expression) === "pieces") {
          const fn = node.arguments[0];
          if (fn && (ts.isArrowFunction(fn) || ts.isFunctionExpression(fn))) mark(pages, fn.parameters[0]);
        }
      }
    });
  }

  // MARKUP-ONLY BY ITS OWN SPELLING.
  const literalText = (node) => {
    const e = unwrap(node);
    if (!e) return null;
    if (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) return e.text;
    if (ts.isTemplateExpression(e)) return e.head.text + e.templateSpans.map((span) => `\u0001${span.literal.text}`).join("");
    return null;
  };
  /** A pattern's source, its literal characters alone: classes and escapes dropped, but an escaped `<`, `>`, `&`, `"` or `=` kept. */
  const regexLiterals = (source) => {
    let out = "";
    for (let i = 0, inClass = false; i < source.length; i += 1) {
      const ch = source[i];
      if (ch === "\\") {
        const next = source[i + 1] ?? "";
        i += 1;
        if (!inClass) out += '<>&"='.includes(next) ? next : "\u0002";
        continue;
      }
      if (inClass) {
        if (ch === "]") inClass = false;
        continue;
      }
      if (ch === "[") {
        inClass = true;
        out += "\u0002";
        continue;
      }
      out += ch;
    }
    return out;
  };
  const markupOnlyPattern = (node) => {
    const e = unwrap(node);
    if (!e) return false;
    if (ts.isRegularExpressionLiteral(e)) return markupOnlyText(regexLiterals(e.text.slice(1, e.text.lastIndexOf("/"))));
    if (ts.isNewExpression(e) && ts.isIdentifier(e.expression) && e.expression.text === "RegExp" && e.arguments?.[0]) {
      const source = literalText(e.arguments[0]);
      return source !== null && markupOnlyText(regexLiterals(source));
    }
    const literal = literalText(e);
    return literal !== null && markupOnlyText(literal);
  };

  const sourceLine = (node) => `${lineOf(node)}: ${node.getText(sf).replace(/\s+/g, " ").slice(0, 110)}`;
  const insideReaderDefinition = (node) => {
    for (let n = node.parent; n; n = n.parent) {
      if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && readers.has(n.name.text)) return true;
      if (ts.isFunctionDeclaration(n) && n.name && readers.has(n.name.text)) return true;
    }
    return false;
  };
  const markerOf = (node) => {
    let statement = node;
    while (statement && !ts.isStatement(statement)) statement = statement.parent;
    if (!statement) return null;
    for (const range of ts.getLeadingCommentRanges(text, statement.getFullStart()) ?? []) {
      const found = MARKER.exec(text.slice(range.pos, range.end));
      if (found) return found[1];
    }
    return null;
  };

  const searches = [];
  const handed = [];
  const sites = [];
  visit((node) => {
    if (!ts.isCallExpression(node)) return;
    const callee = node.expression;
    // 1 · A TEXT SEARCH OF A PAGE.
    if (ts.isPropertyAccessExpression(callee)) {
      const method = callee.name.text;
      if (SEARCHES.has(method) && kindOf(callee.expression) === "page" && !markupOnlyPattern(node.arguments[0])) searches.push(sourceLine(node));
      if ((method === "test" || method === "exec") && kindOf(node.arguments[0]) === "page" && !markupOnlyPattern(callee.expression)) searches.push(sourceLine(node));
    }
    // 2 · A PAGE HANDED SOMEWHERE THIS TEST CANNOT SEE IT READ.
    if (node.arguments.some((arg) => kindOf(arg) === "page")) {
      const name = ts.isIdentifier(callee) ? callee.text : null;
      const searchOfIt = ts.isPropertyAccessExpression(callee) && ["test", "exec"].includes(callee.name.text);
      const own = name !== null && functionOf(declOf(callee)) !== null;
      if (!searchOfIt && !own && !(name !== null && (readers.has(name) || name in HARNESS || name === "assert"))) handed.push(sourceLine(node));
    }
    // 3 · A SOURCE READER'S CALL, AND THE REASON ITS SITE NAMES.
    if (ts.isIdentifier(callee) && SOURCE_READERS.includes(callee.text) && !insideReaderDefinition(node)) {
      sites.push({ line: lineOf(node), call: callee.text, reason: markerOf(node) });
    }
  });

  const pageFunctionNames = [...pageFunctions]
    .map((fn) => (fn.name ? fn.name.text : ts.isVariableDeclaration(fn.parent) && ts.isIdentifier(fn.parent.name) ? fn.parent.name.text : null))
    .filter(Boolean);
  return { searches, handed, sites, pages: pages.size, pageFunctionNames };
}

describe("smoke.mjs — every check about what a page says asks the markup (gate chore 3)", () => {
  const found = analyse(SMOKE);

  it("finds the smoke's pages by data flow — the guard of the guard: a parser that found nothing would agree with everything", () => {
    expect(found.pages, "pages found").toBeGreaterThan(100);
    expect(found.pageFunctionNames).toEqual(expect.arrayContaining(["readPage", "pageAs", "seatsOf", "readAwaiting", "readAudit", "mainOf"]));
  });

  it("searches no page as raw text — every search through a reader, or by a pattern only markup can spell", () => {
    expect(found.searches, `${found.searches.length} raw text searches of a page:\n${found.searches.join("\n")}`).toEqual([]);
  });

  it("hands no page to a function it does not follow, read or name", () => {
    expect(found.handed, `a page handed where nothing here sees it read:\n${found.handed.join("\n")}`).toEqual([]);
  });

  it("names the reason at every source reader's site, from the closed list, each reason's count asserted", () => {
    const unnamed = found.sites.filter((site) => site.reason === null).map((site) => `${site.line}: ${site.call}`);
    const unknown = found.sites.filter((site) => site.reason !== null && !(site.reason in REASONS)).map((site) => `${site.line}: [source: ${site.reason}]`);
    expect(unnamed, `${unnamed.length} source reads with no reason named:\n${unnamed.join("\n")}`).toEqual([]);
    expect(unknown, `reasons outside the closed list:\n${unknown.join("\n")}`).toEqual([]);
    const counts = Object.fromEntries(Object.keys(REASONS).map((reason) => [reason, found.sites.filter((site) => site.reason === reason).length]));
    expect(counts).toEqual(Object.fromEntries(Object.entries(REASONS).map(([reason, { count }]) => [reason, count])));
  });
});
