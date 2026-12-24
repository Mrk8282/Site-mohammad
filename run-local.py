"""Loopback-only development, with an independent MariaDB and a private SMTP inbox."""

import argparse
import json
import os
import secrets
import shutil
import signal
import socket
import subprocess
import sys
import tempfile
import time
from contextlib import contextmanager
from email import policy
from email.parser import BytesParser
from pathlib import Path

from aiosmtpd.controller import Controller
from provision import PHP, ROOT, provision


class Inbox:
    def __init__(self, file):
        self.file = file

    async def handle_DATA(self, server, session, envelope):
        recipients = envelope.rcpt_tos
        if any(address.startswith("unsent-") for address in recipients):
            return "550 Deliberate local delivery failure"
        msg = BytesParser(policy=policy.default).parsebytes(envelope.content)
        body = msg.get_body(preferencelist=("plain", "html"))
        message = body.get_content() if body else ""
        with self.file.open("a", encoding="utf8") as stream:
            stream.write(json.dumps({"to": recipients, "message": message}, ensure_ascii=False) + "\n")
        return "250 Captured locally"


def port():
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        return probe.getsockname()[1]


@contextmanager
def process(command, log, env):
    with log.open("ab") as output:
        child = subprocess.Popen(
            command, stdout=output, stderr=subprocess.STDOUT, env=env, start_new_session=True
        )
        try:
            yield child
        finally:
            if child.poll() is None:
                os.killpg(child.pid, signal.SIGTERM)
                try:
                    child.wait(20)
                except subprocess.TimeoutExpired:
                    os.killpg(child.pid, signal.SIGKILL)
                    child.wait()


def ready(child, number, log):
    for attempt in range(200):
        if child.poll() is not None:
            break
        try:
            with socket.create_connection(("127.0.0.1", number), timeout=0.25):
                return
        except OSError:
            time.sleep(0.1)
    raise SystemExit(f"Service did not start. Inspect {log}")


