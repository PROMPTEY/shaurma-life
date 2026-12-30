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
        page.get_by_role("button", name="Новая игра", exact=True).click()
        page.locator('[data-action="start-class"][data-class="poor"]').click()
        page.get_by_role("button", name="Пропустить", exact=True).click()
        page.evaluate("""() => {
          const key = 'shaurma-life/save';
          const envelope = JSON.parse(localStorage.getItem(key));
          envelope.state.calendar.date = '2027-03-31';
          envelope.state.events.pending = {date:'2027-03-31', id:'none', resolved:false};
          localStorage.setItem(key, JSON.stringify(envelope));
        }""")
        page.reload(wait_until="load")
        page.get_by_role("button", name="Отдохнуть и завершить день", exact=True).click()
        assert page.get_by_text("Месячный отчёт", exact=True).count() == 1
        state = page.evaluate("JSON.parse(localStorage.getItem('shaurma-life/save')).state")
        assert state["calendar"]["date"] == "2027-04-01"
        assert state["pendingReport"]["period"] == "2027-03"
        page.reload(wait_until="load")
        assert page.get_by_text("Месячный отчёт", exact=True).count() == 1
        page.get_by_role("button", name="Продолжить", exact=True).click()
        assert page.evaluate("JSON.parse(localStorage.getItem('shaurma-life/save')).state.pendingReport") is None
        page.reload(wait_until="load")
        assert page.locator(".modal").count() == 0
        page.get_by_role("button", name="Отчёты", exact=True).click()
        assert "2027-03" in page.locator("main").inner_text()
        browser.close()
    assert not errors, errors
    print("MONTHLY UI: OK")
    print("Automatic report, reload restoration, close and history: OK")


if __name__ == "__main__":
    main()
