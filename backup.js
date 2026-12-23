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

  async function writeIndexes(results, format, put) {
    const index = results.map(row => {
      const title = String(row.title || row.id).replace(/[\r\n\[\]<>\\]/g," ");
      const link = row.path ? `[${title}](${row.path}/conversation.${format})` : title;
      const detail = row.unavailable ? ` · ${row.unavailable} unavailable · [details](${row.path}/manifest.json)` : "";
      return `- ${link} · ${row.status === "partial" ? attachmentWarning : row.status}${detail}`;
    });
    await put("index.md", "# Orbit archive\n\n" + index.join("\n"));
    await put("manifest.json", JSON.stringify({schema:1,results}, null, 2));
  }

  const journal = "orbit-sync.json";
  const saveJournal = (folder, state) => write(folder, journal, JSON.stringify({schema:1, ...state}));

  async function readJournal(folder) {
    let handle;
    try {
      handle = await folder.getFileHandle(journal);
    } catch (error) {
      if (error.name === "NotFoundError") return null;
      throw error;
    }
    const text = await (await handle.getFile()).text();
    // A crash before the very first close can leave an empty file.
    if (!text) return null;
    let record;
    try { record = JSON.parse(text); } catch {}
    if (record?.schema !== 1 || !["idle","collecting","ready"].includes(record.state)) {
      throw Error("Unreadable orbit-sync.json. Check the backup folder before retrying.");
    }
    return record;
  }

  // Replay only fixed metadata paths. Repeating any prefix is safe after a failed close.
  async function publish(folder, {results, format, updates}, check) {
    if (!["md","txt","html"].includes(format) || !Array.isArray(results) ||
        !Array.isArray(updates) || !results.every(row => valid(row?.id) &&
          (row.status === "failed" ? !row.path : typeof row.path === "string" &&
            row.path.startsWith("chat-" + row.id + "/") && valid(row.path.split("/")[1]) &&
            row.path.split("/").length === 2))) {
      throw Error("Invalid backup journal. Check orbit-sync.json.");
    }
    const saved = new Map(results.filter(row => row.status === "saved").map(row => [row.id,row.path]));
    for (const entry of updates) {
      if (!valid(entry?.id) || !valid(entry.snapshot) ||
          saved.get(entry.id) !== "chat-" + entry.id + "/" + entry.snapshot) {
        throw Error("Invalid snapshot in orbit-sync.json.");
      }
    }
    for (const entry of updates) {
      check();
      const dir = await folder.getDirectoryHandle("chat-" + entry.id);
      await dir.getDirectoryHandle(entry.snapshot);
      await write(dir, "latest.json", JSON.stringify(entry));
    }
    await writeIndexes(results, format, (path,data) => {
      check();
      return write(folder,path,data);
    });
    await saveJournal(folder, {state:"idle"});
  }

  async function run(args) {
    if (!args.folder) return collect(args);
    const sync = async () => {
      args.check();
      const record = await readJournal(args.folder);
      if (record?.state === "ready") await publish(args.folder, record, args.check);
      args.check();
      await saveJournal(args.folder, {state:"collecting"});
      return collect(args);
    };
    // Serialize same-origin tabs so a second sync cannot overwrite a pending journal.
    if (!globalThis.navigator?.locks) return sync();
    return navigator.locks.request("orbit-sync-" + args.folder.name, {ifAvailable:true}, lock => {
      if (!lock) throw Error("Another sync is in progress. Try again when it finishes.");
      return sync();
    });
  }

  async function collect({chats, folder, zip, options, exportChat, check, progress}) {
    const updates = [];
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
        updates.push({...chat, snapshot, settings, title, files});
      }
      const issues = (manifest.attachments || []).filter(item => !item.path);
      results.push({id:chat.id, title, unavailable, issues, status:unavailable ? "partial" : "saved",
        path:dir ? base + "/" + snapshot : base});
    }
    check();
    if (folder) {
      const record = {state:"ready", format:options.format, results, updates};
      await saveJournal(folder, record);
      await publish(folder, record, check);
    } else {
      await writeIndexes(results, options.format, zip.put);
    }
    return results;
  }

  globalThis.__orbitBackup = {inventory, run, summary, attachmentWarning};
})();
