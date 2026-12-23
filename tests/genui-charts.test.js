const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const context = {};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "genui-charts.js"), "utf8"), context);
const { render, css } = context.__orbitCharts;
const chart = {
  chartType: "line",
  xKey: "day",
  series: [{ dataKey: "a", label: "North", valueSuffix: " °C" }, { dataKey: "b", label: "South" }],
  data: [{ day: "Mon", a: -4, b: 7 }, { day: "Tue", a: 12, b: 5 }]
};

test("line and grouped bar charts keep the accessible table and series units", () => {
  assert.match(css, /\.orbit-chart/);
  const line = render(chart, "html");
  assert.match(line, /<svg [^>]*role="img"/);
  assert.equal(line.match(/<polyline/g).length, 2);
  assert.match(line, /<th scope="col">.*North/);
  assert.match(line, /<th scope="row">Mon<\/th><td>-4 °C<\/td><td>7<\/td>/);
  const bars = render({ ...chart, chartType: "bar" }, "html");
  assert.equal(bars.match(/<rect/g).length, 4);
  assert.doesNotMatch(bars, /height="-|NaN|Infinity/);
});

test("text formats keep category labels, columns and values", () => {
  assert.equal(render(chart, "md"),
    "| day | North | South |\n| --- | ---: | ---: |\n| Mon | -4 °C | 7 |\n| Tue | 12 °C | 5 |");
  assert.match(render(chart, "txt"), /Mon  \|  -4 °C  \|  7/);
});

test("pie chart uses nameKey and valueKey, preserving zero rows", () => {
  const pie = {
    chartType: "pie", nameKey: "kind", valueKey: "n", series: [{ dataKey: "n" }],
    data: [{ kind: "A", n: 1 }, { kind: "B", n: 3 }, { kind: "C", n: 0 }]
  };
  const html = render(pie, "html");
  assert.match(html, /stroke-dasharray="25 100"/);
  assert.match(html, /stroke-dasharray="75 100" stroke-dashoffset="-25"/);
  assert.match(html, /C<\/th><td>0<\/td>/);
  assert.match(render(pie, "md"), /\| B \| 3 \|/);
  for (const n of [0, -1]) assert.throws(() => render({ ...pie, data: [{ kind: "A", n }] }, "html"));
});

test("untrusted labels, colors and units cannot insert markup", () => {
  const input = {
    chartType: "bar", xKey: "id",
    series: [{ dataKey: "x", label: "</title><script>", color: "url(unsafe)", valueSuffix: "<img>" }],
    data: [{ id: "<b>|\n", x: 1 }, { id: "![x](https://example.invalid)", x: 2 }]
  };
  const html = render(input, "html");
  assert.doesNotMatch(html, /<script|<img|<b>|url\(/);
  assert.match(html, /&lt;script&gt;/);
  const md = render(input, "md");
  assert.doesNotMatch(md, /<script|<img|<b>|!\[/);
  assert.ok(md.includes("&lt;b&gt;\\|"));
  assert.equal(md.split("\n").length, 4);
});

test("chart bounds stay finite for all-zero, negative and extreme data", () => {
  for (const [a, b] of [[0, 0], [-5, -1], [-Number.MAX_VALUE, Number.MAX_VALUE]]) {
    const svg = render({ ...chart, data: [{ day: 1, a, b }] }, "html");
    assert.doesNotMatch(svg, /NaN|Infinity/);
  }
});

test("unsupported or malformed charts request a fallback", () => {
  for (const patch of [
    { chartType: "surface" }, { series: [] }, { data: [] }, { xKey: "missing" },
    { data: [{ day: "Wed", a: null, b: 3 }] }, { data: Array(501).fill(chart.data[0]) }
  ]) assert.throws(() => render({ ...chart, ...patch }, "html"));
});
