/* Kongo Nova Trans — amorçage, routage, configuration */

import { isConfigured, getConfig, saveConfig } from './config.js';
import { db, resetClient, safeSignOut } from './db.js';
import { renderAuth } from './auth.js';
import { renderOwnerApp, loadTenant, renderOnboarding } from './owner.js';
import { renderDepositorApp, renderDepositorLogin } from './depositor.js';
import { renderSuperAdmin } from './superadmin.js';
import { icon, brandMark, esc, toast, mapSupabaseError, appBaseUrl, decodeConfigParam, progress, setBusy } from './ui.js';

const app = document.getElementById('app');
let bootToken = 0;
let tenantCache = null; // { userId, tenant } : évite de relire le garage à chaque navigation

/* --------------------------------------------------------------------------
   Routage
   -------------------------------------------------------------------------- */

function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [pathPart, queryPart] = raw.split('?');
  const path = pathPart.split('/').filter(Boolean);
  return { path, query: new URLSearchParams(queryPart || '') };
}

function detachAppHandlers() {
  app.onclick = null;
  app.onsubmit = null;
  app.oninput = null;
  app.onchange = null;
}

async function boot() {
  const seq = (bootToken += 1);
  detachAppHandlers();

  let { path, query } = parseHash();

  // Un lien dépositaire peut transporter la configuration Supabase : il fonctionne
  // alors sur un téléphone qui n'a jamais ouvert l'application.
  if ((path[0] === 'join' || path[0] === 'depositaire') && !isConfigured()) {
    const packed = query.get('c');
    const transported = packed ? decodeConfigParam(packed) : null;
    if (transported) {
      saveConfig(transported);
      resetClient();
      const cleanHash = path[0] === 'join' ? `#/join/${path[1] || ''}` : '#/depositaire';
      history.replaceState(null, '', `${location.pathname}${location.search}${cleanHash}`);
      ({ path, query } = parseHash());
    }
  }

  if (!isConfigured()) {
    renderSetup(app);
    return;
  }

  // ── 1. Détecter l'accès dépositaire puisée dans le hash de l'URL
  //    (format classique : #/join/TOKEN). Ce chemin est aussi ré-exécuté plus
  //    tard dans boot() ; le conserver ici évite tout double-traitement.
  if (path[0] === 'join' && path[1]) {
    await renderDepositorApp(app, path[1]);
    return;
  }

  // ── 2. ⭐ NOUVEAU : Détecter l'accès dépositarypuisée dans les query params
  //    (format alternatif : ?join=TOKEN). Utile si le hash « #/join/TOKEN »
  //    a été effacé lors de l'installation PWA depuis l'écran d'accueil.
  const joinFromQuery = query.get('join');
  if (joinFromQuery && path[0] !== 'join') {
    // Forcer le chemin hash pour que la suite du boot() le traite normalement
    history.replaceState(null, '', `${location.pathname}${location.search}#/join/${joinFromQuery}`);
    ({ path } = parseHash());
    if (path[0] === 'join' && path[1]) {
      await renderDepositorApp(app, path[1]);
      return;
    }
  }

  // ── 3. Page de connexion unique des dépositaires (identifiant + code)
  //    Après validation par depositor_login, l'espace personnel s'ouvre sur
  //    #/join/<TOKEN> avec la session enregistrée localement.
  if (path[0] === 'depositaire') {
    renderDepositorLogin(app);
    return;
  }

  let session = null;
  try {
    const { data } = await db().auth.getSession();
    session = data ? data.session : null;
  } catch (error) {
    console.warn('Session Supabase indisponible :', error);
    session = null;
  }

  if (seq !== bootToken) return;

  ({ path } = parseHash());

  // Nettoyage des liens de confirmation d'email (Supabase place des tokens
  // dans le hash avant de les consommer).
  if (/(access_token|refresh_token|error_description)=/.test(location.hash)) {
    history.replaceState(null, '', `${location.pathname}${location.search}#/dashboard`);
    path = ['dashboard'];
  }

  if (path[0] === 'setup') {
    // Configuration du projet (URL + clé publique) : réservée au superadmin.
    // Seule exception : aucune session possible (mauvaise configuration déjà
    // enregistrée sur cet appareil) → écran de dépannage accessible.
    let isAdmin = false;
    if (session) {
      try {
        const { data } = await db().rpc('platform_is_admin');
        isAdmin = Boolean(data);
      } catch { /* fonction absente : accès refusé */ }
    }
    if (!session || isAdmin) {
      renderSetup(app, { configured: true });
      return;
    }
    toast('Configuration réservée au superadmin.', 'err');
    location.hash = '#/dashboard';
    return;
  }

// Console plateforme : accessible avant la vérification du garage, car un
  // superadmin n'a pas forcément de tenant. Les droits sont contrôlés par RPC.
  if (path[0] === 'superadmin') {
    await renderSuperAdmin(app, session);
    return;
  }

  if (!session) {
    tenantCache = null;
    // Page principale = connexion dépositaire ; le login patron s'ouvre par
    // Ctrl + Espace (ou 5 clics sur le nom de l'application).
    if (!path.length) {
      renderDepositorLogin(app);
      return;
    }
    renderAuth(app, path[0] === 'signup' ? 'signup' : 'login');
    return;
  }

  try {
    const cached = tenantCache && tenantCache.userId === session.user.id
      ? tenantCache.tenant
      : null;
    const tenant = cached || await loadTenant(session.user);
    if (seq !== bootToken) return;

    if (tenant) tenantCache = { userId: session.user.id, tenant };
    else tenantCache = null;

    if (!tenant) {
      renderOnboarding(app, session.user);
      return;
    }

    if (!path.length || path[0] === 'login' || path[0] === 'signup') {
      history.replaceState(null, '', `${location.pathname}${location.search}#/dashboard`);
    }

    await renderOwnerApp(app, { session, tenant, route: parseHash() });
  } catch (error) {
    if (seq !== bootToken) return;
    console.error(error);
    renderBootError(app, error);
  }
}

