const assert = require("node:assert/strict");
const test = require("node:test");

require("../genui-values.js");
const { evaluate } = globalThis.__orbitValues;

test("evaluates static widget collections, field lookups and local scopes", () => {
  const entries = evaluate(`[{ label: 'April', "values": [1, 2.75], done: true, }, { label: null }]`);
  const env = new Map([["entries", entries], ["i", 0]]);
  assert.equal(evaluate("entries[i].values[1]", env), 2.75);
  assert.equal(evaluate("entries[i]['done']", env), true);
  assert.equal(evaluate("entries[1].label", env), null);
  assert.equal(evaluate("entries.length", env), 2);
  assert.throws(() => evaluate("entries[0]"));
});

test("supports arithmetic, bounded formatting, nested conditions and templates", () => {
  const env = new Map([["x", 3.25], ["max", 8], ["selected", true]]);
  assert.equal(evaluate("selected && x > 0 ? x >= max ? 'full' : 'ok' : 'empty'", env), "ok");
  assert.equal(evaluate(`(max - x).toFixed(2).replace(".", ",")`, env), "4,75");
  assert.equal(evaluate('`${x / max * 100}% (${max})`', env), "40.625% (8)");
  assert.equal(evaluate('"a\\n\\u2605"'), "a\n★");
  assert.equal(evaluate(" 5 - 3 - 2 + (-2 * 1e1) "), -20);
  assert.equal(evaluate("!false && selected === true", env), true);
});

test("blocks inherited properties, getters, coercion, mutation, arbitrary calls and globals", () => {
  let calls = 0;
  const record = { get x() { calls++; }, toString() { calls++; } };
  const env = new Map([["r", record], ["fn", () => calls++], ["x", 4]]);
  for (const source of [
    "globalThis", "document", "fn()", "fn", "r.x", "r + ''", "`\${r}`", "r.toString()",
    "x = 1", "x; fn()", "x.constructor", "[]['__proto__']", "({prototype: 1})",
    "({ '__pro' + 'to__': 2 })", "[]['con' + 'structor']", "[1].map(fn)",
    "'x'.replace('x', fn)", "({get x() {}})", "Function('return 1')()", "(()=>1)()"
  ]) {
    assert.throws(() => evaluate(source, env), SyntaxError, source);
  }
  assert.equal(calls, 0);
  assert.equal(env.get("x"), 4);
});

test("bounds recursion, work, numeric range and expansion through local references", () => {
  for (const source of [
    "(".repeat(1000) + "2" + ")".repeat(1000), "!".repeat(1000) + "true",
    "[1," + "2,".repeat(5000) + "3]", "'a'" + " ".repeat(35000),
    "1/0", "0/0", "1e999", "(1).toFixed(1000)", "'unterminated", "[1,2"
  ]) {
    assert.throws(() => evaluate(source), SyntaxError);
  }
  const env = new Map([["s", "x".repeat(20000)]]);
  assert.throws(() => evaluate("s+s", env), SyntaxError);
  assert.throws(() => evaluate("[s,s]", env), SyntaxError);
  let tree = 0;
  for (let i = 0; i < 25; i++) tree = [tree, tree];
  assert.throws(() => evaluate("tree", new Map([["tree", tree]])), SyntaxError);
});
