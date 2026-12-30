import { CONFIG } from '../config.js';
import { addMonths, monthKey, periodStart } from '../calendar.js';
import { addIncome, spendOptional } from './ledger.js';
import { annuityPayment } from './monthly.js';

const fail = (error) => ({ ok: false, error });

export function takeLoan(state, principal, termMonths) {
  if (state.gameOver) return fail('Игра завершена.');
  if (state.day.mainAction || state.day.dayResolved) return fail('Кредит оформляется до главного действия дня.');
  const amount = Number(principal);
  const term = Number(termMonths);
  if (!Number.isInteger(amount) || amount < CONFIG.loan.minPrincipal || amount > CONFIG.loan.maxPrincipal || (amount - CONFIG.loan.minPrincipal) % CONFIG.loan.step !== 0) {
    return fail('Некорректная сумма кредита.');
  }
  if (!CONFIG.loan.terms.includes(term)) return fail('Некорректный срок кредита.');
  if (state.loan?.status === 'active') return fail('Уже есть активный кредит.');
  if (state.player.money < 0) return fail('При отрицательном балансе новый кредит недоступен.');
  const payment = annuityPayment(amount, CONFIG.loan.monthlyRate, term);
  state.loan = {
    principal: amount,
    remainingPrincipal: amount,
    monthlyRate: CONFIG.loan.monthlyRate,
    termMonths: term,
    payment,
    paymentsMade: 0,
    nextPaymentPeriod: monthKey(addMonths(periodStart(monthKey(state.calendar.date)), 1)),
    status: 'active',
    issuedAt: state.calendar.date,
    paidAt: null,
    payments: [],
  };
  addIncome(state, 'loan', amount);
  return { ok: true, payment };
}

export function repayLoanEarly(state) {
  if (state.day.mainAction || state.day.dayResolved) return fail('Досрочное погашение доступно до главного действия дня.');
  const loan = state.loan;
  if (loan?.status !== 'active') return fail('Активного кредита нет.');
  const amount = loan.remainingPrincipal;
  const payment = spendOptional(state, 'loan', amount, {
    loanPayment: { period: monthKey(state.calendar.date), payment: amount, interest: 0, principal: amount, remainingAfter: 0, early: true },
  });
  if (!payment.ok) return payment;
  loan.remainingPrincipal = 0;
  loan.status = 'paid';
  loan.paidAt = state.calendar.date;
  loan.nextPaymentPeriod = null;
  loan.payments ??= [];
  loan.payments.push({ period: monthKey(state.calendar.date), payment: amount, interest: 0, principal: amount, remainingAfter: 0, early: true });
  return { ok: true, amount };
}
