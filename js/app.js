// =====================================================================
//  Llibreta de treballs — arrencada, navegació i inici de sessió
// =====================================================================
import { sb, configProblem, storedSession, isNetworkAuthError, authErrorText, keepSession, setKeepSession } from './supa.js';
import * as store from './core/store.js';
import { esc, formatDateTime } from './core/format.js';
import { icon } from './icons.js';
import { $, toast, dialog, confirmBox, busy } from './ui.js';
import { countJobs, settings as getSettings } from './core/queries.js';

// ------------------------- Navegació -------------------------
const routes = [];
export function route(re, handler) { routes.push({ re, handler }); }
export function go(hash) { if (location.hash === hash) renderRoute(); else location.hash = hash; }

let current = null;
let appStarted = false;
const isAuthHash = h => /(^|[#&?/])(access_token|refresh_token|error_description|error_code)=/.test(h);

function setHeader(title, back) {
  $('#top-title').textContent = title;
  const b = $('#top-back');
  if (back) { b.hidden = false; b.dataset.href = back; } else { b.hidden = true; }
  document.title = title ? `${title} · Llibreta de treballs` : 'Llibreta de treballs';
}

function markNav(path) {
  const top = '/' + (path.split('/')[1] || 'inici');
  const map = { '/client': '/clients', '/client-nou': '/clients', '/treball': '/clients', '/intervencio': '/apuntar', '/sense-preu': '/pendents' };
  const active = map[top] || top;
  document.querySelectorAll('#bottom-nav a').forEach(a => a.classList.toggle('active', a.getAttribute('href') === '#' + active));
}

export async function renderRoute() {
  if (!appStarted) return;
  const hash = location.hash || '#/inici';
  if (isAuthHash(hash)) return;
  const [path, qs] = hash.slice(1).split('?');
  const query = Object.fromEntries(new URLSearchParams(qs || ''));
  try { current?.destroy?.(); } catch (e) { console.error(e); }
  current = null;
  const view = $('#view');
  document.body.classList.toggle('print-mode', path.startsWith('/imprimir'));
  for (const r of routes) {
    const m = path.match(r.re);
    if (!m) continue;
    view.innerHTML = '';
    view.scrollTop = 0; window.scrollTo(0, 0);
    markNav(path);
    const ctx = { params: m.slice(1).map(decodeURIComponent), query, el: view, setHeader };
    try {
      current = (await r.handler(ctx)) || null;
    } catch (e) {
      console.error(e);
      view.innerHTML = `<div class="card error-card">${icon('alert')}<p>S'ha produït un error en obrir aquesta pantalla.</p><p class="muted small">${esc(e.message || e)}</p><a class="btn primary" href="#/inici">Tornar a l'inici</a></div>`;
    }
    return;
  }
  location.hash = '#/inici';
}

// Les pantalles amb dades es refresquen quan arriben canvis (p. ex. des de l'ordinador)
let dataTimer = null;
store.subscribe(kind => {
  if (kind === 'data') {
    clearTimeout(dataTimer);
    dataTimer = setTimeout(() => { if (current?.onData) { try { current.onData(); } catch (e) { console.error(e); } } updateBadges(); }, 120);
  }
  updateSyncIndicator();
});

function updateBadges() {
  const n = countJobs('pendent');
  const b = $('#badge-pendents');
  if (b) { b.textContent = n > 99 ? '99+' : String(n); b.hidden = n === 0; }
}

// ------------------------- Indicador de sincronització -------------------------
function syncState() {
  const pending = store.pendingCount();
  const failed = store.failedOps().length;
  const s = store.status;
  if (s.authProblem) return { cls: 'bad', ic: 'lock', text: 'Cal entrar de nou' };
  if (failed) return { cls: 'bad', ic: 'alert', text: 'Error en desar' };
  if (s.syncing && pending) return { cls: 'busy', ic: 'sync', text: 'Enviant…' };
  if (!s.online) return pending ? { cls: 'warn', ic: 'cloudOff', text: `Sense connexió · ${pending} per enviar` } : { cls: 'off', ic: 'cloudOff', text: 'Sense connexió' };
  if (pending) return { cls: 'warn', ic: 'cloud', text: `${pending} per enviar` };
  return { cls: 'ok', ic: 'check', text: 'Tot desat' };
}
function updateSyncIndicator() {
  const btn = $('#sync-btn');
  if (!btn) return;
  const st = syncState();
  btn.className = `sync-ind ${st.cls}`;
  btn.innerHTML = `${icon(st.ic)}<span>${esc(st.text)}</span>`;
  btn.setAttribute('aria-label', 'Estat de les dades: ' + st.text);
  const banner = $('#auth-banner');
  if (banner) banner.hidden = !store.status.authProblem;
}

export async function openSyncPanel() {
  const pending = store.pendingCount();
  const failed = store.failedOps();
  const s = store.status;
  let html = '';
  if (!pending) html += `<p class="ok-text">${icon('check')} Totes les dades estan desades al núvol. Les pots consultar des de qualsevol dispositiu.</p>`;
  else if (!s.online) html += `<p class="warn-text">${icon('cloudOff')} No hi ha connexió. Tens <b>${pending}</b> canvi${pending > 1 ? 's' : ''} desat${pending > 1 ? 's' : ''} en aquest dispositiu que s'enviaran automàticament quan tornis a tenir cobertura. <b>No tanquis la sessió</b> fins aleshores.</p>`;
  else html += `<p class="warn-text">${icon('cloud')} Hi ha <b>${pending}</b> canvi${pending > 1 ? 's' : ''} pendent${pending > 1 ? 's' : ''} d'enviar al núvol.</p>`;
  if (failed.length) {
    html += `<div class="error-box"><p><b>El servidor no ha acceptat ${failed.length} canvi${failed.length > 1 ? 's' : ''}.</b></p><ul>${failed.slice(0, 5).map(f => `<li>${esc(f.failed)}</li>`).join('')}</ul><p class="small">Pots tornar-ho a provar o descartar aquests canvis (es recuperarà la versió que hi ha al núvol).</p></div>`;
  }
  if (s.authProblem) html += `<p class="error-text">${icon('lock')} La sessió ha caducat. Torna a entrar per poder enviar els canvis. No es perdrà res.</p>`;
  html += `<p class="muted small">Última comprovació amb el núvol: ${s.lastSync ? esc(formatDateTime(s.lastSync)) : 'encara cap'}</p>`;
  const buttons = [{ label: 'Comprovar ara', value: 'sync', kind: 'primary' }];
  if (failed.length) buttons.push({ label: 'Tornar a provar', value: 'retry', kind: 'primary' }, { label: 'Descartar els canvis amb error', value: 'discard', kind: 'danger' });
  if (s.authProblem) buttons.unshift({ label: 'Entrar de nou', value: 'login', kind: 'primary' });
  buttons.push({ label: 'Tancar', value: null, kind: 'secondary' });
  const r = await dialog({ title: 'Estat de les dades', html, buttons });
  if (r === 'sync') { await store.sync({ pull: true }); reportSync(); }
  if (r === 'retry') { await store.retryFailed(); reportSync(); }
  if (r === 'discard') {
    if (await confirmBox('Descartar canvis', 'Es perdran els canvis que el servidor no ha acceptat i es recuperarà la versió del núvol. Vols continuar?', 'Sí, descartar', { danger: true })) {
      await store.discardFailed(); reportSync();
    }
  }
  if (r === 'login') showLogin({ message: 'Torna a entrar per enviar els canvis pendents.' });
}

function reportSync() {
  const st = syncState();
  toast(st.text === 'Tot desat' ? 'Tot desat al núvol' : st.text, st.cls === 'ok' ? 'ok' : st.cls === 'bad' ? 'error' : 'warn');
}

// ------------------------- Pantalles d'accés -------------------------
function authScreen(inner) {
  $('#shell').hidden = true;
  const a = $('#auth');
  a.hidden = false;
  a.innerHTML = `<div class="auth-card"><div class="auth-brand"><img src="icons/icon-192.png" alt="" width="72" height="72"><h1>Llibreta de treballs</h1></div>${inner}</div>`;
  return a;
}

export function showLogin({ message = '', email = '' } = {}) {
  const lastEmail = email || (() => { try { return localStorage.getItem('llibreta-last-email') || ''; } catch { return ''; } })();
  const a = authScreen(`
    <form id="login-form" method="post" action="#" novalidate>
      ${message ? `<p class="info-text">${esc(message)}</p>` : ''}
      <label for="login-email">Correu electrònic</label>
      <input id="login-email" name="email" type="email" autocomplete="username" inputmode="email" autocapitalize="off" spellcheck="false" required value="${esc(lastEmail)}">
      <label for="login-password">Contrasenya</label>
      <div class="pw-wrap">
        <input id="login-password" name="password" type="password" autocomplete="current-password" required>
        <button type="button" class="pw-toggle" aria-label="Mostrar la contrasenya">Mostrar</button>
      </div>
      <label class="check"><input type="checkbox" id="login-keep" ${keepSession() ? 'checked' : ''}><span>Mantenir la sessió iniciada en aquest dispositiu</span></label>
      <p class="muted small">Desmarca-ho si l'ordinador o el mòbil no és teu.</p>
      <p class="form-error" role="alert" aria-live="assertive"></p>
      <button class="btn primary big" type="submit">${icon('lock')} Entrar</button>
    </form>
    <button type="button" class="btn link" id="forgot-btn">He oblidat la contrasenya</button>`);
  const form = $('#login-form', a);
  const err = $('.form-error', a);
  bindPwToggle(a);
  (lastEmail ? $('#login-password', a) : $('#login-email', a)).focus();
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const email = $('#login-email', a).value.trim();
    const password = $('#login-password', a).value;
    err.textContent = '';
    if (!email || !password) { err.textContent = 'Escriu el correu i la contrasenya.'; return; }
    const btn = form.querySelector('button[type=submit]');
    await busy(btn, async () => {
      setKeepSession($('#login-keep', a).checked);
      const { data, error } = await sb().auth.signInWithPassword({ email, password });
      if (error) { err.textContent = authErrorText(error); return; }
      try { localStorage.setItem('llibreta-last-email', email); } catch { /* res */ }
      await enterApp(data.user);
    });
  });
  $('#forgot-btn', a).addEventListener('click', () => showForgot($('#login-email', a).value.trim()));
}

