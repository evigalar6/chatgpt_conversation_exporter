<div align="center">
  <img src="icons/icon128.png" width="96" height="96" alt="Conversation Exporter icon">
  <h1>ChatGPT Conversation Exporter</h1>
  <p>Export the conversation you are viewing as Markdown, plain text or offline HTML.</p>
  <img src="docs/Orbit.png" width="410" alt="Orbit exporter panel with a pixel astronaut, speaker names, MD and TXT options, and preview and export buttons">
</div>

## Archive preview · 1.3.0

See the [roadmap](ROADMAP.md). The archive adapters have been exercised with synthetic responses and a locally replayed workspace PNG. Keep your original conversations. An empty missing-file count only covers references the parser recognized.

- **Preview** shows current chat text without fetching files. HTML uses an offline, script-free reader with escaped message text. Markdown syntax inside messages remains literal.
- **With attachments** creates a ZIP with a conversation document, manifest.json and local files. Assistant assets are selected by default. **Include user attachments** also fetches uploads. This filter does not redact chat text. Disable embedding to use links instead of inline images. Extract the entire folder before reading.
- **All project chats** appears on recognized project conversation URLs. It requests a paginated inventory, then fetches each chat sequentially. Check index.md for counts and the root manifest.json for per-chat issues. Attachment numbers are shared across all folders within each chat. A missing status means HTTP 404 during lookup or download. It does not establish permanent deletion. Failed requests include a stage and sanitized reason or lookup attempts. This experimental route may differ on your account. Project knowledge files are outside this scope.
- **Incremental folder backup** requires a browser directory picker. Choose a dedicated trusted folder. Orbit creates an Orbit-ID folder, replaces its generated indexes and latest.json and keeps old snapshots. Reuse requires a matching update marker, settings and verified local hashes. Single-chat sync still fetches chat metadata and text. Missing markers force a new snapshot. Partial snapshots do not advance latest.json.
- **Stream ZIP to disk** uses a save picker where available. Limits are 256 MB for in-memory ZIPs, 4 GB for streamed ZIPs, 65,534 entries and 128 MB per asset. Each attachment is buffered individually. Folder mode bypasses ZIP limits.
- Attachment resolution supports file-service and sediment pointers, metadata attachments and generated images with DALL·E or generation metadata. Matching upload IDs are deduplicated. Assistant workspace and /mnt/data links use the conversation interpreter download route. Unsupported pointers, expired downloads and cross-origin restrictions can prevent recovery. Library-only references without a file ID still need validation. No permanent host permissions were added.

ZIP writer uses the local MIT-licensed fflate 0.8.4 Zip and ZipPassThrough exports bundled with esbuild 0.28.2. See vendor/fflate.LICENSE.

## What it does

- Exports the active path of the current ChatGPT conversation (alternate branches are excluded).
- Keeps user and assistant messages in their on-screen order.
- Preserves common formatting such as paragraphs, lists, links, code blocks, quotes, and tables.
- Lets you rename the `User` and `Assistant` speakers before exporting.
- Adds each assistant message's local creation time and, when available, its per-message `model_slug` to the assistant name.
- Provides a preview before saving an `.md` or `.txt` file.
- Runs locally in your browser and sends nothing to a third-party server.

## Install

This repository contains an unpacked Chrome extension. There is no build step.

### Option A: download the ZIP

1. On this GitHub page, select **Code → Download ZIP**.
2. Extract the downloaded archive to a permanent folder. Chrome needs that folder to remain available.
3. Open `chrome://extensions` in Chrome.
4. Turn on **Developer mode** in the top-right corner.
5. Select **Load unpacked**.
6. Choose the extracted folder containing `manifest.json`.
7. Optional: pin **ChatGPT Conversation Exporter** from Chrome's Extensions menu.

### Option B: clone with Git

```bash
git clone https://github.com/evigalar6/chatgpt_conversation_exporter.git
```

Then open `chrome://extensions`, enable **Developer mode**, select **Load unpacked**, and choose the cloned `chatgpt_conversation_exporter` folder.

The same unpacked-extension flow also works in Chromium-based Microsoft Edge at `edge://extensions`.

## Use

