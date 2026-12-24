import json
import os
import re
import secrets
import subprocess
from concurrent.futures import ThreadPoolExecutor

import httpx
from common import admin_password, base, mysql, root
from lxml import html


def sql(q):
    env = dict(os.environ, MYSQL_PWD=(root / "db-password").read_text().strip())
    return (
        subprocess.check_output(
            [
                "mariadb",
                "--no-defaults",
                "--host=127.0.0.1",
                "--port=" + str(mysql),
                "--user=mrk_app",
                "-BN",
                "mrk_site",
                "-e",
                q,
            ],
            env=env,
            stderr=subprocess.DEVNULL,
        )
        .decode()
        .strip()
    )


def users():
    return int(sql("SELECT COUNT(*) FROM wp_users"))


def ck(label, ok):
    if not ok:
        raise AssertionError("FAIL " + label)
    print("PASS", label)


def client():
    return httpx.Client(base_url=base, trust_env=False, timeout=30, follow_redirects=True)


def dom(r):
    return html.fromstring(r.content, parser=html.HTMLParser(encoding="UTF-8"))


def loc(r, p):
    return r.status_code == 200 and r.url.path == p


def failure(r, phrase):
    return any(phrase in q for q in dom(r).xpath('//*[contains(@class,"mrk-message")]/text()'))


def submit(c, r, selector='//form[.//input[@name="mrk_action"]]', **fields):
    forms = dom(r).xpath(selector)
    if not forms:
        raise AssertionError(
            "form absent "
            + r.url.path
            + " "
            + selector
            + " "
            + str(dom(r).xpath('//*[contains(@class,"mrk-message")]/text()'))
        )
    form = forms[0]
    data = {i.get("name"): i.get("value") for i in form.xpath('.//input[@type="hidden"]')}
    data.update({("mrk_" + k if "mrk_action" in data else k): v for k, v in fields.items()})
    return c.post(form.get("action"), data=data, headers={"Referer": str(r.url)})


def login(c, who, pwd):
    return submit(c, c.get("/auth/"), login=who, password=pwd)


def logout(c, r):
    return c.get(
        dom(r).xpath(
            '//a[contains(@class,"di-logout-trigger") or contains(@class,"f-link logout")]/@href'
        )[0]
    )


def uname(r):
    return "".join(dom(r).xpath('//*[@id="portal-user-name"]/text()'))


def wp_login(c, user, pwd):
    c.get("/wp-login.php")
    return c.post(
        "/wp-login.php",
        data={
            "log": user,
            "pwd": pwd,
            "wp-submit": "Log In",
            "redirect_to": base + "/wp-admin/",
            "testcookie": "1",
        },
    )


def mailbox(email):
    return [
        m["message"]
        for m in [json.loads(line) for line in (root / "mail.jsonl").read_text().splitlines()]
        if email in m["to"]
    ]


def otp(email):
    messages = [m for m in mailbox(email) if "sign-up code" in m]
    return re.search(r"is (\d{6})", messages[-1])[1]


def digits(code):
    return code.translate(str.maketrans("0123456789", "۰۱۲۳۴۵۶۷۸۹"))


def admin_op(uid, op):
    return submit(
        admin,
        admin.get(panel),
        '//tr[@data-member="'
        + str(uid)
        + '"]//form[.//input[@name="operation" and @value="'
        + op
        + '"]]',
    )


admin = client()
managerPW = admin_password
start = users()
panel = "/wp-admin/admin.php?page=mrk-control"
for path in ["/account/", "/portal/"]:
    r = admin.get(path)
    ck("Guest redirect " + path, loc(r, "/auth/") and 'id="profile-update-form"' not in r.text)
