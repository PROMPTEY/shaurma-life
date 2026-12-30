import { CONFIG, EXPENSE_LABELS } from './config.js';
import { addMonths, diffDays, monthKey, periodStart } from './calendar.js';
import { createInitialState, getDailyOrderLimit, getExpenseAmounts } from './state.js';
import { buyItem, buyTransport, distributeParty, endCourierShift, endDispatcherShift, findJob, restDay, sellValuable, selectTransport, takeOrder, togglePlanTomorrow, workBusinessDay } from './engine/actions.js';
import { addPoint, buyBusiness, buyIngredients, fireEmployee, hireEmployee, setPrice, upgradeEmployeeSkill, upgradePoint } from './engine/business.js';
import { repayLoanEarly, takeLoan } from './engine/loan.js';
import { respondToPromotion } from './engine/career.js';
import { moveHousing, queueExpenseSettings } from './engine/housing.js';
import { calculateNecessaryNext } from './engine/monthly.js';
import { totalExpenses, totalIncome } from './engine/ledger.js';
import { clearSave, exportGame, importGame, loadGame, saveGame } from './storage.js';
import { escapeHtml, fullDate, housingName, money, roleName, sum } from './ui/format.js';
import { renderReport } from './ui/report.js';
import { renderBusinessScreen } from './ui/business.js';

const app = document.querySelector('#app');
const modalRoot = document.querySelector('#modal-root');
const toastElement = document.querySelector('#toast');
const telegram = globalThis.Telegram?.WebApp;
let game = null;
let screen = 'day';
let modal = null;
let modalQueue = [];
let pendingImport = null;
let toastTimer = null;

const ONBOARDING = [
  ['Работа', 'Один клик — один заказ. Можно завершить смену раньше; лимит — максимум, не обязательная норма.'],
  ['День', 'Смена или день бизнеса завершает игровой день. Покупки и настройки время не тратят. Одно главное действие в день.'],
  ['Месяц', 'В конце месяца автоматически списываются расходы, зарплаты, кредит и налог. Итоги смотрите в отчёте.'],
  ['Карьера', 'Планируйте смены и берите максимум заказов. После шести месяцев серия из 20 подходящих смен гарантирует предложение.'],
  ['Бизнес', 'Купите ингредиенты, назначьте цену и отработайте день. Для дополнительных точек нужны сотрудники.'],
];

if (telegram) {
  telegram.ready();
  telegram.expand();
  telegram.setHeaderColor?.('#17365d');
  telegram.setBackgroundColor?.('#f3f5f7');
  telegram.onEvent?.('themeChanged', () => render());
}

function toast(text) {
  clearTimeout(toastTimer);
  toastElement.textContent = text;
  toastElement.classList.add('visible');
  toastTimer = setTimeout(() => toastElement.classList.remove('visible'), 2600);
}

function persist() {
  const result = saveGame(game);
  if (!result.ok) toast(result.error);
  return result;
}

function commit(result, successText = '') {
  if (!result?.ok) {
    toast(result?.error ?? 'Действие недоступно.');
    return false;
  }
  game.revision += 1;
  persist();
  render();
  if (successText) toast(successText);
  enqueueResult(result);
  return true;
}

function enqueueResult(result) {
  if (result.event) modalQueue.push({ type: 'event', data: result.event });
  if (result.report) modalQueue.push({ type: 'report', data: result.report });
  if (result.promotionOffer) modalQueue.push({ type: 'promotion' });
  if (result.gameOver) modalQueue.push({ type: 'gameover' });
  if (!modal && modalQueue.length) modal = modalQueue.shift();
  renderModal();
}

function closeModal() {
  if (modal?.type === 'report' && game) {
    game.pendingReport = null;
    persist();
  }
  modal = modalQueue.length ? modalQueue.shift() : null;
  renderModal();
}

function loadedModal() {
  if (!game) return null;
  if (game.gameOver) return { type: 'gameover' };
  if (game.pendingReport) return { type: 'report', data: game.pendingReport };
  if (game.player.career.pendingPromotion) return { type: 'promotion' };
  return null;
}

function importInput() {
  return '<input type="file" id="import-file" accept="application/json,.json" hidden>';
}

