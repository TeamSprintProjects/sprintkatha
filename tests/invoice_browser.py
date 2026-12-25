"""Real invoice UI against isolated local storage. No payment or message is sent."""
import os
from pathlib import Path
from uuid import uuid4
from playwright.sync_api import sync_playwright, expect

origin="http://127.0.0.1:"+str(int(os.getenv('PORT','3000')))
def exercise(browser,profile):
    errors=[]
    def page():
        p=browser.new_page(**profile,reduced_motion="reduce",service_workers="block")
        p.set_default_timeout(14000)
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.add_init_script('window.print=()=>window.didPrint=true')
        return p
    original=page()
    other=page()
    def tap(p,action):
        p.locator(f'[data-action="{action}"]:visible').last.click()
    def state(p):
        return p.request.get(origin+'/api/state').json()['shop']
    def post(p,path,data):
        r=p.request.post(origin+'/api/'+path,data=data,headers={'Origin':origin,'Idempotency-Key':str(uuid4())})
        assert r.ok,(path,r.status,r.json())
        return r.json()
    def style(p,n):
        p.select_option('#invoiceStyle',str(n))
        expect(p.locator('[data-style-status]')).to_have_text("Default style saved")
        p.locator('#modal:not([inert])').wait_for()
        assert state(p)['invoiceBook']['style']==n
    def fits(p):
        assert p.locator('#modal').evaluate('m=>m.scrollWidth<=m.clientWidth+1')
        assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
    try:
        credentials={'email':str(uuid4())+'@example.org','password':'testing-password'}
        shop=post(original,'signup',dict(**credentials,name='North',owner='Test',amount='1'))['active']
        original.goto(origin+'/#bills')
        tap(original,'bill')
        tap(original,'custom-invoice')
        p=original
        form=p.locator('#customInvoice')
        def put(name,value):
            form.locator(f'[name="{name}"]').last.fill(value)
        if profile:
            p.locator('.invoice-jump').click()
            expect(p.locator('.invoice-jump')).to_have_text('Back')
            expect(p.locator('#invoiceStyle')).to_be_in_viewport()
            p.locator('.invoice-jump').click()
            expect(p.locator('#customInvoice [name=number]')).to_be_in_viewport()
        put('customer','River & Co')
        expect(p.locator('.invoice-page')).to_contain_text('River & Co')
        put('description','Service <b>sample</b>')
        put('qty','2.5')
        put('rate','120.20')
        put('discount','10')
        put('taxRate','10')
        put('paid','20')
        expect(p.locator('#invTotal')).to_contain_text('299.55')
        p.locator('[data-gallery]').click()
        expect(p.locator('.style-grid button')).to_have_count(21)
        p.locator('[data-style="4"]').click()
        expect(p.locator('[data-style-status]')).to_have_text('Default style saved')
        assert p.locator('.invoice-pages b').count()==0
        expect(p.locator('.invoice-pages')).to_contain_text('Service <b>sample</b>')
        fits(p)
        for i in range(3):
            p.locator('[data-add]').click()
            put('description','Work '+str(i+2))
            put('rate','1')
        expect(p.locator('.invoice-page')).to_have_count(2)
        if not profile:
            p.locator('#modal').evaluate('m=>m.scrollTop=320')
            assert p.locator('#modal').evaluate("""m=>m.scrollTop>0 &&
                m.querySelector('.invoice-controls label').getBoundingClientRect().top >=
                m.querySelector('.section').getBoundingClientRect().bottom &&
                m.querySelector('.invoice-scroll').scrollHeight <=
                m.querySelector('.invoice-scroll').clientHeight+1""")
        p.locator('[data-zoom]').click()
        fits(p)
        p.locator('[data-zoom]').click()
        form.locator('button[type=submit]').click()
        p.locator('#paper').wait_for()
        saved=state(p)
        assert len(saved['invoiceBook']['documents'])==1 and not saved['entries'] and not saved['stock']
        tap(p,'print')
        p.locator('#page-rule').wait_for(state='attached')
        assert p.locator('#print-sheet .invoice-page').count()==2
        assert '302.85' in p.locator('#print-sheet').text_content()
        if browser.browser_type.name=='chromium':
            data=p.pdf(prefer_css_page_size=True)
            assert len(data)>15000
            if os.getenv('SK_PDF_DIR'):Path(os.environ['SK_PDF_DIR'],'multi.pdf').write_bytes(data)
        p.evaluate("dispatchEvent(new Event('afterprint'))")
        with p.expect_download() as download:tap(p,'save-print')
        html=download.value.path().read_text()
        assert 'data:image/svg+xml' in html and '<script' not in html and '<b>sample' not in html
        assert '<input' not in html and 'Service &lt;b&gt;' in html
        tap(p,'invoice-copy:0')
        expect(p.locator('#customInvoice [name=number]')).to_have_value("C-0002")
        tap(p,'close')
        post(other,'login',credentials)
        other.goto(origin+'/#bills')
        tap(other,'invoice-history')
        other.fill('#invoiceSearch','River')
        tap(other,'invoice-view:0')
        expect(other.locator('#invoiceStyle')).to_have_value('4')
        style(other,12)
        expect(other.locator('.invoice-page')).to_have_count(1)
        fits(other)
        tap(other,'close')
        post(other,'v1/commands',dict(shop=shop,revision=state(other)['revision'],action='stock',data={'name':'First item','qty':'4','unit':'Box','amount':'12.34'}))
        other.reload()
        tap(other,'bill')
        tap(other,'plus:0')
        expect(other.locator('#invoiceStyle')).to_have_value('12')
        expect(other.locator('.invoice-pages')).to_contain_text('12.34')
        style(other,21)
        tap(other,'plus:0')
        expect(other.locator('.invoice-pages')).to_contain_text('24.68')
        tap(other,'record')
        other.locator("#modal").wait_for(state="hidden")
        tap(other,'entry:0')
        expect(other.locator('#invoiceStyle')).to_have_value('21')
        expect(other.locator('.invoice-pages')).to_contain_text('24.68')
        other.select_option('#paper','receipt')
        expect(other.locator('.invoice-panel')).to_be_hidden()
        tap(other,'print')
        other.locator('#page-rule').wait_for(state='attached')
        assert '24.68' in other.locator('#print-sheet').text_content()
        assert not other.locator('#print-sheet .invoice-art').count()
        other.evaluate("dispatchEvent(new Event('afterprint'))")
        other.select_option('#paper','58')
        expect(other.locator('.invoice-panel')).to_be_hidden()
        other.select_option('#paper','a4')
        expect(other.locator('.invoice-panel')).to_be_visible()
        fits(other)
        assert len(state(other)['entries'])==1 and state(other)['stock'][0]['qty']==2
        tap(other,'close')
        other.evaluate("location.hash='settings'")
        tap(other,'hide')
        other.evaluate("location.hash='bills'")
        tap(other,'entry:0')
        assert not other.locator('.invoice-page').count()
        assert '24.68' not in other.locator('#modal').inner_text()
        assert not errors,errors
    except Exception:
        print('errors',errors)
        for p in (original,other):
            print(p.url,p.locator('body').inner_text()[-480:])
        raise
    finally:
        other.close()
        original.close()

with sync_playwright() as pw:
    for engine,device in [(pw.chromium,None),(pw.chromium,"Pixel 5"),(pw.webkit,"iPhone 13")]:
        b=engine.launch(executable_path=os.getenv(engine.name.upper()+"_PATH"))
        try:
            exercise(b,pw.devices[device] if device else {})
            print(engine.name,device or 'desktop','custom, multi-page, default sync, stock, print and privacy passed',flush=True)
        finally:
            b.close()
