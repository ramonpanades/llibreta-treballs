// Pantalla «Apuntar un treball» (i modificar una intervenció). Tot en una sola pantalla.
import { route, go } from '../app.js';
import * as store from '../core/store.js';
import * as q from '../core/queries.js';
import { rateFor, defaultVatFor, visitTotals, lineTotal, STATUS } from '../core/calc.js';
import { esc, money, num, dec2, parseNum, round2, todayISO, isISODate, formatMinutes, formatDateTime, weekdayName, uuid, materialKey, fold } from '../core/format.js';
import { icon } from '../icons.js';
import { $, $$, toast, dialog, confirmBox, busy, statusPill, dateFieldHTML, bindDateField } from '../ui.js';

export const UNITS = ['u.', 'm', 'm²', 'kg', 'l', 'h', 'rotlle', 'caixa', 'joc', 'paquet'];
const JOB_SUGGESTIONS = ['Reparació de fuita d\'aigua', 'Instal·lació d\'endolls', 'Canvi d\'escalfador', 'Reforma del bany', 'Avaria elèctrica', 'Canvi d\'aixeta'];

route(/^\/apuntar$/, ctx => visitForm(ctx, null));
route(/^\/intervencio\/([\w-]+)$/, ctx => visitForm(ctx, ctx.params[0]));

