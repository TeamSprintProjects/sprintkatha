"""Run against an isolated, in-memory local server with no provider credentials."""
import os
from zipfile import ZipFile
from uuid import uuid4
from playwright.sync_api import sync_playwright

base = "http://127.0.0.1:" + str(int(os.environ.get("PORT", "3000")))


def run(browser, profile):
    page = browser.new_page(**profile, reduced_motion="reduce")
    page.set_default_timeout(25000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("dialog", lambda d: d.accept())
    page.add_init_script("window.print=()=>window.printCalled=true")

    def post(path, body):
        result = page.request.post(base + "/api/" + path, data=body,
            headers={"Origin":base, "Idempotency-Key":str(uuid4())})
        assert result.ok, (path,result.status,result.json().get("error"))
        return result.json()

    def tap(action):
        page.locator(f'[data-action="{action}"]:visible').first.click()

    def visit(route):
        page.evaluate('s=>location.hash=s', route)
        page.wait_for_timeout(170)

    def ready():
        page.evaluate("async()=>{window.drafts=await import('/js/pending.js')}")
        for _ in range(100):
            if page.evaluate("drafts.status()==='ready'"): return
            page.wait_for_timeout(80)
        raise AssertionError(page.evaluate('drafts.status()'))

    def draft():
        visit('home')
        page.context.set_offline(True)
        tap("in")
        page.fill('#modal [name=amount]',"12.34")
        page.fill('#modal [name=name]',"Synthetic draft")
        page.click('#modal button[type=submit]')
        page.locator('#pending-status:visible').wait_for()
        assert page.evaluate('drafts.pendingCount()') == 1
        assert page.evaluate("""()=>new Promise((resolve,reject)=>{
            const open=indexedDB.open('sprint-katha-pending',1)
            open.onsuccess=()=>{
                const db=open.result,req=db.transaction('intents').objectStore('intents').getAll()
                req.onsuccess=()=>{db.close(); const [row]=req.result
                resolve(Object.keys(row).sort().join(',')==='cipher,id,iv'&&row.cipher instanceof ArrayBuffer&&row.iv.byteLength===12)}
                req.onerror=()=>reject(req.error)
            }
        })""")
        page.context.set_offline(False)

    shop = post('signup', dict(name='Shop',owner='Owner',email=str(uuid4())+'@example.org',
             password='local-test-password',amount='0'))['active']
    def write(revision, action, **data):
        return post('v1/commands',dict(shop=shop, revision=revision, action=action, data=data))
    for i,size in enumerate(['2 L','4 L']):
        write(i,'stock',name="Stock",qty="1",amount="321.45",unit="Mini tub",size=size,sku="sku"+str(i))
    write(2,'party',name="Cash",amount="0",supplier=False)
    write(3,'sale',cart={"0":1},party=0,paid="200",wallet="Bank",digital="100")
    page.goto(base+"/#home")
    page.locator("#main").wait_for()
    ready()
    visit("reports")
    tap("report")
    page.locator("#modal button[type=submit]").click()
    with page.expect_download() as xlsx:
        tap("xlsx")
    with ZipFile(xlsx.value.path()) as book:
        sheet=book.read("xl/worksheets/sheet1.xml")
        assert b"<v>121.45</v>" in sheet and b"<v>100.00</v>" in sheet
    tap("close")
    # Finish the initial public shell install before simulating network loss.
    assert page.evaluate("""async()=>await Promise.race([
        navigator.serviceWorker.ready.then(r=>!!r.active),
        new Promise(r=>setTimeout(()=>r(false),30000))])""")
    draft()
    page.reload()
    ready()
    tap("pending")
    tap("replay")
    page.locator("#modal").wait_for(state="hidden")
    assert page.evaluate('drafts.pendingCount()') == 0
    draft()
    write(5,"in",amount="2",name="Second phone")
    tap("pending")
    tap("replay")
    page.locator('#error').filter(has_text='Conflict').wait_for()
    assert page.evaluate('drafts.pendingCount()') == 1
    tap("discard")
    page.locator("#modal").wait_for(state="hidden")
    state = page.request.get(base+'/api/state').json()['shop']
    assert state['revision']==6 and len(state['entries'])==3
    print("reconnect, encrypted draft after reload, retry, conflict and discard passed",flush=True)
    page.reload()
    ready()
    for lang in ["ur","ps","en"]:
        visit("settings")
        tap("language:"+lang)
        page.locator('html[lang^="'+lang+'"]').wait_for()
        assert page.locator("html").get_attribute("dir")==("ltr" if lang=="en" else "rtl")
        visit("inventory")
        assert 'Mini tub' in page.locator('#main').inner_text()
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
        visit("customers")
        assert 'Cash' in page.locator('#main').inner_text()
        visit("bills")
        tap("entry:2")
        assert "Stock" in page.locator("#modal").inner_text()
        page.select_option("#paper",{"ur":"58","ps":"80","en":"a4"}[lang])
        tap("print")
        page.locator("#print-sheet").wait_for(state="attached")
        page.emulate_media(media="print")
        assert "321.45" in page.locator("#print-sheet").inner_text()
        assert not page.locator("#modal").is_visible()
        if browser.browser_type.name=="chromium":
            pdf = page.pdf(prefer_css_page_size=True)
            assert len(pdf)>2000
            if os.getenv("SK_PDF_DIR"):
                with open(os.environ['SK_PDF_DIR']+'/'+lang+'.pdf','wb') as f: f.write(pdf)
        page.emulate_media(media="screen")
        page.evaluate("dispatchEvent(new Event('afterprint'))")
        tap("close")
    visit("customers")
    tap("party:0")
    tap("statement:0")
    with page.expect_download() as saved:
        tap("save-print")
    html=saved.value.path().read_text()
    assert "Closing balance" in html and "121.45" in html and "<script" not in html
    tap("close")
    visit("inventory")
    tap("labels")
    page.locator("#modal canvas").first.wait_for()
    tap("print")
    page.locator("#print-sheet.labels img").first.wait_for(state="attached")
    assert page.locator("#print-sheet figure").count()==2
    page.evaluate("dispatchEvent(new Event('afterprint'))")
    tap("close")
    visit("settings")
    tap("activity")
    page.locator("#modal .pair").first.wait_for()
    tap("close")
    tap("hide")
    visit("bills")
    tap("entry:2")
    assert '321.45' not in page.locator("#modal").inner_text()
    tap("print")
    assert page.locator("#print-sheet").count()==0
    tap("close")
    visit("settings")
    tap("consolidated")
    page.locator("#paper").wait_for()
    assert '321.45' not in page.locator("#modal").inner_text()
    tap("close")
    assert page.evaluate("""async()=>{let paths=[];for(const k of await caches.keys()){
        const c=await caches.open(k);paths.push(...(await c.keys()).map(r=>new URL(r.url).pathname))}
        return paths.includes('/js/app.js')&&!paths.some(p=>p.startsWith('/api/'))}""")
    assert not errors, errors
    print("language, names, invoice print, mask, public cache passed",flush=True)
    page.close()


with sync_playwright() as pw:
    for engine, device in [(pw.chromium,None),(pw.chromium,"Pixel 5"),(pw.webkit,"iPhone 13")]:
        print(engine.name,device or "desktop",flush=True)
        browser=engine.launch(executable_path=os.getenv(engine.name.upper()+"_PATH"))
        try:
            run(browser,pw.devices[device] if device else {})
        finally:
            browser.close()
