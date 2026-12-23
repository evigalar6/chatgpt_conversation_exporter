const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const parserSource = fs.readFileSync(
  path.join(__dirname, "..", "parser.js"),
  "utf8"
);
const context = { setTimeout };
vm.createContext(context);
vm.runInContext(parserSource, context, { filename: "parser.js" });
const parser = context.__conversationExporterParser;

function parse(input, assistantName = "Assistant", userName = "User", format = "md") {
  return parser.parseConversationJson(
    JSON.stringify(input),
    assistantName,
    userName,
    format
  );
}

test("extracts a basic messages array", () => {
  const result = parse({
    messages: [
      { role: "system", content: "internal prompt" },
      { role: "user", content: "Hello" },
      { role: "assistant", content: "Hi there" }
    ]
  });

  assert.deepEqual(
    Array.from(result.turns, ({ role, text }) => ({ role, text })),
    [
      { role: "user", text: "Hello" },
      { role: "assistant", text: "Hi there" }
    ]
  );
});

test("follows current_node and excludes alternate mapping branches", () => {
  const result = parse({
    current_node: "assistant-active",
    mapping: {
      root: { id: "root", parent: null, message: null },
      user: {
        id: "user",
        parent: "root",
        message: {
          author: { role: "user" },
          content: { content_type: "text", parts: ["Question"] }
        }
      },
      "assistant-active": {
        id: "assistant-active",
        parent: "user",
        message: {
          author: { role: "assistant" },
          content: { content_type: "text", parts: ["Selected answer"] }
        }
      },
      "assistant-alternate": {
        id: "assistant-alternate",
        parent: "user",
        message: {
          author: { role: "assistant" },
          content: { content_type: "text", parts: ["Old alternate answer"] }
        }
      }
    }
  });

  assert.deepEqual(
    Array.from(result.turns, ({ role, text }) => ({ role, text })),
    [
      { role: "user", text: "Question" },
      { role: "assistant", text: "Selected answer" }
    ]
  );
});

test("prefers a complete linear payload over a paged mapping path", () => {
  const messages = Array.from({ length: 40 }, (_, index) => ({
    id: `message-${index}`,
    role: index % 2 === 0 ? "user" : "assistant",
    content: `Turn ${index + 1}`
  }));
  const mapping = {};

  for (let index = 25; index < messages.length; index += 1) {
    const message = messages[index];
    mapping[message.id] = {
      id: message.id,
      parent: index === 25 ? "message-24" : `message-${index - 1}`,
      message: {
        author: { role: message.role },
        content: { content_type: "text", parts: [message.content] }
      }
    };
  }

  const result = parse({
    messages,
    current_node: "message-39",
    mapping
  });

  assert.equal(result.turns.length, 40);
  assert.equal(result.turns[0].text, "Turn 1");
  assert.equal(result.turns.at(-1).text, "Turn 40");
});

test("recovers older mapping nodes when the active path has a paging gap", () => {
  const mapping = {};

  for (let index = 0; index < 40; index += 1) {
    const id = `message-${index}`;
    mapping[id] = {
      id,
      parent:
        index === 0 ? null : index === 25 ? "unloaded-page-boundary" : `message-${index - 1}`,
      message: {
        create_time: index,
        author: { role: index % 2 === 0 ? "user" : "assistant" },
        content: { content_type: "text", parts: [`Turn ${index + 1}`] }
      }
    };
  }

  const result = parse({
    current_node: "message-39",
    mapping
  });

  assert.equal(result.turns.length, 40);
  assert.equal(result.turns[0].text, "Turn 1");
  assert.equal(result.turns.at(-1).text, "Turn 40");
});

test("omits visually hidden messages and image-only parts", () => {
  const result = parse({
    messages: [
      {
        role: "user",
        metadata: { is_visually_hidden_from_conversation: true },
        content: "hidden"
      },
      {
        role: "user",
        content: {
          content_type: "multimodal_text",
          parts: [
            { content_type: "image_asset_pointer", asset_pointer: "file-service://example" },
            "Describe this image"
          ]
        }
      },
      { role: "assistant", content: "A description" }
    ]
  });

  assert.deepEqual(
    Array.from(result.turns, ({ role, text }) => ({ role, text })),
    [
      { role: "user", text: "Describe this image" },
      { role: "assistant", text: "A description" }
    ]
  );
});

