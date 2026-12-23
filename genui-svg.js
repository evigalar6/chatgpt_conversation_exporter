(() => {
"use strict";

// Only static drawing primitives. In particular there is no image, use,
// foreignObject, animation, link, or caller-defined stylesheet.
const elements = new Map(
  "svg g defs path rect circle ellipse polyline polygon line text tspan linearGradient radialGradient stop"
    .split(" ").map(name => [name.toLowerCase(), name])
);
const lengths = new Set("x y x1 y1 x2 y2 dx dy cx cy r rx ry fx fy width height offset stroke-width stroke-dashoffset font-size".split(" "));
const choices = new Map([
  ["stroke-linecap", ["butt", "round", "square"]],
  ["stroke-linejoin", ["bevel", "round", "miter"]],
  ["text-anchor", ["start", "middle", "end"]],
  ["font-weight", ["normal", "bold", "400", "500", "600", "700", "800", "900"]],
  ["fill-rule", ["evenodd", "nonzero"]]
]);

function check(valid) {
  if (!valid) throw new Error("Unsupported SVG");
}

function unit(value) {
  return /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value) &&
    Math.abs(Number(value)) <= 1e6;
}

function attribute(key, value, prefix) {
  if (key === "id") {
    check(/^[a-z0-9_-]{1,80}$/i.test(value));
    return prefix + value;
  }
  if (["fill", "stroke", "stop-color"].includes(key)) {
    const local = /^url\(#([a-z0-9_-]{1,80})\)$/i.exec(value);
    if (local) return `url(#${prefix}${local[1]})`;
    check(/^(?:#[a-f0-9]{3,4}|#[a-f0-9]{6}|#[a-f0-9]{8}|[a-z]{1,24})$/i.test(value));
  } else if (lengths.has(key)) {
    check(unit(value.replace(/(?:%|px)$/, "")));
  } else if (["opacity", "fill-opacity", "stroke-opacity", "stop-opacity"].includes(key)) {
    check(unit(value) && Number(value) >= 0 && Number(value) <= 1);
  } else if (["points", "stroke-dasharray", "viewBox"].includes(key)) {
    const list = value.split(/[\s,]+/);
    check(list.length <= 2048 && list.every(unit));
    if (key === "viewBox") check(list.length === 4 && +list[2] > 0 && +list[3] > 0);
  } else if (key === "d") {
    check(/^[Mm][MmLlHhVvCcSsQqTtAaZz0-9eE.,+\s-]*$/.test(value));
  } else if (key === "transform") {
    check(value.length <= 256 && /^(?:(?:matrix|rotate|translate|scale|skewX|skewY)\([0-9.,+\s-]+\)\s*)+$/.test(value));
  } else {
    check(choices.get(key)?.includes(value));
  }
  return value;
}

// childrenHtml must consist exclusively of recursively rendered SVG tags and
// escaped text. The caller allocates a fresh prefix for each drawing.
function tag(name, attributes, childrenHtml, idPrefix) {
  const element = elements.get(name.toLowerCase());
  check(element && typeof idPrefix === "string" && /^[a-z0-9_-]{1,100}$/i.test(idPrefix));
  const out = new Map();
  for (const [raw, input] of Object.entries(attributes)) {
    check(typeof input === "string" || Number.isFinite(input));
    const value = String(input).trim();
    check(value.length <= 16384);
    if (raw === "xmlns" && element === "svg") {
      check(value === "http://www.w3.org/2000/svg");
      continue;
    }
    if (raw === "style" && element === "svg") {
      // Recognize basic layout hints, then use only the fixed styles below.
      check(value.split(";").every(rule => /^(?:width\s*:\s*100%|display\s*:\s*block)?$/i.test(rule.trim())));
      continue;
    }
    const key = raw.toLowerCase() === "viewbox" ? "viewBox" :
      raw.replace(/[A-Z]/g, letter => "-" + letter.toLowerCase());
    check(!out.has(key));
    out.set(key, attribute(key, value, idPrefix));
  }
  if (element === "svg") out.set("style", "display:block;max-width:100%;max-height:520px");
  const attrs = Array.from(out, ([k, v]) => ` ${k}="${v}"`).join("");
  return `<${element}${attrs}>${childrenHtml}</${element}>`;
}

globalThis.__orbitSvg = Object.freeze({ tag });
})();
