import { CONFIG } from './config.js';
import { addMonths, isValidISO, monthKey } from './calendar.js';
import { chance, freshSeed, normalizeSeed, randomInt } from './rng.js';
import { createEmptyMonth } from './engine/ledger.js';

export function createPoint(id = 1) {
  return {
    id,
    level: 1,
    grillLevel: 1,
    displayLevel: 1,
    ingredients: 0,
    portions: 0,
    price: CONFIG.market.basePrice,
    employeeIds: [],
  };
}

export function createEmptyDay() {
  return {
    mainAction: null,
    dayResolved: false,
    orders: 0,
    orderRevenue: 0,
    parties: 0,
    partyRevenue: 0,
    workStarted: false,
    dispatcherCharged: false,
    businessRevenue: 0,
    businessProduced: 0,
    businessSold: 0,
  };
}

function baseState(playerClass, options) {
  const startDate = options.startDate ?? CONFIG.calendar.startDate;
  if (!isValidISO(startDate)) throw new Error('Некорректная стартовая дата');
  return {
    rngState: normalizeSeed(options.seed ?? freshSeed()),
    revision: 0,
    player: {
      class: playerClass,
      money: 0,
      housing: {
        type: 'rented', preset: 'balance', custom: null,
        nextPreset: null, nextCustom: null,
        prepaidHousingMonth: null, parentsDeadline: null,
        homelessSince: null, frostDeadline: null, deficitMonths: 0,
      },
      career: {
        role: 'unemployed', startDate: null, streak: 0,
        totalShifts: 0, missedShifts: 0, pendingPromotion: false,
      },
      transport: 'foot',
      ownedTransport: ['foot'],
      inventory: { thermobag: false, dispatcherKit: false, valuables: [] },
      stats: { totalEarned: 0, totalOrders: 0, daysPlayed: 0 },
    },
    calendar: { date: startDate, plannedWorkDate: null, lastClosedMonth: null },
    day: createEmptyDay(),
    business: {
      owned: false, points: [], employees: [], marketIndex: 1, totalRevenue: 0,
      ingredientModifier: 1, ingredientModifierUntil: null,
      nextPointId: 1, nextEmployeeId: 1,
    },
    loan: null,
    finance: { current: createEmptyMonth(monthKey(startDate)), reports: [] },
    events: { pending: null, lastNegativeAt: {}, log: [], deliveryPenaltyNextShift: false },
    settings: { reportMode: 'minimal' },
    onboarding: { step: 0, completed: false, seen: [] },
    gameOver: false,
    gameOverReason: null,
    pendingReport: null,
    lastEvent: null,
  };
}

export function createInitialState(playerClass, options = {}) {
  if (!['poor', 'middle'].includes(playerClass)) throw new Error('Неизвестный стартовый класс');
  const state = baseState(playerClass, options);
  const start = state.calendar.date;

  if (playerClass === 'poor') {
    const months = options.parentsMonths ?? randomInt(state, CONFIG.classes.poor.parentsMinMonths, CONFIG.classes.poor.parentsMaxMonths);
    if (!Number.isInteger(months) || months < 1) throw new Error('Некорректный срок проживания у родителей');
    state.player.housing.type = 'parents';
    state.player.housing.parentsDeadline = addMonths(start, months);
    state.player.parentsMonths = months;
    return state;
  }

  const rolls = options.middleRolls ?? {};
  const moneyRoll = rolls.money ?? chance(state, CONFIG.classes.middle.moneyChance);
  const apartmentRoll = rolls.apartment ?? chance(state, CONFIG.classes.middle.apartmentChance);
  const carRoll = rolls.car ?? chance(state, CONFIG.classes.middle.carChance);
  const businessRoll = rolls.business ?? chance(state, CONFIG.classes.middle.businessChance);
  const valuablesRoll = rolls.valuables ?? chance(state, CONFIG.classes.middle.valuablesChance);

  if (moneyRoll) {
    state.player.money = options.moneyAmount ?? randomInt(state, CONFIG.classes.middle.moneyMin, CONFIG.classes.middle.moneyMax);
  }
  if (apartmentRoll) {
    state.player.housing.type = 'own';
    state.player.housing.preset = 'comfort';
  }
  if (carRoll) {
    state.player.transport = 'car';
    state.player.ownedTransport.push('car');
  }
  if (businessRoll) {
    state.business.owned = true;
    state.business.points.push(createPoint(state.business.nextPointId));
    state.business.nextPointId += 1;
  }
  if (valuablesRoll) {
    const value = options.valuableValue ?? randomInt(state, CONFIG.classes.middle.valuableMin, CONFIG.classes.middle.valuableMax);
    state.player.inventory.valuables.push({ id: 'valuable-1', name: 'Дорогая вещь', value });
  }
  state.player.startingAssets = { money: moneyRoll, apartment: apartmentRoll, car: carRoll, business: businessRoll, valuables: valuablesRoll };
  return state;
}

