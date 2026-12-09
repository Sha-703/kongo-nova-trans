/* Kongo Nova Trans — console superadmin (plateforme)
   Accès : depuis la page de connexion, Ctrl + Espace (ou #/superadmin).
   Toutes les données passent par des RPC SECURITY DEFINER qui vérifient
   que l'utilisateur connecté figure dans public.platform_admins. */

import { db } from './db.js';
import {
  icon, brandMark, esc, toast, money, fmtNumber, fmtDate, fmtDateTime,
  timeAgo, openModal, mapSupabaseError
} from './ui.js';

let ctx = null;

/* --------------------------------------------------------------------------
   Entrée
   -------------------------------------------------------------------------- */

export async function renderSuperAdmin(app, session) {
  if (!session) {
    // Petit appel public : sert uniquement à afficher un écran d'installation
    // clair si les fonctions superadmin n'ont pas encore été créées.
    try {
      const { error } = await db().rpc('platform_is_admin');
      if (error && isMissingFunction(error)) {
        renderNotInstalled(app);
        return;
      }
    } catch (error) {
      if (isMissingFunction(error)) {
        renderNotInstalled(app);
        return;
      }
    }
    renderLogin(app);
    return;
  }

  let allowed = false;
  let missing = false;
  let message = '';
  try {
    const { data, error } = await db().rpc('platform_is_admin');
    if (error) throw error;
    allowed = Boolean(data);
    if (!allowed) message = 'Ce compte ne possède pas les droits superadmin.';
  } catch (error) {
    missing = isMissingFunction(error);
    message = mapSupabaseError(error, 'Impossible de vérifier les droits superadmin.');
  }

  if (missing) {
    renderNotInstalled(app);
    return;
  }

  if (!allowed) {
    renderDenied(app, message);
    return;
  }

  ctx = { app, session, data: null, filter: '' };
  await loadOverview();
}

/* --------------------------------------------------------------------------
   Connexion superadmin
   -------------------------------------------------------------------------- */

function renderLogin(app) {
  app.innerHTML = `
  <div class="sa-auth">
    <div class="sa-auth-card">
      <div class="sa-badge">${icon('shield', 14)} Superadmin</div>
      <div class="setup-brand" style="margin-bottom:16px">
        ${brandMark(46)}
        <div class="brand-name">Kongo Nova Trans<small>Console plateforme</small></div>
      </div>
      <h1>Accès administrateur</h1>
      <p class="muted small" style="margin:6px 0 18px;line-height:1.6">
        Espace réservé à l’administrateur de la plateforme. Connectez-vous avec un compte
        autorisé (voir <code>public.platform_admins</code>).
      </p>

      <form id="sa-form" class="form-grid" novalidate>
        <div class="field">
          <label for="sa-email">Adresse email</label>
          <input class="input" id="sa-email" type="email" inputmode="email"
                 autocomplete="email" placeholder="admin@exemple.com" required />
        </div>
        <div class="field">
          <label for="sa-password">Mot de passe</label>
          <input class="input" id="sa-password" type="password"
                 autocomplete="current-password" placeholder="••••••••" required />
        </div>
        <div class="error-text hidden" id="sa-error"></div>
        <button class="btn btn-primary btn-lg btn-block" type="submit">
          Accéder à la console ${icon('chevronRight', 18)}
        </button>
      </form>

      <a class="sa-back" href="#/login">← Retour à la connexion</a>
    </div>
  </div>`;

  const form = app.querySelector('#sa-form');
  const errorBox = app.querySelector('#sa-error');
  const emailInput = app.querySelector('#sa-email');
  const passwordInput = app.querySelector('#sa-password');
  const submit = form.querySelector('button[type="submit"]');

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    errorBox.classList.add('hidden');

    const email = emailInput.value.trim();
    const password = passwordInput.value;
    if (!email || !password) {
      errorBox.textContent = 'Renseignez votre email et votre mot de passe.';
      errorBox.classList.remove('hidden');
      return;
    }

    const initial = submit.innerHTML;
    submit.disabled = true;
    submit.textContent = 'Vérification…';

    try {
      const client = db();
      const { error } = await client.auth.signInWithPassword({ email, password });
      if (error) throw error;

      const { data: admin, error: adminError } = await client.rpc('platform_is_admin');
      if (adminError) throw adminError;
      if (!admin) {
        await client.auth.signOut();
        throw new Error('Ce compte ne possède pas les droits superadmin.');
      }

      toast('Bienvenue, superadmin.');
      if (location.hash === '#/superadmin') {
        window.dispatchEvent(new HashChangeEvent('hashchange'));
      } else {
        location.hash = '#/superadmin';
      }
    } catch (error) {
      errorBox.textContent = mapSupabaseError(error, 'Connexion impossible.');
      errorBox.classList.remove('hidden');
      submit.disabled = false;
      submit.innerHTML = initial;
    }
  });

  setTimeout(() => emailInput.focus(), 80);
}

