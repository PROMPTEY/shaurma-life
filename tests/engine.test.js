import { addDays, addMonths, daysInMonth, season, weekdayName } from '../js/calendar.js';
import { CONFIG } from '../js/config.js';
import { createInitialState, getDailyOrderLimit, getExpenseAmounts, validateState } from '../js/state.js';
import { distributeParty, endCourierShift, endDispatcherShift, findJob, restDay, takeOrder, buyTransport, workBusinessDay } from '../js/engine/actions.js';
import { resolveCourierCareerShift, respondToPromotion } from '../js/engine/career.js';
import { addPoint, buyBusiness, buyIngredients, calculateDemand, fireEmployee, hireEmployee, isPointOperating, setPrice } from '../js/engine/business.js';
import { repayLoanEarly, takeLoan } from '../js/engine/loan.js';
import { makeHomeless, moveHousing, queueExpenseSettings, updateHousingDeadlines } from '../js/engine/housing.js';
import { annuityPayment, closeMonth } from '../js/engine/monthly.js';
import { createEmptyMonth } from '../js/engine/ledger.js';
import { ensureDailyEvent, resolveDailyEvent } from '../js/engine/events.js';
import { exportGame, importGame, loadGame, saveGame } from '../js/storage.js';

const results = [];
function assert(condition, message) { if (!condition) throw new Error(message); }
function equal(actual, expected, message = '') { assert(Object.is(actual, expected), `${message} Expected ${expected}, got ${actual}`); }
function test(name, fn) {
  try { fn(); results.push({ name, ok: true }); }
  catch (error) { results.push({ name, ok: false, error: error.message, stack: error.stack }); }
}

class MemoryStorage {
  constructor() { this.data = new Map(); }
  getItem(key) { return this.data.has(key) ? this.data.get(key) : null; }
  setItem(key, value) { this.data.set(key, String(value)); }
  removeItem(key) { this.data.delete(key); }
}

const allFalse = { money: false, apartment: false, car: false, business: false, valuables: false };
const allTrue = { money: true, apartment: true, car: true, business: true, valuables: true };

test('calendar: real month lengths, leap year, weekday and seasons', () => {
  equal(daysInMonth('2027-02-01'), 28);
  equal(daysInMonth('2028-02-01'), 29);
  equal(addDays('2028-02-28', 1), '2028-02-29');
  equal(addDays('2028-02-29', 1), '2028-03-01');
  equal(addMonths('2027-01-31', 1), '2027-02-28');
  equal(addMonths('2028-01-31', 1), '2028-02-29');
  equal(weekdayName('2027-03-01'), 'понедельник');
  equal(season('2027-06-01'), 'summer');
  equal(season('2027-12-01'), 'winter');
});

test('poor start: zero money, parents deadline and base limit', () => {
  const state = createInitialState('poor', { seed: 1, parentsMonths: 3 });
  equal(state.player.money, 0);
  equal(state.player.housing.type, 'parents');
  equal(state.player.housing.parentsDeadline, '2027-06-01');
  equal(getDailyOrderLimit(state), 30);
  equal(validateState(state).ok, true);
});

test('middle start: independent forced assets are applied', () => {
  const state = createInitialState('middle', { seed: 2, middleRolls: allTrue, moneyAmount: 50000, valuableValue: 7000 });
  equal(state.player.money, 50000);
  equal(state.player.housing.type, 'own');
  equal(state.player.transport, 'car');
  equal(state.business.owned, true);
  equal(state.business.points.length, 1);
  equal(state.player.inventory.valuables[0].value, 7000);
  equal(getDailyOrderLimit(state), 50);
  equal(getExpenseAmounts(state).housing, 5000);
});

test('courier: orders add income and early shift advances exactly one day', () => {
  const state = createInitialState('poor', { seed: 3, parentsMonths: 9 });
  equal(findJob(state).ok, true);
  const first = takeOrder(state);
  const second = takeOrder(state);
  assert(first.ok && second.ok, 'Orders failed');
  equal(state.day.orders, 2);
  equal(state.player.money, state.day.orderRevenue);
  const money = state.player.money;
  const result = endCourierShift(state);
  assert(result.ok, result.error);
  equal(state.calendar.date, '2027-03-02');
  equal(state.day.orders, 0);
  equal(state.player.money, money);
  equal(state.player.career.totalShifts, 1);
});

