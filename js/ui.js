// Petites eines d'interfície: avisos, confirmacions, descàrregues
import { esc, isISODate, formatDate, weekdayName } from './core/format.js';
import { icon } from './icons.js';
import { STATUS } from './core/calc.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

let toastTimer = null;
/** Missatge breu a la part inferior. type: ok | warn | error | info */
export function toast(text, type = 'ok', ms = 3500) {
  const el = document.getElementById('toast');
  const ic = { ok: 'check', warn: 'cloudOff', error: 'alert', info: 'info' }[type] || 'info';
  el.className = `toast show ${type}`;
  el.innerHTML = `${icon(ic)}<span>${esc(text)}</span>`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = 'toast'; }, ms);
}

/**
 * Finestra de confirmació amb botons grans.
 * Retorna una promesa amb el valor del botó premut (o null si es tanca).
 * buttons: [{ label, value, kind: 'primary'|'danger'|'secondary' }]
 */
export function dialog({ title, html = '', text = '', buttons, withFields = false }) {
  return new Promise(resolve => {
    const root = document.getElementById('modal-root');
    const prevFocus = document.activeElement;
    root.innerHTML = `
      <div class="modal-back" data-close>
        <div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
          <h2 id="modal-title">${esc(title)}</h2>
          ${text ? `<p>${esc(text)}</p>` : ''}${html}
          <div class="modal-actions">
            ${buttons.map((b, i) => `<button type="button" class="btn ${b.kind || 'secondary'}" data-i="${i}">${esc(b.label)}</button>`).join('')}
          </div>
        </div>
      </div>`;
    const close = v => {
      const fields = {};
      root.querySelectorAll('input[id], textarea[id], select[id]').forEach(f => { fields[f.id] = f.type === 'checkbox' ? f.checked : f.value; });
      root.innerHTML = ''; document.removeEventListener('keydown', onKey); prevFocus?.focus?.();
      resolve(withFields ? { value: v, fields } : v);
    };
    const onKey = e => { if (e.key === 'Escape') close(null); };
    document.addEventListener('keydown', onKey);
    root.querySelector('.modal-back').addEventListener('click', e => { if (e.target.hasAttribute('data-close')) close(null); });
    root.querySelectorAll('[data-i]').forEach(b => b.addEventListener('click', () => close(buttons[Number(b.dataset.i)].value)));
    root.querySelectorAll('.modal input').forEach(inp => inp.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); root.querySelector('.modal-actions .primary')?.click(); }
    }));
    const field = root.querySelector('.modal input:not([type=hidden]), .modal textarea');
    const first = field || root.querySelector('.modal-actions .primary, .modal-actions .danger') || root.querySelector('[data-i]');
    first?.focus();
  });
}

export async function confirmBox(title, text, okLabel = 'Sí', { danger = false, cancelLabel = 'No, tornar' } = {}) {
  const r = await dialog({ title, text, buttons: [
    { label: okLabel, value: true, kind: danger ? 'danger' : 'primary' },
    { label: cancelLabel, value: false, kind: 'secondary' },
  ] });
  return r === true;
}

/** Descarrega un fitxer generat al moment */
export function downloadFile(name, content, mime) {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function statusPill(status) {
  const s = STATUS[status] || { short: status };
  return `<span class="pill st-${esc(status)}">${esc(s.short)}</span>`;
}

export function pendingSyncBadge(rec) {
  return rec && rec._pending ? `<span class="pill sync-pending" title="Encara no s'ha enviat al núvol">${icon('cloudOff')} Pendent d'enviar</span>` : '';
}

/** Evita doble clic: desactiva el botó mentre dura la tasca */
export async function busy(btn, fn) {
  if (btn.disabled) return;
  btn.disabled = true; btn.classList.add('is-busy');
  try { return await fn(); } finally { btn.disabled = false; btn.classList.remove('is-busy'); }
}

export function emptyState(iconName, text, extra = '') {
  return `<div class="empty">${icon(iconName)}<p>${esc(text)}</p>${extra}</div>`;
}

/**
 * Camp de data que sempre es mostra com a DD/MM/AAAA (amb el dia de la setmana),
 * sigui quin sigui l'idioma del navegador. En tocar-lo s'obre el calendari del mòbil.
 */
export function dateFieldHTML(id, value, label) {
  return `<div class="date-field"><span class="date-field-text" id="${id}-txt" aria-hidden="true"></span>${icon('calendar')}<span class="date-field-cta" aria-hidden="true">Canviar</span><input type="date" id="${id}" value="${esc(value)}" aria-label="${esc(label)}" required></div>`;
}
export function bindDateField(root, id, onChange) {
  const inp = root.querySelector('#' + id);
  const txt = root.querySelector('#' + id + '-txt');
  const show = () => {
    const v = inp.value;
    txt.textContent = isISODate(v) ? `${weekdayName(v).replace(/^./, c => c.toUpperCase())}, ${formatDate(v)}` : 'Tria la data';
  };
  const changed = () => { show(); onChange?.(inp.value); };
  inp.addEventListener('input', changed);
  inp.addEventListener('change', changed);
  inp.addEventListener('click', () => { try { inp.showPicker?.(); } catch { /* el navegador obre el calendari pel seu compte */ } });
  show();
  return { set(v) { inp.value = v; show(); }, get value() { return inp.value; } };
}
