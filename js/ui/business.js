import { CONFIG } from '../config.js';
import { calculateDemand, currentIngredientCost, getAvailableEmployees, getPointEmployees, getSalesCapacity, getStorageCapacity, getStorageUsed, isPointOperating } from '../engine/business.js';
import { escapeHtml, money } from './format.js';

function loanCard(game, locked) {
  const loan = game.loan;
  if (loan?.status === 'active') {
    return `<section class="card"><h3>Кредит</h3>
      <div class="row"><span class="label">Остаток долга</span><strong>${money(loan.remainingPrincipal)}</strong></div>
      <div class="row"><span class="label">Платёж</span><strong>${money(loan.payment)} • ${escapeHtml(loan.nextPaymentPeriod)}</strong></div>
      <div class="row"><span class="label">Прогресс</span><strong>${loan.paymentsMade} / ${loan.termMonths} • ${loan.monthlyRate * 100}% в месяц</strong></div>
      <button class="secondary" data-action="repay-loan" ${locked ? 'disabled' : ''}>Погасить досрочно • ${money(loan.remainingPrincipal)}</button>
    </section>`;
  }
  let options = '';
  for (let amount = CONFIG.loan.minPrincipal; amount <= CONFIG.loan.maxPrincipal; amount += CONFIG.loan.step) {
    options += `<option value="${amount}">${money(amount)}</option>`;
  }
  return `<section class="card"><h3>Кредит</h3><p class="small muted">Draft: ${CONFIG.loan.monthlyRate * 100}% в месяц, аннуитет, один активный кредит. Первый платёж — в следующем месяце.</p>
    <form id="loan-form" class="form-grid"><label>Сумма<select name="principal">${options}</select></label><label>Срок<select name="term"><option value="6">6 месяцев</option><option value="12">12 месяцев</option></select></label></form>
    <button data-action="take-loan" ${locked || game.player.money < 0 ? 'disabled' : ''}>Взять кредит</button>
    ${game.player.money < 0 ? '<p class="small negative">При дефиците новый кредит недоступен.</p>' : ''}
  </section>`;
}

function upgradeButton(game, point, kind, label, field, costs, locked) {
  const current = point[field];
  if (current >= 3) return '<button class="secondary" disabled>Макс. уровень</button>';
  const cost = costs[current + 1];
  return `<button class="secondary" data-action="upgrade-point" data-point="${point.id}" data-kind="${kind}" ${locked ? 'disabled' : ''}>${escapeHtml(label)} ${current}→${current + 1} • ${money(cost)}</button>`;
}

