import { route, go } from '../app.js';
import * as store from '../core/store.js';
import * as q from '../core/queries.js';
import { esc, money, num, dec2, parseNum, round2, formatMinutes, formatDate, uuid } from '../core/format.js';
import { icon } from '../icons.js';
import { $, $$, toast, confirmBox, busy, statusPill, pendingSyncBadge, emptyState } from '../ui.js';
import { reportSaved } from './visitForm.js';

// ------------------------- Llista de clients -------------------------
route(/^\/clients$/, ({ el, setHeader, query }) => {
  setHeader('Clients', '#/inici');
  let archived = query.arxivats === '1';
  let text = '';
  el.innerHTML = `
    <a class="btn primary" href="#/client-nou">${icon('plus')} Client nou</a>
    <div class="search-box big">${icon('search')}<input id="cq" type="search" placeholder="Cerca per nom, telèfon o adreça" autocomplete="off" aria-label="Cerca clients"></div>
    <div id="clist" class="list"></div>
    <button type="button" class="btn link" id="toggle-arch"></button>`;
  const input = $('#cq', el);
  const renderList = () => {
    const list = q.searchClients(text, { archived });
    $('#toggle-arch', el).textContent = archived ? 'Tornar als clients actius' : `Veure clients arxivats (${q.clients({ archived: true }).length})`;
    $('#clist', el).innerHTML = (archived ? '<p class="muted">Clients arxivats. Obre\'n un per recuperar-lo.</p>' : '') + (list.length ? list.map(c => {
      const s = q.clientSummary(c.id);
      return `<a class="row-item" href="#/client/${esc(c.id)}">
        <div class="row-main"><div class="row-title">${esc(c.name)} ${pendingSyncBadge(c)}</div>
          <div class="row-sub">${esc([c.phone, c.address].filter(Boolean).join(' · '))}</div></div>
        <div class="row-amount">${s.toInvoice ? `<small>Per facturar</small>${esc(money(s.toInvoice))}` : icon('chevron')}</div>
      </a>`;
    }).join('') : emptyState('users', text ? 'No s\'ha trobat cap client amb aquest nom.' : (archived ? 'No hi ha clients arxivats.' : 'Encara no tens cap client.')));
  };
  input.addEventListener('input', () => { text = input.value; renderList(); });
  $('#toggle-arch', el).addEventListener('click', () => { archived = !archived; renderList(); });
  renderList();
  return { onData: renderList };
});