test("formats Markdown and plain text differently", () => {
  const input = {
    messages: [
      { role: "user", content: "Hello" },
      { role: "assistant", content: "Hi" }
    ]
  };

  assert.equal(
    parse(input, "Bot", "Val", "md").formattedText,
    "**Val:**\nHello\n\n***\n\n**Bot:**\nHi"
  );
  assert.equal(
    parse(input, "Bot", "Val", "txt").formattedText,
    "Val:\nHello\n\n--------------------\n\nBot:\nHi"
  );
});

test("appends the per-message model slug to assistant names when available", () => {
  const result = parse({
    messages: [
      { role: "user", content: "Hello" },
      {
        author: { role: "assistant" },
        content: { content_type: "text", parts: ["Hi"] },
        metadata: { model_slug: "gpt-5-6-thinking" }
      },
      {
        author: { role: "assistant" },
        content: { content_type: "text", parts: ["No model metadata"] }
      }
    ]
  }, "Kai", "Val");

  assert.equal(
    result.formattedText,
    "**Val:**\nHello\n\n***\n\n**Kai (gpt-5-6-thinking):**\nHi\n\n***\n\n**Kai:**\nNo model metadata"
  );
});

test("places the assistant creation timestamp before the model slug", () => {
  const localCreateTime = new Date(2026, 8, 28, 14, 5).getTime() / 1000;
  const input = {
    messages: [
      { role: "user", content: "Hello", create_time: localCreateTime - 60 },
      {
        author: { role: "assistant" },
        content: { content_type: "text", parts: ["Hi"] },
        create_time: localCreateTime,
        metadata: { model_slug: "gpt-5-6-thinking" }
      }
    ]
  };

  assert.equal(
    parse(input, "Kai", "Val", "md").formattedText,
    "**Val:**\nHello\n\n***\n\n**Kai (Monday, 28 September, 14:05, gpt-5-6-thinking):**\nHi"
  );
  assert.equal(
    parse(input, "Kai", "Val", "txt").formattedText,
    "Val:\nHello\n\n--------------------\n\nKai (Monday, 28 September, 14:05, gpt-5-6-thinking):\nHi"
  );
});

test("formats nested millisecond timestamps and keeps safe fallbacks", () => {
  const localCreateTime = new Date(2026, 8, 28, 0, 7).getTime();
  const result = parse({
    current_node: "assistant-invalid-time",
    mapping: {
      root: { id: "root", parent: null, message: null },
      "assistant-with-time": {
        id: "assistant-with-time",
        parent: "root",
        message: {
          create_time: localCreateTime,
          author: { role: "assistant" },
          content: { content_type: "text", parts: ["Timestamp only"] }
        }
      },
      "assistant-invalid-time": {
        id: "assistant-invalid-time",
        parent: "assistant-with-time",
        message: {
          create_time: "not-a-timestamp",
          author: { role: "assistant" },
          content: { content_type: "text", parts: ["Model only"] },
          metadata: { model_slug: "gpt-5" }
        }
      }
    }
  });

  assert.equal(
    result.formattedText,
    "**Assistant (Monday, 28 September, 00:07):**\nTimestamp only\n\n***\n\n**Assistant (gpt-5):**\nModel only"
  );
});

test("sanitizes filenames and rejects invalid input", () => {
  assert.equal(parser.sanitizeFilenamePart('  A/B: C*?  ', "fallback"), "A B C");
  assert.equal(parser.sanitizeFilenamePart("", "fallback"), "fallback");
  assert.throws(() => parser.parseConversationJson("{"), /JSON is invalid/);
  assert.throws(
    () => parser.parseConversationJson('{"messages":[]}'),
    /No user or assistant messages/
  );
});

