const test = require("node:test");
const assert = require("node:assert/strict");
require("../parser.js");
require("../archive.js");
require("../backup.js");
const parser = globalThis.__conversationExporterParser;
const {archiveTurns, build} = globalThis.__orbitArchive;
const {run, inventory} = globalThis.__orbitBackup;

function message(role, id) {
  return {author:{role}, content:{parts:[{asset_pointer:"file-service://" + id}]}};
}

test("assistant-only mode preserves user text and skips user files and hidden turns", () => {
  const user = message("user","file-user");
  user.content.parts.push("Hello");
  const hidden = {...message("assistant","file-hidden"), metadata:{is_visually_hidden_from_conversation:true}};
  const messages = [user, hidden, message("assistant","file-ai")];
  const turns = archiveTurns(messages, parser, false);
  assert.deepEqual(turns.map(t => [t.text,t.files.length]), [["Hello",0],["",1]]);
  assert.equal(archiveTurns(messages, parser, true)[0].files[0].id,"file-user");
});

test("HTML escapes untrusted names and text, deduplicates assets and records errors", async () => {
  const turns = archiveTurns([message("assistant","a"),message("assistant","a"),message("assistant","b")],parser,false);
  turns[0].files[0].name = "../../x.png";
  turns[0].text = "<script>bad()</script>";
  let calls = 0;
  const paths = [];
  const {text,manifest} = await build({
    title:"<script>", turns, parser, names:{assistant:"<script>"}, format:"html", embed:true, group:true,
    getFile:async id => {
      calls++;
      if (id === "b") throw Error("secret-url");
      return {type:"image/png",bytes:new Uint8Array([1])};
    },
    check(){}, progress(){}, put:async path => paths.push(path)
  });
  assert.equal(calls,2);
  assert.equal(manifest.unavailable,1);
  assert.deepEqual(manifest.attachments[0].messages,[1,2]);
  assert.equal(paths.length,3);
  assert.ok(!paths[0].includes("../"));
  assert.doesNotMatch(text + JSON.stringify(manifest.attachments), /<script>|secret-url/);
  assert.equal(text.match(/<img /g).length,2);
});

test("project inventory deduplicates pages and rejects stalled cursors or ambiguous endings",async()=>{
  const pages = [{items:[{id:"a"}],next_cursor:"x"},{items:[{id:"a"},{id:"b"}],next_cursor:null}];
  assert.deepEqual((await inventory("g-p-a",async()=>pages.shift())).map(c=>c.id),["a","b"]);
  await assert.rejects(inventory("g-p-a",async()=>({items:[],next_cursor:"x"})),/stalled/);
  await assert.rejects(inventory("g-p-a",async()=>({items:[]})),/last project page/);
});

class Folder extends Map {
  async getDirectoryHandle(key,{create}={}) {
    if (!this.has(key) && create) this.set(key,new Folder());
    if (!this.has(key)) throw Error("missing");
    return this.get(key);
  }
  async getFileHandle(key,{create}={}) {
    if (!create && !this.has(key)) throw new DOMException("missing","NotFoundError");
    let pending;
    return {getFile:async()=>new Blob([this.get(key)]),createWritable:async()=>({
      write:async data=>{ pending = data; },
      close:async()=>{
        this.beforeClose?.(key,pending);
        this.set(key,pending);
      },
      abort:async()=>{}
    })};
  }
}

test("sync skips verified files, preserves edits, and never promotes partial snapshots",async()=>{
  const folder = new Folder();
  let partial = false;
  const sync = () => run({
    folder, chats:[{id:"a",updated:12}], options:{format:"md"},check(){},progress(){},
    async exportChat(id, put) {
      await put("conversation.md","test");
      return {title:"Orbit",unavailable:partial ? 1 : 0};
    }
  });
  assert.equal((await sync())[0].status,"saved");
  assert.equal((await sync())[0].status,"unchanged");
  const dir = folder.get("chat-a");
  const checkpoint = dir.get("latest.json");
  const original = dir.get(JSON.parse(checkpoint).snapshot);
  original.set("conversation.md","local edit");
  partial = true;
  assert.equal((await sync())[0].status,"partial");
  assert.equal(dir.get("latest.json"),checkpoint);
  partial = false;
  assert.equal((await sync())[0].status,"saved");
  assert.notEqual(dir.get("latest.json"),checkpoint);
  assert.equal(original.get("conversation.md"),"local edit");
});