1. Sign in to [ChatGPT](https://chatgpt.com/) and open a saved conversation. Its address should contain `/c/` followed by the conversation ID.
2. Select the extension icon, then **Open exporter**.
3. In the panel that appears:
   - optionally change the assistant and user names;
   - choose **MD**, **TXT** or **HTML**;
   - select **Preview** to inspect the result;
   - select **Export** to download it.
4. Close the panel with **Close** or the <kbd>Esc</kbd> key.

For long conversations, the preview shows at most 200,000 characters and clearly marks a shortened preview. **Export** always downloads the complete text. Closing the panel cancels an in-progress load and clears the preview from memory.

### Markdown output

```md
**User:**
Hello!

***

**Assistant (Monday, 28 September, 14:05, gpt-5):**
Hi — how can I help?
```

### Plain-text output

```text
User:
Hello!

--------------------

Assistant (Monday, 28 September, 14:05, gpt-5):
Hi — how can I help?
```

## Permissions and privacy

The extension requests only:

- `activeTab` — temporary access to the tab where you explicitly open the extension;
- `scripting` — permission to open the exporter panel on that tab.

It does not request permanent access to your browsing history or every website. Conversation data is read from the current ChatGPT page, formatted in the browser, and downloaded directly to your device. No analytics or external data service is included.

## How extraction works

The extension tries these sources in order, stopping after a successful extraction:

1. the paginated conversation responses available to the signed-in ChatGPT page;
2. conversation data already present in the page state;
3. visible message content in the page as a fallback.

The primary source is loaded page by page until ChatGPT returns no older messages. Each request asks for up to 1000 turns; if ChatGPT rejects that batch size with HTTP 400, 413, or 422, the current load retries with 100 turns. A 429 response is not retried this way. The exporter deduplicates overlapping page boundaries and rejects unexpected page shapes rather than silently treating them as the end of a chat. When the full API load succeeds, it skips the potentially expensive page-state and DOM searches. The **Diagnostics** section shows the selected source, turn count, fallback errors, and number of API pages loaded.

Message extraction and formatting run in small batches so the page can respond between batches. The date formatter is reused, and the extension avoids JSON copies of conversation objects. The panel uses an opaque background without backdrop blur, leaves the site's history methods intact, and pauses its lightweight URL check while closed or in a background tab.

When you navigate to another conversation in the same ChatGPT tab, the exporter clears names, format, preview, and diagnostics. Results from an older in-progress export are ignored if the conversation changes before it finishes.

For branched chats, the `current_node` chain is followed so only the branch currently selected in ChatGPT is exported. Standard text mode skips image-only turns. Archive mode also checks recognized file-only messages.

## Troubleshooting

**“Open a specific ChatGPT conversation first.”**

Open a saved chat whose URL looks like `https://chatgpt.com/c/...`; the home page and temporary/new-chat pages do not have a conversation ID to export.

**The extension panel does not open.**

Refresh the ChatGPT tab, confirm the extension is enabled at `chrome://extensions`, and try again. Chrome blocks extensions on browser-owned pages such as `chrome://...`.

**Some messages are missing.**

Wait for the conversation to finish loading, reopen the exporter, and inspect **Diagnostics** in the panel. ChatGPT is a frequently changing web app, so its internal response or page structure may occasionally require an extension update.

**Changes from a new pull are not visible.**

Go to `chrome://extensions`, select **Reload** on the extension card, then refresh the ChatGPT tab.

## Development

The extension uses plain JavaScript, HTML, and CSS. Node.js 20 or newer is needed only for the automated checks; there are no npm dependencies.

```bash
npm test
npm run check
```

`npm test` runs parser regression tests. `npm run check` additionally syntax-checks every JavaScript entry point.

Key files:

- `manifest.json` — Manifest V3 metadata and permissions
- `popup.html`, `popup.css`, `popup.js` — extension popup
- `console-ui.js` — shared handheld theme and local canvas pixel art
- `overlay.js` — in-page exporter and ChatGPT extraction fallbacks
- `api.js` — authenticated conversation pagination and page merging
- `parser.js` — conversation-shape parsing and output formatting
- `tests/` — dependency-free Node.js regression tests

## Current limitations

- Standard text exports omit binary files. Archive mode is experimental.
- Rich formatting recovered from the visible page is best-effort.
- The extension relies on ChatGPT's current page behavior, which can change without notice.

This is an independent utility and is not affiliated with or endorsed by OpenAI.
