const test = require("node:test");
const assert = require("node:assert/strict");
for (const module of ["markdown","genui-parser","genui-values","genui-svg","genui-charts","genui","parser","archive"]) {
  require("../" + module + ".js");
}
const {render} = globalThis.__orbitRich;
const parser = globalThis.__conversationExporterParser;
const visible = html => html.replace(/<details[\s\S]*?<\/details>/g,"");
const sample = [
  'Intro **text**',
  '{@body const [count,setCount] = DIL.useState(6)}',
  '{@body const left = 10 - count}',
  '<card><grid columns={2}>{#each [["one",1],["two",2]] as m}',
  '<grid-item><caption>{m[0]}</caption><title>{m[1]*left} kg</title></grid-item>',
  '{/each}</grid><row>{#if count>8}red{:else if count>4}<badge>green</badge>{:else}gray{/if}</row>',
  '<checkbox checked={true} onChange={setCount}>Ready</checkbox>',
  '<button onClick={()=>doSomething()}>Change</button></card>',
  'Next paragraph'
].join("\n");

test("turns render initial values, array loops and conditions without running handlers", () => {
  for (const format of ["md","txt","html"]) {
    const result = render(sample, format);
    const text = visible(result);
    assert.match(text,/4 kg/);
    assert.match(text,/8 kg/);
    assert.match(text,/green/);
    assert.match(text,/☑ Ready/);
    assert.doesNotMatch(text,/red|gray|<card|setCount|doSomething|@body|DIL/);
    assert.match(text,/Next paragraph/);
    if (format === "html") {
      assert.match(result,/Initial state · Widget source/);
      assert.match(result,/&lt;card&gt;/);
      assert.match(result,/<strong>text<\/strong>/);
      assert.match(text,/class="g-grid"/);
    } else assert.ok(result.startsWith("Intro **text**\n"));
  }
  assert.doesNotMatch(visible(render("<card><text>{count}</text></card>", "html")),/>6</);
});

test("tables and charts expose values in all formats", () => {
  const table = '<table><table-row><table-cell>Day</table-cell><table-cell>N</table-cell></table-row>' +
    '{#each [{d:"Thu",n:3},{d:"Fri",n:4}] as row}<table-row><table-cell>{row.d}</table-cell>' +
    '<table-cell>{row.n}</table-cell></table-row>{/each}</table>';
  const chart = '<Chart content={{chartType:"bar", xKey:"x",series:[{dataKey:"y"}],data:[{x:"April",y:100}]}}/>';
  const source = table + "\n" + chart;
  assert.match(render(source,"md"),/\| Day \| N \|\n\| --- \| --- \|\n\| Thu \| 3 \|/);
  assert.match(render(source,"txt"),/Fri\t4/);
  assert.match(render(source,"md"),/\| April \| 100 \|/);
  const html = visible(render(source,"html"));
  assert.equal(html.match(/<table>/g).length,2);
  assert.match(html,/<svg /);
  assert.match(html,/<td>4<\/td>/);
});

test("static drawings and embedded apps use local gradients and inert labels", () => {
  const svg = '<svg viewBox="0 0 100 100"><defs><linearGradient id="a"><stop stopColor="#abc"/>' +
    '</linearGradient></defs><circle cx={5+2} r="3" fill="url(#a)"/><text>{6*7}%</text></svg>';
  const app = '<AppBlock language="html" title="Reading"><div style="display:flex;background:url(https://example.invalid)">' +
    svg + '<span onclick="run()">Example</span></div></AppBlock>';
  const html = visible(render(app + "\n" + svg, "html"));
  assert.equal(html.match(/<circle cx="7"/g).length,2);
  assert.equal(new Set(html.match(/id="orbit-svg-\d+-\d+-a"/g)).size,2);
  assert.doesNotMatch(html,/onclick|example\.invalid/);
  assert.match(render(app,"txt"),/42%/);
});

