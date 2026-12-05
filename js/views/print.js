// Vistes preparades per imprimir o desar com a PDF (des del diàleg d'impressió del navegador)
import { route } from '../app.js';
import * as q from '../core/queries.js';
import { STATUS, visitTotals, lineTotal } from '../core/calc.js';
import { esc, money, num, formatMinutes, formatDate, formatDateShortDay, formatDateTime } from '../core/format.js';
import { icon } from '../icons.js';
import { $ } from '../ui.js';
import { periodFromQuery, filterVisits, totalsOf } from './summary.js';

function businessHeader(title, subtitle = '') {
  const s = q.settings();
  const lines = [s.owner_name, s.nif ? 'NIF: ' + s.nif : '', s.address, [s.phone, s.email].filter(Boolean).join(' · ')].filter(Boolean);
  return `<header class="doc-head">
    <div><div class="doc-business">${esc(s.business_name || s.owner_name || 'Llibreta de treballs')}</div>${lines.map(l => `<div>${esc(l)}</div>`).join('')}</div>
    <div class="doc-title"><h1>${esc(title)}</h1>${subtitle ? `<div>${esc(subtitle)}</div>` : ''}<div class="muted">Imprès el ${esc(formatDateTime(new Date().toISOString()))}</div></div>
  </header>`;
}

function toolbar(back) {
  return `<div class="print-toolbar no-print">
    <a class="btn secondary" href="${esc(back)}">${icon('back')} Tornar</a>
    <button class="btn primary big" type="button" id="do-print">${icon('print')} Imprimir o desar en PDF</button>
    <p class="muted small">Per obtenir un PDF, tria «Desar com a PDF» a la finestra d'impressió.</p>
  </div>`;
}

function visitBlock(v, withClient = false) {
  const mats = q.materialsOfVisit(v.id);
  const t = visitTotals(v, mats);
  const j = q.job(v.job_id); const c = j && q.client(j.client_id);
  return `<section class="doc-visit">
    <div class="doc-visit-head"><b>${esc(formatDateShortDay(v.date))}</b>${withClient ? ` — ${esc(c?.name || '')} · ${esc(j?.title || '')}` : ''}<span>${esc(money(t.base))}</span></div>
    <table class="doc-tbl">
      <thead><tr><th>Concepte</th><th class="r">Quantitat</th><th class="r">Preu</th><th class="r">Import</th></tr></thead>
      <tbody>
        <tr><td>Mà d'obra</td><td class="r">${esc(formatMinutes(v.minutes))}</td><td class="r">${esc(money(v.hourly_rate))}/h</td><td class="r">${esc(money(t.labor))}</td></tr>
        ${mats.map(m => { const lt = lineTotal(m); return `<tr><td>${esc(m.description)}</td><td class="r">${esc(num(m.quantity))} ${esc(m.unit)}</td><td class="r">${lt === null ? '<i>pendent</i>' : esc(money(m.unit_price))}</td><td class="r">${lt === null ? '<i>pendent de valorar</i>' : esc(money(lt))}</td></tr>`; }).join('')}
        ${t.expenses ? `<tr><td>${esc(v.expenses_label || 'Desplaçament / altres despeses')}</td><td></td><td></td><td class="r">${esc(money(t.expenses))}</td></tr>` : ''}
      </tbody>
    </table>
    ${v.notes ? `<p class="doc-notes">Observacions: ${esc(v.notes)}</p>` : ''}
  </section>`;
}

function totalsBlock(t, withVat = true) {
  return `<table class="doc-totals">
    <tr><td>Hores treballades</td><td class="r">${esc(formatMinutes(t.minutes))}</td></tr>
    <tr><td>Mà d'obra</td><td class="r">${esc(money(t.labor))}</td></tr>
    <tr><td>Materials</td><td class="r">${esc(money(t.materials))}</td></tr>
    <tr><td>Desplaçaments i altres despeses</td><td class="r">${esc(money(t.expenses))}</td></tr>
    <tr class="sub"><td>Base imposable</td><td class="r">${esc(money(t.base))}</td></tr>
    ${withVat ? `<tr><td>IVA (${esc(num(t.vatPct, 2))} %)</td><td class="r">${esc(money(t.vat))}</td></tr>
    <tr class="grand"><td>TOTAL</td><td class="r">${esc(money(t.total))}</td></tr>` : ''}
  </table>
  ${t.materialsPending ? `<p class="doc-warn">Atenció: hi ha ${t.materialsPending} material${t.materialsPending > 1 ? 's' : ''} pendent${t.materialsPending > 1 ? 's' : ''} de valorar que no ${t.materialsPending > 1 ? 'estan inclosos' : 'està inclòs'} en els imports.</p>` : ''}`;
}

