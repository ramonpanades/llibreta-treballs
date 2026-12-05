// Còpies de seguretat, exportació CSV, dades d'exemple i esborrat definitiu
import * as store from '../core/store.js';
import * as q from '../core/queries.js';
import { STATUS, lineTotal, defaultVatFor } from '../core/calc.js';
import { buildBackup, validateBackup, planRestore, BACKUP_TABLES } from '../core/backup-core.js';
import { esc, toCSV, formatDate, formatDateTime, round2, todayISO, toISODate, uuid } from '../core/format.js';
import { dialog, confirmBox, downloadFile, toast } from '../ui.js';
import { reportSaved } from './visitForm.js';

const yes = b => (b ? 'Sí' : 'No');
const hours = m => round2((Number(m) || 0) / 60);

// ------------------------- CSV -------------------------
export function visitsCSV(visits) {
  const rows = visits.map(v => {
    const j = q.job(v.job_id); const c = j && q.client(j.client_id); const t = q.visitTotalsOf(v);
    return [formatDate(v.date), c?.name || '', j?.title || '', STATUS[j?.status]?.short || '', hours(v.minutes), round2(v.hourly_rate), t.labor, t.materials, t.materialsPending, t.expenses, v.expenses_label || '', t.base, v.notes || ''];
  });
  return toCSV(['Data', 'Client', 'Treball', 'Estat del treball', 'Hores', 'Preu/hora', 'Mà d\'obra', 'Materials', 'Materials sense preu', 'Desplaçament/altres', 'Concepte despesa', 'Total sense IVA', 'Observacions'], rows);
}

export function clientsCSV() {
  const list = [...q.clients(), ...q.clients({ archived: true })];
  return toCSV(['Nom', 'Telèfon', 'Adreça', 'NIF', 'Preu/hora propi', 'Observacions', 'Arxivat', 'Hores totals', 'Pendent de facturar (IVA inclòs)', 'Facturat per cobrar', 'Cobrat'],
    list.map(c => { const s = q.clientSummary(c.id); return [c.name, c.phone || '', c.address || '', c.nif || '', c.hourly_rate ?? '', c.notes || '', yes(c.archived), hours(s.minutes), s.toInvoice, s.byStatus.facturat, s.byStatus.cobrat]; }));
}

export function jobsCSV() {
  const list = [...store.data.jobs.values()].sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
  return toCSV(['Client', 'Treball', 'Estat', 'Primera visita', 'Última visita', 'Visites', 'Hores', 'Mà d\'obra', 'Materials', 'Materials sense preu', 'Desplaçaments/altres', 'Base imposable', 'IVA %', 'IVA', 'Total', 'A la paperera', 'Notes'],
    list.map(j => {
      const c = q.client(j.client_id); const vs = q.visitsOfJob(j.id); const t = q.jobTotalsOf(j);
      return [c?.name || '', j.title, STATUS[j.status]?.short || j.status, vs[0] ? formatDate(vs[0].date) : '', vs.length ? formatDate(vs[vs.length - 1].date) : '', vs.length, hours(t.minutes), t.labor, t.materials, t.materialsPending, t.expenses, t.base, t.vatPct, t.vat, t.total, yes(j.archived), j.notes || ''];
    }));
}

export function materialsCSV() {
  const rows = [];
  for (const v of [...store.data.visits.values()].sort((a, b) => String(a.date).localeCompare(String(b.date)))) {
    const j = q.job(v.job_id); const c = j && q.client(j.client_id);
    for (const m of q.materialsOfVisit(v.id)) {
      const lt = lineTotal(m);
      rows.push([formatDate(v.date), c?.name || '', j?.title || '', m.description, Number(m.quantity), m.unit, m.unit_price ?? '', lt ?? '', yes(lt === null), yes(v.archived)]);
    }
  }
  return toCSV(['Data', 'Client', 'Treball', 'Material', 'Quantitat', 'Unitat', 'Preu unitari', 'Total', 'Pendent de valorar', 'Intervenció a la paperera'], rows);
}

