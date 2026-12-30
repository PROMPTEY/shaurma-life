import { CONFIG } from '../config.js';
import { addMonths, monthKey, season } from '../calendar.js';
import { getExpenseAmounts } from '../state.js';
import { payMandatory, spendOptional } from './ledger.js';

export function makeHomeless(state) {
  const housing = state.player.housing;
  const date = state.calendar.date;
  housing.type = 'homeless';
  housing.prepaidHousingMonth = null;
  housing.parentsDeadline = null;
  housing.homelessSince = date;
  housing.frostDeadline = season(date) === 'winter' ? addMonths(date, 1) : null;
  housing.deficitMonths = 0;
}

export function updateHousingDeadlines(state) {
  const housing = state.player.housing;
  const date = state.calendar.date;
  if (housing.type === 'parents' && housing.parentsDeadline && date >= housing.parentsDeadline) {
    makeHomeless(state);
  }
  if (housing.type === 'homeless') {
    if (!housing.frostDeadline && season(date) === 'winter') {
      housing.frostDeadline = addMonths(date, 1);
    }
    if (housing.frostDeadline && date >= housing.frostDeadline) {
      state.gameOver = true;
      state.gameOverReason = 'Зимний срок бомжевания истёк. Персонаж погиб от мороза.';
    }
  }
}

export function moveHousing(state, presetKey) {
  const preset = CONFIG.expenses.presets[presetKey];
  if (!preset) return { ok: false, error: 'Неизвестный вариант жилья.' };
  if (state.gameOver) return { ok: false, error: 'Игра завершена.' };
  if (state.day.mainAction) return { ok: false, error: 'Сначала завершите главное действие дня. Жильё меняется до работы или бизнеса.' };
  const housing = state.player.housing;
  if (housing.type === 'own') return { ok: false, error: 'Собственную квартиру нельзя продать в MVP. Измените пресет расходов на следующий месяц.' };
  if (housing.type === 'rented' && housing.preset === presetKey && !housing.nextPreset) {
    return { ok: false, error: 'Этот вариант жилья уже выбран.' };
  }
  const cost = preset.housing;
  const payment = spendOptional(state, 'life', cost, { lifeCategory: 'housing' });
  if (!payment.ok) return payment;
  housing.type = 'rented';
  housing.preset = presetKey;
  housing.custom = null;
  housing.nextPreset = null;
  housing.nextCustom = null;
  housing.prepaidHousingMonth = monthKey(state.calendar.date);
  housing.parentsDeadline = null;
  housing.homelessSince = null;
  housing.frostDeadline = null;
  housing.deficitMonths = 0;
  return { ok: true, amount: cost };
}

export function queueExpenseSettings(state, presetKey, custom = null) {
  const preset = CONFIG.expenses.presets[presetKey];
  if (!preset) return { ok: false, error: 'Неизвестный пресет расходов.' };
  const housing = state.player.housing;
  if (custom) {
    for (const category of CONFIG.expenses.categories) {
      const value = custom[category];
      if (!Number.isInteger(value) || value < 0 || value > 1000000) {
        return { ok: false, error: `Некорректная сумма категории ${category}.` };
      }
    }
    // Draft anti-exploit: съёмное жильё нельзя сделать бесплатным ручной настройкой.
    if (housing.type === 'rented' && custom.housing < preset.housing) {
      return { ok: false, error: `Аренда в пресете «${preset.name}» не может быть ниже ${preset.housing} ₽. Выберите более дешёвый пресет для снижения платежа.` };
    }
  }
  housing.nextPreset = presetKey;
  housing.nextCustom = custom ? { ...custom } : null;
  if (presetKey === housing.preset && !custom) {
    housing.nextPreset = null;
    housing.nextCustom = null;
  }
  return { ok: true };
}

export function applyQueuedExpenseSettings(state) {
  const housing = state.player.housing;
  if (housing.nextPreset) {
    housing.preset = housing.nextPreset;
    housing.custom = housing.nextCustom ? { ...housing.nextCustom } : null;
  }
  housing.nextPreset = null;
  housing.nextCustom = null;
}

export function chargeLivingExpenses(state) {
  const period = monthKey(state.calendar.date);
  const amounts = getExpenseAmounts(state);
  if (state.player.housing.prepaidHousingMonth === period) amounts.housing = 0;
  for (const category of CONFIG.expenses.categories) {
    if (amounts[category] > 0) {
      payMandatory(state, 'life', amounts[category], { lifeCategory: category });
    }
  }
}

export function updateDeficitAndHousing(state) {
  const housing = state.player.housing;
  const hasHousing = ['rented', 'own'].includes(housing.type);
  if (hasHousing && state.player.money < 0) {
    housing.deficitMonths += 1;
  } else if (hasHousing) {
    housing.deficitMonths = 0;
  }
  if (hasHousing && housing.deficitMonths >= CONFIG.expenses.deficitMonthsBeforeHomeless) {
    makeHomeless(state);
  }
}
