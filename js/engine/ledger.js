export function createEmptyMonth(period) {
  return {
    period,
    income: { work: 0, business: 0, personal: 0, events: 0, loan: 0, assetSale: 0 },
    expenses: { work: 0, life: 0, business: 0, employees: 0, loan: 0, tax: 0, events: 0, capital: 0, personal: 0 },
    life: { housing: 0, food: 0, transport: 0, communication: 0, leisure: 0 },
    work: { orders: 0, orderRevenue: 0, parties: 0, partyRevenue: 0, dispatcherSalary: 0, dispatcherCosts: 0 },
    business: { revenue: 0, ingredients: 0, capital: 0, produced: 0, sold: 0, points: {} },
    employees: { salaries: 0, days: 0 },
    events: [],
    loanPayments: [],
    tax: { base: 0, amount: 0 },
    capital: [],
  };
}

export function totalIncome(month) {
  return Object.values(month.income).reduce((sum, value) => sum + value, 0);
}

export function totalExpenses(month) {
  return Object.values(month.expenses).reduce((sum, value) => sum + value, 0);
}

export function addIncome(state, category, amount) {
  const value = Math.round(amount);
  if (!Number.isFinite(value) || value < 0) throw new Error('Некорректный доход');
  if (!(category in state.finance.current.income)) throw new Error(`Неизвестная категория дохода: ${category}`);
  state.player.money += value;
  state.finance.current.income[category] += value;
  if (!['loan', 'assetSale'].includes(category)) {
    state.player.stats.totalEarned += value;
  }
  return value;
}

function recordExpense(state, category, amount, details) {
  const month = state.finance.current;
  month.expenses[category] += amount;
  if (details.lifeCategory) month.life[details.lifeCategory] += amount;
  if (details.dispatcherCost) month.work.dispatcherCosts += amount;
  if (details.ingredient) month.business.ingredients += amount;
  if (details.businessCapital) month.business.capital += amount;
  if (details.employeeSalary) {
    month.employees.salaries += amount;
    month.employees.days += details.days ?? 0;
  }
  if (details.loanPayment) month.loanPayments.push(details.loanPayment);
  if (details.tax) {
    month.tax.base = details.tax.base;
    month.tax.amount += amount;
  }
  if (details.capitalItem) month.capital.push(details.capitalItem);
}

export function spendOptional(state, category, amount, details = {}) {
  const value = Math.round(amount);
  if (!Number.isFinite(value) || value < 0) return { ok: false, error: 'Некорректная сумма покупки.' };
  if (!(category in state.finance.current.expenses)) return { ok: false, error: 'Неизвестная категория расхода.' };
  if (state.player.money < value) return { ok: false, error: 'Недостаточно денег. Отрицательный баланс разрешён только для обязательных платежей.' };
  state.player.money -= value;
  recordExpense(state, category, value, details);
  return { ok: true, amount: value };
}

export function payMandatory(state, category, amount, details = {}) {
  const value = Math.round(amount);
  if (!Number.isFinite(value) || value < 0) throw new Error('Некорректный обязательный платёж');
  if (!(category in state.finance.current.expenses)) throw new Error(`Неизвестная категория расхода: ${category}`);
  state.player.money -= value;
  recordExpense(state, category, value, details);
  return value;
}

export function clone(value) {
  return JSON.parse(JSON.stringify(value));
}
