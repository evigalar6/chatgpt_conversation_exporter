const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const context = {};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "genui-svg.js"), "utf8"), context);
const { tag } = context.__orbitSvg;
const draw = (name, attrs, children = "") => tag(name, attrs, children, "graph-2-");

test("static SVG gradients and paint references are scoped to their drawing", () => {
  const stop = draw("stop", { stopColor: "#4caf50", "stop-opacity": ".5", offset: "20%" });
  const gradient = draw("linearGradient", { id: "green", y1: "10%" }, stop);
  const circle = draw("circle", {
    cx: 5, cy: 5, r: 2, stroke: "url(#green)", strokeWidth: 3,
    strokeDasharray: "2 5.25", transform: "rotate(90 5 5)"
  });
  const svg = draw("svg", {
    viewBox: "0 0 10 10", width: "100%", xmlns: "http://www.w3.org/2000/svg"
  }, draw("defs", {}, gradient) + circle);
  assert.match(svg, /<svg viewBox="0 0 10 10"/);
  assert.match(svg, /<linearGradient id="graph-2-green"/);
  assert.match(svg, /<stop stop-color="#4caf50" stop-opacity=".5"/);
  assert.match(svg, /stroke="url\(#graph-2-green\)" stroke-width="3"/);
});

test("keeps paths, text and constrained layout in static diagrams", () => {
  const path = draw("path", { d: "M2 7 Q4 8 6 1 T9 4", fill: "none", "stroke-width": "2" });
  const text = draw("text", { fontSize: "10", textAnchor: "middle", fill: "currentColor" }, "A &amp; B");
  const svg = draw("svg", { style: "width: 100%; display:block;" }, path + text);
  assert.ok(svg.includes(path + text));
  assert.match(svg, /max-width:100%/);
  assert.match(svg, /text-anchor="middle"/);
});

test("rejects active content, external references and untrusted CSS", () => {
  for (const name of ["image", "a", "animate", "use", "script", "foreignObject", "style", "constructor"]) {
    assert.throws(() => draw(name, {}));
  }
  for (const attrs of [
    { onload: "run()" }, { href: "#x" }, { "xlink:href": "#local" }, { fill: "url(https://example.invalid)" },
    { fill: "url(#shape) red" }, { style: "display:block;position:fixed" },
    { stroke: "red\" onclick=\"x" }, { d: 'M0 0"/><script>' }, { id: "bad id" },
    { opacity: Infinity }, { stroke: {} }, { strokeWidth: 1, "stroke-width": 2 }
  ]) assert.throws(() => draw("svg", attrs));
  assert.throws(() => tag("g", { id: "x" }, "", "unsafe prefix"));
});
