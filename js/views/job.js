import { route, go } from '../app.js';
import * as store from '../core/store.js';
import * as q from '../core/queries.js';
import { STATUS, STATUS_ORDER, visitTotals, lineTotal } from '../core/calc.js';
import { esc, money, num, parseNum, round2, formatMinutes, formatDate, formatDateShortDay } from '../core/format.js';
import { icon } from '../icons.js';
import { $, $$, toast, dialog, confirmBox, statusPill, pendingSyncBadge, emptyState } from '../ui.js';
import { reportSaved } from './visitForm.js';

/** Canvia l'estat d'un treball (amb avís si hi ha materials sense preu) */
export async function changeStatus(j, status) {
  if (j.status === status) return false;
  const t = q.jobTotalsOf(j);
  if ((status === 'facturat' || status === 'cobrat') && t.materialsPending) {
    if (!await confirmBox('Hi ha materials sense preu', `Aquest treball té ${t.materialsPending} material${t.materialsPending > 1 ? 's' : ''} sense preu. Vols marcar-lo com a «${STATUS[status].short}» igualment?`, 'Sí, marcar-lo', { cancelLabel: 'No, primer posaré els preus' })) return false;
  }
  await store.commit([{ table: 'jobs', op: 'upsert', row: { ...j, status, status_changed_at: new Date().toISOString() } }]);
  await reportSaved(`Treball marcat com a «${STATUS[status].short}»`);
  return true;
}