function renderStart() {
  app.innerHTML = `<main class="start-screen">
    <div class="card">
      <h1>Shaurma Life</h1>
      <p>Симулятор жизни курьера и шаурма-ларька. Все числа — <strong>draft</strong> до баланс-тестов.</p>
      <p class="muted">Без backend, рекламы и IAP. Прогресс хранится только в этом браузере.</p>
      <div class="actions">
        <button data-action="new-game">Новая игра</button>
        <button class="secondary" data-action="load-game">Загрузить</button>
        <button class="ghost" data-action="import-save">Импорт JSON</button>
      </div>
      <p class="small muted">Схема сохранения: version ${CONFIG.save.schemaVersion}. Экспорт помогает перенести save вручную.</p>
      ${importInput()}
    </div>
  </main>`;
}

function topbar() {
  const negative = game.player.money < 0 ? 'negative' : '';
  return `<header class="topbar">
    <div><div class="brand">Shaurma Life</div><div class="small muted">${escapeHtml(fullDate(game.calendar.date))}</div></div>
    <div class="top-stats"><span class="money ${negative}">${money(game.player.money)}</span><button class="ghost small" data-action="show-screen" data-screen="settings">Настройки</button></div>
  </header>`;
}

function nav() {
  const items = [['day', 'День'], ['work', 'Работа'], ['business', 'Бизнес'], ['shop', 'Магазин'], ['reports', 'Отчёты']];
  return `<nav class="bottom-nav">${items.map(([id, label]) => `<button class="${screen === id ? 'active' : ''}" data-action="show-screen" data-screen="${id}">${label}</button>`).join('')}</nav>`;
}

function warningHtml() {
  const housing = game.player.housing;
  const date = game.calendar.date;
  let html = '';
  if (game.player.money < 0) html += `<div class="notice danger"><strong>Дефицит ${money(-game.player.money)}</strong><br>Необязательные покупки заблокированы. Два подряд месяца с жилищным дефицитом приводят к бомжеванию.</div>`;
  if (housing.type === 'parents' && housing.parentsDeadline) {
    const days = diffDays(date, housing.parentsDeadline);
    const level = days <= 31 ? 'warning' : '';
    html += `<div class="notice ${level}">Проживание у родителей: нужно переехать до <strong>${escapeHtml(housing.parentsDeadline)}</strong> (осталось ${days} дн.). Базовые траты сейчас 0 ₽.</div>`;
  }
  if (housing.type === 'homeless') {
    if (housing.frostDeadline) {
      const days = diffDays(date, housing.frostDeadline);
      html += `<div class="notice danger"><strong>Зимний риск:</strong> без переезда игра закончится ${escapeHtml(housing.frostDeadline)}. Осталось ${days} дн.</div>`;
    } else {
      html += '<div class="notice warning">Бомжевание: лимит 10 заказов. При наступлении зимы появится точный срок опасности.</div>';
    }
  }
  if (game.calendar.plannedWorkDate) html += `<div class="notice">Запланирована работа: <strong>${escapeHtml(game.calendar.plannedWorkDate)}</strong>. Пропуск сбросит карьерную серию.</div>`;
  return html;
}

function renderDay() {
  const current = game.finance.current;
  const nextPeriod = monthKey(addMonths(periodStart(current.period), 1));
  const necessary = calculateNecessaryNext(game, nextPeriod);
  const housing = game.player.housing;
  return `<section class="card"><h2>Сегодня</h2>
    <div class="grid three">
      <div class="stat"><span class="muted">Жильё</span><strong>${escapeHtml(housingName(housing))}</strong></div>
      <div class="stat"><span class="muted">Работа</span><strong>${escapeHtml(roleName(game.player.career.role))}</strong></div>
      <div class="stat"><span class="muted">Максимум заказов</span><strong>${getDailyOrderLimit(game)}</strong></div>
    </div>
    ${warningHtml()}
    <div class="actions">
      <button class="secondary" data-action="toggle-plan" ${game.day.mainAction ? 'disabled' : ''}>${game.calendar.plannedWorkDate ? 'Убрать план на завтра' : 'Запланировать работу на завтра'}</button>
      <button class="secondary" data-action="open-housing" ${game.day.mainAction ? 'disabled' : ''}>Жильё и расходы</button>
      <button data-action="rest" ${game.day.mainAction ? 'disabled' : ''}>Отдохнуть и завершить день</button>
    </div>
  </section>
  <section class="card"><h3>Текущий месяц: ${escapeHtml(current.period)}</h3>
    <div class="grid three"><div class="stat">Доходы<strong class="positive">${money(totalIncome(current))}</strong></div><div class="stat">Расходы<strong class="negative">${money(totalExpenses(current))}</strong></div><div class="stat">Нужно далее<strong>${money(necessary.total)}</strong></div></div>
    <p class="small muted">Необходимая сумма: жизнь ${money(necessary.life)}, сотрудники ${money(necessary.salaries)}, кредит ${money(necessary.loan)}.</p>
  </section>`;
}

