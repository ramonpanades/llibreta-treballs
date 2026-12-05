// =====================================================================
//  Emmagatzematge i sincronització
// ---------------------------------------------------------------------
//  * La base de dades principal és Supabase (al núvol).
//  * IndexedDB guarda una còpia al dispositiu per poder treballar sense
//    connexió, i una «cua de sortida» (outbox) amb els canvis encara no
//    enviats al servidor.
//  * Cada fitxa té un identificador únic (UUID) creat al dispositiu: si un
//    canvi s'envia dues vegades, el servidor el desa una sola vegada
//    (upsert), de manera que no es creen duplicats.
//  * Una fitxa només deixa d'estar «pendent» quan el servidor ha confirmat
//    que l'ha desada.
// =====================================================================

export const TABLES = ['settings', 'clients', 'jobs', 'visits', 'materials', 'material_catalog'];
const KEY = { settings: 'user_id', material_catalog: 'key' };
export const keyOf = t => KEY[t] || 'id';
const CONFLICT = { settings: 'user_id', material_catalog: 'user_id,key' };
const PAGE = 1000;

// Columnes que s'envien al servidor, amb el seu valor per defecte
const COLUMNS = {
  settings: { user_id: null, business_name: '', owner_name: '', phone: '', email: '', address: '', nif: '', default_hourly_rate: 40, vat_enabled: true, vat_pct: 21, created_at: null },
  clients: { id: null, user_id: null, name: '', phone: '', address: '', nif: '', notes: '', hourly_rate: null, archived: false, is_demo: false, created_at: null },
  jobs: { id: null, user_id: null, client_id: null, title: '', status: 'en_curs', vat_pct: 0, notes: '', archived: false, is_demo: false, status_changed_at: null, created_at: null },
  visits: { id: null, user_id: null, job_id: null, date: null, minutes: 0, hourly_rate: 0, expenses: 0, expenses_label: '', notes: '', archived: false, is_demo: false, created_at: null },
  materials: { id: null, user_id: null, visit_id: null, description: '', quantity: 1, unit: 'u.', unit_price: null, position: 0, is_demo: false, created_at: null },
  material_catalog: { user_id: null, key: null, description: '', unit: 'u.', last_price: null, use_count: 1 },
};

export function normalize(table, row, userId) {
  const cols = COLUMNS[table];
  const out = {};
  for (const [k, def] of Object.entries(cols)) {
    const v = row[k];
    out[k] = v === undefined ? def : v;
  }
  out.user_id = userId;
  if ('created_at' in cols && !out.created_at) out.created_at = new Date().toISOString();
  return out;
}

// ------------------------- Estat en memòria -------------------------
export const data = {};
for (const t of TABLES) data[t] = new Map();
let outbox = [];
let db = null;
let remote = null;   // client de Supabase
let userId = null;
let version = 0;     // augmenta a cada canvi (per refrescar pantalles i índexs)

export const status = {
  online: typeof navigator !== 'undefined' ? navigator.onLine : true,
  syncing: false,
  lastSync: null,
  lastError: null,
  authProblem: false,
};

const listeners = new Set();
export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit(kind = 'data') {
  if (kind === 'data') version++;
  for (const fn of listeners) { try { fn(kind); } catch (e) { console.error(e); } }
}
export const getVersion = () => version;
export const getUserId = () => userId;

// ------------------------- IndexedDB -------------------------
const DB_NAME = 'llibreta-treballs';
function reqP(r) { return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
function txDone(tx) { return new Promise((res, rej) => { tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error || new Error('Transacció cancel·lada')); }); }

function openDB() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => {
      const d = r.result;
      for (const t of TABLES) if (!d.objectStoreNames.contains(t)) d.createObjectStore(t, { keyPath: keyOf(t) });
      if (!d.objectStoreNames.contains('outbox')) d.createObjectStore('outbox', { keyPath: 'seq', autoIncrement: true });
      if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta', { keyPath: 'k' });
      if (!d.objectStoreNames.contains('drafts')) d.createObjectStore('drafts', { keyPath: 'k' });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
    r.onblocked = () => rej(new Error('Tanca les altres pestanyes de l\'aplicació i torna-ho a provar.'));
  });
}
async function ensureDB() { if (!db) db = await openDB(); return db; }