test("attachment extraction prefers active mapping over a larger alternate array", () => {
  const api = require("../api.js");
  const selected = message("assistant","selected");
  assert.deepEqual(api.getInitialMessages({
    current_node:"current", mapping:{current:{message:selected}},
    messages:[selected,message("assistant","discarded")]
  }),[selected]);
});

test("workspace links are reported without inventing download IDs", () => {
  const turns = archiveTurns([{author:{role:"assistant"},content:{parts:[
    "![preview](sandbox:/workspace/scratch/demo/docs/sample.png) [zip](sandbox:/mnt/data/sample.zip)"
  ]}}],parser,false);
  assert.deepEqual(turns[0].files,[{name:"sample.png"},{name:"sample.zip"}]);
});

test("project cursor can be present without has_more and ends at null", async () => {
  const requests = [];
  const pages = [{items:[{id:"a"}],cursor:"next+page="},{items:[{id:"b"}],cursor:null}];
  const chats = await inventory("g-p-x", async path => {requests.push(path); return pages.shift();});
  assert.equal(chats.length,2);
  assert.equal(new URL(requests[1],"https://example.org").searchParams.get("cursor"),"next+page=");
});

test("sandbox files retain the originating message and reject traversal", () => {
  const message = {id:"demo-1",author:{role:"assistant"},content:{parts:[
    "![image](sandbox:/workspace/scratch/sample/shot.png) [file](sandbox:/mnt/data/result.zip) [invalid](sandbox:/mnt/data/../secret)"
  ]}};
  const [turn] = archiveTurns([message],parser,false);
  assert.equal(turn.files[0].messageId,"demo-1");
  assert.equal(turn.files[0].path,"/workspace/scratch/sample/shot.png");
  assert.equal(turn.files[0].image,true);
  assert.equal(turn.files[1].image,false);
  assert.equal(turn.files[2].id,undefined);
});

test("sediment uploads deduplicate and opaque tools expose only generated images", () => {
  const pointer = id => ({content_type:"image_asset_pointer", asset_pointer:"sediment://" + id});
  const user = {author:{role:"user"}, metadata:{attachments:[{id:"file_a",name:"a.webp"}]},
    content:{parts:[pointer("file_a"),"hello"]}};
  const tool = {author:{role:"tool",name:"opaque.tool"}, metadata:{image_gen_title:"Moon"},
    content:{parts:["private",pointer("file_a"),{...pointer("file_b"),metadata:{dalle:{prompt:"private"}}}]}};
  const turns = archiveTurns([user,tool],parser,false);
  assert.deepEqual(turns.map(t=>[t.role,t.text,t.files.map(f=>f.id)]),
    [["user","hello",[]],["assistant","",["file_b"]]]);
  assert.equal(turns[1].files[0].name,"Moon");
  const uploads = archiveTurns([user,tool],parser,true)[0].files;
  assert.deepEqual(uploads.map(f=>[f.id,f.name]),[["file_a","a.webp"]]);
});

test("document lookup uses project context and falls back on route mismatch only",async()=>{
  const {downloadRoutes,resolveFile} = globalThis.__orbitArchive;
  const routes = downloadRoutes({id:"file_a"},"user","chat","g-p-demo");
  assert.deepEqual(routes,["/backend-api/files/download/file_a?download_intent=true&gizmo_id=g-p-demo",
    "/backend-api/files/file_a/download"]);
  const calls = [];
  const request = async route => {
    calls.push(route);
    if (calls.length === 1) throw Object.assign(Error("private"),{status:404});
    return {download_url:"ok"};
  };
  assert.equal((await resolveFile(routes,request,()=>{})).download_url,"ok");
  assert.deepEqual(calls,routes);
  for(const status of [403,429,404]){
    await assert.rejects(resolveFile(routes,async()=>{throw Object.assign(Error("private"),{status})},()=>{}),
      e=>e.lookupAttempts.length===(status===404?2:1) && (e.status===404)===(status===404));
  }
});