ck("Admin requires login", loc(admin.get("/wp-admin/"), "/wp-login.php"))
ck("Native registration link", 'id="signup_email"' in admin.get("/wp-login.php?action=register").text)
ck("Member profile private in REST", admin.get("/wp-json/wp/v2/pages/103").status_code == 404)
ck("Protected public user directory", admin.get("/wp-json/wp/v2/users").status_code == 401)
ck(
    "Public API page list excludes member pages",
    not {86, 103, 113} & {x["id"] for x in admin.get("/wp-json/wp/v2/pages").json()},
)
r = login(admin, "mohammad", managerPW)
ck(
    "Administrator custom sign-in to panel",
    loc(r, "/wp-admin/admin.php") and 'id="mrk-members"' in r.text,
)
ck("Native administration and user list", 'id="the-list"' in admin.get("/wp-admin/users.php").text)
ck("Admin dashboard link", "mrk-admin-link" in admin.get("/portal/").text)
ck("Local email warning", "ایمیل محلی" in r.text)
admin.cookies.clear()
r = wp_login(admin, "mohammad", managerPW)
ck(
    "Administrator standard login and manager redirect",
    loc(r, "/wp-admin/admin.php") and 'id="mrk-members"' in r.text,
)
ck(
    "Stock WP dashboard retained",
    "dashboard-widgets-wrap" in admin.get("/wp-admin/index.php?wp_dashboard=1").text,
)
a = client()
b = client()
pw = secrets.token_urlsafe(15) + "'\\Mixed$42!"
n = "mrk" + secrets.token_hex(4)
email = n + "@example.test"
name = "تست ثبت نام"
form = a.get("/auth/?view=signup")
ck(
    "No cache and noindex",
    "no-store" in form.headers.get("cache-control", "")
    and "noindex" in form.headers.get("x-robots-tag", ""),
)
ck("Fresh browser form token required", failure(submit(b, form, email=email), "expired"))
ck("Email format check", failure(submit(a, form, email="missing_at"), "valid email"))
ck(
    "Before verification only email requested",
    'id="signup_pass"' not in form.text and 'id="signup_user"' not in form.text,
)
r = submit(a, form, email=email)
ck(
    "Email accepted, challenge shown without creating user",
    'id="mrk_code"' in r.text and users() == start,
)
good = otp(email)
ck("Code absent from response", good not in r.text and good not in str(r.url))
ck("Resend cooldown", failure(submit(a, r, '//form[@id="form-user-resend"]'), "one minute"))
bad = "999999" if good != "999999" else "888888"
wrong = submit(a, r, code=bad)
ck("Incorrect code leaves no account", failure(wrong, "Incorrect code") and users() == start)
ck(
    "Verification bound to original browser",
    failure(submit(b, r, code=good), "expired") and users() == start,
)
ck("Complete page gated until verified", 'id="signup_pass"' not in a.get("/auth/?view=complete").text)
s = submit(a, r, code=digits(good))
ck(
    "Correct code in Persian digits enables final form only",
    'id="signup_pass"' in s.text and users() == start,
)
record = {"username": n, "password": pw, "confirm": pw, "name": name}


def newuser(c, form, **change):
    return submit(c, form, **(record | change))


