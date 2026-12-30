import { CONFIG } from '../config.js';
import { createPoint } from '../state.js';
import { addIncome, spendOptional } from './ledger.js';

const fail = (error) => ({ ok: false, error });

function freeAction(state) {
  if (state.gameOver) return fail('Игра завершена.');
  if (state.day.mainAction || state.day.dayResolved) return fail('Управление бизнесом доступно до главного действия дня.');
  return { ok: true };
}

function findPoint(state, pointId) {
  return state.business.points.find((point) => point.id === Number(pointId));
}

function capitalDetails(name, amount) {
  return { businessCapital: true, capitalItem: { name, amount } };
}

export function currentIngredientCost(state) {
  return Math.round(CONFIG.business.baseIngredientCost * state.business.ingredientModifier);
}

export function getStorageCapacity(point) {
  return CONFIG.business.displayCapacities[point.displayLevel - 1];
}

export function getStorageUsed(point) {
  return point.ingredients + point.portions;
}

export function getPointEmployees(state, point) {
  return state.business.employees.filter((employee) => employee.active && point.employeeIds.includes(employee.id));
}

export function getAvailableEmployees(state, point) {
  const date = state.calendar.date;
  return getPointEmployees(state, point).filter((employee) => !employee.sickUntil || date > employee.sickUntil);
}

export function isPointOperating(state, point) {
  if (!state.business.owned) return false;
  if (state.business.points[0]?.id === point.id) return true;
  return getAvailableEmployees(state, point).length > 0;
}

export function getSalesCapacity(state, point) {
  const skills = getAvailableEmployees(state, point).reduce((sum, employee) => sum + employee.skill, 0);
  return CONFIG.business.salesBaseCapacity + CONFIG.business.salesCapacityPerSkill * skills;
}

export function calculateDemand(state, point) {
  const market = CONFIG.market;
  const levelMultiplier = CONFIG.business.levelDemandMultipliers[point.level - 1];
  const priceFactor = (market.basePrice / point.price) ** market.elasticity;
  return Math.max(0, Math.round(market.baseDemand * levelMultiplier * state.business.marketIndex * priceFactor));
}

export function buyBusiness(state) {
  const free = freeAction(state);
  if (!free.ok) return free;
  if (state.business.owned) return fail('Ларёк уже куплен.');
  const cost = CONFIG.business.purchaseCost;
  const payment = spendOptional(state, 'capital', cost, capitalDetails('Шаурма-ларёк', cost));
  if (!payment.ok) return payment;
  state.business.owned = true;
  state.business.points.push(createPoint(state.business.nextPointId));
  state.business.nextPointId += 1;
  return { ok: true };
}

export function addPoint(state) {
  const free = freeAction(state);
  if (!free.ok) return free;
  if (!state.business.owned) return fail('Сначала купите ларёк.');
  if (state.business.points.length >= CONFIG.business.maxPoints) return fail('Достигнут максимум точек.');
  const cost = CONFIG.business.additionalPointCost;
  const payment = spendOptional(state, 'capital', cost, capitalDetails('Дополнительная точка', cost));
  if (!payment.ok) return payment;
  state.business.points.push(createPoint(state.business.nextPointId));
  state.business.nextPointId += 1;
  return { ok: true };
}

export function upgradePoint(state, pointId, kind) {
  const free = freeAction(state);
  if (!free.ok) return free;
  const point = findPoint(state, pointId);
  if (!point) return fail('Точка не найдена.');
  const config = {
    level: { field: 'level', costs: CONFIG.business.pointUpgradeCosts, name: 'Уровень точки' },
    grill: { field: 'grillLevel', costs: CONFIG.business.grillUpgradeCosts, name: 'Гриль' },
    display: { field: 'displayLevel', costs: CONFIG.business.displayUpgradeCosts, name: 'Витрина' },
  }[kind];
  if (!config) return fail('Неизвестное улучшение.');
  const current = point[config.field];
  if (current >= 3) return fail('Уже максимальный уровень.');
  const next = current + 1;
  const cost = config.costs[next];
  const payment = spendOptional(state, 'capital', cost, capitalDetails(`${config.name} • точка ${point.id}`, cost));
  if (!payment.ok) return payment;
  point[config.field] = next;
  return { ok: true };
}

export function setPrice(state, pointId, price) {
  const free = freeAction(state);
  if (!free.ok) return free;
  const point = findPoint(state, pointId);
  if (!point) return fail('Точка не найдена.');
  const value = Number(price);
  if (!Number.isInteger(value) || value < CONFIG.business.minPrice || value > CONFIG.business.maxPrice || (value - CONFIG.business.minPrice) % CONFIG.business.priceStep !== 0) {
    return fail(`Цена должна быть от ${CONFIG.business.minPrice} до ${CONFIG.business.maxPrice} ₽ с шагом ${CONFIG.business.priceStep} ₽.`);
  }
  point.price = value;
  return { ok: true };
}