async function idbGet(store, key) { await ensureDB(); return reqP(db.transaction(store).objectStore(store).get(key)); }
async function idbPut(store, val) { await ensureDB(); const tx = db.transaction(store, 'readwrite'); tx.objectStore(store).put(val); return txDone(tx); }
async function idbDel(store, key) { await ensureDB(); const tx = db.transaction(store, 'readwrite'); tx.objectStore(store).delete(key); return txDone(tx); }
async function idbAll(store) { await ensureDB(); return reqP(db.transaction(store).objectStore(store).getAll()); }

/** Esborra totes les dades locals (en tancar la sessió o canviar d'usuari) */
export async function clearLocal() {
  await ensureDB();
  const stores = [...TABLES, 'outbox', 'meta', 'drafts'];
  const tx = db.transaction(stores, 'readwrite');
  for (const s of stores) tx.objectStore(s).clear();
  await txDone(tx);
  for (const t of TABLES) data[t].clear();
  outbox = [];
  emit();
}

export async function hasLocalPending() {
  try { await ensureDB(); return (await idbAll('outbox')).length > 0; } catch { return false; }
}

// ------------------------- Inici -------------------------
export async function init(uid, supabaseClient) {
  remote = supabaseClient;
  await ensureDB();
  const meta = await idbGet('meta', 'user');
  if (meta && meta.v !== uid) await clearLocal();
  userId = uid;
  await idbPut('meta', { k: 'user', v: uid });
  await loadFromIDB();
  const last = await idbGet('meta', 'lastSync');
  status.lastSync = last?.v || null;
}

async function loadFromIDB() {
  for (const t of TABLES) {
    const rows = await idbAll(t);
    data[t].clear();
    for (const r of rows) data[t].set(r[keyOf(t)], r);
  }
  outbox = (await idbAll('outbox')).sort((a, b) => a.seq - b.seq);
  emit();
}

// ------------------------- Escriptura -------------------------
/**
 * Desa un conjunt de canvis de manera atòmica al dispositiu i els posa a la cua
 * per enviar-los al servidor.
 * changes: [{ table, op: 'upsert', row } | { table, op: 'delete', key }]
 */
export async function commit(changes) {
  if (!userId) throw new Error('No hi ha cap sessió iniciada.');
  await ensureDB();
  const tx = db.transaction([...TABLES, 'outbox'], 'readwrite');
  const ob = tx.objectStore('outbox');
  const newOps = [];
  const now = Date.now();
  for (const c of changes) {
    const t = c.table;
    if (!COLUMNS[t]) throw new Error('Taula desconeguda: ' + t);
    if (c.op === 'upsert') {
      const row = normalize(t, c.row, userId);
      const key = row[keyOf(t)];
      const prev = data[t].get(key);
      const local = { ...row, updated_at: prev?.updated_at ?? null, _pending: true };
      tx.objectStore(t).put(local);
      data[t].set(key, local); // memòria actualitzada al moment
      const op = { table: t, op: 'upsert', key, row, ts: now };
      const r = ob.add(op); r.onsuccess = () => { op.seq = r.result; };
      newOps.push(op);
    } else if (c.op === 'delete') {
      tx.objectStore(t).delete(c.key);
      data[t].delete(c.key);
      const op = { table: t, op: 'delete', key: c.key, ts: now };
      const r = ob.add(op); r.onsuccess = () => { op.seq = r.result; };
      newOps.push(op);
    }
  }
  outbox.push(...newOps);
  try {
    await txDone(tx);
  } catch (e) {
    // No s'ha pogut desar al dispositiu: es torna a l'estat anterior
    outbox = outbox.filter(o => !newOps.includes(o));
    await loadFromIDB();
    throw new Error('No s\'ha pogut desar al dispositiu (' + (e?.message || e) + ').');
  }
  emit();
  scheduleSync(150, false);
}

/** Esborra només al dispositiu (sense enviar res): per a fills esborrats en cascada pel servidor */
export async function forgetLocal(list) {
  await ensureDB();
  const tx = db.transaction([...TABLES, 'outbox'], 'readwrite');
  const drop = new Set(list.map(x => x.table + '|' + x.key));
  for (const { table, key } of list) { tx.objectStore(table).delete(key); data[table].delete(key); }
  const removed = outbox.filter(o => drop.has(o.table + '|' + o.key));
  for (const o of removed) if (o.seq != null) tx.objectStore('outbox').delete(o.seq);
  outbox = outbox.filter(o => !removed.includes(o));
  await txDone(tx);
  emit();
}

