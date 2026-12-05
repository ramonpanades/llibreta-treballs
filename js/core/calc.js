// Càlculs d'imports. Funcions pures (sense DOM ni base de dades): es proven amb Node.
import { round2 } from './format.js';

export const STATUS = {
  en_curs:  { label: 'En curs',                     short: 'En curs' },
  pendent:  { label: 'Acabat, pendent de facturar', short: 'Pendent de facturar' },
  facturat: { label: 'Facturat',                    short: 'Facturat' },
  cobrat:   { label: 'Cobrat',                      short: 'Cobrat' },
};
export const STATUS_ORDER = ['en_curs', 'pendent', 'facturat', 'cobrat'];

/** Import d'una línia de material. null si encara no té preu (pendent de valorar). */
export function lineTotal(m) {
  if (m.unit_price === null || m.unit_price === undefined || m.unit_price === '') return null;
  return round2(Number(m.quantity || 0) * Number(m.unit_price));
}

/** Import de la mà d'obra: minuts × preu/hora, arrodonit a cèntims */
export function laborAmount(minutes, hourlyRate) {
  return round2((Number(minutes) || 0) / 60 * (Number(hourlyRate) || 0));
}

export function emptyTotals() {
  return { minutes: 0, labor: 0, materials: 0, materialsPending: 0, expenses: 0, base: 0, visits: 0 };
}

/** Totals d'una intervenció (sense IVA) */
export function visitTotals(visit, materials = []) {
  const t = emptyTotals();
  t.visits = 1;
  t.minutes = Math.max(0, Math.round(Number(visit.minutes) || 0));
  t.labor = laborAmount(t.minutes, visit.hourly_rate);
  for (const m of materials) {
    const lt = lineTotal(m);
    if (lt === null) t.materialsPending += 1;
    else t.materials = round2(t.materials + lt);
  }
  t.expenses = round2(Number(visit.expenses) || 0);
  t.base = round2(t.labor + t.materials + t.expenses);
  return t;
}

/** Suma diversos totals (sense IVA) */
export function addTotals(a, b) {
  return {
    minutes: a.minutes + b.minutes,
    labor: round2(a.labor + b.labor),
    materials: round2(a.materials + b.materials),
    materialsPending: a.materialsPending + b.materialsPending,
    expenses: round2(a.expenses + b.expenses),
    base: round2(a.base + b.base),
    visits: a.visits + b.visits,
  };
}

/** Aplica l'IVA a uns totals: afegeix vatPct, vat i total */
export function withVat(t, vatPct) {
  const pct = Number(vatPct) || 0;
  const vat = round2(t.base * pct / 100);
  return { ...t, vatPct: pct, vat, total: round2(t.base + vat) };
}

/**
 * Totals d'un treball.
 * visits: intervencions (no arxivades) del treball
 * materialsByVisit: Map visitId -> [materials]
 */
export function jobTotals(job, visits, materialsByVisit) {
  let t = emptyTotals();
  for (const v of visits) t = addTotals(t, visitTotals(v, materialsByVisit.get(v.id) || []));
  return withVat(t, job.vat_pct);
}

/** Preu/hora que s'ha d'aplicar a una intervenció nova */
export function rateFor(client, settings) {
  if (client && client.hourly_rate !== null && client.hourly_rate !== undefined && client.hourly_rate !== '') return Number(client.hourly_rate);
  return Number(settings?.default_hourly_rate) || 0;
}

/** IVA que s'assigna a un treball nou segons la configuració */
export function defaultVatFor(settings) {
  if (!settings || !settings.vat_enabled) return 0;
  return Number(settings.vat_pct) || 0;
}
