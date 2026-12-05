// Proves automàtiques dels càlculs, formats i còpies de seguretat.
// Execució:  node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as f from '../js/core/format.js';
import * as c from '../js/core/calc.js';
import * as b from '../js/core/backup-core.js';

const nb = s => s.replace(/ | /g, ' ');

test('format d\'imports en euros', () => {
  assert.equal(nb(f.money(12)), '12,00 €');
  assert.equal(nb(f.money(1.2)), '1,20 €');
  assert.equal(nb(f.money(0)), '0,00 €');
  assert.match(nb(f.money(12345.678)), /^12\.?345,68 €$/);
});

test('dates en format DD/MM/AAAA', () => {
  assert.equal(f.formatDate('2026-11-27'), '27/11/2026');
  assert.equal(f.parseDMY('7/3/2026'), '2026-03-07');
  assert.equal(f.parseDMY('31/02/2026'), null);
  assert.equal(f.isISODate('2026-02-29'), false);
  assert.equal(f.isISODate('2028-02-29'), true);
  assert.equal(f.formatDateShortDay('2026-11-27'), 'dv. 27/11/2026');
});

test('lectura de números escrits a mà', () => {
  assert.equal(f.parseNum('1,20'), 1.2);
  assert.equal(f.parseNum('1.20'), 1.2);
  assert.equal(f.parseNum('1.234,50'), 1234.5);
  assert.equal(f.parseNum(' 12 € '), 12);
  assert.equal(f.parseNum(''), null);
  assert.equal(f.parseNum('abc'), null);
  assert.equal(f.parseNum('1,2,3'), null);
});

test('hores en text', () => {
  assert.equal(f.formatMinutes(30), '30 min');
  assert.equal(f.formatMinutes(60), '1 h');
  assert.equal(f.formatMinutes(90), '1 h 30 min');
  assert.equal(f.formatMinutes(165), '2 h 45 min');
  assert.equal(f.formatMinutes(0), '0 min');
  assert.equal(f.hoursDecimal(90), '1,50');
});

test('arrodoniment a cèntims', () => {
  assert.equal(f.round2(1.005), 1.01);
  assert.equal(f.round2(0.1 + 0.2), 0.3);
  assert.equal(f.round2(2.675), 2.68);
});

test('setmana comença en dilluns', () => {
  const d = new Date(2026, 10, 29); // diumenge 29/11/2026
  assert.equal(f.toISODate(f.startOfWeek(d)), '2026-11-23');
  assert.equal(f.toISODate(f.endOfWeek(d)), '2026-11-29');
});

test('CSV compatible amb Excel', () => {
  const csv = f.toCSV(['Nom', 'Import'], [['Puig; Maria', 12.5], ['"Cometes"', 3], ['=SUMA(A1)', 1]]);
  assert.ok(csv.startsWith('﻿'));
  const lines = csv.slice(1).trim().split('\r\n');
  assert.equal(lines[0], 'Nom;Import');
  assert.equal(lines[1], '"Puig; Maria";12,5');
  assert.equal(lines[2], '"""Cometes""";3');
  assert.equal(lines[3], "'=SUMA(A1);1");
});

test('escapament d\'HTML', () => {
  assert.equal(f.esc('<img src=x onerror="a">'), '&lt;img src=x onerror=&quot;a&quot;&gt;');
});

test('import de línies de material', () => {
  assert.equal(c.lineTotal({ quantity: 10, unit_price: 1.2 }), 12);
  assert.equal(c.lineTotal({ quantity: 2, unit_price: 8.5 }), 17);
  assert.equal(c.lineTotal({ quantity: 3, unit_price: null }), null);   // pendent de valorar
  assert.equal(c.lineTotal({ quantity: 3, unit_price: 0 }), 0);         // gratuït (no és pendent)
});

test('totals d\'una intervenció (exemple de l\'enunciat)', () => {
  const v = { minutes: 90, hourly_rate: 40, expenses: 10 };
  const mats = [
    { quantity: 10, unit_price: 1.2 },
    { quantity: 2, unit_price: 8.5 },
    { quantity: 1, unit_price: 6 },
    { quantity: 1, unit_price: null },
  ];
  const t = c.visitTotals(v, mats);
  assert.equal(t.labor, 60);
  assert.equal(t.materials, 35);
  assert.equal(t.materialsPending, 1);
  assert.equal(t.expenses, 10);
  assert.equal(t.base, 105);
});

test('totals d\'un treball amb diverses visites i IVA', () => {
  const job = { vat_pct: 21 };
  const visits = [{ id: 'a', minutes: 90, hourly_rate: 40, expenses: 0 }, { id: 'b', minutes: 45, hourly_rate: 35, expenses: 12.5 }];
  const mats = new Map([['a', [{ quantity: 10, unit_price: 1.2 }]], ['b', [{ quantity: 1, unit_price: 6 }]]]);
  const t = c.jobTotals(job, visits, mats);
  assert.equal(t.minutes, 135);
  assert.equal(t.labor, 86.25);        // 60 + 26,25
  assert.equal(t.materials, 18);
  assert.equal(t.expenses, 12.5);
  assert.equal(t.base, 116.75);
  assert.equal(t.vat, 24.52);          // 116,75 × 21 % = 24,5175
  assert.equal(t.total, 141.27);
});

