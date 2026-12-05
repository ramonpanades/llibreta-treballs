import { route, go } from '../app.js';
import * as q from '../core/queries.js';
import { emptyTotals, addTotals, withVat } from '../core/calc.js';
import { esc, money, round2, formatMinutes, formatDate, formatDateShortDay, todayISO, toISODate, isISODate, startOfWeek, endOfWeek, startOfMonth, endOfMonth, startOfYear, endOfYear, fold, monthName } from '../core/format.js';
import { icon } from '../icons.js';
import { $, $$, emptyState, downloadFile, toast, dateFieldHTML, bindDateField } from '../ui.js';
import { visitRow } from './home.js';
import { visitsCSV } from './backup.js';

export const PERIODS = {
  avui: { label: 'Avui', range: () => { const t = todayISO(); return [t, t]; } },
  setmana: { label: 'Aquesta setmana', range: () => [toISODate(startOfWeek()), toISODate(endOfWeek())] },
  mes: { label: 'Aquest mes', range: () => [toISODate(startOfMonth()), toISODate(endOfMonth())] },
  mesant: { label: 'Mes passat', range: () => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return [toISODate(startOfMonth(d)), toISODate(endOfMonth(d))]; } },
  any: { label: 'Aquest any', range: () => [toISODate(startOfYear()), toISODate(endOfYear())] },
};

/** Llegeix el període de la URL */
export function periodFromQuery(query) {
  if (query.des && query.fins && isISODate(query.des) && isISODate(query.fins)) {
    const [a, b] = query.des <= query.fins ? [query.des, query.fins] : [query.fins, query.des];
    return { key: 'altre', from: a, to: b, label: `Del ${formatDate(a)} al ${formatDate(b)}` };
  }
  const key = PERIODS[query.p] ? query.p : 'mes';
  const [from, to] = PERIODS[key].range();
  let label = PERIODS[key].label;
  if (key === 'mes' || key === 'mesant') label += ` (${monthName(Number(from.slice(5, 7)) - 1)} ${from.slice(0, 4)})`;
  return { key, from, to, label };
}

export function filterVisits(from, to, clientText) {
  const f = fold(clientText);
  return q.visitsBetween(from, to).filter(v => {
    if (!f) return true;
    const c = q.client(q.job(v.job_id)?.client_id);
    return c && fold(c.name).includes(f);
  });
}

export function totalsOf(visits) {
  let t = emptyTotals();
  const byStatus = { en_curs: 0, pendent: 0, facturat: 0, cobrat: 0 };
  for (const v of visits) {
    const vt = q.visitTotalsOf(v);
    t = addTotals(t, vt);
    const j = q.job(v.job_id);
    byStatus[j.status] = round2(byStatus[j.status] + withVat(vt, j.vat_pct).total);
  }
  return { ...t, byStatus };
}

