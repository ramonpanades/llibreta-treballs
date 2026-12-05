// =====================================================================
//  Prova de seguretat contra el projecte REAL de Supabase
// ---------------------------------------------------------------------
//  Comprova, des de fora, que un visitant sense sessió no pot llegir ni
//  escriure res, que no es poden crear comptes nous i que no hi ha cap
//  clau secreta al codi. Opcionalment, amb l'usuari i la contrasenya,
//  comprova que l'usuari només pot tocar les seves dades.
//
//  Requisit: Node.js 18 o superior (no cal instal·lar res més).
//  Ús (des de la carpeta del projecte):
//      node tests/prova-seguretat-supabase.mjs
//      EMAIL=el-teu@correu.cat PASSWORD='***' node tests/prova-seguretat-supabase.mjs
//
//  No modifica les teves dades: si es fa la prova amb sessió, crea un
//  client de prova i l'esborra immediatament.
// =====================================================================
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const cfg = readFileSync(join(ROOT, 'js/config.js'), 'utf8');
const URL_ = (cfg.match(/SUPABASE_URL\s*=\s*['"]([^'"]+)['"]/) || [])[1]?.replace(/\/$/, '');
const KEY = (cfg.match(/SUPABASE_KEY\s*=\s*['"]([^'"]+)['"]/) || [])[1];
const TABLES = ['settings', 'clients', 'jobs', 'visits', 'materials', 'material_catalog'];
let fails = 0;
const ok = (cond, msg, extra = '') => { console.log(`${cond ? '  OK   ' : '  FALLA'} ${msg}${!cond && extra ? '  → ' + extra : ''}`); if (!cond) fails++; };

function decodeJwt(t) { try { return JSON.parse(Buffer.from(t.split('.')[1], 'base64url').toString()); } catch { return null; } }

console.log('\n1. Claus al codi del repositori');
ok(URL_ && !URL_.includes('EL-TEU-PROJECTE'), 'js/config.js té l\'adreça del projecte', 'omple js/config.js');
ok(KEY && !KEY.includes('ENGANXA'), 'js/config.js té una clau', 'omple js/config.js');
ok(KEY && !KEY.startsWith('sb_secret_') && decodeJwt(KEY)?.role !== 'service_role', 'La clau de js/config.js és PÚBLICA (no és secreta ni service_role)');
const found = [];
(function walk(dir) {
  for (const f of readdirSync(dir)) {
    if (['.git', 'node_modules', 'vendor'].includes(f)) continue;
    const p = join(dir, f); const st = statSync(p);
    if (st.isDirectory()) walk(p);
    else if (st.size < 2_000_000 && /\.(js|mjs|html|json|md|sql|txt|py|webmanifest|css)$/.test(f)) {
      const txt = readFileSync(p, 'utf8');
      if (/sb_secret_[A-Za-z0-9_-]{10,}/.test(txt)) found.push(p);
      for (const m of txt.match(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g) || []) if (decodeJwt(m)?.role === 'service_role') found.push(p);
    }
  }
})(ROOT);
ok(found.length === 0, 'Cap fitxer del projecte conté claus secretes', found.join(', '));
if (!URL_ || !KEY || URL_.includes('EL-TEU-PROJECTE')) { console.log('\nOmple js/config.js i torna-ho a provar.'); process.exit(1); }

const anonHeaders = { apikey: KEY, 'Content-Type': 'application/json' };
if (KEY.startsWith('eyJ')) anonHeaders.Authorization = 'Bearer ' + KEY;

console.log('\n2. Visitant sense sessió (algú que coneix l\'adreça i el codi)');
for (const t of TABLES) {
  const r = await fetch(`${URL_}/rest/v1/${t}?select=*&limit=5`, { headers: anonHeaders });
  const body = await r.text();
  const blocked = r.status === 401 || r.status === 403 || (r.status === 200 && body.trim() === '[]');
  ok(blocked, `No pot llegir la taula ${t}`, `estat ${r.status}: ${body.slice(0, 120)}`);
}
{
  const r = await fetch(`${URL_}/rest/v1/clients`, { method: 'POST', headers: anonHeaders, body: JSON.stringify({ id: randomUUID(), name: 'Intrús' }) });
  ok(r.status === 401 || r.status === 403, 'No pot crear clients', `estat ${r.status}`);
}