test('optional purchase cannot create negative balance', () => {
  const state = createInitialState('poor', { seed: 4, parentsMonths: 9 });
  const result = buyTransport(state, 'bicycle');
  equal(result.ok, false);
  equal(state.player.money, 0);
});

test('housing prepayment is not charged twice at month close', () => {
  const state = createInitialState('poor', { seed: 5, parentsMonths: 9 });
  state.player.money = 100000;
  const moved = moveHousing(state, 'balance');
  assert(moved.ok, moved.error);
  equal(state.player.money, 85000);
  state.calendar.date = '2027-03-31';
  const closed = closeMonth(state);
  assert(closed.ok, closed.error);
  equal(state.player.money, 70000);
  equal(closed.report.totals.expenses, 30000);
  equal(closed.report.life.housing, 15000);
  equal(closed.report.necessaryNext.total, 30000);
  const again = closeMonth(state);
  equal(again.ok, false);
  equal(state.player.money, 70000);
  equal(state.finance.reports.length, 1);
});

test('last day automatically closes month and resets ledger period', () => {
  const state = createInitialState('poor', { seed: 6, parentsMonths: 9 });
  state.calendar.date = '2027-03-31';
  state.finance.current = createEmptyMonth('2027-03');
  const result = restDay(state);
  assert(result.ok, result.error);
  equal(state.calendar.date, '2027-04-01');
  equal(state.calendar.lastClosedMonth, '2027-03');
  equal(state.finance.current.period, '2027-04');
  assert(result.report, 'Monthly report missing');
  equal(result.report.period, '2027-03');
});

test('two monthly deficits lead to homelessness, not random death', () => {
  const state = createInitialState('middle', { seed: 7, middleRolls: allFalse });
  state.calendar.date = '2027-03-31';
  const first = closeMonth(state);
  assert(first.ok, first.error);
  equal(state.player.money, -30000);
  equal(state.player.housing.deficitMonths, 1);
  equal(state.gameOver, false);
  state.calendar.date = '2027-04-30';
  const second = closeMonth(state);
  assert(second.ok, second.error);
  equal(state.player.money, -60000);
  equal(state.player.housing.type, 'homeless');
  equal(state.gameOver, false);
});

test('homeless summer limit and deterministic winter deadline', () => {
  const state = createInitialState('poor', { seed: 8, parentsMonths: 9 });
  state.calendar.date = '2027-06-15';
  makeHomeless(state);
  equal(getDailyOrderLimit(state), 10);
  equal(state.player.housing.frostDeadline, null);
  state.calendar.date = '2027-12-01';
  updateHousingDeadlines(state);
  equal(state.player.housing.frostDeadline, '2028-01-01');
  equal(state.gameOver, false);
  state.calendar.date = '2028-01-01';
  updateHousingDeadlines(state);
  equal(state.gameOver, true);
});

test('queued preset uses new defaults instead of old custom values', () => {
  const state = createInitialState('middle', { seed: 9, middleRolls: allFalse });
  state.player.housing.custom = { housing: 1, food: 2, transport: 3, communication: 4, leisure: 5 };
  equal(queueExpenseSettings(state, 'comfort').ok, true);
  const amounts = getExpenseAmounts(state, true);
  equal(amounts.housing, CONFIG.expenses.presets.comfort.housing);
  equal(amounts.food, CONFIG.expenses.presets.comfort.food);
  equal(getExpenseAmounts(state).food, 2);
});

test('daily event is pre-rolled once and resolves once', () => {
  const state = createInitialState('poor', { seed: 10, parentsMonths: 9 });
  const pending = ensureDailyEvent(state);
  const rngState = state.rngState;
  const again = ensureDailyEvent(state);
  equal(state.rngState, rngState);
  equal(JSON.stringify(again), JSON.stringify(pending));
  resolveDailyEvent(state);
  const money = state.player.money;
  const logs = state.events.log.length;
  resolveDailyEvent(state);
  equal(state.player.money, money);
  equal(state.events.log.length, logs);
});

