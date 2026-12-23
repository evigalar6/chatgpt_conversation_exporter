(() => {
let timestampFormatter;

function yieldToBrowser() {
  return globalThis.scheduler?.yield
    ? globalThis.scheduler.yield()
    : new Promise((resolve) => setTimeout(resolve, 0));
}

function checkOperation(isCurrent) {
  if (!isCurrent()) {
    throw new Error("Conversation export cancelled.");
  }
}

function normalizeText(value) {
  if (typeof value !== "string") {
    return "";
  }

  return value.replace(/\r\n/g, "\n").trim();
}

function extractTextParts(value) {
  if (typeof value === "string") {
    return [value];
  }

  if (Array.isArray(value)) {
    return value.flatMap(extractTextParts);
  }

  if (!value || typeof value !== "object") {
    return [];
  }

  if (value.content_type === "image_asset_pointer") {
    return [];
  }

  const directTextKeys = ["text", "value", "body"];
  const parts = [];

  for (const key of directTextKeys) {
    if (typeof value[key] === "string") {
      parts.push(value[key]);
    }
  }

  if (Array.isArray(value.parts)) {
    parts.push(...value.parts.flatMap(extractTextParts));
  }

  if (typeof value.content === "string") {
    parts.push(value.content);
  }

  if (Array.isArray(value.content)) {
    parts.push(...value.content.flatMap(extractTextParts));
  }

  if (Array.isArray(value.messages)) {
    parts.push(...value.messages.flatMap(extractTextParts));
  }

  if (typeof value.message === "object") {
    parts.push(...extractTextParts(value.message));
  }

  if (typeof value.output_text === "string") {
    parts.push(value.output_text);
  }

  if (typeof value.input_text === "string") {
    parts.push(value.input_text);
  }

  if (typeof value.transcript === "string") {
    parts.push(value.transcript);
  }

  return parts;
}

function getRole(candidate) {
  const rawRole =
    candidate?.role ??
    candidate?.author?.role ??
    candidate?.message?.author?.role ??
    candidate?.message?.role ??
    candidate?.speaker ??
    candidate?.type ??
    "";

  if (typeof rawRole !== "string") {
    return "";
  }

  return rawRole.toLowerCase();
}

function isHiddenMessage(candidate) {
  return [candidate?.metadata, candidate?.message?.metadata].some(metadata =>
    metadata?.is_visually_hidden_from_conversation ||
    metadata?.is_user_system_message ||
    metadata?.is_contextual_answers_system_message
  );
}

function getMessageText(candidate) {
  // Wrappers often mirror the same text under multiple keys. Preserve repeated
  // parts within one payload, but never join alternative representations.
  for (const source of [candidate?.message?.content, candidate?.content, candidate?.text,
    candidate?.message, candidate?.parts, candidate?.body]) {
    const text = extractTextParts(source).map(normalizeText).filter(Boolean).join("\n");
    if (text) return text;
  }
  return "";
}

function getModelSlug(candidate) {
  const metadata = candidate?.metadata ?? candidate?.message?.metadata ?? {};
  const modelSlug =
    metadata.model_slug ??
    metadata.resolved_model_slug ??
    metadata.default_model_slug ??
    candidate?.model_slug ??
    candidate?.message?.model_slug ??
    "";

  return typeof modelSlug === "string" ? normalizeText(modelSlug) : "";
}

function getCreateTime(candidate) {
  const createTime = candidate?.create_time ?? candidate?.message?.create_time;

  if (createTime === null || createTime === undefined || createTime === "") {
    return null;
  }

  const numericCreateTime = Number(createTime);
  return Number.isFinite(numericCreateTime) ? numericCreateTime : null;
}

function formatCreateTime(createTime) {
  if (!Number.isFinite(createTime)) {
    return "";
  }

  const milliseconds = Math.abs(createTime) >= 100_000_000_000
    ? createTime
    : createTime * 1000;
  const date = new Date(milliseconds);

  if (Number.isNaN(date.getTime())) {
    return "";
  }

  timestampFormatter ??= new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  });
  const parts = timestampFormatter.formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));

  if (!values.weekday || !values.day || !values.month || !values.hour || !values.minute) {
    return "";
  }

  return `${values.weekday}, ${values.day} ${values.month}, ${values.hour}:${values.minute}`;
}

function getConversationPathFromMapping(input) {
  if (!input?.mapping || typeof input.mapping !== "object") {
    return [];
  }

  const path = [];
  const seen = new Set();
  let currentNodeId = input.current_node;

  while (currentNodeId && input.mapping[currentNodeId] && !seen.has(currentNodeId)) {
    seen.add(currentNodeId);
    path.push(input.mapping[currentNodeId]);
    currentNodeId = input.mapping[currentNodeId].parent;
  }

  return path.reverse();
}

function getSortedMappingMessages(input) {
  if (!input?.mapping || typeof input.mapping !== "object") {
    return [];
  }

  return Object.values(input.mapping).sort((left, right) => {
    const leftTime = Number(left?.message?.create_time ?? left?.create_time ?? 0);
    const rightTime = Number(right?.message?.create_time ?? right?.create_time ?? 0);

    if (leftTime !== rightTime) {
      return leftTime - rightTime;
    }

    return String(left?.id ?? "").localeCompare(String(right?.id ?? ""));
  });
}

