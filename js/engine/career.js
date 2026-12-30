import { CONFIG } from '../config.js';
import { isMoreThanMonths } from '../calendar.js';
import { chance } from '../rng.js';

const fail = (error) => ({ ok: false, error });

export function resolveCourierCareerShift(state, { planned, worked, maximum }) {
  const career = state.player.career;
  if (planned) {
    if (!worked) {
      career.missedShifts += 1;
      career.streak = 0;
    } else {
      career.streak = maximum ? career.streak + 1 : 0;
    }
  }
  if (worked) career.totalShifts += 1;

  let promotionOffer = false;
  const tenurePassed = career.startDate && isMoreThanMonths(career.startDate, state.calendar.date, CONFIG.career.requiredMonths);
  if (planned && worked && maximum && tenurePassed && career.role === 'courier') {
    if (career.streak >= CONFIG.career.guaranteeStreak || chance(state, CONFIG.career.promotionChance)) {
      career.pendingPromotion = true;
      promotionOffer = true;
    }
  }
  return { promotionOffer };
}

export function respondToPromotion(state, accept) {
  const career = state.player.career;
  if (!career.pendingPromotion) return fail('Предложения о повышении сейчас нет.');
  career.pendingPromotion = false;
  if (accept) {
    career.role = 'dispatcher';
    career.dispatcherSince = state.calendar.date;
    career.streak = 0;
  } else {
    career.streak = 0;
  }
  return { ok: true, role: career.role };
}
