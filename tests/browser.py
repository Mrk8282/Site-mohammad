import json
import re
import secrets

from common import base, launch, root
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = launch(p)
    c = b.new_context(viewport={"width": 1366, "height": 768}, reduced_motion="no-preference")
    c.route(
        "**/*",
        lambda route: route.continue_() if route.request.url.startswith(base + "/") else route.abort(),
    )
    page = c.new_page()
    page.set_default_timeout(12000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)[:120]))
    page.on(
        "response",
        lambda r: errors.append(str(r.status) + " " + r.url.split("?")[0]) if r.status >= 400 else None,
    )

    def ck(name, v):
        if not v:
            raise AssertionError(name)
        print("PASS", name)

    def loaded(selector):
        page.locator(selector).first.wait_for(state="visible")
        page.wait_for_load_state("load")

    def widths(name):
        for w in [320, 375, 430, 768, 1024, 1440]:
            page.set_viewport_size({"width": w, "height": 820})
            page.wait_for_timeout(55)
            assert page.evaluate("document.documentElement.scrollWidth") <= w, (name, w)
            assert page.locator(
                ":is(form,.site-header) input:not([type=hidden]),:is(form,.site-header) a,:is(form,.site-header) button"
            ).evaluate_all(
                "(xs)=>xs.every(x=>{const r=x.getBoundingClientRect();return r.width===0||(r.left>=-1&&r.right<=window.innerWidth+1)})"
            ), (name, w, "controls")
        print("PASS", name, "widths")

    page.goto(base + "/")
    loaded("#ios-welcome-screen")
    page.keyboard.press("Enter")
    page.locator("#ios-welcome-screen").wait_for(state="detached")
    ck("Welcome keyboard dismissal", page.locator(".guest-btn").is_visible())
    ck(
        "English offer near account",
        page.locator(".mrk-offer span").inner_text() == "Sign up for 10% off",
    )
    for network, rgb in [
        ("Instagram", "radial-gradient"),
        ("Telegram", "rgb(34, 158, 217)"),
        ("WhatsApp", "rgb(37, 211, 102)"),
    ]:
        item = page.locator('.strip-soc-icon[aria-label="' + network + '"]')
        item.hover()
        page.wait_for_timeout(380)
        ck(network + " hover brand color", rgb in item.evaluate("el=>getComputedStyle(el).background"))
    page.evaluate("""() => {
   const canvas = document.querySelector('#nxt-canvas');
   const context = canvas.getContext('2d');
   window.qaRings = [];window.qaParticles = [];
   const arc=context.arc.bind(context);
   context.arc=(x,y,r,...args)=>{if(r>10)window.qaRings.push(r);else window.qaParticles.push([x,y]);return arc(x,y,r,...args);};
   const clear=context.clearRect.bind(context);
   context.clearRect=(...args)=>{window.qaParticles=[];return clear(...args);};
 }""")
    page.wait_for_timeout(100)
    x, y = page.evaluate("window.qaParticles.find(([x,y])=>x>60&&x<1300&&y>150&&y<700)")
    page.mouse.move(x, y)
    page.wait_for_timeout(240)
    ck(
        "Nearby particles repelled",
        page.evaluate("([x,y])=>window.qaParticles.every(([a,b])=>Math.hypot(a-x,b-y)>23)", [x, y]),
    )
    page.mouse.click(72, 296)
    page.wait_for_timeout(340)
    ck(
        "Expanding wave rings",
        page.evaluate("window.qaRings.length>6 && Math.max(...window.qaRings)>130"),
    )
    page.locator("#nxt-arrow-btn").click()
    page.wait_for_timeout(720)
    page.locator("#btn-next-slide").click()
    page.wait_for_timeout(180)
    ck(
        "3D carousel in motion",
        page.locator(".slide-card.active").evaluate(
            'el=>getComputedStyle(el).transform.startsWith("matrix3d")&&el.getBoundingClientRect().x>0'
        ),
    )
    ck("Next slide", "Motion" in page.locator(".mrk-caption:visible").inner_text())
    page.locator("#btn-next-slide").press("ArrowRight")
    ck("Slider keyboard", "Mobile App" in page.locator(".mrk-caption:visible").inner_text())
    page.locator("#btn-prev-slide").click()
    page.locator(".dot-btn").first.click()
    ck("Slider dots", "Responsive Web" in page.locator(".mrk-caption:visible").inner_text())
    ck(
        "Three images",
        page.locator(".slide-card img").evaluate_all(
            "(els)=>els.length===3&&els.every(img=>img.complete&&img.naturalWidth>0)"
        ),
    )
    page.wait_for_timeout(950)
    ck(
        "Carousel settled after rapid changes",
        page.locator(".slide-card.active").evaluate(
            'el=>getComputedStyle(el).opacity==="1" && Math.abs(el.getBoundingClientRect().x+el.getBoundingClientRect().width/2-innerWidth/2)<3'
        ),
    )
    page.locator("#btn-prev-slide").click()
    page.wait_for_timeout(800)
    ck("Reverse wrap", "Mobile App" in page.locator(".mrk-caption:visible").inner_text())
    page.evaluate("window.scrollTo({top:0,behavior:'instant'})")
    widths("Home")
    page.set_viewport_size({"width": 320, "height": 810})
    page.wait_for_timeout(250)
    page.set_viewport_size({"width": 1440, "height": 820})
    page.locator(".guest-btn").click()
    loaded("#signin_user")
    widths("Sign in")
    page.locator("#tab-btn-signup").click()
    loaded("#signup_email")
    widths("Sign up")
    page.set_viewport_size({"width": 375, "height": 780})
    user = "ui" + secrets.token_hex(4)
    pw = secrets.token_urlsafe(16)
    email = user + "@example.test"
    page.fill("#signup_email", email)
    page.locator("#form-user-email button[type=submit]").click()
    loaded("#mrk_code")
    widths("OTP")
    page.set_viewport_size({"width": 360, "height": 800})
    message = next(
        json.loads(x)["message"] for x in (root / "mail.jsonl").read_text().splitlines() if email in x
    )
    code = re.search(r"is ([0-9]{6})", message)[1]
    page.fill("#mrk_code", code)
    page.locator("#form-user-verify button[type=submit]").click()
    loaded("#signup_user")
    widths("Create account")
    page.set_viewport_size({"width": 375, "height": 780})
    for i, v in [("name", "نام آزمایشی"), ("user", user), ("pass", pw), ("confirm", pw + "X")]:
        page.fill("#signup_" + i, v)
    page.locator("form .mrk-submit").click()
    ck(
        "Confirmation stops mismatched passwords",
        page.locator("#signup_confirm").evaluate("(el)=>!el.validity.valid"),
    )
    page.fill("#signup_confirm", pw)
    page.locator("[aria-controls=signup_pass]").click()
    ck("Password reveal", page.locator("#signup_pass").get_attribute("type") == "text")
    page.locator("form .mrk-submit").click()
    loaded(".di-main-link")
    ck("Portal after signup", page.locator("#portal-user-name").inner_text() == user)
    widths("Portal")
    page.set_viewport_size({"width": 375, "height": 780})
    page.locator(".di-main-link").click()
    loaded("#mgmt_name")
    widths("Account")
    page.locator('input[value="shield"]').check()
    page.fill("#mgmt_name", "ویراسته")
    page.locator("#mgmt-save-btn").click()
    loaded(".mrk-portal-nav")
    ck("Username stable", page.locator("#portal-user-name").inner_text() == user)
    page.locator(".mrk-portal-nav a").first.click()
    loaded("#mgmt_name")
    ck("Updated name", page.locator("#mgmt-user-title").inner_text() == "ویراسته")
    ck("Icon matches", page.locator('input[value="shield"]').is_checked())
    page.locator("summary").click()
    page.fill("#mgmt_current", pw)
    page.fill("#mgmt_pass", pw + "Abc")
    page.fill("#mgmt_confirm", pw + "Abc")
    page.locator("#mgmt-save-btn").click()
    loaded(".mrk-portal-nav")
    page.locator(".di-logout-trigger").click()
    loaded(".guest-btn")
    ck("One-click logout", page.url == base + "/")
    page.goto(base + "/auth/")
    page.fill("#signin_user", user)
    page.fill("#signin_pass", pw + "Abc")
    page.locator("#signin_pass").press("Enter")
    loaded(".mrk-portal-nav")
    ck("Sign-in with Enter after password change", page.url == base + "/portal/")
    page.goto(base + "/")
    page.locator(".mrk-profile-shortcut").click()
    loaded("#mgmt_name")
    ck("Direct settings link", page.url == base + "/account/")
    if errors:
        print("Browser errors", len(errors))
    ck("No script or local HTTP errors", not errors)
    c.close()
    c = b.new_context(viewport={"width": 375, "height": 768}, java_script_enabled=False)
    c.route(
        "**/*",
        lambda route: route.continue_() if route.request.url.startswith(base + "/") else route.abort(),
    )
    page = c.new_page()
    page.goto(base + "/auth/")
    page.fill("#signin_user", user)
    page.fill("#signin_pass", pw + "Abc")
    page.locator(".mrk-submit").click()
    loaded(".di-main-link")
    ck("Native HTML submission without JS", page.url == base + "/portal/")
    c.close()
    c = b.new_context(
        viewport={"width": 390, "height": 800}, has_touch=True, is_mobile=True, reduced_motion="reduce"
    )
    c.route(
        "**/*",
        lambda route: route.continue_() if route.request.url.startswith(base + "/") else route.abort(),
    )
    page = c.new_page()
    page.goto(base + "/")
    loaded(".guest-btn")
    ck("Reduced motion skips animated introduction", page.locator("#ios-welcome-screen").is_hidden())
    stage = page.locator("#cards-stage")
    stage.scroll_into_view_if_needed()
    stage.evaluate("""el => {
        const swipe = (type, x) => {
            const point = new Touch({identifier: 1, target: el, clientX: x, clientY: 320});
            el.dispatchEvent(new TouchEvent(type, {touches: type==='touchstart' ? [point] : [],
                changedTouches:[point], bubbles:true}));
        };
        swipe('touchstart', 315);
        swipe('touchend', 80);
    }""")
    ck(
        "Mobile swipe moves to the next service",
        "Motion" in page.locator(".mrk-caption:visible").inner_text(),
    )
    page.locator("#btn-prev-slide").tap()
    ck(
        "Touch controls return to the first service",
        "Responsive Web" in page.locator(".mrk-caption:visible").inner_text(),
    )
    page.evaluate("window.scrollTo(0,0)")
    page.emulate_media(reduced_motion="no-preference")
    page.evaluate("""() => {
        const ctx = document.querySelector('#nxt-canvas').getContext('2d');
        const arc = ctx.arc.bind(ctx);
        window.touchRing = 0;
        ctx.arc = (x,y,r,...rest) => {
            window.touchRing = Math.max(window.touchRing, r);
            return arc(x,y,r,...rest);
        };
    }""")
    page.touchscreen.tap(12, 315)
    page.wait_for_function("window.touchRing > 75", timeout=4000)
    ck("A touch on the mobile background makes a wave", True)
    b.close()