function getCandidateMessageArrays(input) {
  const candidates = [];

  if (Array.isArray(input)) {
    candidates.push(input);
  }

  const candidateArrays = [
    input?.messages,
    input?.conversation,
    input?.conversation?.messages,
    input?.data?.messages,
    input?.data?.conversation?.messages,
    input?.linear_conversation,
    input?.conversation?.linear_conversation,
    input?.data?.linear_conversation
  ];

  for (const candidate of candidateArrays) {
    if (Array.isArray(candidate)) {
      candidates.push(candidate);
    }
  }

  const mappingPath = getConversationPathFromMapping(input);
  if (mappingPath.length && !mappingPath[0]?.parent) return [mappingPath];
  if (mappingPath.length) {
    candidates.push(mappingPath);
  }

  const mappingPathIsIncomplete = Boolean(mappingPath[0]?.parent);
  if (!mappingPath.length || mappingPathIsIncomplete) {
    const mappingMessages = getSortedMappingMessages(input);
    if (mappingMessages.length) {
      candidates.push(mappingMessages);
    }
  }

  return [...new Set(candidates)];
}

function scoreTurns(turns) {
  return turns.reduce((total, turn) => total + turn.text.length, 0) + turns.length * 1000;
}

function extractTurnsFromMessages(rawMessages) {
  const turns = [];

  for (const rawMessage of rawMessages) {
    if (isHiddenMessage(rawMessage)) {
      continue;
    }

    const role = getRole(rawMessage);
    const contentType =
      rawMessage?.content?.content_type ??
      rawMessage?.message?.content?.content_type ??
      "";
    const text = getMessageText(rawMessage);

    if (!text) {
      continue;
    }

    if (
      contentType &&
      !["text", "multimodal_text"].includes(String(contentType).toLowerCase())
    ) {
      continue;
    }

    if (role.includes("assistant")) {
      turns.push({
        role: "assistant",
        text,
        createTime: getCreateTime(rawMessage),
        modelSlug: getModelSlug(rawMessage)
      });
      continue;
    }

    if (role.includes("user") || role.includes("human")) {
      turns.push({ role: "user", text });
    }
  }

  return turns;
}

function extractTurns(parsedJson) {
  const candidateArrays = getCandidateMessageArrays(parsedJson);
  let bestTurns = [];
  let bestScore = -1;

  for (const candidate of candidateArrays) {
    const turns = extractTurnsFromMessages(candidate);
    const score = scoreTurns(turns);

    if (score > bestScore) {
      bestTurns = turns;
      bestScore = score;
    }
  }

  return bestTurns;
}

async function extractTurnsAsync(parsedJson, isCurrent = () => true) {
  checkOperation(isCurrent);
  let bestTurns = [];
  let bestScore = -1;

  for (const messages of getCandidateMessageArrays(parsedJson)) {
    const turns = [];
    for (let index = 0; index < messages.length; index += 200) {
      checkOperation(isCurrent);
      turns.push(...extractTurnsFromMessages(messages.slice(index, index + 200)));
      await yieldToBrowser();
    }
    const score = scoreTurns(turns);
    if (score > bestScore) {
      bestTurns = turns;
      bestScore = score;
    }
  }
  checkOperation(isCurrent);
  return bestTurns;
}

function formatTurn(turn, assistantName, userName, isPlainText) {
  const timestamp = formatCreateTime(turn.createTime);
  const assistantDetails = [timestamp, turn.modelSlug].filter(Boolean);
  const speaker = turn.role === "assistant"
    ? `${assistantName}${assistantDetails.length ? ` (${assistantDetails.join(", ")})` : ""}`
    : userName;
  const heading = isPlainText ? `${speaker}:` : `**${speaker}:**`;
  const text = turn.role === "assistant" && globalThis.__orbitRich
    ? globalThis.__orbitRich.render(turn.text, isPlainText ? "txt" : "md")
    : turn.text;
  return `${heading}\n${text}`;
}

function formatTurns(turns, assistantName = "Assistant", userName = "User", format = "md") {
  const isPlainText = String(format).toLowerCase() === "txt";
  const separator = isPlainText ? "--------------------" : "***";

  return turns
    .map((turn) => formatTurn(turn, assistantName, userName, isPlainText))
    .join(`\n\n${separator}\n\n`);
}

async function formatTurnsAsync(
  turns,
  assistantName = "Assistant",
  userName = "User",
  format = "md",
  isCurrent = () => true
) {
  const isPlainText = String(format).toLowerCase() === "txt";
  const separator = isPlainText ? "--------------------" : "***";
  const parts = [];

  for (let index = 0; index < turns.length; index += 200) {
    checkOperation(isCurrent);
    for (const turn of turns.slice(index, index + 200)) {
      parts.push(formatTurn(turn, assistantName, userName, isPlainText));
    }
    await yieldToBrowser();
  }
  checkOperation(isCurrent);
  return parts.join(`\n\n${separator}\n\n`);
}

function parseConversationJson(
  rawJson,
  assistantName = "Assistant",
  userName = "User",
  format = "md"
) {
  if (!rawJson) {
    throw new Error("Load a conversation JSON first.");
  }

  let parsedJson;
  try {
    parsedJson = typeof rawJson === "string" ? JSON.parse(rawJson) : rawJson;
  } catch (_error) {
    throw new Error("The JSON is invalid.");
  }

  const turns = extractTurns(parsedJson);
  if (!turns.length) {
    throw new Error("No user or assistant messages were found in this JSON shape.");
  }

  return {
    formattedText: formatTurns(turns, assistantName, userName, format),
    parsedJson,
    turns
  };
}

function sanitizeFilenamePart(value, fallback) {
  const safeValue = String(value || "")
    .replace(/[\\/:*?"<>|]+/g, " ")
    .replace(/[\x00-\x1f\x7f]/g, " ")
    .replace(/\s+/g, " ")
    .trim().replace(/[. ]+$/, "");

  return safeValue || fallback;
}

globalThis.__conversationExporterParser = Object.freeze({
  isHiddenMessage, extractTurnsFromMessages, formatTurn,
  extractTurnsAsync,
  formatTurnsAsync,
  parseConversationJson,
  sanitizeFilenamePart
});
})();
