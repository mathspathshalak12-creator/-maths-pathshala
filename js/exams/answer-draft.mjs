import {readBackup, writeBackup} from './draft-backup.mjs';
// One entry per edited field keeps another open tab from replacing unrelated answers.
export function openAnswerDraft(legacyKey, startedAt) {
  const prefix = legacyKey + ':draft:' + startedAt + ':';
  const fields = new Map();
  const stores = [];
  for (const name of ['localStorage', 'sessionStorage']) {
    try { stores.push({name, storage: window[name]}); } catch {}
  }

  function set(field, value, onBackup) {
    const item = {time: Date.now(), value};
    fields.set(field, item);
    let durable = false;
    for (const {name, storage} of stores) {
      try {
        storage.setItem(prefix + field, JSON.stringify(item));
        if (name === 'localStorage') durable = true;
      } catch {}
    }
    writeBackup(prefix, field, item).then(() => onBackup?.(true), () => onBackup?.(false));
    return durable;
  }

  function read() {
    for (const {storage} of stores) {
      try {
        for (let i = 0; i < storage.length; i++) {
          const key = storage.key(i);
          if (!key?.startsWith(prefix)) continue;
          const field = key.slice(prefix.length);
          const item = JSON.parse(storage.getItem(key));
          if (item && Number.isFinite(item.time) && (!fields.has(field) || fields.get(field).time < item.time)) fields.set(field, item);
        }
      } catch {}
    }
    const answers = Object.create(null), flags = [], timers=Object.create(null);
    for (const [field, {value}] of fields) {
      if (field.startsWith('timer/') && Number.isFinite(value)) timers[field.slice(6)]=value;
      if (field.startsWith('answer/')) answers[field.slice(7)] = value;
      if (field.startsWith('flag/') && value) flags.push(field.slice(5));
    }
    return {answers, flags, timers, hasWritten:fields.has('written'), writtenResponse: fields.get('written')?.value || ''};
  }

  read();
  // Carry forward answers saved by the previous release when this tab still has them.
  function migrateLegacy() {
    try {
      const old = JSON.parse(window.sessionStorage.getItem(legacyKey));
      if (old) {
        for (const [id, answer] of Object.entries(old.answers || {})) if (!fields.has('answer/' + id)) set('answer/' + id, answer);
        for (const id of old.flags || []) if (!fields.has('flag/' + id)) set('flag/' + id, true);
        if (old.writtenResponse && !fields.has('written')) set('written', old.writtenResponse);
      }
    } catch {}
  }

  function clear() {
    for (const {storage} of stores) {
      try {
        for (let i = storage.length - 1; i >= 0; i--) {
          const key = storage.key(i);
          if (key?.startsWith(prefix) || key === legacyKey) storage.removeItem(key);
        }
      } catch {}
    }
    void writeBackup(prefix, null).catch(() => {});
    fields.clear();
  }
  async function restore() {
    try {
      for (const [field, item] of await readBackup(prefix)) {
        if (Number.isFinite(item?.time) && (!fields.has(field) || fields.get(field).time < item.time)) fields.set(field,item);
      }
    } catch { /* Web Storage and the in-memory draft are still available. */ }
    migrateLegacy();
    return read();
  }
  return {read, restore, set, clear};
}
