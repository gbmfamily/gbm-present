// Small IndexedDB wrapper. Everything the app keeps lives on this computer, in this browser.
const DB_NAME = 'gbm-present';
const STORES = ['kv', 'hymns', 'bibles', 'songs', 'plans', 'media'];
let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const s of STORES) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}

function tx(store, mode, fn) {
  return open().then(db => new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    let out;
    Promise.resolve(fn(s)).then(v => { out = v; });
    t.oncomplete = () => resolve(out && out.result !== undefined && out instanceof IDBRequest ? out.result : out);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('Saving was cancelled. The computer may be out of space.'));
  }));
}

const req = (r) => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });

export const db = {
  async get(store, key) { const d = await open(); return req(d.transaction(store).objectStore(store).get(key)); },
  async all(store) { const d = await open(); return req(d.transaction(store).objectStore(store).getAll()); },
  async keys(store) { const d = await open(); return req(d.transaction(store).objectStore(store).getAllKeys()); },
  put(store, key, value) { return tx(store, 'readwrite', s => { s.put(value, key); }); },
  del(store, key) { return tx(store, 'readwrite', s => { s.delete(key); }); },
  clear(store) { return tx(store, 'readwrite', s => { s.clear(); }); },
  putMany(store, entries) { return tx(store, 'readwrite', s => { for (const [k, v] of entries) s.put(v, k); }); },
};