ck("Short password rejected", failure(newuser(a, s, password="ab", confirm="ab"), "12 to 128"))
ck("Password mismatch rejected", failure(newuser(a, s, confirm="other"), "do not match"))
ck("Invalid username rejected", failure(newuser(a, s, username="invalid name"), "English letters"))
ck(
    "Existing administrator name unavailable ignoring case",
    failure(newuser(a, s, username="MoHaMmAd"), "username is taken"),
)
r = newuser(a, s, email="different@example.test")
ck(
    "New user auto-logged in with actual username",
    loc(r, "/portal/") and uname(r) == n and users() == start + 1,
)
uid = sql("select ID from wp_users where user_login='" + n + "'")
ck("Only verified address persisted", sql("select user_email from wp_users where ID=" + uid) == email)
ck(
    "Subscriber role",
    "subscriber"
    in sql("select meta_value from wp_usermeta where user_id=" + uid + " and meta_key='wp_capabilities'"),
)
ck("Welcome discount and no admin link", "10% OFF" in r.text and "mrk-admin-link" not in r.text)
ck("Homepage recognizes member", uname(a.get("/")) == n)
ck("Redirect signed-in form", loc(a.get("/auth/"), "/portal/"))
ck(
    "Subscriber cannot see admin page",
    loc(a.get(panel), "/portal/") and loc(a.get("/wp-admin/users.php"), "/portal/"),
)
ck(
    "Duplicate email blocked",
    failure(submit(b, b.get("/auth/?view=signup"), email=email), "email is unavailable"),
)
ck("Email login with a password containing quotes and backslash", uname(login(b, email, pw)) == n)
profile = a.get("/account/")
ck(
    "Current password required",
    failure(
        submit(
            a,
            profile,
            icon="crown",
            display_name="New",
            new_password=pw + "b",
            confirm=pw + "b",
            current_password="wrong",
        ),
        "current password is incorrect",
    ),
)
ck(
    "Invalid icon rejected",
    failure(submit(a, profile, icon="other", display_name=name), "Choose a graphic"),
)
ck(
    "Cannot take another username",
    failure(
        submit(a, profile, display_name=name, icon="code", username="MOHAMMAD", current_password=pw),
        "username is taken",
    ),
)
newname = "O'Connor & سامان"
r = submit(a, profile, display_name=newname, icon="shield")
profile = a.get("/account/")
ck(
    "Display name, apostrophe, RTL and ampersand preserved",
    loc(r, "/portal/") and dom(profile).xpath('//*[@id="mgmt-user-title"]/text()') == [newname],
)
ck(
    "Avatar persisted",
    len(dom(profile).xpath('//input[@name="mrk_icon" and @value="shield" and @checked]')) == 1,
)
newpw = pw + "Z"
newlogin = "changed" + n
r = submit(
    a,
    profile,
    username=newlogin,
    icon="shield",
    display_name=newname,
    new_password=newpw,
    confirm=newpw,
    current_password=pw,
)
ck(
    "Real login and password changed with same user ID",
    uname(r) == newlogin and sql("select ID from wp_users where user_login='" + newlogin + "'") == uid,
)
ck("Other session ended on change", loc(b.get("/account/"), "/auth/"))
ck("Portal signs out directly", loc(logout(a, r), "/") and loc(a.get("/portal/"), "/auth/"))
ck("One-use verification ticket", 'id="signup_pass"' not in a.get("/auth/?view=complete").text)
ck("Old password rejected", failure(login(a, newlogin, pw), "Sign-in failed"))
ck("Old username rejected", failure(login(a, n, newpw), "Sign-in failed"))
ck("Chosen new username login", loc(login(a, newlogin, newpw), "/portal/"))
ck("Profile sign out", loc(logout(a, a.get("/account/")), "/"))
ck("Member via standard WordPress login", loc(wp_login(a, newlogin, newpw), "/portal/"))
n2 = "second" + n
addr = n2 + "@example.test"
code = submit(b, b.get("/auth/?view=signup"), email=addr)
f = submit(b, code, code=otp(addr))
ck(
    "Duplicate username at registration",
    failure(newuser(b, f, username=newlogin.upper()), "username is taken"),
)
ck(
    "Two private accounts do not share profile",
    uname(newuser(b, f, username=n2, name="Second Account")) == n2
    and uname(a.get("/portal/")) == newlogin,
)
r = admin.get(panel + "&filter=live")
ck(
    "Admin live list and verification",
    newlogin in r.text and n2 in r.text and "ایمیل تأیید شده" in r.text,
)
ck(
    "Manager search",
    newlogin in admin.get(panel + "&q=" + newlogin).text
    and n2 not in admin.get(panel + "&q=" + newlogin).text,
)
r = submit(
    admin,
    admin.get(panel),
    '//form[@id="mrk-compose"]',
    subject="QA broadcast",
    body="پیام آزمون",
    audience="all",
)
ck(
    "Internal broadcast for both users",
    "notice=sent" in str(r.url) and all("QA broadcast" in c.get("/portal/").text for c in [a, b]),
)
r = submit(
    admin,
    r,
    '//form[@id="mrk-compose"]',
    subject="QA limited",
    body="Message to selected user",
    audience="selected",
    **{"recipients[]": uid},
)
ck(
    "Selected recipients only",
    "QA limited" in a.get("/portal/").text and "QA limited" not in b.get("/portal/").text,
)
r = submit(admin, r, '//form[.//input[@value="withdraw"]]')
ck("Withdraw message", "QA limited" not in a.get("/portal/").text)
ck(
    "Manager sign-out action",
    "notice=ended" in str(admin_op(uid, "end").url) and loc(a.get("/portal/"), "/auth/"),
)
ck(
    "Suspension blocks sign-in",
    "notice=paused" in str(admin_op(uid, "pause").url)
    and failure(login(a, newlogin, newpw), "Sign-in failed"),
)
ck(
    "Resume restores sign-in",
    "notice=resumed" in str(admin_op(uid, "resume").url) and uname(login(a, newlogin, newpw)) == newlogin,
)
b.cookies.clear()
r = b.get("/auth/")
lost = dom(r).xpath('//a[@class="mrk-lost"]/@href')[0]
l = b.get(lost)
ck("Lost password form linked", len(dom(l).xpath('//form[@id="lostpasswordform"]')) == 1)
r = b.post(lost, data={"user_login": email, "wp-submit": "Get New Password"})
messages = [m for m in mailbox(email) if "action=rp" in m]
ck("Local reset email", len(messages) == 1)
ticket = re.search(r"http[^\s<>]+action=rp[^\s<>]+", messages[0])[0]
assert ticket.startswith(base + "/")
r = b.get(ticket)


