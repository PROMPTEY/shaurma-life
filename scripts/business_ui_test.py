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
          envelope.state.player.money = 200000;
          localStorage.setItem(key, JSON.stringify(envelope));
        }""")
        page.reload(wait_until="load")
        page.get_by_role("button", name="Бизнес", exact=True).click()
        page.locator('[data-action="buy-business"]').click()
        page.locator('.ingredient-form input[name="quantity"]').fill("40")
        page.locator('.ingredient-form button').click()
        page.locator('[data-action="hire-employee"]').click()
        page.locator('[data-action="upgrade-skill"]').click()
        page.locator('#loan-form select[name="principal"]').select_option("100000")
        page.locator('#loan-form select[name="term"]').select_option("12")
        page.locator('[data-action="take-loan"]').click()
        state = page.evaluate("JSON.parse(localStorage.getItem('shaurma-life/save')).state")
        assert state["business"]["owned"] is True
        assert state["business"]["points"][0]["ingredients"] == 40
        assert state["business"]["employees"][0]["skill"] == 2
        assert state["loan"]["status"] == "active"
        assert state["player"]["money"] == 132200, state["player"]["money"]

        page.evaluate("""() => {
          const key = 'shaurma-life/save';
          const envelope = JSON.parse(localStorage.getItem(key));
          envelope.state.events.pending = { date: envelope.state.calendar.date, id: 'none', resolved: false };
          localStorage.setItem(key, JSON.stringify(envelope));
        }""")
        page.reload(wait_until="load")
        page.get_by_role("button", name="Бизнес", exact=True).click()
        page.locator('[data-action="work-business"]').click()
        state = page.evaluate("JSON.parse(localStorage.getItem('shaurma-life/save')).state")
        assert state["calendar"]["date"] == "2027-03-02"
        assert state["finance"]["current"]["business"]["produced"] == 40
        assert state["finance"]["current"]["business"]["sold"] == 40
        assert state["finance"]["current"]["business"]["revenue"] == 7200
        assert state["player"]["money"] == 139400, state["player"]["money"]
        page.reload(wait_until="load")
        restored = page.evaluate("JSON.parse(localStorage.getItem('shaurma-life/save')).state")
        assert restored["business"]["totalRevenue"] == 7200
        assert restored["loan"]["remainingPrincipal"] == 100000

        page.get_by_role("button", name="Настройки", exact=True).click()
        page.get_by_role("button", name="Подробный", exact=True).click()
        page.get_by_role("button", name="Отчёты", exact=True).click()
        text = page.locator("main").inner_text()
        assert "Ингредиенты" in text
        assert "Капитальные покупки" in text
        assert "Кредит" in text
        browser.close()
    assert not errors, errors
    print("BUSINESS UI: OK")
    print("Purchase, ingredients, hire, skill, loan, production, detailed report, reload: OK")


if __name__ == "__main__":
    main()
