// Instal·lació com a aplicació (PWA) al mòbil
import { icon } from '../icons.js';

let deferredPrompt = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredPrompt = e; });
window.addEventListener('appinstalled', () => { deferredPrompt = null; });

export const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
export const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isMobile = () => /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent) || isIOS();

export async function promptInstall() {
  if (!deferredPrompt) return false;
  deferredPrompt.prompt();
  const r = await deferredPrompt.userChoice.catch(() => null);
  deferredPrompt = null;
  return r?.outcome === 'accepted';
}

/** Avís a la pantalla d'inici (només al mòbil i si encara no està instal·lada) */
export function installHint() {
  let dismissed = false;
  try { dismissed = localStorage.getItem('llibreta-install-dismissed') === '1'; } catch { /* res */ }
  if (dismissed || isStandalone() || !isMobile()) return '';
  const how = deferredPrompt
    ? `<button class="btn primary" data-install-now>${icon('download')} Instal·lar ara</button>`
    : isIOS()
      ? '<p>Al Safari, toca el botó <b>Compartir</b> (el quadrat amb la fletxa cap amunt) i després <b>«Afegir a la pantalla d\'inici»</b>.</p>'
      : '<p>Obre el menú del navegador (els tres punts ⋮) i tria <b>«Instal·lar l\'aplicació»</b> o <b>«Afegir a la pantalla d\'inici»</b>.</p>';
  return `<div class="card install-card">
    <div class="install-head">${icon('device')}<b>Posa la llibreta a la pantalla del mòbil</b></div>
    ${how}
    <button class="btn link small" data-install-dismiss>Ara no, amagar aquest avís</button>
  </div>`;
}

export function installInstructions() {
  return `
    <h3>${icon('device')} Android (Chrome)</h3>
    <ol><li>Obre l'adreça de l'aplicació amb <b>Chrome</b>.</li><li>Toca el menú <b>⋮</b> (a dalt a la dreta).</li><li>Tria <b>«Instal·lar l'aplicació»</b> o <b>«Afegir a la pantalla d'inici»</b>.</li><li>Confirma. Apareixerà la icona de la llibreta.</li></ol>
    <h3>${icon('device')} iPhone (Safari)</h3>
    <ol><li>Obre l'adreça de l'aplicació amb <b>Safari</b>.</li><li>Toca el botó <b>Compartir</b> (quadrat amb una fletxa cap amunt).</li><li>Baixa i tria <b>«Afegir a la pantalla d'inici»</b>.</li><li>Toca <b>«Afegir»</b>.</li></ol>
    ${deferredPrompt ? `<button class="btn primary" data-install-now>${icon('download')} Instal·lar ara en aquest dispositiu</button>` : ''}
    ${isStandalone() ? '<p class="ok-text">' + icon('check') + ' Ja estàs fent servir l\'aplicació instal·lada.</p>' : ''}`;
}