async function visitForm({ el, setHeader, query }, visitId) {
  const settings = q.settings();
  const existing = visitId ? q.visit(visitId) : null;
  if (visitId && !existing) {
    setHeader('Intervenció', '#/inici');
    el.innerHTML = `<div class="card">${icon('alert')}<p>No s'ha trobat aquesta intervenció.</p><a class="btn primary" href="#/inici">Tornar a l'inici</a></div>`;
    return;
  }
  const draftKey = existing ? 'visit:' + existing.id : 'visit:new';

  // ---------- Estat inicial ----------
  let st;
  if (existing) {
    const j = q.job(existing.job_id);
    st = {
      visitId: existing.id, isEdit: true, createdAt: existing.created_at,
      client: j ? { mode: 'existing', id: j.client_id } : null,
      job: j ? { mode: 'existing', id: j.id } : null,
      date: existing.date, minutes: existing.minutes,
      rate: dec2(existing.hourly_rate), rateEdited: true,
      expenses: existing.expenses ? dec2(existing.expenses) : '', expensesLabel: existing.expenses_label || '',
      notes: existing.notes || '',
      materials: q.materialsOfVisit(existing.id).map(m => ({ id: m.id, description: m.description, quantity: num(m.quantity), unit: m.unit, unit_price: m.unit_price === null || m.unit_price === undefined ? '' : dec2(m.unit_price), createdAt: m.created_at, isNew: false })),
      originalMaterialIds: q.materialsOfVisit(existing.id).map(m => m.id),
      markFinished: false, showRate: false, clientSearch: '', jobTitle: '', showOldJobs: false,
    };
  } else {
    const c = query.client ? q.client(query.client) : null;
    const j = query.job ? q.job(query.job) : null;
    st = {
      visitId: uuid(), isEdit: false, createdAt: null,
      client: c ? { mode: 'existing', id: c.id } : null,
      job: j && c && j.client_id === c.id ? { mode: 'existing', id: j.id } : null,
      date: todayISO(), minutes: 0,
      rate: dec2(rateFor(c, settings)), rateEdited: false,
      expenses: '', expensesLabel: '', notes: '', materials: [], originalMaterialIds: [],
      markFinished: false, showRate: false, clientSearch: '', jobTitle: '', showOldJobs: false,
    };
  }

  let dirty = false;
  // ---------- Recuperar esborrany ----------
  const draft = await store.getDraft(draftKey);
  if (draft?.value && (existing || (!query.client && !query.job) || (draft.value.client?.id === query.client))) {
    const r = await dialog({
      title: existing ? 'Canvis sense desar' : 'Tens un treball a mig apuntar',
      text: `Hi ha ${existing ? 'canvis d\'aquesta intervenció' : 'un registre'} que no es va acabar de desar (${formatDateTime(draft.savedAt)}). Vols recuperar-lo?`,
      buttons: [{ label: 'Sí, recuperar-lo', value: 'yes', kind: 'primary' }, { label: existing ? 'No, descartar els canvis' : 'No, començar de nou', value: 'no', kind: 'secondary' }],
    });
    if (r === 'yes') { st = { ...st, ...draft.value }; dirty = true; }
    else await store.deleteDraft(draftKey);
  }

  let draftTimer = null;
  const touch = () => {
    dirty = true;
    clearTimeout(draftTimer);
    draftTimer = setTimeout(() => store.saveDraft(draftKey, st), 400);
  };

  setHeader(existing ? 'Modificar intervenció' : 'Apuntar un treball', existing && st.job ? '#/treball/' + st.job.id : '#/inici');

  el.innerHTML = `
    <form id="vf" class="vform" novalidate autocomplete="off">
      <section class="card step" id="sec-client"></section>
      <section class="card step" id="sec-job"></section>
      <section class="card step" id="sec-when">
        <h2 class="step-title"><span class="step-n">3</span> Data</h2>
        ${dateFieldHTML('f-date', st.date, 'Data de la intervenció')}
        <div class="chip-row">
          <button type="button" class="chip" data-date="0">Avui</button>
          <button type="button" class="chip" data-date="-1">Ahir</button>
        </div>
      </section>
      <section class="card step" id="sec-hours">
        <h2 class="step-title"><span class="step-n">4</span> Hores treballades</h2>
        <div class="hours-display" id="h-display" aria-live="polite"></div>
        <div class="quick-btns">
          <button type="button" class="btn quick" data-add="15">+ 15 min</button>
          <button type="button" class="btn quick" data-add="30">+ 30 min</button>
          <button type="button" class="btn quick" data-add="60">+ 1 hora</button>
        </div>
        <div class="quick-btns small-row">
          <button type="button" class="btn quick light" data-add="-15">− 15 min</button>
          <button type="button" class="btn quick light" data-zero>Posar a zero</button>
        </div>
        <div class="manual-hours">
          <label for="f-h">O escriu-les:</label>
          <input id="f-h" class="num-in" inputmode="numeric" pattern="[0-9]*" maxlength="2" aria-label="Hores"> <span>h</span>
          <input id="f-m" class="num-in" inputmode="numeric" pattern="[0-9]*" maxlength="2" aria-label="Minuts"> <span>min</span>
        </div>
        <div class="rate-line" id="rate-line"></div>
      </section>
      <section class="card step" id="sec-mat">
        <h2 class="step-title"><span class="step-n">5</span> Materials</h2>
        <div id="mat-list"></div>
        <div class="mat-add">
          <label for="mat-new" class="sr-only">Afegir material</label>
          <div class="search-box">${icon('box')}<input id="mat-new" type="text" placeholder="Escriu un material (p. ex. cable)" autocomplete="off" enterkeyhint="done"></div>
          <div id="mat-sugg" class="suggestions" role="listbox"></div>
          <button type="button" class="btn secondary" id="mat-add-btn">${icon('plus')} Afegir aquest material</button>
        </div>
        <p class="muted small">Si no saps el preu, deixa'l en blanc: quedarà marcat com a <b>pendent de valorar</b> i el podràs posar des de casa.</p>
      </section>
      <section class="card step" id="sec-extra">
        <h2 class="step-title"><span class="step-n">6</span> Desplaçament i observacions <span class="muted small">(opcional)</span></h2>
        <label for="f-exp">Desplaçament o altres despeses (€)</label>
        <div class="row2">
          <input id="f-exp" class="money-in" inputmode="decimal" placeholder="0,00" value="${esc(st.expenses)}">
          <input id="f-exp-label" type="text" placeholder="Concepte (p. ex. desplaçament)" maxlength="200" value="${esc(st.expensesLabel)}" aria-label="Concepte de la despesa">
        </div>
        <label for="f-notes">Observacions</label>
        <textarea id="f-notes" rows="3" maxlength="4000" placeholder="Qualsevol cosa que vulguis recordar">${esc(st.notes)}</textarea>
        <div id="finish-box"></div>
      </section>
      <section class="card totals-card" id="totals"></section>
      ${existing ? `<button type="button" class="btn danger-light" id="archive-visit">${icon('trash')} Eliminar aquesta intervenció</button>` : ''}
      <div class="save-bar">
        <button type="button" class="btn secondary" id="cancel-btn">Cancel·lar</button>
        <button type="submit" class="btn primary big" id="save-btn">${icon('check')} Desar</button>
      </div>
    </form>`;

  const form = $('#vf', el);

  // ---------- 1. Client ----------
  function renderClient() {
    const sec = $('#sec-client', el);
    const c = st.client?.mode === 'existing' ? q.client(st.client.id) : null;
    if (st.client) {
      const name = c ? c.name : st.client.name;
      sec.innerHTML = `<h2 class="step-title"><span class="step-n done">${icon('check')}</span> Client</h2>
        <div class="chosen">
          <div><b class="chosen-name">${esc(name)}</b>${st.client.mode === 'new' ? '<span class="pill new">Client nou</span>' : ''}
          ${c?.phone ? `<div class="muted small">${esc(c.phone)}</div>` : ''}</div>
          <button type="button" class="btn light" id="change-client">Canviar</button>
        </div>`;
      $('#change-client', sec).addEventListener('click', () => { st.client = null; st.job = null; touch(); renderClient(); renderJob(); renderRate(); $('#client-q', el)?.focus(); });
      return;
    }
    sec.innerHTML = `<h2 class="step-title"><span class="step-n">1</span> Client</h2>
      <div class="search-box">${icon('search')}<input id="client-q" type="search" placeholder="Escriu el nom del client" autocomplete="off" value="${esc(st.clientSearch)}" aria-label="Cerca el client"></div>
      <div id="client-results" class="pick-list"></div>`;
    const inp = $('#client-q', sec);
    const results = () => {
      const text = inp.value.trim();
      st.clientSearch = inp.value;
      const list = text ? q.searchClients(text).slice(0, 8) : q.recentClients(6);
      const exact = list.some(c => fold(c.name) === fold(text));
      $('#client-results', sec).innerHTML =
        (!text && list.length ? '<p class="muted small">Clients recents o escriu per cercar:</p>' : '') +
        list.map(c => `<button type="button" class="pick" data-client="${esc(c.id)}">${icon('user')}<span><b>${esc(c.name)}</b>${c.address ? `<small>${esc(c.address)}</small>` : ''}</span></button>`).join('') +
        (text && !exact ? `<button type="button" class="pick add" data-newclient>${icon('plus')}<span><b>Client nou: «${esc(text)}»</b><small>Es crearà en desar</small></span></button>` : '') +
        (!text && !list.length ? '<p class="muted">Encara no tens cap client. Escriu el nom del client per crear-lo.</p>' : '');
      $$('[data-client]', sec).forEach(b => b.addEventListener('click', () => chooseClient({ mode: 'existing', id: b.dataset.client })));
      $('[data-newclient]', sec)?.addEventListener('click', () => chooseClient({ mode: 'new', id: uuid(), name: text.slice(0, 150) }));
    };
    inp.addEventListener('input', results);
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('#client-results .pick', sec)?.click(); } });
    results();
  }

  function chooseClient(c) {
    st.client = c; st.job = null; st.clientSearch = '';
    if (!st.rateEdited) st.rate = dec2(rateFor(c.mode === 'existing' ? q.client(c.id) : null, settings));
    touch(); renderClient(); renderJob(); renderRate(); updateTotals();
    const first = $('#sec-job .pick', el) || $('#job-title', el);
    first?.focus({ preventScroll: true });
    $('#sec-job', el).scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // ---------- 2. Treball ----------
  function renderJob() {
    const sec = $('#sec-job', el);
    if (!st.client) { sec.innerHTML = '<h2 class="step-title muted"><span class="step-n">2</span> Treball</h2><p class="muted small">Primer tria el client.</p>'; sec.classList.add('disabled'); return; }
    sec.classList.remove('disabled');
    if (st.job) {
      const j = st.job.mode === 'existing' ? q.job(st.job.id) : null;
      sec.innerHTML = `<h2 class="step-title"><span class="step-n done">${icon('check')}</span> Treball</h2>
        <div class="chosen"><div><b class="chosen-name">${esc(j ? j.title : st.job.title)}</b> ${j ? statusPill(j.status) : '<span class="pill new">Treball nou</span>'}</div>
        <button type="button" class="btn light" id="change-job">Canviar</button></div>`;
      $('#change-job', sec).addEventListener('click', () => { st.job = null; touch(); renderJob(); renderFinish(); });
      renderFinish();
      return;
    }
    const jobs = st.client.mode === 'existing' ? q.jobsOfClient(st.client.id) : [];
    const open = jobs.filter(j => j.status === 'en_curs' || j.status === 'pendent');
    const old = jobs.filter(j => !open.includes(j));
    const titles = [...new Set([...q.frequentJobTitles(6), ...JOB_SUGGESTIONS])].slice(0, 6);
    sec.innerHTML = `<h2 class="step-title"><span class="step-n">2</span> Treball</h2>
      ${open.length ? `<p class="muted small">Continuar un treball d'aquest client:</p><div class="pick-list">${open.map(j => `<button type="button" class="pick" data-job="${esc(j.id)}">${icon('briefcase')}<span><b>${esc(j.title)}</b><small>${esc(STATUS[j.status].short)} · ${q.visitsOfJob(j.id).length} ${q.visitsOfJob(j.id).length === 1 ? 'visita' : 'visites'}</small></span></button>`).join('')}</div>` : ''}
      ${old.length ? (st.showOldJobs
        ? `<div class="pick-list">${old.map(j => `<button type="button" class="pick" data-job="${esc(j.id)}">${icon('briefcase')}<span><b>${esc(j.title)}</b><small>${esc(STATUS[j.status].short)}</small></span></button>`).join('')}</div>`
        : `<button type="button" class="btn link small" id="show-old">Mostrar treballs ja facturats (${old.length})</button>`) : ''}
      <p class="muted small">${open.length ? 'O bé un treball nou:' : 'Treball nou — escriu una descripció breu:'}</p>
      <div class="row2 job-new">
        <input id="job-title" type="text" maxlength="200" placeholder="P. ex. Reparació de fuita d'aigua" value="${esc(st.jobTitle)}" aria-label="Descripció del treball nou" enterkeyhint="done">
        <button type="button" class="btn primary" id="job-new-btn">Fet</button>
      </div>
      <div class="chip-row">${titles.map(t => `<button type="button" class="chip" data-title="${esc(t)}">${esc(t)}</button>`).join('')}</div>`;
    $$('[data-job]', sec).forEach(b => b.addEventListener('click', () => { st.job = { mode: 'existing', id: b.dataset.job }; touch(); renderJob(); }));
    $('#show-old', sec)?.addEventListener('click', () => { st.showOldJobs = true; renderJob(); });
    const ti = $('#job-title', sec);
    const accept = () => { const t = ti.value.trim(); if (!t) { ti.focus(); toast('Escriu una descripció breu del treball', 'warn'); return; } st.job = { mode: 'new', id: uuid(), title: t.slice(0, 200) }; st.jobTitle = ''; touch(); renderJob(); };
    ti.addEventListener('input', () => { st.jobTitle = ti.value; touch(); });
    ti.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); accept(); } });
    $('#job-new-btn', sec).addEventListener('click', accept);
    $$('[data-title]', sec).forEach(b => b.addEventListener('click', () => { ti.value = b.dataset.title; st.jobTitle = ti.value; accept(); }));
    renderFinish();
  }

  function renderFinish() {
    const box = $('#finish-box', el);
    if (!box) return;
    const j = st.job?.mode === 'existing' ? q.job(st.job.id) : null;
    const can = st.job && (!j || j.status === 'en_curs');
    box.innerHTML = can ? `<label class="check big-check"><input type="checkbox" id="f-finish" ${st.markFinished ? 'checked' : ''}><span>El treball ja està <b>acabat</b>: passa'l a «Pendent de facturar»</span></label>` : '';
    $('#f-finish', box)?.addEventListener('change', e => { st.markFinished = e.target.checked; touch(); });
  }

  // ---------- 3. Data ----------
  const dateField = bindDateField(el, 'f-date', v => { st.date = v; touch(); });
  $$('[data-date]', el).forEach(b => b.addEventListener('click', () => {
    const d = new Date(); d.setDate(d.getDate() + Number(b.dataset.date));
    st.date = todayISO(d); dateField.set(st.date); touch();
  }));

  // ---------- 4. Hores ----------
  const hIn = $('#f-h', el), mIn = $('#f-m', el);
  function showHours(updateInputs = true) {
    $('#h-display', el).innerHTML = `${icon('clock')}<b>${esc(formatMinutes(st.minutes))}</b>`;
    if (updateInputs) { hIn.value = st.minutes ? String(Math.floor(st.minutes / 60)) : ''; mIn.value = st.minutes ? String(st.minutes % 60) : ''; }
    updateTotals(); renderRateLabor();
  }
  $$('[data-add]', el).forEach(b => b.addEventListener('click', () => { st.minutes = Math.min(1440, Math.max(0, st.minutes + Number(b.dataset.add))); touch(); showHours(); }));
  $('[data-zero]', el).addEventListener('click', () => { st.minutes = 0; touch(); showHours(); });
  const manual = () => {
    const h = parseInt(hIn.value.replace(/\D/g, '') || '0', 10);
    const m = parseInt(mIn.value.replace(/\D/g, '') || '0', 10);
    st.minutes = Math.min(1440, h * 60 + Math.min(m, 59));
    touch(); showHours(false);
  };
  hIn.addEventListener('input', manual); mIn.addEventListener('input', manual);

  function renderRate() {
    const line = $('#rate-line', el);
    if (st.showRate) {
      line.innerHTML = `<label for="f-rate">Preu per hora d'aquesta intervenció (€)</label>
        <div class="row2"><input id="f-rate" class="money-in" inputmode="decimal" value="${esc(st.rate)}"><button type="button" class="btn light" id="rate-ok">Fet</button></div>
        <p class="muted small">Només afecta aquesta intervenció. El preu general es canvia a Configuració.</p>`;
      const ri = $('#f-rate', line);
      ri.addEventListener('input', () => { st.rate = ri.value; st.rateEdited = true; touch(); updateTotals(); });
      $('#rate-ok', line).addEventListener('click', () => { st.showRate = false; renderRate(); });
      ri.focus(); ri.select();
    } else {
      line.innerHTML = `<div class="rate-summary"><span>Preu/hora: <b>${esc(money(parseNum(st.rate) ?? 0))}</b> · Mà d'obra: <b id="labor-amt"></b></span>
        <button type="button" class="btn link small" id="rate-edit">Canviar el preu</button></div>`;
      $('#rate-edit', line).addEventListener('click', () => { st.showRate = true; renderRate(); });
      renderRateLabor();
    }
  }
  function renderRateLabor() {
    const l = $('#labor-amt', el);
    if (l) l.textContent = money(round2(st.minutes / 60 * (parseNum(st.rate) ?? 0)));
  }

  // ---------- 5. Materials ----------
  function renderMaterials() {
    const list = $('#mat-list', el);
    if (!st.materials.length) { list.innerHTML = '<p class="muted small">Cap material afegit.</p>'; updateTotals(); return; }
    list.innerHTML = st.materials.map((m, i) => `
      <div class="mat-line" data-i="${i}">
        <div class="mat-top">
          <input class="mat-desc" type="text" maxlength="200" value="${esc(m.description)}" aria-label="Descripció del material">
          <button type="button" class="icon-btn" data-del="${i}" aria-label="Treure ${esc(m.description)}">${icon('x')}</button>
        </div>
        <div class="mat-bottom">
          <label><span>Quantitat</span><input class="mat-qty num-in" inputmode="decimal" value="${esc(m.quantity)}" aria-label="Quantitat"></label>
          <label><span>Unitat</span><select class="mat-unit" aria-label="Unitat">${[...new Set([...UNITS, m.unit])].map(u => `<option ${u === m.unit ? 'selected' : ''}>${esc(u)}</option>`).join('')}</select></label>
          <label><span>Preu/unitat €</span><input class="mat-price money-in" inputmode="decimal" placeholder="—" value="${esc(m.unit_price)}" aria-label="Preu unitari"></label>
          <div class="mat-total" aria-live="polite"></div>
        </div>
      </div>`).join('');
    $$('.mat-line', list).forEach(row => {
      const i = Number(row.dataset.i); const m = st.materials[i];
      const upd = () => {
        m.description = $('.mat-desc', row).value; m.quantity = $('.mat-qty', row).value;
        m.unit = $('.mat-unit', row).value; m.unit_price = $('.mat-price', row).value;
        lineTotalCell(row, m); touch(); updateTotals();
      };
      row.querySelectorAll('input,select').forEach(x => x.addEventListener('input', upd));
      lineTotalCell(row, m);
    });
    $$('[data-del]', list).forEach(b => b.addEventListener('click', () => {
      st.materials.splice(Number(b.dataset.del), 1); touch(); renderMaterials();
    }));
    updateTotals();
  }
  function lineTotalCell(row, m) {
    const qn = parseNum(m.quantity); const pn = parseNum(m.unit_price);
    const cell = $('.mat-total', row);
    if (m.unit_price.trim() === '') cell.innerHTML = '<span class="pill warn">Preu pendent</span>';
    else if (pn === null || pn < 0 || qn === null || qn <= 0) cell.innerHTML = '<span class="pill bad">Revisa</span>';
    else cell.innerHTML = `<b>${esc(money(round2(qn * pn)))}</b>`;
  }
  const matIn = $('#mat-new', el);
  function addMaterial(desc, fromCatalog) {
    const d = String(desc || '').trim();
    if (!d) { matIn.focus(); toast('Escriu el nom del material', 'warn'); return; }
    const c = fromCatalog || store.data.material_catalog.get(materialKey(d));
    st.materials.push({ id: uuid(), description: (c ? c.description : d).slice(0, 200), quantity: '1', unit: c?.unit || 'u.', unit_price: c && c.last_price !== null && c.last_price !== undefined ? dec2(c.last_price) : '', isNew: true });
    matIn.value = ''; $('#mat-sugg', el).innerHTML = '';
    touch(); renderMaterials();
    const rows = $$('.mat-line', el); const last = rows[rows.length - 1];
    const qty = last && $('.mat-qty', last); qty?.focus(); qty?.select();
  }
  matIn.addEventListener('input', () => {
    const s = q.suggestMaterials(matIn.value);
    $('#mat-sugg', el).innerHTML = s.map((c, i) => `<button type="button" class="sugg" data-s="${i}"><span>${esc(c.description)}</span><small>${c.last_price !== null && c.last_price !== undefined ? esc(money(c.last_price)) + ' / ' + esc(c.unit) : 'sense preu'}</small></button>`).join('');
    $$('[data-s]', el).forEach(b => b.addEventListener('click', () => addMaterial(s[Number(b.dataset.s)].description, s[Number(b.dataset.s)])));
  });
  matIn.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addMaterial(matIn.value); } });
  $('#mat-add-btn', el).addEventListener('click', () => addMaterial(matIn.value));

  // ---------- 6. Despeses i observacions ----------
  $('#f-exp', el).addEventListener('input', e => { st.expenses = e.target.value; touch(); updateTotals(); });
  $('#f-exp-label', el).addEventListener('input', e => { st.expensesLabel = e.target.value; touch(); });
  $('#f-notes', el).addEventListener('input', e => { st.notes = e.target.value; touch(); });

  // ---------- Totals ----------
  function previewMaterials() {
    return st.materials.filter(m => m.description.trim()).map(m => ({ quantity: parseNum(m.quantity) || 0, unit_price: m.unit_price.trim() === '' ? null : (parseNum(m.unit_price) ?? 0) }));
  }
  function updateTotals() {
    const box = $('#totals', el);
    if (!box) return;
    const t = visitTotals({ minutes: st.minutes, hourly_rate: parseNum(st.rate) ?? 0, expenses: parseNum(st.expenses) ?? 0 }, previewMaterials());
    box.innerHTML = `<h2 class="step-title">Total d'aquesta intervenció</h2>
      <dl class="totals">
        <div><dt>Mà d'obra (${esc(formatMinutes(t.minutes))})</dt><dd>${esc(money(t.labor))}</dd></div>
        <div><dt>Materials${t.materialsPending ? ` <span class="pill warn">${t.materialsPending} sense preu</span>` : ''}</dt><dd>${esc(money(t.materials))}</dd></div>
        ${t.expenses ? `<div><dt>Desplaçament / altres</dt><dd>${esc(money(t.expenses))}</dd></div>` : ''}
        <div class="grand"><dt>Total sense IVA</dt><dd>${esc(money(t.base))}</dd></div>
      </dl>`;
  }

  // ---------- Desar ----------
  function validate() {
    const errors = [];
    if (!st.client) errors.push(['#sec-client', 'Tria o crea el client.']);
    else if (st.client.mode === 'new' && !st.client.name.trim()) errors.push(['#sec-client', 'Escriu el nom del client.']);
    if (st.client && !st.job) {
      const t = $('#job-title', el)?.value.trim();
      if (t) st.job = { mode: 'new', id: uuid(), title: t.slice(0, 200) };
      else errors.push(['#sec-job', 'Tria el treball o escriu una descripció breu d\'un treball nou.']);
    }
    if (!isISODate(st.date)) errors.push(['#sec-when', 'La data no és correcta.']);
    const rate = parseNum(st.rate);
    if (rate === null || rate < 0 || rate > 1000) errors.push(['#sec-hours', 'El preu per hora no és correcte.']);
    const exp = st.expenses.trim() === '' ? 0 : parseNum(st.expenses);
    if (exp === null || exp < 0 || exp > 100000) errors.push(['#sec-extra', 'L\'import del desplaçament no és correcte.']);
    st.materials.forEach(m => {
      if (!m.description.trim()) return;
      const qn = parseNum(m.quantity); const pn = m.unit_price.trim() === '' ? null : parseNum(m.unit_price);
      if (qn === null || qn <= 0 || qn > 100000) errors.push(['#sec-mat', `La quantitat de «${m.description}» no és correcta.`]);
      if (m.unit_price.trim() !== '' && (pn === null || pn < 0 || pn > 100000)) errors.push(['#sec-mat', `El preu de «${m.description}» no és correcte.`]);
    });
    return { errors, rate, exp };
  }

  async function save() {
    const { errors, rate, exp } = validate();
    $$('.step.has-error', el).forEach(s => s.classList.remove('has-error'));
    if (errors.length) {
      errors.forEach(([sel]) => $(sel, el)?.classList.add('has-error'));
      $(errors[0][0], el)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      toast(errors[0][1], 'error', 5000);
      renderJob();
      return;
    }
    const mats = st.materials.filter(m => m.description.trim());
    if (!st.minutes && !mats.length && !exp) {
      if (!await confirmBox('No hi ha hores ni materials', 'No has apuntat hores, materials ni despeses. Vols desar igualment?', 'Sí, desar', { cancelLabel: 'No, tornar' })) return;
    }
    const now = new Date().toISOString();
    const changes = [];
    let clientId = st.client.id;
    if (st.client.mode === 'new') changes.push({ table: 'clients', op: 'upsert', row: { id: clientId, name: st.client.name.trim() } });
    let jobId = st.job.id;
    if (st.job.mode === 'new') {
      changes.push({ table: 'jobs', op: 'upsert', row: { id: jobId, client_id: clientId, title: st.job.title.trim(), status: st.markFinished ? 'pendent' : 'en_curs', vat_pct: defaultVatFor(settings), status_changed_at: now } });
    } else {
      const j = q.job(jobId);
      if (j && st.markFinished && j.status === 'en_curs') changes.push({ table: 'jobs', op: 'upsert', row: { ...j, status: 'pendent', status_changed_at: now } });
      if (j && j.archived) changes.push({ table: 'jobs', op: 'upsert', row: { ...j, archived: false } });
    }
    const prevVisit = existing || {};
    changes.push({ table: 'visits', op: 'upsert', row: {
      ...prevVisit, id: st.visitId, job_id: jobId, date: st.date, minutes: Math.round(st.minutes), hourly_rate: round2(rate),
      expenses: round2(exp || 0), expenses_label: st.expensesLabel.trim().slice(0, 200), notes: st.notes.trim().slice(0, 4000),
      archived: false, created_at: st.createdAt || now,
    } });
    const keep = new Set();
    mats.forEach((m, i) => {
      keep.add(m.id);
      const pn = m.unit_price.trim() === '' ? null : round2(parseNum(m.unit_price));
      const qn = Math.round(parseNum(m.quantity) * 1000) / 1000;
      const prevMat = store.data.materials.get(m.id);
      const changed = !prevMat || prevMat.description !== m.description.trim() || Number(prevMat.quantity) !== qn || prevMat.unit !== m.unit || (prevMat.unit_price ?? null) !== pn || prevMat.position !== i;
      if (changed) changes.push({ table: 'materials', op: 'upsert', row: { id: m.id, visit_id: st.visitId, description: m.description.trim(), quantity: qn, unit: m.unit, unit_price: pn, position: i, created_at: prevMat?.created_at || m.createdAt || now, is_demo: prevMat?.is_demo || false } });
      // Memòria de materials: recorda la descripció, la unitat i l'últim preu
      const key = materialKey(m.description);
      const prevCat = store.data.material_catalog.get(key);
      const catRow = { key, description: m.description.trim(), unit: m.unit, last_price: pn ?? prevCat?.last_price ?? null, use_count: (prevCat?.use_count || 0) + (m.isNew || !prevCat ? 1 : 0) };
      if (!prevCat || prevCat.unit !== catRow.unit || (prevCat.last_price ?? null) !== catRow.last_price || prevCat.use_count !== catRow.use_count || prevCat.description !== catRow.description)
        changes.push({ table: 'material_catalog', op: 'upsert', row: catRow });
    });
    for (const id of st.originalMaterialIds) if (!keep.has(id)) changes.push({ table: 'materials', op: 'delete', key: id });

    await store.commit(changes);
    clearTimeout(draftTimer);
    await store.deleteDraft(draftKey);
    dirty = false;
    await reportSaved();
    go(`#/treball/${jobId}?desat=${st.visitId}`);
  }

  form.addEventListener('submit', e => { e.preventDefault(); busy($('#save-btn', el), save).catch(err => toast(err.message, 'error', 6000)); });
  $('#cancel-btn', el).addEventListener('click', async () => {
    if (dirty && !await confirmBox('Sortir sense desar', 'Vols sortir? Els canvis que has fet no es desaran.', 'Sí, sortir', { danger: true, cancelLabel: 'No, continuar apuntant' })) return;
    clearTimeout(draftTimer);
    await store.deleteDraft(draftKey);
    dirty = false;
    go(existing && st.job ? '#/treball/' + st.job.id : '#/inici');
  });
  $('#archive-visit', el)?.addEventListener('click', async () => {
    if (!await confirmBox('Eliminar la intervenció', 'La intervenció s\'enviarà a la paperera. La podràs recuperar des de Configuració → Paperera.', 'Sí, eliminar', { danger: true })) return;
    await store.commit([{ table: 'visits', op: 'upsert', row: { ...existing, archived: true } }]);
    clearTimeout(draftTimer);
    await store.deleteDraft(draftKey);
    dirty = false;
    toast('Intervenció enviada a la paperera');
    go('#/treball/' + existing.job_id);
  });

  renderClient(); renderJob(); showHours(); renderRate(); renderMaterials(); updateTotals();
  if (!st.client) setTimeout(() => $('#client-q', el)?.focus({ preventScroll: true }), 50);

  return {
    destroy() { if (dirty) { clearTimeout(draftTimer); store.saveDraft(draftKey, st); } },
  };
}

/** Missatge després de desar: només diu «al núvol» si el servidor ho ha confirmat */
export async function reportSaved(okText = 'Desat al núvol') {
  const timeout = new Promise(res => setTimeout(() => res('timeout'), 4000));
  const r = await Promise.race([store.sync({ pull: false }), timeout]);
  if (r !== 'timeout' && r?.ok && store.pendingCount() === 0) toast(okText, 'ok');
  else if (store.failedOps().length) toast('Desat al dispositiu, però el servidor ha rebutjat algun canvi. Toca l\'indicador de dalt.', 'error', 6000);
  else toast('Desat en aquest dispositiu. S\'enviarà al núvol automàticament quan hi hagi connexió.', 'warn', 6000);
}
