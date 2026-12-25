"""Isolated test of the actual team screens. Only uses an in-memory local server."""
import os
from zipfile import ZipFile
from uuid import uuid4
from playwright.sync_api import sync_playwright, expect

origin="http://127.0.0.1:"+str(int(os.getenv("PORT","3000")))


def workflow(browser,profile):
    errors=[]
    def api(page,path,data=None):
        response=page.request.fetch(origin+"/api/"+path,method="POST" if data else "GET",data=data,
            headers={"Origin":origin,"Idempotency-Key":str(uuid4())})
        assert response.ok,(path,response.status,response.json().get("message"))
        return response.json()

    def account(name):
        p=browser.new_page(**profile,reduced_motion="reduce")
        p.set_default_timeout(25000)
        p.on("dialog",lambda d:d.accept())
        p.on("pageerror",lambda e:errors.append(str(e)))
        a=api(p,"signup",dict(email=str(uuid4())+"@example.org",name=name,owner=name,amount="0",password="local-testing-password"))
        return p,a

    owner,info=account("Market")
    worker,person=account("Assistant")
    shop=info['active']
    for revision,(action,data) in enumerate([
        ("staff",dict(name="Staff one",role="Clerk",rate="5678.12")),
        ("stock",dict(name="Large tin",amount="120",cost="45.63",qty=4,unit="Tin")),
        ("party",dict(name="Customer one",supplier=False,amount="250",cnic="35201-1234567-8")),
        ("party",dict(name="Other customer",supplier=False,amount="150"))]):
        api(owner,"v1/commands",dict(shop=shop,revision=revision,action=action,data=data))

    def team(p,k):
        p.locator('[data-team="'+k+'"]:visible').first.click()

    def submit(p):
        p.locator('.team-desk form[data-kind=action] button[type=submit]').click()

    def show(p):
        p.goto(origin+"/#staff")
        p.locator('[data-action=team]:visible').first.click()
        p.locator('.team-desk code').wait_for()
        assert p.evaluate("document.querySelector('#modal').scrollWidth <= document.querySelector('#modal').clientWidth+1")

    def accept():
        team(worker,"refresh")
        team(worker,"accept:0")
        team(worker,"open:0")
        worker.locator(".team-tabs").wait_for()

    def change(role):
        team(owner,"grant:0")
        if role:
            owner.select_option('#modal [name=role]',role)
            if role=="rider":
                owner.check('#modal [name=assignment][value="0"]')
            submit(owner)
        else:
            team(owner,"revoke")
        owner.locator(".team-notice").wait_for()

    try:
        show(worker)
        code=worker.locator('.team-desk code').inner_text()
        assert code==person["user"]["id"]
        show(owner)
        team(owner,"manage")
        team(owner,"invite")
        owner.fill('#modal [name=account]',code)
        owner.select_option('#modal [name=role]',"cashier")
        submit(owner)
        owner.locator('[data-team="grant:0"]').wait_for()
        accept()
        assert "45.63" not in worker.locator("#modal").inner_text()
        team(worker,"cart:0")
        team(worker,"checkout")
        worker.locator("#team-total").wait_for()
        submit(worker)
        worker.locator(".team-notice").wait_for()
        assert api(owner,"state")["shop"]["stock"][0]["qty"]==3
        team(worker,"view:customers")
        team(worker,"settle:0")
        worker.fill('#modal [name=amount]',"25")
        submit(worker)
        worker.locator(".team-notice").wait_for()
        team(worker,"home")
        team(owner,"view:members")
        owner.locator('.team-desk [data-team="grant:0"]').wait_for()
        change("rider")
        accept()
        worker.locator('[data-team="collect:0"]').wait_for()
        assert "Other customer" not in worker.locator("#modal").inner_text()
        team(worker,"collect:0")
        worker.fill('#modal [name=amount]',"55")
        submit(worker)
        worker.locator(".team-notice").wait_for()
        assert len(api(owner,"state")["shop"]["entries"])==2
        team(owner,"view:collections")
        team(owner,"approve:0")
        owner.locator(".team-notice").wait_for()
        assert len(api(owner,"state")["shop"]["entries"])==3
        team(worker,"home")
        team(owner,"view:members")
        change("accountant")
        accept()
        team(worker,"view:entries")
        with worker.expect_download() as file:
            team(worker,"export")
        assert "120.00" in file.value.path().read_text()
        with worker.expect_download() as xlsx:
            team(worker,"xlsx")
        with ZipFile(xlsx.value.path()) as book:
            assert b"<v>120.00</v>" in book.read("xl/worksheets/sheet1.xml")
        # The invitation was accepted on another phone. Never silently
        # overwrite that revision. The owner must review before revoking.
        team(owner,"grant:0")
        team(owner,"revoke")
        team(owner,"refresh")
        team(owner,"manage")
        change(None)
        team(worker,"view:balances")
        worker.locator('[data-team="refresh"]').wait_for()
        assert not worker.locator(".team-tabs").count()
        team(owner,"home")
        team(owner,"history")
        owner.select_option('#modal [name=kind]',"stock")
        owner.fill('#modal [name=position]',"0")
        owner.fill('#modal [name=q]',"sale")
        owner.locator('.team-desk form button[type=submit]').click()
        # Wait for the filtered request to replace the initial history list.
        expect(owner.locator(".team-desk details")).to_have_count(1)
        owner.locator('.team-desk details summary').filter(has_text="sale · Stock").first.wait_for()
        assert "cashier" in owner.locator('.team-desk details').first.text_content().lower()
        assert not errors,errors
    except Exception:
        print("Errors",errors)
        for p in [owner,worker]:
            print(p.locator("#modal").inner_text()[-310:])
        raise
    finally:
        owner.close()
        worker.close()


with sync_playwright() as pw:
    for engine,device in [(pw.chromium,None),(pw.chromium,"Pixel 5"),(pw.webkit,"iPhone 13")]:
        b=engine.launch(executable_path=os.getenv(engine.name.upper()+"_PATH"))
        try:
            workflow(b,pw.devices[device] if device else {})
            print(engine.name,device or "desktop","role checks passed",flush=True)
        finally:
            b.close()
