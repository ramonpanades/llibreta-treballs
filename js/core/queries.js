// Consultes sobre les dades en memòria (ràpides: tot és local).
import { data, getVersion, getUserId } from './store.js';
import { visitTotals, jobTotals, emptyTotals, addTotals, withVat } from './calc.js';
import { fold, round2 } from './format.js';

let cache = { v: -1 };
function idx() {
  if (cache.v === getVersion()) return cache;
  const jobsByClient = new Map(), visitsByJob = new Map(), matsByVisit = new Map();
  for (const j of data.jobs.values()) push(jobsByClient, j.client_id, j);
  for (const v of data.visits.values()) push(visitsByJob, v.job_id, v);
  for (const m of data.materials.values()) push(matsByVisit, m.visit_id, m);
  for (const list of matsByVisit.values()) list.sort((a, b) => (a.position - b.position) || String(a.created_at).localeCompare(String(b.created_at)));
  for (const list of visitsByJob.values()) list.sort(byDateAsc);
  cache = { v: getVersion(), jobsByClient, visitsByJob, matsByVisit, jobTotals: new Map() };
  return cache;
}
function push(map, k, v) { let l = map.get(k); if (!l) map.set(k, l = []); l.push(v); }
export const byDateAsc = (a, b) => String(a.date).localeCompare(String(b.date)) || String(a.created_at).localeCompare(String(b.created_at));
export const byDateDesc = (a, b) => byDateAsc(b, a);

export const DEFAULT_SETTINGS = { business_name: '', owner_name: '', phone: '', email: '', address: '', nif: '', default_hourly_rate: 40, vat_enabled: true, vat_pct: 21 };
export function settings() { return data.settings.get(getUserId()) || { ...DEFAULT_SETTINGS, user_id: getUserId(), _missing: true }; }

export const client = id => data.clients.get(id);
export const job = id => data.jobs.get(id);
export const visit = id => data.visits.get(id);

export function clients({ archived = false } = {}) {
  return [...data.clients.values()].filter(c => !!c.archived === archived).sort((a, b) => a.name.localeCompare(b.name, 'ca'));
}
export function searchClients(text, { archived = false } = {}) {
  const q = fold(text);
  const list = clients({ archived });
  if (!q) return list;
  const words = q.split(' ');
  return list.filter(c => {
    const hay = fold([c.name, c.phone, c.address, c.nif].join(' '));
    return words.every(w => hay.includes(w));
  }).sort((a, b) => (fold(a.name).startsWith(q) ? 0 : 1) - (fold(b.name).startsWith(q) ? 0 : 1));
}

/** Clients amb intervencions més recents primer */
export function recentClients(n = 6) {
  const last = new Map();
  for (const v of data.visits.values()) {
    if (v.archived) continue;
    const j = data.jobs.get(v.job_id); if (!j) continue;
    const k = String(v.date) + String(v.created_at);
    if (!last.has(j.client_id) || last.get(j.client_id) < k) last.set(j.client_id, k);
  }
  const list = clients();
  list.sort((a, b) => (last.get(b.id) || String(b.created_at)).localeCompare(last.get(a.id) || String(a.created_at)));
  return list.slice(0, n);
}

export function jobsOfClient(clientId, { archived = false } = {}) {
  return (idx().jobsByClient.get(clientId) || []).filter(j => !!j.archived === archived)
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
}
export function visitsOfJob(jobId, { archived = false } = {}) {
  return (idx().visitsByJob.get(jobId) || []).filter(v => !!v.archived === archived);
}
export function materialsOfVisit(visitId) { return idx().matsByVisit.get(visitId) || []; }
export function materialsMap() { return idx().matsByVisit; }

export function visitTotalsOf(v) { return visitTotals(v, materialsOfVisit(v.id)); }

/** Totals d'un treball (amb IVA). Només compta intervencions no arxivades. */
export function jobTotalsOf(j) {
  const c = idx();
  let t = c.jobTotals.get(j.id);
  if (!t) { t = jobTotals(j, visitsOfJob(j.id), c.matsByVisit); c.jobTotals.set(j.id, t); }
  return t;
}

/** Totals d'un client: hores, imports i imports per estat */
export function clientSummary(clientId) {
  let all = emptyTotals();
  const byStatus = { en_curs: 0, pendent: 0, facturat: 0, cobrat: 0 };
  let pendingValuation = 0;
  for (const j of jobsOfClient(clientId)) {
    const t = jobTotalsOf(j);
    all = addTotals(all, t);
    byStatus[j.status] = round2(byStatus[j.status] + t.total);
    pendingValuation += t.materialsPending;
  }
  return { ...all, byStatus, toInvoice: round2(byStatus.en_curs + byStatus.pendent), pendingValuation };
}

