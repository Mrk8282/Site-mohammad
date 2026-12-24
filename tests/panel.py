import json
import re
import secrets

from common import admin_password, base, launch, root
from playwright.sync_api import sync_playwright

pwd = admin_password


def ck(label, value):
    if not value:
        raise AssertionError(label)
    print("PASS", label)


with sync_playwright() as p:
    b = launch(p)

    def start():
        c = b.new_context(viewport={"width": 1366, "height": 768}, reduced_motion="reduce")
        c.route(
            "**/*",
            lambda route: (
                route.continue_() if route.request.url.startswith(base + "/") else route.abort()
            ),
        )
        page = c.new_page()
        page.set_default_timeout(12000)
        return page

    page = start()
    page.goto(base + "/auth/")
    page.fill("#signin_user", "mohammad")
    page.fill("#signin_pass", pwd)
    page.locator("#signin_pass").press("Enter")
    page.locator("#mrk-members").wait_for()
    ck("Manager landing", "page=mrk-control" in page.url)
    ck("Roster refresh script", page.locator("#mrk-refresh").is_visible())
    page.locator(".mrk-tabs a").nth(1).click()
    page.wait_for_load_state("load")
    member = start()
    member.goto(base + "/auth/?view=signup")
    name = "panel" + secrets.token_hex(4)
    email = name + "@example.test"
    member.fill("#signup_email", email)
    member.locator("#form-user-email button[type=submit]").click()
    member.locator("#mrk_code").wait_for()
    mail = next(
        json.loads(i)["message"] for i in (root / "mail.jsonl").read_text().splitlines() if email in i
    )
    member.fill("#mrk_code", re.search(r"is (\d{6})", mail)[1])
    member.locator("#form-user-verify button[type=submit]").click()
    mpw = secrets.token_urlsafe(15)
    for i, v in [("name", "QA Member"), ("user", name), ("pass", mpw), ("confirm", mpw)]:
        member.fill("#signup_" + i, v)
    member.locator("#form-user-signup button[type=submit]").click()
    member.locator(".di-main-link").wait_for()
    page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    chosen = page.locator('input[aria-label="' + name + '"]')
    chosen.wait_for()
    ck("New member appears automatically in active list", chosen.is_visible())
    chosen.check()
    page.fill("#mrk-compose [name=subject]", "Targeted bulletin")
    page.fill("#mrk-compose [name=body]", "آزمون پنل")
    page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    ck(
        "Keep selection and draft while refreshing",
        chosen.is_checked()
        and page.locator("#mrk-compose textarea").input_value() == "آزمون پنل"
        and "متوقف" in page.inner_text("#mrk-refresh"),
    )
    page.locator("#mrk-compose button[type=submit]").click()
    page.wait_for_load_state("load")
    ck("Submit external selection checkbox", "notice=sent" in page.url)
    member.reload()
    member.locator(".mrk-inbox summary").click()
    ck("Portal reader", "آزمون پنل" in member.locator(".mrk-inbox").inner_text())
    for w in [320, 390, 768, 1440]:
        page.wait_for_timeout(200)
        member.set_viewport_size({"width": w, "height": 800})
        assert member.evaluate("document.documentElement.scrollWidth") <= w
        page.set_viewport_size({"width": w, "height": 800})
        page.wait_for_timeout(340)
        assert page.evaluate("document.documentElement.scrollWidth") <= w, (
            "admin",
            w,
            page.evaluate("document.documentElement.scrollWidth"),
        )
    ck("Admin panel and inbox mobile widths", True)
    page.locator("form:has(input[value=withdraw])").first.locator("button").click()
    member.reload()
    ck("Withdrawal disappears on refresh", member.locator(".mrk-inbox").count() == 0)
    member.locator(".di-logout-trigger").click()
    member.locator(".guest-btn").wait_for()
    page.goto(base + "/wp-admin/admin.php?page=mrk-control&filter=live")
    ck("Logout reflected in online list", not page.locator('input[aria-label="' + name + '"]').count())
    b.close()
