import { CONFIG } from '../config.js';
import { addDays, isLastDayOfMonth, monthKey } from '../calendar.js';
import { randomInt } from '../rng.js';
import { getDailyOrderLimit, getTransportMinimum, createEmptyDay } from '../state.js';
import { addIncome, payMandatory, spendOptional } from './ledger.js';
import { resolveCourierCareerShift } from './career.js';
import { produceAndSell } from './business.js';
import { clearExpiredModifiers, ensureDailyEvent, resolveDailyEvent, updateMarketIndex } from './events.js';
import { updateHousingDeadlines } from './housing.js';
import { closeMonth } from './monthly.js';

const fail = (error) => ({ ok: false, error });

function restoreSnapshot(state, snapshot) {
  const restored = JSON.parse(snapshot);
  for (const key of Object.keys(state)) delete state[key];
  Object.assign(state, restored);
}

function runAtomic(state, callback) {
  const snapshot = JSON.stringify(state);
  try {
    const result = callback();
    if (result?.ok === false) restoreSnapshot(state, snapshot);
    return result;
  } catch (error) {
    restoreSnapshot(state, snapshot);
    return fail(`Действие отменено без изменений: ${error.message}`);
  }
}

function startAction(state, action) {
  if (state.gameOver) return fail('Игра завершена.');
  if (state.player.career.pendingPromotion) return fail('Сначала примите или отклоните предложение о повышении.');
  if (state.day.dayResolved) return fail('День уже завершён.');
  if (state.day.mainAction && state.day.mainAction !== action) return fail('В этом дне уже выбрано другое главное действие.');
  if (!state.day.mainAction) {
    state.day.mainAction = action;
    ensureDailyEvent(state);
  }
  return { ok: true };
}

export function findJob(state) {
  if (state.player.career.role !== 'unemployed') return fail('Работа уже найдена.');
  state.player.career.role = 'courier';
  state.player.career.startDate = state.calendar.date;
  state.player.career.streak = 0;
  return { ok: true };
}

export function takeOrder(state) {
  if (state.player.career.role !== 'courier') return fail('Сейчас доступна другая работа.');
  const started = startAction(state, 'work');
  if (!started.ok) return started;
  const limit = getDailyOrderLimit(state);
  if (state.day.orders >= limit) return fail(`Дневной максимум ${limit} заказов достигнут. Можно завершить смену.`);
  const roll = randomInt(state, CONFIG.courier.minRoll, CONFIG.courier.maxRoll);
  let amount = Math.max(roll, getTransportMinimum(state));
  if (state.player.inventory.thermobag) amount = Math.round(amount * (1 + CONFIG.items.thermobag.bonus));
  if (state.events.deliveryPenaltyNextShift) amount = Math.round(amount * (1 - CONFIG.events.deliveryPenalty));
  addIncome(state, 'work', amount);
  state.day.orders += 1;
  state.day.orderRevenue += amount;
  state.day.workStarted = true;
  state.finance.current.work.orders += 1;
  state.finance.current.work.orderRevenue += amount;
  state.player.stats.totalOrders += 1;
  return { ok: true, amount, orders: state.day.orders, limit };
}

function finalizeDayUnsafe(state, action) {
  if (state.gameOver) return fail('Игра завершена.');
  if (state.day.dayResolved) return fail('День уже завершён.');
  ensureDailyEvent(state);
  state.day.mainAction = action;
  state.day.dayResolved = true;
  state.pendingReport = null;
  state.lastEvent = null;
  resolveDailyEvent(state);
  updateMarketIndex(state);

  let closed = null;
  const period = monthKey(state.calendar.date);
  if (isLastDayOfMonth(state.calendar.date) && state.calendar.lastClosedMonth !== period) {
    closed = closeMonth(state);
    if (!closed.ok) return closed;
  }

  state.calendar.date = addDays(state.calendar.date, 1);
  state.player.stats.daysPlayed += 1;
  state.day = createEmptyDay();
  state.events.pending = null;
  updateHousingDeadlines(state);
  clearExpiredModifiers(state);
  return {
    ok: true,
    report: closed?.report ?? null,
    event: state.lastEvent,
    gameOver: state.gameOver,
    reason: state.gameOverReason,
  };
}

export function finalizeDay(state, action) {
  return runAtomic(state, () => finalizeDayUnsafe(state, action));
}

function endCourierShiftUnsafe(state) {
  if (state.player.career.role !== 'courier') return fail('Это не смена курьера.');
  const started = startAction(state, 'work');
  if (!started.ok) return started;
  const planned = state.calendar.plannedWorkDate === state.calendar.date;
  const worked = state.day.orders > 0;
  const maximum = state.day.orders >= getDailyOrderLimit(state);
  const careerResult = resolveCourierCareerShift(state, { planned, worked, maximum });
  if (planned) state.calendar.plannedWorkDate = null;
  state.events.deliveryPenaltyNextShift = false;
  const result = finalizeDay(state, 'work');
  return { ...result, shift: { planned, worked, maximum }, promotionOffer: careerResult.promotionOffer };
}

export function endCourierShift(state) {
  return runAtomic(state, () => endCourierShiftUnsafe(state));
}