function renderWork() {
  const career = game.player.career;
  if (career.role === 'unemployed') {
    return `<section class="card"><h2>Поиск работы</h2><p>В MVP гарантированно доступна одна стартовая работа — курьер. Отказов и платы за поиск нет.</p><button data-action="find-job">Найти работу курьером</button></section>`;
  }
  if (career.role === 'dispatcher') {
    const rules = CONFIG.dispatcher;
    const fixedCosts = rules.couriers * (rules.courierWage + rules.courierFixedCost);
    const salary = game.day.dispatcherCharged ? rules.salary : 0;
    const costs = game.day.dispatcherCharged ? fixedCosts : 0;
    const net = salary + game.day.partyRevenue - costs;
    const disabled = (game.day.mainAction && game.day.mainAction !== 'work') || game.day.dayResolved || game.day.parties >= rules.maxParties;
    return `<section class="card"><h2>Диспетчер курьеров</h2>
      <div class="grid three"><div class="stat">Партии<strong>${game.day.parties} / ${rules.maxParties}</strong></div><div class="stat">Выручка партий<strong>${money(game.day.partyRevenue)}</strong></div><div class="stat">Итог дня<strong class="${net >= 0 ? 'positive' : 'negative'}">${money(net)}</strong></div></div>
      <p class="small muted">После первой партии начисляются оклад ${money(rules.salary)} и обязательные расходы ${money(fixedCosts)}: ${rules.couriers} курьера × (${money(rules.courierWage)} зарплаты + ${money(rules.courierFixedCost)} расхода).</p>
      ${game.events.deliveryPenaltyNextShift ? '<div class="notice warning">Задержка доставки: выручка партий этой смены −20%.</div>' : ''}
      <div class="actions"><button data-action="distribute-party" ${disabled ? 'disabled' : ''}>Распределить партию</button><button class="secondary" data-action="end-shift" ${game.day.mainAction && game.day.mainAction !== 'work' ? 'disabled' : ''}>Завершить смену</button></div>
      <p class="small muted">Можно завершить раньше. Без единой партии оклад и расходы не начисляются, а запланированный день считается пропущенным.</p>
    </section>`;
  }
  const limit = getDailyOrderLimit(game);
  const disabled = (game.day.mainAction && game.day.mainAction !== 'work') || stateDayResolved() || game.day.orders >= limit;
  return `<section class="card"><h2>Курьер</h2>
    <div class="grid three"><div class="stat">Заказы<strong>${game.day.orders} / ${limit}</strong></div><div class="stat">Доход за день<strong>${money(game.day.orderRevenue)}</strong></div><div class="stat">Серия для повышения<strong>${career.streak} / ${CONFIG.career.guaranteeStreak}</strong></div></div>
    <p class="small muted">Стаж начат: ${escapeHtml(career.startDate)}. Пропусков: ${career.missedShifts}. Выплата: max(ролл 100–300 ₽, минимум транспорта)${game.player.inventory.thermobag ? ' × 1,10 за термосумку' : ''}.</p>
    ${game.events.deliveryPenaltyNextShift ? '<div class="notice warning">Задержка доставки: выплаты этой смены −20%.</div>' : ''}
    <div class="actions"><button data-action="take-order" ${disabled ? 'disabled' : ''}>Взять заказ</button><button class="secondary" data-action="end-shift" ${game.day.mainAction && game.day.mainAction !== 'work' ? 'disabled' : ''}>Завершить смену</button></div>
    <p class="small muted">Можно завершить раньше. Незапланированный отдых не считается пропуском; для карьерной серии нужны запланированные смены с максимумом.</p>
  </section>`;
}

