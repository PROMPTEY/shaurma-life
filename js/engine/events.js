import { CONFIG } from '../config.js';
import { addDays, diffDays } from '../calendar.js';
import { chance, pick, randomInt, randomFloat } from '../rng.js';
import { addIncome, clone, payMandatory } from './ledger.js';

const TITLES = {
  ingredient_up: 'Цены на ингредиенты выросли',
  ingredient_down: 'Цены на ингредиенты упали',
  delivery_delay: 'Задержка доставки',
  complaint: 'Жалоба клиента',
  employee_sick: 'Сотрудник заболел',
  employee_quits: 'Сотрудник уволился',
  breakdown: 'Бытовая поломка',
  bonus: 'Неожиданный доход',
};

function activeEmployees(state) {
  return state.business.employees.filter((employee) => employee.active);
}

function eligibleEvents(state) {
  const date = state.calendar.date;
  const employed = ['courier', 'dispatcher'].includes(state.player.career.role);
  const employees = activeEmployees(state);
  const candidates = [
    { id: 'ingredient_up', negative: true, eligible: state.business.owned },
    { id: 'ingredient_down', negative: false, eligible: state.business.owned },
    { id: 'delivery_delay', negative: true, eligible: employed },
    { id: 'complaint', negative: true, eligible: state.business.owned && ((state.business.totalRevenue ?? 0) > 0 || state.finance.current.business.revenue > 0) },
    { id: 'employee_sick', negative: true, eligible: employees.length > 0, employees },
    { id: 'employee_quits', negative: true, eligible: employees.some((employee) => diffDays(employee.hiredDate, date) >= 7), employees: employees.filter((employee) => diffDays(employee.hiredDate, date) >= 7) },
    { id: 'breakdown', negative: true, eligible: ['rented', 'own'].includes(state.player.housing.type) },
    { id: 'bonus', negative: false, eligible: true },
  ];
  return candidates.filter((candidate) => {
    if (!candidate.eligible) return false;
    if (!candidate.negative) return true;
    const last = state.events.lastNegativeAt[candidate.id];
    return !last || diffDays(last, date) >= CONFIG.events.negativeCooldownDays;
  });
}

export function ensureDailyEvent(state) {
  const date = state.calendar.date;
  if (state.events.pending?.date === date) return state.events.pending;
  state.events.pending = { date, id: 'none', resolved: false };
  if (!chance(state, CONFIG.events.dailyChance)) return state.events.pending;
  const candidates = eligibleEvents(state);
  if (candidates.length === 0) return state.events.pending;
  const selected = pick(state, candidates);
  const pending = { date, id: selected.id, negative: selected.negative, resolved: false };
  if (selected.id === 'complaint') pending.amount = randomInt(state, CONFIG.events.complaintMin, CONFIG.events.complaintMax);
  if (selected.id === 'breakdown') pending.amount = randomInt(state, CONFIG.events.breakdownMin, CONFIG.events.breakdownMax);
  if (selected.id === 'bonus') pending.amount = randomInt(state, CONFIG.events.bonusMin, CONFIG.events.bonusMax);
  if (selected.employees?.length) pending.employeeId = pick(state, selected.employees).id;
  state.events.pending = pending;
  return pending;
}

export function resolveDailyEvent(state) {
  const pending = ensureDailyEvent(state);
  if (pending.resolved) return state.lastEvent;
  pending.resolved = true;
  state.lastEvent = null;
  if (pending.id === 'none') return null;

  let effect = '';
  let amount = 0;
  const date = state.calendar.date;
  switch (pending.id) {
    case 'ingredient_up':
    case 'ingredient_down': {
      const direction = pending.id === 'ingredient_up' ? 1 : -1;
      state.business.ingredientModifier = 1 + direction * CONFIG.events.ingredientModifier;
      state.business.ingredientModifierUntil = addDays(date, CONFIG.events.ingredientDurationDays);
      effect = `Закупка ${direction > 0 ? '+' : '−'}${CONFIG.events.ingredientModifier * 100}% на ${CONFIG.events.ingredientDurationDays} дней`;
      break;
    }
    case 'delivery_delay':
      state.events.deliveryPenaltyNextShift = true;
      effect = `Следующая смена: выплаты −${CONFIG.events.deliveryPenalty * 100}%`;
      break;
    case 'complaint':
    case 'breakdown':
      amount = pending.amount;
      payMandatory(state, 'events', amount);
      effect = `Обязательный расход ${amount} ₽`;
      break;
    case 'bonus':
      amount = pending.amount;
      addIncome(state, 'events', amount);
      effect = `Поступление ${amount} ₽`;
      break;
    case 'employee_sick': {
      const employee = state.business.employees.find((item) => item.id === pending.employeeId);
      if (employee) {
        employee.sickUntil = addDays(date, 1);
        effect = `${employee.name} недоступен следующий бизнес-день`;
      }
      break;
    }
    case 'employee_quits': {
      const employee = state.business.employees.find((item) => item.id === pending.employeeId);
      if (employee) {
        employee.active = false;
        employee.terminatedDate = date;
        for (const point of state.business.points) {
          point.employeeIds = point.employeeIds.filter((id) => id !== employee.id);
        }
        effect = `${employee.name} уволился`;
      }
      break;
    }
    default:
      break;
  }

  const logEntry = { id: pending.id, date, title: TITLES[pending.id], effect, amount, negative: Boolean(pending.negative) };
  state.finance.current.events.push(clone(logEntry));
  state.events.log.unshift(clone(logEntry));
  state.events.log = state.events.log.slice(0, CONFIG.events.logLimit);
  if (pending.negative) state.events.lastNegativeAt[pending.id] = date;
  state.lastEvent = logEntry;
  return logEntry;
}

export function clearExpiredModifiers(state) {
  const business = state.business;
  if (business.ingredientModifierUntil && state.calendar.date > business.ingredientModifierUntil) {
    business.ingredientModifier = 1;
    business.ingredientModifierUntil = null;
  }
}

export function updateMarketIndex(state) {
  if (!state.business.owned) return;
  const market = CONFIG.market;
  const current = state.business.marketIndex;
  const next = (1 - market.reversion) * current + market.reversion * market.targetIndex + randomFloat(state, -market.randomStep, market.randomStep);
  state.business.marketIndex = Math.round(Math.min(market.maxIndex, Math.max(market.minIndex, next)) * 1000) / 1000;
}
