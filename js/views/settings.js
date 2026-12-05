import { route, go, logout, openSyncPanel } from '../app.js';
import { sb, authErrorText } from '../supa.js';
import * as store from '../core/store.js';
import * as q from '../core/queries.js';
import { esc, money, dec2, num, parseNum, round2, formatDate, formatDateTime, formatMinutes, formatDateShortDay } from '../core/format.js';
import { icon } from '../icons.js';
import { $, $$, toast, confirmBox, busy, emptyState } from '../ui.js';
import { reportSaved } from './visitForm.js';
import { exportBackup, lastBackup, restoreFromFile, exportCSV, hasDemo, loadDemo, deleteDemo, purgeClients } from './backup.js';
import { installInstructions, promptInstall } from './install.js';

route(/^\/config$/, ({ el, setHeader }) => {
  setHeader('Configuració', '#/inici');
  const render = () => {
    const s = q.settings();
    const lb = lastBackup();
    const days = lb ? Math.floor((Date.now() - new Date(lb)) / 86400000) : null;
    el.innerHTML = `
      <nav class="card toc">
        <a href="#cfg-dades">${icon('user')} Dades del professional</a>
        <a href="#cfg-preus">${icon('euro')} Preu per hora i IVA</a>
        <a href="#cfg-copies">${icon('download')} Còpies de seguretat i Excel</a>
        <a href="#/paperera">${icon('trash')} Paperera (recuperar dades)</a>
        <a href="#cfg-compte">${icon('lock')} Contrasenya i sessió</a>
        <a href="#cfg-installar">${icon('device')} Instal·lar al mòbil</a>
      </nav>

      <form class="card form" id="cfg-dades" novalidate>
        <h2 class="step-title">${icon('user')} Dades del professional</h2>
        <label for="s-bname">Nom comercial</label><input id="s-bname" maxlength="150" value="${esc(s.business_name || '')}">
        <label for="s-oname">Nom i cognoms</label><input id="s-oname" maxlength="150" value="${esc(s.owner_name || '')}">
        <label for="s-phone">Telèfon</label><input id="s-phone" type="tel" inputmode="tel" maxlength="40" value="${esc(s.phone || '')}">
        <label for="s-email">Correu de contacte</label><input id="s-email" type="email" inputmode="email" maxlength="150" value="${esc(s.email || '')}" autocomplete="off">
        <label for="s-address">Adreça</label><input id="s-address" maxlength="300" value="${esc(s.address || '')}">
        <label for="s-nif">NIF</label><input id="s-nif" maxlength="20" value="${esc(s.nif || '')}">
        <p class="muted small">Aquestes dades surten a la capçalera dels resums impresos.</p>
        <button class="btn primary" type="submit">${icon('check')} Desar les dades</button>
      </form>

      <form class="card form" id="cfg-preus" novalidate>
        <h2 class="step-title">${icon('euro')} Preu per hora i IVA</h2>
        <label for="s-rate">Preu habitual per hora (€)</label>
        <input id="s-rate" class="money-in" inputmode="decimal" value="${esc(dec2(s.default_hourly_rate))}">
        <label class="check"><input type="checkbox" id="s-vat-on" ${s.vat_enabled ? 'checked' : ''}><span>Aplicar IVA als treballs nous</span></label>
        <label for="s-vat">IVA predeterminat (%)</label>
        <input id="s-vat" class="money-in" inputmode="decimal" value="${esc(num(s.vat_pct, 2))}">
        <p class="muted small">${icon('info')} Els canvis només s'apliquen als treballs i intervencions <b>nous</b>. Els que ja estan apuntats conserven el seu preu i el seu IVA.</p>
        <button class="btn primary" type="submit">${icon('check')} Desar els preus</button>
      </form>

      <section class="card" id="cfg-copies">
        <h2 class="step-title">${icon('download')} Còpies de seguretat</h2>
        <p>${lb ? `Última còpia descarregada en aquest dispositiu: <b>${esc(formatDateTime(lb))}</b>${days > 30 ? ` <span class="pill warn">fa ${days} dies</span>` : ''}` : '<span class="pill warn">Encara no has descarregat cap còpia en aquest dispositiu</span>'}</p>
        <p class="muted small">Recomanació: descarrega una còpia cada mes i guarda-la en un llapis USB o al teu núvol personal. El fitxer conté totes les dades i es pot obrir amb qualsevol programa.</p>
        <button class="btn primary" id="b-export" type="button">${icon('download')} Descarregar còpia de seguretat</button>
        <label class="btn secondary file-btn">${icon('upload')} Restaurar una còpia de seguretat<input type="file" id="b-restore" accept=".json,application/json" hidden></label>
        <h3>Exportar a Excel (CSV)</h3>
        <div class="btn-grid">
          <button class="btn light" type="button" data-csv="clients">Clients</button>
          <button class="btn light" type="button" data-csv="treballs">Treballs</button>
          <button class="btn light" type="button" data-csv="intervencions">Intervencions</button>
          <button class="btn light" type="button" data-csv="materials">Materials</button>
        </div>
      </section>

      <a class="card link-card" href="#/paperera">${icon('trash')}<span><b>Paperera</b><small>Recuperar clients, treballs i visites eliminats</small></span>${icon('chevron')}</a>

      <form class="card form" id="cfg-compte" novalidate>
        <h2 class="step-title">${icon('lock')} Canviar la contrasenya</h2>
        <p class="muted small" id="acc-email"></p>
        <input type="email" id="pw-user" autocomplete="username" hidden>
        <label for="pw-cur">Contrasenya actual</label>
        <div class="pw-wrap"><input id="pw-cur" type="password" autocomplete="current-password"><button type="button" class="pw-toggle">Mostrar</button></div>
        <label for="pw-new">Contrasenya nova (mínim 8 caràcters)</label>
        <div class="pw-wrap"><input id="pw-new" type="password" autocomplete="new-password" minlength="8"><button type="button" class="pw-toggle">Mostrar</button></div>
        <label for="pw-new2">Repeteix la contrasenya nova</label>
        <div class="pw-wrap"><input id="pw-new2" type="password" autocomplete="new-password" minlength="8"><button type="button" class="pw-toggle">Mostrar</button></div>
        <p class="form-error" role="alert"></p>
        <button class="btn primary" type="submit">Canviar la contrasenya</button>
      </form>

      <section class="card">
        <h2 class="step-title">${icon('cloud')} Dades i sessió</h2>
        <button class="btn secondary" type="button" id="sync-panel">${icon('sync')} Estat de la sincronització</button>
        <button class="btn danger-light" type="button" id="logout">${icon('logout')} Tancar la sessió en aquest dispositiu</button>
      </section>

      <section class="card" id="cfg-installar">
        <h2 class="step-title">${icon('device')} Instal·lar l'aplicació al mòbil</h2>
        ${installInstructions()}
      </section>

      <section class="card">
        <h2 class="step-title">${icon('info')} Dades d'exemple</h2>
        <p class="muted small">Per provar l'aplicació amb uns quants clients inventats. Es poden esborrar en qualsevol moment sense tocar les dades reals.</p>
        ${hasDemo()
          ? `<button class="btn danger-light" type="button" id="demo-del">${icon('trash')} Esborrar les dades d'exemple</button>`
          : `<button class="btn light" type="button" id="demo-load">Carregar dades d'exemple</button>`}
      </section>
      <p class="muted small center">Llibreta de treballs · versió ${esc(window.APP_VERSION || '')}</p>`;

    sb().auth.getSession().then(({ data }) => {
      const em = data?.session?.user?.email;
      if (em) { $('#acc-email', el).textContent = 'Compte: ' + em; $('#pw-user', el).value = em; }
    }).catch(() => {});

    el.querySelectorAll('.pw-toggle').forEach(b => b.addEventListener('click', () => { const i = b.parentElement.querySelector('input'); i.type = i.type === 'password' ? 'text' : 'password'; b.textContent = i.type === 'password' ? 'Mostrar' : 'Amagar'; }));
    el.querySelectorAll('.toc a[href^="#cfg-"]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); $(a.getAttribute('href'), el)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }));

    $('#cfg-dades', el).addEventListener('submit', e => {
      e.preventDefault();
      busy(e.submitter || $('#cfg-dades button', el), async () => {
        const row = { ...q.settings(), business_name: $('#s-bname', el).value.trim(), owner_name: $('#s-oname', el).value.trim(), phone: $('#s-phone', el).value.trim(), email: $('#s-email', el).value.trim(), address: $('#s-address', el).value.trim(), nif: $('#s-nif', el).value.trim().toUpperCase() };
        await store.commit([{ table: 'settings', op: 'upsert', row }]);
        await reportSaved('Dades desades');
      });
    });
    $('#cfg-preus', el).addEventListener('submit', e => {
      e.preventDefault();
      busy(e.submitter || $('#cfg-preus button', el), async () => {
        const rate = parseNum($('#s-rate', el).value); const vat = parseNum($('#s-vat', el).value);
        if (rate === null || rate < 0 || rate > 1000) { toast('El preu per hora no és correcte', 'error'); return; }
        if (vat === null || vat < 0 || vat > 100) { toast('El percentatge d\'IVA no és correcte', 'error'); return; }
        await store.commit([{ table: 'settings', op: 'upsert', row: { ...q.settings(), default_hourly_rate: round2(rate), vat_enabled: $('#s-vat-on', el).checked, vat_pct: round2(vat) } }]);
        await reportSaved('Preus desats');
      });
    });
    $('#b-export', el).addEventListener('click', () => { exportBackup(); toast('Còpia descarregada. Guarda-la en un lloc segur.'); setTimeout(render, 300); });
    $('#b-restore', el).addEventListener('change', async e => { const f = e.target.files[0]; e.target.value = ''; if (f) await restoreFromFile(f); });
    $$('[data-csv]', el).forEach(b => b.addEventListener('click', () => exportCSV(b.dataset.csv)));
    $('#sync-panel', el).addEventListener('click', openSyncPanel);
    $('#logout', el).addEventListener('click', logout);
    $('[data-install-now]', el)?.addEventListener('click', async () => { await promptInstall(); render(); });
    $('#demo-load', el)?.addEventListener('click', e => busy(e.currentTarget, async () => { await loadDemo(); render(); }));
    $('#demo-del', el)?.addEventListener('click', e => busy(e.currentTarget, async () => {
      if (!await confirmBox('Esborrar les dades d\'exemple', 'S\'esborraran els clients d\'exemple i TOT el que s\'hi hagi apuntat. Les teves dades reals no es toquen.', 'Sí, esborrar-les', { danger: true })) return;
      await deleteDemo(); render();
    }));
    $('#cfg-compte', el).addEventListener('submit', e => {
      e.preventDefault();
      const err = $('#cfg-compte .form-error', el);
      busy(e.submitter || $('#cfg-compte button[type=submit]', el), async () => {
        err.textContent = '';
        const cur = $('#pw-cur', el).value, p1 = $('#pw-new', el).value, p2 = $('#pw-new2', el).value;
        if (!navigator.onLine) { err.textContent = 'Cal connexió a Internet per canviar la contrasenya.'; return; }
        if (!cur) { err.textContent = 'Escriu la contrasenya actual.'; return; }
        if (p1.length < 8) { err.textContent = 'La contrasenya nova ha de tenir com a mínim 8 caràcters.'; return; }
        if (p1 !== p2) { err.textContent = 'Les dues contrasenyes noves no coincideixen.'; return; }
        const { data } = await sb().auth.getSession();
        const em = data?.session?.user?.email;
        if (!em) { err.textContent = 'La sessió ha caducat. Torna a entrar.'; return; }
        const { error: e1 } = await sb().auth.signInWithPassword({ email: em, password: cur });
        if (e1) { err.textContent = e1.code === 'invalid_credentials' ? 'La contrasenya actual no és correcta.' : authErrorText(e1); return; }
        const { error: e2 } = await sb().auth.updateUser({ password: p1 });
        if (e2) { err.textContent = authErrorText(e2); return; }
        $$('#cfg-compte input[type=password]', el).forEach(i => { i.value = ''; });
        toast('Contrasenya canviada correctament');
      });
    });
  };
  render();
  return {};
});

// ------------------------- Paperera -------------------------
route(/^\/paperera$/, ({ el, setHeader }) => {
  setHeader('Paperera', '#/config');
  const render = () => {
    const clients = q.clients({ archived: true });
    const jobs = [...store.data.jobs.values()].filter(j => j.archived);
    const visits = [...store.data.visits.values()].filter(v => v.archived);
    el.innerHTML = `
      <p class="muted">Aquí hi ha tot el que has eliminat o arxivat. Res no s'esborra del tot fins que no ho decideixes tu.</p>
      <h2 class="section-title">Clients arxivats (${clients.length})</h2>
      <div class="list">${clients.length ? clients.map(c => `<div class="row-item"><div class="row-main"><div class="row-title">${esc(c.name)}</div><div class="row-sub">${esc(c.phone || '')}</div></div>
        <div class="row-actions"><button class="btn light" data-rc="${esc(c.id)}">${icon('restore')} Recuperar</button><button class="btn danger-light small" data-pc="${esc(c.id)}">Esborrar del tot</button></div></div>`).join('') : emptyState('users', 'Cap client arxivat.')}</div>
      <h2 class="section-title">Treballs a la paperera (${jobs.length})</h2>
      <div class="list">${jobs.length ? jobs.map(j => `<div class="row-item"><div class="row-main"><div class="row-title">${esc(j.title)}</div><div class="row-sub">${esc(q.client(j.client_id)?.name || '')}</div></div>
        <button class="btn light" data-rj="${esc(j.id)}">${icon('restore')} Recuperar</button></div>`).join('') : emptyState('briefcase', 'Cap treball a la paperera.')}</div>
      <h2 class="section-title">Visites a la paperera (${visits.length})</h2>
      <div class="list">${visits.length ? visits.map(v => { const j = q.job(v.job_id); return `<div class="row-item"><div class="row-main"><div class="row-title">${esc(formatDateShortDay(v.date))} · ${esc(formatMinutes(v.minutes))}</div><div class="row-sub">${esc(q.client(j?.client_id)?.name || '')} — ${esc(j?.title || '')}</div></div>
        <button class="btn light" data-rv="${esc(v.id)}">${icon('restore')} Recuperar</button></div>`; }).join('') : emptyState('note', 'Cap visita a la paperera.')}</div>`;
    const restore = (table, rec, msg) => store.commit([{ table, op: 'upsert', row: { ...rec, archived: false } }]).then(() => toast(msg));
    $$('[data-rc]', el).forEach(b => b.addEventListener('click', () => restore('clients', q.client(b.dataset.rc), 'Client recuperat')));
    $$('[data-rj]', el).forEach(b => b.addEventListener('click', () => restore('jobs', q.job(b.dataset.rj), 'Treball recuperat')));
    $$('[data-rv]', el).forEach(b => b.addEventListener('click', () => restore('visits', q.visit(b.dataset.rv), 'Visita recuperada')));
    $$('[data-pc]', el).forEach(b => b.addEventListener('click', async () => {
      const c = q.client(b.dataset.pc);
      if (!await confirmBox('Esborrar definitivament', `S'esborrarà per sempre el client «${c.name}» amb TOTS els seus treballs, visites i materials. Això NO es pot desfer. Si en tens una còpia de seguretat, la podràs restaurar.`, 'Sí, esborrar per sempre', { danger: true })) return;
      if (!await confirmBox('Últim avís', `Segur que vols esborrar «${c.name}» per sempre?`, 'Sí, esborrar', { danger: true })) return;
      await purgeClients([c.id]);
      await reportSaved('Client esborrat');
    }));
  };
  render();
  return { onData: render };
});