function stateDayResolved() {
  return game.day.dayResolved;
}

function renderBusiness() {
  return renderBusinessScreen(game);
}

function renderShop() {
  const locked = Boolean(game.day.mainAction);
  let html = '<section class="card"><h2>Транспорт</h2><div class="grid">';
  for (const [id, item] of Object.entries(CONFIG.transport)) {
    const owned = game.player.ownedTransport.includes(id);
    if (!owned && !item.purchasable) continue;
    const selected = game.player.transport === id;
    html += `<div class="stat"><strong>${escapeHtml(item.name)}</strong><p class="small muted">Минимум ${money(item.minOrder)}/заказ</p><p>${owned ? (selected ? '<span class="pill">Выбран</span>' : `<button class="secondary" data-action="select-transport" data-id="${id}" ${locked ? 'disabled' : ''}>Выбрать</button>`) : `<button data-action="buy-transport" data-id="${id}" ${locked ? 'disabled' : ''}>Купить • ${money(item.price)}</button>`}</p></div>`;
  }
  html += '</div><p class="small muted">Транспорт меняет минимум выплаты, но не дневной лимит. Покупка доступна до главного действия.</p></section>';
  html += '<section class="card"><h2>Рабочие вещи</h2><div class="grid">';
  for (const [id, item] of Object.entries(CONFIG.items)) {
    const owned = game.player.inventory[id];
    html += `<div class="stat"><strong>${escapeHtml(item.name)}</strong><p class="small muted">${id === 'thermobag' ? '+10% к выплате курьера' : '+5% к выручке партии; нужен диспетчер'}</p>${owned ? '<span class="pill">Куплено</span>' : `<button data-action="buy-item" data-id="${id}" ${locked ? 'disabled' : ''}>${money(item.price)}</button>`}</div>`;
  }
  html += '</div></section>';
  if (game.player.inventory.valuables.length) {
    html += '<section class="card"><h2>Личные вещи</h2>';
    for (const item of game.player.inventory.valuables) html += `<div class="row"><span>${escapeHtml(item.name)}</span><button class="secondary" data-action="sell-valuable" data-id="${escapeHtml(item.id)}">Продать • ${money(item.value)}</button></div>`;
    html += '</section>';
  }
  return html;
}

function renderReports() {
  let html = `<section class="card"><h2>Отчёты</h2><p>Режим: <strong>${game.settings.reportMode === 'minimal' ? 'Минимальный' : 'Подробный'}</strong>. Переключается в настройках.</p><h3>Текущий месяц</h3>${renderReport(game.finance.current, game.settings.reportMode)}</section>`;
  html += '<section class="card"><h3>История</h3>';
  if (!game.finance.reports.length) html += '<div class="empty">Закрытых месяцев пока нет.</div>';
  game.finance.reports.forEach((report, index) => {
    html += `<button class="secondary history-item" data-action="show-report" data-index="${index}">${escapeHtml(report.period)} • доход ${money(report.totals.income)} • расход ${money(report.totals.expenses)}</button>`;
  });
  return `${html}</section>`;
}

function renderSettings() {
  return `<section class="card"><h2>Настройки</h2>
    <h3>Режим отчёта</h3><div class="actions"><button class="${game.settings.reportMode === 'minimal' ? '' : 'secondary'}" data-action="report-mode" data-mode="minimal">Минимальный</button><button class="${game.settings.reportMode === 'detailed' ? '' : 'secondary'}" data-action="report-mode" data-mode="detailed">Подробный</button></div>
    <h3>Онбординг</h3><button class="secondary" data-action="replay-onboarding">Повторить подсказки</button>
    <h3>Сохранение</h3><p class="small muted">Автосохранение после каждого действия. Основной слот и одна резервная копия. Версия ${CONFIG.save.schemaVersion}; ревизия ${game.revision}.</p>
    <div class="actions"><button class="secondary" data-action="export-save">Экспорт JSON</button><button class="secondary" data-action="import-save">Импорт JSON</button><button class="danger" data-action="reset-save">Сбросить прогресс</button></div>
    ${importInput()}
  </section>
  <section class="card"><h3>О игре</h3><p class="small muted">MVP без backend, рекламы, IAP и offline-дохода. Токены и Telegram initData не сохраняются. Очистка данных браузера удалит прогресс — используйте экспорт.</p></section>`;
}