test("project manifest reports unresolved references without raw errors or temporary URLs",async()=>{
  const output = {};
  const turns = archiveTurns([message("assistant","a"),message("user","b")],parser,true);
  await run({chats:[{id:"sample"}],zip:{put:(k,v)=>{output[k]=v}},options:{format:"md"},
    check(){},progress(){},exportChat: async (title,put)=>(await build({
      turns,parser,title,put,format:"md",names:{},check(){},progress(){},
      getFile:async id=>{
        if(id==="a") return {type:"image/png",bytes:new Uint8Array([1])};
        throw Object.assign(Error("private-url"),{status:404});
      }
    })).manifest});
  const issues = JSON.parse(output["manifest.json"]).results[0].issues;
  assert.equal(issues.length,1);
  assert.equal(issues[0].number,2);
  assert.equal(issues[0].reason,"http_404");
  assert.match(output["index.md"],/Saved with unavailable attachments · 1 unavailable/);
  assert.equal(JSON.parse(output["manifest.json"]).results[0].status,"partial");
  assert.doesNotMatch(JSON.stringify(output),/private-url/);
});

test("summary separates saved chat warnings from failures", () => {
  const {summary} = globalThis.__orbitBackup;
  const rows = ["saved","unchanged","partial","partial","failed"].map(status=>({status}));
  assert.equal(summary(rows),"1 saved · 1 unchanged · Saved with unavailable attachments (2) · 1 failed");
  assert.equal(summary(rows.slice(0,2)),"1 saved · 1 unchanged · 0 failed");
});

const {outputMode, zipWriter} = globalThis.__orbitArchive;
const source = require("node:fs").readFileSync(require.resolve("../vendor/zip.js"), "utf8");
globalThis.__orbitZip = require("node:vm").runInNewContext(source + ";__orbitZip", {Uint8Array, Uint32Array, TextEncoder});

test("Auto chooses output from scope, picker support and folder preference", () => {
  const auto = {mode:"auto", canStream:true};
  assert.equal(outputMode(auto), "document");
  assert.equal(outputMode({...auto, files:true}), "memory");
  assert.equal(outputMode({...auto, project:true}), "stream");
  assert.equal(outputMode({...auto, project:true, canStream:false}), "memory");
  assert.equal(outputMode({...auto, project:true, mode:"memory"}), "memory");
  assert.equal(outputMode({...auto, files:true, mode:"stream"}), "stream");
  assert.equal(outputMode({...auto, project:true, sync:true}), "folder");
});

test("disk writes are bounded and cancellation stops the current entry", async () => {
  let stopped = false, blocks = 0;
  const writer = zipWriter({
    async write(chunk) {
      assert.ok(chunk.length <= 1024 * 1024);
      if (chunk.length === 1024 * 1024) {
        blocks++;
        stopped = true;
      }
    }
  }, () => { if (stopped) throw Error("cancelled"); });
  await assert.rejects(writer.put("large.bin", new Uint8Array(3 * 1024 * 1024)), /cancelled/);
  assert.equal(blocks, 1);
  await assert.rejects(writer.finish(), /cancelled/);
});

function backupFixture() {
  const folder = new Folder();
  const exported = [];
  function sync(updated, progress = () => {}, format = "md") {
    return run({folder, chats:[{id:"a",updated},{id:"b",updated}], options:{format},
      check(){}, progress, async exportChat(id, put) {
        exported.push(id);
        await put("conversation." + format, id + updated);
        return {title:id,unavailable:0};
      }});
  }
  function consistent(version, format = "md") {
    const {results} = JSON.parse(folder.get("manifest.json"));
    assert.equal(results.length,2);
    for (const {id,path} of results) {
      const dir = folder.get("chat-" + id);
      const {snapshot,updated} = JSON.parse(dir.get("latest.json"));
      assert.equal(updated,version);
      assert.equal(path,"chat-" + id + "/" + snapshot);
      assert.ok(folder.get("index.md").includes("(" + path + "/conversation." + format + ")"));
      assert.equal(dir.get(snapshot).get("conversation." + format),id + version);
    }
  }
  return {folder,sync,consistent,exported};
}