function bindPwToggle(root) {
  root.querySelectorAll('.pw-toggle').forEach(b => b.addEventListener('click', () => {
    const inp = b.parentElement.querySelector('input');
    const show = inp.type === 'password';
    inp.type = show ? 'text' : 'password';
    b.textContent = show ? 'Amagar' : 'Mostrar';
    b.setAttribute('aria-label', show ? 'Amagar la contrasenya' : 'Mostrar la contrasenya');
  }));
}

function appBaseUrl() { return location.origin + location.pathname; }

function showForgot(email = '') {
  const a = authScreen(`
    <form id="forgot-form" novalidate>
      <h2>Recuperar la contrasenya</h2>
      <p>Escriu el teu correu. Rebràs un missatge amb un enllaç per posar una contrasenya nova.</p>
      <label for="forgot-email">Correu electrònic</label>
      <input id="forgot-email" type="email" autocomplete="username" inputmode="email" autocapitalize="off" spellcheck="false" required value="${esc(email)}">
      <p class="form-error" role="alert"></p>
      <button class="btn primary big" type="submit">Enviar-me l'enllaç</button>
    </form>
    <button type="button" class="btn link" id="back-login">Tornar a l'inici de sessió</button>`);
  $('#forgot-email', a).focus();
  $('#back-login', a).addEventListener('click', () => showLogin());
  $('#forgot-form', a).addEventListener('submit', async e => {
    e.preventDefault();
    const err = $('.form-error', a);
    const em = $('#forgot-email', a).value.trim();
    if (!/^\S+@\S+\.\S+$/.test(em)) { err.textContent = 'Escriu un correu electrònic vàlid.'; return; }
    await busy(e.submitter || $('#forgot-form button', a), async () => {
      const { error } = await sb().auth.resetPasswordForEmail(em, { redirectTo: appBaseUrl() });
      if (error && isNetworkAuthError(error)) { err.textContent = authErrorText(error); return; }
      if (error && (error.status === 429 || /rate/i.test(error.message) || error.code === 'email_address_not_authorized' || error.code === 'over_email_send_rate_limit')) { err.textContent = authErrorText(error); return; }
      authScreen(`<div class="ok-text big-msg">${icon('check')}<p>Si el correu és el de l'aplicació, d'aquí a uns minuts rebràs un missatge. Obre l'enllaç del missatge per posar una contrasenya nova.</p><p class="muted small">Revisa també la carpeta de correu brossa.</p></div><button type="button" class="btn secondary big" id="back-login2">Tornar a l'inici de sessió</button>`);
      $('#back-login2').addEventListener('click', () => showLogin());
    });
  });
}