/** Intervencions (no arxivades, de treballs no arxivats) entre dues dates ISO, ambdues incloses */
export function visitsBetween(from, to) {
  return [...data.visits.values()].filter(v => {
    if (v.archived) return false;
    if (from && v.date < from) return false;
    if (to && v.date > to) return false;
    const j = data.jobs.get(v.job_id);
    return j && !j.archived;
  }).sort(byDateDesc);
}

export function recentVisits(n = 8) {
  return visitsBetween(null, null).sort((a, b) =>
    String(b.date).localeCompare(String(a.date)) || String(b.created_at).localeCompare(String(a.created_at))).slice(0, n);
}

/** Resum d'un període: hores i imports. Els imports per estat inclouen IVA. */
export function periodSummary(from, to) {
  let t = emptyTotals();
  const byStatus = { en_curs: 0, pendent: 0, facturat: 0, cobrat: 0 };
  for (const v of visitsBetween(from, to)) {
    const vt = visitTotalsOf(v);
    t = addTotals(t, vt);
    const j = data.jobs.get(v.job_id);
    const withV = withVat(vt, j.vat_pct);
    byStatus[j.status] = round2(byStatus[j.status] + withV.total);
  }
  return { ...t, byStatus };
}

export function minutesBetween(from, to) {
  return visitsBetween(from, to).reduce((s, v) => s + (Number(v.minutes) || 0), 0);
}

/** Treballs actius amb un estat determinat, agrupats per client */
export function jobsByStatusGrouped(statuses) {
  const groups = new Map();
  for (const j of data.jobs.values()) {
    if (j.archived || !statuses.includes(j.status)) continue;
    const c = data.clients.get(j.client_id);
    if (!c) continue;
    push(groups, c.id, j);
  }
  return [...groups.entries()].map(([cid, jobs]) => {
    const c = data.clients.get(cid);
    const totals = jobs.map(j => jobTotalsOf(j));
    return {
      client: c,
      jobs: jobs.sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))),
      total: round2(totals.reduce((s, t) => s + t.total, 0)),
      pendingValuation: totals.reduce((s, t) => s + t.materialsPending, 0),
    };
  }).sort((a, b) => a.client.name.localeCompare(b.client.name, 'ca'));
}

export function countJobs(status) {
  let n = 0;
  for (const j of data.jobs.values()) if (!j.archived && j.status === status) n++;
  return n;
}

/** Materials sense preu (pendents de valorar) en intervencions actives */
export function unpricedMaterials() {
  const out = [];
  for (const m of data.materials.values()) {
    if (m.unit_price !== null && m.unit_price !== undefined) continue;
    const v = data.visits.get(m.visit_id); if (!v || v.archived) continue;
    const j = data.jobs.get(v.job_id); if (!j || j.archived) continue;
    out.push({ m, v, j, c: data.clients.get(j.client_id) });
  }
  return out.sort((a, b) => byDateDesc(a.v, b.v));
}

/** Suggeriments de materials ja utilitzats */
export function suggestMaterials(text, limit = 6) {
  const q = fold(text);
  if (!q) return [];
  const list = [...data.material_catalog.values()].map(c => ({ c, f: fold(c.description) })).filter(x => x.f.includes(q));
  list.sort((a, b) => (a.f.startsWith(q) ? 0 : 1) - (b.f.startsWith(q) ? 0 : 1) || (b.c.use_count || 0) - (a.c.use_count || 0) || a.f.localeCompare(b.f));
  return list.slice(0, limit).map(x => x.c);
}

/** Materials usats per a un client (agregats per descripció) */
export function materialsOfClient(clientId) {
  const agg = new Map();
  for (const j of jobsOfClient(clientId)) for (const v of visitsOfJob(j.id)) for (const m of materialsOfVisit(v.id)) {
    const k = fold(m.description) + '|' + m.unit;
    let a = agg.get(k);
    if (!a) agg.set(k, a = { description: m.description, unit: m.unit, quantity: 0, total: 0, pending: 0 });
    a.quantity = Math.round((a.quantity + Number(m.quantity)) * 1000) / 1000;
    if (m.unit_price === null || m.unit_price === undefined) a.pending++;
    else a.total = round2(a.total + round2(Number(m.quantity) * Number(m.unit_price)));
  }
  return [...agg.values()].sort((a, b) => a.description.localeCompare(b.description, 'ca'));
}

/** Títols de treballs utilitzats sovint (per suggerir) */
export function frequentJobTitles(limit = 6) {
  const count = new Map();
  for (const j of data.jobs.values()) { const k = j.title.trim(); count.set(k, (count.get(k) || 0) + 1); }
  return [...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit).map(x => x[0]);
}