test('storage: latest save loads and corrupted primary falls back to backup', () => {
  const storage = new MemoryStorage();
  const state = createInitialState('poor', { seed: 11, parentsMonths: 9 });
  equal(saveGame(state, storage).ok, true);
  state.player.money = 500;
  equal(saveGame(state, storage).ok, true);
  equal(loadGame(storage).state.player.money, 500);
  storage.setItem(CONFIG.save.key, '{broken');
  const restored = loadGame(storage);
  equal(restored.ok, true);
  equal(restored.source, 'backup');
  equal(restored.state.player.money, 0);
});

test('career: strict six-month tenure and guaranteed offer at streak 20', () => {
  const state = createInitialState('poor', { seed: 12, parentsMonths: 9 });
  findJob(state);
  state.player.career.startDate = '2026-09-01';
  state.player.career.streak = 19;
  let result = resolveCourierCareerShift(state, { planned: true, worked: true, maximum: true });
  equal(state.player.career.streak, 20);
  equal(result.promotionOffer, false);
  equal(state.player.career.pendingPromotion, false);
  state.player.career.startDate = '2026-08-31';
  state.player.career.streak = 19;
  result = resolveCourierCareerShift(state, { planned: true, worked: true, maximum: true });
  equal(result.promotionOffer, true);
  equal(state.player.career.pendingPromotion, true);
  equal(respondToPromotion(state, true).ok, true);
  equal(state.player.career.role, 'dispatcher');
  equal(state.player.career.pendingPromotion, false);
});

test('career: decline keeps courier and resets only the series', () => {
  const state = createInitialState('poor', { seed: 13, parentsMonths: 9 });
  findJob(state);
  state.player.career.pendingPromotion = true;
  state.player.career.streak = 7;
  equal(respondToPromotion(state, false).ok, true);
  equal(state.player.career.role, 'courier');
  equal(state.player.career.streak, 0);
  equal(state.player.career.pendingPromotion, false);
});

test('career: planned miss resets series, unplanned rest does not', () => {
  const state = createInitialState('poor', { seed: 14, parentsMonths: 9 });
  findJob(state);
  state.player.career.streak = 5;
  resolveCourierCareerShift(state, { planned: true, worked: false, maximum: false });
  equal(state.player.career.missedShifts, 1);
  equal(state.player.career.streak, 0);
  resolveCourierCareerShift(state, { planned: false, worked: false, maximum: false });
  equal(state.player.career.missedShifts, 1);
});

test('dispatcher: full day has salary, party revenue and fixed courier costs', () => {
  const state = createInitialState('poor', { seed: 15, parentsMonths: 9 });
  state.player.career.role = 'dispatcher';
  state.player.career.startDate = '2026-01-01';
  state.events.pending = { date: state.calendar.date, id: 'none', resolved: false };
  for (let i = 0; i < CONFIG.dispatcher.maxParties; i += 1) {
    const party = distributeParty(state);
    assert(party.ok, party.error);
  }
  const result = endDispatcherShift(state);
  assert(result.ok, result.error);
  const work = state.finance.current.work;
  equal(work.parties, 10);
  equal(work.dispatcherSalary, 8000);
  equal(work.dispatcherCosts, 3450);
  const net = 8000 + work.partyRevenue - 3450;
  equal(state.player.money, net);
  assert(net >= 6550 && net <= 9550, `Net out of draft range: ${net}`);
  equal(state.calendar.date, '2027-03-02');
});

test('dispatcher: zero parties means no pay and a planned miss', () => {
  const state = createInitialState('poor', { seed: 16, parentsMonths: 9 });
  state.player.career.role = 'dispatcher';
  state.calendar.plannedWorkDate = state.calendar.date;
  state.events.pending = { date: state.calendar.date, id: 'none', resolved: false };
  const result = endDispatcherShift(state);
  assert(result.ok, result.error);
  equal(state.player.money, 0);
  equal(state.finance.current.work.dispatcherSalary, 0);
  equal(state.finance.current.work.dispatcherCosts, 0);
  equal(state.player.career.missedShifts, 1);
  equal(state.calendar.date, '2027-03-02');
});