function showNewPassword() {
  history.replaceState(null, '', location.pathname + location.search);
  const a = authScreen(`
    <form id="newpw-form" novalidate>
      <h2>Posa una contrasenya nova</h2>
      <input type="email" name="email" autocomplete="username" hidden value="${esc(storedSession()?.user?.email || '')}">
      <label for="newpw1">Contrasenya nova (mínim 8 caràcters)</label>
      <div class="pw-wrap"><input id="newpw1" type="password" autocomplete="new-password" minlength="8" required><button type="button" class="pw-toggle">Mostrar</button></div>
      <label for="newpw2">Repeteix la contrasenya</label>
      <div class="pw-wrap"><input id="newpw2" type="password" autocomplete="new-password" minlength="8" required><button type="button" class="pw-toggle">Mostrar</button></div>
      <p class="form-error" role="alert"></p>
      <button class="btn primary big" type="submit">Desar la contrasenya</button>
    </form>`);
  bindPwToggle(a);
  $('#newpw1', a).focus();
  $('#newpw-form', a).addEventListener('submit', async e => {
    e.preventDefault();
    const err = $('.form-error', a);
    const p1 = $('#newpw1', a).value, p2 = $('#newpw2', a).value;
    if (p1.length < 8) { err.textContent = 'La contrasenya ha de tenir com a mínim 8 caràcters.'; return; }
    if (p1 !== p2) { err.textContent = 'Les dues contrasenyes no coincideixen.'; return; }
    await busy($('#newpw-form button[type=submit]', a), async () => {
      const { data, error } = await sb().auth.updateUser({ password: p1 });
      if (error) { err.textContent = authErrorText(error); return; }
      toast('Contrasenya canviada correctament');
      await enterApp(data.user);
    });
  });
}