def serve(work, test):
    clean = {k: v for k, v in os.environ.items() if not k.startswith("MRK_")}
    db = work / "db"
    site = work / "site"
    log = work / "services.log"
    config = work / "ports.json"
    init = work / "init.sql"
    fresh = not (site / ".installed").exists()
    if fresh and any(work.iterdir()):
        raise SystemExit("The local directory is not empty. Preserve it and choose a different --state.")
    extra = []
    if os.getenv("MRK_MARIADB_BASE"):
        extra = ["--basedir=" + os.environ["MRK_MARIADB_BASE"]]
    if fresh:
        with log.open("wb") as output:
            subprocess.run(
                [
                    "mariadb-install-db",
                    "--no-defaults",
                    *extra,
                    "--datadir=" + str(db),
                    "--auth-root-authentication-method=socket",
                    "--skip-test-db",
                ],
                stdout=output,
                stderr=subprocess.STDOUT,
                env=clean,
                check=True,
            )
        db_secret = secrets.token_hex(28)
        admin_secret = os.environ.get("MRK_ADMIN_PASSWORD") or secrets.token_urlsafe(24)
        if len(admin_secret) < 12 or len(admin_secret) > 128:
            raise SystemExit("MRK_ADMIN_PASSWORD must be 12 to 128 characters.")
        (work / "admin-password").write_text(admin_secret + "\n")
        (work / "db-password").write_text(db_secret + "\n")
        init.write_text(
            "CREATE DATABASE mrk_site CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;\n"
            "CREATE USER 'mrk_app'@'127.0.0.1' IDENTIFIED BY '" + db_secret + "';\n"
            "GRANT ALL ON mrk_site.* TO 'mrk_app'@'127.0.0.1';\n"
        )
        http_port = int(os.getenv("MRK_HTTP_PORT", "0")) or port()
        numbers = {http_port}
        while len(numbers) < 3:
            numbers.add(port())
        config.write_text(json.dumps(sorted(numbers)))
    mysql, smtp, http = json.loads(config.read_text())
    url = os.getenv("MRK_PUBLIC_URL", f"http://127.0.0.1:{http}").rstrip("/")
    command = [
        "mariadbd",
        "--no-defaults",
        *extra,
        "--datadir=" + str(db),
        "--port=" + str(mysql),
        "--bind-address=127.0.0.1",
        "--socket=",
        "--skip-name-resolve",
        "--pid-file=" + str(work / "db.pid"),
    ]
    if fresh:
        command.append("--init-file=" + str(init))
    with process(command, log, clean) as database:
        client_env = dict(clean, MYSQL_PWD=(work / "db-password").read_text().strip())
        for attempt in range(150):
            if database.poll() is not None:
                raise SystemExit("MariaDB exited during initialization. Check the services log.")
            probe = subprocess.run(
                [
                    "mariadb",
                    "--no-defaults",
                    "--connect-timeout=2",
                    "--host=127.0.0.1",
                    "--port=" + str(mysql),
                    "--user=mrk_app",
                    "mrk_site",
                    "-e",
                    "SELECT 1",
                ],
                env=client_env,
                check=False,
                capture_output=True,
            )
            if probe.returncode == 0:
                break
            time.sleep(0.1)
        else:
            raise SystemExit("Local database initialization timed out.")
        init.unlink(missing_ok=True)
        inbox = Controller(
            Inbox(work / "mail.jsonl"), hostname="127.0.0.1", port=smtp, data_size_limit=1024 * 1024
        )
        inbox.start()
        try:
            if fresh:
                os.environ.update(
                    MRK_DB_NAME="mrk_site",
                    MRK_DB_USER="mrk_app",
                    MRK_DB_PASSWORD=db_secret,
                    MRK_DB_HOST=f"127.0.0.1:{mysql}",
                    MRK_URL=url,
                    MRK_ADMIN_EMAIL="admin@portfolio.local",
                    MRK_ADMIN_PASSWORD=admin_secret,
                    MRK_SMTP_FROM="sender@example.test",
                    MRK_SMTP_HOST="127.0.0.1",
                    MRK_SMTP_PORT=str(smtp),
                )
                os.environ.setdefault("MRK_WHATSAPP", "12025550123")
                os.environ.setdefault("MRK_TELEGRAM", "portfolio_demo")
                os.environ.setdefault("MRK_INSTAGRAM", "portfolio_demo")
                provision(site, local=True)
            web = [
                PHP,
                "-d",
                "memory_limit=512M",
                "-S",
                f"{os.getenv('MRK_BIND', '127.0.0.1')}:{http}",
                "-t",
                str(site / "wordpress"),
                str(ROOT / "deploy/router.php"),
            ]
            if test and os.name == "posix":
                clean["PHP_CLI_SERVER_WORKERS"] = "3"
            with process(web, log, clean) as server:
                ready(server, http, log)
                print(
                    "Home",
                    url,
                    "\nAdmin",
                    url + "/wp-admin/admin.php?page=mrk-control",
                    "\nAdministrator mohammad, local password in",
                    work / "admin-password",
                    "\nLocal test mail in",
                    work / "mail.jsonl",
                    flush=True,
                )
                if test:
                    env = dict(
                        clean,
                        MRK_TEST_STATE=str(work),
                        MRK_TEST_URL=url,
                        MRK_CHROMIUM=os.environ.get("MRK_CHROMIUM", ""),
                    )
                    for suite in ("accounts.py", "browser.py", "panel.py"):
                        subprocess.run(
                            [sys.executable, "-u", str(ROOT / "tests" / suite)], env=env, check=True
                        )
                else:
                    server.wait()
        finally:
            inbox.stop()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--state", type=Path, default=ROOT / ".local")
    parser.add_argument(
        "--test", action="store_true", help="Use a disposable, isolated test installation."
    )
    args = parser.parse_args()
    if hasattr(os, "geteuid") and os.geteuid() == 0:
        sys.exit("Run as an unprivileged development user.")
    for program in (PHP, "mariadb-install-db", "mariadbd", "mariadb", "curl"):
        if not shutil.which(program):
            sys.exit(f"Missing {program}")
    os.umask(0o077)
    try:
        if args.test:
            with tempfile.TemporaryDirectory(prefix="mrk-test-") as temp:
                serve(Path(temp), True)
        else:
            args.state.mkdir(mode=0o700, parents=True, exist_ok=True)
            serve(args.state.resolve(), False)
    except KeyboardInterrupt:
        pass