test('business: full production and sales cycle updates money and ledger', () => {
  const state = createInitialState('poor', { seed: 17, parentsMonths: 9 });
  state.player.money = 200000;
  assert(buyBusiness(state).ok, 'Buy business failed');
  const ingredients = buyIngredients(state, 1, 40);
  assert(ingredients.ok, ingredients.error);
  equal(ingredients.amount, 2800);
  state.events.pending = { date: state.calendar.date, id: 'none', resolved: false };
  const result = workBusinessDay(state);
  assert(result.ok, result.error);
  equal(result.business.produced, 40);
  equal(result.business.sold, 40);
  equal(result.business.revenue, 7200);
  equal(state.player.money, 54400);
  equal(state.finance.current.business.revenue, 7200);
  equal(state.finance.current.business.produced, 40);
  equal(state.calendar.date, '2027-03-02');
});

test('business: price elasticity and storage capacity are enforced', () => {
  const state = createInitialState('poor', { seed: 18, parentsMonths: 9 });
  state.player.money = 200000;
  buyBusiness(state);
  equal(calculateDemand(state, state.business.points[0]), 40);
  equal(setPrice(state, 1, 200).ok, true);
  equal(calculateDemand(state, state.business.points[0]), 37);
  equal(setPrice(state, 1, 205).ok, false);
  equal(buyIngredients(state, 1, 101).ok, false);
  equal(buyIngredients(state, 1, 100).ok, true);
  equal(state.business.points[0].ingredients, 100);
});

test('business: additional point requires an available employee', () => {
  const state = createInitialState('poor', { seed: 19, parentsMonths: 9 });
  state.player.money = 500000;
  buyBusiness(state);
  equal(addPoint(state).ok, true);
  equal(buyIngredients(state, 2, 40).ok, true);
  equal(isPointOperating(state, state.business.points[1]), false);
  equal(hireEmployee(state, 2).ok, true);
  equal(isPointOperating(state, state.business.points[1]), true);
  state.events.pending = { date: state.calendar.date, id: 'none', resolved: false };
  const result = workBusinessDay(state);
  assert(result.ok, result.error);
  const second = result.business.points.find((point) => point.id === 2);
  equal(second.operating, true);
  equal(second.sold, 40);
  equal(second.revenue, 7200);
});

test('business: monthly salary and 6 percent revenue tax reach report', () => {
  const state = createInitialState('poor', { seed: 20, parentsMonths: 9 });
  state.player.money = 200000;
  buyBusiness(state);
  hireEmployee(state, 1);
  buyIngredients(state, 1, 40);
  state.events.pending = { date: state.calendar.date, id: 'none', resolved: false };
  assert(workBusinessDay(state).ok, 'Business day failed');
  state.calendar.date = '2027-03-31';
  const closed = closeMonth(state);
  assert(closed.ok, closed.error);
  equal(closed.report.employees.salaries, 30000);
  equal(closed.report.tax.base, 7200);
  equal(closed.report.tax.amount, 432);
  equal(state.player.money, 18968);
  equal(closed.report.necessaryNext.total, 30000);
});

test('business: mid-month hiring prorates salary by calendar days', () => {
  const state = createInitialState('poor', { seed: 21, parentsMonths: 9 });
  state.player.money = 200000;
  state.calendar.date = '2027-03-16';
  buyBusiness(state);
  hireEmployee(state, 1);
  state.calendar.date = '2027-03-31';
  const closed = closeMonth(state);
  assert(closed.ok, closed.error);
  equal(closed.report.employees.days, 16);
  equal(closed.report.employees.salaries, Math.round(30000 * 16 / 31));
  equal(state.player.money, 29516);
});

test('loan: annuity payment starts next month and second active loan is blocked', () => {
  const state = createInitialState('poor', { seed: 22, parentsMonths: 9 });
  const taken = takeLoan(state, 100000, 12);
  assert(taken.ok, taken.error);
  equal(taken.payment, annuityPayment(100000, 0.03, 12));
  equal(state.player.money, 100000);
  equal(takeLoan(state, 20000, 6).ok, false);
  state.calendar.date = '2027-03-31';
  assert(closeMonth(state).ok, 'March close failed');
  equal(state.loan.paymentsMade, 0);
  state.calendar.date = '2027-04-30';
  const april = closeMonth(state);
  assert(april.ok, april.error);
  equal(state.loan.paymentsMade, 1);
  equal(april.report.loanPayments[0].interest, 3000);
  equal(state.player.money, 100000 - taken.payment);
  equal(state.loan.remainingPrincipal, 100000 - april.report.loanPayments[0].principal);
});

