import { CONFIG } from './config.js';
import { validateState } from './state.js';

// Пример будущей миграции: 1: (data) => ({ ...data, schemaVersion: 2, state: migrateV1(data.state) }).
const MIGRATIONS = {};

function storageOrDefault(storage) {
  return storage ?? globalThis.localStorage;
}

function envelope(state) {
  return { schemaVersion: CONFIG.save.schemaVersion, savedAt: new Date().toISOString(), state };
}

function migrate(data) {
  let version = data?.schemaVersion;
  if (!Number.isInteger(version) || version < 1) return { ok: false, error: 'Некорректная версия сохранения.' };
  if (version > CONFIG.save.schemaVersion) return { ok: false, error: `Сохранение новой версии ${version} не поддерживается.` };
  let migrated = data;
  while (version < CONFIG.save.schemaVersion) {
    const migration = MIGRATIONS[version];
    if (typeof migration !== 'function') return { ok: false, error: `Нет миграции для версии ${version}.` };
    migrated = migration(migrated);
    version = migrated?.schemaVersion;
  }
  return { ok: true, data: migrated };
}

function parseEnvelope(raw) {
  if (!raw) return { ok: false, error: 'Сохранение отсутствует.', empty: true };
  try {
    const parsed = JSON.parse(raw);
    const migrated = migrate(parsed);
    if (!migrated.ok) return migrated;
    const data = migrated.data;
    const validation = validateState(data.state);
    if (!validation.ok) return validation;
    return { ok: true, state: data.state, savedAt: data.savedAt };
  } catch (error) {
    return { ok: false, error: `Повреждённый JSON: ${error.message}` };
  }
}

export function saveGame(state, storage) {
  const target = storageOrDefault(storage);
  const validation = validateState(state);
  if (!validation.ok) return { ok: false, error: `Сохранение отменено: ${validation.error}` };
  try {
    const previous = target.getItem(CONFIG.save.key);
    if (previous) {
      const previousParsed = parseEnvelope(previous);
      if (previousParsed.ok) {
        target.setItem(CONFIG.save.backupKey, previous);
      } else if (!parseEnvelope(target.getItem(CONFIG.save.backupKey)).ok) {
        // Не сохраняем повреждённую строку вместо единственной хорошей копии.
        target.removeItem(CONFIG.save.backupKey);
      }
    }
    target.setItem(CONFIG.save.key, JSON.stringify(envelope(state)));
    return { ok: true };
  } catch (error) {
    return { ok: false, error: `Не удалось сохранить: ${error.message}` };
  }
}

export function loadGame(storage) {
  const target = storageOrDefault(storage);
  try {
    const primaryRaw = target.getItem(CONFIG.save.key);
    const primary = parseEnvelope(primaryRaw);
    if (primary.ok) return { ...primary, source: 'primary' };
    const backupRaw = target.getItem(CONFIG.save.backupKey);
    const backup = parseEnvelope(backupRaw);
    if (backup.ok) return { ...backup, source: 'backup', primaryError: primary.error };
    return { ok: false, error: primary.error || backup.error, empty: primary.empty && backup.empty };
  } catch (error) {
    return { ok: false, error: `Не удалось загрузить: ${error.message}` };
  }
}

export function exportGame(state) {
  return JSON.stringify(envelope(state), null, 2);
}

export function importGame(raw) {
  const parsed = parseEnvelope(raw);
  if (!parsed.ok) return parsed;
  return { ok: true, state: parsed.state };
}

export function clearSave(storage) {
  const target = storageOrDefault(storage);
  try {
    target.removeItem(CONFIG.save.key);
    target.removeItem(CONFIG.save.backupKey);
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error.message };
  }
}
