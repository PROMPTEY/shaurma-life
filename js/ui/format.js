import { formatDate, formatMonth, seasonName, weekdayName } from '../calendar.js';

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>'"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[char]);
}

export function money(value) {
  const amount = Math.round(Number(value) || 0);
  return `${amount.toLocaleString('ru-RU')} ₽`;
}

export function signedMoney(value) {
  const amount = Math.round(Number(value) || 0);
  return `${amount > 0 ? '+' : ''}${money(amount)}`;
}

export function fullDate(iso) {
  return `${weekdayName(iso)}, ${formatDate(iso)} • ${seasonName(iso)}`;
}

export function monthTitle(period) {
  return formatMonth(period);
}

export function roleName(role) {
  return { unemployed: 'Без работы', courier: 'Курьер', dispatcher: 'Диспетчер' }[role] ?? role;
}

export function housingName(housing) {
  if (housing.type === 'parents') return 'У родителей';
  if (housing.type === 'homeless') return 'Бомжевание';
  if (housing.type === 'own') return 'Своя квартира';
  return 'Съёмное жильё';
}

export function sum(values) {
  return Object.values(values).reduce((total, value) => total + value, 0);
}