route(/^\/treball\/([\w-]+)$/, ({ el, setHeader, params, query }) => {
  const id = params[0];
  let savedBanner = query.desat || null;
  const render = () => {
    const j = q.job(id);
    if (!j) { setHeader('Treball', '#/clients'); el.innerHTML = emptyState('alert', 'No s\'ha trobat aquest treball.', '<a class="btn primary" href="#/inici">Tornar a l\'inici</a>'); return; }
    const c = q.client(j.client_id);
    setHeader(j.title, '#/client/' + j.client_id);
    const visits = q.visitsOfJob(id);
    const archivedVisits = q.visitsOfJob(id, { archived: true });
    const t = q.jobTotalsOf(j);
    const savedVisit = savedBanner ? q.visit(savedBanner) : null;
    el.innerHTML = `
      ${savedVisit ? `<div class="alert-row ${savedVisit._pending ? 'warn' : 'ok'}" id="saved-banner">${icon(savedVisit._pending ? 'cloudOff' : 'check')}<span>${savedVisit._pending ? '<b>Desat en aquest dispositiu.</b> S\'enviarà al núvol quan hi hagi connexió.' : '<b>Intervenció desada</b> al núvol correctament.'}</span></div>` : ''}
      ${j.archived ? `<div class="alert-row warn">${icon('archive')}<span>Aquest treball és a la paperera i no compta als totals.</span><button class="btn light" id="unarchive">Recuperar</button></div>` : ''}
      <div class="card">
        <a class="client-link" href="#/client/${esc(j.client_id)}">${icon('user')} ${esc(c?.name || '—')}</a>
        <h2 class="job-title">${esc(j.title)} ${pendingSyncBadge(j)}</h2>
        ${j.notes ? `<p class="notes">${esc(j.notes)}</p>` : ''}
        <button type="button" class="btn link small" id="edit-job">${icon('edit')} Canviar la descripció o les notes</button>
      </div>
      <div class="card">
        <h2 class="step-title">Estat del treball</h2>
        <div class="status-switch" role="group" aria-label="Estat del treball">
          ${STATUS_ORDER.map(s => `<button type="button" class="st-btn st-${s} ${j.status === s ? 'on' : ''}" data-st="${s}" aria-pressed="${j.status === s}">${j.status === s ? icon('check') : ''}${esc(STATUS[s].label)}</button>`).join('')}
        </div>
      </div>
      <div class="card totals-card">
        <h2 class="step-title">Total del treball</h2>
        <dl class="totals">
          <div><dt>Hores (${visits.length} ${visits.length === 1 ? 'visita' : 'visites'})</dt><dd>${esc(formatMinutes(t.minutes))}</dd></div>
          <div><dt>Mà d'obra</dt><dd>${esc(money(t.labor))}</dd></div>
          <div><dt>Materials${t.materialsPending ? ` <a class="pill warn" href="#/sense-preu">${t.materialsPending} sense preu</a>` : ''}</dt><dd>${esc(money(t.materials))}</dd></div>
          <div><dt>Desplaçaments / altres</dt><dd>${esc(money(t.expenses))}</dd></div>
          <div class="sub"><dt>Base imposable</dt><dd>${esc(money(t.base))}</dd></div>
          <div><dt>IVA (${esc(num(t.vatPct, 2))} %) <button type="button" class="btn link small inline" id="edit-vat">canviar</button></dt><dd>${esc(money(t.vat))}</dd></div>
          <div class="grand"><dt>Total</dt><dd>${esc(money(t.total))}</dd></div>
        </dl>
      </div>
      <div class="btn-row">
        <a class="btn primary" href="#/apuntar?client=${esc(j.client_id)}&job=${esc(id)}">${icon('plus')} Afegir una visita</a>
        <a class="btn secondary" href="#/imprimir/treball/${esc(id)}">${icon('print')} Imprimir o PDF</a>
      </div>
      <h2 class="section-title">Visites (${visits.length})</h2>
      ${visits.length ? visits.slice().reverse().map(v => visitCard(v, v.id === savedBanner)).join('') : emptyState('note', 'Encara no hi ha cap visita en aquest treball.')}
      ${archivedVisits.length ? `<details class="card"><summary>Visites a la paperera (${archivedVisits.length})</summary>${archivedVisits.map(v => `<div class="row-item"><div class="row-main"><div class="row-title">${esc(formatDateShortDay(v.date))}</div><div class="row-sub">${esc(formatMinutes(v.minutes))}</div></div><button class="btn light" data-restore-visit="${esc(v.id)}">${icon('restore')} Recuperar</button></div>`).join('')}</details>` : ''}
      ${j.archived ? '' : `<button type="button" class="btn danger-light" id="archive">${icon('trash')} Enviar aquest treball a la paperera</button>`}`;

    $$('[data-st]', el).forEach(b => b.addEventListener('click', async () => { savedBanner = null; await changeStatus(q.job(id), b.dataset.st); }));
    $('#edit-vat', el).addEventListener('click', () => editVat(q.job(id)));
    $('#edit-job', el).addEventListener('click', () => editJob(q.job(id)));
    $('#archive', el)?.addEventListener('click', async () => {
      if (!await confirmBox('Enviar a la paperera', 'El treball i les seves visites deixaran de comptar als totals. El podràs recuperar des d\'aquesta mateixa fitxa del client o des de Configuració → Paperera.', 'Sí, enviar a la paperera', { danger: true })) return;
      await store.commit([{ table: 'jobs', op: 'upsert', row: { ...q.job(id), archived: true } }]);
      toast('Treball enviat a la paperera');
      go('#/client/' + j.client_id);
    });
    $('#unarchive', el)?.addEventListener('click', async () => { await store.commit([{ table: 'jobs', op: 'upsert', row: { ...q.job(id), archived: false } }]); toast('Treball recuperat'); });
    $$('[data-restore-visit]', el).forEach(b => b.addEventListener('click', async () => {
      await store.commit([{ table: 'visits', op: 'upsert', row: { ...q.visit(b.dataset.restoreVisit), archived: false } }]); toast('Visita recuperada');
    }));
    if (savedVisit) setTimeout(() => $('.visit-card.just-saved', el)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 300);
  };
  render();
  return { onData: render };
});