test('loan: early repayment closes debt and permits a new loan', () => {
  const state = createInitialState('poor', { seed: 23, parentsMonths: 9 });
  assert(takeLoan(state, 50000, 6).ok, 'Loan failed');
  const repaid = repayLoanEarly(state);
  assert(repaid.ok, repaid.error);
  equal(state.player.money, 0);
  equal(state.loan.status, 'paid');
  equal(state.loan.remainingPrincipal, 0);
  equal(takeLoan(state, 20000, 6).ok, true);
});

test('day: work and business cannot be combined', () => {
  const state = createInitialState('poor', { seed: 24, parentsMonths: 9 });
  state.player.money = 200000;
  findJob(state);
  assert(takeOrder(state).ok, 'Order failed');
  equal(buyBusiness(state).ok, false);
  equal(workBusinessDay(state).ok, false);
  equal(state.calendar.date, '2027-03-01');
});

test('expenses: manual rent cannot undercut the selected preset', () => {
  const state = createInitialState('middle', { seed: 25, middleRolls: allFalse });
  const custom = { housing: 0, food: 0, transport: 0, communication: 0, leisure: 0 };
  equal(queueExpenseSettings(state, 'comfort', custom).ok, false);
  equal(state.player.housing.nextCustom, null);
  const valid = { ...custom, housing: CONFIG.expenses.presets.comfort.housing };
  equal(queueExpenseSettings(state, 'comfort', valid).ok, true);
  equal(validateState(state).ok, true);
});

test('storage: recovery does not overwrite a good backup with corrupted primary', () => {
  const storage = new MemoryStorage();
  const state = createInitialState('poor', { seed: 26, parentsMonths: 9 });
  saveGame(state, storage);
  state.player.money = 500;
  saveGame(state, storage);
  storage.setItem(CONFIG.save.key, '{broken');
  const restored = loadGame(storage);
  equal(restored.source, 'backup');
  equal(saveGame(restored.state, storage).ok, true);
  equal(loadGame(storage).source, 'primary');
  const backupRaw = storage.getItem(CONFIG.save.backupKey);
  assert(backupRaw && !backupRaw.includes('broken'), 'Good backup was overwritten');
  equal(loadGame(storage).state.player.money, 0);
});

test('storage: future versions and invalid states are rejected without overwrite', () => {
  const storage = new MemoryStorage();
  const state = createInitialState('poor', { seed: 27, parentsMonths: 9 });
  saveGame(state, storage);
  const future = JSON.parse(exportGame(state));
  future.schemaVersion = 999;
  equal(importGame(JSON.stringify(future)).ok, false);
  const before = storage.getItem(CONFIG.save.key);
  state.day.orders = 999;
  equal(saveGame(state, storage).ok, false);
  equal(storage.getItem(CONFIG.save.key), before);
});

function makeEmployeeState(seed) {
  const state = createInitialState('poor', { seed, parentsMonths: 9 });
  state.player.money = 200000;
  assert(buyBusiness(state).ok, 'Setup business failed');
  assert(hireEmployee(state, 1).ok, 'Setup employee failed');
  return state;
}

test('review P1: business day consumes a planned work miss', () => {
  const state = createInitialState('poor', { seed: 28, parentsMonths: 9 });
  state.player.money = 200000;
  findJob(state);
  buyBusiness(state);
  state.player.career.streak = 7;
  state.calendar.plannedWorkDate = state.calendar.date;
  state.events.pending = { date: state.calendar.date, id: 'none', resolved: false };
  const result = workBusinessDay(state);
  assert(result.ok, result.error);
  equal(state.player.career.missedShifts, 1);
  equal(state.player.career.streak, 0);
  equal(state.calendar.plannedWorkDate, null);
});

