export function normalizeSeed(seed) {
  if (typeof seed === 'number' && Number.isFinite(seed)) return seed >>> 0;
  const text = String(seed ?? 'shaurma-life');
  let hash = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

// Mulberry32: детерминированный PRNG, состояние хранится в save.
export function nextFloat(state) {
  state.rngState = (state.rngState + 0x6D2B79F5) >>> 0;
  let t = state.rngState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function randomFloat(state, min, max) {
  return min + nextFloat(state) * (max - min);
}

export function randomInt(state, min, max) {
  if (!Number.isInteger(min) || !Number.isInteger(max) || max < min) {
    throw new Error('Некорректный целочисленный диапазон RNG');
  }
  return min + Math.floor(nextFloat(state) * (max - min + 1));
}

export function chance(state, probability) {
  return nextFloat(state) < probability;
}

export function pick(state, items) {
  if (!Array.isArray(items) || items.length === 0) return undefined;
  return items[randomInt(state, 0, items.length - 1)];
}

export function freshSeed() {
  if (globalThis.crypto?.getRandomValues) {
    const values = new Uint32Array(1);
    globalThis.crypto.getRandomValues(values);
    return values[0] >>> 0;
  }
  return normalizeSeed(`${Date.now()}-${Math.random()}`);
}
