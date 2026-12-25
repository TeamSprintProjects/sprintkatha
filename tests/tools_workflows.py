"""Run against an isolated, in-memory Sprint Katha server, without external providers."""
import os
from uuid import uuid4
from playwright.sync_api import sync_playwright, expect

base = "http://127.0.0.1:" + str(int(os.environ.get("PORT", "3000")))

def run(browser, profile):
    page = browser.new_page(**profile, reduced_motion="reduce", service_workers="block")
    page.set_default_timeout(25000)
    errors = []
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.on("dialog",lambda d:d.accept())
    def post(path, **data):
        r=page.request.post(base+"/api/"+path, data=data,
            headers={"Origin":base,"Idempotency-Key":str(uuid4())})
        assert r.ok,(path,r.status,r.json())
        return r.json()

    def visit(area,index=0):
        page.evaluate("hash=>location.hash=hash","tools/"+area+"/"+str(index))
        page.locator('[data-tool="'+area+'"] .kit-tabs a').nth(index).wait_for()
        expect(page.locator(".kit-tabs a").nth(index)).to_have_attribute("aria-current","page")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1"),area

    def tap(action):
        selector=f'[data-action="{action}"]:visible'
        page.locator(selector).last.click()

    def fill(**values):
        for key,v in values.items():
            page.fill(f'#modal [name="{key}"]',v)

    def submit(close=True):
        page.locator('#modal button[type=submit]').click()
        if close:
            page.locator("#modal").wait_for(state="hidden")
            assert not page.locator('#modal:visible').count(),page.inner_text('#error')

    try:
        shop=post("signup",name="Shop",owner="Owner",amount="100",email=str(uuid4())+"@example.org",password="local-test-password")["active"]
        for rev,(action,values) in enumerate([("party",dict(name="Alice",supplier=False,amount="45")),("stock",dict(name="Primer",unit="Drum",qty="2",amount="22",cost="14"))]):
            post("v1/commands",shop=shop,revision=rev,action=action,data=values)
        page.goto(base+"/#tools/groups")
        page.locator("#main").wait_for()
        tap("desk:new:expense")
        fill(name="Fuel",group="Trip",payer="A",members="A,B",amount="20.50")
        submit()
        page.reload()
        page.locator("[data-tool=groups]").wait_for()
        visit("groups",2)
        tap("desk:groupBook")
        tap("desk:new:settlement:0:0")
        assert page.input_value("#modal [name=amount]")=="10.25"
        submit()
        tap("desk:groupBook")
        assert not page.locator('[data-action="desk:new:settlement:0:0"]').count()
        tap("close")
        visit("loans")
        tap("desk:new:loan")
        fill(name="Repair",amount="12",periods="3")
        submit()
        tap("desk:view:2")
        tap("desk:new:repayment:2")
        fill(amount="4")
        submit()
        visit("pos")
        tap("bill")
        tap("plus:0")
        fill(tender="50")
        assert "28" in page.inner_text("#total")
        tap("hold")
        visit("pos",2)
        tap("desk:held")
        assert page.input_value("#modal [name=tender]")=="50"
        tap("record")
        page.locator("#modal").wait_for(state="hidden")
        print("Saved group splits, loan repayments, hold and resume passed",flush=True)
        visit("portal")
        tap("desk:shareLedger")
        submit(False)
        link=page.locator('#modal input[name=url]').input_value()
        assert link.startswith(base+"/portal.html#")
        portal=browser.new_page(**profile,service_workers="block")
        portal.on("dialog",lambda d:d.accept())
        portal.goto(link)
        portal.get_by_text("Sign in to open this link").wait_for()
        assert "Alice" not in portal.inner_text("#statement")
        response=portal.request.post(base+"/api/signup",data=dict(name="Reader",owner="Customer",amount="0",email=str(uuid4())+"@example.org",password="local-test-password"),headers={"Origin":base})
        assert response.ok
        portal.reload()
        portal.get_by_text("Statement for Alice").wait_for()
        assert "Primer" not in portal.inner_text("#statement")
        portal.get_by_text("Acknowledge balance").click()
        portal.get_by_text("Link holder response",exact=False).wait_for()
        portal.close()
        page.reload()
        visit("portal",2)
        tap("desk:sharedLinks")
        assert "Acknowledged" in page.inner_text("#modal")
        tap("desk:revokeLedger:0")
        page.locator("#modal").wait_for(state="hidden")
        visit("storefront")
        tap("desk:shareCatalog")
        fill(phone="+923001234567")
        submit(False)
        link=page.locator('#modal input[name=url]').input_value()
        catalog=browser.new_page(**profile,service_workers="block")
        catalog.goto(link)
        catalog.get_by_text("Sign in to open this link").wait_for()
        assert "Primer" not in catalog.inner_text("#statement")
        response=catalog.request.post(base+"/api/signup",data=dict(name="Shopper",owner="Customer",amount="0",email=str(uuid4())+"@example.org",password="local-test-password"),headers={"Origin":base})
        assert response.ok
        catalog.reload()
        catalog.locator("input").fill("1")
        catalog.get_by_text("Review order").click()
        request=catalog.locator("a").get_attribute("href")
        assert request.startswith("https://wa.me/923001234567?text=") and "Primer" in request
        catalog.close()
        tap("desk:stopCatalog")
        page.locator("#modal").wait_for(state="hidden")
        visit("inventory",2)
        tap("desk:new:branch")
        fill(name="North")
        submit()
        tap("desk:new:dispatch")
        fill(qty="1")
        page.select_option('#modal [name=to]',label="North")
        submit()
        shipment=page.locator('.kit [data-action^="desk:view:"], [data-tool="inventory"] [data-action^="desk:view:"]').filter(has_text="Primer").first
        shipment.wait_for()
        assert "In transit" in shipment.inner_text()
        shipment.click()
        page.locator('[data-action^="desk:new:arrival:"]').click()
        page.select_option('#modal [name=status]',label="Received")
        submit()
        expect(shipment).to_contain_text("Received")
        print("Branch dispatch and confirmation passed",flush=True)
        visit("backup",0)
        tap("desk:privateExport")
        fill(password="example password",current="example password")
        with page.expect_download() as received:
            submit(False)
        path=received.value.path()
        visit("backup",2)
        tap("desk:privateImport")
        fill(password="example password")
        page.set_input_files("#backup",path)
        fill(name="Second shop")
        submit()
        page.wait_for_url("**/#home")
        visit("groups")
        page.locator('[data-action="desk:view:0"]').wait_for()
        print("Link, response, revocation, encrypted download and restore passed",flush=True)
        visit("security")
        tap("desk:privacy")
        fill(password="135790",current="135790")
        submit()
        page.reload()
        page.locator('dialog[aria-label^=Unlock] input').fill("135790")
        page.locator('dialog[aria-label^=Unlock] button').click()
        page.locator('dialog[aria-label^=Unlock]').wait_for(state="detached")
        tap("desk:privacy")
        fill(password="135790")
        submit()
        areas=page.evaluate("""async()=> (await import('/js/tool-views.js')).areas.map(a=>a.id)""")
        for area in areas:
            visit(area)
        assert not errors,errors
        print("Privacy screen and",len(areas),"responsive workspaces passed",flush=True)
    except Exception:
        print("Errors",errors,"at",page.url.split("#")[-1],flush=True)
        print(page.locator("body").inner_text()[-550:],flush=True)
        raise
    finally:
        page.close()

with sync_playwright() as pw:
    for engine, device in [(pw.chromium,None),(pw.chromium,"Pixel 5"),(pw.webkit,"iPhone 13")]:
        print(engine.name,device or "desktop",flush=True)
        browser=engine.launch(executable_path=os.getenv(engine.name.upper()+"_PATH"))
        try:
            run(browser,pw.devices[device] if device else {})
        finally:
            browser.close()