function showConfigError(msg) {
  $('#shell').hidden = true;
  const a = $('#auth'); a.hidden = false;
  a.innerHTML = `<div class="auth-card"><div class="auth-brand"><img src="icons/icon-192.png" alt="" width="72" height="72"><h1>Llibreta de treballs</h1></div>
    <div class="error-box">${icon('alert')}<p><b>L'aplicació encara no està configurada.</b></p><p>${esc(msg)}</p><p class="small">Consulta el fitxer README.md, apartat «Connectar l'aplicació amb Supabase».</p></div></div>`;
}

// ------------------------- Entrada a l'aplicació -------------------------
let listenersReady = false;
export async function enterApp(user, { offline = false } = {}) {
  await store.init(user.id, sb());
  store.status.authProblem = false;
  $('#auth').hidden = true; $('#auth').innerHTML = '';
  $('#shell').hidden = false;
  appStarted = true;
  if (isAuthHash(location.hash)) history.replaceState(null, '', location.pathname + '#/inici');
  if (!listenersReady) setupListeners();
  updateBadges(); updateSyncIndicator();
  await renderRoute();
  if (offline) toast('Sense connexió: treballes amb les dades d\'aquest dispositiu', 'warn', 5000);
  await store.sync({ pull: true });
  await ensureSettings();
}

