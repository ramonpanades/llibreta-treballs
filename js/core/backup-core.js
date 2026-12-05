// Còpies de seguretat: format JSON independent del proveïdor de base de dades.
// Funcions pures: es proven amb Node.
import { isUUID, isISODate } from './format.js';
import { STATUS_ORDER } from './calc.js';

export const BACKUP_APP = 'llibreta-treballs';
export const BACKUP_FORMAT = 1;
export const BACKUP_TABLES = ['settings', 'clients', 'jobs', 'visits', 'materials', 'material_catalog'];

const PRIVATE_FIELDS = ['user_id', '_pending'];

function clean(row) {
  const o = {};
  for (const [k, v] of Object.entries(row)) if (!PRIVATE_FIELDS.includes(k)) o[k] = v;
  return o;
}

/** data: { table: Iterable<row> } */
export function buildBackup(data, extra = {}) {
  const tables = {};
  for (const t of BACKUP_TABLES) tables[t] = [...(data[t] || [])].map(clean);
  return {
    app: BACKUP_APP,
    format: BACKUP_FORMAT,
    exported_at: new Date().toISOString(),
    description: 'Còpia de seguretat de la Llibreta de treballs. Fitxer JSON estàndard: conté tots els clients, treballs, intervencions i materials.',
    ...extra,
    tables,
  };
}

const isStr = v => typeof v === 'string';
const isNum = v => typeof v === 'number' && Number.isFinite(v);
const isNumOrNull = v => v === null || v === undefined || isNum(v);

// Cada validador retorna una llista de [condició, missatge d'error]
const VALIDATORS = {
  settings: r => [[r && typeof r === 'object', 'configuració no vàlida']],
  clients: r => [
    [isUUID(r.id), 'id no vàlid'],
    [isStr(r.name) && r.name.trim() !== '', 'client sense nom'],
    [isNumOrNull(r.hourly_rate), 'preu/hora no vàlid'],
  ],
  jobs: r => [
    [isUUID(r.id), 'id no vàlid'],
    [isUUID(r.client_id), 'client no vàlid'],
    [isStr(r.title) && r.title.trim() !== '', 'treball sense descripció'],
    [STATUS_ORDER.includes(r.status), 'estat no vàlid'],
    [isNumOrNull(r.vat_pct), 'IVA no vàlid'],
  ],
  visits: r => [
    [isUUID(r.id), 'id no vàlid'],
    [isUUID(r.job_id), 'treball no vàlid'],
    [isISODate(r.date), 'data no vàlida'],
    [Number.isInteger(r.minutes) && r.minutes >= 0 && r.minutes <= 1440, 'minuts no vàlids'],
    [isNumOrNull(r.hourly_rate) && isNumOrNull(r.expenses), 'import no vàlid'],
  ],
  materials: r => [
    [isUUID(r.id), 'id no vàlid'],
    [isUUID(r.visit_id), 'intervenció no vàlida'],
    [isStr(r.description) && r.description.trim() !== '', 'material sense descripció'],
    [isNum(r.quantity) && r.quantity > 0, 'quantitat no vàlida'],
    [r.unit_price === null || r.unit_price === undefined || (isNum(r.unit_price) && r.unit_price >= 0), 'preu no vàlid'],
  ],
  material_catalog: r => [
    [isStr(r.key) && r.key !== '', 'clau no vàlida'],
    [isStr(r.description) && r.description.trim() !== '', 'descripció no vàlida'],
  ],
};
function firstProblem(t, r) {
  if (!r || typeof r !== 'object') return 'fila buida';
  const bad = VALIDATORS[t](r).find(([ok]) => !ok);
  return bad ? bad[1] : null;
}

/** Comprova el fitxer. Retorna { ok, error?, counts, problems[] } */
export function validateBackup(obj) {
  if (!obj || typeof obj !== 'object') return { ok: false, error: 'El fitxer no és una còpia de seguretat vàlida.' };
  if (obj.app !== BACKUP_APP || !obj.tables || typeof obj.tables !== 'object') return { ok: false, error: 'Aquest fitxer no és una còpia de seguretat de la Llibreta de treballs.' };
  if (Number(obj.format) > BACKUP_FORMAT) return { ok: false, error: 'Aquesta còpia s\'ha fet amb una versió més nova de l\'aplicació. Actualitza l\'aplicació abans de restaurar-la.' };
  const counts = {}; const problems = [];
  for (const t of BACKUP_TABLES) {
    const rows = obj.tables[t] ?? [];
    if (!Array.isArray(rows)) return { ok: false, error: `La secció «${t}» del fitxer no és vàlida.` };
    counts[t] = rows.length;
    rows.forEach((r, i) => {
      const res = firstProblem(t, r);
      if (res) problems.push(`${t} #${i + 1}: ${res}`);
    });
  }
  return { ok: problems.length === 0, error: problems.length ? 'El fitxer té dades incorrectes i no es pot restaurar.' : undefined, counts, problems };
}

const KEY = { settings: null, material_catalog: 'key' };
const keyOf = t => KEY[t] === undefined ? 'id' : KEY[t];
const PARENT = { jobs: ['client_id', 'clients'], visits: ['job_id', 'jobs'], materials: ['visit_id', 'visits'] };

/**
 * Prepara la restauració.
 * existing: { table: Map(key -> row) } amb les dades actuals
 * mode: 'merge'  -> només afegeix el que falta (no toca res del que ja hi ha)
 *       'replace'-> a més, substitueix les fitxes que tenen el mateix identificador
 * Retorna { changes: [{table, op:'upsert', row}], added, replaced, skipped, orphans }
 */
export function planRestore(backup, existing, mode = 'merge') {
  const changes = []; const added = {}; const replaced = {}; const skipped = {}; let orphans = 0;
  const known = {};
  for (const t of BACKUP_TABLES) {
    known[t] = new Set(existing[t] ? existing[t].keys() : []);
    added[t] = 0; replaced[t] = 0; skipped[t] = 0;
  }
  for (const t of BACKUP_TABLES) {
    const rows = backup.tables[t] || [];
    if (t === 'settings') {
      const row = rows[0];
      if (!row) continue;
      const hasSettings = existing.settings && existing.settings.size > 0;
      if (!hasSettings || mode === 'replace') { changes.push({ table: t, op: 'upsert', row: clean(row) }); hasSettings ? replaced[t]++ : added[t]++; }
      else skipped[t]++;
      continue;
    }
    const k = keyOf(t);
    const seen = new Set();
    for (const r of rows) {
      const key = r[k];
      if (seen.has(key)) { skipped[t]++; continue; } // duplicat dins del mateix fitxer
      seen.add(key);
      if (PARENT[t]) {
        const [fk, parentTable] = PARENT[t];
        if (!known[parentTable].has(r[fk])) { orphans++; skipped[t]++; continue; }
      }
      const exists = known[t].has(key);
      if (exists && mode !== 'replace') { skipped[t]++; continue; }
      changes.push({ table: t, op: 'upsert', row: clean(r) });
      exists ? replaced[t]++ : added[t]++;
      known[t].add(key);
    }
  }
  return { changes, added, replaced, skipped, orphans };
}