route(/^\/imprimir\/treball\/([\w-]+)$/, ({ el, setHeader, params }) => {
  const j = q.job(params[0]);
  setHeader('Resum per imprimir', j ? '#/treball/' + j.id : '#/inici');
  if (!j) { el.innerHTML = '<p>No s\'ha trobat el treball.</p>'; return; }
  const c = q.client(j.client_id);
  const visits = q.visitsOfJob(j.id);
  const t = q.jobTotalsOf(j);
  const range = visits.length ? (visits.length === 1 ? formatDate(visits[0].date) : `Del ${formatDate(visits[0].date)} al ${formatDate(visits[visits.length - 1].date)}`) : '';
  el.innerHTML = `${toolbar('#/treball/' + j.id)}
    <article class="doc">
      ${businessHeader('Resum de treball', range)}
      <div class="doc-boxes">
        <div class="doc-box"><div class="doc-label">Client</div><b>${esc(c?.name || '')}</b>${c?.nif ? `<div>NIF: ${esc(c.nif)}</div>` : ''}${c?.address ? `<div>${esc(c.address)}</div>` : ''}${c?.phone ? `<div>Tel. ${esc(c.phone)}</div>` : ''}</div>
        <div class="doc-box"><div class="doc-label">Treball</div><b>${esc(j.title)}</b><div>Estat: ${esc(STATUS[j.status].label)}</div><div>${visits.length} ${visits.length === 1 ? 'visita' : 'visites'}</div>${j.notes ? `<div>${esc(j.notes)}</div>` : ''}</div>
      </div>
      <h2 class="doc-h2">Detall de les visites</h2>
      ${visits.map(v => visitBlock(v)).join('') || '<p>Cap visita.</p>'}
      <h2 class="doc-h2">Totals</h2>
      ${totalsBlock(t)}
      <p class="doc-foot">Document intern de treball. No és una factura.</p>
    </article>`;
  $('#do-print', el).addEventListener('click', () => window.print());
});

route(/^\/imprimir\/periode$/, ({ el, setHeader, query }) => {
  const per = periodFromQuery(query);
  const back = '#/resum?' + new URLSearchParams(query).toString();
  setHeader('Resum per imprimir', back);
  const visits = filterVisits(per.from, per.to, query.client || '').slice().reverse();
  const t = totalsOf(visits);
  el.innerHTML = `${toolbar(back)}
    <article class="doc">
      ${businessHeader('Resum d\'activitat', `Del ${formatDate(per.from)} al ${formatDate(per.to)}${query.client ? ' · Client: ' + query.client : ''}`)}
      <h2 class="doc-h2">Indicadors</h2>
      <table class="doc-totals">
        <tr><td>Hores treballades</td><td class="r">${esc(formatMinutes(t.minutes))} (${t.visits} visites)</td></tr>
        <tr><td>Mà d'obra (sense IVA)</td><td class="r">${esc(money(t.labor))}</td></tr>
        <tr><td>Materials (sense IVA)</td><td class="r">${esc(money(t.materials))}</td></tr>
        <tr><td>Desplaçaments i altres</td><td class="r">${esc(money(t.expenses))}</td></tr>
        <tr class="sub"><td>Total sense IVA</td><td class="r">${esc(money(t.base))}</td></tr>
        <tr><td>Pendent de facturar (IVA inclòs)</td><td class="r">${esc(money(t.byStatus.en_curs + t.byStatus.pendent))}</td></tr>
        <tr><td>Facturat, pendent de cobrar (IVA inclòs)</td><td class="r">${esc(money(t.byStatus.facturat))}</td></tr>
        <tr><td>Cobrat (IVA inclòs)</td><td class="r">${esc(money(t.byStatus.cobrat))}</td></tr>
      </table>
      ${t.materialsPending ? `<p class="doc-warn">Hi ha ${t.materialsPending} materials pendents de valorar que no estan inclosos.</p>` : ''}
      <h2 class="doc-h2">Detall de les intervencions</h2>
      ${visits.map(v => visitBlock(v, true)).join('') || '<p>Cap intervenció en aquest període.</p>'}
      <p class="doc-foot">Document intern de treball. No és una factura.</p>
    </article>`;
  $('#do-print', el).addEventListener('click', () => window.print());
});
