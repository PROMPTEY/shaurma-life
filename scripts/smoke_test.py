import os
from playwright.sync_api import sync_playwright

EDGE = os.environ.get("EDGE_PATH", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe")
URL = os.environ.get("APP_URL", "http://127.0.0.1:8765")


def clear_info_modal(page):
    modal = page.locator(".modal")
    if not modal.count():
        return
    for name in ("Понятно", "Продолжить", "Закрыть"):
        button = modal.get_by_role("button", name=name, exact=True)
        if button.count():
            button.click()
            return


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
        page.evaluate("""() => {
          const key = 'shaurma-life/save';
          const envelope = JSON.parse(localStorage.getItem(key));
          envelope.state.events.pending = { date: envelope.state.calendar.date, id: 'none', resolved: false };
          localStorage.setItem(key, JSON.stringify(envelope));
        }""")
        page.reload(wait_until="load")
        page.get_by_role("button", name="Работа", exact=True).click()
        for _ in range(3):
            page.get_by_role("button", name="Взять заказ", exact=True).click()
        state = page.evaluate("JSON.parse(localStorage.getItem('shaurma-life/save')).state")
        assert state["player"]["career"]["role"] == "courier"
        assert state["day"]["orders"] == 3, state["day"]
        assert 300 <= state["player"]["money"] <= 900, state["player"]["money"]
        earned = state["player"]["money"]
        page.get_by_role("button", name="Завершить смену", exact=True).click()
        clear_info_modal(page)
        state = page.evaluate("JSON.parse(localStorage.getItem('shaurma-life/save')).state")
        assert state["calendar"]["date"] == "2027-03-02", state["calendar"]
        assert state["day"]["orders"] == 0
        assert state["player"]["money"] == earned
        page.reload(wait_until="load")
        restored = page.evaluate("JSON.parse(localStorage.getItem('shaurma-life/save')).state")
        assert restored["calendar"]["date"] == "2027-03-02"
        assert restored["player"]["money"] == earned
        assert restored["player"]["career"]["totalShifts"] == 1
        assert page.locator(".topbar").count() == 1
        browser.close()
    assert not errors, errors
    print("UI SMOKE: OK")
    print("Earned:", earned)
    print("Date after shift and reload: 2027-03-02")
    print("External Telegram script blocked: local fallback OK")


if __name__ == "__main__":
    main()