test("accepts an existing object without copying the conversation through JSON", () => {
  const input = {
    messages: [{ role: "assistant", content: "Object input" }],
    toJSON() { throw new Error("The conversation must not be serialized"); }
  };
  assert.equal(parser.parseConversationJson(input).formattedText, "**Assistant:**\nObject input");
});

test("does not sort unused mapping branches when the active path is complete", () => {
  const input = {
    current_node: "active",
    mapping: {
      active: {
        parent: null,
        message: { author: { role: "assistant" }, content: { content_type: "text", parts: ["Active branch"] } }
      },
      alternate: {
        message: {
          author: { role: "assistant" }, content: { content_type: "text", parts: ["Alternate branch"] },
          get create_time() { throw new Error("Do not inspect unused branches"); }
        }
      }
    }
  };
  assert.equal(parser.parseConversationJson(input).formattedText, "**Assistant:**\nActive branch");
});

test("asynchronous extraction and formatting preserve output while yielding to the event loop", async () => {
  const input = {
    messages: Array.from({ length: 1200 }, (_, index) => ({
      role: index % 2 ? "assistant" : "user",
      content: `Turn ${index}`,
      create_time: 1801120000 + index,
      metadata: { model_slug: "gpt-5" }
    }))
  };
  let timerRan = false;
  setTimeout(() => { timerRan = true; }, 0);
  const turns = await parser.extractTurnsAsync(input);
  assert.equal(timerRan, true);
  for (const format of ["md", "txt"]) {
    const result = await parser.formatTurnsAsync(turns, "Ліра", "Val", format);
    assert.equal(result, parse(input, "Ліра", "Val", format).formattedText);
  }
});

test("large extraction and formatting stop when the operation is cancelled", async () => {
  const input = { messages: Array.from({ length: 1000 }, () => ({ role: "user", content: "Hello" })) };
  let checks = 0;
  await assert.rejects(parser.extractTurnsAsync(input, () => ++checks < 3), /cancelled/);
  const turns = await parser.extractTurnsAsync(input);
  checks = 0;
  await assert.rejects(
    parser.formatTurnsAsync(turns, "Assistant", "User", "md", () => ++checks < 3),
    /cancelled/
  );
});

test("extraction does not format dates and repeated formatting reuses one date formatter", async () => {
  let formatterCount = 0;
  const isolatedContext = {
    setTimeout,
    Intl: {
      DateTimeFormat: function (...args) {
        formatterCount += 1;
        return new Intl.DateTimeFormat(...args);
      }
    }
  };
  vm.createContext(isolatedContext);
  vm.runInContext(parserSource, isolatedContext);
  const isolatedParser = isolatedContext.__conversationExporterParser;
  const turns = await isolatedParser.extractTurnsAsync({
    messages: Array.from({ length: 1000 }, (_, index) => ({
      role: "assistant", content: `Answer ${index}`, create_time: 1801120000 + index
    }))
  });
  assert.equal(formatterCount, 0);
  await isolatedParser.formatTurnsAsync(turns);
  await isolatedParser.formatTurnsAsync(turns, "Bot", "User", "txt");
  assert.equal(formatterCount, 1);
});

test("nested messages use one text representation and respect inner hidden flags",()=>{
  const message = {author:{role:"user"},content:"Only once"};
  const turns = parser.extractTurnsFromMessages([
    {message}, {metadata:{},message:{...message,metadata:{is_visually_hidden_from_conversation:true}}},
    {role:"assistant",text:"same",content:{parts:["same","same"]}}
  ]);
  assert.deepEqual(Array.from(turns,t=>t.text),["Only once","same\nsame"]);
});

test("complete selected path wins over a longer array of obsolete replies",async()=>{
  const active = {role:"assistant",content:"selected"};
  const chat = {mapping:{a:{message:active,parent:null}},current_node:"a",
    messages:[active,{role:"assistant",content:"alternate"}]};
  assert.equal(parse(chat).turns.length,1);
  assert.deepEqual(Array.from(await parser.extractTurnsAsync(chat),t=>t.text),["selected"]);
});
