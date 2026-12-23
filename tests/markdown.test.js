const test = require("node:test");
const assert = require("node:assert/strict");
require("../markdown.js");
const {render, css} = globalThis.__orbitMarkdown;

test("renders a readable Markdown subset with scoped styles", () => {
  const html = render("## Зорі\r\n\r\n**One** and _two_ ~~three~~\n> `x < y`\n> 🌌\n- red\n- blue\n3. third\n4. fourth\n---");
  assert.match(html, /<h2>Зорі<\/h2>/);
  assert.match(html, /<strong>One<\/strong> and <em>two<\/em> <del>three<\/del>/);
  assert.match(html, /<blockquote><code>x &lt; y<\/code>\n🌌<\/blockquote>/);
  assert.match(html, /<ul><li>red<\/li><li>blue<\/li><\/ul>/);
  assert.match(html, /<ol start="3"><li>third<\/li><li>fourth<\/li><\/ol>/);
  assert.match(html, /<hr>/);
  assert.match(css, /\.orbit-md table/);
});

test("recognizes table alignment, escaped pipes and inline formatting", () => {
  const html = render("Name | Price | Count\n:---|---:|:---:\n**A** \\| B | 42 | `<qty>`\n\nAfter");
  assert.match(html, /<th>Name<\/th><th class="md-right">Price<\/th><th class="md-center">Count<\/th>/);
  assert.match(html, /<td><strong>A<\/strong> \| B<\/td>/);
  assert.match(html, /<code>&lt;qty&gt;<\/code>/);
  assert.match(html, /<\/table><\/div>\n<p>After<\/p>/);
  assert.doesNotMatch(render("A | B\n---|---|---"), /<table>/);
});

test("keeps diagrams, code, math and incomplete fences literal", () => {
  const html = render("````mermaid\ngraph LR\nA --> B\n```\n**node**\n````\n\\(x_a + y_b\\) $a*b*c$\n~~~js\nalert('<bad>')");
  assert.match(html, /<pre><code>graph LR\nA --&gt; B\n```\n\*\*node\*\*<\/code><\/pre>/);
  assert.ok(html.includes("\\(x_a + y_b\\) $a*b*c$"));
  assert.equal(render("\\[\n* x < y *\n\\]"), "<p>\\[\n* x &lt; y *\n\\]</p>");
  assert.ok(html.endsWith("<pre><code>alert(&#39;&lt;bad&gt;&#39;)</code></pre>"));
});

test("escapes arbitrary HTML and permits only explicit web links, never image loads", () => {
  const html = render([
    '<script>bad()</script><img src="x" onerror="bad()">',
    '![photo](https://example.test/a.png?x=1&y=2) [site](http://example.test)',
    '[x](javascript:alert(1)) [x](data:text/html,abc) [x](file:///private) [x](//example.test)',
    '[<svg/onload=x>](https://example.test/") [fake](https://%)',
    '`</code><script>`\n~~~" onload="bad\n</pre><iframe>\n~~~'
  ].join("\n"));
  assert.match(html, /&lt;script&gt;bad\(\)&lt;\/script&gt;/);
  assert.match(html, /href="https:\/\/example\.test\/a\.png\?x=1&amp;y=2">photo<\/a>/);
  assert.match(html, /href="http:\/\/example\.test\/">site<\/a>/);
  assert.equal(html.match(/href="/g).length, 3);
  assert.doesNotMatch(html, /<(?:img|script|svg|iframe)|<[^>]*\son\w+=|href="(?!https?:)/i);
});

test("unmatched punctuation and message text stay visible", () => {
  assert.equal(render("plain_name_here\n\n[x](broken"), "<p>plain_name_here</p>\n<p>[x](broken</p>");
  const brackets = "[".repeat(50000);
  assert.equal(render(brackets), "<p>" + brackets + "</p>");
  assert.equal(render(null), "");
});
