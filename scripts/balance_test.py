import json
import sys
from playwright.sync_api import sync_playwright

EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
URL = "http://127.0.0.1:8765/tests/balance.html"


def main():
    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=EDGE, headless=True, args=["--disable-gpu"])
        page = browser.new_page()
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(URL, wait_until="load")
        page.wait_for_function("window.balanceResults !== undefined", timeout=30000)
        results = page.evaluate("window.balanceResults")
        browser.close()
    assert not errors, errors
    for scenario in results["career"]:
        print(f'CAREER {scenario["name"]}: final={scenario["finalMoney"]}, avg/month={scenario["averageMonthlyNet"]}, role={scenario["role"]}, months={scenario["months"]}')
    for scenario in results["business"]:
        print(f'BUSINESS {scenario["name"]}: sold/day={scenario["dailySold"]}, net/month={scenario["monthlyNetBeforeLifeAndCapex"]}, revenue/month={scenario["monthlyRevenue"]}, salaries={scenario["monthlySalaries"]}')
    print("BALANCE SIMULATIONS: OK")
    if "--json" in sys.argv:
        print(json.dumps(results, ensure_ascii=False))


if __name__ == "__main__":
    main()
