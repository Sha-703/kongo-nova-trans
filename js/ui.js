/* Kongo Nova Trans — utilitaires d'interface */

import { getConfig } from './config.js';

/* --------------------------------------------------------------------------
   Texte / nombres / dates
   -------------------------------------------------------------------------- */

export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));
}

const nf = new Intl.NumberFormat('fr-FR', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2
});

export function fmtNumber(n) {
  const v = Number(n ?? 0);
  return nf.format(Number.isFinite(v) ? v : 0);
}

export function money(n, currency = 'USD') {
  const value = fmtNumber(n);
  return currency === 'FC' ? `${value} FC` : `$ ${value}`;
}

export function moneyHtml(n, currency = 'USD') {
  const value = esc(fmtNumber(n));
  return currency === 'FC'
    ? `${value}<span class="cur">FC</span>`
    : `<span class="cur">$</span> ${value}`;
}

export function initials(name) {
  const parts = String(name || '?').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

const dateFmt = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: 'short' });
const dateYearFmt = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
const timeFmt = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });
const fullFmt = new Intl.DateTimeFormat('fr-FR', {
  day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit'
});

export function fmtDate(iso, withYear = false) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d)) return '—';
  return (withYear ? dateYearFmt : dateFmt).format(d);
}

export function fmtTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return isNaN(d) ? '' : timeFmt.format(d);
}

export function fmtDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d)) return '—';
  const today = new Date();
  if (d.toDateString() === today.toDateString()) return `Aujourd’hui, ${timeFmt.format(d)}`;
  return fullFmt.format(d);
}

export function dayLabel(iso) {
  const d = new Date(iso);
  const now = new Date();
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (d.toDateString() === now.toDateString()) return 'Aujourd’hui';
  if (d.toDateString() === y.toDateString()) return 'Hier';
  return dateFmt.format(d);
}

export function timeAgo(iso) {
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return '';
  const diff = Math.max(0, Date.now() - t) / 1000;
  if (diff < 60) return 'à l’instant';
  if (diff < 3600) return `il y a ${Math.floor(diff / 60)} min`;
  if (diff < 86400) return `il y a ${Math.floor(diff / 3600)} h`;
  if (diff < 172800) return `hier, ${fmtTime(iso)}`;
  return `${dayLabel(iso)}, ${fmtTime(iso)}`;
}

export function parseAmount(input) {
  if (typeof input === 'number') return input;
  let s = String(input ?? '').trim().replace(/[^\d.,-]/g, '');
  if (!s) return NaN;

  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');

  if (lastComma > -1 && lastDot > -1) {
    if (lastComma > lastDot) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,/g, '');
  } else if (lastComma > -1) {
    const parts = s.split(',');
    if (parts.length === 2 && parts[1].length <= 2) s = `${parts[0].replace(/\./g, '')}.${parts[1]}`;
    else s = s.replace(/,/g, '');
  } else if (lastDot > -1) {
    const parts = s.split('.');
    if (parts.length > 2) s = s.replace(/\./g, '');
    else if (parts[1].length === 3) s = s.replace('.', '');
  }

  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

export function randomCode(len = 5) {
  let out = '';
  for (let i = 0; i < len; i += 1) out += Math.floor(Math.random() * 10);
  return out;
}

/* --------------------------------------------------------------------------
   Icônes (SVG inline)
   -------------------------------------------------------------------------- */