test("interruption between chats keeps both indexes and pointers on the prior generation",async()=>{
  const {folder,sync,consistent} = backupFixture();
  await sync(1);
  await assert.rejects(sync(2,n=>{ if (n===2) throw Error("stop"); }),/stop/);
  consistent(1);
  assert.equal(JSON.parse(folder.get("orbit-sync.json")).state,"collecting");
  await sync(2);
  consistent(2);
});

for (const failure of ["ready","latest.json","index.md","manifest.json","idle"]) {
  test("sync recovers after failed close of " + failure,async()=>{
    const {folder,sync,consistent,exported} = backupFixture();
    await sync(1);
    const target = failure === "latest.json" ? folder.get("chat-b") : folder;
    target.beforeClose = (key,data)=>{
      if ((key === "orbit-sync.json" ? JSON.parse(data).state : key) === failure) throw Error("disk full");
    };
    await assert.rejects(sync(2),/disk full/);
    target.beforeClose = null;
    const prepared = failure !== "ready";
    assert.equal(JSON.parse(folder.get("orbit-sync.json")).state,prepared ? "ready" : "collecting");
    if (!prepared) consistent(1);
    exported.length = 0;
    await sync(2,()=>consistent(prepared ? 2 : 1));
    consistent(2);
    assert.equal(exported.length,prepared ? 0 : 2);
    assert.equal(JSON.parse(folder.get("orbit-sync.json")).state,"idle");
  });
}

test("recovery survives a second interruption and uses the original format",async()=>{
  const {folder,sync,consistent} = backupFixture();
  folder.beforeClose = key=>{ if (key==="manifest.json") throw Error("offline"); };
  await assert.rejects(sync(1),/offline/);
  const pending = folder.get("orbit-sync.json");
  await assert.rejects(sync(2,()=>assert.fail(),"html"),/offline/);
  assert.equal(folder.get("orbit-sync.json"),pending);
  folder.beforeClose = null;
  await sync(2,()=>consistent(1),"html");
  consistent(2,"html");
});

test("a malformed journal stops sync before metadata changes",async()=>{
  const {folder,sync,consistent} = backupFixture();
  await sync(1);
  folder.set("orbit-sync.json","{");
  await assert.rejects(sync(2),/Unreadable/);
  consistent(1);
  assert.equal(folder.get("orbit-sync.json"),"{");
});

test("assistant-only exports exclude echoed upload IDs in any order",()=>{
  const echo = message("assistant","shared");
  echo.content.parts.push("response");
  const upload = message("user","shared");
  const tool = message("tool","shared");
  tool.author.name = "image_gen";
  for (const input of [[upload,echo,tool],[echo,tool,upload]]) {
    const turns = archiveTurns(input,parser,false);
    assert.deepEqual(turns.map(t=>[t.text,t.files.length]),[["response",0]]);
    assert.ok(archiveTurns(input,parser,true).some(t=>t.role==="user" && t.files.length));
  }
});

test("a project total from an earlier page cannot silently disappear",async()=>{
  const pages = [{items:[{id:"a"}],total:3,next_cursor:"next"},
    {items:[{id:"b"}],has_more:false}];
  await assert.rejects(inventory("g-p-a",async()=>pages.shift()),/last project page/);
});

test("replay verifies every pending update before promoting any edited snapshots",async()=>{
  const {folder,sync,consistent} = backupFixture();
  await sync(1);
  const first = folder.get("chat-a");
  first.beforeClose = key=>{ if (key==="latest.json") throw Error("stop"); };
  await assert.rejects(sync(2),/stop/);
  first.beforeClose = null;
  const record = JSON.parse(folder.get("orbit-sync.json"));
  const dir = folder.get("chat-b").get(record.updates[1].snapshot);
  dir.set("conversation.md","my edits");
  await sync(2,()=>consistent(1));
  consistent(2);
  assert.equal(dir.get("conversation.md"),"my edits");
});