test('treball sense IVA', () => {
  const t = c.jobTotals({ vat_pct: 0 }, [{ id: 'a', minutes: 60, hourly_rate: 30, expenses: 0 }], new Map());
  assert.equal(t.vat, 0);
  assert.equal(t.total, 30);
});

test('preu per hora: client, general i canvis de tarifa', () => {
  const s = { default_hourly_rate: 40 };
  assert.equal(c.rateFor({ hourly_rate: null }, s), 40);
  assert.equal(c.rateFor({ hourly_rate: 45 }, s), 45);
  assert.equal(c.rateFor({ hourly_rate: 0 }, s), 0);
  assert.equal(c.rateFor(null, s), 40);
  // La intervenció guarda el seu preu: canviar la configuració no altera l'import
  const v = { minutes: 60, hourly_rate: c.rateFor(null, s), expenses: 0 };
  s.default_hourly_rate = 50;
  assert.equal(c.visitTotals(v, []).labor, 40);
});

test('IVA per defecte segons la configuració', () => {
  assert.equal(c.defaultVatFor({ vat_enabled: true, vat_pct: 21 }), 21);
  assert.equal(c.defaultVatFor({ vat_enabled: false, vat_pct: 21 }), 0);
});

// ---------------- Còpies de seguretat ----------------
const U = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
function sampleBackup() {
  return b.buildBackup({
    settings: [{ user_id: 'x', business_name: 'Prova', default_hourly_rate: 40, vat_enabled: true, vat_pct: 21 }],
    clients: [{ id: U(1), user_id: 'x', name: 'Maria', _pending: true }],
    jobs: [{ id: U(2), client_id: U(1), title: 'Bany', status: 'en_curs', vat_pct: 21 }],
    visits: [{ id: U(3), job_id: U(2), date: '2026-11-20', minutes: 90, hourly_rate: 40, expenses: 0 }],
    materials: [{ id: U(4), visit_id: U(3), description: 'Tub', quantity: 2, unit: 'm', unit_price: null }],
    material_catalog: [{ key: 'tub', description: 'Tub', unit: 'm', last_price: 2 }],
  });
}

test('la còpia no conté identificadors interns ni camps temporals', () => {
  const bk = sampleBackup();
  assert.equal(bk.app, 'llibreta-treballs');
  assert.equal(bk.tables.clients[0].user_id, undefined);
  assert.equal(bk.tables.clients[0]._pending, undefined);
  assert.equal(b.validateBackup(JSON.parse(JSON.stringify(bk))).ok, true);
});

test('es rebutgen fitxers que no són còpies o tenen errors', () => {
  assert.equal(b.validateBackup({ hola: 1 }).ok, false);
  const bk = sampleBackup();
  bk.tables.visits[0].minutes = -5;
  const v = b.validateBackup(bk);
  assert.equal(v.ok, false);
  assert.match(v.problems[0], /minuts/);
});

test('restaurar «afegir el que falta» no duplica ni sobreescriu', () => {
  const bk = sampleBackup();
  const empty = Object.fromEntries(b.BACKUP_TABLES.map(t => [t, new Map()]));
  const p1 = b.planRestore(bk, empty, 'merge');
  assert.equal(p1.added.clients, 1);
  assert.equal(p1.added.materials, 1);
  assert.equal(p1.changes[0].table, 'settings');           // ordre correcte: pares abans que fills
  assert.deepEqual(p1.changes.map(x => x.table), ['settings', 'clients', 'jobs', 'visits', 'materials', 'material_catalog']);
  // Si ja existeix tot, no es fa res
  const full = {
    settings: new Map([['x', {}]]), clients: new Map([[U(1), { name: 'Maria modificada' }]]), jobs: new Map([[U(2), {}]]),
    visits: new Map([[U(3), {}]]), materials: new Map([[U(4), {}]]), material_catalog: new Map([['tub', {}]]),
  };
  const p2 = b.planRestore(bk, full, 'merge');
  assert.equal(p2.changes.length, 0);
  // Mode substituir: torna les fitxes a la versió de la còpia
  const p3 = b.planRestore(bk, full, 'replace');
  assert.equal(p3.replaced.clients, 1);
});

test('restaurar ignora fitxes òrfenes i duplicats dins del fitxer', () => {
  const bk = sampleBackup();
  bk.tables.visits.push({ id: U(9), job_id: U(99), date: '2026-11-21', minutes: 30 });
  bk.tables.clients.push({ ...bk.tables.clients[0] });
  const empty = Object.fromEntries(b.BACKUP_TABLES.map(t => [t, new Map()]));
  const p = b.planRestore(bk, empty, 'merge');
  assert.equal(p.orphans, 1);
  assert.equal(p.added.clients, 1);
  assert.equal(p.added.visits, 1);
});
