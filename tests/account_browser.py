"""Sign-in boundary and legacy browser-book recovery against a local server only."""
import os
from uuid import uuid4
from playwright.sync_api import sync_playwright,expect

base="http://127.0.0.1:"+str(int(os.environ.get("PORT","3000")))
def workflow(browser,profile):
    pages=[]
    errors=[]
    def device():
        p=browser.new_page(**profile,service_workers="block",reduced_motion="reduce")
        pages.append(p)
        p.set_default_timeout(15000)
        p.on("pageerror",lambda e:errors.append(str(e)))
        p.on("dialog",lambda d:d.accept())
        return p
    def state(p):
        r=p.request.get(base+"/api/state")
        assert r.ok
        return r.json()
    def tap(p,a):
        p.locator(f'[data-action="{a}"]:visible').first.click()
    def local_providers_ready(p):
        # The local server has no Google provider. Wait for its response to
        # be applied before navigating again, especially on mobile WebKit.
        p.locator(".signin .google[hidden]").wait_for(state="attached")
        assert not p.locator("#access-error").inner_text()
    def login(p,email):
        if p.url != base+"/#login":
            p.goto(base+"/#login")
        local_providers_ready(p)
        p.locator('a[href="#email"]').click()
        p.locator("#fb-email").fill(email)
        p.locator("#fb-password").fill("testing-password")
        p.locator(".signin form button").click()
        p.locator("#home-intro:visible").wait_for()
    def signout(p):
        p.evaluate("location.hash='settings'")
        tap(p,"logout")
        local_providers_ready(p)
        assert state(p)=={"user":None}
        assert not p.locator("#root #main").count()
    def submit(p):
        p.locator('.guest-transfer button[type=submit]').click()
    def confirm(p):
        p.check(".guest-transfer [name=consent]")
        submit(p)
    def check_size(p):
        assert p.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
    try:
        # A browser can refuse service-worker registration. Keep the status
        # below the recovery instructions even on very small screens.
        blocked=device()
        blocked.set_viewport_size({"width":320,"height":740})
        blocked.add_init_script("""Object.defineProperty(navigator, 'serviceWorker', {
          configurable:true,value:{register:async()=>{throw Error('Offline files blocked')}}
        })""")
        blocked.goto(base+"/#login")
        note=blocked.locator(".signin .install-status")
        expect(note).to_contain_text("Offline files unavailable")
        hint=blocked.locator(".guest-hint").bounding_box()
        assert note.bounding_box()["y"]>=hint["y"]+hint["height"]-1
        assert not blocked.locator("#toast").text_content()
        check_size(blocked)
        original=device()
        email=str(uuid4())+"@example.org"
        original.goto(base+"/#login")
        local_providers_ready(original)
        original.evaluate("""async()=>{
          const {newBusiness}=await import('/js/ledger.js');
          const {change}=await import('/js/commands.js');
          const b=newBusiness('North','Ali',800);
          change(b,'party',{name:'Guest customer',amount:'3.25',supplier:false});
          change(b,'stock',{name:'Paint',qty:'3',unit:'Drum',size:'4 L',amount:'35'});
          change(b,'sale',{cart:{0:1},party:0,paid:'23.54'});
          const blank=newBusiness('','');
          change(blank,'in',{name:'Before setup',amount:'13'});
          localStorage.setItem("sprint-katha.v2",JSON.stringify({active:0,businesses:[b,blank]}));
        }""")
        raw=original.evaluate('localStorage.getItem("sprint-katha.v2")')
        for path in ["","#home","#setup","#card","#staff","#customers","#tools/pos/0","#settings"]:
            original.goto(base+"/"+path)
            original.wait_for_url("**/#login")
            original.locator(".signin").wait_for()
            local_providers_ready(original)
            assert not original.locator('[data-action="guest"], a.guest, #main, #finish').count()
            assert "Guest customer" not in original.locator("body").inner_text()
            check_size(original)
        for lang in ("ur","ps","en"):
            original.evaluate("v=>localStorage.setItem('sk.language',v)",lang)
            original.reload()
            original.locator(".signin .email-choice").wait_for()
            local_providers_ready(original)
            assert original.locator("html").get_attribute("dir")==("ltr" if lang=="en" else "rtl")
            check_size(original)
            assert original.locator(".signin .email-choice").bounding_box()["height"]>=44
            assert "undefined" not in original.locator(".signin").inner_text()
        r=original.request.post(base+"/api/signup",data={"name":"North","owner":"Ali","email":email,"password":"testing-password","amount":"11"},headers={"Origin":base})
        assert r.ok
        first=state(original)
        original.goto(base+"/#home")
        tap(original,"link-guest")
        assert not original.locator(".guest-transfer [name=name]").count()
        original.fill('[name=original]',"Wrong")
        confirm(original)
        expect(original.locator('#error')).to_contain_text("original business name")
        original.fill('[name=original]',"North")
        confirm(original)
        original.locator('.guest-transfer [name=name]').wait_for()
        assert len(state(original)["shops"])==1
        submit(original)
        expect(original.locator('#error')).to_contain_text("already uses")
        assert len(state(original)["shops"])==1
        original.fill('.guest-transfer [name=name]',"North recovered")
        # Commit the write and discard its response. Retry must return its receipt.
        keys=[]
        def drop(route):
            keys.append(route.request.headers['idempotency-key'])
            assert route.fetch().ok
            route.abort()
        original.route("**/api/v1/commands",drop,times=1)
        submit(original)
        original.locator(".guest-transfer").get_by_text("Retry now",exact=True).wait_for()
        saved=state(original)
        assert len(saved['shops'])==2 and saved["shop"]["name"]=="North recovered"
        assert saved["shop"]["stock"][0]["qty"]==2 and saved["shop"]["entries"][0]["cash"]==2354
        old=original.locator(".guest-transfer")
        with original.expect_request("**/api/v1/commands") as request:
            submit(original)
        assert request.value.headers["idempotency-key"]==keys[0]
        old.wait_for(state="detached")
        original.locator("#home-intro:visible").wait_for()
        assert state(original)==saved and original.evaluate('localStorage.getItem("sprint-katha.v2")')==raw
        signout(original)
        original.goto(base+"/#home")
        original.wait_for_url("**/#login")
        login(original,email)
        assert state(original)==saved
        other=device()
        login(other,email)
        assert state(other)==saved
        assert "North recovered" in other.locator("body").inner_text()
        original.evaluate("location.hash='settings'")
        tap(original,"switch")
        tap(original,"shop:0")
        original.locator("#home-intro:visible").wait_for()
        assert state(original)["shop"]==first["shop"]
        other.reload()
        other.locator("#home-intro:visible").wait_for()
        assert state(other)["shop"]==first["shop"]
        tap(original,"link-guest")
        confirm(original)
        original.fill('.guest-transfer [name=name]',"Unnamed book")
        original.fill('.guest-transfer [name=owner]',"Ali")
        submit(original)
        original.locator(".guest-transfer").wait_for(state="detached")
        original.locator("#home-intro:visible").wait_for()
        assert state(original)["shop"]["entries"][0]["cash"]==1300
        assert not original.locator(".guest-banner").count()
        # Older browser storage can contain example books and a local privacy PIN.
        other.evaluate("""async()=>{
          const {seal}=await import('/js/encrypted.js');
          const {newBusiness}=await import('/js/ledger.js');
          const pin=await seal(true,"Sprint Katha privacy screen 842715");
          localStorage.setItem('sk.screen.guest',JSON.stringify(pin));
          localStorage.setItem('sprint-katha.v1',JSON.stringify({active:1,businesses:[{...newBusiness("Example","Demo"),demo:true},newBusiness("Private shop","Business owner",2200)]}));
        }""")
        other.reload()
        tap(other,"link-guest")
        assert "Private shop" not in other.locator("#modal").inner_text()
        other.fill('[name=pin]',"888888")
        confirm(other)
        expect(other.locator('#error')).to_contain_text("Incorrect PIN")
        other.fill('[name=pin]',"842715")
        confirm(other)
        expect(other.locator(".guest-transfer [name=name]")).to_have_value("Private shop")
        assert "Example" not in other.locator("#modal").inner_text()
        tap(other,"close")
        assert len(state(other)["shops"])==3
        # A signed-out visitor cannot open the dashboard after an outage.
        if not profile:
            cold=device()
            cold.route("**/api/state?*",lambda r:r.abort())
            cold.goto(base+"/#home")
            cold.locator('[data-action="retry"]').wait_for()
            assert not cold.locator('[data-action="guest"],#main').count()
        assert not errors,errors
    except Exception:
        print("errors",errors,flush=True)
        for p in pages:
            print(p.url,p.locator("body").inner_text()[-360:],flush=True)
        raise
    finally:
        for p in pages:p.close()

with sync_playwright() as pw:
    for engine,device_name in [(pw.chromium,None),(pw.chromium,"Pixel 5"),(pw.webkit,"iPhone 13")]:
        b=engine.launch(executable_path=os.getenv(engine.name.upper()+"_PATH"))
        try:
            workflow(b,pw.devices[device_name] if device_name else {})
            print(engine.name,device_name or "desktop","login gate, relogin, second device, guest transfer and retry passed",flush=True)
        finally:
            b.close()
