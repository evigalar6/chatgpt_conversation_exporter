(() => {
"use strict";

// Read one balanced widget at an absolute source offset. Keep the spelling
// and bounds of expressions intact so unsupported widgets can fall back.
const MAX_WIDGET = 128 * 1024;
const MAX_EXPRESSION = 32768;
const MAX_DEPTH = 48;
const MAX_NODES = 4096;
const MAX_ATTRIBUTES = 96;

function check(ok) {
  if (!ok) throw new SyntaxError("Invalid or oversized widget");
}

function parse(source, offset = 0) {
  check(typeof source === "string" && Number.isSafeInteger(offset) && offset >= 0);
  const end = Math.min(source.length, offset + MAX_WIDGET);
  let pos = offset;
  let nodes = 0;

  function space() {
    const start = pos;
    while (pos < end && /\s/.test(source[pos])) pos++;
    return pos !== start;
  }

  function take(token) {
    if (pos + token.length > end || !source.startsWith(token, pos)) return false;
    pos += token.length;
    return true;
  }

  function name() {
    const start = pos;
    check(pos < end && /[a-zA-Z_]/.test(source[pos]));
    while (pos < end && /[\w.:-]/.test(source[pos])) pos++;
    check(pos - start <= 128);
    return source.slice(start, pos);
  }

  // Quoted braces, comparisons, callback bodies and nested template strings
  // are data here. Only match delimiters. No expression is run by this parser.
  function quoted(depth, limit) {
    const quote = source[pos++];
    const start = pos;
    while (pos < limit) {
      const char = source[pos++];
      if (char === quote) return source.slice(start, pos - 1);
      if (char === "\\") pos++;
      if (quote === "`" && char === "$" && source[pos] === "{") {
        pos++;
        balanced("}", depth + 1, limit);
      }
    }
    check(false);
  }

  function balanced(close, depth, limit) {
    check(depth <= MAX_DEPTH);
    while (pos < limit) {
      const char = source[pos++];
      if (char === close) return;
      if (char === "'" || char === '"' || char === "`") {
        pos--;
        quoted(depth, limit);
      } else if (char === "{" || char === "(" || char === "[") {
        balanced(char === "{" ? "}" : char === "(" ? ")" : "]", depth + 1, limit);
      } else if (char === "/" && source[pos] === "*") {
        pos++;
        while (pos < limit && !source.startsWith("*/", pos)) pos++;
        check(pos + 2 <= limit);
        pos += 2;
      } else if (char === "/" && source[pos] === "/") {
        while (pos < limit && !/[\r\n]/.test(source[pos])) pos++;
      } else {
        check(char !== "}" && char !== ")" && char !== "]");
      }
    }
    check(false);
  }

  function braces() {
    check(take("{"));
    const start = pos;
    balanced("}", 0, Math.min(end, start + MAX_EXPRESSION + 1));
    const value = source.slice(start, pos - 1).trim();
    check(value);
    return value;
  }

  function element(depth) {
    const start = pos;
    check(take("<"));
    space();
    const tag = name();
    const attributes = Object.create(null);
    let count = 0;
    let children = [];
    for (;;) {
      const separated = space();
      if (take("/>")) break;
      if (take(">")) {
        const body = sequence(depth + 1);
        check(body.close === "</" + tag + ">");
        children = body.children;
        break;
      }
      check(separated && ++count <= MAX_ATTRIBUTES);
      const key = name();
      check(!Object.hasOwn(attributes, key));
      const afterName = pos;
      space();
      if (!take("=")) {
        attributes[key] = true;
        pos = afterName;
      } else {
        space();
        if (source[pos] === "{") {
          attributes[key] = { expression: braces() };
        } else {
          check(pos < end && /['"]/.test(source[pos]));
          attributes[key] = quoted(0, end);
        }
      }
    }
    return { type: "element", name: tag, attributes, children, start, end: pos };
  }

  function directive(start, value, depth) {
    if (/^@body\s/.test(value)) {
      return { type: "body", value: value.slice(5).trim(), start, end: pos };
    }
    if (/^#each\s/.test(value)) {
      const tail = /\sas\s+([a-zA-Z_$][\w$]*)$/.exec(value);
      check(tail);
      const list = value.slice(5, tail.index).trim();
      check(list);
      const body = sequence(depth + 1);
      check(body.close === "/each");
      return { type: "each", value: list, variable: tail[1], children: body.children, start, end: pos };
    }
    if (/^#if\s/.test(value)) {
      const branches = [];
      let condition = value.slice(3).trim();
      let branchStart = start;
      for (;;) {
        const body = sequence(depth + 1);
        branches.push({ value: condition, children: body.children, start: branchStart, end: body.start });
        if (body.close === "/if") break;
        check(condition !== null);
        const next = /^:else(?:\s+if\s+([\s\S]+))?$/.exec(body.close);
        check(next);
        condition = next[1] ?? null;
        branchStart = body.start;
      }
      return { type: "if", branches, start, end: pos };
    }
    check(!/^[@#:/]/.test(value));
    return { type: "expression", value, start, end: pos };
  }

  // Consume only the current level's closing marker. The caller verifies
  // whether it matches the open element, loop or conditional.
  function sequence(depth) {
    check(depth <= MAX_DEPTH);
    const children = [];
    for (;;) {
      check(pos < end && ++nodes <= MAX_NODES);
      const start = pos;
      if (take("</")) {
        space();
        const tag = name();
        space();
        check(take(">"));
        return { children, close: "</" + tag + ">", start };
      }
      if (source[pos] === "<") {
        children.push(element(depth));
      } else if (source[pos] === "{") {
        const value = braces();
        if (/^[:/]/.test(value)) return { children, close: value, start };
        children.push(directive(start, value, depth));
      } else {
        while (pos < end && source[pos] !== "<" && source[pos] !== "{") pos++;
        children.push({ type: "text", value: source.slice(start, pos), start, end: pos });
      }
    }
  }

  if (source[pos] === "<") return element(0);
  const value = braces();
  check(/^@body\s/.test(value));
  return directive(offset, value, 0);
}

globalThis.__orbitWidgets = Object.freeze({ parse });
})();
