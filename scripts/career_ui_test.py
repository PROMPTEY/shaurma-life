from playwright.sync_api import sync_playwright

EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
URL = "http://127.0.0.1:8765"
SAVE = "shaurma-life/save"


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
        page.get_by_role("button", name="Работа", exact=True).click()
        page.get_by_role("button", name="Найти работу курьером", exact=True).click()

        # Test setup: one click remains before the guaranteed 20th qualifying shift.
        page.evaluate("""() => {
          const key = 'shaurma-life/save';
          const envelope = JSON.parse(localStorage.getItem(key));
          const s = envelope.state;
          s.player.career.startDate = '2026-08-01';
          s.player.career.streak = 19;
          s.calendar.plannedWorkDate = s.calendar.date;
          s.day.mainAction = 'work';
          s.day.workStarted = true;
          s.day.orders = 29;
          s.day.orderRevenue = 5800;
          s.player.money = 5800;
          s.finance.current.work.orders = 29;
          s.finance.current.work.orderRevenue = 5800;
          s.events.pending = { date: s.calendar.date, id: 'none', resolved: false };
          localStorage.setItem(key, JSON.stringify(envelope));
        }""")
        page.reload(wait_until="load")
        page.get_by_role("button", name="Работа", exact=True).click()
        page.get_by_role("button", name="Взять заказ", exact=True).click()
        page.get_by_role("button", name="Завершить смену", exact=True).click()
        page.get_by_role("button", name="Стать диспетчером", exact=True).click()
        state = page.evaluate("JSON.parse(localStorage.getItem('shaurma-life/save')).state")
        assert state["player"]["career"]["role"] == "dispatcher"
        assert state["player"]["career"]["pendingPromotion"] is False
        assert page.get_by_text("Диспетчер курьеров", exact=True).count() == 1

        page.get_by_role("button", name="Распределить партию", exact=True).click()
        page.get_by_role("button", name="Распределить партию", exact=True).click()
        state = page.evaluate("JSON.parse(localStorage.getItem('shaurma-life/save')).state")
        assert state["day"]["parties"] == 2
        assert state["finance"]["current"]["work"]["dispatcherSalary"] == 8000
        assert state["finance"]["current"]["work"]["dispatcherCosts"] == 3450
        page.get_by_role("button", name="Завершить смену", exact=True).click()
        modal = page.locator(".modal")
        if modal.count():
            button = modal.get_by_role("button", name="Понятно", exact=True)
            if button.count():
                button.click()
        page.reload(wait_until="load")
        restored = page.evaluate("JSON.parse(localStorage.getItem('shaurma-life/save')).state")
        assert restored["player"]["career"]["role"] == "dispatcher"
        assert restored["finance"]["current"]["work"]["parties"] == 2
        assert restored["calendar"]["date"] == "2027-03-03"
        browser.close()
    assert not errors, errors
    print("CAREER UI: OK")
    print("Guaranteed promotion, accept, 2 dispatcher parties, reload: OK")


if __name__ == "__main__":
    main()