// ------------------------- Esborranys de formularis -------------------------
export async function saveDraft(k, value) { try { await idbPut('drafts', { k, value, savedAt: Date.now() }); } catch (e) { console.warn(e); } }
export async function getDraft(k) { try { return await idbGet('drafts', k); } catch { return null; } }
export async function deleteDraft(k) { try { await idbDel('drafts', k); } catch { /* res */ } }

// ------------------------- Estat de la cua -------------------------
export function pendingCount() { return outbox.length; }
export function failedOps() { return outbox.filter(o => o.failed); }
export function isPending(table, key) { return outbox.some(o => o.table === table && o.key === key); }

// ------------------------- Sincronització -------------------------
let lock = Promise.resolve();
function locked(fn) { const p = lock.then(fn, fn); lock = p.catch(() => {}); return p; }

let syncTimer = null; let wantPull = false; let queuedRun = null; let queuedPull = false;
/** Programa una sincronització (agrupa crides seguides) */
export function scheduleSync(delay = 300, pullToo = true) {
  wantPull = wantPull || pullToo;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => { sync(); }, delay);
}

/** Envia els canvis pendents i, si cal, descarrega les dades del servidor */
export function sync({ pull } = {}) {
  queuedPull = queuedPull || (pull ?? wantPull);
  wantPull = false;
  if (queuedRun) return queuedRun;
  queuedRun = locked(async () => {
    const p = queuedPull; queuedPull = false; queuedRun = null;
    const r = await doFlush();
    if ((r.ok || r.reason === 'failed') && p) await doPull();
    return r;
  });
  return queuedRun;
}

function classify(res) {
  const { error, status: st } = res;
  if (!error) return { kind: 'ok' };
  const msg = error.message || String(error);
  if (st === 0 || /Failed to fetch|NetworkError|Load failed|fetch|network/i.test(msg) && !error.code) return { kind: 'network', message: msg };
  if (st === 401 || error.code === 'PGRST301' || error.code === 'PGRST303' || /JWT/i.test(msg)) return { kind: 'auth', message: msg };
  return { kind: 'data', message: msg, code: error.code };
}

async function checkSession() {
  try {
    const { data: d, error } = await remote.auth.getSession();
    if (d?.session) { status.authProblem = false; return { ok: true }; }
    if (error && (error.name === 'AuthRetryableFetchError' || error.status === 0)) return { ok: false, kind: 'network' };
    status.authProblem = true;
    return { ok: false, kind: 'auth' };
  } catch (e) {
    return { ok: false, kind: 'network' };
  }
}

function setOnline(v) { if (status.online !== v) { status.online = v; emit('status'); } }

async function sendGroup(group) {
  const t = group[0].table;
  try {
    if (group[0].op === 'upsert') {
      const byKey = new Map();
      for (const o of group) byKey.set(o.key, o.row); // si una fitxa surt dues vegades, s'envia l'última versió
      const rows = [...byKey.values()];
      return classify(await remote.from(t).upsert(rows, { onConflict: CONFLICT[t] || 'id' }));
    }
    const keys = [...new Set(group.map(o => o.key))];
    return classify(await remote.from(t).delete().in(keyOf(t), keys));
  } catch (e) {
    return { kind: 'network', message: e?.message || String(e) };
  }
}

async function removeOps(group) {
  const tx = db.transaction([...TABLES, 'outbox'], 'readwrite');
  for (const o of group) if (o.seq != null) tx.objectStore('outbox').delete(o.seq);
  const done = new Set(group);
  outbox = outbox.filter(o => !done.has(o));
  const touched = new Set();
  for (const o of group) {
    if (o.op !== 'upsert') continue;
    const id = o.table + '|' + o.key;
    if (touched.has(id)) continue;
    touched.add(id);
    if (outbox.some(x => x.table === o.table && x.key === o.key)) continue; // encara hi ha canvis més nous
    const rec = data[o.table].get(o.key);
    if (rec && rec._pending) {
      const upd = { ...rec, _pending: false };
      data[o.table].set(o.key, upd);
      tx.objectStore(o.table).put(upd);
    }
  }
  await txDone(tx);
}

async function markFailed(op, message) {
  op.failed = message || 'Error desconegut';
  if (op.seq != null) await idbPut('outbox', op);
}