function render() {
  if (!game) {
    renderStart();
    renderModal();
    return;
  }
  const content = { day: renderDay, work: renderWork, business: renderBusiness, shop: renderShop, reports: renderReports, settings: renderSettings }[screen] ?? renderDay;
  app.innerHTML = `<div class="app-shell">${topbar()}<main>${content()}</main></div>${nav()}`;
  renderModal();
}

function classModal() {
  return `<h2>Выберите стартовый класс</h2><p class="small muted">Случайность работает внутри выбранного класса.</p><div class="grid">
    <button class="class-card" data-action="start-class" data-class="poor"><strong>Бедный класс</strong>0 ₽. Родители на 3–9 месяцев, базовые траты временно 0 ₽. Есть предупреждение за месяц до переезда.</button>
    <button class="class-card" data-action="start-class" data-class="middle"><strong>Средний класс</strong>Независимые роллы: деньги 35%, квартира 20%, машина 15%, ларёк 8%, вещи 20%. Возможен пустой старт.</button>
  </div><div class="actions"><button class="ghost" data-action="close-modal">Отмена</button></div>`;
}

function housingModal() {
  const housing = game.player.housing;
  const nextAmounts = getExpenseAmounts(game, true);
  const nextPreset = housing.nextPreset ?? housing.preset;
  let html = `<h2>Жильё и ежемесячные расходы</h2><p>Сейчас: <strong>${escapeHtml(housingName(housing))}</strong>, пресет «${escapeHtml(CONFIG.expenses.presets[housing.preset].name)}».</p>`;
  if (housing.type === 'own') html += '<div class="notice">Своя квартира не продаётся в MVP. Коммунальная часть жилья — 5 000 ₽/мес; можно поставить пресет или свои суммы в очередь.</div>';
  html += '<div class="grid three">';
  for (const [key, preset] of Object.entries(CONFIG.expenses.presets)) {
    const total = sum({ housing: preset.housing, food: preset.food, transport: preset.transport, communication: preset.communication, leisure: preset.leisure });
    html += `<div class="stat"><strong>${escapeHtml(preset.name)}</strong><p>${money(total)}/мес • лимит ${preset.limit}</p>${housing.type !== 'own' ? `<button data-action="move-housing" data-preset="${key}" ${game.day.mainAction ? 'disabled' : ''}>Переезд • ${money(preset.housing)}</button>` : ''}<button class="secondary" data-action="queue-preset" data-preset="${key}">Со след. месяца</button></div>`;
  }
  html += `</div><p class="small muted">При переезде первый месяц жилья оплачивается сразу. Смена пресета без переезда применяется со следующего месяца. В съёмном жилье ручная аренда не может быть ниже суммы пресета.</p>`;
  html += `<form id="expense-form"><h3>Свои суммы на следующий месяц</h3><p class="small muted">База: «${escapeHtml(CONFIG.expenses.presets[nextPreset].name)}». Текущий месяц не меняется.</p><div class="form-grid">`;
  for (const category of CONFIG.expenses.categories) {
    html += `<label>${escapeHtml(EXPENSE_LABELS[category])}<input name="${category}" type="number" min="0" max="1000000" step="500" value="${nextAmounts[category]}" required></label>`;
  }
  html += `</div><div class="actions"><button type="submit">Очередь своих сумм</button></div></form>`;
  html += '<div class="actions"><button class="ghost" data-action="close-modal">Закрыть</button></div>';
  return html;
}

function reportModal(data) {
  return `<h2>Месячный отчёт</h2><div class="card">${renderReport(data, game.settings.reportMode)}</div><button data-action="close-modal">Продолжить</button>`;
}

