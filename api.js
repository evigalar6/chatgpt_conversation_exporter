(function (globalScope) {
  function getMessageId(message) {
    return String(message?.id ?? message?.message?.id ?? "").trim();
  }

  function getMessageTime(message) {
    const raw = message?.create_time ?? message?.message?.create_time;
    if (raw == null || raw === "") return null;
    const value = Number(raw);
    return Number.isFinite(value) ? (value >= 1e11 ? value / 1000 : value) : null;
  }

  function getActiveMappingMessages(conversation) {
    const mapping = conversation?.mapping;
    if (!mapping || typeof mapping !== "object") {
      return [];
    }

    const nodes = [];
    const seen = new Set();
    let nodeId = conversation.current_node;

    while (nodeId && mapping[nodeId] && !seen.has(nodeId)) {
      seen.add(nodeId);
      nodes.push(mapping[nodeId]);
      nodeId = mapping[nodeId].parent;
    }

    return nodes
      .reverse()
      .map((node) => node?.message)
      .filter(Boolean);
  }

  function getInitialMessages(conversation) {
    const active = getActiveMappingMessages(conversation);
    if (active.length) return active;
    const candidates = [
      conversation?.messages,
      conversation?.linear_conversation
    ].filter(Array.isArray);

    return candidates.sort((left, right) => right.length - left.length)[0] || [];
  }

  function getOldestMessageId(messages) {
    let oldestId = "";
    let oldestTime = Infinity;

    for (const message of messages) {
      const id = getMessageId(message);
      if (!id) {
        continue;
      }

      const time = getMessageTime(message);
      if (time !== null && time < oldestTime) {
        oldestId = id;
        oldestTime = time;
      } else if (!oldestId) {
        oldestId = id;
      }
    }

    return oldestId;
  }

  function mergeMessages(messageArrays) {
    const uniqueMessages = [];
    const seenIds = new Set();

    for (const messages of messageArrays) {
      for (const message of messages) {
        const id = getMessageId(message);
        if (id && seenIds.has(id)) {
          continue;
        }
        if (id) {
          seenIds.add(id);
        }
        uniqueMessages.push({ message, position: uniqueMessages.length });
      }
    }

    uniqueMessages.sort((left, right) => {
      const leftTime = getMessageTime(left.message);
      const rightTime = getMessageTime(right.message);

      if (leftTime !== null && rightTime !== null && leftTime !== rightTime) {
        return leftTime - rightTime;
      }
      if (leftTime !== null && rightTime === null) {
        return -1;
      }
      if (leftTime === null && rightTime !== null) {
        return 1;
      }
      return left.position - right.position;
    });

    return uniqueMessages.map(({ message }) => message);
  }

  function getPageMessages(page) {
    if (Array.isArray(page?.messages)) {
      return page.messages;
    }
    if (Array.isArray(page?.data?.messages)) {
      return page.data.messages;
    }
    throw new Error("Unrecognized conversation page; unable to confirm a complete export.");
  }

  async function collectConversationPages({
    initialConversation,
    fetchPage,
    maxPages = 2000,
    onProgress,
    isCurrent = () => true
  }) {
    const initialMessages = getInitialMessages(initialConversation);
    const messageArrays = [initialMessages];
    const knownIds = new Set(initialMessages.map(getMessageId).filter(Boolean));
    const seenCursors = new Set();
    let cursor = getOldestMessageId(initialMessages);
    let pagesFetched = 0;
    if (!cursor && initialConversation?.has_more === true) {
      throw Error("Missing conversation cursor while more messages are pending.");
    }
    let complete = !cursor;

    while (cursor && pagesFetched < maxPages && !seenCursors.has(cursor)) {
      if (!isCurrent()) {
        throw new Error("Conversation export cancelled.");
      }
      seenCursors.add(cursor);
      const page = await fetchPage(cursor);
      if (!isCurrent()) {
        throw new Error("Conversation export cancelled.");
      }
      pagesFetched += 1;
      const pageMessages = getPageMessages(page);

      const more = page.has_more ?? page.data?.has_more;
      if (!pageMessages.length) {
        if (more === true) throw Error("Empty conversation page with more messages pending.");
        complete = true;
        break;
      }

      const newMessages = pageMessages.filter((message) => {
        const id = getMessageId(message);
        if (id && knownIds.has(id)) {
          return false;
        }
        if (id) {
          knownIds.add(id);
        }
        return true;
      });

      if (!newMessages.length) {
        if (more === true) throw Error("Conversation pagination stalled before the last page.");
        complete = true;
        break;
      }

      messageArrays.push(newMessages);
      onProgress?.({ pagesFetched, messagesFetched: knownIds.size });

      if (more === false) {
        complete = true;
        break;
      }
      const nextCursor = getOldestMessageId(newMessages);
      if (!nextCursor || seenCursors.has(nextCursor)) {
        throw Error("Cannot continue conversation pagination without a fresh message ID.");
      }
      cursor = nextCursor;
    }

    if (!complete) {
      throw new Error(`Conversation pagination exceeded the ${maxPages}-page safety limit.`);
    }

    return {
      conversationJson: {
        ...initialConversation,
        messages: mergeMessages(messageArrays.reverse())
      },
      pagesFetched
    };
  }

  const api = {
    collectConversationPages,
    getActiveMappingMessages,
    getInitialMessages,
    getOldestMessageId,
    mergeMessages
  };

  globalScope.__conversationExporterApi = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