def reset(pwd, r):
    f = dom(r).xpath('//form[@id="resetpassform"]')[0]
    token = f.xpath('.//input[@name="rp_key"]/@value')[0]
    return b.post(
        f.get("action"), data={"pass1": pwd, "pass2": pwd, "rp_key": token, "wp-submit": "Save Password"}
    )


r = reset("short", r)
ck("Minimum reset length", "Use 12 to 128" in r.text)
lastpw = secrets.token_urlsafe(19) + r"'\New!"
r = reset(lastpw, r)
ck("Password reset succeeded", "reset-pass" in r.text and 'id="resetpassform"' not in r.text)
ck("Sign-in with reset password", loc(login(b, email, lastpw), "/portal/"))
ck("Stale session expired after reset", loc(a.get("/portal/"), "/auth/"))
ck("Used reset link invalid", 'id="resetpassform"' not in a.get(ticket).text)
t = client()
start = users()


def challenge(test):
    addr = test + secrets.token_hex(4) + "@example.test"
    res = submit(t, t.get("/auth/?view=signup"), email=addr)
    return res, addr


r, ignored = challenge("unsent-")
ck(
    "Unsent email stops registration",
    failure(r, "could not send a code") and users() == start and 'id="mrk_code"' not in r.text,
)
r, addr = challenge("expiry")
token = otp(addr)
sql(
    "UPDATE wp_options SET option_value=UNIX_TIMESTAMP()-10 WHERE option_name LIKE '_transient_timeout_mrk_email_%'"
)
expired = submit(t, r, code=token)
ck(
    "Expired code rejected",
    failure(expired, "expired") and 'id="signup_pass"' not in expired.text and users() == start,
)
r, addr = challenge("retry")
old = otp(addr)
sql(
    "UPDATE wp_options SET option_value=UNIX_TIMESTAMP()-10 WHERE option_name LIKE '_transient_timeout_mrk_mail_%_cooldown'"
)
r = submit(t, r, '//form[@id="form-user-resend"]')
new = otp(addr)
ck("Resend replaces original code", new != old and failure(submit(t, r, code=old), "Incorrect code"))
for j in range(4):
    last = submit(t, r, code=old)
ck(
    "Five failed codes cancel challenge",
    failure(last, "Too many incorrect")
    and failure(submit(t, r, code=new), "expired")
    and users() == start,
)
r, addr = challenge("ticket")
r = submit(t, r, code=otp(addr))
sql(
    "UPDATE wp_options SET option_value=UNIX_TIMESTAMP()-10 WHERE option_name LIKE '_transient_timeout_mrk_email_%'"
)
res = newuser(t, r, username="fresh" + n)
ck("Expired signup ticket rejected", failure(res, "Verify your email") and users() == start)
profile = b.get("/account/")
nextname = "only" + newlogin
res = submit(b, profile, icon="code", display_name="New test", username=nextname, current_password=lastpw)
ck(
    "Username-only change, same ID and password",
    uname(res) == nextname and uname(login(client(), nextname, lastpw)) == nextname,
)
ck("Account settings directly available on home", 'class="mrk-profile-shortcut"' in b.get("/").text)

# Two verified members submit the same name in different letter cases.
before = users()
contenders = []
for i in range(2):
    c = client()
    address = "parallel" + secrets.token_hex(4) + "@example.test"
    code_form = submit(c, c.get("/auth/?view=signup"), email=address)
    final_form = submit(c, code_form, code=otp(address))
    contenders.append((c, final_form, address))
ck("Two verified mailboxes have no account before submission", users() == before)
chosen = "twin" + secrets.token_hex(5)
with ThreadPoolExecutor(max_workers=2) as workers:
    tasks = [
        workers.submit(newuser, c, form, username=(chosen if i == 0 else chosen.upper()))
        for i, (c, form, _) in enumerate(contenders)
    ]
    responses = [task.result() for task in tasks]
winners = [i for i, response in enumerate(responses) if loc(response, "/portal/")]
ck("Concurrent registration creates exactly one account", len(winners) == 1 and users() == before + 1)
winner = winners[0]
ck("Losing registration receives a useful error", failure(responses[1 - winner], "username is taken"))
ck(
    "Winning account has its own verified address",
    sql("SELECT user_email FROM wp_users WHERE user_login='" + chosen + "'") == contenders[winner][2],
)
print("COMPLETE")
