// Funcions pures de format i conversió (sense DOM). Es poden provar amb Node.

const moneyFmt = new Intl.NumberFormat('ca-ES', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const numFmtCache = new Map();

/** 12.5 -> "12,50 €" */
export function money(n) {
  return moneyFmt.format(Number(n) || 0);
}

/** Número amb coma decimal i fins a `max` decimals: 1.5 -> "1,5" */
export function num(n, max = 3) {
  if (n === null || n === undefined || n === '') return '';
  let f = numFmtCache.get(max);
  if (!f) { f = new Intl.NumberFormat('ca-ES', { maximumFractionDigits: max, useGrouping: false }); numFmtCache.set(max, f); }
  return f.format(Number(n));
}

/** Número amb 2 decimals fixos i coma, per a camps i CSV: 1.2 -> "1,20" */
export function dec2(n) {
  if (n === null || n === undefined || n === '') return '';
  return (Math.round(Number(n) * 100) / 100).toFixed(2).replace('.', ',');
}

/**
 * Converteix el que escriu l'usuari en un número.
 * Accepta "1,20", "1.20", "1.234,50", " 12 € ". Retorna null si és buit o no vàlid.
 */
export function parseNum(input) {
  if (input === null || input === undefined) return null;
  if (typeof input === 'number') return Number.isFinite(input) ? input : null;
  let s = String(input).trim().replace(/[€\s ]/g, '');
  if (s === '') return null;
  if (s.includes(',') && s.includes('.')) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(',', '.');
  if (!/^-?\d*\.?\d+$/.test(s) && !/^-?\d+\.$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Arrodoneix a cèntims evitant errors de coma flotant (1.005 -> 1.01) */
export function round2(n) {
  const x = Number(n) || 0;
  return Math.round((x + Math.sign(x) * Number.EPSILON) * 100) / 100;
}

/** Data ISO (AAAA-MM-DD) d'avui segons l'hora local del dispositiu */
export function todayISO(d = new Date()) {
  return toISODate(d);
}
export function toISODate(d) {
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
export function fromISODate(iso) {
  const [y, m, d] = String(iso).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}
export function isISODate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s))) return false;
  const d = fromISODate(s);
  return toISODate(d) === s;
}

/** "2026-11-27" -> "27/11/2026" */
export function formatDate(iso) {
  if (!iso) return '';
  const s = String(iso).slice(0, 10);
  const [y, m, d] = s.split('-');
  if (!y || !m || !d) return '';
  return `${d}/${m}/${y}`;
}

/** "27/11/2026" -> "2026-11-27" (o null) */
export function parseDMY(s) {
  const m = String(s || '').trim().match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (!m) return null;
  const iso = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return isISODate(iso) ? iso : null;
}

/** Data i hora d'un timestamp: "27/11/2026 17:05" */
export function formatDateTime(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  if (isNaN(d)) return '';
  return `${formatDate(toISODate(d))} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

const DIES = ['dg.', 'dl.', 'dt.', 'dc.', 'dj.', 'dv.', 'ds.'];
const DIES_LLARGS = ['diumenge', 'dilluns', 'dimarts', 'dimecres', 'dijous', 'divendres', 'dissabte'];
/** "dv. 27/11/2026" */
export function formatDateShortDay(iso) {
  if (!iso) return '';
  return `${DIES[fromISODate(iso).getDay()]} ${formatDate(iso)}`;
}
export function weekdayName(iso) {
  return DIES_LLARGS[fromISODate(iso).getDay()];
}

/** Minuts -> "1 h 30 min", "45 min", "2 h", "0 min" */
export function formatMinutes(min) {
  const m = Math.max(0, Math.round(Number(min) || 0));
  const h = Math.floor(m / 60), r = m % 60;
  if (h && r) return `${h} h ${r} min`;
  if (h) return `${h} h`;
  return `${r} min`;
}

/** Minuts -> hores decimals amb coma: 90 -> "1,50" */
export function hoursDecimal(min) {
  return dec2((Number(min) || 0) / 60);
}

/** Dilluns de la setmana de la data */
export function startOfWeek(d = new Date()) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const dow = (x.getDay() + 6) % 7; // 0 = dilluns
  x.setDate(x.getDate() - dow);
  return x;
}
export function endOfWeek(d = new Date()) {
  const x = startOfWeek(d);
  x.setDate(x.getDate() + 6);
  return x;
}
export function startOfMonth(d = new Date()) { return new Date(d.getFullYear(), d.getMonth(), 1); }
export function endOfMonth(d = new Date()) { return new Date(d.getFullYear(), d.getMonth() + 1, 0); }
export function startOfYear(d = new Date()) { return new Date(d.getFullYear(), 0, 1); }
export function endOfYear(d = new Date()) { return new Date(d.getFullYear(), 11, 31); }

const MESOS = ['gener', 'febrer', 'març', 'abril', 'maig', 'juny', 'juliol', 'agost', 'setembre', 'octubre', 'novembre', 'desembre'];
export function monthName(i) { return MESOS[i]; }

/** Text sense accents i en minúscules, per cercar */
export function fold(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Clau única per a la memòria de materials */
export function materialKey(desc) {
  return String(desc || '').toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 200);
}

/** Escapa text per inserir-lo en HTML (evita injecció de codi) */
export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** Identificador únic generat al dispositiu (permet treballar sense connexió sense duplicats) */
export function uuid() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const b = new Uint8Array(16);
  globalThis.crypto.getRandomValues(b);
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
export function isUUID(s) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(s));
}

/**
 * CSV compatible amb Excel en català/castellà: separador «;», decimals amb coma,
 * codificació UTF-8 amb BOM perquè els accents es vegin bé.
 * rows: array d'arrays de valors (ja formatats com a text o números).
 */
export function toCSV(headers, rows) {
  const cell = v => {
    if (v === null || v === undefined) return '';
    let s = typeof v === 'number' ? String(v).replace('.', ',') : String(v);
    // Evita que Excel interpreti fórmules introduïdes com a text
    if (/^[=@]/.test(s) && typeof v !== 'number') s = "'" + s;
    if (/[;"\n\r]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  };
  const lines = [headers.map(cell).join(';'), ...rows.map(r => r.map(cell).join(';'))];
  return '﻿' + lines.join('\r\n') + '\r\n';
}