/* --------------------------------------------------------------------------
   Écran de configuration Supabase
   -------------------------------------------------------------------------- */

function renderSetup(target, { configured = false } = {}) {
  const cfg = getConfig();

  target.innerHTML = `
  <div class="setup-screen">
    <div class="setup-card">
      <div class="setup-brand">
        ${brandMark(46)}
        <div class="brand-name">Kongo Nova Trans<small>Configuration</small></div>
      </div>

      <h1>${configured ? 'Configuration Supabase' : 'Bienvenue dans Kongo Nova Trans'}</h1>
      <p class="muted small" style="margin:6px 0 18px;line-height:1.6">
        Kongo Nova Trans stocke vos données dans <strong>Supabase</strong> (gratuit).
        Connectez votre projet une seule fois : la configuration reste sur cet appareil.
      </p>

      <div class="setup-steps">
        <strong>1.</strong> Créez un projet sur
        <a href="https://supabase.com/dashboard" target="_blank" rel="noopener">supabase.com</a>.<br />
        <strong>2.</strong> Ouvrez le <em>SQL Editor</em> et exécutez
        <a href="supabase/schema.sql" target="_blank" rel="noopener">le script SQL</a>.<br />
        <strong>3.</strong> Dans <em>Project Settings → API</em>, copiez l’URL du projet et la clé
        <code>anon public</code>, puis collez-les ci-dessous.
      </div>

      <form id="setup-form" class="form-grid" novalidate>
        <div class="field">
          <label for="setup-url">Project URL</label>
          <input class="input" id="setup-url" name="url" type="url" inputmode="url"
                 placeholder="https://xxxxxxxxxxxx.supabase.co"
                 value="${esc(cfg.url)}" autocomplete="off" required />
        </div>

        <div class="field">
          <label for="setup-key">Clé publique (anon key)</label>
          <textarea class="textarea" id="setup-key" name="anonKey" rows="3"
                    placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6..."
                    autocomplete="off" spellcheck="false" required
                    style="font-family:ui-monospace,Consolas,monospace;font-size:12px">${esc(cfg.anonKey)}</textarea>
          <span class="hint">La clé « anon public » est conçue pour être utilisée côté client. Ne mettez jamais la clé « service_role » ici.</span>
        </div>

        <div class="error-text hidden" id="setup-error"></div>

        <button class="btn btn-primary btn-lg btn-block" type="submit">
          Enregistrer et continuer
        </button>
      </form>

      <div class="auth-switch" style="margin-top:18px">
        ${configured
          ? `<a href="#/dashboard">← Retour à l’application</a>`
          : `<span class="tiny muted">La configuration est obligatoire pour utiliser l’application.</span>`}
      </div>
    </div>
  </div>`;

  const form = target.querySelector('#setup-form');
  const errorBox = target.querySelector('#setup-error');
  const urlInput = target.querySelector('#setup-url');
  const keyInput = target.querySelector('#setup-key');

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    errorBox.classList.add('hidden');

    const url = urlInput.value.trim().replace(/\/+$/, '');
    const anonKey = keyInput.value.trim();

    if (!/^https?:\/\/[^\s]+$/i.test(url)) {
      errorBox.textContent = 'L’URL du projet doit ressembler à https://xxxx.supabase.co';
      errorBox.classList.remove('hidden');
      urlInput.focus();
      return;
    }
    if (anonKey.length < 40) {
      errorBox.textContent = 'La clé anon semble trop courte. Copiez la clé complète depuis Supabase.';
      errorBox.classList.remove('hidden');
      keyInput.focus();
      return;
    }

    const submit = form.querySelector('button[type="submit"]');
    const restore = setBusy(submit, 'Connexion…');
    saveConfig({ url, anonKey });
    resetClient();
    history.replaceState(null, '', `${location.pathname}${location.search}#/login`);
    toast('Configuration enregistrée.');
    try {
      await boot();
    } finally {
      restore();
    }
  });

  if (!configured) setTimeout(() => urlInput.focus(), 80);
}