function renderModal() {
  if (!modal) {
    modalRoot.innerHTML = '';
    return;
  }
  let content = '';
  switch (modal.type) {
    case 'class': content = classModal(); break;
    case 'housing': content = housingModal(); break;
    case 'report': content = reportModal(modal.data); break;
    case 'event': content = `<h2>${escapeHtml(modal.data.title)}</h2><p>${escapeHtml(modal.data.effect)}</p><p class="small muted">Событие дня: ${escapeHtml(modal.data.date)}. Негативные события не вызывают прямую смерть.</p><button data-action="close-modal">Понятно</button>`; break;
    case 'assets': {
      const assets = game.player.startingAssets;
      const labels = { money: 'Деньги', apartment: 'Квартира', car: 'Машина', business: 'Шаурма-ларёк', valuables: 'Дорогие вещи' };
      const won = Object.entries(assets).filter(([, value]) => value).map(([key]) => labels[key]);
      content = `<h2>Ваш случайный старт</h2><p>${won.length ? escapeHtml(won.join(', ')) : 'Ничего из активов не выпало. Доступна съёмная комната и гарантированный поиск работы.'}</p><p>Баланс: <strong>${money(game.player.money)}</strong></p><button data-action="assets-continue">Продолжить</button>`;
      break;
    }
    case 'onboarding': {
      const step = ONBOARDING[game.onboarding.step] ?? ONBOARDING[0];
      content = `<h2>Подсказка ${game.onboarding.step + 1} / ${ONBOARDING.length}: ${escapeHtml(step[0])}</h2><p>${escapeHtml(step[1])}</p><div class="actions"><button data-action="onboarding-next">${game.onboarding.step === ONBOARDING.length - 1 ? 'Начать игру' : 'Далее'}</button><button class="ghost" data-action="skip-onboarding">Пропустить</button></div>`;
      break;
    }
    case 'promotion': content = `<h2>Предложение о повышении</h2><p>Ваша серия и стаж позволили получить предложение стать <strong>диспетчером курьеров</strong>.</p><p>Новая механика: до 10 партий в день, оклад ${money(CONFIG.dispatcher.salary)} после первой партии и обязательные расходы ${money(CONFIG.dispatcher.couriers * (CONFIG.dispatcher.courierWage + CONFIG.dispatcher.courierFixedCost))}.</p><div class="actions"><button data-action="promotion-response" data-accept="true">Стать диспетчером</button><button class="secondary" data-action="promotion-response" data-accept="false">Остаться курьером</button></div>`; break;
    case 'gameover': content = `<h2>Игра окончена</h2><p>${escapeHtml(game.gameOverReason)}</p><p>Дней прожито: ${game.player.stats.daysPlayed}. Заказов выполнено: ${game.player.stats.totalOrders}. Общий заработок: ${money(game.player.stats.totalEarned)}.</p><button class="danger" data-action="restart">Начать заново</button>`; break;
    case 'reset': content = `<h2>Сбросить прогресс?</h2><p>Основной save и резервная копия будут удалены. Введите <strong>СБРОС</strong> для подтверждения.</p><input id="reset-confirm" autocomplete="off" placeholder="СБРОС"><div class="actions"><button class="danger" data-action="confirm-reset">Удалить безвозвратно</button><button class="ghost" data-action="close-modal">Отмена</button></div>`; break;
    case 'import-confirm': content = `<h2>Импортировать save?</h2><p>Файл: ${escapeHtml(pendingImport?.name ?? '')}. Текущий прогресс будет перезаписан после проверки версии и состояния.</p><div class="actions"><button data-action="confirm-import">Импортировать</button><button class="ghost" data-action="close-modal">Отмена</button></div>`; break;
    case 'history-report': content = `<h2>Исторический отчёт</h2><div class="card">${renderReport(modal.data, game.settings.reportMode)}</div><button data-action="close-modal">Закрыть</button>`; break;
    default: content = '<p>Неизвестное окно.</p><button data-action="close-modal">Закрыть</button>';
  }
  modalRoot.innerHTML = `<div class="modal-backdrop"><section class="modal" role="dialog" aria-modal="true">${content}</section></div>`;
}

