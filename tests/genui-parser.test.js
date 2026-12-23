const assert = require("node:assert/strict");
const test = require("node:test");

require("../genui-parser.js");
const { parse } = globalThis.__orbitWidgets;

test("parses one widget at an absolute offset and preserves its boundaries and case", () => {
  const prefix = "🪐 before ";
  const widget = '< CardV2 flat label = "a > b" data-key=\'tag\' items = { [{n:2}] } >\n  <item-title/> {row.n}</CardV2 >';
  const source = prefix + widget + "<next/>";
  const node = parse(source, prefix.length);
  assert.equal(node.type, "element");
  assert.equal(node.name, "CardV2");
  assert.equal(source.slice(node.start, node.end), widget);
  assert.equal(parse(source, node.end).name, "next");
  assert.deepEqual({ ...node.attributes }, {
    flat: true, label: "a > b", "data-key": "tag", items: { expression: "[{n:2}]" }
  });
  const [indent, item, gap, expression] = node.children;
  assert.equal(indent.value, "\n  ");
  assert.equal(gap.value, " ");
  assert.equal(source.slice(item.start, item.end), "<item-title/>");
  assert.equal(expression.type, "expression");
  assert.equal(expression.value, "row.n");
  assert.equal(source.slice(expression.start, expression.end), "{row.n}");
});

test("balances braces, nested template strings, callbacks, and comments as inert source", () => {
  const template = '`count: ${n > 1 ? `${n} }` : "{"}`';
  const callback = '() => { /* } */ return { label: "}" }; }';
  const source = '<box label={' + template + '} onClick={' + callback + '}/>after';
  const result = parse(source);
  assert.equal(result.attributes.label.expression, template);
  assert.equal(result.attributes.onClick.expression, callback);
  assert.equal(source.slice(result.end), "after");
  const declaration = 'const state = {n: "}", items: [1, 2]}';
  const body = parse("{@body " + declaration + "}\n<box/>");
  assert.equal(body.type, "body");
  assert.equal(body.value, declaration);
  assert.equal(body.end, declaration.length + 8);
});

test("retains nested loop and conditional structure including else-if branches", () => {
  const loop = '{#each [{v:"as text"}] as entry}\n' +
    '{#if entry.v > 5}<badge>high</badge>{:else if entry.v > 0}{entry.v}{:else}low{/if}\n{/each}';
  const source = "<card>" + loop + "</card>";
  const [each] = parse(source).children;
  assert.equal(each.type, "each");
  assert.equal(each.value, '[{v:"as text"}]');
  assert.equal(each.variable, "entry");
  assert.equal(source.slice(each.start, each.end), loop);
  const condition = each.children[1];
  assert.equal(condition.type, "if");
  assert.deepEqual(condition.branches.map(branch => branch.value), ["entry.v > 5", "entry.v > 0", null]);
  assert.deepEqual(condition.branches.map(branch => branch.children[0].type), ["element", "expression", "text"]);
  assert.equal(source.slice(condition.start, condition.end), loop.split("\n")[1]);
});

test("rejects mismatched tags, malformed directives, missing delimiters and excessive work", () => {
  for (const source of [
    "", "not a widget", "{x}", "{@body}", "<box>", "<a><b/></c>", '<a x="bad/>',
    "<x a a/>", "<x a=1/>", "<a x={[1)}/>", "<x>{}</x>", "<x>{/*}</x>",
    "<x>{#each list}item{/each}</x>", "<x>{#if x}test{/each}</x>",
    "<x>{#if x}yes{:else}no{:else}oops{/if}</x>", "<x>{:else}oops</x>",
    "<x>".repeat(60) + "</x>".repeat(60), "<x>" + "<a/>".repeat(5000) + "</x>",
    "<x>" + "a".repeat(132000) + "</x>", "<x>{" + "z".repeat(33000) + "}</x>",
    "<x>{" + "[".repeat(60) + "]".repeat(60) + "}</x>",
    "<x " + Array.from({length: 120}, (_, i) => "k" + i).join(" ") + "/>"
  ]) {
    assert.throws(() => parse(source), SyntaxError, source.slice(0, 60));
  }
  assert.throws(() => parse("<x/>", -1), SyntaxError);
  assert.throws(() => parse("<x/>", 1.5), SyntaxError);
});

test("attribute names cannot affect object prototypes", () => {
  const node = parse('<x __proto__="a" constructor="b"/>');
  assert.equal(Object.getPrototypeOf(node.attributes), null);
  assert.equal(node.attributes.__proto__, "a");
  assert.equal(node.attributes.constructor, "b");
});
