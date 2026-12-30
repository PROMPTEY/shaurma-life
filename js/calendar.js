const MONTHS_GENITIVE = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const MONTHS_NOMINATIVE = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
const WEEKDAYS = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];

export function toDate(iso) {
  return new Date(`${iso}T00:00:00.000Z`);
}

export function toISO(date) {
  return date.toISOString().slice(0, 10);
}

export function isValidISO(iso) {
  if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const date = toDate(iso);
  return !Number.isNaN(date.getTime()) && toISO(date) === iso;
}

export function addDays(iso, amount) {
  const date = toDate(iso);
  date.setUTCDate(date.getUTCDate() + amount);
  return toISO(date);
}

export function daysInMonth(iso) {
  const date = toDate(iso);
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
}

export function addMonths(iso, amount) {
  const date = toDate(iso);
  const day = date.getUTCDate();
  const target = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + amount, 1));
  const targetDays = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, targetDays));
  return toISO(target);
}

export function monthKey(iso) {
  return iso.slice(0, 7);
}

export function periodStart(period) {
  return `${period}-01`;
}

export function periodEnd(period) {
  const start = periodStart(period);
  return addDays(addMonths(start, 1), -1);
}

export function isLastDayOfMonth(iso) {
  return toDate(iso).getUTCDate() === daysInMonth(iso);
}

export function weekdayName(iso) {
  return WEEKDAYS[toDate(iso).getUTCDay()];
}

export function isWeekend(iso) {
  const day = toDate(iso).getUTCDay();
  return day === 0 || day === 6;
}

export function season(iso) {
  const month = toDate(iso).getUTCMonth() + 1;
  if (month === 12 || month <= 2) return 'winter';
  if (month <= 5) return 'spring';
  if (month <= 8) return 'summer';
  return 'autumn';
}

export function seasonName(iso) {
  return { winter: 'Зима', spring: 'Весна', summer: 'Лето', autumn: 'Осень' }[season(iso)];
}

export function formatDate(iso) {
  const date = toDate(iso);
  return `${date.getUTCDate()} ${MONTHS_GENITIVE[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

export function formatMonth(period) {
  const date = toDate(periodStart(period));
  return `${MONTHS_NOMINATIVE[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

export function overlapDays(startA, endA, startB, endB) {
  const start = startA > startB ? startA : startB;
  const end = endA < endB ? endA : endB;
  if (start > end) return 0;
  return Math.round((toDate(end) - toDate(start)) / 86400000) + 1;
}

export function isMoreThanMonths(start, current, months) {
  return current > addMonths(start, months);
}

export function diffDays(from, to) {
  return Math.round((toDate(to) - toDate(from)) / 86400000);
}
