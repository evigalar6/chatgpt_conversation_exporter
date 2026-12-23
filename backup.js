(() => {
  const valid = id => typeof id === "string" && /^[a-z0-9_-]{1,150}$/i.test(id);
  async function inventory(project, request) {
    if (!valid(project)) throw Error("Invalid project ID.");
    const chats = new Map(), cursors = new Set();
    let cursor = "";
    for (let page = 0; page < 500; page++) {
      if (cursors.has(cursor)) throw Error("Project pagination stalled.");
      cursors.add(cursor);
      const query = new URLSearchParams({limit:"5", owned_only:"false", include_local_thread_placeholders:"true"});
      if (cursor) query.set("cursor", cursor);
      const response = await request(`/backend-api/gizmos/${project}/conversations?${query}`);
      const items = response.items || response.conversations;
      if (!Array.isArray(items)) throw Error("Unrecognized project list. No export started.");
      for (const chat of items) {
        if (!valid(chat.id) || (chat.gizmo_id && chat.gizmo_id !== project)) throw Error("Project membership mismatch.");
        chats.set(chat.id, {id:chat.id, updated:chat.update_time || null});
      }
      cursor = response.next_cursor ?? response.cursor;
      if (cursor && typeof cursor !== "string") throw Error("Invalid project cursor.");
      if (!cursor) {
        if (response.has_more || response.total > chats.size ||
            (response.has_more !== false && response.total !== chats.size && response.next_cursor !== null && response.cursor !== null)) {
          throw Error("Could not confirm the last project page.");
        }
        return [...chats.values()];
      }
    }
    throw Error("Project exceeded the page limit.");
  }

  async function write(folder, path, data) {
    const parts = path.split("/");
    const name = parts.pop();
    for (const part of parts) folder = await folder.getDirectoryHandle(part, {create:true});
    const handle = await folder.getFileHandle(name, {create:true});
    const stream = await handle.createWritable();
    try {
      await stream.write(data);
      await stream.close();
    } catch (error) {
      await stream.abort().catch(() => {});
      throw error;
    }
  }

  async function digest(data) {
    const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
    const result = await crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(result), n => n.toString(16).padStart(2,"0")).join("");
  }

  async function reusable(folder, chat, settings) {
    if (!chat.updated) return null;
    try {
      const file = await (await folder.getFileHandle("latest.json")).getFile();
      const previous = JSON.parse(await file.text());
      if (previous.updated !== chat.updated || previous.settings !== settings ||
          previous.id !== chat.id || !valid(previous.snapshot) || !previous.files?.length) return null;
      const snapshot = await folder.getDirectoryHandle(previous.snapshot);
      for (const {path, hash} of previous.files) {
        let dir = snapshot;
        const parts = path.split("/");
        const name = parts.pop();
        for (const part of parts) dir = await dir.getDirectoryHandle(part);
        const entry = await (await dir.getFileHandle(name)).getFile();
        if (await digest(await entry.arrayBuffer()) !== hash) return null;
      }
      return previous;
    } catch { return null; }
  }

  const attachmentWarning = "Saved with unavailable attachments";

  function summary(rows) {
    const count = status => rows.filter(row => row.status === status).length;
    const parts = [count("saved") + " saved", count("unchanged") + " unchanged"];
    if (count("partial")) parts.push(attachmentWarning + " (" + count("partial") + ")");
    parts.push(count("failed") + " failed");
    return parts.join(" · ");
  }

  async function run({chats, folder, zip, options, exportChat, check, progress}) {
    const settings = JSON.stringify({schema:1, ...options});
    const results = [];
    for (const [index, chat] of chats.entries()) {
      check();
      if (!valid(chat.id)) throw Error("Invalid chat ID.");
      progress(index + 1, chats.length);
      const base = "chat-" + chat.id;
      const dir = folder && await folder.getDirectoryHandle(base, {create:true});
      const previous = dir && await reusable(dir, chat, settings);
      if (previous) {
        results.push({id:chat.id, status:"unchanged", path:base + "/" + previous.snapshot, title:previous.title});
        continue;
      }
      const snapshot = dir ? crypto.randomUUID() : "";
      const files = [];
      const put = async (path, data) => {
        check();
        if (!dir) return zip.put(base + "/" + path, data);
        await write(dir, snapshot + "/" + path, data);
        files.push({path, hash:await digest(data)});
      };
      let manifest;
      try {
        manifest = await exportChat(chat.id, put);
      } catch (error) {
        check();
        if (!error.chatFailure) throw error;
        results.push({id:chat.id, status:"failed"});
        continue;
      }
      check();
      const {title, unavailable} = manifest;
      if (dir && !unavailable) {
        await write(dir, "latest.json", JSON.stringify({...chat, snapshot, settings, title, files}));
      }
      const issues = (manifest.attachments || []).filter(item => !item.path);
      results.push({id:chat.id, title, unavailable, issues, status:unavailable ? "partial" : "saved",
        path:dir ? base + "/" + snapshot : base});
    }
    check();
    const put = folder ? (path,data) => write(folder,path,data) : zip.put;
    const index = results.map(row => {
      const title = String(row.title || row.id).replace(/[\r\n\[\]<>\\]/g," ");
      const link = row.path ? `[${title}](${row.path}/conversation.${options.format})` : title;
      const detail = row.unavailable ? ` · ${row.unavailable} unavailable · [details](${row.path}/manifest.json)` : "";
      return `- ${link} · ${row.status === "partial" ? attachmentWarning : row.status}${detail}`;
    });
    await put("index.md", "# Orbit archive\n\n" + index.join("\n"));
    await put("manifest.json", JSON.stringify({schema:1,results}, null, 2));
    return results;
  }

  globalThis.__orbitBackup = {inventory, run, summary, attachmentWarning};
})();
