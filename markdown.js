// Offline Markdown subset. Only this renderer writes tags and attributes.
// Unrecognized markup and all raw HTML stay visible as escaped text.
(() => {
  "use strict";

  const css = `
.orbit-md{white-space:normal}
.orbit-md p,.orbit-md li,.orbit-md blockquote,.orbit-md code{white-space:pre-wrap}
.orbit-md p{margin:.75em 0}
.orbit-md h1,.orbit-md h2,.orbit-md h3{line-height:1.25}
.orbit-md blockquote{border-left:3px solid currentColor;margin:1em 0;padding-left:1em}
.orbit-md ul,.orbit-md ol{padding-left:1.6em}
.orbit-md code{font: .9em/1.5 ui-monospace,monospace;background:#8484a828;padding:.1em .3em;border-radius:.25em}
.orbit-md pre{overflow:auto;background:#08061a42;padding:1em;border-radius:.6em}
.orbit-md pre code{white-space:pre;background:transparent;padding:0}
.orbit-md .md-table{overflow-x:auto;margin:1em 0}
.orbit-md table{border-collapse:collapse;min-width:100%;text-align:left}
.orbit-md th,.orbit-md td{border:1px solid #9994af80;padding:.4em .7em}
.orbit-md th,.orbit-md tr:nth-child(even){background:#8484a81a}
.orbit-md .md-right{text-align:right}
.orbit-md .md-center{text-align:center}
@media print{.orbit-md pre code{white-space:pre-wrap}}`;

  const entities = {"&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"};
  const escape = value => value.replace(/[&<>"']/g, ch => entities[ch]);

  function link(label, target, raw) {
    try {
      const url = new URL(target);
      if (url.protocol === "https:" || url.protocol === "http:") {
        return '<a rel="noreferrer noopener" href="' + escape(url.href) + '">' +
          escape(label || target) + "</a>";
      }
    } catch { /* Preserve malformed links as visible text. */ }
    return escape(raw);
  }

  // Each inline expression either excludes its own opener or bounds the search.
  // Avoid reinterpreting emitted HTML as Markdown on later passes.
  const tokens = new RegExp([
    /``[^`\n]+``|`[^`\n]+`/,
    /\\\((?:[^\\]|\\(?![()]))*\\\)|\\\[(?:[^\\]|\\(?![\[\]]))*\\\]|\$[^$\n]+\$/,
    /!?\[[^\[\]\n]*\]\((?:[^()\s<>]|\([^()\s<>]*\))+\)/,
    /\*\*[^*\n]+\*\*|(?<!\w)__[^_\n]+__(?!\w)|~~[^~\n]+~~/,
    /(?<!\*)\*[^*\n]+\*(?!\*)|(?<!\w)_[^_\n]+_(?!\w)|\\[`*_~]/
  ].map(pattern => pattern.source).join("|"), "g");

  function inline(line, depth = 0) {
    if (depth > 2) return escape(line);
    let html = "", last = 0;
    for (const match of line.matchAll(tokens)) {
      html += escape(line.slice(last, match.index));
      const raw = match[0];
      last = match.index + raw.length;
      const first = raw[0];
      if (first === "`") {
        const n = raw.startsWith("``") ? 2 : 1;
        html += "<code>" + escape(raw.slice(n, -n)) + "</code>";
      } else if (first === "!" || first === "[") {
        const end = raw.indexOf("](");
        html += link(raw.slice(first === "!" ? 2 : 1, end), raw.slice(end + 2, -1), raw);
      } else if (first === "\\" || first === "$") {
        html += escape(first === "\\" && raw.length === 2 ? raw[1] : raw);
      } else {
        const n = first === raw[1] ? 2 : 1;
        const tag = first === "~" ? "del" : n === 2 ? "strong" : "em";
        html += "<" + tag + ">" + inline(raw.slice(n, -n), depth + 1) + "</" + tag + ">";
      }
    }
    return html + escape(line.slice(last));
  }

  function cells(line) {
    const row = line.trim().replace(/^\|/, "").replace(/(?<!\\)\|$/, "");
    return row.split(/(?<!\\)\|/).map(cell => cell.trim().replace(/\\\|/g, "|"));
  }

  function table(lines, i) {
    if (!lines[i].includes("|") || !lines[i + 1]?.includes("|")) return;
    const separators = cells(lines[i + 1]);
    if (!separators.every(c => /^:?-+:?$/.test(c))) return;
    const headings = cells(lines[i]);
    if (headings.length !== separators.length) return;
    const attrs = separators.map(c => !c.endsWith(":") ? "" :
      c.startsWith(":") ? ' class="md-center"' : ' class="md-right"');
    const row = (values, tag) => "<tr>" + values.map((value, j) =>
      "<" + tag + (attrs[j] || "") + ">" + inline(value) + "</" + tag + ">"
    ).join("") + "</tr>";
    const rows = [];
    i += 2;
    while (lines[i]?.includes("|") && !fence.test(lines[i])) {
      rows.push(row(cells(lines[i++]), "td"));
    }
    return {
      html: '<div class="md-table"><table><thead>' + row(headings, "th") +
        "</thead><tbody>" + rows.join("") + "</tbody></table></div>", end:i
    };
  }

  const fence = /^ {0,3}(`{3,}|~{3,})/;
  const heading = /^ {0,3}(#{1,6})\s+(.+)$/;
  const rule = /^ {0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/;
  const quote = /^ {0,3}> ?/;
  const item = /^ {0,3}(?:[-+*]|(\d{1,9})[.)])\s+(.+)$/;

  function render(text) {
    const lines = String(text ?? "").replace(/\r\n?/g, "\n").split("\n");
    const blocks = [], paragraph = [];
    function flush() {
      if (paragraph.length) blocks.push("<p>" + paragraph.join("\n") + "</p>");
      paragraph.length = 0;
    }

    for (let i = 0; i < lines.length;) {
      const line = lines[i];
      if (line.trim() === "\\[" || line.trim() === "$$") {
        flush();
        const close = line.trim() === "\\[" ? "\\]" : "$$";
        const start = i++;
        while (i < lines.length && lines[i].trim() !== close) i++;
        blocks.push("<p>" + escape(lines.slice(start, ++i).join("\n")) + "</p>");
        continue;
      }
      const open = line.match(fence);
      const title = line.match(heading);
      const list = line.match(item);
      const grid = !open && table(lines, i);
      if (line.trim() && !open && !title && !list && !grid && !rule.test(line) && !quote.test(line)) {
        paragraph.push(inline(line));
        i++;
        continue;
      }
      flush();
      if (open) {
        const start = ++i;
        while (i < lines.length) {
          const close = lines[i].match(fence);
          if (close && close[1][0] === open[1][0] && close[1].length >= open[1].length &&
              !lines[i].slice(close[0].length).trim()) break;
          i++;
        }
        blocks.push("<pre><code>" + escape(lines.slice(start, i).join("\n")) + "</code></pre>");
        i++;
      } else if (grid) {
        blocks.push(grid.html);
        i = grid.end;
      } else if (title) {
        const tag = "h" + title[1].length;
        blocks.push("<" + tag + ">" + inline(title[2]) + "</" + tag + ">");
        i++;
      } else if (rule.test(line)) {
        blocks.push("<hr>");
        i++;
      } else if (quote.test(line)) {
        const body = [];
        while (i < lines.length && quote.test(lines[i])) body.push(inline(lines[i++].replace(quote, "")));
        blocks.push("<blockquote>" + body.join("\n") + "</blockquote>");
      } else if (list) {
        const tag = list[1] ? "ol" : "ul";
        const start = list[1] && list[1] !== "1" ? ' start="' + list[1] + '"' : "";
        const entries = [];
        let next;
        while ((next = lines[i]?.match(item)) && !!next[1] === !!list[1]) {
          entries.push("<li>" + inline(next[2]) + "</li>");
          i++;
        }
        blocks.push("<" + tag + start + ">" + entries.join("") + "</" + tag + ">");
      } else i++;
    }
    flush();
    return blocks.join("\n");
  }

  globalThis.__orbitMarkdown = {render, css};
})();