export function visitCard(v, highlight = false) {
  const mats = q.materialsOfVisit(v.id);
  const t = visitTotals(v, mats);
  return `<article class="card visit-card ${highlight ? 'just-saved' : ''}">
    <header class="visit-head"><b>${esc(formatDateShortDay(v.date))}</b> ${pendingSyncBadge(v)}
      <a class="btn light small" href="#/intervencio/${esc(v.id)}">${icon('edit')} Modificar</a></header>
    <p>${icon('clock')} ${esc(formatMinutes(v.minutes))} × ${esc(money(v.hourly_rate))}/h = <b>${esc(money(t.labor))}</b></p>
    ${mats.length ? `<table class="tbl"><thead><tr><th>Material</th><th class="r">Quant.</th><th class="r">Preu</th><th class="r">Total</th></tr></thead><tbody>
      ${mats.map(m => { const lt = lineTotal(m); return `<tr><td>${esc(m.description)}</td><td class="r">${esc(num(m.quantity))} ${esc(m.unit)}</td><td class="r">${lt === null ? '<span class="pill warn">Pendent</span>' : esc(money(m.unit_price))}</td><td class="r">${lt === null ? '—' : esc(money(lt))}</td></tr>`; }).join('')}
    </tbody></table>` : ''}
    ${t.expenses ? `<p>${icon('truck')} ${esc(v.expenses_label || 'Desplaçament / altres')}: <b>${esc(money(t.expenses))}</b></p>` : ''}
    ${v.notes ? `<p class="notes">${esc(v.notes)}</p>` : ''}
    <p class="visit-total">Total visita (sense IVA): <b>${esc(money(t.base))}</b></p>
  </article>`;
}

async function editVat(j) {
  const r = await dialog({
    title: 'IVA d\'aquest treball', text: 'Tria l\'IVA que s\'aplicarà a aquest treball. No canvia la resta de treballs.',
    buttons: [
      { label: 'Sense IVA (0 %)', value: 0, kind: j.vat_pct == 0 ? 'primary' : 'secondary' },
      { label: '10 %', value: 10, kind: j.vat_pct == 10 ? 'primary' : 'secondary' },
      { label: '21 %', value: 21, kind: j.vat_pct == 21 ? 'primary' : 'secondary' },
      { label: 'Un altre percentatge…', value: 'other', kind: 'secondary' },
      { label: 'Cancel·lar', value: null, kind: 'secondary' },
    ],
  });
  let pct = r;
  if (r === 'other') {
    const v = await dialog({ title: 'Percentatge d\'IVA', withFields: true, html: `<input id="vat-other" class="money-in" inputmode="decimal" value="${esc(num(j.vat_pct, 2))}" aria-label="Percentatge d'IVA">`, buttons: [{ label: 'Desar', value: 'ok', kind: 'primary' }, { label: 'Cancel·lar', value: null }] });
    if (v.value !== 'ok') return;
    pct = parseNum(v.fields['vat-other']);
    if (pct === null) { toast('El percentatge d\'IVA no és correcte', 'error'); return; }
  }
  if (pct === null || pct === undefined) return;
  if (pct < 0 || pct > 100) { toast('El percentatge d\'IVA no és correcte', 'error'); return; }
  await store.commit([{ table: 'jobs', op: 'upsert', row: { ...j, vat_pct: round2(pct) } }]);
  await reportSaved('IVA actualitzat');
}

async function editJob(j) {
  const r = await dialog({
    title: 'Descripció del treball', withFields: true,
    html: `<label for="ej-title">Descripció</label><input id="ej-title" type="text" maxlength="200" value="${esc(j.title)}">
      <label for="ej-notes">Notes del treball</label><textarea id="ej-notes" rows="3" maxlength="4000">${esc(j.notes || '')}</textarea>`,
    buttons: [{ label: 'Desar', value: 'ok', kind: 'primary' }, { label: 'Cancel·lar', value: null }],
  });
  if (r.value !== 'ok') return;
  const title = (r.fields['ej-title'] || '').trim();
  const notes = (r.fields['ej-notes'] || '').trim();
  if (!title) { toast('La descripció no pot quedar buida', 'error'); return; }
  await store.commit([{ table: 'jobs', op: 'upsert', row: { ...j, title: title.slice(0, 200), notes: notes.slice(0, 4000) } }]);
  await reportSaved('Treball desat');
}
