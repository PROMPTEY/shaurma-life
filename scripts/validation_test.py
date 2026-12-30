from playwright.sync_api import sync_playwright

EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
URL = "http://127.0.0.1:8765"


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=EDGE, headless=True, args=["--disable-gpu"])
        page = browser.new_page()
        page.goto(URL, wait_until="load")
        outcomes = page.evaluate("""async () => {
          const { createInitialState, validateState } = await import('./js/state.js');
          const base = createInitialState('poor', {seed:777, parentsMonths:9});
          const cases = {
            missingInventory: s => { delete s.player.inventory; },
            missingEvents: s => { delete s.events; },
            missingCurrentIncome: s => { delete s.finance.current.income; },
            missingOnboarding: s => { delete s.onboarding; },
            invalidLoan: s => { s.loan = {status:'active'}; },
            invalidReport: s => { s.finance.reports = [{}]; },
            missingStats: s => { delete s.player.stats; },
          };
          const output = {};
          for (const [name, mutate] of Object.entries(cases)) {
            const state = JSON.parse(JSON.stringify(base));
            mutate(state);
            try { output[name] = validateState(state); }
            catch (error) { output[name] = {ok:false, threw:error.message}; }
          }
          output.validBase = validateState(base);
          return output;
        }""")
        browser.close()
    for name, outcome in outcomes.items():
        print(name, outcome)
        if name == "validBase":
            assert outcome.get("ok") is True
        else:
            assert outcome.get("ok") is False, name
            assert "threw" not in outcome, (name, outcome)
    print("VALIDATION FUZZ: 7 invalid cases rejected, valid base accepted")


if __name__ == "__main__":
    main()
