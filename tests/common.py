"""Shared checks only run against a disposable installation from run-local.py."""

import json
import os
from pathlib import Path

root = Path(os.environ["MRK_TEST_STATE"]).resolve()
if not root.name.startswith("mrk-test-") or not (root / "site/.installed").is_file():
    raise SystemExit("Run python3 run-local.py --test with a disposable test site.")
mysql, _, port = json.loads((root / "ports.json").read_text())
base = f"http://127.0.0.1:{port}"
if base != os.environ.get("MRK_TEST_URL"):
    raise SystemExit("Unexpected test address")
admin_password = (root / "admin-password").read_text().strip()


def launch(p):
    return p.chromium.launch(
        executable_path=os.environ.get("MRK_CHROMIUM") or None,
        args=["--disable-dev-shm-usage", "--disable-background-networking", "--no-proxy-server"],
    )