console.log('\n3. Registre públic de comptes');
{
  const email = `prova-${Date.now()}@example.com`;
  const r = await fetch(`${URL_}/auth/v1/signup`, { method: 'POST', headers: anonHeaders, body: JSON.stringify({ email, password: randomUUID() }) });
  const body = await r.text();
  ok(r.status >= 400, 'No es poden crear comptes nous des de fora', `estat ${r.status}. ATENCIÓ: revisa Authentication → Users i esborra «${email}» si hi apareix. ${body.slice(0, 120)}`);
}

const EMAIL = process.env.EMAIL, PASSWORD = process.env.PASSWORD;
if (EMAIL && PASSWORD) {
  console.log('\n4. Amb la sessió de l\'usuari autoritzat');
  const r = await fetch(`${URL_}/auth/v1/token?grant_type=password`, { method: 'POST', headers: anonHeaders, body: JSON.stringify({ email: EMAIL, password: PASSWORD }) });
  const j = await r.json().catch(() => ({}));
  ok(r.ok && j.access_token, 'Es pot iniciar la sessió', j.error_description || j.msg || r.status);
  if (j.access_token) {
    const H = { apikey: KEY, Authorization: 'Bearer ' + j.access_token, 'Content-Type': 'application/json', Prefer: 'return=minimal' };
    const uid = j.user.id;
    const r1 = await fetch(`${URL_}/rest/v1/clients?select=id&limit=1`, { headers: H });
    ok(r1.status === 200, 'Pot llegir les seves dades');
    const r2 = await fetch(`${URL_}/rest/v1/clients`, { method: 'POST', headers: H, body: JSON.stringify({ id: randomUUID(), user_id: randomUUID(), name: 'PROVA: a nom d\'un altre' }) });
    ok(r2.status >= 400, 'No pot crear dades a nom d\'un altre usuari', `estat ${r2.status}`);
    const cid = randomUUID();
    const r3 = await fetch(`${URL_}/rest/v1/clients`, { method: 'POST', headers: H, body: JSON.stringify({ id: cid, user_id: uid, name: 'PROVA DE SEGURETAT (s\'esborra sola)' }) });
    ok(r3.status === 201, 'Pot crear un client propi', `estat ${r3.status} ${await r3.text()}`);
    const r4 = await fetch(`${URL_}/rest/v1/jobs`, { method: 'POST', headers: H, body: JSON.stringify({ id: randomUUID(), user_id: uid, client_id: randomUUID(), title: 'PROVA' }) });
    ok(r4.status >= 400, 'La base de dades rebutja un treball d\'un client inexistent');
    const r5 = await fetch(`${URL_}/rest/v1/visits`, { method: 'POST', headers: H, body: JSON.stringify({ id: randomUUID(), user_id: uid, job_id: randomUUID(), date: '2026-01-01', minutes: -5 }) });
    ok(r5.status >= 400, 'La base de dades rebutja dades incorrectes (minuts negatius)');
    const r6 = await fetch(`${URL_}/rest/v1/clients?id=eq.${cid}`, { method: 'DELETE', headers: H });
    ok(r6.status === 204, 'El client de prova s\'ha esborrat');
  }
} else {
  console.log('\n4. (Opcional) Per provar també amb sessió:  EMAIL=... PASSWORD=... node tests/prova-seguretat-supabase.mjs');
}

console.log(fails ? `\n${fails} PROVA(ES) HAN FALLAT. Revisa el README, apartat «Seguretat».` : '\nTOTES LES PROVES DE SEGURETAT HAN PASSAT.');
process.exit(fails ? 1 : 0);