export function getExpenseAmounts(state, next = false) {
  const housing = state.player.housing;
  const empty = Object.fromEntries(CONFIG.expenses.categories.map((key) => [key, 0]));
  if (housing.type === 'parents' || housing.type === 'homeless') return empty;
  const presetKey = next ? (housing.nextPreset ?? housing.preset) : housing.preset;
  const preset = CONFIG.expenses.presets[presetKey];
  if (!preset) throw new Error('Неизвестный пресет расходов');
  const custom = next ? (housing.nextPreset ? housing.nextCustom : housing.custom) : housing.custom;
  const amounts = Object.fromEntries(CONFIG.expenses.categories.map((key) => [key, custom?.[key] ?? preset[key]]));
  if (housing.type === 'own') amounts.housing = CONFIG.expenses.ownHousingCost;
  return amounts;
}

export function getDailyOrderLimit(state) {
  const housing = state.player.housing;
  if (housing.type === 'homeless') return CONFIG.courier.limits.homeless;
  if (housing.type === 'parents') return CONFIG.courier.limits.base;
  return CONFIG.expenses.presets[housing.preset]?.limit ?? CONFIG.courier.limits.base;
}

export function getTransportMinimum(state) {
  return CONFIG.transport[state.player.transport]?.minOrder ?? CONFIG.transport.foot.minOrder;
}

function monthShapeError(month) {
  if (!month || typeof month !== 'object' || !/^\d{4}-\d{2}$/.test(month.period ?? '')) return 'Некорректный период ledger.';
  const template = createEmptyMonth(month.period);
  for (const section of ['income', 'expenses', 'life', 'work', 'employees', 'tax']) {
    if (!month[section] || typeof month[section] !== 'object') return `Отсутствует раздел ledger ${section}.`;
    for (const key of Object.keys(template[section])) {
      if (!Number.isFinite(month[section][key])) return `Некорректное поле ${section}.${key}.`;
    }
  }
  if (!month.business || typeof month.business !== 'object') return 'Отсутствует раздел бизнес-ledger.';
  for (const key of ['revenue', 'ingredients', 'capital', 'produced', 'sold']) {
    if (!Number.isFinite(month.business[key])) return `Некорректное поле business.${key}.`;
  }
  if (!month.business.points || typeof month.business.points !== 'object' || Array.isArray(month.business.points)) return 'Некорректная разбивка по точкам.';
  for (const key of ['events', 'loanPayments', 'capital']) {
    if (!Array.isArray(month[key])) return `Некорректный массив ${key}.`;
  }
  return null;
}

