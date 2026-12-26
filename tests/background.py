"""Run with python3 tests/background.py after installing the browser test dependencies."""
import math
import os
from pathlib import Path

from playwright.sync_api import sync_playwright


# Instrument the canvas in the test browser only. Advance the animation clock
# without relying on wall time or the refresh rate of the machine running CI.
CLOCK = """
(() => {
    let now = 100, seq = 0, pending = new Map(), seed = 41;
    Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    performance.now = () => now;
    window.requestAnimationFrame = fn => { pending.set(++seq,fn); return seq; };
    window.cancelAnimationFrame = id => pending.delete(id);
    window.step = (ms, n) => {
        for(let i=0; i<n; i++) {
            now += ms/n;
            const jobs = [...pending.values()];
            pending.clear();
            jobs.forEach(fn => fn(now));
        }
    };
})();
"""
WATCH = """
() => {
    const ctx = document.querySelector('#nxt-canvas').getContext('2d');
    const arc = ctx.arc.bind(ctx), clear = ctx.clearRect.bind(ctx);
    window.dots = [];
    window.rings = [];
    ctx.clearRect = (...args) => { dots=[]; rings=[]; clear(...args); };
    ctx.arc = (x,y,r,...args) => {
        (r > 10 ? rings : dots).push([x,y,r]);
        arc(x,y,r,...args);
    };
    step(40,1);
}
"""


def nearest(points, xy):
    return min(math.dist(point[:2], xy) for point in points)


def check(browser, mobile, hz):
    errors = []
    size = {"width": 390, "height": 844} if mobile else {"width": 1366, "height": 800}
    page = browser.new_page(viewport=size, has_touch=mobile, is_mobile=mobile,
                            device_scale_factor=3 if mobile else 1)
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.add_init_script(CLOCK)
    site = (Path(__file__).resolve().parents[1] / "index.html").as_uri()
    page.goto(site + "#full-site-wrapper")
    page.evaluate(WATCH)

    def advance(ms):
        page.evaluate("([ms,n]) => step(ms,n)", [ms, max(1, round(hz * ms / 1000))])
        return page.evaluate("[dots, rings]")

    dots, _ = advance(100)
    assert len(dots) >= 48
    pos = next((round(x), round(y)) for x,y,_ in dots
               if 55 < x < size["width"] * .34 and 180 < y < 440)
    press = page.touchscreen.tap if mobile else page.mouse.click
    if not mobile:
        page.mouse.move(*pos)
        dots, _ = advance(250)
        assert nearest(dots, pos) > 60, "particles must escape and stay clear of a resting cursor"
        page.mouse.move(7, 7)
        dots, _ = advance(850)
        assert nearest(dots, pos) < 40, "particles must flow back when the pointer leaves"

    press(*pos)
    dots, rings = advance(180)
    assert rings and math.dist(rings[0][:2], pos) < 2, "wrong origin or scroll offset"
    assert nearest(dots, pos) > 38, "a tap must physically displace the stars"
    _, later = advance(160)
    assert later[0][2] > rings[0][2] + 45
    for i in range(9):
        press(18, 220 + 18 * i)
        advance(40)
    dots, rings = advance(110)
    assert 2 <= len(rings) <= 6 and all(math.isfinite(v) for p in dots for v in p)
    assert not advance(2300)[1], "completed ripples must expire"

    # A carousel button must still turn the slide and create one ripple after a scroll.
    box = page.locator("#btn-next-slide").evaluate("""el => {
        el.scrollIntoView({block:'center', behavior:'instant'});
        const r = el.getBoundingClientRect();
        return [Math.round(r.x+r.width/2), Math.round(r.y+r.height/2)];
    }""")
    press(*box)
    _, rings = advance(180)
    assert len(rings) == 1 and math.dist(rings[0][:2], box) < 2
    advance(900)
    assert page.locator(".slide-card.active").get_attribute("data-slide") == "1"
    page.emulate_media(reduced_motion="reduce")
    page.wait_for_function("!rings.length", polling=40, timeout=3000)
    press(30, 275)
    still, rings = advance(250)
    assert not rings and advance(300)[0] == still
    assert not errors, errors
    page.close()
    print("ok", "touch" if mobile else "mouse", hz, "Hz")


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("MRK_CHROMIUM"),
                                     args=["--disable-dev-shm-usage"])
        for hz in (15, 60, 120):
            for mobile in (False, True):
                check(browser, mobile, hz)
        browser.close()
