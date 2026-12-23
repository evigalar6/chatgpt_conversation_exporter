(() => {
const palette = ["#8affe0", "#ff9bc8", "#beabff", "#ffd480", "#89cfff", "#ff9986", "#c1ed83", "#e398ff"];
const css = `
.orbit-chart{margin:1em 0;min-width:0;padding:12px;border-radius:12px;background:#191632;color:#f4f0ff}
.orbit-chart svg{display:block;width:100%;height:auto;margin:auto;max-width:640px}
.orbit-chart svg.orbit-pie{max-width:224px}
.orbit-chart text{fill:#dcd5f3;font:13px system-ui,sans-serif}
.orbit-chart div{overflow:auto;margin-top:8px}
.orbit-chart table{width:100%;border-collapse:collapse;font:14px/1.5 system-ui,sans-serif;font-variant-numeric:tabular-nums}
.orbit-chart th,.orbit-chart td{padding:6px 10px;text-align:right;vertical-align:top;border-bottom:1px solid #453960}
.orbit-chart th:first-child{text-align:left}
.orbit-chart thead{color:#dcd5f3}
`;

function check(valid) {
  if (!valid) throw new Error("Unsupported chart data");
}

function label(value, limit = 256) {
  check(typeof value === "string" && value.length <= limit);
  return value.replace(/[\u0000-\u001f\u007f]/g, " ");
}

function escape(value) {
  return String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function readChart({ chartType: type, xKey, nameKey, valueKey, data, series }) {
  check(["line", "bar", "pie"].includes(type));
  check(Array.isArray(data) && data.length && data.length <= 500);
  const pie = type === "pie";
  const key = label(pie ? nameKey : xKey);
  if (pie && series == null) series = [{ dataKey: valueKey }];
  check(Array.isArray(series) && series.length && series.length <= palette.length);
  if (pie) check(series.length === 1 && (!valueKey || valueKey === series[0].dataKey));

  const columns = series.map(({ dataKey, label: title, valuePrefix, valueSuffix }) => ({
    key: label(dataKey),
    title: label(title ?? dataKey),
    prefix: label(valuePrefix ?? "", 32),
    suffix: label(valueSuffix ?? "", 32)
  }));
  const rows = data.map(row => {
    check(row && typeof row === "object" && !Array.isArray(row) && Object.hasOwn(row, key));
    const name = Number.isFinite(row[key]) ? String(row[key]) : label(row[key]);
    const values = columns.map(column => {
      const number = row[column.key];
      check(Object.hasOwn(row, column.key) && Number.isFinite(number) && (!pie || number >= 0));
      return number;
    });
    return { name, values };
  });
  if (pie) check(rows.some(row => row.values[0] > 0));
  const table = [
    [key, ...columns.map(column => column.title)],
    ...rows.map(({ name, values }) => [name, ...values.map((number, j) =>
      columns[j].prefix + number + columns[j].suffix
    )])
  ];
  return { type, rows, columns, table };
}

function textTable(table, format) {
  if (format === "txt") return table.map(row => row.join("  |  ")).join("\n");
  check(format === "md");
  const lines = table.map(row => "| " + row.map(cell =>
    escape(cell).replace(/[\\|`*_\[\]~$]/g, "\\$&")
  ).join(" | ") + " |");
  lines.splice(1, 0, "| --- |" + " ---: |".repeat(table[0].length - 1));
  return lines.join("\n");
}

function color(index) {
  return palette[index % palette.length];
}

function htmlTable({ type, table }) {
  const [head, ...body] = table;
  const marker = i => `<span aria-hidden="true" style="color:${color(i)}">●</span> `;
  const headers = head.map((title, i) =>
    `<th scope="col">${i && type !== "pie" ? marker(i - 1) : ""}${escape(title)}</th>`
  ).join("");
  const rows = body.map(([name, ...values], i) =>
    `<tr><th scope="row">${type === "pie" ? marker(i) : ""}${escape(name)}</th>` +
    values.map(value => `<td>${escape(value)}</td>`).join("") + "</tr>"
  ).join("");
  return `<div><table><thead><tr>${headers}</tr></thead><tbody>${rows}</tbody></table></div>`;
}

// Normalize before summing or subtracting so even extreme finite values stay finite.
function pieChart(rows) {
  const maximum = Math.max(...rows.map(row => row.values[0]));
  const weights = rows.map(row => row.values[0] / maximum);
  const total = weights.reduce((a, b) => a + b, 0);
  let start = 0;
  const arcs = weights.map((weight, i) => {
    if (!weight) return "";
    const size = weight / total * 100;
    const arc = `<circle cx="100" cy="100" r="63" stroke="${color(i)}" pathLength="100" stroke-dasharray="${size} 100" stroke-dashoffset="${-start}"/>`;
    start += size;
    return arc;
  }).join("");
  return `<svg class="orbit-pie" viewBox="0 0 200 200" role="img" aria-label="Pie chart"><title>Pie chart</title><g transform="rotate(-90 100 100)" fill="none" stroke-width="62">${arcs}</g></svg>`;
}

function cartesianChart({ rows, columns, type }) {
  const values = rows.flatMap(row => row.values);
  const scale = Math.max(...values.map(Math.abs)) || 1;
  const low = Math.min(0, ...values) / scale;
  const high = Math.max(0, ...values) / scale || (low ? 0 : 1);
  const y = n => 18 + (high - n) / (high - low) * 180;
  const base = y(0);
  const step = 548 / rows.length;
  const x = i => 74 + (i + 0.5) * step;
  const title = type === "bar" ? "Bar chart" : "Line chart";
  let svg = `<svg viewBox="0 0 640 236" role="img" aria-label="${title}"><title>${title}</title>`;
  const ticks = [low, high];
  if (low && high) ticks.push(0);
  for (const tick of ticks) {
    const value = tick * scale;
    const number = Math.abs(value) >= 1e6 ? value.toExponential(1) : Number(value.toPrecision(3));
    svg += `<path d="M74 ${y(tick)}H622" stroke="${tick ? "#453960" : "#887aa4"}"/>`;
    svg += `<text x="67" y="${y(tick) + 5}" text-anchor="end">${number}</text>`;
  }
  const stride = Math.ceil(rows.length / 6);
  rows.forEach(({ name }, i) => {
    if (i % stride) return;
    const chars = Array.from(name);
    const short = chars.length > 8 ? chars.slice(0, 7).join("") + "…" : name;
    svg += `<text x="${Math.min(x(i), 591)}" y="222" text-anchor="middle">${escape(short)}</text>`;
  });
  columns.forEach((column, j) => {
    const points = rows.map(({ values }, i) => [x(i), y(values[j] / scale)]);
    svg += `<g fill="${color(j)}"><title>${escape(column.title)}</title>`;
    if (type === "line") {
      svg += `<polyline fill="none" stroke="${color(j)}" stroke-width="3" points="${points.join(" ")}"/>`;
      if (step >= 8) {
        for (const [cx, cy] of points) svg += `<circle cx="${cx}" cy="${cy}" r="4"/>`;
      }
    } else {
      const width = Math.min(54, step * 0.76 / columns.length);
      for (const [cx, cy] of points) {
        const left = cx + (j - columns.length / 2) * width;
        svg += `<rect x="${left}" y="${Math.min(base, cy)}" width="${width * 0.93}" height="${Math.abs(base - cy)}" rx="2"/>`;
      }
    }
    svg += "</g>";
  });
  return svg + "</svg>";
}

function render(config, format) {
  const chart = readChart(config);
  if (format !== "html") return textTable(chart.table, format);
  const svg = chart.type === "pie" ? pieChart(chart.rows) : cartesianChart(chart);
  return `<figure class="orbit-chart">${svg}${htmlTable(chart)}</figure>`;
}

globalThis.__orbitCharts = Object.freeze({ render, css });
})();