export function validateState(state) {
  const fail = (error) => ({ ok: false, error });
  if (!state || typeof state !== 'object') return fail('Состояние отсутствует.');
  if (!['poor', 'middle'].includes(state.player?.class)) return fail('Неизвестный класс игрока.');
  if (!Number.isInteger(state.player.money)) return fail('Некорректный баланс.');
  const inventory = state.player.inventory;
  if (!inventory || typeof inventory.thermobag !== 'boolean' || typeof inventory.dispatcherKit !== 'boolean' || !Array.isArray(inventory.valuables)) return fail('Некорректный инвентарь игрока.');
  for (const item of inventory.valuables) {
    if (!item || typeof item.id !== 'string' || typeof item.name !== 'string' || !Number.isInteger(item.value) || item.value < 0) return fail('Некорректная личная вещь.');
  }
  const stats = state.player.stats;
  if (!stats || !['totalEarned', 'totalOrders', 'daysPlayed'].every((key) => Number.isInteger(stats[key]) && stats[key] >= 0)) return fail('Некорректная статистика.');
  if (!isValidISO(state.calendar?.date)) return fail('Некорректная игровая дата.');
  const lastClosedMonth = state.calendar.lastClosedMonth;
  if (lastClosedMonth !== null && (!/^\d{4}-\d{2}$/.test(lastClosedMonth ?? '') || lastClosedMonth >= monthKey(state.calendar.date))) return fail('Некорректный последний закрытый месяц.');
  if (!Number.isInteger(state.rngState) || state.rngState < 0) return fail('Некорректное состояние RNG.');
  if (typeof state.gameOver !== 'boolean') return fail('Некорректный статус окончания игры.');
  if (state.gameOver && (typeof state.gameOverReason !== 'string' || !state.gameOverReason)) return fail('Нет причины окончания игры.');
  const career = state.player.career;
  if (!['unemployed', 'courier', 'dispatcher'].includes(career?.role)) return fail('Неизвестная карьера.');
  for (const field of ['streak', 'totalShifts', 'missedShifts']) {
    if (!Number.isInteger(career[field]) || career[field] < 0) return fail('Некорректная карьера.');
  }
  if (typeof career.pendingPromotion !== 'boolean') return fail('Некорректный статус повышения.');
  if (career.startDate !== null && !isValidISO(career.startDate)) return fail('Некорректная дата найма.');
  if (career.role !== 'unemployed' && !career.startDate) return fail('У работника нет даты найма.');
  if (career.dispatcherSince !== undefined && career.dispatcherSince !== null && !isValidISO(career.dispatcherSince)) return fail('Некорректная дата должности диспетчера.');
  if (!CONFIG.transport[state.player.transport] || !Array.isArray(state.player.ownedTransport) || !state.player.ownedTransport.includes(state.player.transport)) return fail('Неизвестный транспорт.');

  const housing = state.player.housing;
  if (!['parents', 'rented', 'own', 'homeless'].includes(housing?.type)) return fail('Неизвестное жильё.');
  if (!CONFIG.expenses.presets[housing.preset]) return fail('Неизвестный пресет расходов.');
  for (const [custom, presetKey] of [[housing.custom, housing.preset], [housing.nextCustom, housing.nextPreset ?? housing.preset]]) {
    if (!custom) continue;
    for (const category of CONFIG.expenses.categories) {
      if (!Number.isInteger(custom[category]) || custom[category] < 0 || custom[category] > 1000000) return fail('Некорректные ручные расходы.');
    }
    if (housing.type === 'rented' && custom.housing < CONFIG.expenses.presets[presetKey].housing) return fail('Аренда ниже draft-минимума пресета.');
  }

  const events = state.events;
  if (!events || !Array.isArray(events.log) || events.log.length > CONFIG.events.logLimit || !events.lastNegativeAt || typeof events.lastNegativeAt !== 'object' || typeof events.deliveryPenaltyNextShift !== 'boolean') return fail('Некорректное состояние событий.');
  if (events.pending !== null && (!events.pending || !isValidISO(events.pending.date) || typeof events.pending.id !== 'string' || typeof events.pending.resolved !== 'boolean')) return fail('Некорректное отложенное событие.');
  const onboarding = state.onboarding;
  if (!onboarding || !Number.isInteger(onboarding.step) || onboarding.step < 0 || typeof onboarding.completed !== 'boolean' || !Array.isArray(onboarding.seen)) return fail('Некорректный онбординг.');

  const day = state.day;
  if (!day || !Number.isInteger(day.orders) || day.orders < 0 || day.orders > getDailyOrderLimit(state)) return fail('Некорректный дневной счётчик заказов.');
  if (!Number.isInteger(day.parties) || day.parties < 0 || day.parties > CONFIG.dispatcher.maxParties) return fail('Некорректный счётчик партий.');
  if (![null, 'work', 'business', 'rest'].includes(day.mainAction) || typeof day.dayResolved !== 'boolean') return fail('Некорректное состояние дня.');
  if (state.calendar.plannedWorkDate !== null && (!isValidISO(state.calendar.plannedWorkDate) || state.calendar.plannedWorkDate < state.calendar.date)) return fail('Некорректный или просроченный план работы.');

  const business = state.business;
  if (!business || typeof business.owned !== 'boolean' || !Array.isArray(business.points) || business.points.length > CONFIG.business.maxPoints) return fail('Некорректный бизнес.');
  if (business.owned && business.points.length === 0) return fail('У бизнеса нет точки.');
  if (!business.owned && business.points.length > 0) return fail('Точки есть без владельца бизнеса.');
  if (!Number.isFinite(business.marketIndex) || business.marketIndex < CONFIG.market.minIndex || business.marketIndex > CONFIG.market.maxIndex) return fail('Некорректный индекс рынка.');
  if (!Number.isFinite(business.ingredientModifier) || business.ingredientModifier <= 0 || !Number.isInteger(business.nextPointId) || business.nextPointId < 1 || !Number.isInteger(business.nextEmployeeId) || business.nextEmployeeId < 1) return fail('Некорректные параметры бизнеса.');
  if (business.ingredientModifierUntil !== null && !isValidISO(business.ingredientModifierUntil)) return fail('Некорректный срок рыночного события.');
  if (!Array.isArray(business.employees) || business.employees.length > 200 || business.employees.filter((employee) => employee.active).length > CONFIG.business.maxPoints * CONFIG.business.maxEmployeesPerPoint) return fail('Некорректный список сотрудников.');
  const pointIds = new Set();
  for (const point of business.points) {
    if (!Number.isInteger(point.id) || point.id < 1) return fail('Некорректный id точки.');
    if (pointIds.has(point.id)) return fail('Дубль точки.');
    pointIds.add(point.id);
    if (![1, 2, 3].includes(point.level) || ![1, 2, 3].includes(point.grillLevel) || ![1, 2, 3].includes(point.displayLevel)) return fail('Некорректный уровень точки.');
    if (!Number.isInteger(point.ingredients) || !Number.isInteger(point.portions) || point.ingredients < 0 || point.portions < 0) return fail('Некорректный инвентарь.');
    if (point.ingredients + point.portions > CONFIG.business.displayCapacities[point.displayLevel - 1]) return fail('Инвентарь превышает склад.');
    if (!Number.isInteger(point.price) || point.price < CONFIG.business.minPrice || point.price > CONFIG.business.maxPrice || (point.price - CONFIG.business.minPrice) % CONFIG.business.priceStep !== 0) return fail('Некорректная цена.');
    if (!Array.isArray(point.employeeIds)) return fail('Некорректный список сотрудников точки.');
    const assigned = business.employees.filter((employee) => employee.active && point.employeeIds.includes(employee.id));
    if (assigned.length > CONFIG.business.maxEmployeesPerPoint) return fail('Слишком много сотрудников на точке.');
  }
  const maxPointId = Math.max(0, ...pointIds);
  if (business.nextPointId <= maxPointId) return fail('Счётчик точек вызывает коллизию id.');
  const employeeIds = new Set();
  for (const employee of business.employees) {
    if (!Number.isInteger(employee.id) || employee.id < 1 || employeeIds.has(employee.id)) return fail('Некорректный или дублированный id сотрудника.');
    employeeIds.add(employee.id);
    if (!pointIds.has(employee.pointId) || !isValidISO(employee.hiredDate)) return fail('Некорректный сотрудник.');
    if (!Number.isInteger(employee.skill) || employee.skill < 1 || employee.skill > CONFIG.business.maxSkill) return fail('Некорректный навык.');
    if (typeof employee.active !== 'boolean') return fail('Некорректный статус сотрудника.');
    if (!Number.isInteger(employee.monthlySalary) || employee.monthlySalary < 0) return fail('Некорректная зарплата сотрудника.');
    if (employee.terminatedDate !== null && (!isValidISO(employee.terminatedDate) || employee.terminatedDate < employee.hiredDate)) return fail('Некорректная дата увольнения.');
    if (employee.sickUntil !== null && !isValidISO(employee.sickUntil)) return fail('Некорректный больничный.');
    if (!Array.isArray(employee.paidPeriods) || employee.paidPeriods.some((period) => !/^\d{4}-\d{2}$/.test(period)) || new Set(employee.paidPeriods).size !== employee.paidPeriods.length) return fail('Некорректные оплаченные периоды.');
    if (employee.active) {
      const point = business.points.find((item) => item.id === employee.pointId);
      if (!point?.employeeIds.includes(employee.id)) return fail('Активный сотрудник не закреплён за точкой.');
    }
  }
  const maxEmployeeId = Math.max(0, ...employeeIds);
  if (business.nextEmployeeId <= maxEmployeeId) return fail('Счётчик сотрудников вызывает коллизию id.');
  for (const point of business.points) {
    if (new Set(point.employeeIds).size !== point.employeeIds.length || point.employeeIds.some((id) => !employeeIds.has(id))) return fail('Некорректные ссылки сотрудников точки.');
  }

  const loan = state.loan;
  if (loan) {
    if (!['active', 'paid'].includes(loan.status) || !Number.isInteger(loan.principal) || loan.principal < CONFIG.loan.minPrincipal || loan.principal > CONFIG.loan.maxPrincipal || (loan.principal - CONFIG.loan.minPrincipal) % CONFIG.loan.step !== 0 || !Number.isInteger(loan.remainingPrincipal) || loan.remainingPrincipal < 0 || loan.remainingPrincipal > loan.principal) return fail('Некорректный кредит.');
    if (!Number.isInteger(loan.paymentsMade) || loan.paymentsMade < 0 || !CONFIG.loan.terms.includes(loan.termMonths) || loan.paymentsMade > loan.termMonths || !Number.isInteger(loan.payment) || loan.payment <= 0 || !Number.isFinite(loan.monthlyRate) || loan.monthlyRate < 0 || loan.monthlyRate > 1 || !Array.isArray(loan.payments)) return fail('Некорректный график кредита.');
    if (loan.status === 'active' && !/^\d{4}-\d{2}$/.test(loan.nextPaymentPeriod ?? '')) return fail('Некорректная дата платежа.');
  }
  if (!state.finance?.current || state.finance.current.period !== monthKey(state.calendar.date)) return fail('Период ledger не совпадает с датой.');
  const currentError = monthShapeError(state.finance.current);
  if (currentError) return fail(currentError);
  if (!['minimal', 'detailed'].includes(state.settings?.reportMode)) return fail('Неизвестный режим отчёта.');
  if (!Array.isArray(state.finance.reports) || state.finance.reports.length > CONFIG.reports.historyLimit) return fail('Некорректная история отчётов.');
  for (const report of state.finance.reports) {
    const reportError = monthShapeError(report);
    if (reportError) return fail(`История: ${reportError}`);
    if (!report.totals || !['income', 'expenses', 'net'].every((key) => Number.isFinite(report.totals[key])) || !Number.isFinite(report.balance)) return fail('Некорректные итоги отчёта.');
    if (!report.necessaryNext || !['life', 'salaries', 'loan', 'total'].every((key) => Number.isFinite(report.necessaryNext[key]))) return fail('Некорректная необходимая сумма.');
  }
  if (state.pendingReport) {
    const pendingError = monthShapeError(state.pendingReport);
    if (pendingError || !state.pendingReport.totals || !Number.isFinite(state.pendingReport.balance)) return fail('Некорректный отложенный отчёт.');
  }
  return { ok: true };
}
