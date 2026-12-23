import os
from playwright.sync_api import sync_playwright
import zipfile,json
from pathlib import Path
with sync_playwright() as pw:
    b=pw.chromium.launch(**({'executable_path':os.environ['CHROME_PATH']} if 'CHROME_PATH' in os.environ else {}),)
    p=b.new_page(viewport={'width':450,'height':870})
    p.set_default_timeout(3500)
    p.on('pageerror',lambda e: print(e))
    def fixture(r):
        url=r.request.url
        if '/g/g-p-' in url:r.fulfill(content_type='text/html',body='<title>test</title>')
        elif '/session' in url:r.fulfill(json={'accessToken':'fake'})
        elif '/gizmos/' in url:r.fulfill(json={'items':[{'id':'a','update_time':123},{'id':'b','update_time':123}],'has_more':False})
        elif '/interpreter/download?' in url:
            from urllib.parse import parse_qs, urlsplit
            q = parse_qs(urlsplit(url).query)
            assert q == {'message_id':['3'], 'sandbox_path':['/workspace/scratch/demo/sample.png'], 'download_intent':['false']}
            r.fulfill(json={'download_url':'https://chatgpt.com/binary?sig=SECRET'})
        elif '/binary?' in url:r.fulfill(content_type='application/octet-stream',body=Path('icons/icon48.png').read_bytes())
        elif '/files/' in url:r.fulfill(json={'download_url':'https://chatgpt.com/image?signature=SECRET'})
        elif '/image?' in url:r.fulfill(content_type='image/png',body=Path('icons/icon32.png').read_bytes())
        elif '/messages' in url:r.fulfill(json={'messages':[]})
        else:r.fulfill(json={'title':'Тест <script>', 'update_time':123, 'messages':[
                {'id':'1','author':{'role':'user'},'content':{'parts':['hello']},'metadata':{'attachments':[{'id':'file-user','name':'user.png'}]}},
                {'id':'2','author':{'role':'assistant'},'content':{'content_type':'multimodal_text','parts':[{'asset_pointer':'file-service://file-ai'}]}},
                {'id':'3','author':{'role':'assistant'},'content':{'parts':['<script>alert(1)</script> ![preview](sandbox:/workspace/scratch/demo/sample.png)\n\n<card><title>Demo</title><text>{2+3} units</text></card>']}}]})
    p.route('**/*',fixture)
    p.goto('https://chatgpt.com/g/g-p-abc-test/c/a')
    for f in ['vendor/zip','markdown','genui-parser','genui-values','genui-charts','genui-svg','genui','archive','backup','parser','api','console-ui','overlay']:p.add_script_tag(path=f+'.js')
    def save():
        with p.expect_download() as dl:p.click('#ce-export')
        print(dl.value.suggested_filename,p.inner_text('#ce-status'))
        return dl.value.path()
    for fmt in ['md','txt','html']:
        p.click('label[for=ce-'+('html' if fmt=='html' else 'format-'+fmt)+']')
        content=save().read_text()
        assert 'hello' in content
        assert '5 units' in content
        if fmt=='html':
            assert '<script>' not in content and 'class="g-card"' in content
            assert 'Widget source' not in p.input_value('#ce-preview-output')
        else:assert '<card>' not in content
    p.check('#ce-files')
    for users,project in [(False,False),(True,False),(True,True)]:
        if users:p.check('#ce-users')
        if project:
            p.check('#ce-project')
            p.click('#ce-advanced summary')
            p.select_option('#ce-mode','memory')
        with zipfile.ZipFile(save()) as z:
            print(z.namelist())
            assert z.read(next(n for n in z.namelist() if n.endswith("_sample.png"))) == Path("icons/icon48.png").read_bytes()
            assert b"sandbox:" not in z.read(("chat-a/" if project else "")+"conversation.html")
            assert z.testzip()==None
            assert len([n for n in z.namelist() if n.endswith('.png')])==(2+users)*(1+project)
            assert all(b'SECRET' not in z.read(n) for n in z.namelist())
            assert b'<img' in z.read(('chat-a/' if project else '')+'conversation.html')
    p.evaluate('''() => {
            window.showDirectoryPicker=()=>navigator.storage.getDirectory();
            window.showSaveFilePicker=async()=> (await navigator.storage.getDirectory()).getFileHandle("stream.zip",{create:true});
    }''')
    p.select_option('#ce-mode','auto')
    p.click('#ce-export')
    p.wait_for_function("document.querySelector('#convo-exporter-overlay').shadowRoot.querySelector('#ce-export').disabled===false")
    import io
    data=p.evaluate('''async()=>Array.from(new Uint8Array(await (await (await (await navigator.storage.getDirectory()).getFileHandle("stream.zip")).getFile()).arrayBuffer()))''')
    with zipfile.ZipFile(io.BytesIO(bytes(data))) as z:
        assert z.testzip()==None and "index.md" in z.namelist()
    p.evaluate("""() => {
        window.showSaveFilePicker=async()=>{throw new DOMException("Cancelled","AbortError")};
    }""")
    p.click('#ce-export')
    p.get_by_text('Export cancelled.',exact=True).wait_for()
    p.evaluate("""() => {
        window.showSaveFilePicker=async()=>({createWritable:async()=>({
            write:async()=>{throw Error("Disk full")},
            abort:async()=>{window.aborted=true}
        })});
    }""")
    p.click('#ce-export')
    p.get_by_text('Disk full',exact=True).wait_for()
    assert p.evaluate('window.aborted')
    p.evaluate("window.showSaveFilePicker = undefined")
    with zipfile.ZipFile(save()) as z:
        assert z.testzip() is None and "index.md" in z.namelist()
    p.check('#ce-sync')
    assert p.is_hidden('#ce-advanced')
    for expected in ["2 saved","2 unchanged"]:
        p.click('#ce-export')
        p.wait_for_function("document.querySelector('#convo-exporter-overlay').shadowRoot.querySelector('#ce-export').disabled===false")
        print(p.inner_text('#ce-status'))
        assert expected in p.inner_text('#ce-status')
    p.set_viewport_size({'width':320,'height':510})
    print('overflow',p.locator('.console').evaluate('e=>e.scrollWidth-e.clientWidth'))

    # Interrupt publication after index.md closes, then discard all in-page state.
    p.evaluate("""async () => {
        const root = await navigator.storage.getDirectory();
        const folder = await root.getDirectoryHandle("recovery", {create:true});
        const original = folder.getFileHandle.bind(folder);
        folder.getFileHandle = (name, options) => {
            if (name === "manifest.json") throw Error("interrupted");
            return original(name, options);
        };
        try {
            await __orbitBackup.run({
                folder, chats:[{id:"a",updated:1}], options:{format:"md"}, check(){}, progress(){},
                async exportChat(id, put) {
                    await put("conversation.md", "persisted");
                    return {title:"Orbit", unavailable:0};
                }
            });
            throw Error("Expected interruption");
        } catch (error) {
            if (error.message !== "interrupted") throw error;
        }
    }""")
    p.reload()
    p.add_script_tag(path="backup.js")
    assert p.evaluate("""async () => {
        const root = await navigator.storage.getDirectory();
        const folder = await root.getDirectoryHandle("recovery");
        const read = async name => (await (await folder.getFileHandle(name)).getFile()).text();
        const pending = JSON.parse(await read("orbit-sync.json"));
        if (pending.state !== "ready") return false;
        const rows = await __orbitBackup.run({
            folder, chats:[{id:"a",updated:1}], options:{format:"md"}, check(){}, progress(){},
            exportChat(){ throw Error("Unexpected download"); }
        });
        const path = pending.results[0].path;
        return rows[0].status === "unchanged" && rows[0].path === path &&
            JSON.parse(await read("manifest.json")).results[0].path === path &&
            (await read("index.md")).includes(path + "/conversation.md") &&
            JSON.parse(await read("orbit-sync.json")).state === "idle";
    }""")
    print("Recovered after reload without downloading again")

    # A stale API response must not silently substitute another conversation.
    p.evaluate("""() => {
        document.body.innerHTML = '<div data-testid="conversation-turn-1"><article data-testid="inner"><div data-message-author-role="user">visible fallback</div></article></div>';
    }""")
    p.route("**/backend-api/conversation/**",lambda r:r.fulfill(json={
        "conversation_id":"other","messages":[{"id":"x","role":"user","content":"wrong chat"}]}))
    for f in ['vendor/zip','markdown','genui-parser','genui-values','genui-charts','genui-svg','genui','archive','backup','parser','api','console-ui','overlay']:
        p.add_script_tag(path=f+'.js')
    fallback=save().read_text()
    assert fallback.count('visible fallback')==1 and 'wrong chat' not in fallback
    assert 'may omit' in p.inner_text('#ce-status')
    p.route("**/backend-api/conversation/**",lambda r:r.fulfill(status=403,body="PRIVATE_BODY"))
    save()
    assert 'PRIVATE_BODY' not in p.locator('#ce-debug').text_content()
    p.click('label[for=ce-format-txt]')
    p.check('#ce-files')
    p.check('#ce-users')
    p.evaluate("""() => {
        history.pushState({}, "", "/c/another");
        window.dispatchEvent(new PopStateEvent("popstate"));
    }""")
    assert p.is_checked('#ce-format-md') and p.is_visible('#ce-embed')
    assert not p.is_checked('#ce-users') and p.is_hidden('#ce-project-row')
    assert p.input_value('#ce-preview-output') == ""
    print("Fallback, diagnostics and navigation verified")