async function doFlush() {
  if (!remote) return { ok: false, reason: 'no-remote' };
  if (typeof navigator !== 'undefined' && !navigator.onLine) { setOnline(false); return { ok: false, reason: 'offline' }; }
  const ses = await checkSession();
  if (!ses.ok) { if (ses.kind === 'network') setOnline(false); emit('status'); return { ok: false, reason: ses.kind }; }
  status.syncing = true; emit('status');
  let result = { ok: true };
  try {
    for (let guard = 0; guard < 10000; guard++) {
      const ready = outbox.filter(o => !o.failed && o.seq != null);
      if (!ready.length) break;
      const first = ready[0];
      const group = [first];
      for (let i = 1; i < ready.length && group.length < 200; i++) {
        const o = ready[i];
        if (o.table === first.table && o.op === first.op) group.push(o); else break;
      }
      const res = await sendGroup(group);
      if (res.kind === 'ok') { setOnline(true); await removeOps(group); emit(); continue; }
      if (res.kind === 'network') { setOnline(false); result = { ok: false, reason: 'offline' }; break; }
      if (res.kind === 'auth') { status.authProblem = true; result = { ok: false, reason: 'auth' }; break; }
      // Error de dades: s'aïlla quin canvi falla, perquè els altres es puguin desar
      setOnline(true);
      for (const op of group) {
        const r1 = group.length > 1 ? await sendGroup([op]) : res;
        if (r1.kind === 'ok') await removeOps([op]);
        else if (r1.kind === 'network') { setOnline(false); result = { ok: false, reason: 'offline' }; break; }
        else if (r1.kind === 'auth') { status.authProblem = true; result = { ok: false, reason: 'auth' }; break; }
        else await markFailed(op, r1.message);
      }
      emit();
      if (!result.ok) break;
    }
    if (result.ok && failedOps().length) result = { ok: false, reason: 'failed' };
    status.lastError = result.ok ? null : result.reason;
  } finally {
    status.syncing = false;
    emit('status');
  }
  return result;
}

async function fetchAll(t) {
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const res = await remote.from(t).select('*').order(keyOf(t)).range(from, from + PAGE - 1);
    const c = classify(res);
    if (c.kind !== 'ok') throw Object.assign(new Error(c.message), { kind: c.kind });
    rows.push(...(res.data || []));
    if (!res.data || res.data.length < PAGE) break;
  }
  return rows;
}

async function doPull() {
  if (!remote) return false;
  status.syncing = true; emit('status');
  try {
    const fetched = {};
    for (const t of TABLES) fetched[t] = await fetchAll(t);
    // Les fitxes amb canvis pendents d'enviar es conserven tal com són al dispositiu
    const pendingKeys = new Set(outbox.map(o => o.table + '|' + o.key));
    const tx = db.transaction(TABLES, 'readwrite');
    const next = {};
    for (const t of TABLES) {
      const m = new Map();
      for (const r of fetched[t]) {
        const k = r[keyOf(t)];
        if (!pendingKeys.has(t + '|' + k)) m.set(k, { ...r, _pending: false });
      }
      for (const [k, rec] of data[t]) if (pendingKeys.has(t + '|' + k)) m.set(k, rec);
      const st = tx.objectStore(t);
      st.clear();
      for (const rec of m.values()) st.put(rec);
      next[t] = m;
    }
    await txDone(tx);
    for (const t of TABLES) { data[t].clear(); for (const [k, v] of next[t]) data[t].set(k, v); }
    status.lastSync = new Date().toISOString();
    await idbPut('meta', { k: 'lastSync', v: status.lastSync });
    setOnline(true);
    emit();
    return true;
  } catch (e) {
    if (e.kind === 'network') setOnline(false);
    if (e.kind === 'auth') status.authProblem = true;
    console.warn('No s\'han pogut descarregar les dades:', e.message);
    return false;
  } finally {
    status.syncing = false;
    emit('status');
  }
}

/** Torna a provar els canvis que havien fallat */
export async function retryFailed() {
  for (const o of outbox) if (o.failed) { delete o.failed; if (o.seq != null) await idbPut('outbox', o); }
  emit('status');
  return sync({ pull: true });
}

/** Descarta els canvis que el servidor ha rebutjat i recupera la versió del servidor */
export async function discardFailed() {
  const bad = failedOps();
  const tx = db.transaction(['outbox'], 'readwrite');
  for (const o of bad) tx.objectStore('outbox').delete(o.seq);
  await txDone(tx);
  outbox = outbox.filter(o => !o.failed);
  emit();
  return sync({ pull: true });
}

/** Comprova si el servidor té totes les dades (no hi ha res pendent d'enviar) */
export function allSynced() { return outbox.length === 0; }