test('review P2: current or future lastClosedMonth is rejected', () => {
  const state = createInitialState('poor', { seed: 29, parentsMonths: 9 });
  state.calendar.date = '2027-03-31';
  state.calendar.lastClosedMonth = '2027-03';
  equal(validateState(state).ok, false);
  state.calendar.lastClosedMonth = '2027-04';
  equal(validateState(state).ok, false);
});

test('review P3: employee salary, dates and paid periods are validated', () => {
  const mutations = [
    (employee) => { employee.monthlySalary = 'x'; },
    (employee) => { employee.terminatedDate = 'x'; },
    (employee) => { employee.sickUntil = 'x'; },
    (employee) => { employee.paidPeriods = null; },
  ];
  for (const mutate of mutations) {
    const state = makeEmployeeState(30);
    mutate(state.business.employees[0]);
    equal(validateState(state).ok, false);
  }
});

test('review P4: invalid career start date is rejected', () => {
  const state = createInitialState('poor', { seed: 31, parentsMonths: 9 });
  findJob(state);
  state.player.career.startDate = 'x';
  equal(validateState(state).ok, false);
});

test('review P5: id counters and duplicate employee ids are rejected', () => {
  const pointState = makeEmployeeState(32);
  pointState.business.nextPointId = 1;
  equal(validateState(pointState).ok, false);
  const employeeState = makeEmployeeState(33);
  employeeState.business.nextEmployeeId = 1;
  equal(validateState(employeeState).ok, false);
  const duplicateState = makeEmployeeState(34);
  hireEmployee(duplicateState, 1);
  duplicateState.business.employees[1].id = duplicateState.business.employees[0].id;
  equal(validateState(duplicateState).ok, false);
});

test('review P6: extreme loan rate is rejected', () => {
  const state = createInitialState('poor', { seed: 35, parentsMonths: 9 });
  takeLoan(state, 100000, 12);
  state.loan.monthlyRate = 1e308;
  equal(validateState(state).ok, false);
});

test('review P7: non-boolean gameOver is rejected', () => {
  const state = createInitialState('poor', { seed: 36, parentsMonths: 9 });
  state.gameOver = 'yes';
  equal(validateState(state).ok, false);
});

test('review P8: failed month is atomic and can be retried without double charges', () => {
  const state = makeEmployeeState(37);
  state.player.money = 100000;
  state.finance.current = createEmptyMonth('2027-03');
  state.calendar.date = '2027-03-31';
  state.player.housing.type = 'rented';
  state.player.housing.preset = 'balance';
  state.business.employees[0].monthlySalary = 'x';
  const snapshot = JSON.stringify(state);
  const direct = closeMonth(state);
  equal(direct.ok, false);
  equal(JSON.stringify(state), snapshot);
  const failedDay = restDay(state);
  equal(failedDay.ok, false);
  equal(JSON.stringify(state), snapshot);
  state.business.employees[0].monthlySalary = 30000;
  state.events.pending = { date: state.calendar.date, id: 'none', resolved: false };
  const retry = restDay(state);
  assert(retry.ok, retry.error);
  equal(state.calendar.date, '2027-04-01');
  equal(state.player.money, 40000);
  equal(state.finance.reports.length, 1);
  equal(state.finance.reports[0].employees.salaries, 30000);
  equal(state.finance.reports[0].life.housing, 15000);
});

test('legal hire, fire, month close and loan states pass validation', () => {
  const state = makeEmployeeState(38);
  equal(validateState(state).ok, true);
  equal(fireEmployee(state, 1).ok, true);
  equal(validateState(state).ok, true);
  state.calendar.date = '2027-03-31';
  state.events.pending = { date: state.calendar.date, id: 'none', resolved: false };
  const closedDay = restDay(state);
  assert(closedDay.ok, closedDay.error);
  equal(validateState(state).ok, true);
  const loan = takeLoan(state, 20000, 6);
  assert(loan.ok, loan.error);
  equal(validateState(state).ok, true);
});

const failed = results.filter((result) => !result.ok);
window.testResults = { total: results.length, failed: failed.length, results };
document.querySelector('#results').textContent = JSON.stringify(window.testResults, null, 2);
