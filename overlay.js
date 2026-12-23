(function () {
  const overlayId = "convo-exporter-overlay";
  const preferredBackendPageTurns = 1000;
  const fallbackBackendPageTurns = 100;
  const pageSizeRejectionStatuses = new Set([400, 413, 422]);
  const previewCharacterLimit = 200000;
  const existing = document.getElementById(overlayId)?.shadowRoot?.querySelector(".console");
  if (existing) {
    existing.style.display = "block";
    existing.dispatchEvent(new Event("convo-exporter:open"));
    existing.querySelector("#ce-close")?.focus();
    return;
  }

  const parser = globalThis.__conversationExporterParser;
  if (!parser) {
    throw new Error("Conversation Exporter parser failed to load.");
  }
  const conversationApi = globalThis.__conversationExporterApi;
  if (!conversationApi) {
    throw new Error("Conversation Exporter pagination helper failed to load.");
  }

  const host = document.createElement("div");
  host.id = overlayId;
  const shadow = host.attachShadow({ mode: "open" });
  const root = document.createElement("section");
  root.className = "console";
  root.tabIndex = -1;
  root.style.cssText = `
    position:fixed; top:10px; right:10px; z-index:2147483647;
    width:min(410px, calc(100vw - 20px)); max-height:calc(100vh - 20px);
    overflow:auto; overscroll-behavior:contain; box-shadow:0 12px 40px #10082166;
  `;
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "false");
  root.setAttribute("aria-labelledby", "ce-title");
  root.innerHTML = `
    <header>
      <h1 id="ce-title">Conversation Exporter</h1>
      <button id="ce-close" aria-label="Close" type="button">×</button>
    </header>
    <div class="row">
      <label>
        Assistant name
        <input id="ce-assistant" type="text" placeholder="Assistant">
      </label>
      <label>
        User name
        <input id="ce-user" type="text" placeholder="User">
      </label>
    </div>
    <fieldset class="format">
      <legend>Format</legend>
      <input id="ce-format-md" type="radio" name="ce-format" value="md" checked>
      <label for="ce-format-md">MD</label>
      <input id="ce-format-txt" type="radio" name="ce-format" value="txt">
      <label for="ce-format-txt">TXT</label>
      <input id="ce-html" type="radio" name="ce-format" value="html">
      <label for="ce-html">HTML</label>
    </fieldset>
    <div class="options">
      <label><input type="checkbox" id="ce-files"> With attachments · ZIP</label>
      <div id="ce-options" hidden>
        <label><input type="checkbox" id="ce-users"> Include user attachments</label>
        <label><input type="checkbox" id="ce-embed" checked> Embed local images</label>
        <label><input type="checkbox" id="ce-group" checked> Group by type</label>
        <small>Experimental · Some assets may be missing. Check the manifest.</small>
      </div>
      <label id="ce-project-row" hidden><input type="checkbox" id="ce-project"> All project chats · beta</label>
      <label id="ce-sync-row" hidden><input type="checkbox" id="ce-sync"> Incremental folder backup · beta</label>
      <details id="ce-advanced" hidden>
        <summary>Advanced settings</summary>
        <label>ZIP output
          <select id="ce-mode" aria-describedby="ce-hint">
            <option value="auto">Auto</option>
            <option value="memory">In-memory ZIP</option>
            <option value="stream" id="ce-stream-option">Stream to disk</option>
          </select>
        </label>
        <small id="ce-hint"></small>
      </details>
    </div>
    <div class="row actions">
      <button id="ce-preview" type="button"><b aria-hidden="true">B</b>Preview</button>
      <button class="primary" id="ce-export" type="button"><b aria-hidden="true">A</b>Export</button>
    </div>
    <label>
      Current chat · Text preview
      <textarea id="ce-preview-output" placeholder="Press Preview to load this chat…" aria-label="Export preview" readonly></textarea>
    </label>
    <div id="ce-status" class="status" aria-live="polite"></div>
    <details class="diagnostics">
      <summary>Diagnostics</summary>
      <div id="ce-debug" class="muted debug">Waiting for preview.</div>
    </details>
  `;
  globalThis.__conversationExporterUI.decorate(root);
  shadow.append(root);
  document.documentElement.append(host);
  root.querySelector("#ce-close").focus();

  const assistantInput = root.querySelector("#ce-assistant");
  const userInput = root.querySelector("#ce-user");
  const previewOutput = root.querySelector("#ce-preview-output");
  const statusOutput = root.querySelector("#ce-status");
  const debugOutput = root.querySelector("#ce-debug");
  const controls = root.querySelectorAll("input, select, #ce-preview, #ce-export");
  let activeConversationId = getConversationId();
  let activeOperationId = 0;
  let activeController = null;
  let navigationPoll = null;
  root.dataset.conversationId = activeConversationId;

  const archive = globalThis.__orbitArchive;
  const backup = globalThis.__orbitBackup;
  const field = key => root.querySelector("#ce-" + key);
  const projectId = () => location.pathname.match(/\/g\/(g-p-[a-f0-9]+)(?:-[^/]+)?\/c\//i)?.[1];
  function outputMode() {
    return archive.outputMode({
      sync:field("sync").checked, project:field("project").checked && !!projectId(),
      files:field("files").checked, mode:field("mode").value,
      canStream:typeof window.showSaveFilePicker === "function"
    });
  }
  function updateOptions() {
    field("embed").parentElement.hidden = getSelectedFormat() === "txt";
    field("options").hidden = !field("files").checked;
    field("project-row").hidden = !projectId();
    field("sync-row").hidden = !window.showDirectoryPicker;
    const canStream = typeof window.showSaveFilePicker === "function";
    field("stream-option").disabled = !canStream;
    if (!canStream && field("mode").value === "stream") field("mode").value = "auto";
    const mode = outputMode();
    field("advanced").hidden = mode === "document" || mode === "folder";
    field("hint").textContent = mode === "stream" ? "Choose a ZIP location · 4 GB max"
      : canStream ? "In memory · 256 MB max" : "In memory · 256 MB max · Disk picker unavailable";
    field("export").lastChild.textContent = field("sync").checked ? "Sync" : "Export";
  }
  root.addEventListener("change", updateOptions);
  updateOptions();

  async function exportArchive(operation) {
    const {signal, conversationId} = operation;
    const check = () => {
      if (!isOperationCurrent(operation)) throw Error("Export cancelled.");
    };
    const project = field("project").checked && projectId();
    const options = {
      richContent:1,
      imageAdapter:field("files").checked ? 3 : undefined,
      format:getSelectedFormat(), files:field("files").checked,
      users:field("files").checked && field("users").checked,
      group:field("group").checked, embed:field("embed").checked,
      names:{assistant:assistantInput.value.trim() || "Assistant", user:userInput.value.trim() || "User"}
    };
    const mode = outputMode();
    const destination = mode === "folder" ? await window.showDirectoryPicker({mode:"readwrite"}) : null;
    const handle = mode === "stream"
      ? await window.showSaveFilePicker({suggestedName:"Orbit.zip"}) : null;
    check();
    const {accessToken, accountId} = await getAuthContext(signal);
    const headers = {authorization:"Bearer " + accessToken};
    if (accountId) headers["chatgpt-account-id"] = accountId;

    async function request(path) {
      for (let attempt = 0; ; attempt++) {
        check();
        const response = await fetch(location.origin + path, {headers, signal, redirect:"error"});
        if (response.ok) return response.json();
        const retry = response.headers.get("Retry-After");
        const delay = retry ? (Number.isFinite(+retry) ? +retry * 1000 : Date.parse(retry) - Date.now()) : 1500 * (attempt + 1);
        if (attempt >= 2 || !(response.status >= 500 || response.status === 429) ||
            !Number.isFinite(delay) || delay > 30000) {
          throw Object.assign(Error("Archive API returned HTTP " + response.status), {status:response.status});
        }
        setStatus("Service busy. Retrying…");
        check();
        await new Promise(resolve => {
          const timer = setTimeout(done, Math.max(500, delay));
          function done() {
            clearTimeout(timer);
            signal.removeEventListener("abort", done);
            resolve();
          }
          signal.addEventListener("abort", done, {once:true});
        });
      }
    }

    const chats = project ? await backup.inventory(project, request) : [{id:conversationId}];
    if (!chats.length) throw Error("No project chats found.");
    if (project && !chats.some(chat => chat.id === conversationId)) throw Error("Current chat missing from project inventory.");
    check();
    let preloaded;
    if (destination && !project) {
      preloaded = await fetchConversationFromApi(conversationId, () => isOperationCurrent(operation), signal);
      chats[0].updated = preloaded.update_time || null;
    }
    check();
    const folder = destination && await destination.getDirectoryHandle("Orbit-" + (project || conversationId), {create:true});
    const stream = handle && await handle.createWritable();
    let received = 0, lastUpdate = -Infinity, attachment = "";
    function report(force) {
      check();
      const now = performance.now();
      if (!force && now - lastUpdate < 120) return;
      lastUpdate = now;
      setStatus([label, attachment, (received / 1e6).toFixed(1) + " MB received"].filter(Boolean).join(" · "));
    }
    let label = "", title = "Orbit", unavailable = 0;

    async function exportChat(id, put) {
      check();
      let chat;
      try {
        chat = preloaded || await fetchConversationFromApi(id, () => isOperationCurrent(operation), signal);
        if ((chat.conversation_id && chat.conversation_id !== id) || (project && chat.gizmo_id && project !== chat.gizmo_id)) {
          throw Error("Unexpected conversation.");
        }
      } catch {
        check();
        throw Object.assign(Error("Could not fetch this conversation."), {chatFailure:true});
      }
      const turns = options.files ? archive.archiveTurns(chat.messages, parser, options.users)
        : await parser.extractTurnsAsync({messages:chat.messages}, () => isOperationCurrent(operation));
      if (!turns.length) throw Object.assign(Error("No supported turns found."), {chatFailure:true});
      title = chat.title || id;
      async function getFile(fileId, file, turnRole) {
        const routes = archive.downloadRoutes(file, turnRole, id, chat.gizmo_id || project);
        const info = await archive.resolveFile(routes, request, check);
        const url = new URL(info.download_url, location.origin);
        if (url.protocol !== "https:" || !(url.origin === location.origin ||
          /\.(oaiusercontent\.com|blob\.core\.windows\.net)$/.test(url.hostname))) throw Error("Unknown file host.");
        const response = await fetch(url, {signal, credentials:"same-origin", referrerPolicy:"no-referrer", redirect:"error"});
        const type = response.headers.get("content-type")?.split(";")[0] || "";
        if (!response.ok || type === "text/html" || !response.body) throw Object.assign(Error("File unavailable."), {status:response.status});
        const reader = response.body.getReader();
        const parts = [];
        let length = 0;
        for (;;) {
          check();
          const {done,value} = await reader.read();
          if (done) break;
          length += value.length;
          received += value.length;
          report(false);
          if (length > 128_000_000) {
            await reader.cancel();
            throw Error("Asset too large.");
          }
          parts.push(value);
        }
        const bytes = new Uint8Array(length);
        let offset = 0;
        for (const part of parts) {
          bytes.set(part, offset);
          offset += part.length;
        }
        if (!bytes.length) throw Error("Empty download.");
        const png = [137,80,78,71,13,10,26,10].every((value, i) => bytes[i] === value);
        const jpeg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
        const webp = String.fromCharCode(...bytes.slice(0,4)) === "RIFF" &&
          String.fromCharCode(...bytes.slice(8,12)) === "WEBP";
        const detected = png ? "image/png" : jpeg ? "image/jpeg" : webp ? "image/webp" : type;
        if (file.image && !detected.startsWith("image/")) throw Error("Invalid image.");
        return {type:detected, bytes};
      }
      const result = await archive.build({...options, title, turns, parser, put, getFile, check,
        progress:(n,total) => { attachment = "Attachment " + n + "/" + total; report(true); }});
      check();
      if (!project) updatePreview(result.text);
      unavailable += result.manifest.unavailable;
      return result.manifest;
    }

    try {
      check();
      const zip = !folder && archive.zipWriter(stream, check);
      let message, failed = false;
      if (project || folder) {
        const rows = await backup.run({chats, folder, zip, options, check, exportChat,
          progress:(n,total) => { label = "Chat " + n + "/" + total; attachment = ""; report(true); }});
        failed = rows.some(row => row.status === "failed");
        message = backup.summary(rows);
      } else {
        const result = await exportChat(conversationId, zip.put);
        const saved = result.attachments.filter(item => item.path).length;
        message = (unavailable ? backup.attachmentWarning + " · " : "") + result.messages + " messages · " + saved + (saved === 1 ? " file" : " files");
      }
      check();
      if (zip) {
        const blob = await zip.finish();
        check();
        if (blob) downloadBlob(blob, project || title, "zip");
      }
      setStatus(message + (unavailable ? " · " + unavailable + (unavailable === 1 ? " file unavailable" : " files unavailable") + ". See manifest.json." : ""), failed || !!unavailable);
    } catch (error) {
      if (stream) await stream.abort().catch(() => {});
      throw error;
    }
  }

  function cancelOperation() {
    activeOperationId += 1;
    activeController?.abort();
    activeController = null;
    controls.forEach((control) => { control.disabled = false; });
  }

  function setStatus(message, isError = false) {
    statusOutput.textContent = message;
    statusOutput.dataset.error = String(isError);
  }

  function getSelectedFormat() {
    return root.querySelector('input[name="ce-format"]:checked')?.value || "md";
  }

  function getConversationId() {
    const match = window.location.pathname.match(/\/c\/([a-z0-9-]+)/i);
    return match ? match[1] : "";
  }

  function resetOverlayState(message = "Conversation changed. Preview cleared.") {
    cancelOperation();
    field("project").checked = false;
    field("users").checked = false;
    assistantInput.value = "";
    userInput.value = "";
    const markdownFormat = root.querySelector('#ce-format-md');
    if (markdownFormat) {
      markdownFormat.checked = true;
    }
    updateOptions();
    previewOutput.value = "";
    setStatus(message);
    debugOutput.textContent = "Waiting for preview.";
  }

  function startOperation(statusMessage) {
    handlePossibleNavigation();
    cancelOperation();
    activeController = new AbortController();
    const operation = {
      id: activeOperationId,
      conversationId: getConversationId(),
      signal: activeController.signal
    };
    setStatus(statusMessage);
    // Disabled buttons lose focus. Keep Escape working while data loads.
    root.focus({ preventScroll: true });
    controls.forEach((control) => { control.disabled = true; });
    return operation;
  }

  function finishOperation(operation) {
    if (isOperationCurrent(operation)) {
      activeController = null;
      controls.forEach((control) => { control.disabled = false; });
    }
  }

  function updatePreview(text) {
    // Keep HTML source out of the preview and never execute conversation markup.
    if (getSelectedFormat() === "html") {
      const doc = new DOMParser().parseFromString(text, "text/html");
      doc.querySelectorAll(".orbit-source,.orbit-chart svg").forEach(node => node.remove());
      doc.querySelectorAll("div,li,tr,p,h1,h2,h3,h4,h5,h6,pre").forEach(node => node.append("\n"));
      doc.querySelectorAll("td,th").forEach(node => node.append("\t"));
      text = [...doc.querySelectorAll("article")].map(article =>
        [...article.children].map(node => node.textContent || node.querySelector("img")?.alt || "").join("\n")
      ).join("\n\n");
    }
    const truncated = text.length > previewCharacterLimit;
    previewOutput.value = truncated
      ? `${text.slice(0, previewCharacterLimit)}\n\n[Preview shortened. The saved file includes all loaded text.]`
      : text;
    return truncated ? " Preview shortened." : "";
  }

  function yieldToBrowser() {
    return globalThis.scheduler?.yield
      ? globalThis.scheduler.yield()
      : new Promise((resolve) => setTimeout(resolve, 0));
  }

  function isOperationCurrent(operation) {
    return (
      !operation.signal.aborted &&
      operation.id === activeOperationId &&
      operation.conversationId === activeConversationId &&
      operation.conversationId === getConversationId()
    );
  }

  function setDebugInfo(lines) {
    debugOutput.textContent = lines.join("\n");
  }

  function looksLikeConversation(candidate, conversationId) {
    return Boolean(
      candidate &&
        typeof candidate === "object" &&
        typeof candidate.current_node === "string" &&
        candidate.mapping &&
        typeof candidate.mapping === "object" &&
        (!conversationId ||
          candidate.conversation_id === conversationId ||
          candidate.id === conversationId ||
          candidate.conversationId === conversationId)
    );
  }

  async function walkForConversation(rootValue, conversationId, maxNodes = 25000, isCurrent = () => true) {
    const seen = new WeakSet();
    const stack = [rootValue];
    let visited = 0;
    let steps = 0;

    while (stack.length && visited < maxNodes) {
      if (!isCurrent()) {
        throw new Error("Conversation export cancelled.");
      }
      if (++steps % 200 === 0) {
        await yieldToBrowser();
      }
      const current = stack.pop();
      if (!current || typeof current !== "object") {
        continue;
      }

      if (seen.has(current) || current === window || current instanceof Node) {
        continue;
      }

      seen.add(current);
      visited += 1;

      if (looksLikeConversation(current, conversationId)) {
        return current;
      }

      if (Array.isArray(current)) {
        for (let index = Math.min(current.length, maxNodes - visited) - 1; index >= 0; index -= 1) {
          const value = Object.getOwnPropertyDescriptor(current, index)?.value;
          if (value && typeof value === "object") {
            stack.push(value);
          }
        }
        continue;
      }

      for (const key of Object.keys(current).slice(0, maxNodes - visited)) {
        let value;
        try {
          value = Object.getOwnPropertyDescriptor(current, key)?.value;
        } catch (_error) {
          continue;
        }

        if (value && typeof value === "object") {
          stack.push(value);
        }
      }
    }

    return null;
  }

  function getInlineScriptCandidates() {
    const candidates = [];

    for (const script of document.scripts) {
      const text = script.textContent?.trim();
      if (!text || text.length < 20) {
        continue;
      }

      if (
        text.includes("\"mapping\"") ||
        text.includes("\"current_node\"") ||
        text.includes("\"conversation_id\"")
      ) {
        candidates.push(text);
      }
    }

    return candidates;
  }

  async function tryParseCandidateText(text, conversationId, isCurrent) {
    try {
      const parsed = JSON.parse(text);
      return await walkForConversation(parsed, conversationId, 12000, isCurrent);
    } catch (_error) {
      return null;
    }
  }

  async function findConversationInScripts(conversationId, isCurrent) {
    for (const text of getInlineScriptCandidates()) {
      const match = await tryParseCandidateText(text, conversationId, isCurrent);
      if (match) {
        return match;
      }
    }

    return null;
  }

  async function findConversationInStorage(storage, conversationId, isCurrent) {
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      const value = storage.getItem(key);
      if (!value || value.length < 20) {
        continue;
      }

      if (
        !value.includes(conversationId) &&
        !value.includes("\"mapping\"") &&
        !value.includes("\"current_node\"")
      ) {
        continue;
      }

      const match = await tryParseCandidateText(value, conversationId, isCurrent);
      if (match) {
        return match;
      }
    }

    return null;
  }

  async function findConversationInWindow(conversationId, isCurrent) {
    const priorityProps = [
      "__NEXT_DATA__",
      "__NEXT_ROUTER_STATE_TREE__",
      "__INITIAL_STATE__",
      "__APOLLO_STATE__",
      "__REACT_QUERY_STATE__",
      "__remixContext",
      "next",
      "__next_f"
    ];

    for (const prop of priorityProps) {
      let value;
      try {
        value = Object.getOwnPropertyDescriptor(window, prop)?.value;
      } catch (_error) {
        continue;
      }

      const match = await walkForConversation(value, conversationId, 15000, isCurrent);
      if (match) {
        return match;
      }
    }

    const windowProps = Object.getOwnPropertyNames(window);
    for (const prop of windowProps) {
      if (!/^(__|webpack|next|_)/i.test(prop)) {
        continue;
      }

      let value;
      try {
        value = Object.getOwnPropertyDescriptor(window, prop)?.value;
      } catch (_error) {
        continue;
      }

      const match = await walkForConversation(value, conversationId, 8000, isCurrent);
      if (match) {
        return match;
      }
    }

    return null;
  }

  function normalizeInlineWhitespace(text) {
    return text.replace(/[ \t]+\n/g, "\n").replace(/\n[ \t]+/g, "\n");
  }

  function escapeMarkdownText(text) {
    return text.replace(/\u00a0/g, " ");
  }

  function serializeChildren(node) {
    return Array.from(node.childNodes)
      .map((child) => serializeNodeToMarkdown(child))
      .join("");
  }

  function serializeList(listElement, depth = 0) {
    const items = Array.from(listElement.children).filter((child) => child.tagName === "LI");
    return items
      .map((item, index) => {
        const marker = listElement.tagName === "OL" ? `${index + 1}. ` : "- ";
        const content = serializeChildren(item)
          .trim()
          .replace(/\n/g, `\n${"  ".repeat(depth + 1)}`);
        return `${"  ".repeat(depth)}${marker}${content}`;
      })
      .join("\n");
  }

  function serializeTable(tableElement) {
    const rows = Array.from(tableElement.querySelectorAll("tr"));
    if (!rows.length) {
      return "";
    }

    const markdownRows = rows.map((row) =>
      `| ${Array.from(row.children)
        .map((cell) => serializeChildren(cell).replace(/\n+/g, " ").trim())
        .join(" | ")} |`
    );

    if (rows[0].children.length) {
      markdownRows.splice(
        1,
        0,
        `| ${Array.from(rows[0].children)
          .map(() => "---")
          .join(" | ")} |`
      );
    }

    return markdownRows.join("\n");
  }

  function serializeNodeToMarkdown(node) {
    if (!node) {
      return "";
    }

    if (node.nodeType === Node.TEXT_NODE) {
      return escapeMarkdownText(node.textContent || "");
    }

    if (node.nodeType !== Node.ELEMENT_NODE) {
      return "";
    }

    if (
      node.getAttribute("aria-hidden") === "true" ||
      ["BUTTON", "NAV", "SVG", "SCRIPT", "STYLE", "NOSCRIPT", "TEXTAREA"].includes(node.tagName)
    ) {
      return "";
    }

    const content = serializeChildren(node);

    switch (node.tagName) {
      case "BR":
        return "\n";
      case "P":
        return `${content.trim()}\n\n`;
      case "DIV":
      case "SECTION":
      case "ARTICLE":
        return content;
      case "EM":
      case "I":
        return `*${content.trim()}*`;
      case "STRONG":
      case "B":
        return `**${content.trim()}**`;
      case "CODE":
        if (node.parentElement?.tagName === "PRE") {
          return content;
        }
        return `\`${content.trim()}\``;
      case "PRE": {
        const code = node.textContent?.replace(/\n$/, "") || "";
        return `\n\`\`\`\n${code}\n\`\`\`\n`;
      }
      case "A": {
        const href = node.getAttribute("href") || "";
        const label = content.trim() || href;
        return href ? `[${label}](${href})` : label;
      }
      case "UL":
      case "OL":
        return `${serializeList(node)}\n\n`;
      case "LI":
        return content;
      case "BLOCKQUOTE":
        return `${content
          .trim()
          .split("\n")
          .map((line) => `> ${line}`)
          .join("\n")}\n\n`;
      case "TABLE":
        return `${serializeTable(node)}\n\n`;
      case "HR":
        return "\n---\n";
      default:
        return content;
    }
  }

  function extractTextFromElement(rootElement) {
    return normalizeInlineWhitespace(
      serializeNodeToMarkdown(rootElement)
        .replace(/\n{3,}/g, "\n\n")
        .trim()
    );
  }

  function getConversationTitle() {
    const rawTitle = document.title || "conversation-export";
    return rawTitle.replace(/\s*[-|]\s*ChatGPT\s*$/i, "").trim() || "conversation-export";
  }

  function extractConversationFromDom() {
    const articleSelectors = [
      "[data-testid^='conversation-turn-']",
      "article[data-testid]",
      "article",
      "[data-message-author-role]"
    ];

    const candidates = [];
    for (const selector of articleSelectors) {
      const found = Array.from(document.querySelectorAll(selector));
      if (found.length) {
        candidates.push(...found);
      }
      if (candidates.length >= 2) {
        break;
      }
    }

    const candidateSet = new Set(candidates);
    const uniqueCandidates = [...candidateSet].filter((element) => {
      // A single visible turn may match both its wrapper and a nested article.
      for (let parent = element.parentElement; parent; parent = parent.parentElement) {
        if (candidateSet.has(parent)) return false;
      }
      const role =
        element.getAttribute("data-message-author-role") ||
        element.querySelector("[data-message-author-role]")?.getAttribute("data-message-author-role") ||
        "";
      return /^(user|assistant)$/i.test(role) || element.matches("[data-testid^='conversation-turn-']");
    });

    const turns = [];
    for (const element of uniqueCandidates) {
      const role =
        element.getAttribute("data-message-author-role") ||
        element.querySelector("[data-message-author-role]")?.getAttribute("data-message-author-role") ||
        "";
      const normalizedRole = role.toLowerCase();
      if (!["user", "assistant"].includes(normalizedRole)) {
        continue;
      }

      const contentRoot =
        element.querySelector(".markdown") ||
        element.querySelector("[class*='markdown']") ||
        element.querySelector("[data-message-author-role]") ||
        element;
      const text = extractTextFromElement(contentRoot);
      if (!text) {
        continue;
      }

      turns.push({ role: normalizedRole, text });
    }

    if (!turns.length) {
      return null;
    }

    const mapping = {};
    let previousId = null;
    turns.forEach((turn, index) => {
      const id = `dom-turn-${index}`;
      mapping[id] = {
        id,
        parent: previousId,
        children: [],
        message: {
          id,
          author: { role: turn.role },
          content: {
            content_type: "text",
            parts: [turn.text]
          }
        }
      };
      if (previousId && mapping[previousId]) {
        mapping[previousId].children.push(id);
      }
      previousId = id;
    });

    return {
      title: getConversationTitle(),
      conversation_id: getConversationId(),
      current_node: previousId,
      mapping
    };
  }

  function handlePossibleNavigation() {
    const nextConversationId = getConversationId();
    if (nextConversationId === activeConversationId) {
      return;
    }

    activeConversationId = nextConversationId;
    root.dataset.conversationId = activeConversationId;
    resetOverlayState("Conversation changed. Preview cleared.");
  }

  function installNavigationTracking() {
    function updatePolling() {
      window.clearInterval(navigationPoll);
      navigationPoll = null;
      if (root.style.display !== "none" && !document.hidden) {
        handlePossibleNavigation();
        navigationPoll = window.setInterval(handlePossibleNavigation, 2000);
      }
    }

    window.addEventListener("popstate", handlePossibleNavigation);
    root.addEventListener("convo-exporter:open", updatePolling);
    document.addEventListener("visibilitychange", updatePolling);
    window.addEventListener("pageshow", updatePolling);
    window.addEventListener("pagehide", () => {
      window.clearInterval(navigationPoll);
      cancelOperation();
    });
    updatePolling();
  }

  function getCookieValue(name) {
    const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const match = document.cookie.match(new RegExp(`(?:^|; )${escapedName}=([^;]*)`));
    return match ? decodeURIComponent(match[1]) : "";
  }

  async function getAuthContext(signal) {
    const response = await fetch(`${window.location.origin}/api/auth/session`, {
      signal,
      credentials: "include",
      headers: {
        accept: "application/json"
      }
    });

    if (!response.ok) {
      throw new Error(`Session fetch failed (HTTP ${response.status}).`);
    }

    const session = await response.json();
    const accessToken =
      session?.accessToken ??
      session?.access_token ??
      session?.user?.accessToken ??
      session?.user?.access_token ??
      "";

    if (!accessToken) {
      throw new Error("Session access token not found.");
    }

    const accountId =
      session?.account?.id ||
      session?.accountId ||
      session?.account_id ||
      getCookieValue("_account") ||
      "";

    return { accessToken, accountId };
  }

  async function fetchConversationFromApi(conversationId, isCurrent = () => true, signal) {
    if (!conversationId) {
      throw new Error("Open a specific ChatGPT conversation first.");
    }

    const { accessToken, accountId } = await getAuthContext(signal);
    const deviceId = getCookieValue("oai-did");
    const language = getCookieValue("oai-locale") || navigator.language || "en-US";
    const targetPath = `/backend-api/conversation/${conversationId}`;

    const headers = {
      accept: "application/json",
      authorization: `Bearer ${accessToken}`,
      "oai-device-id": deviceId,
      "oai-language": language,
      "x-openai-target-path": targetPath,
      "x-openai-target-route": "/backend-api/conversation/{conversation_id}"
    };

    if (accountId) {
      headers["chatgpt-account-id"] = accountId;
    }

    let backendPageTurns = preferredBackendPageTurns;
    async function fetchConversationBatch(path, batchHeaders, beforeMessageId = null) {
      const query = new URLSearchParams({
        include_has_versions: "true",
        num_turns: String(backendPageTurns)
      });
      if (beforeMessageId) {
        query.set("before", beforeMessageId);
      }

      const response = await fetch(`${window.location.origin}${path}?${query}`, {
        signal,
        credentials: "include",
        headers: batchHeaders
      });
      if (
        !response.ok &&
        backendPageTurns !== fallbackBackendPageTurns &&
        pageSizeRejectionStatuses.has(response.status)
      ) {
        backendPageTurns = fallbackBackendPageTurns;
        return fetchConversationBatch(path, batchHeaders, beforeMessageId);
      }
      if (!response.ok) {
        const label = beforeMessageId ? "Conversation page" : "Chat";
        throw new Error(`${label} fetch failed (HTTP ${response.status}).`);
      }
      const payload = await response.json();
      const responseId = payload?.conversation_id ?? payload?.conversationId ??
        (beforeMessageId ? undefined : payload?.id);
      if (responseId && responseId !== conversationId) throw Error("Unexpected conversation ID.");
      return payload;
    }

    const initialConversation = await fetchConversationBatch(targetPath, headers);
    const pagingTargetPath = `/backend-api/conversations/${conversationId}/messages`;

    const result = await conversationApi.collectConversationPages({
      initialConversation,
      isCurrent,
      fetchPage: async (beforeMessageId) => {
        const pagingHeaders = {
          ...headers,
          "x-openai-target-path": pagingTargetPath,
          "x-openai-target-route": "/backend-api/conversations/{conversation_id}/messages"
        };
        return fetchConversationBatch(pagingTargetPath, pagingHeaders, beforeMessageId);
      },
      onProgress: ({ pagesFetched, messagesFetched }) => {
        if (isCurrent()) {
          setStatus(
            `Loading full conversation... ${messagesFetched} messages across ${pagesFetched + 1} batches.`
          );
        }
      }
    });

    return {
      ...result.conversationJson,
      __exporterPaginationPages: result.pagesFetched
    };
  }

  async function resolveConversationJson(isCurrent = () => true, signal) {
    const conversationId = getConversationId();
    if (!conversationId) {
      throw new Error("Open a specific ChatGPT conversation first.");
    }

    const sources = [
      async () => ({
        conversationJson: await fetchConversationFromApi(conversationId, isCurrent, signal),
        source: "backend-api"
      }),
      async () => {
        const pageStateMatch =
          await findConversationInWindow(conversationId, isCurrent) ||
          await findConversationInScripts(conversationId, isCurrent) ||
          await findConversationInStorage(window.sessionStorage, conversationId, isCurrent) ||
          await findConversationInStorage(window.localStorage, conversationId, isCurrent);

        if (!pageStateMatch) {
          throw new Error("Conversation not found in page state.");
        }

        return {
          conversationJson: pageStateMatch,
          source: "page-state"
        };
      },
      async () => {
        const domMatch = extractConversationFromDom();
        if (!domMatch) {
          throw new Error("Conversation not found in DOM.");
        }

        return {
          conversationJson: domMatch,
          source: "dom"
        };
      }
    ];

    const errors = [];
    for (const loadSource of sources) {
      if (!isCurrent()) {
        throw new Error("Conversation export cancelled.");
      }
      try {
        const result = await loadSource();
        const input = result.source === "backend-api"
          ? { messages: result.conversationJson.messages }
          : result.conversationJson;
        const turns = await parser.extractTurnsAsync(input, isCurrent);
        if (!turns.length) {
          throw new Error("No user or assistant messages were found in this source.");
        }
        return {
          ...result,
          turns,
          sourceErrors: errors,
          sourceCandidates: [{ source: result.source, turnsCount: turns.length }]
        };
      } catch (error) {
        if (!isCurrent()) {
          throw error;
        }
        errors.push(error?.message || String(error));
      }
    }

    throw new Error(`Unable to load the conversation. ${errors.join(" ")}`.trim());
  }

  function downloadText(text, filename) {
    const extension = getSelectedFormat();
    const blob = new Blob([text], {
      type: extension === "html" ? "text/html" : extension === "md" ? "text/markdown" : "text/plain"
    });
    downloadBlob(blob, filename, extension);
  }

  function downloadBlob(blob, filename, extension) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${parser.sanitizeFilenamePart(filename, "conversation-export")}.${extension}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function buildFromCurrentChat(operation) {
    const isCurrent = () => isOperationCurrent(operation);
    const { conversationJson, turns, source, sourceErrors, sourceCandidates } =
      await resolveConversationJson(isCurrent, operation.signal);
    if (isCurrent()) {
      setStatus(`Formatting ${turns.length} messages...`);
    }
    const formattedText = getSelectedFormat() === "html"
      ? (await archive.build({title:conversationJson.title || getConversationTitle(), turns, parser, format:"html",
          names:{assistant:assistantInput.value.trim() || "Assistant",user:userInput.value.trim() || "User"},
          check:() => { if (!isCurrent()) throw Error("Cancelled"); }})).text
      : await parser.formatTurnsAsync(
      turns,
      assistantInput.value.trim() || "Assistant",
      userInput.value.trim() || "User",
      getSelectedFormat(),
      isCurrent
    );

    const mappingCount =
      conversationJson?.mapping && typeof conversationJson.mapping === "object"
        ? Object.keys(conversationJson.mapping).length
        : 0;
    const messageCount = Array.isArray(conversationJson?.messages) ? conversationJson.messages.length : 0;

    return {
      formattedText,
      parsedJson: conversationJson,
      source,
      debug: {
        source,
        mappingCount,
        messageCount,
        paginationPages: conversationJson?.__exporterPaginationPages ?? 0,
        turnsCount: turns.length,
        currentNode: conversationJson?.current_node || "n/a",
        sourceErrors,
        sourceCandidates
      }
    };
  }

  function closeOverlay() {
    cancelOperation();
    root.style.display = "none";
    window.clearInterval(navigationPoll);
    previewOutput.value = "";
    setStatus("Closed. Reopen the exporter to preview or export again.");
  }

  root.querySelector("#ce-close").addEventListener("click", closeOverlay);

  root.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closeOverlay();
    }
  });

  for (const type of ["keydown", "keyup", "keypress", "input", "change"]) {
    root.addEventListener(type, (event) => event.stopPropagation());
  }

  installNavigationTracking();

  async function runExport(download) {
    const operation = startOperation(download ? "Exporting current chat..." : "Loading preview...");
    try {
      if (download && outputMode() !== "document") {
        await exportArchive(operation);
        return;
      }
      const { formattedText, parsedJson, source, debug } = await buildFromCurrentChat(operation);
      if (!isOperationCurrent(operation)) {
        return;
      }
      const previewNote = updatePreview(formattedText);
      setDebugInfo([
        `Debug source: ${debug.source}`,
        `Turns exported: ${debug.turnsCount}`,
        `Mapping nodes: ${debug.mappingCount}`,
        `Messages array length: ${debug.messageCount}`,
        `Pagination pages: ${debug.paginationPages}`,
        `Current node: ${debug.currentNode}`,
        `Candidates: ${debug.sourceCandidates
          .map((candidate) => `${candidate.source}=${candidate.turnsCount}`)
          .join(" | ")}`,
        `Fallbacks: ${debug.sourceErrors.length ? debug.sourceErrors.join(" | ") : "none"}`
      ]);
      if (download) {
        downloadText(formattedText, parsedJson?.title || getConversationTitle());
      }
      const fallback = source !== "backend-api";
      const warning = fallback ? " Fallback may omit older messages. Check the first turn." : "";
      setStatus(`${download ? "Export started" : "Preview updated"} from ${source}.${warning}${previewNote}`, fallback);
    } catch (error) {
      if (!isOperationCurrent(operation)) {
        return;
      }
      if (error.name === "AbortError") {
        setStatus("Export cancelled.");
        return;
      }
      setDebugInfo([`Debug error: ${error.message || "Unknown error"}`]);
      setStatus(error.message || "Could not load this chat.", true);
    } finally {
      finishOperation(operation);
    }
  }

  root.querySelector("#ce-preview").addEventListener("click", () => runExport(false));
  root.querySelector("#ce-export").addEventListener("click", () => runExport(true));
})();