export function buyIngredients(state, pointId, quantity) {
  const free = freeAction(state);
  if (!free.ok) return free;
  const point = findPoint(state, pointId);
  if (!point) return fail('Точка не найдена.');
  const amount = Number(quantity);
  if (!Number.isInteger(amount) || amount <= 0) return fail('Количество ингредиентов должно быть положительным целым.');
  if (getStorageUsed(point) + amount > getStorageCapacity(point)) return fail(`Склад переполнен: свободно ${getStorageCapacity(point) - getStorageUsed(point)} единиц.`);
  const unitCost = currentIngredientCost(state);
  const total = unitCost * amount;
  const payment = spendOptional(state, 'business', total, { ingredient: true });
  if (!payment.ok) return payment;
  point.ingredients += amount;
  return { ok: true, amount: total, unitCost, quantity: amount };
}

export function hireEmployee(state, pointId) {
  const free = freeAction(state);
  if (!free.ok) return free;
  const point = findPoint(state, pointId);
  if (!point) return fail('Точка не найдена.');
  if (getPointEmployees(state, point).length >= CONFIG.business.maxEmployeesPerPoint) return fail('На точке уже максимум сотрудников.');
  const cost = CONFIG.business.employeeHireCost;
  const payment = spendOptional(state, 'capital', cost, capitalDetails(`Найм • точка ${point.id}`, cost));
  if (!payment.ok) return payment;
  const id = state.business.nextEmployeeId;
  const baseName = CONFIG.business.employeeNames[(id - 1) % CONFIG.business.employeeNames.length];
  const employee = {
    id,
    name: id > CONFIG.business.employeeNames.length ? `${baseName} ${id}` : baseName,
    pointId: point.id,
    skill: 1,
    monthlySalary: CONFIG.business.employeeSalary,
    hiredDate: state.calendar.date,
    terminatedDate: null,
    sickUntil: null,
    active: true,
    paidPeriods: [],
  };
  state.business.nextEmployeeId += 1;
  state.business.employees.push(employee);
  point.employeeIds.push(id);
  return { ok: true, employee };
}

export function fireEmployee(state, employeeId) {
  const free = freeAction(state);
  if (!free.ok) return free;
  const employee = state.business.employees.find((item) => item.id === Number(employeeId) && item.active);
  if (!employee) return fail('Активный сотрудник не найден.');
  employee.active = false;
  employee.terminatedDate = state.calendar.date;
  const point = findPoint(state, employee.pointId);
  if (point) point.employeeIds = point.employeeIds.filter((id) => id !== employee.id);
  return { ok: true };
}

export function upgradeEmployeeSkill(state, employeeId) {
  const free = freeAction(state);
  if (!free.ok) return free;
  const employee = state.business.employees.find((item) => item.id === Number(employeeId) && item.active);
  if (!employee) return fail('Активный сотрудник не найден.');
  if (employee.skill >= CONFIG.business.maxSkill) return fail('Навык уже максимальный.');
  const cost = CONFIG.business.skillCostMultiplier * employee.skill;
  const payment = spendOptional(state, 'capital', cost, capitalDetails(`Навык • ${employee.name}`, cost));
  if (!payment.ok) return payment;
  employee.skill += 1;
  return { ok: true };
}

export function produceAndSell(state) {
  const totals = { produced: 0, sold: 0, revenue: 0, points: [] };
  for (const point of state.business.points) {
    const monthPoint = state.finance.current.business.points[point.id] ??= { produced: 0, sold: 0, revenue: 0, demand: 0, capacity: 0, operating: false };
    if (!isPointOperating(state, point)) {
      monthPoint.operating = false;
      totals.points.push({ id: point.id, operating: false, produced: 0, sold: 0, revenue: 0 });
      continue;
    }
    const produced = Math.min(point.ingredients, CONFIG.business.grillCapacities[point.grillLevel - 1]);
    point.ingredients -= produced;
    point.portions += produced;
    const demand = calculateDemand(state, point);
    const capacity = getSalesCapacity(state, point);
    const sold = Math.min(demand, point.portions, capacity);
    point.portions -= sold;
    const revenue = sold * point.price;
    if (revenue > 0) addIncome(state, 'business', revenue);

    state.day.businessProduced += produced;
    state.day.businessSold += sold;
    state.day.businessRevenue += revenue;
    state.finance.current.business.produced += produced;
    state.finance.current.business.sold += sold;
    state.finance.current.business.revenue += revenue;
    state.business.totalRevenue = (state.business.totalRevenue ?? 0) + revenue;
    monthPoint.operating = true;
    monthPoint.produced += produced;
    monthPoint.sold += sold;
    monthPoint.revenue += revenue;
    monthPoint.demand += demand;
    monthPoint.capacity = capacity;
    totals.produced += produced;
    totals.sold += sold;
    totals.revenue += revenue;
    totals.points.push({ id: point.id, operating: true, produced, sold, revenue, demand, capacity });
  }
  return totals;
}