const ICONS = {
  home: '<path d="M3 10.5 12 3l9 7.5V21a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',
  users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  car: '<path d="M5 17h14"/><path d="M6.5 17v2"/><path d="M17.5 17v2"/><path d="M4 17v-4.2a2 2 0 0 1 .3-1L6.8 6.6A2 2 0 0 1 8.6 5.5h6.8a2 2 0 0 1 1.8 1.1l2.5 5.2a2 2 0 0 1 .3 1V17"/><circle cx="7.5" cy="13" r="1"/><circle cx="16.5" cy="13" r="1"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.6 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9c.14.42.5.75.95.91H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  checkCircle: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
  x: '<path d="M18 6 6 18"/><path d="M6 6l12 12"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
  key: '<circle cx="7.5" cy="15.5" r="3.5"/><path d="m10 13 8-8"/><path d="m16 3 5 5-3 3-1.5-1.5"/>',
  wallet: '<path d="M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M3 9h18"/><path d="M16 13h2"/>',
  trend: '<path d="m3 17 6-6 4 4 8-8"/><path d="M17 7h4v4"/>',
  download: '<path d="M12 3v12"/><path d="m8 11 4 4 4-4"/><path d="M4 21h16"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  trash: '<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M6 6l1 14h10l1-14"/><path d="M10 11v5"/><path d="M14 11v5"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/>',
  phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3 19.5 19.5 0 0 1-6-6 19.8 19.8 0 0 1-3-8.7A2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
  share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4"/><path d="m15.4 6.5-6.8 4"/>',
  external: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><path d="M15 3h6v6"/><path d="M10 14 21 3"/>',
  chevronRight: '<path d="m9 18 6-6-6-6"/>',
  coin: '<circle cx="12" cy="12" r="9"/><path d="M12 7v10"/><path d="M15 9.5A3 3 0 0 0 12 7.5c-1.7 0-3 1-3 2.25S10.3 12 12 12s3 1 3 2.25S13.7 16.5 12 16.5a3 3 0 0 1-3-2"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  arrowDown: '<path d="M12 5v14"/><path d="m19 12-7 7-7-7"/>',
  arrowUpRight: '<path d="M7 17 17 7"/><path d="M7 7h10v10"/>',
  menu: '<path d="M4 6h16"/><path d="M4 12h16"/><path d="M4 18h16"/>',
  sparkle: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  userPlus: '<circle cx="9" cy="7" r="4"/><path d="M2 21v-2a6 6 0 0 1 12 0v2"/><path d="M19 8v6"/><path d="M16 11h6"/>',
  building: '<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M9 22v-4h6v4"/><path d="M8 6h.01M16 6h.01M8 10h.01M16 10h.01M8 14h.01M16 14h.01"/>'
};

export function icon(name, size = 20, extra = '') {
  const body = ICONS[name] || ICONS.info;
  return `<svg ${extra} width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

export function brandMark(size = 40, gold = false) {
  return `<span class="brand-mark${gold ? ' gold' : ''}" style="width:${size}px;height:${size}px" aria-hidden="true">
    <svg width="${Math.round(size * 0.58)}" height="${Math.round(size * 0.58)}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
      <path d="M5 17h14"/><path d="M6.5 17v2"/><path d="M17.5 17v2"/>
      <path d="M4 17v-4.2a2 2 0 0 1 .3-1L6.8 6.6A2 2 0 0 1 8.6 5.5h6.8a2 2 0 0 1 1.8 1.1l2.5 5.2a2 2 0 0 1 .3 1V17"/>
      <circle cx="7.5" cy="13" r="1"/><circle cx="16.5" cy="13" r="1"/>
    </svg>
  </span>`;
}

/* --------------------------------------------------------------------------
   Toasts
   -------------------------------------------------------------------------- */

export function toast(message, type = 'ok') {
  const root = document.getElementById('toast-root');
  if (!root) return;

  const el = document.createElement('div');
  el.className = `toast ${type}`;
  const ico = type === 'err' ? 'alert' : type === 'info' ? 'info' : 'checkCircle';
  el.innerHTML = `${icon(ico, 18)}<span>${esc(message)}</span>`;
  root.appendChild(el);

  setTimeout(() => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 260);
  }, 3600);
}

/* --------------------------------------------------------------------------
   Modales
   -------------------------------------------------------------------------- */

let openState = null;

export function openModal({ title = '', subtitle = '', body = '', footer = '', wide = false, dismissible = true, onClose = null, onMount = null }) {
  closeModal(true);
  const root = document.getElementById('modal-root');
  const overlay = document.createElement('div');
  overlay.className = 'overlay';
  overlay.innerHTML = `
    <div class="modal${wide ? ' wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      ${title ? `<div class="modal-head">
        <div>
          <h2>${esc(title)}</h2>
          ${subtitle ? `<div class="mh-sub">${esc(subtitle)}</div>` : ''}
        </div>
        ${dismissible ? `<button class="icon-btn modal-close" data-close aria-label="Fermer">${icon('x', 18)}</button>` : ''}
      </div>` : (dismissible ? `<div class="modal-head" style="justify-content:flex-end"><button class="icon-btn modal-close" data-close aria-label="Fermer">${icon('x', 18)}</button></div>` : '')}
      <div class="modal-body">${body}</div>
      ${footer ? `<div class="modal-foot">${footer}</div>` : '<div style="height:18px"></div>'}
    </div>`;

  const previouslyFocused = document.activeElement;
  const bodyOverflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';
  let closed = false;

  const state = {
    el: overlay,
    close() {
      if (closed) return;
      closed = true;
      overlay.style.opacity = '0';
      overlay.style.transition = 'opacity .15s ease';
      setTimeout(() => overlay.remove(), 150);
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = bodyOverflow;
      openState = null;
      if (previouslyFocused && previouslyFocused.focus) {
        try { previouslyFocused.focus(); } catch { /* noop */ }
      }
      if (onClose) onClose();
    }
  };

  function onKey(e) {
    if (e.key === 'Escape' && dismissible) state.close();
  }

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay && dismissible) state.close();
    if (e.target.closest('[data-close]')) state.close();
  });
  document.addEventListener('keydown', onKey);

  root.appendChild(overlay);
  openState = state;

  const autofocus = overlay.querySelector('[autofocus]') || overlay.querySelector('input, select, textarea');
  if (autofocus) setTimeout(() => {
    try { autofocus.focus({ preventScroll: true }); } catch { autofocus.focus(); }
  }, 60);

  if (onMount) onMount(overlay, state.close);
  return state;
}