// ------------------------- Fitxa del client -------------------------
route(/^\/client\/([\w-]+)$/, ({ el, setHeader, params }) => {
  const id = params[0];
  const render = () => {
    const c = q.client(id);
    if (!c) { setHeader('Client', '#/clients'); el.innerHTML = emptyState('alert', 'No s\'ha trobat aquest client.', '<a class="btn primary" href="#/clients">Tornar als clients</a>'); return; }
    setHeader(c.name, '#/clients');
    const s = q.clientSummary(id);
    const jobs = q.jobsOfClient(id);
    const archivedJobs = q.jobsOfClient(id, { archived: true });
    const mats = q.materialsOfClient(id);
    const rate = c.hourly_rate !== null && c.hourly_rate !== undefined ? `${money(c.hourly_rate)} (preu propi)` : `${money(q.settings().default_hourly_rate)} (preu general)`;
    el.innerHTML = `
      ${c.archived ? `<div class="alert-row warn">${icon('archive')}<span>Aquest client està arxivat.</span><button class="btn light" id="unarchive">Recuperar</button></div>` : ''}
      <div class="card client-card">
        <h2 class="client-name">${esc(c.name)} ${pendingSyncBadge(c)}</h2>
        ${c.phone ? `<a class="btn secondary call" href="tel:${esc(c.phone.replace(/[^\d+]/g, ''))}">${icon('phone')} Trucar: ${esc(c.phone)}</a>` : ''}
        ${c.address ? `<p class="with-ico">${icon('pin')} <span>${esc(c.address)} <a class="small" target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(c.address)}">Com arribar-hi</a></span></p>` : ''}
        ${c.nif ? `<p class="muted">NIF: ${esc(c.nif)}</p>` : ''}
        <p class="muted">Preu per hora: ${esc(rate)}</p>
        ${c.notes ? `<p class="notes">${esc(c.notes)}</p>` : ''}
        <a class="btn light" href="#/client/${esc(id)}/editar">${icon('edit')} Modificar les dades</a>
      </div>
      <a class="btn primary big" href="#/apuntar?client=${esc(id)}">${icon('write')} Apuntar un treball per a aquest client</a>
      <div class="kpis">
        <div class="kpi"><span>Hores acumulades</span><b>${esc(formatMinutes(s.minutes))}</b></div>
        <div class="kpi"><span>Mà d'obra</span><b>${esc(money(s.labor))}</b></div>
        <div class="kpi"><span>Materials</span><b>${esc(money(s.materials))}</b></div>
        <div class="kpi attention"><span>Pendent de facturar</span><b>${esc(money(s.toInvoice))}</b><small>IVA inclòs</small></div>
        <div class="kpi"><span>Facturat, per cobrar</span><b>${esc(money(s.byStatus.facturat))}</b></div>
        <div class="kpi ok"><span>Cobrat</span><b>${esc(money(s.byStatus.cobrat))}</b></div>
      </div>
      ${s.pendingValuation ? `<a class="alert-row warn" href="#/sense-preu">${icon('alert')}<span>${s.pendingValuation} material${s.pendingValuation > 1 ? 's' : ''} sense preu en els treballs d'aquest client.</span>${icon('chevron')}</a>` : ''}
      <h2 class="section-title">Treballs</h2>
      <div class="list">${jobs.length ? jobs.map(jobRow).join('') : emptyState('briefcase', 'Aquest client encara no té cap treball.')}</div>
      ${archivedJobs.length ? `<details class="card"><summary>Treballs a la paperera (${archivedJobs.length})</summary><div class="list">${archivedJobs.map(jobRow).join('')}</div></details>` : ''}
      <details class="card"><summary>Materials utilitzats per a aquest client (${mats.length})</summary>
        ${mats.length ? `<table class="tbl"><thead><tr><th>Material</th><th class="r">Quantitat</th><th class="r">Import</th></tr></thead><tbody>
          ${mats.map(m => `<tr><td>${esc(m.description)}</td><td class="r">${esc(num(m.quantity))} ${esc(m.unit)}</td><td class="r">${esc(money(m.total))}${m.pending ? ' <span class="pill warn">sense preu</span>' : ''}</td></tr>`).join('')}
        </tbody></table>` : '<p class="muted">Cap material.</p>'}
      </details>
      ${c.archived ? '' : `<button type="button" class="btn danger-light" id="archive">${icon('archive')} Arxivar aquest client</button>`}`;
    $('#archive', el)?.addEventListener('click', async () => {
      const pending = s.toInvoice > 0;
      const ok = await confirmBox('Arxivar el client', (pending ? `ATENCIÓ: aquest client té ${money(s.toInvoice)} pendents de facturar. ` : '') + 'El client deixarà de sortir a les llistes, però no s\'esborra res: el podràs recuperar quan vulguis.', 'Sí, arxivar', { danger: true });
      if (!ok) return;
      await store.commit([{ table: 'clients', op: 'upsert', row: { ...c, archived: true } }]);
      toast('Client arxivat');
      go('#/clients');
    });
    $('#unarchive', el)?.addEventListener('click', async () => {
      await store.commit([{ table: 'clients', op: 'upsert', row: { ...c, archived: false } }]);
      toast('Client recuperat');
    });
  };
  render();
  return { onData: render };
});

export function jobRow(j) {
  const t = q.jobTotalsOf(j);
  const vs = q.visitsOfJob(j.id);
  const last = vs.length ? vs[vs.length - 1].date : null;
  return `<a class="row-item" href="#/treball/${esc(j.id)}">
    <div class="row-main"><div class="row-title">${esc(j.title)}</div>
      <div class="row-meta">${statusPill(j.status)} ${vs.length} ${vs.length === 1 ? 'visita' : 'visites'}${last ? ' · última ' + esc(formatDate(last)) : ''} · ${esc(formatMinutes(t.minutes))}
      ${t.materialsPending ? `<span class="pill warn">${icon('alert')} Preu pendent</span>` : ''} ${pendingSyncBadge(j)}</div></div>
    <div class="row-amount">${esc(money(t.total))}</div>
  </a>`;
}

// ------------------------- Crear / modificar client -------------------------
route(/^\/client-nou$/, ctx => clientForm(ctx, null));
route(/^\/client\/([\w-]+)\/editar$/, ctx => clientForm(ctx, ctx.params[0]));

function clientForm({ el, setHeader }, id) {
  const c = id ? q.client(id) : null;
  if (id && !c) { go('#/clients'); return; }
  const general = q.settings().default_hourly_rate;
  setHeader(c ? 'Modificar client' : 'Client nou', c ? '#/client/' + id : '#/clients');
  el.innerHTML = `
    <form id="cf" class="card form" novalidate>
      <label for="c-name">Nom i cognoms o empresa <span class="req">(obligatori)</span></label>
      <input id="c-name" type="text" maxlength="150" required value="${esc(c?.name || '')}" autocomplete="off">
      <label for="c-phone">Telèfon</label>
      <input id="c-phone" type="tel" inputmode="tel" maxlength="40" value="${esc(c?.phone || '')}" autocomplete="off">
      <label for="c-address">Adreça</label>
      <input id="c-address" type="text" maxlength="300" value="${esc(c?.address || '')}" autocomplete="off">
      <label for="c-nif">NIF</label>
      <input id="c-nif" type="text" maxlength="20" autocapitalize="characters" value="${esc(c?.nif || '')}" autocomplete="off">
      <label for="c-rate">Preu per hora per a aquest client (€)</label>
      <input id="c-rate" class="money-in" inputmode="decimal" placeholder="Buit = preu general (${esc(dec2(general))} €)" value="${c && c.hourly_rate !== null && c.hourly_rate !== undefined ? esc(dec2(c.hourly_rate)) : ''}">
      <p class="muted small">Deixa-ho en blanc per fer servir el preu general. Canviar-lo no modifica els treballs ja apuntats.</p>
      <label for="c-notes">Observacions</label>
      <textarea id="c-notes" rows="3" maxlength="4000">${esc(c?.notes || '')}</textarea>
      <p class="form-error" role="alert"></p>
      <div class="save-bar">
        <a class="btn secondary" href="${c ? '#/client/' + esc(id) : '#/clients'}">Cancel·lar</a>
        <button type="submit" class="btn primary big">${icon('check')} Desar</button>
      </div>
    </form>`;
  $('#c-name', el).focus();
  $('#cf', el).addEventListener('submit', e => {
    e.preventDefault();
    busy($('#cf button[type=submit]', el), async () => {
      const err = $('.form-error', el);
      const name = $('#c-name', el).value.trim();
      if (!name) { err.textContent = 'Escriu el nom del client.'; $('#c-name', el).focus(); return; }
      const rateTxt = $('#c-rate', el).value.trim();
      const rate = rateTxt === '' ? null : parseNum(rateTxt);
      if (rateTxt !== '' && (rate === null || rate < 0 || rate > 1000)) { err.textContent = 'El preu per hora no és correcte.'; return; }
      const dup = !c && q.clients().find(x => x.name.trim().toLowerCase() === name.toLowerCase());
      if (dup && !await confirmBox('Client repetit?', `Ja tens un client que es diu «${dup.name}». Vols crear-ne un altre igualment?`, 'Sí, crear-lo', { cancelLabel: 'No' })) return;
      const row = {
        ...(c || {}), id: c?.id || uuid(), name,
        phone: $('#c-phone', el).value.trim(), address: $('#c-address', el).value.trim(),
        nif: $('#c-nif', el).value.trim().toUpperCase(), notes: $('#c-notes', el).value.trim(),
        hourly_rate: rate === null ? null : round2(rate),
      };
      await store.commit([{ table: 'clients', op: 'upsert', row }]);
      await reportSaved('Client desat');
      go('#/client/' + row.id);
    }).catch(er => toast(er.message, 'error'));
  });
}
