"""Optional Playwright smoke test. Start the local app first. No real IDs or accounts."""

import os
from uuid import uuid4
from playwright.sync_api import sync_playwright


# The camera is synthetic. Frame cropping, recognition, routing, and form input
# all run in the browser with the application's own libraries.
CAMERA = """
() => {
  Object.defineProperty(navigator, 'mediaDevices', {value: {
    async getUserMedia() {
      const canvas = document.createElement('canvas');
      canvas.width = 1080;
      canvas.height = 1920;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#444';
      ctx.fillRect(0, 0, 1080, 1920);
      ctx.fillStyle = '#f3f6f5';
      ctx.fillRect(40, 526, 1000, 868);
      ctx.fillStyle = '#17171a';
      ctx.font = '42px Arial';
      const lines = window.showCard ? [
        'PAKISTAN National Identity Card', 'Name', 'Amna Khan',
        'Father Name', 'Example Person', 'Identity Number',
        '35201-1234567-8', 'Phone: 0300 1234567', 'Address: Park Road, Lahore'
      ] : [
        'City Paints', 'Invoice 1234', 'Item   Qty   Price   Amount',
        'Primer  2 x 4L Drum  350  700', 'Roller  3 pcs  100  300', 'Grand Total Rs. 1,000.00',
        'Amount Paid 1500', 'Change 500'
      ];
      const draw = () => lines.forEach((s,i) => ctx.fillText(s,108,620+82*i));
      draw();
      const stream = canvas.captureStream(15);
      const track = window.testTrack = stream.getVideoTracks()[0];
      const timer = setInterval(() => {
        if (track.readyState === 'ended') clearInterval(timer);
        else draw();
      }, 90);
      return stream;
    }
  }});
}
"""


def run(browser, profile):
    page = browser.new_page(**profile, reduced_motion="reduce")
    page.set_default_timeout(45000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    port = int(os.getenv("PORT", "3000"))
    base=f"http://127.0.0.1:{port}"
    r=page.request.post(base+"/api/signup",data=dict(name="Camera",owner="Owner",amount="0",email=str(uuid4())+"@example.org",password="local-test-password"),headers={"Origin":base})
    assert r.ok
    page.goto(base+"/#home")
    page.evaluate(CAMERA)

    def tap(action):
        page.locator(f'[data-action="{action}"]:visible').first.tap()

    # A live track with no frames and an unresolved play() must never leave
    # the user waiting forever. Track attempts and prevent any actual playback.
    page.evaluate("""() => {
        const proto = HTMLVideoElement.prototype;
        window.stalledTracks = [];
        Object.defineProperty(proto, 'srcObject', {configurable:true, set(stream) {
            if (stream) stalledTracks.push(stream.getVideoTracks()[0]);
        }});
        proto.play = () => new Promise(() => {});
    }""")
    tap("scan")
    page.locator("#retry").wait_for(timeout=18000)
    assert page.locator("#upload").is_enabled()
    assert page.evaluate("stalledTracks.map(t=>t.readyState)") == ["ended","ended"]
    page.locator("#retry").tap()
    page.wait_for_function("stalledTracks.length === 3")
    page.locator("#stop").tap()
    assert page.evaluate("testTrack.readyState") == "ended"
    page.evaluate("""() => {
        delete HTMLVideoElement.prototype.srcObject;
        delete HTMLVideoElement.prototype.play;
    }""")

    def scan(route, card=False):
        page.evaluate("v => { window.showCard = v }", card)
        tap("scan")
        page.locator(".scan-review canvas").wait_for()
        assert page.evaluate("testTrack.readyState") == "ended"
        assert not page.locator("#modal").is_visible()
        if card:
            checkbox = page.locator(".id-permission input")
            assert not checkbox.is_checked()
            checkbox.tap()
        page.locator(f'[data-destination="{route}"]').tap()
        return page.locator("#modal form").evaluate("f=>Object.fromEntries(new FormData(f))")

    person = scan("customer", card=True)
    assert page.evaluate("stalledTracks.length") == 3
    assert person["name"] == "Amna Khan" and person["cnic"] == "35201-1234567-8", person
    assert person["phone"] == "+923001234567" and person["address"] == "Park Road, Lahore", person
    tap("close")
    cash = scan("out")
    assert cash["amount"] == "1000.00" and cash["name"] == "City Paints", cash
    tap("close")
    items = scan("stock")
    expected = dict(n0="Primer", q0="2", unit0="Drum", size0="4 L", a0="350",
                    n1="Roller", q1="3", unit1="Piece", a1="100")
    assert expected.items() <= items.items(), items
    tap("close")
    page.evaluate("location.hash='inventory'")
    tap("stock")
    page.select_option(".stock-catalog select", "Painting")
    page.locator(".suggestions button").filter(has_text="Gypsum").tap()
    assert page.locator('#modal input[name="name"]').input_value() == "Gypsum (Jips)"
    assert {"Gallon", "Quarter", "Drum", "Litre"} <= set(page.locator("#stockUnits option").evaluate_all("els=>els.map(el=>el.value)"))
    page.fill('#modal [name="unit"]', "Mini tub")
    page.fill('#modal [name="size"]', "750 ml")
    page.fill('#modal [name="amount"]', "250")
    page.locator('#modal button[type="submit"]').tap()
    page.locator('#modal').wait_for(state="hidden")
    page.reload()
    tap("stock")
    assert page.locator('#stockUnits option[value="Mini tub"]').count() == 1
    assert not errors, errors
    page.close()


with sync_playwright() as playwright:
    for engine, device in [(playwright.chromium, "Pixel 5"), (playwright.webkit, "iPhone 13")]:
        path = os.getenv(engine.name.upper() + "_PATH")
        browser = engine.launch(executable_path=path)
        try:
            run(browser, playwright.devices[device])
            print(f"{device} / {engine.name} passed", flush=True)
        finally:
            browser.close()
