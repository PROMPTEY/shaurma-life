from playwright.sync_api import sync_playwright

EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
URL = "http://127.0.0.1:8765"


def main():
    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=EDGE, headless=True, args=["--disable-gpu"])
        page = browser.new_page(viewport={"width": 390, "height": 844})
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.route("https://telegram.org/**", lambda route: route.abort())
        page.goto(URL, wait_until="load")
        page.evaluate("""async () => {
          const { createInitialState } = await import('./js/state.js');
          const rolls = { money:true, apartment:true, car:true, business:true, valuables:true };
          const state = createInitialState('middle', { seed:42, middleRolls:rolls, moneyAmount:500000, valuableValue:10000 });
          localStorage.setItem('shaurma-life/save', JSON.stringify({schemaVersion:1, savedAt:new Date().toISOString(), state}));
        }""")
        page.reload(wait_until="load")
        for width in (390, 768):
            page.set_viewport_size({"width": width, "height": 900})
            for screen in ("day", "work", "business", "shop", "reports", "settings"):
                page.locator(f'[data-action="show-screen"][data-screen="{screen}"]').first.click()
                dims = page.evaluate("({scroll:document.documentElement.scrollWidth, inner:window.innerWidth})")
                assert dims["scroll"] <= dims["inner"] + 1, (width, screen, dims)
            print("Responsive width OK:", width)
        page.set_viewport_size({"width": 390, "height": 844})
        page.locator('[data-action="show-screen"][data-screen="business"]').first.click()
        page.locator('[data-action="hire-employee"]').click()
        dims = page.evaluate("({scroll:document.documentElement.scrollWidth, inner:window.innerWidth})")
        assert dims["scroll"] <= dims["inner"] + 1, dims
        browser.close()
    assert not errors, errors
    print("RESPONSIVE: OK")


if __name__ == "__main__":
    main()
