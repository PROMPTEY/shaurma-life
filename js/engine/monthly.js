import { CONFIG } from '../config.js';
import { addMonths, monthKey, overlapDays, periodEnd, periodStart } from '../calendar.js';
import { getExpenseAmounts } from '../state.js';
import { clone, createEmptyMonth, payMandatory, totalExpenses, totalIncome } from './ledger.js';
import { applyQueuedExpenseSettings, chargeLivingExpenses, updateDeficitAndHousing } from './housing.js';

export function annuityPayment(principal, monthlyRate, months) {
  if (monthlyRate === 0) return Math.round(principal / months);
  return Math.round(principal * monthlyRate / (1 - (1 + monthlyRate) ** (-months)));
}

function chargeEmployeeSalaries(state, period) {
  const start = periodStart(period);
  const end = periodEnd(period);
  const totalDays = overlapDays(start, end, start, end);
  for (const employee of state.business.employees) {
    employee.paidPeriods ??= [];
    if (employee.paidPeriods.includes(period)) continue;
    const hired = employee.hiredDate;
    const terminated = employee.terminatedDate ?? end;
    const days = overlapDays(hired, terminated, start, end);
    if (days <= 0) continue;
    const salary = Math.round(employee.monthlySalary * days / totalDays);
    payMandatory(state, 'employees', salary, { employeeSalary: true, days });
    employee.paidPeriods.push(period);
  }
}

function chargeLoan(state, period) {
  const loan = state.loan;
  if (!loan || loan.status !== 'active' || loan.nextPaymentPeriod !== period) return;
  const interest = Math.round(loan.remainingPrincipal * loan.monthlyRate);
  const isFinal = loan.paymentsMade + 1 >= loan.termMonths || loan.remainingPrincipal + interest <= loan.payment;
  const payment = isFinal ? loan.remainingPrincipal + interest : loan.payment;
  const principalPart = payment - interest;
  const record = {
    period, payment, interest, principal: principalPart,
    remainingAfter: Math.max(0, loan.remainingPrincipal - principalPart),
  };
  payMandatory(state, 'loan', payment, { loanPayment: record });
  loan.payments ??= [];
  loan.payments.push({ ...record });
  loan.remainingPrincipal = Math.max(0, loan.remainingPrincipal - principalPart);
  loan.paymentsMade += 1;
  loan.nextPaymentPeriod = monthKey(addMonths(periodStart(period), 1));
  if (loan.remainingPrincipal === 0 || loan.paymentsMade >= loan.termMonths) {
    loan.status = 'paid';
    loan.paidAt = state.calendar.date;
    loan.remainingPrincipal = 0;
  }
}

function chargeTax(state) {
  const base = state.finance.current.business.revenue;
  const amount = Math.round(Math.max(0, base) * CONFIG.tax.businessRevenueRate);
  if (amount > 0) payMandatory(state, 'tax', amount, { tax: { base } });
}

export function calculateNecessaryNext(state, nextPeriod) {
  const amounts = getExpenseAmounts(state, true);
  const life = Object.values(amounts).reduce((sum, value) => sum + value, 0);
  const salaries = state.business.employees
    .filter((employee) => employee.active)
    .reduce((sum, employee) => sum + employee.monthlySalary, 0);
  let loanPayment = 0;
  const loan = state.loan;
  if (loan?.status === 'active' && loan.nextPaymentPeriod === nextPeriod) {
    const interest = Math.round(loan.remainingPrincipal * loan.monthlyRate);
    const isFinal = loan.paymentsMade + 1 >= loan.termMonths || loan.remainingPrincipal + interest <= loan.payment;
    loanPayment = isFinal ? loan.remainingPrincipal + interest : loan.payment;
  }
  return { life, salaries, loan: loanPayment, total: life + salaries + loanPayment };
}

function restoreMonthSnapshot(state, snapshot) {
  const restored = JSON.parse(snapshot);
  for (const key of Object.keys(state)) delete state[key];
  Object.assign(state, restored);
}

export function closeMonth(state) {
  const snapshot = JSON.stringify(state);
  try {
    const result = closeMonthUnsafe(state);
    if (result.ok === false) restoreMonthSnapshot(state, snapshot);
    return result;
  } catch (error) {
    restoreMonthSnapshot(state, snapshot);
    return { ok: false, error: `Месяц не закрыт, изменения отменены: ${error.message}` };
  }
}

function closeMonthUnsafe(state) {
  const period = monthKey(state.calendar.date);
  if (state.calendar.lastClosedMonth === period) {
    return { ok: false, error: 'Этот месяц уже закрыт.', report: state.pendingReport };
  }
  if (state.finance.current.period !== period) {
    return { ok: false, error: 'Период ledger не совпадает с календарём.' };
  }

  chargeLivingExpenses(state);
  chargeEmployeeSalaries(state, period);
  chargeLoan(state, period);
  chargeTax(state);
  updateDeficitAndHousing(state);

  const nextPeriod = monthKey(addMonths(periodStart(period), 1));
  applyQueuedExpenseSettings(state);
  const month = clone(state.finance.current);
  const income = totalIncome(month);
  const expenses = totalExpenses(month);
  const report = {
    ...month,
    totals: { income, expenses, net: income - expenses },
    balance: state.player.money,
    necessaryNext: calculateNecessaryNext(state, nextPeriod),
    closedOn: state.calendar.date,
  };
  state.finance.reports.unshift(report);
  state.finance.reports = state.finance.reports.slice(0, CONFIG.reports.historyLimit);
  state.calendar.lastClosedMonth = period;
  state.pendingReport = report;
  state.finance.current = createEmptyMonth(nextPeriod);
  return { ok: true, report };
}