/* --------------------------------------------------------------------------
   Installation non effectuée
   -------------------------------------------------------------------------- */

function isMissingFunction(error) {
  const msg = String(error?.message || error || '');
  const code = String(error?.code || '');
  return code === 'PGRST202' || /Could not find the function/i.test(msg);
}

function renderNotInstalled(app) {
  app.innerHTML = `
  <div class="sa-auth">
    <div class="sa-auth-card">
      <div class="sa-badge">${icon('shield', 14)} Superadmin</div>
      <h1>Installation requise</h1>
      <p class="muted small" style="margin:8px 0 16px;line-height:1.6">
        La console superadmin n’est pas encore activée sur ce projet Supabase.
        Exécute les scripts SQL <code>supabase/superadmin/01…09</code> dans
        l’éditeur SQL de Supabase, puis recharge cette page.
      </p>
      <div class="setup-steps" style="margin-bottom:18px">
        <strong>1.</strong> Crée la table et les fonctions de la console.<br />
        <strong>2.</strong> Ajoute ton email dans <code>platform_admins</code>
        (fichier <code>08-add-first-admin.sql</code>).<br />
        <strong>3.</strong> Recharge la page et connecte-toi.
      </div>
      <div class="col" style="gap:9px">
        <button class="btn btn-primary btn-block" id="sa-retry">
          ${icon('refresh', 17)} Réessayer
        </button>
        <a class="btn btn-ghost btn-block" href="#/login">Retour à la connexion</a>
      </div>
    </div>
  </div>`;

  const retry = app.querySelector('#sa-retry');
  if (retry) {
    retry.addEventListener('click', () => {
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
  }
}

/* --------------------------------------------------------------------------
   Accès refusé
   -------------------------------------------------------------------------- */

function renderDenied(app, message) {
  app.innerHTML = `
  <div class="sa-auth">
    <div class="sa-auth-card">
      <div class="sa-badge">${icon('shield', 14)} Superadmin</div>
      <h1>Accès refusé</h1>
      <p class="muted small" style="margin:8px 0 20px;line-height:1.6">${esc(message)}</p>
      <div class="col" style="gap:9px">
        <button class="btn btn-primary btn-block" id="sa-logout">
          ${icon('logout', 17)} Se déconnecter
        </button>
        <a class="btn btn-ghost btn-block" href="#/login">Retour à la connexion</a>
      </div>
    </div>
  </div>`;

  const btn = app.querySelector('#sa-logout');
  if (btn) {
    btn.addEventListener('click', async () => {
      try { await db().auth.signOut(); } catch { /* noop */ }
      location.hash = '#/login';
    });
  }
}

/* --------------------------------------------------------------------------
   Chargement de la vue d'ensemble
   -------------------------------------------------------------------------- */

async function loadOverview() {
  const { app } = ctx;
  app.innerHTML = `
    <div class="sa-wrap">
      <div class="sa-loading">${brandMark(44)}<p>Chargement de la plateforme…</p></div>
    </div>`;

  try {
    const { data, error } = await db().rpc('platform_overview');
    if (error) throw error;
    ctx.data = data;
    paint();
  } catch (error) {
    if (isMissingFunction(error)) {
      renderNotInstalled(app);
      return;
    }
    renderDenied(app, mapSupabaseError(error, 'Impossible de charger la plateforme.'));
  }
}

/* --------------------------------------------------------------------------
   Rendu du tableau de bord
   -------------------------------------------------------------------------- */

function paint() {
  const { app, session, data } = ctx;

  const totals = data.totals || {};
  const tenants = Array.isArray(data.tenants) ? data.tenants : [];
  const adminEmail = data.admin_email || session?.user?.email || '';
  const balanceUsd = Number(totals.deposits_usd || 0) - Number(totals.withdrawals_usd || 0);
  const balanceFc = Number(totals.deposits_fc || 0) - Number(totals.withdrawals_fc || 0);

  app.innerHTML = `
  <div class="sa-wrap">
    <header class="sa-top">
      <div class="sa-brand">
        ${brandMark(38)}
        <div>
          <div class="sa-title">Kongo Nova Trans</div>
          <div class="sa-sub">Console superadmin</div>
        </div>
      </div>
      <div class="sa-top-actions">
        <span class="badge gold" title="Compte administrateur">${icon('shield', 13)} ${esc(adminEmail)}</span>
        <button class="btn btn-soft btn-sm" data-refresh>${icon('refresh', 16)} Rafraîchir</button>
        <button class="btn btn-ghost btn-sm" data-logout>${icon('logout', 16)} Quitter</button>
      </div>
    </header>

    <section class="sa-stats">
      ${statCard('building', 'Garages', fmtNumber(totals.tenants), 'sur la plateforme')}
      ${statCard('users', 'Dépositaires', fmtNumber(totals.depositors), 'tous garages')}
      ${statCard('car', 'Véhicules', fmtNumber(totals.vehicles), 'tous garages')}
      ${statCard('wallet', 'Dépôts', `${money(totals.deposits_usd, 'USD')} · ${money(totals.deposits_fc, 'FC')}`, `${fmtNumber(totals.deposits_count)} mouvement(s)`)}
      ${statCard('arrowDown', 'Sorties', `${money(totals.withdrawals_usd, 'USD')} · ${money(totals.withdrawals_fc, 'FC')}`, `${fmtNumber(totals.withdrawals_count)} mouvement(s)`)}
      ${statCard('coin', 'Solde plateforme', `${money(balanceUsd, 'USD')} · ${money(balanceFc, 'FC')}`, 'dépôts − sorties', true)}
    </section>

    <section class="sa-panel">
      <div class="sa-panel-head">
        <div>
          <h2>Garages</h2>
          <p class="muted small" id="sa-count">${tenants.length} garage(s) sur la plateforme</p>
        </div>
        <div class="sa-search">
          ${icon('search', 16)}
          <input id="sa-search" type="search" placeholder="Rechercher un garage ou un email…"
                 value="${esc(ctx.filter)}" autocomplete="off" />
        </div>
      </div>
      <div id="sa-list" class="sa-list"></div>
    </section>
  </div>`;

  app.querySelector('[data-refresh]')?.addEventListener('click', () => loadOverview());
  app.querySelector('[data-logout]')?.addEventListener('click', async () => {
    try { await db().auth.signOut(); } catch { /* noop */ }
    toast('Déconnecté.');
    location.hash = '#/login';
  });

  const search = app.querySelector('#sa-search');
  if (search) {
    search.addEventListener('input', () => {
      ctx.filter = search.value;
      paintList();
    });
  }

  paintList();
}

function statCard(ico, label, value, foot, accent = false) {
  return `
  <article class="sa-stat${accent ? ' accent' : ''}">
    <div class="sa-stat-label">${icon(ico, 16)} ${esc(label)}</div>
    <div class="sa-stat-value">${value}</div>
    <div class="sa-stat-foot">${esc(foot)}</div>
  </article>`;
}

function paintList() {
  const list = ctx.app.querySelector('#sa-list');
  const count = ctx.app.querySelector('#sa-count');
  if (!list) return;

  const all = Array.isArray(ctx.data?.tenants) ? ctx.data.tenants : [];
  const needle = (ctx.filter || '').trim().toLowerCase();

  const tenants = needle
    ? all.filter((t) =>
        String(t.name || '').toLowerCase().includes(needle) ||
        String(t.owner_email || '').toLowerCase().includes(needle))
    : all;

  if (count) {
    count.textContent = needle
      ? `${tenants.length} résultat(s) sur ${all.length} garage(s)`
      : `${all.length} garage(s) sur la plateforme`;
  }

  if (!tenants.length) {
    list.innerHTML = `
      <div class="sa-empty">
        ${icon('building', 26)}
        <p>${all.length ? 'Aucun garage ne correspond à la recherche.' : 'Aucun garage pour le moment.'}</p>
      </div>`;
    return;
  }

  list.innerHTML = tenants.map(tenantCard).join('');

  list.querySelectorAll('[data-detail]').forEach((btn) => {
    btn.addEventListener('click', () => openTenant(btn.getAttribute('data-detail')));
  });
}

function tenantCard(t) {
  const dpUsd = Number(t.deposits_usd || 0);
  const dpFc = Number(t.deposits_fc || 0);
  const wUsd = Number(t.withdrawals_usd || 0);
  const wFc = Number(t.withdrawals_fc || 0);

  return `
  <article class="sa-tenant">
    <div class="sa-tenant-top">
      <div class="sa-tenant-name">
        ${icon('building', 17)} ${esc(t.name || 'Sans nom')}
        <span class="badge">${esc(t.default_currency || 'USD')}</span>
      </div>
      <button class="btn btn-soft btn-sm" data-detail="${esc(t.id)}">
        Détails ${icon('chevronRight', 15)}
      </button>
    </div>
    <div class="sa-tenant-email">${esc(t.owner_email || 'Email inconnu')}</div>
    <div class="sa-tenant-meta">
      <span>${icon('users', 14)} ${fmtNumber(t.depositors)}</span>
      <span>${icon('car', 14)} ${fmtNumber(t.vehicles)}</span>
      <span>${icon('wallet', 14)} ${fmtNumber(t.deposits_count)} dépôts</span>
      <span>${icon('arrowDown', 14)} ${fmtNumber(t.withdrawals_count)} sorties</span>
      <span>${icon('clock', 14)} ${esc(timeAgo(t.last_activity) || '—')}</span>
    </div>
    <div class="sa-tenant-money">
      <div><span class="muted tiny">Dépôts</span><strong>${money(dpUsd, 'USD')} · ${money(dpFc, 'FC')}</strong></div>
      <div><span class="muted tiny">Sorties</span><strong>${money(wUsd, 'USD')} · ${money(wFc, 'FC')}</strong></div>
      <div><span class="muted tiny">Solde</span><strong>${money(dpUsd - wUsd, 'USD')} · ${money(dpFc - wFc, 'FC')}</strong></div>
    </div>
  </article>`;
}

/* --------------------------------------------------------------------------
   Détail d'un garage
   -------------------------------------------------------------------------- */

async function openTenant(tenantId) {
  try {
    const { data, error } = await db().rpc('platform_tenant_detail', { p_tenant: tenantId });
    if (error) throw error;

    const t = data.tenant || {};
    const tot = data.totals || {};
    const depositors = Array.isArray(data.depositors) ? data.depositors : [];
    const vehicles = Array.isArray(data.vehicles) ? data.vehicles : [];
    const movements = Array.isArray(data.movements) ? data.movements : [];

    const balUsd = Number(tot.deposits_usd || 0) - Number(tot.withdrawals_usd || 0);
    const balFc = Number(tot.deposits_fc || 0) - Number(tot.withdrawals_fc || 0);

    openModal({
      title: t.name || 'Garage',
      subtitle: t.owner_email || '',
      wide: true,
      body: `
        <div class="sa-detail">
          <div class="sa-detail-grid">
            <div class="sa-detail-block"><span class="muted tiny">Devise</span><strong>${esc(t.default_currency || 'USD')}</strong></div>
            <div class="sa-detail-block"><span class="muted tiny">Créé le</span><strong>${esc(fmtDate(t.created_at, true))}</strong></div>
            <div class="sa-detail-block"><span class="muted tiny">Dépôts</span><strong>${money(tot.deposits_usd, 'USD')} · ${money(tot.deposits_fc, 'FC')}</strong></div>
            <div class="sa-detail-block"><span class="muted tiny">Sorties</span><strong>${money(tot.withdrawals_usd, 'USD')} · ${money(tot.withdrawals_fc, 'FC')}</strong></div>
            <div class="sa-detail-block"><span class="muted tiny">Solde</span><strong>${money(balUsd, 'USD')} · ${money(balFc, 'FC')}</strong></div>
          </div>

          <h3 class="sa-section-title">Dépositaires (${depositors.length})</h3>
          ${depositors.length ? depositors.map((d) => `
            <div class="sa-line">
              <div class="sa-line-main">
                <strong>${esc(d.name)}</strong>
                <span class="muted tiny">${esc(d.phone || 'Sans téléphone')}</span>
              </div>
              <span class="badge ${d.active ? 'green' : 'red'}">${d.active ? 'Actif' : 'Inactif'}</span>
            </div>`).join('') : `<div class="sa-empty small">Aucun dépositaire.</div>`}

          <h3 class="sa-section-title">Véhicules (${vehicles.length})</h3>
          ${vehicles.length ? vehicles.map((v) => `
            <div class="sa-line">
              <div class="sa-line-main">
                <strong>${esc(v.plate)}</strong>
                <span class="muted tiny">${esc(v.model || 'Modèle non renseigné')}</span>
              </div>
              <span class="muted tiny">${money(v.daily_rate, 'USD')}/jour</span>
              <span class="badge ${v.status === 'available' ? 'green' : v.status === 'rented' ? 'blue' : 'gold'}">${vehicleStatus(v.status)}</span>
            </div>`).join('') : `<div class="sa-empty small">Aucun véhicule.</div>`}

          <h3 class="sa-section-title">Derniers mouvements (${movements.length})</h3>
          ${movements.length ? movements.map((m) => `
            <div class="sa-line">
              <div class="sa-line-main">
                <span class="${m.type === 'deposit' ? 'sa-in' : 'sa-out'}">${m.type === 'deposit' ? 'Dépôt' : 'Sortie'}</span>
                <span class="muted tiny">${esc(m.label || '—')}</span>
              </div>
              <div class="sa-line-right">
                <strong>${money(m.amount, m.currency)}</strong>
                <span class="muted tiny">${esc(fmtDateTime(m.at))}</span>
              </div>
            </div>`).join('') : `<div class="sa-empty small">Aucun mouvement.</div>`}
        </div>`
    });
  } catch (error) {
    toast(mapSupabaseError(error, 'Impossible de charger ce garage.'), 'err');
  }
}

function vehicleStatus(status) {
  if (status === 'rented') return 'En location';
  if (status === 'maintenance') return 'Maintenance';
  return 'Disponible';
}
