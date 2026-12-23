const assert = require("node:assert/strict");
const test = require("node:test");

const api = require("../api.js");

function message(id, createTime, role = "user") {
  return {
    id,
    create_time: createTime,
    author: { role },
    content: { content_type: "text", parts: [id] }
  };
}

test("walks backward through every conversation page", async () => {
  const initialConversation = {
    current_node: "m6",
    mapping: {
      m5: { id: "m5", parent: "m4", message: message("m5", 5) },
      m6: { id: "m6", parent: "m5", message: message("m6", 6, "assistant") }
    }
  };
  const requestedCursors = [];
  const pages = {
    m5: { messages: [message("m3", 3), message("m4", 4, "assistant")] },
    m3: { messages: [message("m1", 1), message("m2", 2, "assistant")] },
    m1: { messages: [] }
  };

  const result = await api.collectConversationPages({
    initialConversation,
    fetchPage: async (cursor) => {
      requestedCursors.push(cursor);
      return pages[cursor];
    }
  });

  assert.deepEqual(requestedCursors, ["m5", "m3", "m1"]);
  assert.equal(result.pagesFetched, 3);
  assert.deepEqual(result.conversationJson.messages.map(({ id }) => id), [
    "m1",
    "m2",
    "m3",
    "m4",
    "m5",
    "m6"
  ]);
});

test("deduplicates overlapping paging boundaries", async () => {
  const result = await api.collectConversationPages({
    initialConversation: { messages: [message("m3", 3), message("m4", 4)] },
    fetchPage: async (cursor) =>
      cursor === "m3"
        ? { messages: [message("m1", 1), message("m2", 2), message("m3", 3)] }
        : { messages: [] }
  });

  assert.deepEqual(result.conversationJson.messages.map(({ id }) => id), [
    "m1",
    "m2",
    "m3",
    "m4"
  ]);
});

test("rejects a paging loop instead of exporting a silent partial result", async () => {
  await assert.rejects(
    api.collectConversationPages({
      initialConversation: { messages: [message("m2", 2)] },
      fetchPage: async () => ({ messages: [message("m1", 1)] }),
      maxPages: 1
    }),
    /safety limit/
  );
});

test("rejects an unexpected page instead of treating it as the end of a complete conversation", async () => {
  await assert.rejects(
    api.collectConversationPages({
      initialConversation: { messages: [message("m2", 2)] },
      fetchPage: async () => ({ unexpected: true })
    }),
    /unable to confirm a complete export/
  );
});

test("stops pagination when the overlay closes or the conversation changes", async () => {
  let current = true;
  let requests = 0;
  await assert.rejects(
    api.collectConversationPages({
      initialConversation: { messages: [message("m2", 2)] },
      isCurrent: () => current,
      fetchPage: async () => {
        requests += 1;
        current = false;
        return { messages: [message("m1", 1)] };
      }
    }),
    /cancelled/
  );
  assert.equal(requests, 1);
});

test("rejects stalled or empty pages when the server reports more history", async () => {
  for (const messages of [[], [message("a", 2)]]) {
    await assert.rejects(api.collectConversationPages({
      initialConversation:{messages:[message("a", 2)]},
      fetchPage:async()=>({data:{messages,has_more:true}})
    }), /stalled|pending/);
  }
  await assert.rejects(api.collectConversationPages({
    initialConversation:{messages:[],has_more:true}
  }),/cursor/);
});

test("overlap with equal timestamps advances by the older page's new ID", async () => {
  const calls = [];
  const {conversationJson} = await api.collectConversationPages({
    initialConversation:{messages:[message("c", 3)]},
    async fetchPage(id) {
      calls.push(id);
      return id === "c" ? {messages:[message("c",3),message("b",3)],has_more:true}
        : {messages:[message("a",1)],has_more:false};
    }
  });
  assert.deepEqual(calls,["c","b"]);
  assert.deepEqual(conversationJson.messages.map(m=>m.id),["a","b","c"]);
});

test("mixed seconds and milliseconds share a timeline", () => {
  const sorted = api.mergeMessages([[message("late",1700000001),message("early",1700000000000)]]);
  assert.deepEqual(sorted.map(m=>m.id),["early","late"]);
});