export function closeModal(immediate = false) {
  if (openState) openState.close();
  if (immediate) {
    const root = document.getElementById('modal-root');
    if (root) root.innerHTML = '';
  }
}

export function confirmDialog({
  title = 'Confirmer',
  message = '',
  confirmLabel = 'Confirmer',
  cancelLabel = 'Annuler',
  danger = false
} = {}) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (value) => {
      if (done) return;
      done = true;
      resolve(value);
    };
    const modal = openModal({
      title,
      body: `<p class="muted" style="font-size:14px;line-height:1.6">${esc(message)}</p>`,
      footer: `<button class="btn btn-soft" data-cancel>${esc(cancelLabel)}</button>
               <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-ok>${esc(confirmLabel)}</button>`,
      onClose: () => finish(false),
      onMount: (el, close) => {
        el.querySelector('[data-cancel]').addEventListener('click', () => { finish(false); close(); });
        el.querySelector('[data-ok]').addEventListener('click', () => { finish(true); close(); });
      }
    });
    return modal;
  });
}

/* --------------------------------------------------------------------------
   Divers
   -------------------------------------------------------------------------- */

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove();
    return ok;
  }
}

/* --------------------------------------------------------------------------
   Indicateurs de chargement
   -------------------------------------------------------------------------- */

export function spinner(size = 16) {
  const big = size >= 28;
  const style = big ? '' : ` style="width:${size}px;height:${size}px"`;
  return `<span class="spinner${big ? ' lg' : ''}"${style} aria-hidden="true"></span>`;
}

export function loadingScreen(message = 'Chargement…') {
  return `<div class="loading-screen" role="status" aria-live="polite">
    ${spinner(34)}
    <p>${esc(message)}</p>
  </div>`;
}

export function skeletonList(rows = 3) {
  return `<div class="sk-stack">${Array.from({ length: rows }, () => `
    <div class="sk-row">
      <span class="skeleton sk-dot"></span>
      <div class="grow sk-stack">
        <span class="skeleton sk-line" style="width:58%"></span>
        <span class="skeleton sk-line" style="width:34%"></span>
      </div>
    </div>`).join('')}</div>`;
}

/* Affiche un spinner dans un bouton et renvoie une fonction pour restaurer. */
export function setBusy(button, label = 'Chargement…') {
  if (!button) return () => {};
  const initial = button.innerHTML;
  const wasDisabled = button.disabled;
  button.disabled = true;
  button.classList.add('is-loading');
  button.innerHTML = `${spinner(15)}${esc(label)}`;
  return () => {
    button.disabled = wasDisabled;
    button.classList.remove('is-loading');
    button.innerHTML = initial;
  };
}

