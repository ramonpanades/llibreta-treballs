import { route } from '../app.js';
import * as q from '../core/queries.js';
import { esc, money, formatMinutes, formatDateShortDay, todayISO, toISODate, startOfWeek } from '../core/format.js';
import { icon } from '../icons.js';
import { pendingSyncBadge, emptyState } from '../ui.js';
import { installHint } from './install.js';

export function visitRow(v) {
  const j = q.job(v.job_id); const c = j && q.client(j.client_id);
  const t = q.visitTotalsOf(v);
  return `<a class="row-item" href="#/intervencio/${esc(v.id)}">
    <div class="row-main">
      <div class="row-title">${esc(c?.name || '—')}</div>
      <div class="row-sub">${esc(j?.title || '')}</div>
      <div class="row-meta">${icon('calendar')} ${esc(formatDateShortDay(v.date))} · ${icon('clock')} ${esc(formatMinutes(v.minutes))}
        ${t.materialsPending ? `<span class="pill warn">${icon('alert')} Preu pendent</span>` : ''} ${pendingSyncBadge(v)}</div>
    </div>
    <div class="row-amount">${esc(money(t.base))}</div>
  </a>`;
}

route(/^\/inici$/, ({ el, setHeader }) => {
  setHeader('Llibreta de treballs', null);
  const render = () => {
    const s = q.settings();
    const pend = q.countJobs('pendent');
    const unpriced = q.unpricedMaterials().length;
    const today = todayISO();
    const minToday = q.minutesBetween(today, today);
    const minWeek = q.minutesBetween(toISODate(startOfWeek()), today);
    const recent = q.recentVisits(8);
    el.innerHTML = `
      ${s.business_name ? `<p class="hello">${esc(s.business_name)}</p>` : ''}
      <div class="main-grid">
        <a class="big-tile primary" href="#/apuntar">${icon('write')}<span>Apuntar un treball</span></a>
        <a class="big-tile" href="#/clients">${icon('users')}<span>Clients</span></a>
        <a class="big-tile ${pend ? 'attention' : ''}" href="#/pendents">${icon('receipt')}<span>Pendents de facturar</span>${pend ? `<b class="tile-badge">${pend}</b>` : ''}</a>
        <a class="big-tile" href="#/resum">${icon('chart')}<span>Resum de treballs</span></a>
      </div>
      <div class="today-strip">
        <div><span class="muted">Avui</span><b>${esc(formatMinutes(minToday))}</b></div>
        <div><span class="muted">Aquesta setmana</span><b>${esc(formatMinutes(minWeek))}</b></div>
      </div>
      ${unpriced ? `<a class="alert-row warn" href="#/sense-preu">${icon('alert')}<span>Tens <b>${unpriced}</b> material${unpriced > 1 ? 's' : ''} sense preu. Toca aquí per posar-los preu.</span>${icon('chevron')}</a>` : ''}
      ${installHint()}
      <h2 class="section-title">Últimes intervencions</h2>
      <div class="list">${recent.length ? recent.map(visitRow).join('') : emptyState('note', 'Encara no has apuntat cap treball. Prem «Apuntar un treball» per començar.')}</div>
      ${recent.length ? '<a class="btn secondary" href="#/resum">Veure totes les intervencions</a>' : ''}`;
    el.querySelector('[data-install-dismiss]')?.addEventListener('click', e => { e.preventDefault(); try { localStorage.setItem('llibreta-install-dismissed', '1'); } catch { /* res */ } render(); });
    el.querySelector('[data-install-now]')?.addEventListener('click', async e => { e.preventDefault(); const { promptInstall } = await import('./install.js'); await promptInstall(); render(); });
  };
  render();
  return { onData: render };
});
