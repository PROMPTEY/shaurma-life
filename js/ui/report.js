import { EXPENSE_LABELS, EXPENSE_TOTAL_LABELS, INCOME_LABELS } from '../config.js';
import { totalExpenses, totalIncome } from '../engine/ledger.js';
import { escapeHtml, money, monthTitle, signedMoney, sum } from './format.js';

function row(label, value, className = '') {
  return `<div class="row"><span class="label">${escapeHtml(label)}</span><strong class="${className}">${value}</strong></div>`;
}

export function renderReport(report, mode = 'minimal') {
  const income = report.totals?.income ?? totalIncome(report);
  const expenses = report.totals?.expenses ?? totalExpenses(report);
  const net = report.totals?.net ?? income - expenses;
  let html = `<h3>${escapeHtml(monthTitle(report.period))}</h3>`;
  html += row('Доходы', money(income), 'positive');
  html += row('Расходы', money(expenses), 'negative');
  html += row('Итог', signedMoney(net), net >= 0 ? 'positive' : 'negative');
  if (typeof report.balance === 'number') html += row('Остаток', money(report.balance), report.balance >= 0 ? 'positive' : 'negative');
  if (report.necessaryNext) {
    html += row('Нужно на следующий месяц', money(report.necessaryNext.total));
    html += `<p class="small muted">Жизнь ${money(report.necessaryNext.life)} • зарплаты ${money(report.necessaryNext.salaries)} • кредит ${money(report.necessaryNext.loan)}. Будущий налог не включён.</p>`;
  }
  if (mode === 'minimal') return html;

  html += `<div class="report-section"><h4>Доходы по категориям</h4>`;
  for (const [key, value] of Object.entries(report.income)) {
    if (value) html += row(INCOME_LABELS[key] ?? key, money(value));
  }
  html += `</div><div class="report-section"><h4>Расходы по категориям</h4>`;
  for (const [key, value] of Object.entries(report.expenses)) {
    if (value) html += row(EXPENSE_TOTAL_LABELS[key] ?? key, money(value));
  }
  html += `</div>`;

  if (sum(report.life) > 0) {
    html += `<div class="report-section"><h4>Жизнь</h4>`;
    for (const [key, value] of Object.entries(report.life)) {
      if (value) html += row(EXPENSE_LABELS[key] ?? key, money(value));
    }
    html += `</div>`;
  }
  if (report.work.orders || report.work.parties) {
    html += `<div class="report-section"><h4>Работа</h4>`;
    if (report.work.orders) html += row('Заказы', `${report.work.orders} • ${money(report.work.orderRevenue)}`);
    if (report.work.parties) html += row('Партии', `${report.work.parties} • ${money(report.work.partyRevenue)}`);
    if (report.work.dispatcherSalary) html += row('Оклад диспетчера', money(report.work.dispatcherSalary));
    if (report.work.dispatcherCosts) html += row('Зарплаты и расходы курьеров', money(report.work.dispatcherCosts));
    html += `</div>`;
  }
  if (report.business.revenue || report.business.ingredients || report.business.capital) {
    html += `<div class="report-section"><h4>Бизнес</h4>`;
    html += row('Выручка', money(report.business.revenue));
    html += row('Ингредиенты', money(report.business.ingredients));
    html += row('Произведено / продано', `${report.business.produced} / ${report.business.sold}`);
    html += row('Капитальные покупки', money(report.business.capital));
    for (const [pointId, stats] of Object.entries(report.business.points ?? {})) {
      html += row(`Точка ${escapeHtml(pointId)}`, `произведено ${stats.produced}, продано ${stats.sold}, выручка ${money(stats.revenue)}`);
    }
    html += `</div>`;
  }
  if (report.employees.salaries) html += `<div class="report-section"><h4>Сотрудники</h4>${row('Зарплаты', money(report.employees.salaries))}${row('Отработано дней', report.employees.days)}</div>`;
  if (report.loanPayments.length) {
    html += `<div class="report-section"><h4>Кредит</h4>`;
    for (const payment of report.loanPayments) {
      html += row(payment.period, `${money(payment.payment)} • проценты ${money(payment.interest)} • долг ${money(payment.principal)} • остаток ${money(payment.remainingAfter)}`);
    }
    html += `</div>`;
  }
  if (report.tax.amount) html += `<div class="report-section"><h4>Налог</h4>${row(`6% от ${money(report.tax.base)}`, money(report.tax.amount))}</div>`;
  if (report.events.length) {
    html += `<div class="report-section"><h4>События</h4>`;
    for (const event of report.events) html += row(event.title, `${escapeHtml(event.effect)} • ${escapeHtml(event.date)}`);
    html += `</div>`;
  }
  if (report.capital.length) {
    html += `<div class="report-section"><h4>Покупки</h4>`;
    for (const item of report.capital) html += row(item.name, money(item.amount));
    html += `</div>`;
  }
  return html;
}