export function exportCSV(kind) {
  const d = todayISO();
  const map = {
    clients: () => downloadFile(`clients_${d}.csv`, clientsCSV(), 'text/csv;charset=utf-8'),
    treballs: () => downloadFile(`treballs_${d}.csv`, jobsCSV(), 'text/csv;charset=utf-8'),
    intervencions: () => downloadFile(`intervencions_${d}.csv`, visitsCSV([...store.data.visits.values()].filter(v => !v.archived).sort((a, b) => String(a.date).localeCompare(String(b.date)))), 'text/csv;charset=utf-8'),
    materials: () => downloadFile(`materials_${d}.csv`, materialsCSV(), 'text/csv;charset=utf-8'),
  };
  map[kind]();
}

// ------------------------- Còpia JSON -------------------------
export function exportBackup(suffix = '') {
  const tables = {};
  for (const t of BACKUP_TABLES) tables[t] = store.data[t].values();
  const b = buildBackup(tables, { app_version: window.APP_VERSION || '' });
  const now = new Date();
  const name = `copia-llibreta-${toISODate(now)}_${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}${suffix}.json`;
  downloadFile(name, JSON.stringify(b, null, 1), 'application/json');
  try { localStorage.setItem('llibreta-last-backup', now.toISOString()); } catch { /* res */ }
  return name;
}
export function lastBackup() { try { return localStorage.getItem('llibreta-last-backup'); } catch { return null; } }

const TABLE_NAMES = { settings: 'configuració', clients: 'clients', jobs: 'treballs', visits: 'intervencions', materials: 'materials', material_catalog: 'materials recordats' };