export function distributeParty(state) {
  if (state.player.career.role !== 'dispatcher') return fail('Партии доступны только диспетчеру.');
  const started = startAction(state, 'work');
  if (!started.ok) return started;
  const rules = CONFIG.dispatcher;
  if (state.day.parties >= rules.maxParties) return fail(`Дневной максимум ${rules.maxParties} партий достигнут.`);

  if (!state.day.dispatcherCharged) {
    addIncome(state, 'work', rules.salary);
    state.finance.current.work.dispatcherSalary += rules.salary;
    const fixedCosts = rules.couriers * (rules.courierWage + rules.courierFixedCost);
    payMandatory(state, 'work', fixedCosts, { dispatcherCost: true });
    state.day.dispatcherCharged = true;
    state.day.workStarted = true;
  }

  let amount = randomInt(state, rules.minParty, rules.maxParty);
  if (state.player.inventory.dispatcherKit) amount = Math.round(amount * (1 + CONFIG.items.dispatcherKit.bonus));
  if (state.events.deliveryPenaltyNextShift) amount = Math.round(amount * (1 - CONFIG.events.deliveryPenalty));
  addIncome(state, 'work', amount);
  state.day.parties += 1;
  state.day.partyRevenue += amount;
  state.finance.current.work.parties += 1;
  state.finance.current.work.partyRevenue += amount;
  const fixedCosts = state.day.dispatcherCharged ? rules.couriers * (rules.courierWage + rules.courierFixedCost) : 0;
  const salary = state.day.dispatcherCharged ? rules.salary : 0;
  return { ok: true, amount, parties: state.day.parties, net: salary + state.day.partyRevenue - fixedCosts };
}

function endDispatcherShiftUnsafe(state) {
  if (state.player.career.role !== 'dispatcher') return fail('Это не смена диспетчера.');
  const started = startAction(state, 'work');
  if (!started.ok) return started;
  const planned = state.calendar.plannedWorkDate === state.calendar.date;
  const worked = state.day.parties > 0;
  if (planned) {
    state.calendar.plannedWorkDate = null;
    if (!worked) {
      state.player.career.missedShifts += 1;
      state.player.career.streak = 0;
    }
  }
  if (worked) state.player.career.totalShifts += 1;
  state.events.deliveryPenaltyNextShift = false;
  const result = finalizeDay(state, 'work');
  return { ...result, shift: { planned, worked } };
}

export function endDispatcherShift(state) {
  return runAtomic(state, () => endDispatcherShiftUnsafe(state));
}

function workBusinessDayUnsafe(state) {
  if (!state.business.owned) return fail('Сначала купите шаурма-ларёк.');
  const started = startAction(state, 'business');
  if (!started.ok) return started;
  const business = produceAndSell(state);
  const planned = state.calendar.plannedWorkDate === state.calendar.date;
  if (planned) {
    state.calendar.plannedWorkDate = null;
    if (state.player.career.role !== 'unemployed') {
      state.player.career.missedShifts += 1;
      state.player.career.streak = 0;
    }
  }
  const result = finalizeDay(state, 'business');
  return { ...result, business };
}

export function workBusinessDay(state) {
  return runAtomic(state, () => workBusinessDayUnsafe(state));
}

function restDayUnsafe(state) {
  if (state.player.career.pendingPromotion) return fail('Сначала примите или отклоните предложение о повышении.');
  if (state.day.mainAction) return fail('Сначала завершите начатую смену или бизнес-день.');
  const planned = state.calendar.plannedWorkDate === state.calendar.date;
  if (planned) {
    state.calendar.plannedWorkDate = null;
    if (state.player.career.role !== 'unemployed') {
      state.player.career.missedShifts += 1;
      state.player.career.streak = 0;
    }
  }
  return finalizeDay(state, 'rest');
}

export function restDay(state) {
  return runAtomic(state, () => restDayUnsafe(state));
}

export function togglePlanTomorrow(state) {
  if (state.player.career.role === 'unemployed') return fail('Сначала найдите работу.');
  if (state.day.mainAction) return fail('План на завтра меняется до начала главного действия.');
  const tomorrow = addDays(state.calendar.date, 1);
  state.calendar.plannedWorkDate = state.calendar.plannedWorkDate === tomorrow ? null : tomorrow;
  return { ok: true, planned: state.calendar.plannedWorkDate };
}

export function buyTransport(state, transportId) {
  const transport = CONFIG.transport[transportId];
  if (!transport?.purchasable) return fail('Этот транспорт недоступен для покупки.');
  if (state.day.mainAction) return fail('Транспорт меняется до начала главного действия.');
  if (state.player.ownedTransport.includes(transportId)) return fail('Транспорт уже куплен.');
  const payment = spendOptional(state, 'personal', transport.price, { capitalItem: { name: transport.name, amount: transport.price } });
  if (!payment.ok) return payment;
  state.player.ownedTransport.push(transportId);
  state.player.transport = transportId;
  return { ok: true };
}

export function selectTransport(state, transportId) {
  if (!state.player.ownedTransport.includes(transportId)) return fail('Транспорт не куплен.');
  if (state.day.mainAction) return fail('Транспорт меняется до начала главного действия.');
  state.player.transport = transportId;
  return { ok: true };
}

export function buyItem(state, itemId) {
  const item = CONFIG.items[itemId];
  if (!item) return fail('Неизвестный предмет.');
  if (state.player.inventory[itemId]) return fail('Предмет уже куплен.');
  if (itemId === 'dispatcherKit' && state.player.career.role !== 'dispatcher') return fail('Набор доступен только диспетчеру.');
  if (state.day.mainAction) return fail('Рабочие вещи покупаются до начала главного действия.');
  const payment = spendOptional(state, 'personal', item.price, { capitalItem: { name: item.name, amount: item.price } });
  if (!payment.ok) return payment;
  state.player.inventory[itemId] = true;
  return { ok: true };
}

export function sellValuable(state, valuableId) {
  const index = state.player.inventory.valuables.findIndex((item) => item.id === valuableId);
  if (index < 0) return fail('Вещь не найдена.');
  const [item] = state.player.inventory.valuables.splice(index, 1);
  addIncome(state, 'assetSale', item.value);
  return { ok: true, amount: item.value };
}
