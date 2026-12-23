(() => {
"use strict";

// Small expression grammar for static widget data. Nothing in the input is
// compiled as JavaScript. The only names in scope come from the caller's Map.
const MAX_CHARS = 32768;
const MAX_DEPTH = 32;
const MAX_NODES = 4096;
const precedence = new Map([
  ["||", 1], ["&&", 2], ["===", 3], ["!==", 3],
  ["<", 4], [">", 4], ["<=", 4], [">=", 4],
  ["+", 5], ["-", 5], ["*", 6], ["/", 6], ["%", 6]
]);

function check(ok) {
  if (!ok) throw new SyntaxError("Unsupported or oversized widget expression");
}

function keyOf(value) {
  check(typeof value === "string" || Number.isSafeInteger(value));
  const key = String(value);
  check(key !== "__proto__" && key !== "constructor" && key !== "prototype");
  return key;
}

function read(record, key) {
  check(record !== null && (typeof record === "object" || typeof record === "string"));
  const field = Object.getOwnPropertyDescriptor(record, keyOf(key));
  check(field && Object.hasOwn(field, "value"));
  return field.value;
}

function scalar(value) {
  check(value === null || Number.isFinite(value) || typeof value === "boolean"
    || (typeof value === "string" && value.length <= MAX_CHARS));
  return value;
}

// Count expanded references, too: repeated declarations such as [prev, prev]
// must not build a seemingly small value that explodes on serialization.
function validateResult(value) {
  let remaining = MAX_CHARS;
  let nodes = MAX_NODES;
  function visit(item, depth) {
    check(--nodes >= 0 && depth <= MAX_DEPTH);
    if (item === null || typeof item !== "object") {
      if (typeof scalar(item) === "string") remaining -= item.length;
    } else {
      check(Array.isArray(item) || [null, Object.prototype].includes(Object.getPrototypeOf(item)));
      for (const key of Object.keys(item)) {
        remaining -= key.length;
        visit(read(item, key), depth + 1);
      }
    }
    check(remaining >= 0);
  }
  visit(value, 0);
  return value;
}

function binary(op, left, right) {
  scalar(left);
  scalar(right);
  switch (op) {
    case "===": return left === right;
    case "!==": return left !== right;
    case "&&": return left && right;
    case "||": return left || right;
    case "<": return left < right;
    case ">": return left > right;
    case "<=": return left <= right;
    case ">=": return left >= right;
    case "+": return scalar(left + right);
    case "-": return scalar(left - right);
    case "*": return scalar(left * right);
    case "/": return scalar(left / right);
    case "%": return scalar(left % right);
  }
}

function evaluate(source, env = new Map()) {
  check(typeof source === "string" && source.length <= MAX_CHARS);
  let pos = 0;
  let budget = MAX_NODES;

  function skipSpace() {
    while (/\s/.test(source[pos] || "")) pos++;
  }

  function match(pattern) {
    skipSpace();
    pattern.lastIndex = pos;
    const result = pattern.exec(source);
    if (result) pos = pattern.lastIndex;
    return result?.[0];
  }

  function take(token) {
    skipSpace();
    if (!source.startsWith(token, pos)) return false;
    pos += token.length;
    return true;
  }

  function expect(token) {
    check(take(token));
  }

  function identifier() {
    return keyOf(match(/[A-Za-z_$][\w$]*/y));
  }

  function quoted(depth) {
    const quote = source[pos++];
    let result = "";
    while (pos < source.length) {
      const char = source[pos++];
      if (char === quote) return result;
      if (quote === "`" && char === "$" && source[pos] === "{") {
        pos++;
        result += scalar(expression(depth + 1));
        expect("}");
      } else if (char === "\\") {
        const escape = source[pos++];
        if (escape === "u") {
          const hex = source.slice(pos, pos + 4);
          check(/^[a-f\d]{4}$/i.test(hex));
          result += String.fromCharCode(parseInt(hex, 16));
          pos += 4;
        } else {
          check(escape && "\\/\"'`$nrtbf".includes(escape));
          result += ({ n: "\n", r: "\r", t: "\t", b: "\b", f: "\f" })[escape] ?? escape;
        }
      } else {
        result += char;
      }
      check(result.length <= MAX_CHARS);
    }
    check(false);
  }

  function atom(depth) {
    if (take("(")) {
      const value = expression(depth + 1);
      expect(")");
      return value;
    }
    if (take("!")) return !scalar(expression(depth + 1, 7));
    if (take("-")) return scalar(-scalar(expression(depth + 1, 7)));
    if (take("[")) {
      const items = [];
      while (!take("]")) {
        items.push(expression(depth + 1));
        if (!take(",")) { expect("]"); break; }
      }
      return items;
    }
    if (take("{")) {
      const fields = Object.create(null);
      while (!take("}")) {
        const key = /['"]/.test(source[pos]) ? keyOf(quoted(depth)) : identifier();
        expect(":");
        fields[key] = expression(depth + 1);
        if (!take(",")) { expect("}"); break; }
      }
      return fields;
    }
    if (/['"`]/.test(source[pos])) return quoted(depth);
    const number = match(/(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y);
    if (number) return scalar(Number(number));
    const name = identifier();
    if (name === "true") return true;
    if (name === "false") return false;
    if (name === "null") return null;
    check(env.has(name));
    return env.get(name);
  }

  function member(value, depth) {
    if (take("[")) {
      const key = expression(depth + 1);
      expect("]");
      return read(value, key);
    }
    expect(".");
    const key = identifier();
    if (!take("(")) return read(value, key);
    // Only these two formatting operations, always on primitives.
    if (key === "toFixed" && Number.isFinite(value)) {
      if (take(")")) return value.toFixed();
      const digits = expression(depth + 1);
      expect(")");
      check(Number.isInteger(digits) && digits >= 0 && digits <= 20);
      return value.toFixed(digits);
    }
    check(key === "replace" && typeof value === "string");
    const from = expression(depth + 1);
    expect(",");
    const to = expression(depth + 1);
    expect(")");
    check(typeof from === "string" && typeof to === "string" && !to.includes("$"));
    return scalar(value.replace(from, to));
  }

  function expression(depth, min = 0) {
    check(depth <= MAX_DEPTH && --budget >= 0);
    let value = atom(depth);
    for (;;) {
      skipSpace();
      if (source[pos] !== "[" && source[pos] !== ".") break;
      check(--budget >= 0);
      value = member(value, depth);
    }
    for (;;) {
      const start = pos;
      const op = match(/===|!==|&&|\|\||[<>]=?|[+*/%-]/y);
      if (!op || precedence.get(op) < min) {
        pos = start;
        break;
      }
      value = binary(op, value, expression(depth + 1, precedence.get(op) + 1));
    }
    if (!min && take("?")) {
      const yes = expression(depth + 1);
      expect(":");
      const no = expression(depth + 1);
      return scalar(value) ? yes : no;
    }
    return value;
  }

  const result = expression(0);
  skipSpace();
  check(pos === source.length);
  return validateResult(result);
}

globalThis.__orbitValues = Object.freeze({ evaluate });
})();
