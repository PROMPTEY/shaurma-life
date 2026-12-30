from playwright.sync_api import sync_playwright

EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
URL = "http://127.0.0.1:8765/tests/engine.html"


def main():
    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=EDGE, headless=True, args=["--disable-gpu"])
        page = browser.new_page()
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(URL, wait_until="load")
        page.wait_for_function("window.testResults !== undefined", timeout=15000)
        results = page.evaluate("window.testResults")
        browser.close()
    for result in results["results"]:
        print(("PASS" if result["ok"] else "FAIL"), result["name"])
        if not result["ok"]:
            print(" ", result["error"])
    assert not errors, errors
    assert results["failed"] == 0, f'{results["failed"]} engine tests failed'
    print(f'ENGINE: {results["total"]} tests passed')


if __name__ == "__main__":
    main()
