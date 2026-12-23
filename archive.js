(() => {
  const encoder = new TextEncoder();
  const escape = value => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;").replaceAll('"', "&quot;");
  const safe = name => String(name || "file").normalize("NFC")
    .replace(/[^\p{L}\p{N}_.-]/gu, "_").slice(-100).replace(/[. ]+$/, "") || "file";
  const raster = /\.(png|jpe?g|webp|gif|avif)$/i;

  function generatedPart(part) {
    return part?.content_type === "image_asset_pointer" &&
      (part.metadata?.dalle || part.metadata?.generation);
  }

  function assets(message, generatedOnly = false) {
    const found = new Map();
    function add(id, name, image = false) {
      if (!id || !/^[\w-]{1,180}$/.test(id)) return;
      const previous = found.get(id);
      found.set(id, { id, name: previous?.name || name, image: image || previous?.image || raster.test(name) });
    }
    for (const file of generatedOnly ? [] : [].concat(message.metadata?.attachments || [])) {
      add(file?.id || file?.file_id, file?.name || file?.filename, file?.mime_type?.startsWith("image/"));
    }
    for (const part of [message.content, ...[].concat(message.content?.parts || [])]) {
      if (generatedOnly && !generatedPart(part)) continue;
      if (typeof part?.asset_pointer === "string") {
        const match = /^(?:file-service|sediment):\/\/([\w-]{1,180})$/.exec(part.asset_pointer);
        if (match) {
          add(match[1], part.name || (generatedPart(part) && message.metadata?.image_gen_title) || undefined, true);
        } else {
          found.set(part.asset_pointer, { name: "Unsupported asset pointer" });
        }
      }
      if (typeof part === "string") {
        if (message.author?.role !== "assistant") continue;
        for (const match of part.matchAll(/!?\[[^\]\n]*\]\(sandbox:(\/(?:mnt\/data|workspace\/scratch\/[\w-]+)\/[^\s)]+)\)/g)) {
          const path = match[1];
          const name = path.split("/").pop();
          const messageId = message.id;
          if (!/^[\w-]+$/.test(messageId || "") || /[\\?#]|%(?:2e|2f|5c|25)/i.test(path) ||
              path.split("/").some(segment => segment === ".." || segment === ".")) {
            found.set(match[0], {name});
            continue;
          }
          const id = "sandbox:" + messageId + ":" + path;
          found.set(id, {id, name, messageId, path, image:raster.test(name)});
        }
      }
    }
    return [...found.values()];
  }

  function archiveTurns(messages, parser, includeUser) {
    const turns = [];
    for (const raw of messages) {
      const message = raw?.message || raw;
      if (!message || parser.isHiddenMessage(raw)) continue;
      const role = message.author?.role || message.role;
      const generated = role === "tool";
      const knownTool = /^image_gen(?:\.|$)|^dalle(?:\.|$)/i.test(message.author?.name || "");
      if (!generated && role !== "assistant" && role !== "user") continue;
      const files = role === "user" && !includeUser ? [] : assets(message, generated && !knownTool);
      const turn = !generated && parser.extractTurnsFromMessages([message])[0];
      if (turn || files.length) turns.push({ ...(turn || {role: generated ? "assistant" : role, text: ""}), files });
    }
    return turns;
  }

  function html(title, entries) {
    return `<!doctype html><html lang="en"><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src 'self' file:">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
<style>
body{background:#121027;color:#f4f0ff;font:16px/1.65 system-ui;margin:auto;padding:4vw;max-width:850px;overflow-wrap:anywhere}
header,small{color:#8affe0;letter-spacing:2px;font:700 13px monospace}
article{margin:24px 0;padding:20px;background:#211d40;border-radius:16px;border-left:4px solid #85ffda}
.assistant{border-color:#ff9bc8;background:#2c2142}
.assistant small{color:#ff9bc8}
section{white-space:pre-wrap;margin-top:12px}
img{display:block;max-width:100%;max-height:85vh;margin:14px auto}
a{color:#a1dcff} @media print{body,article,.assistant,small,.assistant small,a{background:white;color:black}}
</style><header>✦ ORBIT / OFFLINE ARCHIVE</header><h1>${escape(title)}</h1>
${entries.join("\n")}</html>`;
  }

  function zipWriter(stream) {
    let chunks = [], size = 0, count = 0;
    const zip = new globalThis.__orbitZip.Zip((error, bytes) => {
      if (error) throw error;
      size += bytes.length;
      if (size > (stream ? 4_000_000_000 : 256_000_000)) throw Error("ZIP size limit reached. Use a folder or smaller selection.");
      chunks.push(bytes);
    });
    async function flush() {
      if (!stream) return;
      for (const chunk of chunks) await stream.write(chunk);
      chunks = [];
    }
    return {
      async put(path, data) {
        if (++count >= 65535) throw Error("Too many files for ZIP32.");
        const entry = new globalThis.__orbitZip.ZipPassThrough(path);
        zip.add(entry);
        entry.push(typeof data === "string" ? encoder.encode(data) : data, true);
        await flush();
      },
      async finish() {
        zip.end();
        await flush();
        if (stream) return stream.close();
        return new Blob(chunks, {type:"application/zip"});
      }
    };
  }

  async function build({ turns, title, format, names, parser, getFile, put, check, embed, group, progress }) {
    const records = [], seen = new Map(), entries = [];
    const total = turns.reduce((n,t) => n + (t.files?.length || 0), 0);
    let done = 0;
    for (const [index, turn] of turns.entries()) {
      check();
      const links = [];
      let content = turn.text;
      for (const file of turn.files || []) {
        progress(++done, total);
        let item = file.id && seen.get(file.id);
        if (!item) {
          const name = safe(file.name || file.id);
          item = {name, role:turn.role, messages:[], status:"unsupported"};
          records.push(item);
          if (file.id) {
            seen.set(file.id, item);
            let data;
            try {
              data = await getFile(file.id, file, turn.role);
            } catch (error) {
              check();
              item.status = error.status === 404 ? "missing" : "failed";
            }
            check();
            if (data) {
              const image = /^image\/(png|jpeg|webp|gif|avif)$/.test(data.type);
              const suffix = image && !raster.test(name) ? "." + data.type.split("/")[1] : "";
              const folder = group ? (image ? "images/" : "files/") : "";
              const path = `attachments/${turn.role}/${folder}${String(records.length).padStart(3,"0")}_${name}${suffix}`;
              await put(path, data.bytes);
              Object.assign(item, {path, image, size:data.bytes.length, status:"saved"});
            }
          }
        }
        item.messages.push(index + 1);
        const {path, name, image} = item;
        if (path && file.path) {
          const local = format === "html"
            ? `<a href="${path}">${image && embed ? `<img loading="lazy" src="${path}" alt="${name}">` : name}</a>`
            : format === "md" ? `${image && embed ? "!" : ""}[${name}](${path})` : path;
          content = content.replace(/!?\[[^\]\n]*\]\(sandbox:([^\s)]+)\)/g,
            (original, target) => target === file.path ? (format === "html" ? "" : local) : original);
          if (format === "html") links.push(local);
        } else if (!path) links.push(`[Attachment ${item.status} · ${name}]`);
        else if (format === "html") links.push(`<a href="${path}">${image && embed ? `<img loading="lazy" src="${path}" alt="${name}">` : name}</a>`);
        else if (format === "md") links.push(`${image && embed ? "!" : ""}[${name}](${path})`);
        else links.push(path);
      }
      const raw = parser.formatTurn({...turn, text:content}, names.assistant, names.user, format !== "md");
      if (format === "html") {
        const heading = raw.slice(0, -content.length - 1);
        entries.push(`<article class="${turn.role}"><small>${escape(heading)}</small><section>${escape(content)}</section>${links.join("<br>")}</article>`);
      } else entries.push([raw,...links].join("\n\n"));
      if (index % 200 === 199) await new Promise(resolve => setTimeout(resolve, 0));
    }
    check();
    const text = format === "html" ? html(title, entries) : entries.join(format === "md" ? "\n\n***\n\n" : "\n\n--------------------\n\n");
    const manifest = {schema:1, title, format, messages:turns.length, attachments:records,
      unavailable:records.filter(r => !r.path).length};
    if (put) {
      await put("conversation." + format, text);
      await put("manifest.json", JSON.stringify(manifest, null, 2));
    }
    return {text, manifest};
  }

  globalThis.__orbitArchive = { archiveTurns, build, zipWriter, safe };
})();