async function handleFile(file) {
  if (!file) return;
  const raw = await file.text();
  const parsed = importGame(raw);
  if (!parsed.ok) {
    toast(parsed.error);
    return;
  }
  pendingImport = { raw, state: parsed.state, name: file.name };
  modal = { type: 'import-confirm' };
  renderModal();
}

document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const action = button.dataset.action;
  if (action === 'show-screen') { screen = button.dataset.screen; render(); return; }
  if (action === 'close-modal') { closeModal(); return; }
  if (action === 'new-game') { modal = { type: 'class' }; renderModal(); return; }
  if (action === 'load-game') {
    const loaded = loadGame();
    if (!loaded.ok) { toast(loaded.error); return; }
    game = loaded.state; screen = 'day'; modal = loadedModal(); persist(); render(); toast(loaded.source === 'backup' ? 'Загружена резервная копия.' : 'Прогресс загружен.'); return;
  }
  if (action === 'start-class') {
    game = createInitialState(button.dataset.class);
    game.revision = 1;
    screen = 'day';
    persist();
    modal = button.dataset.class === 'middle' ? { type: 'assets' } : { type: 'onboarding' };
    render();
    return;
  }
  if (action === 'assets-continue') { modal = { type: 'onboarding' }; renderModal(); return; }
  if (action === 'onboarding-next') {
    game.onboarding.step += 1;
    if (game.onboarding.step >= ONBOARDING.length) { game.onboarding.completed = true; game.onboarding.step = 0; modal = null; }
    game.revision += 1; persist(); render(); return;
  }
  if (action === 'skip-onboarding') { game.onboarding.completed = true; game.onboarding.step = 0; modal = null; game.revision += 1; persist(); render(); return; }
  if (action === 'replay-onboarding') { game.onboarding.step = 0; game.onboarding.completed = false; modal = { type: 'onboarding' }; renderModal(); return; }
  if (action === 'find-job') { commit(findJob(game), 'Работа курьером найдена.'); return; }
  if (action === 'take-order') { commit(takeOrder(game), ''); return; }
  if (action === 'end-shift') { const result = game.player.career.role === 'dispatcher' ? endDispatcherShift(game) : endCourierShift(game); commit(result, 'Смена завершена.'); return; }
  if (action === 'distribute-party') { commit(distributeParty(game), ''); return; }
  if (action === 'promotion-response') { const result = respondToPromotion(game, button.dataset.accept === 'true'); if (commit(result, result.ok && result.role === 'dispatcher' ? 'Вы стали диспетчером.' : 'Останетесь курьером.')) modal = null; renderModal(); return; }
  if (action === 'buy-business') { commit(buyBusiness(game), 'Ларёк куплен.'); return; }
  if (action === 'add-point') { commit(addPoint(game), 'Новая точка открыта.'); return; }
  if (action === 'upgrade-point') { commit(upgradePoint(game, button.dataset.point, button.dataset.kind), 'Улучшение куплено.'); return; }
  if (action === 'hire-employee') { commit(hireEmployee(game, button.dataset.point), 'Сотрудник нанят.'); return; }
  if (action === 'fire-employee') { commit(fireEmployee(game, button.dataset.id), 'Сотрудник уволен.'); return; }
  if (action === 'upgrade-skill') { commit(upgradeEmployeeSkill(game, button.dataset.id), 'Навык повышен.'); return; }
  if (action === 'work-business') { const result = workBusinessDay(game); commit(result, result.ok ? `Выручка дня: ${money(result.business.revenue)}` : ''); return; }
  if (action === 'take-loan') { const data = new FormData(document.querySelector('#loan-form')); const result = takeLoan(game, data.get('principal'), data.get('term')); commit(result, result.ok ? `Ежемесячный платёж: ${money(result.payment)}` : ''); return; }
  if (action === 'repay-loan') { const result = repayLoanEarly(game); commit(result, result.ok ? `Кредит погашен: ${money(result.amount)}` : ''); return; }
  if (action === 'rest') { commit(restDay(game), 'День завершён.'); return; }
  if (action === 'toggle-plan') { commit(togglePlanTomorrow(game), game.calendar.plannedWorkDate ? 'Работа запланирована.' : 'План снят.'); return; }
  if (action === 'open-housing') { modal = { type: 'housing' }; renderModal(); return; }
  if (action === 'move-housing') { if (commit(moveHousing(game, button.dataset.preset), 'Переезд оплачен.')) modal = null; renderModal(); return; }
  if (action === 'queue-preset') { commit(queueExpenseSettings(game, button.dataset.preset), 'Пресет применится со следующего месяца.'); return; }
  if (action === 'buy-transport') { commit(buyTransport(game, button.dataset.id), 'Транспорт куплен.'); return; }
  if (action === 'select-transport') { commit(selectTransport(game, button.dataset.id), 'Транспорт выбран.'); return; }
  if (action === 'buy-item') { commit(buyItem(game, button.dataset.id), 'Предмет куплен.'); return; }
  if (action === 'sell-valuable') { const result = sellValuable(game, button.dataset.id); commit(result, result.ok ? `Получено ${money(result.amount)}` : ''); return; }
  if (action === 'report-mode') { game.settings.reportMode = button.dataset.mode; game.revision += 1; persist(); render(); return; }
  if (action === 'show-report') { modal = { type: 'history-report', data: game.finance.reports[Number(button.dataset.index)] }; renderModal(); return; }
  if (action === 'export-save') {
    const blob = new Blob([exportGame(game)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a'); link.href = url; link.download = 'shaurma-life-save.json'; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000); toast('Save экспортирован.'); return;
  }
  if (action === 'import-save') { document.querySelector('#import-file')?.click(); return; }
  if (action === 'confirm-import') {
    if (!pendingImport) return;
    game = pendingImport.state; pendingImport = null; game.revision += 1; modal = loadedModal(); persist(); screen = 'day'; render(); toast('Save импортирован.'); return;
  }
  if (action === 'reset-save') { modal = { type: 'reset' }; renderModal(); return; }
  if (action === 'confirm-reset') {
    if (document.querySelector('#reset-confirm')?.value !== 'СБРОС') { toast('Введите точно: СБРОС'); return; }
    const result = clearSave();
    if (!result.ok) { toast(result.error); return; }
    game = null; modal = null; pendingImport = null; render(); toast('Прогресс сброшен.'); return;
  }
  if (action === 'restart') { clearSave(); game = null; modal = { type: 'class' }; render(); return; }
});

