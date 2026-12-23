# Orbit archive roadmap

The preservation target is a portable folder that still reads offline. A successful download alone does not establish completeness. Keep the current single-file Markdown and text workflow as the default.

## 1.3 · Conversation archives

- Add HTML with escaped chat content, speaker labels, time and model, local image previews and file links. Preserve source Markdown in the first reader. Follow up with sanitized rich Markdown, code, tables and math.
- With attachments produces a ZIP containing conversation.md, .txt or .html, manifest.json and role-specific files. Include user attachments defaults to off. Allow image embedding and grouping by type separately.
- Bind assets to active branch messages, including attachment-only messages. Deduplicate by stable identifiers, retain original names in metadata and generate safe relative paths.
- Validate upload, image generation tool output, Library and sandbox adapters against redacted fixtures. Never infer file ownership from a filename alone. Report missing, expired, unsupported and inaccessible items separately. No credentials or temporary download URLs in archive metadata.
- Check recovered bytes, provenance, cancellation, failed downloads and offline rendering. Keep a visible warning until coverage has been verified on real conversations.

## 1.4 · Offline reading and GenUI

- Reconstruct supported assistant widgets from saved message text in single chats, ZIPs and folder snapshots. Preserve the initial state and expandable widget source in offline HTML.
- Use readable labels and data tables in Markdown and plain text where possible. Keep unsupported content as source. Never execute code from conversations.
- Test mixed Markdown, nested layouts, charts, SVG, unknown widgets and broken markup. See [format coverage and limitations](README.md#genui-in-exported-conversations).
- Future work includes more widget schemas, accessible chart alternatives and offline math typesetting.

## Project exports

- Discover project ID, validate paginated membership and handle duplicate pages. Include a project picker with all/selected chats and a preflight summary. Keep project knowledge files separate from message attachments.
- Fetch sequentially. Produce one folder per chat with stable IDs, a linked index, per-chat manifests and an overall result. Never substitute another chat's DOM on API failure.
- Check ordinary and project chats, pagination, missing permissions, deleted chats and interrupted runs. Require a terminal page before claiming an exhaustive inventory.

## 1.5 · Resilience

- Stream ZIP output to disk when supported. Limit in-memory downloads and test ZIP64 or split archives before enabling multi-gigabyte jobs.
- Add bounded retries, Retry-After handling, progress, cancellation, explicit retry-failed and durable checkpoints. Reacquire expired URLs on retry. Never mark incomplete work as synced.
- Verify checksums after extraction, test low storage, offline interruptions, file collisions and cancellation during writes.

## 2.0 · Incremental backup

- Select a local directory explicitly. Use project and conversation IDs, server update markers, export settings and schema version to decide what can be skipped.
- Validate local files before skipping. Commit new snapshots before advancing the index. Retain previous snapshots, local edits and deleted chats. Never silently delete files.
- Resume interrupted runs from verified checkpoints. Show new, changed, unchanged and failed totals. Offer full verification and a portable ZIP fallback where directory access is unavailable.

## Fixture gate

Use synthetic examples in version control. For investigation keep message structure, role, content types, pointer prefixes and relationships. Replace identifiers consistently. Remove personal text, binary data, authorization headers, cookies and signed query strings. Do not commit raw chat exports.