test("image queries, locations, selections and citation IDs need no network", () => {
  const source = [
    'See this. <Cite refs={["local-id"]}/>',
    '<AsyncImageGroup query={["morning","evening"]}/>',
    '< MapWidgetV3 points={[{name:"Town",address:"Bridge"}]}/>',
    '<segmented-control value="a" options={[{value:"a",label:"Trip"}]}/>'
  ].join("\n");
  for (const format of ["md","txt","html"]) {
    const text = visible(render(source,format));
    for (const item of ["local-id","morning","evening","Town","Bridge","✓ Trip"]) assert.ok(text.includes(item));
    assert.doesNotMatch(text,/<img|<Cite|<iframe|<script/);
  }
});

test("preserves snippets, fenced examples, ordinary prose, and user turns", () => {
  const code = ['````html','<card>Test</card>','```','<card>Test</card>','````',
    '~~~','<card>Test</card>','~~~','Use `<card>Test</card>`.',"    <card>Test</card>"].join("\n");
  for (const format of ["md","txt"]) assert.equal(render(code,format),code);
  assert.doesNotMatch(render(code,"html"),/orbit-widget/);
  assert.match(render(code + "\n<card>Yes</card>","html"),/g-card/);
  assert.ok(parser.formatTurn({role:"user",text:sample},"A","U",true).endsWith(sample));
});

test("unrecognized markup and unsupported code stay readable without consuming later messages", () => {
  const source = '<card><title>Safe</title><FutureWindow payload={"```"} />' +
    '<math value={unexpected()}/><script>bad()</script></card>\n<card>After</card>';
  const html = render(source,"html");
  assert.doesNotMatch(html,/<script>|<FutureWindow/);
  assert.match(html,/&lt;script&gt;bad/);
  assert.match(visible(html),/Safe.*Source only · FutureWindow.*After/s);
  assert.match(render(source,"md"),/````text\n<FutureWindow.*\n````/);
  assert.match(render(source,"txt"),/<math value=\{unexpected\(\)\}\/>/);
  const broken = "<card>unclosed\n\n# Still here\n<card>More</card>";
  assert.match(render(broken,"html"),/unclosed.*<h1>Still here<\/h1>.*g-card/s);
  assert.match(render(broken,"md"),/unclosed[\s\S]*More/);
});

test("nested iteration bounds produce a source fallback", () => {
  const source = '{@body const many=[' + '1,'.repeat(120) + ']}\n' +
    '<card>{#each many as a}{#each many as b}<title>Entry</title>{/each}{/each}</card>';
  assert.match(render(source,"html"),/preview unavailable/);
  assert.equal(render(source,"txt"),source);
});

test("standalone, ZIP and folder builds agree and preserve speaker names", async () => {
  const turns = [{role:"user",text:"<card>Literal</card>"},{role:"assistant",text:sample,modelSlug:"model"}];
  for (const format of ["html","md","txt"]) {
    let written;
    const params = {turns,parser,format,title:"Demo",names:{assistant:"A",user:"U"},check(){}};
    const {text} = await __orbitArchive.build({...params,put:(path,data) => {
      if (path.startsWith("conversation.")) written = data;
    }});
    assert.equal(text,written);
    assert.match(text,/A \(model\):/);
    if (format === "html") {
      assert.match(text,/&lt;card&gt;Literal&lt;\/card&gt;/);
      assert.match(text,/g-card/);
      assert.equal(text,(await __orbitArchive.build(params)).text);
    } else assert.equal(text,await parser.formatTurnsAsync(turns,"A","U",format));
  }
});

test("adjacent widgets and percent-width boxes retain text, with separate Markdown tables", () => {
  const source = '<card><box height={50} width="100%"><text>inside</text></box></card><title>Next</title>\n' +
    '<card><title>Before</title><table><table-row><table-cell>Name</table-cell></table-row>' +
    '<table-row><table-cell>Alpha</table-cell></table-row></table><caption>After</caption></card>';
  const md = render(source,"md");
  assert.ok(md.includes("inside") && md.includes("**Next**"));
  assert.match(md,/Before\*\* *\n\n+\| Name/);
  assert.match(md,/Alpha \|\n\n/);
  assert.match(visible(render(source,"html")),/inside.*Next/s);
  assert.doesNotMatch(render(source,"txt"),/<title>|<card>/);
});
