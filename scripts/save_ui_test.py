from pathlib import Path
from playwright.sync_api import sync_playwright

EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
URL = "http://127.0.0.1:8765"
KEY = "shaurma-life/save"
BACKUP = "shaurma-life/backup"


def start_poor(page):
    page.get_by_role("button", name="Новая игра", exact=True).click()
    page.locator('[data-action="start-class"][data-class="poor"]').click()
    page.get_by_role("button", name="Пропустить", exact=True).click()


def main():
    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=EDGE, headless=True, args=["--disable-gpu"])
        page = browser.new_page(viewport={"width": 390, "height": 844}, accept_downloads=True)
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.route("https://telegram.org/**", lambda route: route.abort())
        page.goto(URL, wait_until="load")
        start_poor(page)
        page.get_by_role("button", name="Работа", exact=True).click()
        page.get_by_role("button", name="Найти работу курьером", exact=True).click()
        page.get_by_role("button", name="Взять заказ", exact=True).click()
        expected_money = page.evaluate("JSON.parse(localStorage.getItem('shaurma-life/save')).state.player.money")

        page.get_by_role("button", name="Настройки", exact=True).click()
        with page.expect_download() as download_info:
            page.get_by_role("button", name="Экспорт JSON", exact=True).click()
        download = download_info.value
        assert download.suggested_filename == "shaurma-life-save.json"
        export_path = Path(download.path())
        exported = export_path.read_text(encoding="utf-8")
        assert '"schemaVersion": 1' in exported

        page.get_by_role("button", name="Работа", exact=True).click()
        page.get_by_role("button", name="Взять заказ", exact=True).click()
        changed_money = page.evaluate("JSON.parse(localStorage.getItem('shaurma-life/save')).state.player.money")
        assert changed_money != expected_money
        page.get_by_role("button", name="Настройки", exact=True).click()
        page.locator("#import-file").set_input_files(str(export_path))
        page.get_by_role("button", name="Импортировать", exact=True).click()
        restored_money = page.evaluate("JSON.parse(localStorage.getItem('shaurma-life/save')).state.player.money")
        assert restored_money == expected_money

        page.get_by_role("button", name="Настройки", exact=True).click()
        page.get_by_role("button", name="Сбросить прогресс", exact=True).click()
        page.locator("#reset-confirm").fill("НЕВЕРНО")
        page.get_by_role("button", name="Удалить безвозвратно", exact=True).click()
        assert page.evaluate("localStorage.getItem('shaurma-life/save')") is not None
        page.locator("#reset-confirm").fill("СБРОС")
        page.get_by_role("button", name="Удалить безвозвратно", exact=True).click()
        assert page.evaluate("localStorage.getItem('shaurma-life/save')") is None
        assert page.evaluate("localStorage.getItem('shaurma-life/backup')") is None
        assert page.get_by_role("button", name="Новая игра", exact=True).count() == 1

        start_poor(page)
        page.get_by_role("button", name="Работа", exact=True).click()
        page.get_by_role("button", name="Найти работу курьером", exact=True).click()
        page.evaluate("localStorage.setItem('shaurma-life/save', '{broken')")
        page.reload(wait_until="load")
        primary = page.evaluate("JSON.parse(localStorage.getItem('shaurma-life/save')).state")
        backup = page.evaluate("JSON.parse(localStorage.getItem('shaurma-life/backup')).state")
        assert primary["player"]["career"]["role"] == "unemployed"
        assert backup["player"]["career"]["role"] == "unemployed"
        assert primary["onboarding"]["completed"] is True
        page.get_by_role("button", name="Работа", exact=True).click()
        page.get_by_role("button", name="Найти работу курьером", exact=True).click()
        assert page.evaluate("JSON.parse(localStorage.getItem('shaurma-life/save')).state.player.career.role") == "courier"
        browser.close()
    assert not errors, errors
    print("SAVE UI: OK")
    print("Export, import, reset confirmation, full reset, backup recovery: OK")


if __name__ == "__main__":
    main()