route(/^\/resum$/, ({ el, setHeader, query }) => {
  setHeader('Resum de treballs', '#/inici');
  const per = periodFromQuery(query);
  let clientText = query.client || '';
  const today = todayISO();
  const mToday = q.minutesBetween(today, today);
  const mWeek = q.minutesBetween(toISODate(startOfWeek()), toISODate(endOfWeek()));
  const mMonth = q.minutesBetween(toISODate(startOfMonth()), toISODate(endOfMonth()));
  const qs = () => {
    const p = new URLSearchParams(per.key === 'altre' ? { des: per.from, fins: per.to } : { p: per.key });
    if (clientText.trim()) p.set('client', clientText.trim());
    return p.toString();
  };
  el.innerHTML = `
    <div class="today-strip three">
      <div><span class="muted">Avui</span><b>${esc(formatMinutes(mToday))}</b></div>
      <div><span class="muted">Aquesta setmana</span><b>${esc(formatMinutes(mWeek))}</b></div>
      <div><span class="muted">Aquest mes</span><b>${esc(formatMinutes(mMonth))}</b></div>
    </div>
    <div class="card">
      <h2 class="step-title">${icon('calendar')} Període</h2>
      <div class="chip-row">
        ${Object.entries(PERIODS).map(([k, p]) => `<a class="chip ${per.key === k ? 'on' : ''}" href="#/resum?p=${k}">${esc(p.label)}</a>`).join('')}
        <button type="button" class="chip ${per.key === 'altre' ? 'on' : ''}" id="custom-btn">Triar dates</button>
      </div>
      <div id="custom" class="custom-range" ${per.key === 'altre' ? '' : 'hidden'}>
        <div><span class="field-label">Des del</span>${dateFieldHTML('r-from', per.from, 'Des del')}</div>
        <div><span class="field-label">Fins al</span>${dateFieldHTML('r-to', per.to, 'Fins al')}</div>
        <button type="button" class="btn primary" id="r-apply">Veure</button>
      </div>
      <p class="period-label"><b>${esc(per.label)}</b>${per.key !== 'altre' ? ` <span class="muted">(${esc(formatDate(per.from))} – ${esc(formatDate(per.to))})</span>` : ''}</p>
      <div class="search-box">${icon('search')}<input id="r-client" type="search" placeholder="Filtrar per client (opcional)" value="${esc(clientText)}" aria-label="Filtrar per client"></div>
    </div>
    <div id="r-body"></div>`;

  const body = $('#r-body', el);
  const renderBody = () => {
    const visits = filterVisits(per.from, per.to, clientText);
    const t = totalsOf(visits);
    const days = new Map();
    for (const v of visits) { if (!days.has(v.date)) days.set(v.date, []); days.get(v.date).push(v); }
    body.innerHTML = `
      <div class="kpis">
        <div class="kpi"><span>Hores treballades</span><b>${esc(formatMinutes(t.minutes))}</b><small>${t.visits} ${t.visits === 1 ? 'visita' : 'visites'}</small></div>
        <div class="kpi"><span>Mà d'obra</span><b>${esc(money(t.labor))}</b><small>sense IVA</small></div>
        <div class="kpi"><span>Materials</span><b>${esc(money(t.materials))}</b><small>${t.materialsPending ? `${t.materialsPending} sense preu` : 'sense IVA'}</small></div>
        <div class="kpi"><span>Desplaçaments / altres</span><b>${esc(money(t.expenses))}</b></div>
        <div class="kpi attention"><span>Pendent de facturar</span><b>${esc(money(t.byStatus.en_curs + t.byStatus.pendent))}</b><small>IVA inclòs${t.byStatus.en_curs ? ` · ${esc(money(t.byStatus.en_curs))} en curs` : ''}</small></div>
        <div class="kpi"><span>Facturat, per cobrar</span><b>${esc(money(t.byStatus.facturat))}</b><small>IVA inclòs</small></div>
        <div class="kpi ok"><span>Cobrat</span><b>${esc(money(t.byStatus.cobrat))}</b><small>IVA inclòs</small></div>
      </div>
      <div class="btn-row">
        <a class="btn secondary" href="#/imprimir/periode?${esc(qs())}">${icon('print')} Imprimir o PDF</a>
        <button type="button" class="btn secondary" id="r-csv">${icon('download')} Exportar a Excel (CSV)</button>
      </div>
      <h2 class="section-title">Intervencions del període</h2>
      ${visits.length ? [...days.entries()].map(([d, vs]) => `<h3 class="day-head">${esc(formatDateShortDay(d))} <span class="muted">· ${esc(formatMinutes(vs.reduce((s, v) => s + v.minutes, 0)))}</span></h3><div class="list">${vs.map(visitRow).join('')}</div>`).join('')
        : emptyState('calendar', 'No hi ha cap intervenció en aquest període.')}`;
    $('#r-csv', body).addEventListener('click', () => {
      if (!visits.length) { toast('No hi ha intervencions per exportar', 'warn'); return; }
      downloadFile(`intervencions_${per.from}_${per.to}.csv`, visitsCSV(visits), 'text/csv;charset=utf-8');
    });
  };
  bindDateField(el, 'r-from'); bindDateField(el, 'r-to');
  $('#custom-btn', el).addEventListener('click', () => { $('#custom', el).hidden = false; });
  $('#r-apply', el).addEventListener('click', () => {
    const a = $('#r-from', el).value, b = $('#r-to', el).value;
    if (!isISODate(a) || !isISODate(b)) { toast('Tria les dues dates', 'warn'); return; }
    go(`#/resum?des=${a}&fins=${b}`);
  });
  let t = null;
  $('#r-client', el).addEventListener('input', e => { clientText = e.target.value; clearTimeout(t); t = setTimeout(renderBody, 150); });
  renderBody();
  return { onData: renderBody };
});
