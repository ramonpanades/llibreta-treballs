// Connexió amb Supabase (autenticació i base de dades)
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

export const AUTH_STORAGE_KEY = 'llibreta-auth';
const KEEP_KEY = 'llibreta-keep-session';

/** Retorna un missatge si la configuració no és correcta o és perillosa */
export function configProblem() {
  const url = String(SUPABASE_URL || '').trim();
  const key = String(SUPABASE_KEY || '').trim();
  if (!url || url.includes('EL-TEU-PROJECTE') || !/^https:\/\/[^/]+$/.test(url.replace(/\/$/, '')))
    return 'Falta indicar l\'adreça del projecte de Supabase al fitxer js/config.js.';
  if (!key || key.includes('ENGANXA'))
    return 'Falta indicar la clau pública de Supabase al fitxer js/config.js.';
  if (key.startsWith('sb_secret_'))
    return 'PERILL: al fitxer js/config.js hi ha la clau SECRETA de Supabase. Esborra-la immediatament, posa-hi la clau pública (Publishable key) i, a Supabase, genera una clau secreta nova.';
  if (key.startsWith('eyJ')) {
    try {
      const payload = JSON.parse(atob(key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      if (payload.role === 'service_role')
        return 'PERILL: al fitxer js/config.js hi ha la clau «service_role». Esborra-la immediatament, posa-hi la clau «anon public» i, a Supabase, canvia les claus del projecte.';
    } catch { return 'La clau de js/config.js no té un format vàlid.'; }
  } else if (!key.startsWith('sb_publishable_')) {
    return 'La clau de js/config.js no té un format vàlid. Ha de començar per sb_publishable_ o per eyJ.';
  }
  return null;
}

export function keepSession() { try { return localStorage.getItem(KEEP_KEY) !== '0'; } catch { return true; } }
export function setKeepSession(v) { try { localStorage.setItem(KEEP_KEY, v ? '1' : '0'); } catch { /* res */ } }

// Emmagatzematge de la sessió: permanent (dispositiu de confiança) o només
// mentre el navegador estigui obert.
const sessionStorageAdapter = {
  getItem(k) { try { return localStorage.getItem(k) ?? sessionStorage.getItem(k); } catch { return null; } },
  setItem(k, v) {
    try {
      if (keepSession()) { localStorage.setItem(k, v); sessionStorage.removeItem(k); }
      else { sessionStorage.setItem(k, v); localStorage.removeItem(k); }
    } catch { /* res */ }
  },
  removeItem(k) { try { localStorage.removeItem(k); sessionStorage.removeItem(k); } catch { /* res */ } },
};

/** Sessió desada al dispositiu (encara que estigui caducada): permet obrir l'app sense connexió */
export function storedSession() {
  try { const raw = sessionStorageAdapter.getItem(AUTH_STORAGE_KEY); return raw ? JSON.parse(raw) : null; } catch { return null; }
}

let client = null;
export function sb() {
  if (!client) {
    client = window.supabase.createClient(SUPABASE_URL.replace(/\/$/, ''), SUPABASE_KEY, {
      auth: {
        storage: sessionStorageAdapter,
        storageKey: AUTH_STORAGE_KEY,
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: 'implicit', // l'enllaç de recuperació funciona encara que s'obri en un altre dispositiu
      },
    });
  }
  return client;
}

export function isNetworkAuthError(error) {
  if (!error) return false;
  return error.name === 'AuthRetryableFetchError' || error.status === 0 || /fetch|network|load failed/i.test(error.message || '');
}

/** Tradueix els errors d'autenticació a missatges comprensibles */
export function authErrorText(error) {
  if (!error) return '';
  if (isNetworkAuthError(error)) return 'No hi ha connexió a Internet. Torna-ho a provar quan en tinguis.';
  const code = error.code || '';
  const m = (error.message || '').toLowerCase();
  if (code === 'invalid_credentials' || m.includes('invalid login')) return 'El correu o la contrasenya no són correctes.';
  if (code === 'email_not_confirmed' || m.includes('not confirmed')) return 'Aquest correu encara no està confirmat. Revisa la configuració de l\'usuari a Supabase.';
  if (code === 'over_request_rate_limit' || code === 'over_email_send_rate_limit' || m.includes('rate limit') || error.status === 429) return 'Massa intents seguits. Espera uns minuts i torna-ho a provar.';
  if (code === 'weak_password' || m.includes('password should')) return 'La contrasenya és massa feble. Fes-la més llarga (mínim 8 caràcters).';
  if (code === 'same_password') return 'La contrasenya nova ha de ser diferent de l\'actual.';
  if (code === 'signup_disabled') return 'No es permet crear comptes nous.';
  if (code === 'email_address_not_authorized' || m.includes('not authorized')) return 'Supabase no pot enviar correus a aquesta adreça. Consulta el README, apartat «Recuperació de la contrasenya».';
  if (code === 'otp_expired' || m.includes('expired')) return 'L\'enllaç ha caducat. Demana\'n un de nou.';
  return 'No s\'ha pogut completar l\'operació (' + (error.message || 'error desconegut') + ').';
}
