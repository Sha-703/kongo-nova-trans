/* Kongo Nova Trans — console superadmin (plateforme)
   Accès : depuis la page de connexion, Ctrl + Espace (ou #/superadmin).
   Toutes les données passent par des RPC SECURITY DEFINER qui vérifient
   que l'utilisateur connecté figure dans public.platform_admins. */

import { db } from './db.js';
import {
  icon, brandMark, esc, toast, money, fmtNumber, fmtDate, fmtDateTime,
  timeAgo, openModal, confirmDialog, mapSupabaseError, parseAmount, randomCode,
  copyText
} from './ui.js';
import { getConfig } from './config.js';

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
        Exécute les scripts SQL <code>supabase/superadmin/01…21</code> dans
        l’éditeur SQL de Supabase, puis recharge cette page.
      </p>
      <div class="setup-steps" style="margin-bottom:18px">
        <strong>1.</strong> Crée la table et les fonctions de la console (01…07).<br />
        <strong>2.</strong> Ajoute ton email dans <code>platform_admins</code>
        (fichier <code>08-add-first-admin.sql</code>).<br />
        <strong>3.</strong> Ajoute les fonctions CRUD (10…21).<br />
        <strong>4.</strong> Recharge la page et connecte-toi.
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
        <button class="btn btn-primary btn-sm" data-new-tenant>${icon('plus', 16)} Nouveau garage</button>
        <button class="btn btn-soft btn-sm" data-admins>${icon('shield', 16)} Admins</button>
        <button class="btn btn-soft btn-sm" data-system>${icon('settings', 16)} Système</button>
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
  app.querySelector('[data-new-tenant]')?.addEventListener('click', () => openTenantForm(null));
  app.querySelector('[data-admins]')?.addEventListener('click', () => openAdmins());
  app.querySelector('[data-system]')?.addEventListener('click', () => openSystem());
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
          <div class="sa-detail-actions">
            <button class="btn btn-soft btn-sm" data-edit-tenant>${icon('edit', 15)} Modifier le garage</button>
            <button class="btn btn-danger btn-sm" data-del-tenant>${icon('trash', 15)} Supprimer le garage</button>
          </div>

          <div class="sa-detail-grid">
            <div class="sa-detail-block"><span class="muted tiny">Devise</span><strong>${esc(t.default_currency || 'USD')}</strong></div>
            <div class="sa-detail-block"><span class="muted tiny">Créé le</span><strong>${esc(fmtDate(t.created_at, true))}</strong></div>
            <div class="sa-detail-block"><span class="muted tiny">Dépôts</span><strong>${money(tot.deposits_usd, 'USD')} · ${money(tot.deposits_fc, 'FC')}</strong></div>
            <div class="sa-detail-block"><span class="muted tiny">Sorties</span><strong>${money(tot.withdrawals_usd, 'USD')} · ${money(tot.withdrawals_fc, 'FC')}</strong></div>
            <div class="sa-detail-block"><span class="muted tiny">Solde</span><strong>${money(balUsd, 'USD')} · ${money(balFc, 'FC')}</strong></div>
          </div>

          <div class="sa-section-head">
            <h3 class="sa-section-title">Dépositaires (${depositors.length})</h3>
            <button class="btn btn-soft btn-sm" data-add-depositor>${icon('plus', 15)} Ajouter</button>
          </div>
          ${depositors.length ? depositors.map((d) => `
            <div class="sa-line">
              <div class="sa-line-main">
                <strong>${esc(d.name)}</strong>
                <span class="muted tiny">${esc(d.phone || 'Sans téléphone')}${d.vehicle_plate ? ` · ${esc(d.vehicle_plate)}` : ''}</span>
              </div>
              <span class="badge ${d.active ? 'green' : 'red'}">${d.active ? 'Actif' : 'Inactif'}</span>
              <div class="sa-line-actions">
                <button class="icon-btn" data-edit-depositor="${esc(d.id)}" title="Modifier">${icon('edit', 15)}</button>
                <button class="icon-btn danger" data-del-depositor="${esc(d.id)}" title="Supprimer">${icon('trash', 15)}</button>
              </div>
            </div>`).join('') : `<div class="sa-empty small">Aucun dépositaire.</div>`}

          <div class="sa-section-head">
            <h3 class="sa-section-title">Véhicules (${vehicles.length})</h3>
            <button class="btn btn-soft btn-sm" data-add-vehicle>${icon('plus', 15)} Ajouter</button>
          </div>
          ${vehicles.length ? vehicles.map((v) => `
            <div class="sa-line">
              <div class="sa-line-main">
                <strong>${esc(v.plate)}</strong>
                <span class="muted tiny">${esc(v.model || 'Modèle non renseigné')}${v.depositor_name ? ` · ${esc(v.depositor_name)}` : ' · Non attribué'}</span>
              </div>
              <span class="muted tiny">${money(v.daily_rate, 'USD')}/jour</span>
              <span class="badge ${v.status === 'available' ? 'green' : v.status === 'rented' ? 'blue' : 'gold'}">${vehicleStatus(v.status)}</span>
              <div class="sa-line-actions">
                <button class="icon-btn" data-edit-vehicle="${esc(v.id)}" title="Modifier">${icon('edit', 15)}</button>
                <button class="icon-btn danger" data-del-vehicle="${esc(v.id)}" title="Supprimer">${icon('trash', 15)}</button>
              </div>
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
              <div class="sa-line-actions">
                <button class="icon-btn danger" data-del-movement="${esc(m.id)}" data-movement-type="${esc(m.type)}" title="Supprimer">${icon('trash', 15)}</button>
              </div>
            </div>`).join('') : `<div class="sa-empty small">Aucun mouvement.</div>`}
        </div>`,
      onMount: (el) => {
        const find = (list, id) => list.find((x) => x.id === id);

        el.querySelector('[data-edit-tenant]')?.addEventListener('click', () => openTenantForm(t));
        el.querySelector('[data-del-tenant]')?.addEventListener('click', () => deleteTenant(t));
        el.querySelector('[data-add-depositor]')?.addEventListener('click', () => openDepositorForm(tenantId, null, vehicles));
        el.querySelector('[data-add-vehicle]')?.addEventListener('click', () => openVehicleForm(tenantId, null, t.default_currency));

        el.querySelectorAll('[data-edit-depositor]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const dep = find(depositors, btn.getAttribute('data-edit-depositor'));
            if (dep) openDepositorForm(tenantId, dep, vehicles);
          });
        });

        el.querySelectorAll('[data-del-depositor]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const dep = find(depositors, btn.getAttribute('data-del-depositor'));
            if (dep) deleteDepositor(tenantId, dep);
          });
        });

        el.querySelectorAll('[data-edit-vehicle]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const veh = find(vehicles, btn.getAttribute('data-edit-vehicle'));
            if (veh) openVehicleForm(tenantId, veh, t.default_currency);
          });
        });

        el.querySelectorAll('[data-del-vehicle]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const veh = find(vehicles, btn.getAttribute('data-del-vehicle'));
            if (veh) deleteVehicle(tenantId, veh);
          });
        });

        el.querySelectorAll('[data-del-movement]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const mv = find(movements, btn.getAttribute('data-del-movement'));
            if (mv) deleteMovement(tenantId, mv);
          });
        });
      }
    });
  } catch (error) {
    toast(mapSupabaseError(error, 'Impossible de charger ce garage.'), 'err');
  }
}

/* --------------------------------------------------------------------------
   Rafraîchissement après modification
   -------------------------------------------------------------------------- */

async function refreshTenant(tenantId) {
  await loadOverview();
  await openTenant(tenantId);
}

/* --------------------------------------------------------------------------
   Modal : garage (création / modification)
   -------------------------------------------------------------------------- */

async function openTenantForm(tenant = null) {
  const editing = Boolean(tenant);

  let users = [];
  try {
    const { data } = await db().rpc('platform_users');
    users = Array.isArray(data) ? data : [];
  } catch { /* la liste est facultative */ }

  const modal = openModal({
    title: editing ? 'Modifier le garage' : 'Nouveau garage',
    subtitle: editing ? (tenant.owner_email || '') : 'Le compte patron doit déjà exister',
    body: `
      <form id="sa-tenant-form" class="form-grid" novalidate>
        <div class="field">
          <label for="sa-t-name">Nom du garage</label>
          <input class="input" id="sa-t-name" maxlength="80" required autofocus
                 placeholder="Ex : Garage Test KNT" value="${editing ? esc(tenant.name || '') : ''}" />
        </div>
        <div class="field">
          <label for="sa-t-currency">Devise par défaut</label>
          <select class="select" id="sa-t-currency">
            <option value="USD" ${!editing || tenant.default_currency === 'USD' ? 'selected' : ''}>USD — dollar</option>
            <option value="FC" ${editing && tenant.default_currency === 'FC' ? 'selected' : ''}>FC — franc congolais</option>
          </select>
        </div>
        <div class="field">
          <label for="sa-t-owner">Email du propriétaire (compte patron)</label>
          <input class="input" id="sa-t-owner" type="email" list="sa-owner-emails" required
                 placeholder="patron@exemple.com" value="${editing ? esc(tenant.owner_email || '') : ''}" />
          <datalist id="sa-owner-emails">
            ${users.map((u) => `<option value="${esc(u.email || '')}"></option>`).join('')}
          </datalist>
        </div>
        <p class="hint">
          Le patron doit d’abord créer son compte avec « Créer un compte ». Le mot de passe
          reste géré par Supabase et n’est jamais affiché ici.
        </p>
        <div class="error-text hidden" id="sa-t-error"></div>
        <button class="btn btn-primary btn-lg btn-block" type="submit">
          ${editing ? 'Enregistrer' : 'Créer le garage'}
        </button>
      </form>`
  });

  const el = modal.el;
  const form = el.querySelector('#sa-tenant-form');
  const errorBox = el.querySelector('#sa-t-error');
  const submit = form.querySelector('button[type="submit"]');

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    errorBox.classList.add('hidden');

    const name = el.querySelector('#sa-t-name').value.trim();
    const currency = el.querySelector('#sa-t-currency').value;
    const owner = el.querySelector('#sa-t-owner').value.trim();

    if (!name) {
      errorBox.textContent = 'Le nom du garage est obligatoire.';
      errorBox.classList.remove('hidden');
      return;
    }
    if (!owner) {
      errorBox.textContent = 'L’email du propriétaire est obligatoire.';
      errorBox.classList.remove('hidden');
      return;
    }

    const initial = submit.innerHTML;
    submit.disabled = true;
    submit.textContent = 'Enregistrement…';

    try {
      const { data: id, error } = await db().rpc('platform_save_tenant', {
        p_id: editing ? tenant.id : null,
        p_name: name,
        p_currency: currency,
        p_owner_email: owner
      });
      if (error) throw error;

      toast(editing ? 'Garage mis à jour.' : 'Garage créé.');
      modal.close();
      await loadOverview();
      const target = editing ? tenant.id : id;
      if (target) await openTenant(target);
    } catch (error) {
      errorBox.textContent = mapSupabaseError(error, 'Enregistrement impossible.');
      errorBox.classList.remove('hidden');
      submit.disabled = false;
      submit.innerHTML = initial;
    }
  });
}

/* --------------------------------------------------------------------------
   Modal : dépositaire
   -------------------------------------------------------------------------- */

function openDepositorForm(tenantId, dep = null, vehicles = []) {
  const editing = Boolean(dep);
  const suggested = randomCode(5);

  const availableVehicles = vehicles.filter(
    (v) => !v.depositor_id || (editing && v.depositor_id === dep.id)
  );
  const currentVehicle = editing && dep.vehicle_id ? dep.vehicle_id : '';
  const vehicleOptions = availableVehicles
    .map((v) => `<option value="${v.id}" ${v.id === currentVehicle ? 'selected' : ''}>${esc(v.plate)}${v.model ? ` · ${esc(v.model)}` : ''}</option>`)
    .join('');

  const modal = openModal({
    title: editing ? 'Modifier le dépositaire' : 'Nouveau dépositaire',
    subtitle: editing ? dep.name : 'Il recevra un lien personnel et un code',
    body: `
      <form id="sa-dep-form" class="form-grid" novalidate>
        <div class="field">
          <label for="sa-d-name">Nom complet</label>
          <input class="input" id="sa-d-name" maxlength="60" required autofocus
                 placeholder="Ex : Jean Kabasele" value="${editing ? esc(dep.name || '') : ''}" />
        </div>
        <div class="field">
          <label for="sa-d-phone">Téléphone (facultatif)</label>
          <input class="input" id="sa-d-phone" inputmode="tel" maxlength="30"
                 placeholder="+243 81 000 0000" value="${editing && dep.phone ? esc(dep.phone) : ''}" />
        </div>
        <div class="field">
          <label for="sa-d-vehicle">Véhicule attribué (facultatif)</label>
          <select class="select" id="sa-d-vehicle" ${availableVehicles.length ? '' : 'disabled'}>
            <option value="">${vehicles.length ? 'Aucun véhicule' : 'Aucun véhicule enregistré'}</option>
            ${vehicleOptions}
          </select>
          <span class="hint">Chaque véhicule ne peut être attribué qu’à un seul dépositaire.</span>
        </div>
        <div class="form-grid two">
          <div class="field">
            <label for="sa-d-code">Code d’accès (4 à 6 chiffres)</label>
            <input class="input" id="sa-d-code" inputmode="numeric" maxlength="6"
                   placeholder="${editing ? 'Vide = conserver' : `Vide = ${suggested}`}" />
          </div>
          <div class="field">
            <label for="sa-d-active">État</label>
            <select class="select" id="sa-d-active">
              <option value="1" ${!editing || dep.active ? 'selected' : ''}>Actif</option>
              <option value="0" ${editing && !dep.active ? 'selected' : ''}>Inactif</option>
            </select>
          </div>
        </div>
        <p class="hint">Changer le code déconnecte les sessions en cours du dépositaire.</p>
        <div class="error-text hidden" id="sa-d-error"></div>
        <button class="btn btn-primary btn-lg btn-block" type="submit">
          ${editing ? 'Enregistrer' : 'Ajouter le dépositaire'}
        </button>
      </form>`
  });

  const el = modal.el;
  const form = el.querySelector('#sa-dep-form');
  const errorBox = el.querySelector('#sa-d-error');
  const submit = form.querySelector('button[type="submit"]');

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    errorBox.classList.add('hidden');

    const name = el.querySelector('#sa-d-name').value.trim();
    const phone = el.querySelector('#sa-d-phone').value.trim();
    const code = el.querySelector('#sa-d-code').value.trim();
    const active = el.querySelector('#sa-d-active').value === '1';
    const vehicleSelect = el.querySelector('#sa-d-vehicle');
    const vehicleId = vehicleSelect ? vehicleSelect.value || null : null;

    if (!name) {
      errorBox.textContent = 'Le nom du dépositaire est obligatoire.';
      errorBox.classList.remove('hidden');
      return;
    }
    if (code && !/^[0-9]{4,6}$/.test(code)) {
      errorBox.textContent = 'Le code doit contenir 4 à 6 chiffres.';
      errorBox.classList.remove('hidden');
      return;
    }

    const initial = submit.innerHTML;
    submit.disabled = true;
    submit.textContent = 'Enregistrement…';

    try {
      const { data, error } = await db().rpc('platform_save_depositor', {
        p_id: editing ? dep.id : null,
        p_tenant: tenantId,
        p_name: name,
        p_phone: phone || null,
        p_code: code || null,
        p_active: active,
        p_vehicle: vehicleId
      });
      if (error) throw error;

      toast(data && data.access_code && !editing
        ? `Dépositaire ajouté — code ${data.access_code}.`
        : 'Dépositaire enregistré.');
      modal.close();
      await refreshTenant(tenantId);
    } catch (error) {
      errorBox.textContent = mapSupabaseError(error, 'Enregistrement impossible.');
      errorBox.classList.remove('hidden');
      submit.disabled = false;
      submit.innerHTML = initial;
    }
  });
}

/* --------------------------------------------------------------------------
   Modal : véhicule
   -------------------------------------------------------------------------- */

function openVehicleForm(tenantId, vehicle = null, currency = 'USD') {
  const editing = Boolean(vehicle);

  const modal = openModal({
    title: editing ? 'Modifier le véhicule' : 'Nouveau véhicule',
    subtitle: editing ? vehicle.plate : 'Ajoutez un véhicule à ce garage',
    body: `
      <form id="sa-veh-form" class="form-grid" novalidate>
        <div class="field">
          <label for="sa-v-plate">Plaque d’immatriculation</label>
          <input class="input" id="sa-v-plate" maxlength="20" required autofocus
                 placeholder="Ex : 1234 AB 01" value="${editing ? esc(vehicle.plate || '') : ''}"
                 style="text-transform:uppercase;font-weight:700;letter-spacing:.06em" />
        </div>
        <div class="field">
          <label for="sa-v-model">Modèle / description</label>
          <input class="input" id="sa-v-model" maxlength="60"
                 placeholder="Ex : Toyota RAV4" value="${editing && vehicle.model ? esc(vehicle.model) : ''}" />
        </div>
        <div class="form-grid two">
          <div class="field">
            <label for="sa-v-status">Statut</label>
            <select class="select" id="sa-v-status">
              <option value="available" ${!editing || vehicle.status === 'available' ? 'selected' : ''}>Disponible</option>
              <option value="rented" ${editing && vehicle.status === 'rented' ? 'selected' : ''}>En location</option>
              <option value="maintenance" ${editing && vehicle.status === 'maintenance' ? 'selected' : ''}>Maintenance</option>
            </select>
          </div>
          <div class="field">
            <label for="sa-v-rate">Tarif / jour (${esc(currency || 'USD')})</label>
            <input class="input num" id="sa-v-rate" inputmode="decimal" placeholder="0"
                   value="${editing && Number(vehicle.daily_rate) > 0 ? Number(vehicle.daily_rate) : ''}" />
          </div>
        </div>
        <div class="error-text hidden" id="sa-v-error"></div>
        <button class="btn btn-primary btn-lg btn-block" type="submit">
          ${editing ? 'Enregistrer' : 'Ajouter le véhicule'}
        </button>
      </form>`
  });

  const el = modal.el;
  const form = el.querySelector('#sa-veh-form');
  const errorBox = el.querySelector('#sa-v-error');
  const submit = form.querySelector('button[type="submit"]');

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    errorBox.classList.add('hidden');

    const plate = el.querySelector('#sa-v-plate').value.trim().toUpperCase();
    if (!plate) {
      errorBox.textContent = 'La plaque est obligatoire.';
      errorBox.classList.remove('hidden');
      return;
    }

    const initial = submit.innerHTML;
    submit.disabled = true;
    submit.textContent = 'Enregistrement…';

    try {
      const { error } = await db().rpc('platform_save_vehicle', {
        p_id: editing ? vehicle.id : null,
        p_tenant: tenantId,
        p_plate: plate,
        p_model: el.querySelector('#sa-v-model').value.trim() || null,
        p_status: el.querySelector('#sa-v-status').value,
        p_daily_rate: Number(parseAmount(el.querySelector('#sa-v-rate').value) || 0)
      });
      if (error) throw error;

      toast(editing ? 'Véhicule mis à jour.' : 'Véhicule ajouté.');
      modal.close();
      await refreshTenant(tenantId);
    } catch (error) {
      errorBox.textContent = mapSupabaseError(error, 'Enregistrement impossible.');
      errorBox.classList.remove('hidden');
      submit.disabled = false;
      submit.innerHTML = initial;
    }
  });
}

/* --------------------------------------------------------------------------
   Suppressions
   -------------------------------------------------------------------------- */

async function deleteTenant(tenant) {
  const ok = await confirmDialog({
    title: 'Supprimer ce garage ?',
    message: `« ${tenant.name || 'Sans nom'} » sera supprimé avec ses dépositaires, véhicules, dépôts et sorties. Cette action est définitive.`,
    confirmLabel: 'Supprimer le garage',
    danger: true
  });
  if (!ok) return;

  try {
    const { error } = await db().rpc('platform_delete_tenant', { p_tenant: tenant.id });
    if (error) throw error;
    toast('Garage supprimé.');
    await loadOverview();
  } catch (error) {
    toast(mapSupabaseError(error, 'Suppression impossible.'), 'err');
  }
}

async function deleteDepositor(tenantId, dep) {
  const ok = await confirmDialog({
    title: 'Supprimer ce dépositaire ?',
    message: `${dep.name} ne pourra plus se connecter. Ses mouvements restent dans l’historique, sans lien avec lui.`,
    confirmLabel: 'Supprimer',
    danger: true
  });
  if (!ok) return;

  try {
    const { error } = await db().rpc('platform_delete_depositor', { p_depositor: dep.id });
    if (error) throw error;
    toast('Dépositaire supprimé.');
    await refreshTenant(tenantId);
  } catch (error) {
    toast(mapSupabaseError(error, 'Suppression impossible.'), 'err');
  }
}

async function deleteVehicle(tenantId, vehicle) {
  const ok = await confirmDialog({
    title: 'Supprimer ce véhicule ?',
    message: `${vehicle.plate} sera retiré du parc. Les mouvements liés restent dans l’historique.`,
    confirmLabel: 'Supprimer',
    danger: true
  });
  if (!ok) return;

  try {
    const { error } = await db().rpc('platform_delete_vehicle', { p_vehicle: vehicle.id });
    if (error) throw error;
    toast('Véhicule supprimé.');
    await refreshTenant(tenantId);
  } catch (error) {
    toast(mapSupabaseError(error, 'Suppression impossible.'), 'err');
  }
}

async function deleteMovement(tenantId, movement) {
  const isDeposit = movement.type === 'deposit';
  const ok = await confirmDialog({
    title: isDeposit ? 'Supprimer ce dépôt ?' : 'Supprimer cette sortie ?',
    message: `${money(movement.amount, movement.currency)} du ${fmtDateTime(movement.at)} seront définitivement retirés des totaux.`,
    confirmLabel: 'Supprimer',
    danger: true
  });
  if (!ok) return;

  try {
    const { error } = await db().rpc('platform_delete_movement', {
      p_type: movement.type,
      p_id: movement.id
    });
    if (error) throw error;
    toast('Mouvement supprimé.');
    await refreshTenant(tenantId);
  } catch (error) {
    toast(mapSupabaseError(error, 'Suppression impossible.'), 'err');
  }
}

/* --------------------------------------------------------------------------
   Modal : système (configuration Supabase — superadmin uniquement)
   -------------------------------------------------------------------------- */

function openSystem() {
  const cfg = getConfig();
  const url = cfg.url || '—';
  const key = cfg.anonKey || '';
  const masked = key
    ? `${key.slice(0, 12)}…${key.slice(-4)} (${key.length} caractères)`
    : '—';

  openModal({
    title: 'Système',
    subtitle: 'Configuration de la plateforme',
    body: `
      <div class="share-box">
        <div>
          <div class="label" style="margin-bottom:6px">Adresse du projet (Project URL)</div>
          <div class="share-link">${esc(url)}</div>
        </div>
        <div>
          <div class="label" style="margin-bottom:6px">Clé publique (anon)</div>
          <div class="share-link">${esc(masked)}</div>
        </div>
        <div class="copy-row">
          <button class="btn btn-ghost btn-sm" data-copy="url">${icon('copy', 15)} Copier l’URL</button>
          <button class="btn btn-ghost btn-sm" data-copy="key">${icon('key', 15)} Copier la clé</button>
        </div>
      </div>
      <p class="hint">
        Cette configuration est réservée à la console superadmin. La clé
        <code>service_role</code> ne doit jamais être utilisée dans l’application.
      </p>
      <div class="col" style="gap:8px">
        <button class="btn btn-soft btn-block" data-open-setup>
          ${icon('settings', 16)} Modifier la configuration
        </button>
        <a class="btn btn-ghost btn-block" href="supabase/schema.sql" target="_blank" rel="noopener">
          ${icon('external', 16)} Schéma de base de données
        </a>
        <a class="btn btn-ghost btn-block" href="supabase/upgrade-security/README.md" target="_blank" rel="noopener">
          ${icon('shield', 16)} Guide de sécurité
        </a>
      </div>`,
    onMount: (el, close) => {
      el.querySelector('[data-copy="url"]').addEventListener('click', async () => {
        const ok = await copyText(url);
        toast(ok ? 'URL copiée.' : 'Copie impossible.', ok ? 'ok' : 'err');
      });
      el.querySelector('[data-copy="key"]').addEventListener('click', async () => {
        const ok = await copyText(key);
        toast(ok ? 'Clé copiée.' : 'Copie impossible.', ok ? 'ok' : 'err');
      });
      el.querySelector('[data-open-setup]').addEventListener('click', () => {
        close();
        location.hash = '#/setup';
      });
    }
  });
}

/* --------------------------------------------------------------------------
   Modal : administrateurs de la plateforme
   -------------------------------------------------------------------------- */

async function openAdmins() {
  let admins = [];
  try {
    const { data, error } = await db().rpc('platform_admin_list');
    if (error) throw error;
    admins = Array.isArray(data) ? data : [];
  } catch (error) {
    toast(mapSupabaseError(error, 'Impossible de charger les administrateurs.'), 'err');
    return;
  }

  const modal = openModal({
    title: 'Administrateurs de la plateforme',
    subtitle: 'Ces comptes peuvent ouvrir la console superadmin',
    body: `
      <form id="sa-admin-form" class="sa-admin-add" novalidate>
        <input class="input" id="sa-admin-email" type="email" required
               placeholder="email@exemple.com" autocomplete="off" />
        <button class="btn btn-primary" type="submit">${icon('userPlus', 16)} Ajouter</button>
      </form>
      <div class="error-text hidden" id="sa-admin-error"></div>
      <div class="sa-admin-list">
        ${admins.length ? admins.map((a) => `
          <div class="sa-line">
            <div class="sa-line-main">
              <strong>${esc(a.email || '—')}</strong>
              <span class="muted tiny">${esc(fmtDate(a.created_at, true))}</span>
            </div>
            ${a.is_me
              ? '<span class="badge gold">Vous</span>'
              : `<button class="icon-btn danger" data-del-admin="${esc(a.user_id)}" title="Retirer les droits">${icon('trash', 16)}</button>`}
          </div>`).join('') : '<div class="sa-empty small">Aucun administrateur.</div>'}
      </div>
      <p class="hint" style="margin-top:12px">
        Le compte doit déjà exister dans l’application. Tu ne peux pas retirer tes propres droits.
      </p>`
  });

  const el = modal.el;
  const form = el.querySelector('#sa-admin-form');
  const errorBox = el.querySelector('#sa-admin-error');
  const submit = form.querySelector('button[type="submit"]');

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    errorBox.classList.add('hidden');

    const email = el.querySelector('#sa-admin-email').value.trim();
    if (!email) {
      errorBox.textContent = 'Renseigne un email.';
      errorBox.classList.remove('hidden');
      return;
    }

    const initial = submit.innerHTML;
    submit.disabled = true;
    submit.textContent = 'Ajout…';

    try {
      const { error } = await db().rpc('platform_add_admin', { p_email: email });
      if (error) throw error;
      toast('Administrateur ajouté.');
      modal.close();
      await openAdmins();
    } catch (error) {
      errorBox.textContent = mapSupabaseError(error, 'Ajout impossible.');
      errorBox.classList.remove('hidden');
      submit.disabled = false;
      submit.innerHTML = initial;
    }
  });

  el.querySelectorAll('[data-del-admin]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const userId = btn.getAttribute('data-del-admin');
      const admin = admins.find((a) => a.user_id === userId);
      const ok = await confirmDialog({
        title: 'Retirer cet administrateur ?',
        message: `${admin ? admin.email : 'Ce compte'} ne pourra plus ouvrir la console superadmin.`,
        confirmLabel: 'Retirer',
        danger: true
      });
      if (!ok) return;

      try {
        const { error } = await db().rpc('platform_remove_admin', { p_user: userId });
        if (error) throw error;
        toast('Droits retirés.');
        await openAdmins();
      } catch (error) {
        toast(mapSupabaseError(error, 'Retrait impossible.'), 'err');
      }
    });
  });
}

function vehicleStatus(status) {
  if (status === 'rented') return 'En location';
  if (status === 'maintenance') return 'Maintenance';
  return 'Disponible';
}