async function ensureSettings() {
  // Es crea la configuració per defecte només si el servidor confirma que no n'hi ha
  if (store.status.lastSync && getSettings()._missing && !store.isPending('settings', store.getUserId())) {
    const { DEFAULT_SETTINGS } = await import('./core/queries.js');
    await store.commit([{ table: 'settings', op: 'upsert', row: { ...DEFAULT_SETTINGS, user_id: store.getUserId() } }]);
  }
}

function setupListeners() {
  listenersReady = true;
  window.addEventListener('hashchange', renderRoute);
  window.addEventListener('online', () => { store.status.online = true; store.sync({ pull: true }).then(ensureSettings); });
  window.addEventListener('offline', () => { store.status.online = false; updateSyncIndicator(); });
  let lastPull = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Date.now() - lastPull > 20000) { lastPull = Date.now(); store.sync({ pull: true }); }
  });
  setInterval(() => {
    if (store.pendingCount() && !store.status.syncing) store.sync({ pull: false });
    else if (document.visibilityState === 'visible' && Date.now() - lastPull > 120000) { lastPull = Date.now(); store.sync({ pull: true }); }
  }, 30000);
  $('#top-back').addEventListener('click', () => go($('#top-back').dataset.href || '#/inici'));
  $('#sync-btn').addEventListener('click', openSyncPanel);
  $('#auth-banner-btn').addEventListener('click', () => showLogin({ message: 'Torna a entrar per enviar els canvis pendents.' }));
  window.addEventListener('beforeunload', e => {
    if (store.pendingCount() && !navigator.onLine) { e.preventDefault(); e.returnValue = ''; }
  });
}

export async function logout() {
  const n = store.pendingCount();
  const ok = n
    ? await confirmBox('Hi ha canvis sense enviar', `Hi ha ${n} canvi${n > 1 ? 's' : ''} que encara no s'han desat al núvol. Si tanques la sessió ara, ES PERDRAN. Espera a tenir connexió.`, 'Tancar igualment i perdre\'ls', { danger: true, cancelLabel: 'No tancar la sessió' })
    : await confirmBox('Tancar la sessió', 'Vols tancar la sessió en aquest dispositiu? Les dades continuaran desades al núvol.', 'Sí, tancar la sessió');
  if (!ok) return;
  try { await sb().auth.signOut({ scope: 'local' }); } catch (e) { console.warn(e); }
  await store.clearLocal();
  appStarted = false;
  history.replaceState(null, '', location.pathname);
  location.reload();
}

// ------------------------- Arrencada -------------------------
export async function start() {
  const problem = configProblem();
  if (problem) return showConfigError(problem);
  const startHash = location.hash;
  const isRecovery = /type=recovery/.test(startHash);
  const linkError = /error_description=/.test(startHash) ? new URLSearchParams(startHash.replace(/^#\/?/, '')).get('error_description') : null;
  const client = sb();
  client.auth.onAuthStateChange(event => {
    if (event === 'PASSWORD_RECOVERY') setTimeout(showNewPassword, 0);
  });
  let session = null, error = null;
  try { ({ data: { session }, error } = await client.auth.getSession()); } catch (e) { error = e; }
  if (isRecovery && session) return showNewPassword();
  if (session) return enterApp(session.user);
  const stored = storedSession();
  if (stored?.user?.id && (!navigator.onLine || isNetworkAuthError(error))) return enterApp(stored.user, { offline: true });
  // Sense sessió: s'esborren les dades locals si no hi ha res pendent d'enviar
  if (!(await store.hasLocalPending())) { try { await store.clearLocal(); } catch { /* res */ } }
  if (linkError) { history.replaceState(null, '', location.pathname); return showLogin({ message: 'L\'enllaç no és vàlid o ha caducat. Si cal, demana\'n un de nou amb «He oblidat la contrasenya».' }); }
  showLogin();
}
