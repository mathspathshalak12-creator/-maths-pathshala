// IndexedDB remains usable in some embedded browsers where Web Storage is unavailable.
let database;
function openDatabase() {
  if (!database) database = new Promise((resolve, reject) => {
    const request = indexedDB.open('maths-pathshala-exam-drafts', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('fields');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(Error('Draft database is busy'));
  });
  return database;
}

export async function readBackup(prefix) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const rows = [];
    const tx = db.transaction('fields');
    const range = IDBKeyRange.bound(prefix, prefix + '\uffff');
    const request = tx.objectStore('fields').openCursor(range);
    request.onsuccess = () => {
      const cursor = request.result;
      if (cursor) {
        rows.push([cursor.key.slice(prefix.length), cursor.value]);
        cursor.continue();
      }
    };
    tx.oncomplete = () => resolve(rows);
    tx.onabort = () => reject(tx.error);
  });
}

export async function writeBackup(prefix, field, item) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('fields', 'readwrite');
    const store = tx.objectStore('fields');
    if (field === null) store.delete(IDBKeyRange.bound(prefix, prefix + '\uffff'));
    else store.put(item, prefix + field);
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error);
  });
}
