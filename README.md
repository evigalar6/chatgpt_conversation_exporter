<div align="center">
  <img src="icons/icon128.png" width="96" height="96" alt="Conversation Exporter icon">
  <h1>ChatGPT Conversation Exporter</h1>
  <p>Export the conversation you are viewing as Markdown, plain text or offline HTML.</p>
  <img src="docs/Orbit.png" width="410" alt="Orbit exporter panel with a pixel astronaut, speaker names, MD and TXT options, and preview and export buttons">
</div>

## Orbit Archives · v1.3.3

[Download ZIP from main](https://github.com/evigalar6/chatgpt_conversation_exporter/archive/refs/heads/main.zip) · [Install](#install) · [Update](#update) · [Roadmap](ROADMAP.md)

Choose **MD**, **TXT** or **HTML**. Preview shows the current conversation as text. HTML opens offline with local images and displays Markdown syntax as plain text.

- **With attachments** puts the conversation, a manifest and the available assistant files in a ZIP. Enable **Include user attachments** to add your uploads. When uploads are disabled, a file ID found in a user message stays excluded even if the assistant or an image tool repeats it. This filter does not redact message text or detect copies with new IDs.
- **Embed local images** shows images inline in HTML and Markdown. **Group by type** separates images from other files under each speaker. Extract the whole ZIP before opening the conversation.
- **All project chats** (beta) exports chats one at a time from a project conversation. Open `index.md` to find a chat or inspect its report. Files attached only to the project are outside the export.
- **Incremental folder backup** (beta) writes snapshots to a dedicated folder. Choose the same folder and settings next time. Orbit verifies timestamps and file hashes before reusing a snapshot. It keeps previous snapshots and updates the indexes. A snapshot with unavailable attachments leaves the last complete snapshot in place so the next sync retries.

After upgrading from 1.3.2, the first Sync with attachments rebuilds snapshots once to apply the upload filter. Existing snapshots stay on disk. Review earlier exports before sharing them.

### Recover an interrupted folder backup

Run Sync again with the same destination and chat or project. Keep `orbit-sync.json` in the backup folder. Orbit uses it to track recovery.

- During collection, Orbit leaves the previous indexes and `latest.json` files in place. Interrupted downloads may leave unreferenced snapshots. Orbit keeps them and may download those chats again.
- Once collection finishes, Orbit records the pending metadata before updating any pointers. If publication stops, `index.md` and `manifest.json` can temporarily disagree. The next Sync replays the pending updates before processing chats, even if the format has changed.
- After both indexes close successfully, the journal returns to `idle`. During recovery, Orbit checks pending updates against their stored hashes before publishing them. If a pending file has changed or disappeared, Sync collects a fresh backup and preserves local edits. Older backups without a journal work as before.

A fresh Sync needs access to ChatGPT and the backup folder. Avoid running simultaneous backups from different browsers or devices.

### Choosing ZIP output

Leave Advanced settings → ZIP output on Auto for everyday use.

| Export | Auto behavior |
| --- | --- |
| One chat without attachments | Download the selected document directly |
| One chat with attachments | Build a ZIP in memory (256 MB max) |
| All project chats | Ask where to stream the ZIP (4 GB max). Use memory if the browser lacks the save picker. |
| Incremental backup | Write directly to a folder, independent of ZIP settings |

Choose Stream to disk for a large single chat, or In-memory ZIP to skip the save dialog for small projects. Canceling the picker stops the export. If a disk write fails, Orbit does not restart the export in memory.

The progress counter shows attachment data received across chats, including partial transfers. Each attachment is buffered individually up to 128 MB. Disk writes use blocks of at most 1 MiB. ZIP sizes include file headers and the directory. For more than 65,534 entries or 4 GB, use folder backup. ZIP64 is not supported.

### Reading the export report

| Panel or index | Meaning |
| --- | --- |
| Saved | Orbit wrote the conversation and all recognized attachments you selected. |
| Saved with unavailable attachments | Orbit wrote the conversation. At least one selected attachment could not be saved. |
| Unchanged | Orbit verified and reused an existing folder snapshot. |
| Failed | Orbit could not export this conversation. |

The project summary counts chats in separate categories. The final unavailable count measures files. For example, one chat with three missing files counts as one saved chat with a warning and three unavailable files.

The root `manifest.json` lists issues by chat. The per-chat manifest lists attachment numbers, message positions, filenames and results. Numbers run across all folders in a chat. For compatibility, the JSON status for a chat saved with unavailable attachments remains `partial`.

A lookup error means Orbit could not obtain a download link. A download error means it received a link but could not save the file. HTTP 404 alone cannot confirm deletion. Deleted or expired attachments may remain unavailable. Check important files before relying on the backup.

ZIP writer uses the local MIT-licensed fflate 0.8.4 Zip and ZipPassThrough exports bundled with esbuild 0.28.2. See vendor/fflate.LICENSE.

## What it does

- Uses the active branch when ChatGPT supplies a complete conversation path.
- Keeps user and assistant messages in their on-screen order.
- Preserves common formatting such as paragraphs, lists, links, code blocks, quotes, and tables.
- Lets you rename the `User` and `Assistant` speakers before exporting.
- Adds each assistant message's local creation time and, when available, its per-message `model_slug` to the assistant name.
- Provides a preview before saving a Markdown, text or HTML file.
- Runs locally in your browser and sends nothing to a third-party server.

## Install

This repository contains an unpacked Chrome extension. There is no build step.

### Download the current version

1. Open the [repository on `main`](https://github.com/evigalar6/chatgpt_conversation_exporter/tree/main) and select **Code → Download ZIP**, or [download the same ZIP directly](https://github.com/evigalar6/chatgpt_conversation_exporter/archive/refs/heads/main.zip).
2. Extract the ZIP to a permanent location. Chrome needs the extracted folder to stay in place.
3. Open `chrome://extensions` in Chrome or `edge://extensions` in Microsoft Edge.
4. Enable **Developer mode** and select **Load unpacked**.
5. Choose the folder that contains `manifest.json`, usually `chatgpt_conversation_exporter-main` inside the extracted folder.
6. Optionally, pin **ChatGPT Conversation Exporter** from the Extensions menu.

### Clone with Git

If you prefer Git, clone the repository and follow steps 3–6 above using the cloned `chatgpt_conversation_exporter` folder.

```bash
git clone --branch main https://github.com/evigalar6/chatgpt_conversation_exporter.git
```

## Update

- **ZIP installation** — Download a fresh ZIP from `main`, extract it, and replace the extension files in the folder you originally loaded. Keep `manifest.json` at the same path.
- **Git installation** — Run `git pull --ff-only` in the cloned folder on `main`.

Then open your browser’s extensions page, click **Reload** on the exporter, and refresh any open ChatGPT tabs.

## Use

1. Sign in to [ChatGPT](https://chatgpt.com/) and open a saved conversation. Its address should contain `/c/` followed by the conversation ID.
2. Select the extension icon, then **Open exporter**.
3. In the panel that appears:
   - optionally change the assistant and user names;
   - choose **MD**, **TXT** or **HTML**;
   - select **Preview** to inspect the result;
   - select **Export** to download it.
4. Close the panel with **Close** or the <kbd>Esc</kbd> key.

For long conversations, the preview shows at most 200,000 characters and clearly marks a shortened preview. The preview limit does not truncate the downloaded document. If the panel reports a fallback, check the first and last messages before relying on the export. Closing the panel cancels an in-progress load and clears the preview from memory.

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

The extension requests two permissions.

- `activeTab` — temporary access to the tab where you explicitly open the extension;
- `scripting` — permission to open the exporter panel on that tab.

It does not request permanent access to your browsing history or every website. Conversation data is read from the current ChatGPT page, formatted in the browser, and downloaded directly to your device. No analytics or external data service is included.

## How extraction works

Archive and folder exports use the signed-in ChatGPT API. For a standard single-chat export, Orbit tries these sources in order.

1. the paginated conversation responses available to the signed-in ChatGPT page;
2. conversation data already present in the page state;
3. visible message content in the page as a fallback.

The primary source is loaded page by page until ChatGPT returns no older messages. Each request asks for up to 1000 turns; if ChatGPT rejects that batch size with HTTP 400, 413, or 422, the current load retries with 100 turns. A 429 response is not retried this way. If a page explicitly reports more history but supplies no new messages, the API load fails. ZIP and folder exports never substitute page text for a failed API request. The exporter deduplicates overlapping page boundaries and rejects unexpected page shapes rather than silently treating them as the end of a chat. When the full API load succeeds, it skips the potentially expensive page-state and DOM searches. The **Diagnostics** section shows the selected source, turn count, fallback errors, and number of API pages loaded.

Message extraction and formatting run in small batches so the page can respond between batches. The date formatter is reused, and the extension avoids JSON copies of conversation objects. The panel uses an opaque background without backdrop blur, leaves the site's history methods intact, and pauses its lightweight URL check while closed or in a background tab.

When you navigate to another conversation in the same ChatGPT tab, the exporter clears names, format, preview, and diagnostics. Results from an older in-progress export are ignored if the conversation changes before it finishes.

For branched chats, a complete `current_node` chain takes priority over longer lists of replies. Page-state and visible-page fallbacks may omit older turns or include alternate replies when branch information is incomplete. Standard text mode skips image-only turns. Archive mode also checks recognized file-only messages.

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

`npm test` runs parser, pagination, archive and backup regression tests. `npm run check` additionally syntax-checks every JavaScript entry point.

The main files are listed below.

- `manifest.json` — Manifest V3 metadata and permissions
- `popup.html`, `popup.css`, `popup.js` — extension popup
- `console-ui.js` — shared handheld theme and local canvas pixel art
- `overlay.js` — in-page exporter and ChatGPT extraction fallbacks
- `archive.js` — attachment lookup, local links, HTML and ZIP output
- `backup.js` — project export, reports and incremental snapshots
- `api.js` — authenticated conversation pagination and page merging
- `parser.js` — conversation-shape parsing and output formatting
- `tests/` — dependency-free Node.js regression tests

## Current limitations

- Standard text exports omit binary files. Archive mode is experimental.
- Rich formatting recovered from the visible page is best-effort.
- The extension relies on ChatGPT's current page behavior, which can change without notice.

This is an independent utility and is not affiliated with or endorsed by OpenAI.
