// Read-only, offline snapshots of declarative assistant widgets.
// Only generated markup may reach the HTML document. Never execute a message.
(() => {
"use strict";

const css = `
.orbit-widget{margin:1em 0;min-width:0;font-variant-numeric:tabular-nums}
.orbit-widget *{box-sizing:border-box;min-width:0}
.orbit-widget :is(.g-card,.g-box,.g-stack,.g-list,.g-item){display:flex;flex-direction:column;gap:8px}
.orbit-widget .g-card,.orbit-widget .g-item{padding:18px;border:1px solid #645582;border-radius:16px;background:#191632}
.orbit-widget .g-row{display:flex;flex-wrap:wrap;align-items:center;gap:10px}
.orbit-widget .g-between{justify-content:space-between}
.orbit-widget .g-grid{display:grid;gap:12px;grid-template-columns:repeat(var(--cols,2),minmax(0,1fr))}
.orbit-widget .g-inset{border-radius:10px;padding:12px;background:#383051}
.orbit-widget .g-border{border:1px solid #62557c;border-radius:10px;padding:12px}
.orbit-widget .g-grow{flex:1}
.orbit-widget .g-caption{font-size:.88em;color:#cac3e1}
.orbit-widget .g-title{font-size:1.12em;line-height:1.35;font-weight:700}
.orbit-widget .g-icon,.orbit-widget .g-title .g-text,.orbit-widget .g-text .g-text{display:inline}
.orbit-widget .g-title .g-text{font-size:.7em;font-weight:500}
.orbit-widget .g-icon{font-size:1.2em}
.orbit-widget .g-caption{letter-spacing:.01em}
.orbit-widget .g-row .g-badge{align-self:center}
.orbit-widget .g-xl{font-size:1.4em}
.orbit-widget .g-xxl{font-size:1.7em}
.orbit-widget .g-badge{display:inline-flex;align-items:center;gap:5px;align-self:flex-start;background:#9d92c224;border-radius:18px;padding:2px 10px;font-size:.86em;font-weight:600}
.orbit-widget .g-chip,.orbit-widget .g-control,.orbit-widget .g-media{padding:6px 12px;border-radius:8px;background:#9d92c21c;border:1px solid #9d92c266;white-space:pre-wrap}
.orbit-widget .g-media{display:flex;align-items:center;gap:10px;color:#cac3e1;font-size:.9em;border-style:dashed}
.orbit-widget .g-chip{color:#bfb6db}
.orbit-widget .g-selected{color:#98fce6;border-color:#51cfb9;background:#51cfb91c}
.orbit-widget .g-bar{border-radius:10px;overflow:hidden;background:#484162;height:9px}
.orbit-widget .g-bar span{height:100%;display:block;background:#88dbcb;border-radius:10px}
.orbit-widget .g-list{white-space:normal}
.orbit-widget hr{width:100%;border:0;border-top:1px solid #655981}
.orbit-widget .g-missing,.orbit-source summary{color:#e1caff;font: .83rem/1.5 system-ui}
.orbit-source{margin:.35em 0 1em}
.orbit-source summary{cursor:pointer;opacity:.8;width:fit-content}
.orbit-source pre,.orbit-widget pre{max-height:28em;white-space:pre-wrap;overflow:auto}
@media(max-width:650px){.orbit-widget .g-grid{grid-template-columns:1fr}.orbit-widget .g-card{padding:12px}}
@media print{.orbit-widget .g-card,.orbit-widget .g-inset,.orbit-widget .g-item{background:white;color:black;border-color:#aaa}.orbit-widget .g-caption{color:#333}.orbit-widget pre{max-height:none}}
`;

const roots = new Set(("card title caption text badge box row grid list carousel popover table " +
  "svg math icon checkbox slider input textarea segmented-control radio-group select date-picker button divider").split(" "));
const icons = new Map(Object.entries({
  heart:"♥", orbit:"◎", moon:"☾", database:"▤", sparkles:"✦", github:"◉", terminal:"❯_",
  "check-circle":"✓", leaf:"❧", flame:"♨", settings:"⚙", info:"ⓘ", copy:"▣", file:"▧", images:"▨",
  "file-text":"▤", "chart-column":"▥"
}));
const colors = new Map(Object.entries({
  success:"#84edce", warning:"#ffce82", danger:"#ff9ba8", info:"#94d7ff", secondary:"#c9c3dd"
}));
const escape = value => String(value).replaceAll("&","&amp;").replaceAll("<","&lt;")
  .replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");
const color = value => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : colors.get(value);
const get = (attr, env) => attr && typeof attr === "object"
  ? globalThis.__orbitValues.evaluate(attr.expression, env) : attr;

function declare(source, env) {
  const state = /^const\s+\[\s*(\w+)\s*,\s*\w+\s*\]\s*=\s*DIL\.useState\(([\s\S]*)\)\s*;?$/.exec(source);
  const match = state || /^const\s+(\w+)\s*=([\s\S]+)$/.exec(source.replace(/;$/, ""));
  if (!match || env.size >= 128) throw Error("Unsupported declaration");
  env.delete(match[1]);
  env.set(match[1], globalThis.__orbitValues.evaluate(match[2], env));
}

function sourceBlock(raw, format, summary = "Widget source") {
  if (format === "html") return '<details class="orbit-source"><summary>' + summary +
    '</summary><pre>' + escape(raw) + '</pre></details>';
  if (format === "txt") return raw;
  const size = (raw.match(/`+/g) || []).reduce((n, run) => Math.max(n, run.length + 1), 3);
  const fence = "`".repeat(size);
  return "\n" + fence + "text\n" + raw + "\n" + fence + "\n";
}

function progress(value, tint = "#88dbcb") {
  const percent = Math.max(0, Math.min(100, Number.parseFloat(value)));
  if (!Number.isFinite(percent)) throw Error("Invalid progress");
  return '<div class="g-bar"><span style="width:' + percent + '%;background:' + tint + '"></span></div>';
}

// Recognize a few layout hints in embedded HTML without importing a style
// attribute, selectors, fonts, external resources or positioning rules.
function layout(style) {
  const hints = new Map(String(style || "").split(";").map(rule =>
    rule.split(":").map(part => part.trim().toLowerCase())));
  const cols = /^repeat\(\s*([1-4])\s*,\s*1fr\s*\)$/.exec(hints.get("grid-template-columns"));
  if (cols && hints.get("display") === "grid") return ["grid", "--cols:" + cols[1]];
  if (hints.get("display") === "flex") return ["row g-between"];
  if (hints.has("background") && hints.has("padding")) return ["inset"];
  if (Number.parseFloat(hints.get("font-size")) >= 18) return ["title"];
  return ["stack"];
}

function renderGroup(nodes, source, format, env, nextSvg) {
  const html = format === "html", md = format === "md";
  const show = value => {
    const string = typeof value === "object" && value !== null ? JSON.stringify(value) : String(value ?? "");
    if (html) return escape(string);
    return md ? string.replace(/[&<>]/g, escape).replace(/([\\`*_[\]])/g, "\\$1") : string;
  };
  const wrap = (cls, body, style = "") => html
    ? '<div class="g-' + cls + '"' + (style ? ' style="' + style + '"' : "") + '>' + body + '</div>'
    : body;
  const stack = html ? "" : md ? "  \n" : "\n";
  const join = (children, context, separator = stack) => {
    const parts = children.map(child => render(child, context)).filter(Boolean);
    if (!md || separator === "" || context.table) return parts.join(separator);
    // Tables and source blocks need paragraph boundaries in Markdown.
    return parts.map((part, index) => {
      const boundary = part.startsWith("\n") || parts[index-1]?.endsWith("\n");
      return (index ? boundary ? "\n\n" : separator : "") + part.trim();
    }).join("");
  };

  // Stop deeply nested repetitions before they can generate unbounded output.
  let visits = 10000, chars = 4000000;
  function render(node, context) {
    if (--visits < 0) throw new RangeError();
    let output;
    try {
      output = snapshot(node, context);
    } catch (error) {
      // Arbitrary markup is never interpolated into SVG or HTML table structure.
      if (error instanceof RangeError || context.svg || context.table) throw error;
      const raw = source.slice(node.start, node.end);
      output = html ? '<div class="g-missing">Source only · ' + escape(node.name || node.type) + '</div>'
        : sourceBlock(raw, format);
    }
    chars -= output.length;
    if (chars < 0) throw new RangeError();
    return output;
  }

  function snapshot(node, context) {
    const {scope, svg} = context;
    const evaluate = expression => globalThis.__orbitValues.evaluate(expression, scope);
    if (node.type === "text") return show(node.value.trim().replace(/\s+/g, " "));
    if (node.type === "expression") return show(evaluate(node.value));
    if (node.type === "body") {
      declare(node.value.trim(), scope);
      return "";
    }
    if (node.type === "if") {
      const choice = node.branches.find(branch => branch.value == null || evaluate(branch.value));
      return choice ? join(choice.children, context) : "";
    }
    if (node.type === "each") {
      const items = evaluate(node.value);
      if (!Array.isArray(items) || items.length > 500) throw Error("Unsupported iteration");
      return items.map(item => join(node.children, {...context,
        scope:new Map(scope).set(node.variable, item)})).join(stack);
    }

    const {name, attributes:a, children} = node;
    const prop = key => get(a[key], scope);
    const child = (sep = stack) => join(children, context, sep);
    const inline = () => children.map(n => {
      const text = render(n, context);
      if (n.type !== "text") return text;
      if (!text) return " ";
      return (/^\s/.test(n.value) ? " " : "") + text + (/\s$/.test(n.value) ? " " : "");
    }).join("").trim();

    if (svg || name === "svg") {
      const prefix = svg || nextSvg();
      const attrs = Object.create(null);
      for (const key of Object.keys(a)) {
        if (!/^on/i.test(key) && key !== "style") attrs[key] = prop(key);
      }
      const inner = join(children, {...context, svg:prefix}, name === "text" || html ? "" : " ");
      if (!html) {
        if (!svg && !inner) throw Error("Drawing without text");
        return !svg ? "[SVG] " + inner : inner;
      }
      return globalThis.__orbitSvg.tag(name, attrs, inner, prefix);
    }
    const tint = color(prop("color"));
    const style = tint ? "color:" + tint : "";
    const value = () => prop("value");
    const label = () => inline() || show(prop("label") ?? value());
    switch (name) {
      case "AppBlock":
        if (prop("language") !== "html") throw Error("Unknown app format");
        return wrap("card", [wrap("title",show(prop("title"))), child()].filter(Boolean).join(stack));
      case "card": return wrap("card",child());
      case "div": {
        const [cls, hint] = layout(a.style);
        return wrap(cls, child(), hint);
      }
      case "small": return wrap("caption",inline());
      case "span": return wrap("text",inline());
      case "grid-item": case "popover": case "popover-trigger": case "popover-content":
        return wrap("stack", child());
      case "row":
        return wrap("row" + (prop("justify") === "between" ? " g-between" : ""), child(html ? "" : " · "));
      case "grid": case "carousel": {
        const columns = Number(prop("columns")) || (name === "carousel" ? 3 : 2);
        return wrap("grid", child(), "--cols:" + Math.min(4, Math.max(1, Math.floor(columns))));
      }
      case "carousel-item": return wrap("item", child());
      case "box": {
        const bg = prop("background");
        const empty = children.every(c => c.type === "text" && !c.value.trim());
        if (empty && prop("height") && /^\d+(?:\.\d+)?%$/.test(prop("width"))) {
          return html ? progress(prop("width"), color(bg)) : "";
        }
        const cls = prop("border") ? " g-border" : bg && !prop("height") ? " g-inset" : "";
        return wrap("box" + cls + (prop("flex") ? " g-grow" : ""), child());
      }
      case "spacer": return html ? '<span class="g-grow"></span>' : "";
      case "divider": return html ? "<hr>" : "";
      case "icon": {
        const glyph = icons.get(prop("name"));
        return html && glyph ? wrap("icon",glyph,style) : "";
      }
      case "title": {
        const size = prop("size");
        const text = label();
        return md ? "**" + text + "**" :
          wrap("title" + (size === "2xl" ? " g-xxl" : size === "xl" ? " g-xl" : ""), text, style);
      }
      case "caption": case "label": case "badge": case "text": {
        const body = label();
        return wrap(name, html && prop("highlight") ? "<mark>" + body + "</mark>" : body,style);
      }
      case "code": return html ? "<code>" + inline() + "</code>" : inline();
      case "list": return html ? "<ol class=\"g-list\">" + child() + "</ol>" : child();
      case "list-item": return html ? "<li>" + child() + "</li>" : "- " + child();
      case "table": {
        const table = {rows:0, columns:0};
        const rows = join(children, {...context,table}, "\n");
        if (!table.rows) throw Error("No rows");
        return html ? '<div class="md-table"><table>' + rows + "</table></div>" : md ? "\n\n" + rows + "\n\n" : rows;
      }
      case "table-row": {
        const cells = children.filter(c => c.type !== "text" || c.value.trim());
        if (!cells.length || cells.some(c => c.name !== "table-cell")) throw Error("Invalid table row");
        const first = !context.table.rows++;
        if (first) context.table.columns = cells.length;
        if (cells.length !== context.table.columns) throw Error("Ragged row");
        const row = join(cells, context, html ? "" : md ? " | " : "\t");
        if (html) return "<tr>" + row + "</tr>";
        return md ? "| " + row + " |" + (first ? "\n|" + " --- |".repeat(cells.length) : "") : row;
      }
      case "table-cell": {
        const tag = context.table.rows === 1 ? "th" : "td";
        const cell = child(html ? "" : " ");
        if (html) return "<" + tag + ">" + cell + "</" + tag + ">";
        return md ? cell.replace(/\|/g,"\\|").replace(/\s+/g," ") : cell.replace(/\s+/g," ");
      }
      case "Chart": {
        const chart = globalThis.__orbitCharts.render(prop("content"),format);
        return md ? "\n\n" + chart + "\n\n" : chart;
      }
      case "AsyncImage": case "AsyncImageGroup": {
        const queries = [prop("query") ?? prop("alt")].flat();
        if (!queries.length || queries.some(q => typeof q !== "string")) throw Error("Missing image description");
        const items = queries.map(q => wrap("media","▧  Image query · " + show(q))).join(stack);
        return queries.length > 1 ? wrap("grid", items) : items;
      }
      case "MapWidgetV3": {
        const points = prop("points");
        if (!Array.isArray(points) || !points.length) throw Error("Missing places");
        const list = points.map(point => {
          const title = [point.name,point.address].filter(Boolean).map(show).join(" · ");
          if (!title) throw Error("Missing place");
          return wrap("box", show(point.icon ?? "📍") + " " + title);
        });
        return wrap("card",list.join(stack));
      }
      case "Cite": {
        const refs = prop("refs");
        if (!Array.isArray(refs) || !refs.length) throw Error("Missing citations");
        return wrap("caption","References · " + refs.map(show).join(", "));
      }
      case "math": {
        const formula = value();
        if (typeof formula !== "string") throw Error("Unknown formula");
        return html ? "<code>" + show(formula) + "</code>" : sourceBlock(formula,format);
      }
      case "button": return html ? wrap("chip",label()) : "[" + label() + "]";
      case "checkbox": return wrap("label",(prop("checked") ? "☑ " : "☐ ") + label());
      case "input": case "textarea": case "date-picker":
        return wrap("control",show(value() ?? prop("placeholder") ?? "—"));
      case "slider": {
        const v = value(), min = prop("min") ?? 0, max = prop("max") ?? 100;
        if (![v,min,max].every(Number.isFinite) || max <= min) throw Error("Unsupported range");
        const text = show(v) + " (" + min + "–" + max + ")";
        return html ? wrap("stack",progress((v-min)/(max-min)*100) + wrap("caption", text)) : text;
      }
      case "radio-group":
        return wrap("row",join(children, {...context, radio:value()},html ? "" : " · "));
      case "radio":
        return wrap("label",(context.radio === value() ? "◉ " : "○ ") + label());
      case "select": case "segmented-control": {
        const choices = prop("options"), chosen = value();
        if (!Array.isArray(choices) || !choices.some(o => (o.value ?? o) === chosen)) throw Error("Unknown selection");
        const options = choices.map(option => {
          const selected = (option.value ?? option) === chosen;
          const text = show(option.label ?? option.value ?? option);
          return wrap("chip" + (selected ? " g-selected" : ""), selected ? "✓ " + text : text);
        });
        return wrap("row",options.join(html ? "" : " · "));
      }
      default: throw Error("Unknown component");
    }
  }

  const result = join(nodes, {scope:env},html ? "" : "\n\n");
  const raw = source.slice(nodes[0].start, nodes.at(-1).end);
  if (!html) return result.trim() || sourceBlock(raw, format);
  const summary = nodes.some(node => node.type === "body") ? "Initial state · Widget source" : "Widget source";
  return (result ? '<div class="orbit-widget"><div class="g-stack">' + result + "</div></div>" : "") +
    sourceBlock(raw,format,summary);
}

// Handle block widgets and trailing citation references outside fenced code.
// Keep user messages and ordinary snippets out of the widget parser.
function render(source, format, turnIndex = 0) {
  const html = format === "html";
  const plain = text => html ? globalThis.__orbitMarkdown.render(text) : text;
  if (!source || !/[<{]/.test(source)) return plain(source);
  const lines = /^ {0,3}(`{3,}|~{3,}|<[ \t]*([A-Za-z][\w.-]*)(?=[\s/>])|\{@body\s)|(?<=\S[ \t])<Cite(?=\s+refs=)/gm;
  const lineEnd = /[ \t]*\r?$/my;
  function endsLine(index) {
    lineEnd.lastIndex = index;
    return lineEnd.test(source);
  }
  const env = new Map(), parts = [];
  let last = 0, block = [], fence = "", attempts = 0, length = 0;
  let svgCount = 0;
  const nextSvg = () => "orbit-svg-" + turnIndex + "-" + (++svgCount) + "-";

  function flush() {
    if (!block.length) return;
    const start = block[0].start, end = block.at(-1).end;
    parts.push(plain(source.slice(last, start)));
    try {
      const snapshot = renderGroup(block, source, format, env, nextSvg);
      length += snapshot.length;
      if (length > 4000000) throw new RangeError();
      parts.push(snapshot);
    } catch {
      parts.push(sourceBlock(source.slice(start,end),format,"Widget source · preview unavailable"));
      env.clear();
    }
    last = end;
    block = [];
  }

  let match;
  while ((match = lines.exec(source))) {
    const [, token = match[0], name] = match;
    if (fence) {
      if (token[0] === fence[0] && token.length >= fence.length && endsLine(lines.lastIndex)) fence = "";
      continue;
    }
    if (/^[`~]/.test(token)) { fence = token; continue; }
    if (name && !roots.has(name) && !/^[A-Z]/.test(name)) continue;
    const offset = lines.lastIndex - token.length;
    if (++attempts > 256 || length > 4000000) break;
    if (block.length && source.slice(block.at(-1).end, offset).trim()) flush();
    try {
      const widget = globalThis.__orbitWidgets.parse(source, offset);
      if (!match[1] && !endsLine(widget.end)) continue;
      block.push(widget);
      lines.lastIndex = widget.end;
      const adjacent = /[ \t]*(?:<[ \t]*([A-Za-z][\w.-]*)(?=[\s/>])|\{@body\s)/y;
      while (attempts < 256) {
        adjacent.lastIndex = lines.lastIndex;
        const next = adjacent.exec(source);
        if (!next || (next[1] && !roots.has(next[1]) && !/^[A-Z]/.test(next[1]))) break;
        attempts++;
        const sibling = globalThis.__orbitWidgets.parse(source, lines.lastIndex + next[0].search(/\S/));
        block.push(sibling);
        lines.lastIndex = sibling.end;
      }
    } catch {
      // A broken tag must never consume the rest of a turn.
      flush();
    }
  }
  flush();
  if (!parts.length) return plain(source);
  parts.push(plain(source.slice(last)));
  return parts.join(html ? "\n" : "");
}

globalThis.__orbitRich = Object.freeze({render, css});
})();
