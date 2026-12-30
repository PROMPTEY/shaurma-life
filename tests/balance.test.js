import { CONFIG } from '../js/config.js';
import { diffDays, isWeekend } from '../js/calendar.js';
import { createInitialState, createPoint, getDailyOrderLimit } from '../js/state.js';
import { distributeParty, endCourierShift, endDispatcherShift, findJob, restDay, takeOrder } from '../js/engine/actions.js';
import { respondToPromotion } from '../js/engine/career.js';
import { moveHousing } from '../js/engine/housing.js';
import { produceAndSell } from '../js/engine/business.js';

function simulateCareer(name, presetKey, acceptPromotion, seed) {
  const state = createInitialState('poor', { seed, parentsMonths: 3 });
  findJob(state);
  let minMoney = state.player.money;
  let homelessDays = 0;
  let guard = 0;
  while (state.calendar.date < '2028-03-01' && !state.gameOver) {
    guard += 1;
    if (guard > 400) throw new Error(`${name}: simulation guard exceeded`);
    const date = state.calendar.date;
    const housing = state.player.housing;
    if (housing.type === 'homeless') homelessDays += 1;

    if (housing.type === 'parents' && housing.parentsDeadline && diffDays(date, housing.parentsDeadline) <= 31) {
      const cost = CONFIG.expenses.presets[presetKey].housing;
      if (state.player.money >= cost) {
        const moved = moveHousing(state, presetKey);
        if (!moved.ok) throw new Error(`${name}: ${moved.error}`);
      }
    } else if (housing.type === 'homeless') {
      const desiredCost = CONFIG.expenses.presets[presetKey].housing;
      const key = state.player.money >= desiredCost ? presetKey : 'economic';
      const cost = CONFIG.expenses.presets[key].housing;
      if (state.player.money >= cost) {
        const moved = moveHousing(state, key);
        if (!moved.ok) throw new Error(`${name}: ${moved.error}`);
      }
    }

    if (state.player.career.pendingPromotion) {
      const response = respondToPromotion(state, acceptPromotion);
      if (!response.ok) throw new Error(`${name}: ${response.error}`);
    }

    // Отключаем события только для изолированной экономической симуляции.
    state.events.pending = { date, id: 'none', resolved: false };
    let result;
    if (!isWeekend(date)) {
      state.calendar.plannedWorkDate = date;
      if (state.player.career.role === 'courier') {
        while (state.day.orders < getDailyOrderLimit(state)) {
          const order = takeOrder(state);
          if (!order.ok) throw new Error(`${name}: ${order.error}`);
        }
        result = endCourierShift(state);
      } else if (state.player.career.role === 'dispatcher') {
        while (state.day.parties < CONFIG.dispatcher.maxParties) {
          const party = distributeParty(state);
          if (!party.ok) throw new Error(`${name}: ${party.error}`);
        }
        result = endDispatcherShift(state);
      } else {
        throw new Error(`${name}: unexpected role`);
      }
    } else {
      result = restDay(state);
    }
    if (!result.ok) throw new Error(`${name} ${date}: ${result.error}`);
    minMoney = Math.min(minMoney, state.player.money);
  }
  if (state.gameOver) throw new Error(`${name}: unexpected game over`);
  const reports = state.finance.reports.slice().reverse();
  const totalNet = reports.reduce((sum, report) => sum + report.totals.net, 0);
  return {
    name,
    finalMoney: state.player.money,
    totalEarned: state.player.stats.totalEarned,
    role: state.player.career.role,
    homelessDays,
    minMoney,
    months: reports.length,
    averageMonthlyNet: Math.round(totalNet / reports.length),
    monthly: reports.map((report) => ({ period: report.period, net: report.totals.net, balance: report.balance })),
  };
}

function businessUnit(name, level, grillLevel, skills) {
  const state = createInitialState('poor', { seed: 100, parentsMonths: 9 });
  const point = createPoint(1);
  point.level = level;
  point.grillLevel = grillLevel;
  point.displayLevel = 3;
  point.ingredients = CONFIG.business.grillCapacities[grillLevel - 1];
  state.business.owned = true;
  state.business.points = [point];
  state.business.employees = skills.map((skill, index) => ({
    id: index + 1, name: `Тест ${index + 1}`, pointId: 1, skill,
    monthlySalary: CONFIG.business.employeeSalary, hiredDate: state.calendar.date,
    terminatedDate: null, sickUntil: null, active: true, paidPeriods: [],
  }));
  point.employeeIds = state.business.employees.map((employee) => employee.id);
  const daily = produceAndSell(state);
  const days = 22;
  const revenue = daily.revenue * days;
  const ingredients = daily.sold * CONFIG.business.baseIngredientCost * days;
  const tax = Math.round(revenue * CONFIG.tax.businessRevenueRate);
  const salaries = skills.length * CONFIG.business.employeeSalary;
  return {
    name, dailyProduced: daily.produced, dailySold: daily.sold, dailyRevenue: daily.revenue,
    monthlyRevenue: revenue, monthlyIngredients: ingredients, monthlyTax: tax,
    monthlySalaries: salaries, monthlyNetBeforeLifeAndCapex: revenue - ingredients - tax - salaries,
  };
}

const career = [
  simulateCareer('Курьер • баланс', 'balance', false, 1001),
  simulateCareer('Диспетчер • баланс', 'balance', true, 1001),
  simulateCareer('Курьер • комфорт', 'comfort', false, 1001),
];
const business = [
  businessUnit('Точка 1 • без сотрудников', 1, 1, []),
  businessUnit('Точка 1 • один навык 1', 1, 1, [1]),
  businessUnit('Точка 3 • два навыка 5', 3, 3, [5, 5]),
];

for (const scenario of career) {
  if (scenario.months !== 12) throw new Error(`${scenario.name}: expected 12 reports, got ${scenario.months}`);
  if (scenario.homelessDays !== 0) throw new Error(`${scenario.name}: unexpected homelessness`);
  if (scenario.finalMoney <= 0) throw new Error(`${scenario.name}: non-positive final balance`);
}
if (!(career[1].averageMonthlyNet > career[0].averageMonthlyNet)) throw new Error('Dispatcher is not more profitable than base courier');
if (!(career[2].averageMonthlyNet > career[0].averageMonthlyNet)) throw new Error('Comfort does not pay off in the simulation');
if (!(business[2].monthlyNetBeforeLifeAndCapex > business[0].monthlyNetBeforeLifeAndCapex)) throw new Error('Scaling does not improve unit economics');
if (!(business[1].monthlyNetBeforeLifeAndCapex < business[0].monthlyNetBeforeLifeAndCapex)) throw new Error('Employee cost is not visible');

window.balanceResults = { career, business };
document.querySelector('#results').textContent = JSON.stringify(window.balanceResults, null, 2);
