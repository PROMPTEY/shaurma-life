from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
files = [ROOT / "index.html", ROOT / "styles.css", *sorted((ROOT / "js").rglob("*.js"))]
assert all(path.exists() for path in files)
texts = {path: path.read_text(encoding="utf-8") for path in files}
joined = "\n".join(texts.values())
urls = set(re.findall(r"https?://[^\s\"'<>`]+", joined))
allowed = {"https://telegram.org/js/telegram-web-app.js"}
assert urls <= allowed, f"Unexpected external URLs: {urls - allowed}"
for pattern in (r"bot\d+:[A-Za-z0-9_-]+", r"API_KEY\s*=", r"SECRET\s*=", r"C:\\Users", r"/c/Users", r"WebApp\.initData", r"telegram\.initData"):
    assert not re.search(pattern, joined), f"Forbidden static pattern: {pattern}"
for pattern in (r"\bfetch\s*\(", r"XMLHttpRequest", r"\beval\s*\("):
    assert not re.search(pattern, joined), f"Unexpected network/eval pattern: {pattern}"
total = sum(path.stat().st_size for path in files)
assert total < 500_000, f"Static client too large for draft target: {total}"
print(f"STATIC CHECK: OK; {len(files)} files, {total} bytes; only official Telegram URL: {sorted(urls)}")
