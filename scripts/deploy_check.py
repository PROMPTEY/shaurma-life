from pathlib import Path
import os
import re
import shutil
import socket
import subprocess
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]


def wait_for_server(port, process):
    for _ in range(40):
        if process.poll() is not None:
            raise RuntimeError("Artifact HTTP server stopped early")
        try:
            with socket.create_connection(("127.0.0.1", port), timeout=0.25):
                return
        except OSError:
            time.sleep(0.15)
    raise RuntimeError("Artifact HTTP server did not start")


def main():
    with tempfile.TemporaryDirectory(prefix="shaurma-pages-") as temporary:
        site = Path(temporary) / "_site"
        site.mkdir()
        shutil.copy2(ROOT / "index.html", site / "index.html")
        shutil.copy2(ROOT / "styles.css", site / "styles.css")
        shutil.copytree(ROOT / "js", site / "js")
        (site / ".nojekyll").touch()

        files = sorted(path for path in site.rglob("*") if path.is_file())
        relatives = {str(path.relative_to(site)) for path in files}
        assert "index.html" in relatives and "styles.css" in relatives and ".nojekyll" in relatives
        assert not any(name.startswith(("scripts/", "tests/", ".github/")) or name == "GDD.docx" for name in relatives)
        joined = "\n".join(path.read_text(encoding="utf-8") for path in files if path.suffix in {".html", ".css", ".js"})
        urls = set(re.findall(r"https?://[^\s\"'<>`]+", joined))
        assert urls <= {"https://telegram.org/js/telegram-web-app.js"}, urls
        for pattern in (r"bot\d+:[A-Za-z0-9_-]+", r"C:\\Users", r"/c/Users", r"\bfetch\s*\(", r"\beval\s*\("):
            assert not re.search(pattern, joined), pattern
        total = sum(path.stat().st_size for path in files)
        assert total < 500_000, total

        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        env = dict(os.environ, PYTHONIOENCODING="utf-8")
        server = subprocess.Popen(
            [sys.executable, "-m", "http.server", str(port), "--bind", "127.0.0.1"],
            cwd=site,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            env=env,
        )
        try:
            wait_for_server(port, server)
            env["APP_URL"] = f"http://127.0.0.1:{port}"
            subprocess.run([sys.executable, str(ROOT / "scripts" / "smoke_test.py")], cwd=ROOT, env=env, check=True)
        finally:
            server.terminate()
            try:
                server.wait(timeout=10)
            except subprocess.TimeoutExpired:
                server.kill()
                server.wait(timeout=5)
        print(f"DEPLOY ARTIFACT CHECK: OK; {len(files)} files, {total} bytes; tests/scripts/GDD excluded; HTTP smoke passed")


if __name__ == "__main__":
    main()