function pointCard(game, point, locked) {
  const employees = getPointEmployees(game, point);
  const available = getAvailableEmployees(game, point);
  const operating = isPointOperating(game, point);
  const demand = calculateDemand(game, point);
  const capacity = getSalesCapacity(game, point);
  const storageUsed = getStorageUsed(point);
  const storageCapacity = getStorageCapacity(point);
  const freeStorage = storageCapacity - storageUsed;
  const unitCost = currentIngredientCost(game);
  let html = `<section class="card"><h3>Точка ${point.id} • уровень ${point.level}</h3>
    <div class="grid three"><div class="stat">Ингредиенты<strong>${point.ingredients}</strong></div><div class="stat">Готовые порции<strong>${point.portions}</strong></div><div class="stat">Склад<strong>${storageUsed} / ${storageCapacity}</strong></div></div>
    <p class="small muted">Гриль ${point.grillLevel}: до ${CONFIG.business.grillCapacities[point.grillLevel - 1]} порций/день. Спрос сейчас ~${demand}; sales capacity ${capacity}. ${operating ? '<span class="positive">Точка работает.</span>' : '<span class="negative">Нужен доступный сотрудник.</span>'}</p>
    <form class="price-form form-grid" data-point="${point.id}"><label>Цена порции<input name="price" type="number" min="${CONFIG.business.minPrice}" max="${CONFIG.business.maxPrice}" step="${CONFIG.business.priceStep}" value="${point.price}" required ${locked ? 'disabled' : ''}></label><button ${locked ? 'disabled' : ''}>Установить цену</button></form>
    <form class="ingredient-form form-grid" data-point="${point.id}"><label>Ингредиенты, шт. • ${money(unitCost)}/шт.<input name="quantity" type="number" min="1" max="${Math.max(1, freeStorage)}" step="1" value="${Math.min(40, Math.max(1, freeStorage))}" required ${locked || freeStorage <= 0 ? 'disabled' : ''}></label><button ${locked || freeStorage <= 0 ? 'disabled' : ''}>Купить ингредиенты</button></form>
    <div class="actions">
      ${upgradeButton(game, point, 'level', 'Уровень', 'level', CONFIG.business.pointUpgradeCosts, locked)}
      ${upgradeButton(game, point, 'grill', 'Гриль', 'grillLevel', CONFIG.business.grillUpgradeCosts, locked)}
      ${upgradeButton(game, point, 'display', 'Витрина', 'displayLevel', CONFIG.business.displayUpgradeCosts, locked)}
      ${employees.length < CONFIG.business.maxEmployeesPerPoint ? `<button class="secondary" data-action="hire-employee" data-point="${point.id}" ${locked ? 'disabled' : ''}>Нанять • ${money(CONFIG.business.employeeHireCost)}</button>` : ''}
    </div>`;
  if (employees.length) {
    html += '<h4>Сотрудники точки</h4>';
    for (const employee of employees) {
      const sick = employee.sickUntil && game.calendar.date <= employee.sickUntil;
      const skillCost = CONFIG.business.skillCostMultiplier * employee.skill;
      html += `<div class="row"><span><strong>${escapeHtml(employee.name)}</strong> • навык ${employee.skill} • ${money(employee.monthlySalary)}/мес${sick ? ' • <span class="negative">болеет</span>' : ''}</span><span><button class="secondary small" data-action="upgrade-skill" data-id="${employee.id}" ${locked || employee.skill >= CONFIG.business.maxSkill ? 'disabled' : ''}>Навык • ${employee.skill >= CONFIG.business.maxSkill ? 'макс.' : money(skillCost)}</button> <button class="ghost small" data-action="fire-employee" data-id="${employee.id}" ${locked ? 'disabled' : ''}>Уволить</button></span></div>`;
    }
  }
  return `${html}</section>`;
}

export function renderBusinessScreen(game) {
  const locked = Boolean(game.day.mainAction || game.day.dayResolved);
  if (!game.business.owned) {
    return `<section class="card"><h2>Шаурма-ларёк</h2><p>Один бизнес с производством, ценой, оборудованием, точками и сотрудниками. Стартовая комплектация: точка 1-го уровня, гриль 1, витрина 1.</p><button data-action="buy-business" ${locked ? 'disabled' : ''}>Купить ларёк • ${money(CONFIG.business.purchaseCost)}</button><p class="small muted">Покупка не завершает день. Управлять бизнесом можно до главного действия.</p></section>${loanCard(game, locked)}`;
  }
  let html = `<section class="card"><h2>Сеть шаурма-ларьков</h2>
    <div class="grid three"><div class="stat">Индекс рынка<strong>${game.business.marketIndex.toFixed(3)}</strong></div><div class="stat">Ингредиент<strong>${money(currentIngredientCost(game))}</strong></div><div class="stat">Выручка всего<strong>${money(game.business.totalRevenue ?? 0)}</strong></div></div>
    ${game.business.ingredientModifier !== 1 ? `<div class="notice warning">Событие рынка: множитель закупки ${game.business.ingredientModifier} до ${escapeHtml(game.business.ingredientModifierUntil)}.</div>` : ''}
    <p class="small muted">Сначала купите ингредиенты и назначьте цену. Кнопка ниже производит и продаёт на всех операционных точках, затем завершает день.</p>
    <button data-action="work-business" ${locked ? 'disabled' : ''}>Отработать день в бизнесе</button>
    ${game.business.points.length < CONFIG.business.maxPoints ? `<button class="secondary" data-action="add-point" ${locked ? 'disabled' : ''}>Открыть точку • ${money(CONFIG.business.additionalPointCost)}</button>` : ''}
  </section>`;
  for (const point of game.business.points) html += pointCard(game, point, locked);
  html += loanCard(game, locked);
  return html;
}