let progressEl = null;
export function progress(active = true) {
  if (typeof document === 'undefined') return;
  if (active) {
    if (!progressEl || !progressEl.isConnected) {
      progressEl = document.createElement('div');
      progressEl.className = 'progress-top';
      progressEl.setAttribute('role', 'progressbar');
      progressEl.setAttribute('aria-label', 'Chargement');
      document.body.appendChild(progressEl);
    }
    progressEl.style.display = 'block';
  } else if (progressEl) {
    progressEl.style.display = 'none';
  }
}

export function shareLink(url, text = '') {
  if (navigator.share) {
    navigator.share({ title: 'Kongo Nova Trans', text, url }).catch(() => {});
    return;
  }
  const msg = encodeURIComponent(`${text}\n${url}`.trim());
  window.open(`https://wa.me/?text=${msg}`, '_blank', 'noopener');
}

export function appBaseUrl() {
  const { origin, pathname } = window.location;
  return `${origin}${pathname}`.replace(/\/index\.html$/, '/');
}

export function encodeConfigParam(config) {
  try {
    const json = JSON.stringify({ u: config.url, k: config.anonKey });
    return btoa(unescape(encodeURIComponent(json)))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  } catch {
    return '';
  }
}

export function decodeConfigParam(value) {
  try {
    const padded = value.replace(/-/g, '+').replace(/_/g, '/');
    const json = decodeURIComponent(escape(atob(padded)));
    const parsed = JSON.parse(json);
    if (!parsed || !parsed.u || !parsed.k) return null;
    return { url: String(parsed.u), anonKey: String(parsed.k) };
  } catch {
    return null;
  }
}

/* Le lien dépositaire embarque la configuration Supabase (clé publique « anon »)
   pour qu'il fonctionne sur un appareil qui n'a jamais ouvert l'application. */
export function joinUrl(token) {
  const base = `${appBaseUrl()}#/join/${token}`;
  const config = getConfig();
  if (!config.url || !config.anonKey) return base;
  const packed = encodeConfigParam(config);
  return packed ? `${base}?c=${packed}` : base;
}

/* Lien vers la page de connexion dépositaire (identifiant + code). Embarque
   la configuration publique pour fonctionner sur un appareil neuf. */
export function depositorLoginUrl() {
  const base = `${appBaseUrl()}#/depositaire`;
  const config = getConfig();
  if (!config.url || !config.anonKey) return base;
  const packed = encodeConfigParam(config);
  return packed ? `${base}?c=${packed}` : base;
}

export function debounce(fn, delay = 250) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), delay);
  };
}

export function mapSupabaseError(error, fallback = 'Une erreur est survenue.') {
  if (!error) return fallback;
  const msg = String(error.message || error.error_description || error || '');
  const code = String(error.code || error.status || '');
  if (/Invalid login credentials/i.test(msg)) return 'Email ou mot de passe incorrect.';
  if (/Email not confirmed/i.test(msg)) return 'Confirmez votre adresse email avant de vous connecter.';
  if (/User already registered/i.test(msg)) return 'Un compte existe déjà avec cet email.';
  if (/Password should be at least/i.test(msg)) return 'Le mot de passe doit contenir au moins 6 caractères.';
  if (/Unable to validate email address/i.test(msg)) return 'Adresse email invalide.';
  if (/rate limit|too many/i.test(msg)) return 'Trop de tentatives. Patientez un instant.';
  if (/No API key found|Invalid API key|apikey/i.test(msg)) {
    return 'Clé publique Supabase manquante ou invalide. Vérifiez js/config.js.';
  }
  if (/load failed|failed to fetch|networkerror|network request failed|fetch failed|network connection was lost|could not connect to the server|offline/i.test(msg)) {
    return 'Impossible de joindre Supabase. Vérifiez votre connexion, l’URL et la clé du projet. Le projet Supabase est peut-être en pause, supprimé ou mal configuré.';
  }
  if (code === 'PGRST301' || /JWT/i.test(msg)) return 'Session expirée. Reconnectez-vous.';
  return msg || fallback;
}

export function deburr(str) {
  return String(str || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

export function downloadCsv(filename, rows) {
  const csv = rows.map((row) => row.map((cell) => {
    const s = String(cell ?? '');
    return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(';')).join('\r\n');

  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
