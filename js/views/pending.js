import { route } from '../app.js';
import * as store from '../core/store.js';
import * as q from '../core/queries.js';
import { esc, money, num, parseNum, round2, formatMinutes, formatDateShortDay, materialKey } from '../core/format.js';
import { icon } from '../icons.js';
import { $, $$, toast, busy, pendingSyncBadge, emptyState } from '../ui.js';
import { changeStatus } from './job.js';
import { reportSaved } from './visitForm.js';

function groupBlock(g, action) {
  return `<div class="card group">
    <a class="group-head" href="#/client/${esc(g.client.id)}"><b>${esc(g.client.name)}</b><span>${esc(money(g.total))}</span></a>
    ${g.jobs.map(j => {
      const t = q.jobTotalsOf(j);
      const vs = q.visitsOfJob(j.id);
      const first = vs[0]?.date, last = vs[vs.length - 1]?.date;
      const dates = !vs.length ? 'sense visites' : vs.length === 1 ? formatDateShortDay(first) : first === last ? `${vs.length} visites el ${formatDateShortDay(first)}` : `${vs.length} visites, del ${formatDateShortDay(first)} al ${formatDateShortDay(last)}`;
      return `<div class="group-job">
        <a href="#/treball/${esc(j.id)}" class="group-job-info">
          <b>${esc(j.title)}</b> ${pendingSyncBadge(j)}
          <small>${esc(dates)} · ${esc(formatMinutes(t.minutes))}</small>
          ${t.materialsPending ? `<span class="pill warn">${icon('alert')} ${t.materialsPending} sense preu</span>` : ''}
          <span class="group-job-amt">${esc(money(t.total))}${t.vatPct ? ` <small>(IVA ${esc(num(t.vatPct, 2))} % inclòs)</small>` : ''}</span>
        </a>
        ${action ? `<button type="button" class="btn ${action.kind}" data-job="${esc(j.id)}" data-to="${action.to}">${icon('check')} ${esc(action.label)}</button>` : ''}
      </div>`;
    }).join('')}
  </div>`;
}

route(/^\/pendents$/, ({ el, setHeader }) => {
  setHeader('Pendents de facturar', '#/inici');
  const render = () => {
    const toInvoice = q.jobsByStatusGrouped(['pendent']);
    const toCollect = q.jobsByStatusGrouped(['facturat']);
    const inProgress = q.jobsByStatusGrouped(['en_curs']);
    const sum = gs => round2(gs.reduce((s, g) => s + g.total, 0));
    const unpriced = q.unpricedMaterials().length;
    el.innerHTML = `
      <div class="kpis two">
        <div class="kpi attention"><span>Pendent de facturar</span><b>${esc(money(sum(toInvoice)))}</b><small>treballs acabats</small></div>
        <div class="kpi"><span>Facturat, per cobrar</span><b>${esc(money(sum(toCollect)))}</b></div>
      </div>
      ${unpriced ? `<a class="alert-row warn" href="#/sense-preu">${icon('alert')}<span>Hi ha <b>${unpriced}</b> material${unpriced > 1 ? 's' : ''} sense preu. Posa'ls preu abans de facturar.</span>${icon('chevron')}</a>` : ''}
      <h2 class="section-title">${icon('receipt')} Acabats, pendents de facturar</h2>
      ${toInvoice.length ? toInvoice.map(g => groupBlock(g, { label: 'Ja l\'he facturat', to: 'facturat', kind: 'primary' })).join('') : emptyState('check', 'No hi ha cap treball acabat pendent de facturar.')}
      <h2 class="section-title">${icon('euro')} Facturats, pendents de cobrar</h2>
      ${toCollect.length ? toCollect.map(g => groupBlock(g, { label: 'Ja l\'he cobrat', to: 'cobrat', kind: 'ok' })).join('') : emptyState('check', 'No hi ha cap factura pendent de cobrar.')}
      <details class="card" ${inProgress.length ? '' : 'hidden'}>
        <summary>Treballs en curs, encara no acabats (${inProgress.reduce((s, g) => s + g.jobs.length, 0)}) · ${esc(money(sum(inProgress)))}</summary>
        ${inProgress.map(g => groupBlock(g, { label: 'Acabat: passar a pendent', to: 'pendent', kind: 'secondary' })).join('')}
      </details>`;
    $$('[data-job]', el).forEach(b => b.addEventListener('click', () => busy(b, () => changeStatus(q.job(b.dataset.job), b.dataset.to))));
  };
  render();
  return { onData: render };
});

// ------------------------- Materials sense preu -------------------------
route(/^\/sense-preu$/, ({ el, setHeader }) => {
  setHeader('Materials sense preu', '#/pendents');
  const render = () => {
    const list = q.unpricedMaterials();
    el.innerHTML = list.length ? `
      <p class="muted">Escriu el preu per unitat de cada material i prem «Desar els preus».</p>
      <form id="up-form" novalidate>
        ${list.map(({ m, v, j, c }) => {
          const cat = store.data.material_catalog.get(materialKey(m.description));
          return `<div class="card up-row">
          <div><b>${esc(m.description)}</b> · ${esc(num(m.quantity))} ${esc(m.unit)}</div>
          <div class="muted small"><a href="#/treball/${esc(j.id)}">${esc(c?.name || '')} — ${esc(j.title)}</a> · ${esc(formatDateShortDay(v.date))}</div>
          <label class="inline-label"><span>Preu per ${esc(m.unit)} (€)</span><input class="money-in" inputmode="decimal" data-mat="${esc(m.id)}" placeholder="${cat?.last_price != null ? 'Últim: ' + esc(num(cat.last_price, 2)) : 'Sense preu'}"></label>
        </div>`;
        }).join('')}
        <div class="save-bar"><a class="btn secondary" href="#/pendents">Tornar</a><button class="btn primary big" type="submit">${icon('check')} Desar els preus</button></div>
      </form>` : emptyState('check', 'Tots els materials tenen preu.', '<a class="btn primary" href="#/pendents">Anar als pendents de facturar</a>');
    $('#up-form', el)?.addEventListener('submit', e => {
      e.preventDefault();
      busy($('#up-form button[type=submit]', el), async () => {
        const changes = []; let bad = false;
        $$('[data-mat]', el).forEach(inp => {
          inp.classList.remove('bad');
          if (!inp.value.trim()) return;
          const p = parseNum(inp.value);
          if (p === null || p < 0 || p > 100000) { inp.classList.add('bad'); bad = true; return; }
          const m = store.data.materials.get(inp.dataset.mat);
          if (!m) return;
          changes.push({ table: 'materials', op: 'upsert', row: { ...m, unit_price: round2(p) } });
          const key = materialKey(m.description); const prev = store.data.material_catalog.get(key);
          changes.push({ table: 'material_catalog', op: 'upsert', row: { key, description: prev?.description || m.description, unit: prev?.unit || m.unit, last_price: round2(p), use_count: prev?.use_count || 1 } });
        });
        if (bad) { toast('Algun preu no és correcte (marcat en vermell)', 'error'); return; }
        if (!changes.length) { toast('No has escrit cap preu', 'warn'); return; }
        await store.commit(changes);
        await reportSaved('Preus desats');
        render();
      }).catch(er => toast(er.message, 'error'));
    });
  };
  render();
  return { onData: () => { if (!el.querySelector('[data-mat]:focus') && !$$('[data-mat]', el).some(i => i.value)) render(); } };
});