document.addEventListener('submit', (event) => {
  const form = event.target;
  const supported = form.id === 'expense-form' || form.id === 'loan-form' || form.classList.contains('price-form') || form.classList.contains('ingredient-form');
  if (!supported) return;
  event.preventDefault();
  const data = new FormData(form);
  if (form.id === 'expense-form') {
    const custom = Object.fromEntries(CONFIG.expenses.categories.map((category) => [category, Number(data.get(category))]));
    const preset = game.player.housing.nextPreset ?? game.player.housing.preset;
    commit(queueExpenseSettings(game, preset, custom), 'Свои суммы применятся со следующего месяца.');
    return;
  }
  if (form.classList.contains('price-form')) {
    commit(setPrice(game, form.dataset.point, data.get('price')), 'Цена обновлена.');
    return;
  }
  if (form.classList.contains('ingredient-form')) {
    const result = buyIngredients(game, form.dataset.point, data.get('quantity'));
    commit(result, result.ok ? `Закупка: ${money(result.amount)}` : '');
    return;
  }
  if (form.id === 'loan-form') {
    const result = takeLoan(game, data.get('principal'), data.get('term'));
    commit(result, result.ok ? `Ежемесячный платёж: ${money(result.payment)}` : '');
  }
});

document.addEventListener('change', (event) => {
  if (event.target.id === 'import-file') handleFile(event.target.files?.[0]);
});

const initialLoad = loadGame();
if (initialLoad.ok) {
  game = initialLoad.state;
  modal = loadedModal();
  if (initialLoad.source === 'backup') {
    persist();
    setTimeout(() => toast('Основной save повреждён; загружена и восстановлена резервная копия.'), 0);
  }
}
render();