export async function restoreFromFile(file) {
  if (!navigator.onLine) { toast('Cal connexió a Internet per restaurar una còpia', 'warn'); return; }
  let obj;
  try { obj = JSON.parse(await file.text()); } catch { toast('El fitxer no és una còpia de seguretat vàlida', 'error'); return; }
  const v = validateBackup(obj);
  if (!v.ok) {
    await dialog({ title: 'No es pot restaurar', html: `<p>${esc(v.error)}</p>${v.problems?.length ? `<ul class="small">${v.problems.slice(0, 8).map(p => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}`, buttons: [{ label: 'D\'acord', value: null, kind: 'primary' }] });
    return;
  }
  // Primer es descarreguen les dades actuals del núvol per comparar correctament
  const r0 = await store.sync({ pull: true });
  if (!r0?.ok && r0?.reason !== 'failed') { toast('No s\'ha pogut connectar amb el núvol. Torna-ho a provar.', 'error'); return; }
  const counts = BACKUP_TABLES.filter(t => t !== 'settings' && v.counts[t]).map(t => `<li>${v.counts[t]} ${TABLE_NAMES[t]}</li>`).join('');
  const r = await dialog({
    title: 'Restaurar la còpia de seguretat', withFields: true,
    html: `<p>Còpia del <b>${esc(formatDateTime(obj.exported_at))}</b> amb:</p><ul>${counts || '<li>cap dada</li>'}</ul>
      <p><b>Afegir el que falta</b> (recomanat): recupera les fitxes que no tens ara i no toca res del que ja hi ha.</p>
      <p><b>Substituir</b>: a més, torna les fitxes que ja existeixen a com estaven a la còpia (perdràs els canvis fets després).</p>
      <label class="check"><input type="checkbox" id="rb-before" checked><span>Descarregar abans una còpia de les dades actuals</span></label>`,
    buttons: [
      { label: 'Afegir el que falta', value: 'merge', kind: 'primary' },
      { label: 'Substituir', value: 'replace', kind: 'danger' },
      { label: 'Cancel·lar', value: null, kind: 'secondary' },
    ],
  });
  if (!r.value) return;
  if (r.value === 'replace' && !await confirmBox('Segur?', 'Les fitxes que existeixen tant a l\'aplicació com a la còpia es substituiran per la versió de la còpia. Vols continuar?', 'Sí, substituir', { danger: true })) return;
  if (r.fields['rb-before']) exportBackup('_abans-de-restaurar');
  const plan = planRestore(obj, store.data, r.value);
  if (!plan.changes.length) { toast('No hi havia res a restaurar: ja tens totes les dades d\'aquesta còpia', 'info', 5000); return; }
  await store.commit(plan.changes);
  await reportSaved('Còpia restaurada');
  const add = BACKUP_TABLES.filter(t => plan.added[t]).map(t => `${plan.added[t]} ${TABLE_NAMES[t]}`).join(', ');
  const rep = BACKUP_TABLES.filter(t => plan.replaced[t]).map(t => `${plan.replaced[t]} ${TABLE_NAMES[t]}`).join(', ');
  await dialog({ title: 'Restauració feta', html: `<p>${add ? 'Afegits: ' + esc(add) + '.' : 'No s\'ha afegit res nou.'}</p>${rep ? `<p>Substituïts: ${esc(rep)}.</p>` : ''}${plan.orphans ? `<p class="small muted">${plan.orphans} fitxes no s'han pogut restaurar perquè els faltava el client, el treball o la intervenció.</p>` : ''}`, buttons: [{ label: 'D\'acord', value: null, kind: 'primary' }] });
}

// ------------------------- Esborrat definitiu d'un client -------------------------
export async function purgeClients(clientIds) {
  const forget = [];
  for (const cid of clientIds) {
    for (const j of [...q.jobsOfClient(cid), ...q.jobsOfClient(cid, { archived: true })]) {
      for (const v of [...q.visitsOfJob(j.id), ...q.visitsOfJob(j.id, { archived: true })]) {
        for (const m of q.materialsOfVisit(v.id)) forget.push({ table: 'materials', key: m.id });
        forget.push({ table: 'visits', key: v.id });
      }
      forget.push({ table: 'jobs', key: j.id });
    }
  }
  // Els fills s'esborren al servidor en cascada; al dispositiu s'esborren directament
  await store.forgetLocal(forget);
  await store.commit(clientIds.map(id => ({ table: 'clients', op: 'delete', key: id })));
}

// ------------------------- Dades d'exemple -------------------------
export function hasDemo() { return [...store.data.clients.values()].some(c => c.is_demo); }

export async function loadDemo() {
  const s = q.settings();
  const vat = defaultVatFor(s);
  const rate = Number(s.default_hourly_rate) || 40;
  const now = new Date().toISOString();
  const day = n => { const d = new Date(); d.setDate(d.getDate() - n); return toISODate(d); };
  const changes = [];
  const C = (name, extra = {}) => { const id = uuid(); changes.push({ table: 'clients', op: 'upsert', row: { id, name, is_demo: true, created_at: now, ...extra } }); return id; };
  const J = (client_id, title, status) => { const id = uuid(); changes.push({ table: 'jobs', op: 'upsert', row: { id, client_id, title, status, vat_pct: vat, is_demo: true, status_changed_at: now, created_at: now } }); return id; };
  const V = (job_id, d, minutes, mats = [], extra = {}) => {
    const id = uuid();
    changes.push({ table: 'visits', op: 'upsert', row: { id, job_id, date: day(d), minutes, hourly_rate: rate, is_demo: true, created_at: now, ...extra } });
    mats.forEach(([description, quantity, unit, unit_price], i) => changes.push({ table: 'materials', op: 'upsert', row: { id: uuid(), visit_id: id, description, quantity, unit, unit_price, position: i, is_demo: true, created_at: now } }));
  };
  const a = C('(Exemple) Maria Puig', { phone: '600 000 001', address: 'C. Major, 12, Igualada' });
  const b = C('(Exemple) Fusteria Soler SL', { phone: '938 000 002', nif: 'B00000000', hourly_rate: 45 });
  const c = C('(Exemple) Joan Vidal');
  const j1 = J(a, 'Reforma del bany', 'en_curs');
  V(j1, 6, 240, [['Tub multicapa 16 mm', 6, 'm', 2.4], ['Colze 16 mm', 4, 'u.', 1.8]], { expenses: 10, expenses_label: 'Desplaçament' });
  V(j1, 2, 180, [['Aixeta monocomandament', 1, 'u.', null]]);
  const j2 = J(b, 'Instal·lació d\'endolls', 'pendent');
  V(j2, 9, 150, [['Cable elèctric 2,5 mm²', 10, 'm', 1.2], ['Endoll', 2, 'u.', 8.5], ['Interruptor', 1, 'u.', 6]]);
  const j3 = J(c, 'Canvi d\'escalfador', 'facturat');
  V(j3, 20, 120, [['Escalfador elèctric 80 l', 1, 'u.', 289]]);
  const j4 = J(a, 'Reparació de fuita d\'aigua', 'cobrat');
  V(j4, 35, 45);
  await store.commit(changes);
  await reportSaved('Dades d\'exemple carregades');
}

export async function deleteDemo() {
  const ids = [...store.data.clients.values()].filter(c => c.is_demo).map(c => c.id);
  if (!ids.length) return;
  await purgeClients(ids);
  await reportSaved('Dades d\'exemple esborrades');
}