/* --------------------------------------------------------------------------
   Erreur d'amorçage
   -------------------------------------------------------------------------- */

function renderBootError(target, error) {
  target.innerHTML = `
  <div class="setup-screen">
    <div class="setup-card">
      <div class="setup-brand">
        ${brandMark(46)}
        <div class="brand-name">Kongo Nova Trans<small>Connexion</small></div>
      </div>
      <h1>Un problème est survenu</h1>
      <p class="muted small" style="margin:8px 0 16px;line-height:1.6">
        Vérifiez votre connexion Internet et votre configuration Supabase.
      </p>
      <div class="error-text" style="margin-bottom:16px;word-break:break-word">
        ${esc(mapSupabaseError(error, 'Erreur inconnue.'))}
      </div>
      <div class="col" style="gap:9px">
        <button class="btn btn-primary btn-block" id="boot-retry">${icon('refresh', 17)} Réessayer</button>
        <a class="btn btn-ghost btn-block" href="#/setup">Configuration Supabase</a>
        <button class="btn btn-soft btn-block" id="boot-logout">Se déconnecter</button>
      </div>
      <p class="tiny muted center" style="margin-top:14px">${esc(appBaseUrl())}</p>
    </div>
  </div>`;

  target.querySelector('#boot-retry').addEventListener('click', () => runBoot());
  target.querySelector('#boot-logout').addEventListener('click', async () => {
    await safeSignOut();
    location.hash = '#/depositaire';
    runBoot();
  });
}

/* --------------------------------------------------------------------------
   Démarrage
   -------------------------------------------------------------------------- */

async function runBoot() {
  progress(true);
  try {
    await boot();
  } finally {
    progress(false);
  }
}

window.addEventListener('hashchange', () => runBoot());

// Ctrl + Espace :
//  - depuis la page principale / #/depositaire → connexion patron (#/login)
//  - depuis #/login ou #/signup → console superadmin (#/superadmin)
window.addEventListener('keydown', (event) => {
  if (!event.ctrlKey || (event.code !== 'Space' && event.key !== ' ' && event.key !== 'Spacebar')) return;

  const hash = location.hash.replace(/^#\/?/, '');
  if (!hash || hash.startsWith('depositaire')) {
    event.preventDefault();
    location.hash = '#/login';
    return;
  }
  if (!hash.startsWith('login') && !hash.startsWith('signup')) return;

  event.preventDefault();
  location.hash = '#/superadmin';
});

// Invite d'installation PWA
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  window.__acInstallPrompt = event;
});

// Service worker (mode PWA / hors-ligne)
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((error) => {
      console.warn('Service worker non enregistré :', error);
    });
  });
}

runBoot();
