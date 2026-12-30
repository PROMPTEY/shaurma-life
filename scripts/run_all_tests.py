from pathlib import Path
import os
import socket
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parents[1]
TESTS = [
    "static_check.py",
    "engine_test.py",
    "validation_test.py",
    "balance_test.py",
    "smoke_test.py",
    "career_ui_test.py",
    "business_ui_test.py",
    "save_ui_test.py",
    "monthly_ui_test.py",
    "responsive_test.py",
]


def server_available():
    try:
        with socket.create_connection(("127.0.0.1", 8765), timeout=0.4):
            return True
    except OSError:
        return False


def main():
    env = dict(os.environ, PYTHONIOENCODING="utf-8")
    server = None
    if not server_available():
        server = subprocess.Popen(
            [sys.executable, "-m", "http.server", "8765", "--bind", "127.0.0.1"],
            cwd=ROOT,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            env=env,
        )
        for _ in range(30):
            if server_available():
                break
            time.sleep(0.2)
        else:
            raise RuntimeError("Local test server did not start")
    try:
        for script in TESTS:
            print(f"\n=== {script} ===", flush=True)
            subprocess.run([sys.executable, str(ROOT / "scripts" / script)], cwd=ROOT, env=env, check=True)
        print("\n=== build_gdd.py + verify_gdd.py ===", flush=True)
        subprocess.run([sys.executable, str(ROOT / "scripts" / "build_gdd.py")], cwd=ROOT, env=env, check=True)
        subprocess.run([sys.executable, str(ROOT / "scripts" / "verify_gdd.py")], cwd=ROOT, env=env, check=True)
    finally:
        if server is not None:
            server.terminate()
            server.wait(timeout=10)
    print("\nALL CHECKS: OK")


if __name__ == "__main__":
    main()
