"""Build a dedicated WordPress instance. The only web root is INSTANCE/wordpress."""

import argparse
import hashlib
import json
import os
import shutil
import subprocess
import tarfile
import tempfile
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DEPLOY = ROOT / "deploy"
PHP = os.environ.get("MRK_PHP", "php")
CACHE = Path(os.environ.get("MRK_CACHE", ROOT / ".cache")).resolve()


def fetch(entry):
    url, meta = entry
    target = CACHE / url.split("/")[-1]

    def verified(file):
        with file.open("rb") as stream:
            return hashlib.file_digest(stream, "sha256").hexdigest() == meta["sha256"]

    if not target.is_file() or not verified(target):
        with tempfile.TemporaryDirectory(dir=CACHE) as staging:
            part = Path(staging) / "download"
            subprocess.run(
                [
                    "curl",
                    "--proto",
                    "=https",
                    "--proto-redir",
                    "=https",
                    "--retry",
                    "2",
                    "--max-time",
                    "180",
                    "--fail",
                    "--silent",
                    "--show-error",
                    "--location",
                    url,
                    "--output",
                    str(part),
                ],
                check=True,
            )
            if not verified(part):
                raise SystemExit(f"Package verification failed for {target.name}.")
            part.replace(target)
    return target, meta["kind"]


def provision(instance, *, local=False):
    instance = Path(instance).resolve()
    if instance.exists():
        raise SystemExit("Use a new directory. Existing installations are never replaced.")
    deploy = [
        PHP,
        "-d",
        "memory_limit=512M",
        str(DEPLOY / "bootstrap.php"),
        str(instance),
        "local" if local else "production",
    ]
    subprocess.run(deploy + ["preflight"], check=True)
    CACHE.mkdir(mode=0o700, parents=True, exist_ok=True)
    packages = json.loads((DEPLOY / "packages.json").read_text())
    with ThreadPoolExecutor(max_workers=3) as pool:
        archives = list(pool.map(fetch, packages.items()))
    instance.mkdir(mode=0o700, parents=True, exist_ok=False)
    root = instance / "wordpress"
    content = root / "wp-content"
    for file, kind in archives:
        if kind == "core":
            with tarfile.open(file, "r:gz") as archive:
                archive.extractall(instance, filter="data")
        else:
            with zipfile.ZipFile(file) as archive:
                archive.extractall(content / (kind + "s"))
    for plugin in (ROOT / "plugins").glob("mrk-*"):
        shutil.copytree(plugin, content / "plugins" / plugin.name)
    shutil.copyfile(DEPLOY / "apache.conf", root / ".htaccess")
    subprocess.run(deploy + ["install"], check=True)
    subprocess.run(
        [
            PHP,
            "-d",
            "memory_limit=512M",
            str(ROOT / "install-site.php"),
            str(root),
            os.environ["MRK_URL"].rstrip("/"),
            "--fresh-site",
        ],
        check=True,
    )
    subprocess.run([PHP, str(DEPLOY / "check.php"), str(root)], check=True)
    (instance / ".installed").touch(mode=0o600)
    print("WordPress ready in", root, flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Install into a new directory and an empty database.")
    parser.add_argument("instance", type=Path)
    provision(parser.parse_args().instance)
