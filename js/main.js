// Punt d'entrada de l'aplicació
window.APP_VERSION = '1.0.0';

import { start } from './app.js';
import './views/home.js';
import './views/visitForm.js';
import './views/clients.js';
import './views/job.js';
import './views/pending.js';
import './views/summary.js';
import './views/settings.js';
import './views/print.js';

// Service worker: permet obrir l'aplicació sense connexió i instal·lar-la al mòbil
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker?.register('./sw.js', { scope: './' }).catch(e => console.warn('Service worker no registrat:', e));
  });
}

// Demana al navegador que no esborri les dades locals (útil per a les dades pendents d'enviar)
navigator.storage?.persist?.().catch(() => {});

start().catch(e => {
  console.error(e);
  const a = document.getElementById('auth');
  a.hidden = false;
  a.innerHTML = '<div class="auth-card"><h1>Llibreta de treballs</h1><p>No s\'ha pogut obrir l\'aplicació. Tanca-la i torna-la a obrir.</p><p class="muted small"></p><button class="btn primary big" type="button">Tornar-ho a provar</button></div>';
  a.querySelector('.muted').textContent = String(e?.message || e);
  a.querySelector('button').addEventListener('click', () => location.reload());
});
