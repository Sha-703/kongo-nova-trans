/* Kongo Nova Trans — espace propriétaire (multi-tenant) */

import { db, safeSignOut } from './db.js';
import {
  icon, brandMark, esc, money, moneyHtml, fmtNumber, initials, fmtDate,
  fmtDateTime, dayLabel, timeAgo, toast, openModal, closeModal, confirmDialog,
  copyText, depositorLoginUrl, shareLink, parseAmount, downloadCsv, mapSupabaseError,
  randomCode, deburr, loadingScreen, skeletonList, setBusy
} from './ui.js';

/* --------------------------------------------------------------------------
   Constantes & état
   -------------------------------------------------------------------------- */

const CURRENCIES = ['USD', 'FC'];

const TITLES = {
  dashboard: 'Tableau de bord',
  depositors: 'Dépositaires',
  vehicles: 'Véhicules',
  history: 'Historique',
  settings: 'Réglages'
};

const NAV = [
  { id: 'dashboard', label: 'Tableau de bord', short: 'Accueil', icon: 'home' },
  { id: 'depositors', label: 'Dépositaires', short: 'Déposants', icon: 'users' },
  { id: 'vehicles', label: 'Véhicules', short: 'Véhicules', icon: 'car' },
  { id: 'history', label: 'Historique', short: 'Historique', icon: 'history' },
  { id: 'settings', label: 'Réglages', short: 'Réglages', icon: 'settings' }
];

const VEHICLE_STATUS = {
  available: { label: 'Disponible', cls: 'available' },
  rented: { label: 'En location', cls: 'rented' },
  maintenance: { label: 'Maintenance', cls: 'maintenance' }
};

let S = {
  session: null,
  user: null,
  tenant: null,
  route: 'dashboard',
  depositors: [],
  vehicles: [],
  deposits: [],
  withdrawals: [],
  stats: null
};

let rootEl = null;
let renderSeq = 0;
let channel = null;
let channelTenant = null;
let refreshTimer = null;
let lastLoadAt = 0;
let historyFilter = { q: '', currency: 'all', period: 'all', kind: 'all' };

/* --------------------------------------------------------------------------
   Données
   -------------------------------------------------------------------------- */

export async function loadTenant(user) {
  const { data, error } = await db()
    .from('tenants')
    .select('id,owner_id,name,default_currency,created_at')
    .eq('owner_id', user.id)
    .order('created_at', { ascending: true })
    .limit(1);
  if (error) throw error;
  return (data && data[0]) || null;
}

function num(value) {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function normalizeStats(raw) {
  const s = raw || {};
  return {
    totals: { USD: num(s.totals && s.totals.USD), FC: num(s.totals && s.totals.FC) },
    today: { USD: num(s.today && s.today.USD), FC: num(s.today && s.today.FC) },
    count: num(s.count),
    today_count: num(s.today_count),
    withdrawal_totals: {
      USD: num(s.withdrawal_totals && s.withdrawal_totals.USD),
      FC: num(s.withdrawal_totals && s.withdrawal_totals.FC)
    },
    withdrawal_today: {
      USD: num(s.withdrawal_today && s.withdrawal_today.USD),
      FC: num(s.withdrawal_today && s.withdrawal_today.FC)
    },
    withdrawal_count: num(s.withdrawal_count),
    withdrawal_today_count: num(s.withdrawal_today_count),
    depositors: Array.isArray(s.depositors)
      ? s.depositors.map((d) => ({
          id: d.id,
          USD: num(d.USD), FC: num(d.FC), count: num(d.count),
          outUSD: num(d.outUSD), outFC: num(d.outFC), outCount: num(d.outCount)
        }))
      : []
  };
}

function fallbackStats() {
  const out = {
    totals: { USD: 0, FC: 0 },
    today: { USD: 0, FC: 0 },
    count: S.deposits.length,
    today_count: 0,
    withdrawal_totals: { USD: 0, FC: 0 },
    withdrawal_today: { USD: 0, FC: 0 },
    withdrawal_count: S.withdrawals.length,
    withdrawal_today_count: 0,
    depositors: []
  };
  const now = new Date();
  const byDep = new Map();

  const entryFor = (id) => {
    let entry = byDep.get(id);
    if (!entry) {
      entry = { id, USD: 0, FC: 0, count: 0, outUSD: 0, outFC: 0, outCount: 0 };
      byDep.set(id, entry);
    }
    return entry;
  };

  for (const d of S.deposits) {
    const amount = num(d.amount);
    out.totals[d.currency] = (out.totals[d.currency] || 0) + amount;
    if (new Date(d.created_at).toDateString() === now.toDateString()) {
      out.today[d.currency] = (out.today[d.currency] || 0) + amount;
      out.today_count += 1;
    }
    if (d.depositor_id) {
      const entry = entryFor(d.depositor_id);
      entry[d.currency] = (entry[d.currency] || 0) + amount;
      entry.count += 1;
    }
  }

  for (const w of S.withdrawals) {
    const amount = num(w.amount);
    out.withdrawal_totals[w.currency] = (out.withdrawal_totals[w.currency] || 0) + amount;
    if (new Date(w.created_at).toDateString() === now.toDateString()) {
      out.withdrawal_today[w.currency] = (out.withdrawal_today[w.currency] || 0) + amount;
      out.withdrawal_today_count += 1;
    }
    if (w.depositor_id) {
      const entry = entryFor(w.depositor_id);
      entry[`out${w.currency}`] = (entry[`out${w.currency}`] || 0) + amount;
      entry.outCount += 1;
    }
  }

  out.depositors = [...byDep.values()];
  return out;
}

async function loadData() {
  const t = S.tenant.id;
  const sb = db();

  const [depRes, vehRes, txRes, outRes, statsRes] = await Promise.all([
    sb.from('depositors')
      .select('id,name,phone,email,token,active,vehicle_id,created_at')
      .eq('tenant_id', t)
      .order('created_at', { ascending: true }),
    sb.from('vehicles')
      .select('id,plate,model,status,daily_rate,created_at')
      .eq('tenant_id', t)
      .order('created_at', { ascending: false }),
    sb.from('deposits')
      .select('id,depositor_id,vehicle_id,amount,currency,note,created_at')
      .eq('tenant_id', t)
      .order('created_at', { ascending: false })
      .limit(500),
    sb.from('withdrawals')
      .select('id,depositor_id,vehicle_id,amount,currency,description,created_at')
      .eq('tenant_id', t)
      .order('created_at', { ascending: false })
      .limit(500),
    sb.rpc('tenant_stats', { p_tenant: t })
  ]);

  const firstError = depRes.error || vehRes.error || txRes.error;
  if (firstError) throw firstError;

  S.depositors = depRes.data || [];
  S.vehicles = vehRes.data || [];
  S.deposits = txRes.data || [];

  if (outRes.error) {
    // Base pas encore mise à niveau (table withdrawals absente) : on continue
    // avec un historique de sorties vide au lieu de bloquer tout le garage.
    console.warn('Sorties indisponibles :', outRes.error.message);
    S.withdrawals = [];
  } else {
    S.withdrawals = outRes.data || [];
  }

  if (statsRes.error) {
    console.warn('tenant_stats indisponible, calcul local :', statsRes.error.message);
    S.stats = fallbackStats();
  } else {
    S.stats = normalizeStats(statsRes.data);
  }

  lastLoadAt = Date.now();
}

function statsData() {
  return S.stats || fallbackStats();
}

function findDepositor(id) {
  return S.depositors.find((d) => d.id === id) || null;
}

function findVehicle(id) {
  return S.vehicles.find((v) => v.id === id) || null;
}

function depositorName(id) {
  if (!id) return 'Caisse directe';
  const d = findDepositor(id);
  return d ? d.name : 'Dépositaire supprimé';
}

function vehiclePlate(id) {
  const v = findVehicle(id);
  return v ? v.plate : '';
}

function depStats(id) {
  const s = statsData().depositors.find((x) => x.id === id);
  return {
    USD: s ? num(s.USD) : 0,
    FC: s ? num(s.FC) : 0,
    count: s ? num(s.count) : 0,
    outUSD: s ? num(s.outUSD) : 0,
    outFC: s ? num(s.outFC) : 0,
    outCount: s ? num(s.outCount) : 0
  };
}

/* --------------------------------------------------------------------------
   Temps réel
   -------------------------------------------------------------------------- */

function ensureRealtime() {
  if (channel && channelTenant === S.tenant.id) return;

  try {
    if (channel) {
      db().removeChannel(channel);
      channel = null;
    }
    channelTenant = S.tenant.id;
    channel = db()
      .channel(`kongo-nova-trans-${S.tenant.id}`)
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'deposits',
        filter: `tenant_id=eq.${S.tenant.id}`
      }, (payload) => {
        const deposit = payload.new || {};
        const who = deposit.depositor_id ? depositorName(deposit.depositor_id) : 'la caisse';
        toast(`Nouveau dépôt de ${who} : ${money(deposit.amount, deposit.currency)}`, 'ok');
        scheduleRefresh();
      })
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'withdrawals',
        filter: `tenant_id=eq.${S.tenant.id}`
      }, (payload) => {
        const out = payload.new || {};
        const who = out.depositor_id ? depositorName(out.depositor_id) : 'la caisse';
        toast(`Nouvelle sortie de ${who} : ${money(out.amount, out.currency)}`, 'info');
        scheduleRefresh();
      })
      .subscribe();
  } catch (error) {
    console.warn('Temps réel indisponible :', error);
  }
}

function scheduleRefresh() {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(async () => {
    try {
      await loadData();
      paint();
    } catch (error) {
      console.warn(error);
    }
  }, 450);
}

async function refreshAll() {
  await loadData();
  paint();
}

let backgroundRefresh = null;

/* Rafraîchit les données sans bloquer l'affichage (navigation interne). */
function refreshInBackground() {
  if (backgroundRefresh) return;
  if (Date.now() - lastLoadAt < 3000) return; // données encore fraîches
  const tenantId = S.tenant.id;
  backgroundRefresh = (async () => {
    try {
      await loadData();
      if (!rootEl || !rootEl.querySelector('.shell')) return;
      if (!S.tenant || S.tenant.id !== tenantId) return;

      // Ne pas réafficher par-dessus un champ en cours de saisie.
      const active = document.activeElement;
      if (active && rootEl.contains(active) && /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName)) {
        return;
      }

      paint();
    } catch (error) {
      console.warn('Rafraîchissement en arrière-plan impossible :', error);
    } finally {
      backgroundRefresh = null;
    }
  })();
}

/* --------------------------------------------------------------------------
   Onboarding (création du premier garage)
   -------------------------------------------------------------------------- */

export function renderOnboarding(app, user) {
  app.innerHTML = `
  <div class="setup-screen">
    <div class="setup-card">
      <div class="setup-brand">
        ${brandMark(46)}
        <div class="brand-name">Kongo Nova Trans<small>Configuration</small></div>
      </div>
      <h1>Votre garage, vos règles.</h1>
      <p class="muted small" style="margin:6px 0 22px;line-height:1.6">
        Dernière étape : nommez votre activité et choisissez votre devise principale.
        Vous pourrez encaisser en <strong>FC</strong> et en <strong>USD</strong> dans tous les cas.
      </p>
      <form id="ob-form" class="form-grid" novalidate>
        <div class="field">
          <label for="ob-name">Nom du garage / de l’activité</label>
          <input class="input" id="ob-name" name="name" placeholder="Ex : Garage Étoile" required autofocus maxlength="60" />
        </div>
        <div class="field">
          <span class="label">Devise par défaut</span>
          <div class="segmented block" id="ob-cur">
            <button type="button" class="active" data-cur="USD">USD ($)</button>
            <button type="button" data-cur="FC">FC (franc congolais)</button>
          </div>
        </div>
        <div class="error-text hidden" id="ob-error"></div>
        <button class="btn btn-primary btn-lg btn-block" type="submit">Créer mon garage</button>
      </form>
      <div class="auth-switch" style="margin-top:18px">
        Connecté en tant que <strong>${esc(user.email || '')}</strong> ·
        <a href="#" id="ob-logout">Se déconnecter</a>
      </div>
    </div>
  </div>`;

  let currency = 'USD';
  const seg = app.querySelector('#ob-cur');
  const form = app.querySelector('#ob-form');
  const errorBox = app.querySelector('#ob-error');
  const submit = form.querySelector('button[type="submit"]');

  seg.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-cur]');
    if (!btn) return;
    currency = btn.dataset.cur;
    seg.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b === btn));
  });

  app.querySelector('#ob-logout').addEventListener('click', async (e) => {
    e.preventDefault();
    await safeSignOut();
    location.hash = '#/depositaire';
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errorBox.classList.add('hidden');
    const name = app.querySelector('#ob-name').value.trim();
    if (!name) {
      errorBox.textContent = 'Donnez un nom à votre activité.';
      errorBox.classList.remove('hidden');
      return;
    }

    const restore = setBusy(submit, 'Création…');

    try {
      const { error } = await db().from('tenants').insert({
        owner_id: user.id,
        name,
        default_currency: currency
      });
      if (error) throw error;
      toast('Garage créé. Bienvenue !', 'ok');
      if (location.hash === '#/dashboard') {
        window.dispatchEvent(new HashChangeEvent('hashchange'));
      } else {
        location.hash = '#/dashboard';
      }
    } catch (error) {
      errorBox.textContent = mapSupabaseError(error, 'Impossible de créer le garage.');
      errorBox.classList.remove('hidden');
      restore();
    }
  });
}

/* --------------------------------------------------------------------------
   Entrée principale de l'espace patron
   -------------------------------------------------------------------------- */

export async function renderOwnerApp(app, ctx) {
  rootEl = app;
  const seq = (renderSeq += 1);

  const requested = (ctx.route.path[0] || 'dashboard').toLowerCase();
  const nextRoute = NAV.some((n) => n.id === requested) ? requested : 'dashboard';
  const tenantChanged = !S.tenant || S.tenant.id !== ctx.tenant.id;
  const routeChanged = S.route !== nextRoute || tenantChanged;
  const pendingAction = ctx.route.query.get('action');

  S.session = ctx.session;
  S.user = ctx.session.user;
  S.tenant = ctx.tenant;
  S.route = nextRoute;

  if (tenantChanged) {
    S.depositors = [];
    S.vehicles = [];
    S.deposits = [];
    S.withdrawals = [];
    S.stats = null;
    historyFilter = { q: '', currency: 'all', period: 'all', kind: 'all' };
  }

  app.onclick = onAppClick;
  app.onsubmit = onAppSubmit;
  app.oninput = onAppInput;
  app.onchange = onAppChange;

  // Données déjà en mémoire (navigation interne) : on affiche tout de suite,
  // puis on rafraîchit en arrière-plan. Évite d'attendre Supabase à chaque clic.
  const hasData = S.stats !== null;
  const needsFetch = tenantChanged || !hasData;

  if (tenantChanged) {
    app.innerHTML = loadingScreen('Chargement de votre garage…');
  }

  if (needsFetch) {
    try {
      await loadData();
    } catch (error) {
      if (seq !== renderSeq) return;
      console.error(error);
      renderFatal(app, error);
      return;
    }

    if (seq !== renderSeq) return;

    ensureRealtime();
    paint(routeChanged ? { toTop: true } : {});
  } else {
    ensureRealtime();
    paint(routeChanged ? { toTop: true } : {});
    refreshInBackground();
  }

  // Raccourci PWA : « Nouveau dépôt ».
  if (pendingAction === 'deposit' && S.route === 'dashboard') {
    history.replaceState(null, '', `${location.pathname}${location.search}#/dashboard`);
    openDepositModal();
  }
}

function paint({ toTop = false } = {}) {
  if (!rootEl) return;
  const y = window.scrollY;
  rootEl.innerHTML = shellHtml();
  if (S.route === 'history') paintHistory();
  if (S.route === 'settings') loadAudit();
  if (toTop) window.scrollTo(0, 0);
  else window.scrollTo(0, y);
}

function renderFatal(app, error) {
  app.onclick = null;
  app.onsubmit = null;
  app.oninput = null;
  app.onchange = null;

  app.innerHTML = `
  <div class="setup-screen">
    <div class="setup-card">
      <div class="setup-brand">
        ${brandMark(46)}
        <div class="brand-name">Kongo Nova Trans<small>Connexion aux données</small></div>
      </div>
      <h1>Impossible de charger vos données</h1>
      <p class="muted small" style="margin:8px 0 16px;line-height:1.6">
        Vérifiez votre connexion Internet. Si le problème persiste, contactez le superadministrateur.
      </p>
      <div class="error-text" style="margin-bottom:16px;word-break:break-word">
        ${esc(mapSupabaseError(error, 'Erreur inconnue.'))}
      </div>
      <div class="col" style="gap:9px">
        <button class="btn btn-primary btn-block" id="fatal-retry">${icon('refresh', 17)} Réessayer</button>
        <button class="btn btn-soft btn-block" id="fatal-logout">Se déconnecter</button>
      </div>
    </div>
  </div>`;

  app.querySelector('#fatal-retry').addEventListener('click', () => {
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });
  app.querySelector('#fatal-logout').addEventListener('click', async () => {
    await safeSignOut();
    location.hash = '#/depositaire';
  });
}

/* --------------------------------------------------------------------------
   Coque
   -------------------------------------------------------------------------- */

function shellHtml() {
  const title = TITLES[S.route] || 'Tableau de bord';
  const nav = NAV.map((n) => `
    <a class="nav-item ${n.id === S.route ? 'active' : ''}" href="#/${n.id}">
      ${icon(n.icon, 19)}<span>${n.label}</span>
    </a>`).join('');

  const bottom = NAV.map((n) => `
    <a class="${n.id === S.route ? 'active' : ''}" href="#/${n.id}">
      ${icon(n.icon, 21)}<span>${n.short}</span>
    </a>`).join('');

  let content = '';
  if (S.route === 'dashboard') content = viewDashboard();
  else if (S.route === 'depositors') content = viewDepositors();
  else if (S.route === 'vehicles') content = viewVehicles();
  else if (S.route === 'history') content = viewHistory();
  else if (S.route === 'settings') content = viewSettings();

  return `
  <div class="shell">
    <aside class="sidebar">
      <div class="brand">
        ${brandMark(40)}
        <div class="brand-name">Kongo Nova Trans<small>Gestion de dépôts</small></div>
      </div>

      <nav class="nav">
        <div class="nav-label">Espace patron</div>
        ${nav}
      </nav>

      <div class="sidebar-foot">
        <div class="tenant-chip">
          <span class="avatar">${esc(initials(S.tenant.name))}</span>
          <div class="grow" style="min-width:0">
            <div class="tc-name" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(S.tenant.name)}</div>
            <div class="tc-sub" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(S.user.email || '')}</div>
          </div>
        </div>
        <button class="btn btn-ghost btn-sm btn-block" data-act="signout">
          ${icon('logout', 16)} Se déconnecter
        </button>
      </div>
    </aside>

    <div class="main">
      <header class="topbar">
        <div class="mobile-brand">
          ${brandMark(34)}
          <span class="brand-name" style="font-size:15px">Kongo Nova Trans</span>
        </div>
        <div class="topbar-title">
          <span class="tt-eyebrow">Kongo Nova Trans</span>
          <h1>${esc(title)}</h1>
        </div>
        <div class="topbar-actions">
          <span class="live" style="height:30px"><span class="dot"></span>En direct</span>
          <button class="btn btn-primary btn-sm" data-act="deposit-new">
            ${icon('plus', 16)}<span>Nouveau dépôt</span>
          </button>
          <button class="icon-btn" data-act="signout" title="Se déconnecter" aria-label="Se déconnecter">
            ${icon('logout', 16)}
          </button>
        </div>
      </header>

      <main class="content">
        <div class="view">${content}</div>
      </main>
    </div>

    <nav class="bottomnav" aria-label="Navigation principale">${bottom}</nav>
  </div>`;
}

/* --------------------------------------------------------------------------
   Vue : tableau de bord
   -------------------------------------------------------------------------- */

function viewDashboard() {
  const stats = statsData();
  const totalUsd = num(stats.totals.USD);
  const totalFc = num(stats.totals.FC);
  const todayUsd = num(stats.today.USD);
  const todayFc = num(stats.today.FC);
  const outUsd = num(stats.withdrawal_totals.USD);
  const outFc = num(stats.withdrawal_totals.FC);
  const outTodayUsd = num(stats.withdrawal_today.USD);
  const outTodayFc = num(stats.withdrawal_today.FC);
  const balanceUsd = totalUsd - outUsd;
  const balanceFc = totalFc - outFc;
  const activeDepositors = S.depositors.filter((d) => d.active).length;
  const availableVehicles = S.vehicles.filter((v) => v.status === 'available').length;
  const feed = recentMovements(8);
  const top = [...stats.depositors]
    .filter((d) => findDepositor(d.id))
    .sort((a, b) => (b.USD + b.FC / 2800) - (a.USD + a.FC / 2800))
    .slice(0, 5);

  return `
  <section class="hero">
    <div class="hero-top">
      <div>
        <div class="hero-eyebrow">Total encaissé</div>
        <div class="hero-figures">
          <div>
            <div class="hero-amount">${fmtNumber(totalUsd)}<span class="cur">USD</span></div>
            <div class="hero-today">Aujourd’hui : <strong>${money(todayUsd, 'USD')}</strong></div>
          </div>
          <div>
            <div class="hero-amount gold">${fmtNumber(totalFc)}<span class="cur">FC</span></div>
            <div class="hero-today">Aujourd’hui : <strong>${money(todayFc, 'FC')}</strong></div>
          </div>
        </div>
        <div class="hero-sub" style="margin-top:14px">
          <span class="hero-chip">${icon('arrowUpRight', 14)} Sorties : <strong>${money(outUsd, 'USD')}</strong> · <strong>${money(outFc, 'FC')}</strong></span>
          <span class="hero-chip">${icon('wallet', 14)} Solde : <strong>${money(balanceUsd, 'USD')}</strong> · <strong>${money(balanceFc, 'FC')}</strong></span>
        </div>
      </div>
      <span class="live"><span class="dot"></span>En direct</span>
    </div>
    <div class="hero-sub">
      <span class="hero-chip">${icon('arrowDown', 14)} <strong>${stats.count}</strong> dépôt(s) au total</span>
      <span class="hero-chip">${icon('arrowUpRight', 14)} <strong>${stats.withdrawal_count}</strong> sortie(s) au total</span>
      <span class="hero-chip">${icon('users', 14)} <strong>${S.depositors.length}</strong> dépositaire(s)</span>
      <span class="hero-chip">${icon('car', 14)} <strong>${S.vehicles.length}</strong> véhicule(s)</span>
    </div>
  </section>

  <div class="quick-grid">
    <button class="action-card" data-act="deposit-new">
      <span class="action-ico gold">${icon('plus', 20)}</span>
      <span><span class="action-title">Nouveau dépôt</span><span class="action-sub">Encaisser une somme</span></span>
    </button>
    <button class="action-card" data-act="withdrawal-new">
      <span class="action-ico red">${icon('arrowUpRight', 20)}</span>
      <span><span class="action-title">Nouvelle sortie</span><span class="action-sub">Dépense, carburant…</span></span>
    </button>
    <button class="action-card" data-act="depositor-new">
      <span class="action-ico blue">${icon('userPlus', 20)}</span>
      <span><span class="action-title">Nouveau dépositaire</span><span class="action-sub">Créer un email + un code</span></span>
    </button>
    <button class="action-card" data-act="vehicle-new">
      <span class="action-ico green">${icon('car', 20)}</span>
      <span><span class="action-title">Ajouter un véhicule</span><span class="action-sub">Plaque, modèle, statut</span></span>
    </button>
  </div>

  <div class="dash-grid">
    <section class="card feed-card">
      <div class="section-head" style="padding:14px 12px 8px;margin:0">
        <span class="section-title">Derniers mouvements</span>
        <a class="btn btn-soft btn-xs" href="#/history">Tout voir ${icon('chevronRight', 13)}</a>
      </div>
      ${feed.length
        ? `<div class="feed">${feed.map(feedRow).join('')}</div>`
        : `<div class="empty">
             <div class="empty-ico">${icon('coin', 22)}</div>
             <h3>Aucun mouvement pour l’instant</h3>
             <p class="small">Créez un dépositaire et partagez son lien : ses dépôts et ses sorties apparaîtront ici en direct.</p>
             <button class="btn btn-primary btn-sm" data-act="depositor-new" style="margin-top:12px">
               ${icon('userPlus', 15)} Créer un dépositaire
             </button>
           </div>`}
    </section>

    <div class="col" style="gap:14px">
      <div class="stat-grid">
        <div class="stat accent">
          <div class="stat-label">${icon('users', 14)} Dépositaires actifs</div>
          <div class="stat-value">${activeDepositors}<span class="muted" style="font-size:14px;font-weight:600"> / ${S.depositors.length}</span></div>
          <div class="stat-foot">${S.depositors.length - activeDepositors} inactif(s)</div>
        </div>
        <div class="stat">
          <div class="stat-label">${icon('car', 14)} Véhicules dispo.</div>
          <div class="stat-value">${availableVehicles}<span class="muted" style="font-size:14px;font-weight:600"> / ${S.vehicles.length}</span></div>
          <div class="stat-foot">${S.vehicles.filter((v) => v.status === 'rented').length} en location</div>
        </div>
        <div class="stat">
          <div class="stat-label">${icon('arrowDown', 14)} Dépôts aujourd’hui</div>
          <div class="stat-value">${stats.today_count}</div>
          <div class="stat-foot">${money(todayUsd, 'USD')} · ${money(todayFc, 'FC')}</div>
        </div>
        <div class="stat">
          <div class="stat-label">${icon('arrowUpRight', 14)} Sorties aujourd’hui</div>
          <div class="stat-value">${stats.withdrawal_today_count}</div>
          <div class="stat-foot">${money(outTodayUsd, 'USD')} · ${money(outTodayFc, 'FC')}</div>
        </div>
      </div>

      <section class="card card-pad">
        <div class="section-head">
          <span class="section-title">Top collecteurs</span>
          <a class="btn btn-soft btn-xs" href="#/depositors">Gérer ${icon('chevronRight', 12)}</a>
        </div>
        ${top.length ? `<div class="mini-list">${top.map(topDepositorRow).join('')}</div>` : `
          <div class="empty" style="padding:22px 8px">
            <div class="empty-ico">${icon('users', 20)}</div>
            <p class="small">Les totaux par dépositaire s’afficheront ici.</p>
          </div>`}
      </section>
    </div>
  </div>`;
}

function recentMovements(limit = 8) {
  const rows = [
    ...S.deposits.map((d) => ({ ...d, kind: 'deposit' })),
    ...S.withdrawals.map((w) => ({ ...w, kind: 'withdrawal' }))
  ];
  rows.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  return rows.slice(0, limit);
}

function feedRow(m) {
  const isOut = m.kind === 'withdrawal';
  const name = depositorName(m.depositor_id);
  const plate = m.vehicle_id ? vehiclePlate(m.vehicle_id) : '';
  const meta = [
    timeAgo(m.created_at),
    plate || null,
    isOut ? (m.description || null) : (m.note || null)
  ].filter(Boolean).map(esc).join(' · ');

  return `
  <div class="feed-row">
    <span class="feed-dot${isOut ? ' out' : ''}">${icon(isOut ? 'arrowUpRight' : 'arrowDown', 15)}</span>
    <div class="feed-main">
      <div class="feed-name">${esc(name)}${isOut ? ' <span class="badge red" style="font-size:9.5px">Sortie</span>' : ''}</div>
      <div class="feed-meta">${meta}</div>
    </div>
    <div class="feed-amount${isOut ? ' out' : ''}">${isOut ? '− ' : ''}${moneyHtml(m.amount, m.currency)}</div>
  </div>`;
}

function topDepositorRow(d) {
  const dep = findDepositor(d.id);
  if (!dep) return '';
  return `
  <div class="mini-row">
    <span class="avatar soft" style="--size:32px">${esc(initials(dep.name))}</span>
    <div class="grow" style="min-width:0">
      <div class="mini-name" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(dep.name)}</div>
      <div class="mini-sub">${d.count} dépôt(s)${num(d.outCount) ? ` · ${num(d.outCount)} sortie(s)` : ''}</div>
    </div>
    <div class="mini-amt">${money(d.USD, 'USD')}<small>${money(d.FC, 'FC')}</small></div>
  </div>`;
}

/* --------------------------------------------------------------------------
   Vue : dépositaires
   -------------------------------------------------------------------------- */

function viewDepositors() {
  const active = S.depositors.filter((d) => d.active).length;

  return `
  <div class="page-head">
    <div>
      <h1>Dépositaires</h1>
      <div class="ph-sub">${S.depositors.length} personne(s) · ${active} active(s) · chacun a son email et son code</div>
    </div>
    <div class="ph-actions">
      <button class="btn btn-primary" data-act="depositor-new">
        ${icon('userPlus', 17)} Nouveau dépositaire
      </button>
    </div>
  </div>

  ${S.depositors.length ? `<div class="person-grid">${S.depositors.map(personCard).join('')}</div>` : `
    <div class="card">
      <div class="empty" style="padding:54px 24px">
        <div class="empty-ico">${icon('users', 24)}</div>
        <h3>Aucun dépositaire</h3>
        <p class="small" style="max-width:380px;margin:4px auto 0">
          Un dépositaire est une personne qui encaisse pour vous. Créez-la avec son adresse email,
          puis partagez son email et son code d’accès avec le lien de connexion.
        </p>
        <button class="btn btn-primary" data-act="depositor-new" style="margin-top:16px">
          ${icon('userPlus', 16)} Créer le premier dépositaire
        </button>
      </div>
    </div>`}`;
}

function personCard(d) {
  const st = depStats(d.id);
  const veh = d.vehicle_id ? findVehicle(d.vehicle_id) : null;
  return `
  <article class="card person-card ${d.active ? '' : 'person-off'}">
    <div class="person-head">
      <span class="avatar soft">${esc(initials(d.name))}</span>
      <div class="person-id">
        <div class="person-name">${esc(d.name)}</div>
        <div class="person-sub">
          ${d.phone ? `${icon('phone', 12)} ${esc(d.phone)}` : `${icon('key', 12)} Code d’accès actif`}
        </div>
        ${d.email ? `<div class="person-sub">${icon('mail', 12)} ${esc(d.email)}</div>` : ''}
        <div class="person-sub">
          ${veh ? `${icon('car', 12)} ${esc(veh.plate)}${veh.model ? ` · ${esc(veh.model)}` : ''}` : `${icon('car', 12)} Aucun véhicule attribué`}
        </div>
      </div>
      ${d.active ? '<span class="badge green">Actif</span>' : '<span class="badge red">Inactif</span>'}
    </div>

    <div class="person-totals">
      <div>
        <div class="pt-label">Total USD</div>
        <div class="pt-value">${money(st.USD, 'USD')}</div>
      </div>
      <div>
        <div class="pt-label">Total FC</div>
        <div class="pt-value fc">${money(st.FC, 'FC')}</div>
      </div>
    </div>

    <div class="code-strip">
      <span class="code-pill">${icon('lock', 14)} Code protégé</span>
      <button class="icon-btn" data-act="depositor-copy-link" data-id="${d.id}" title="Copier le lien de connexion" aria-label="Copier le lien de connexion">${icon('share', 16)}</button>
      <div class="spacer"></div>
      <button class="icon-btn" data-act="depositor-edit" data-id="${d.id}" title="Modifier" aria-label="Modifier">${icon('edit', 16)}</button>
      <button class="icon-btn" data-act="depositor-regen" data-id="${d.id}" title="Nouveau code" aria-label="Générer un nouveau code">${icon('refresh', 16)}</button>
      <button class="icon-btn danger" data-act="depositor-delete" data-id="${d.id}" title="Supprimer" aria-label="Supprimer">${icon('trash', 16)}</button>
    </div>

    <div class="person-actions">
      <button class="btn btn-accent btn-sm" data-act="depositor-share" data-id="${d.id}">
        ${icon('share', 15)} Envoyer les identifiants
      </button>
      <button class="btn btn-soft btn-sm" data-act="depositor-toggle" data-id="${d.id}">
        ${d.active ? 'Désactiver' : 'Réactiver'}
      </button>
    </div>
  </article>`;
}

/* --------------------------------------------------------------------------
   Vue : véhicules
   -------------------------------------------------------------------------- */

function viewVehicles() {
  return `
  <div class="page-head">
    <div>
      <h1>Véhicules</h1>
      <div class="ph-sub">${S.vehicles.length} véhicule(s) · ${S.vehicles.filter((v) => v.status === 'available').length} disponible(s)</div>
    </div>
    <div class="ph-actions">
      <button class="btn btn-primary" data-act="vehicle-new">
        ${icon('plus', 17)} Ajouter un véhicule
      </button>
    </div>
  </div>

  ${S.vehicles.length ? `<div class="vehicle-grid">${S.vehicles.map(vehicleCard).join('')}</div>` : `
    <div class="card">
      <div class="empty" style="padding:54px 24px">
        <div class="empty-ico">${icon('car', 24)}</div>
        <h3>Aucun véhicule</h3>
        <p class="small" style="max-width:380px;margin:4px auto 0">
          Ajoutez vos voitures pour suivre leur statut et lier les dépôts à un véhicule précis.
        </p>
        <button class="btn btn-primary" data-act="vehicle-new" style="margin-top:16px">
          ${icon('plus', 16)} Ajouter le premier véhicule
        </button>
      </div>
    </div>`}`;
}

function vehicleCard(v) {
  const st = VEHICLE_STATUS[v.status] || VEHICLE_STATUS.available;
  const rate = num(v.daily_rate);
  const dep = S.depositors.find((d) => d.vehicle_id === v.id) || null;
  return `
  <article class="card vehicle-card">
    <div class="vehicle-top">
      <span class="plate">${esc(v.plate)}</span>
      <span class="status ${st.cls}"><span class="dot"></span>${st.label}</span>
    </div>
    <div>
      <div class="vehicle-model">${esc(v.model || 'Modèle non renseigné')}</div>
      <div class="vehicle-meta">Ajouté le ${fmtDate(v.created_at, true)}</div>
      <div class="vehicle-meta">${dep ? `${icon('user', 12)} Attribué à ${esc(dep.name)}` : `${icon('user', 12)} Aucun dépositaire attribué`}</div>
    </div>
    <div class="vehicle-rate">
      <strong>${rate > 0 ? money(rate, S.tenant.default_currency) : '—'}</strong>
      <span>${rate > 0 ? '/ jour' : 'tarif non défini'}</span>
    </div>
    <div class="vehicle-actions">
      <button class="btn btn-soft btn-sm" data-act="vehicle-edit" data-id="${v.id}">${icon('edit', 15)} Modifier</button>
      <button class="icon-btn danger" data-act="vehicle-delete" data-id="${v.id}" title="Supprimer" aria-label="Supprimer">${icon('trash', 16)}</button>
    </div>
  </article>`;
}

/* --------------------------------------------------------------------------
   Vue : historique
   -------------------------------------------------------------------------- */

function viewHistory() {
  return `
  <div class="page-head">
    <div>
      <h1>Historique</h1>
      <div class="ph-sub">Tous les mouvements, les plus récents en premier</div>
    </div>
    <div class="ph-actions">
      <button class="btn btn-ghost btn-sm" data-act="withdrawal-new">${icon('arrowUpRight', 16)} Nouvelle sortie</button>
      <button class="btn btn-ghost btn-sm" data-act="history-export">${icon('download', 16)} Exporter CSV</button>
    </div>
  </div>

  <div class="card filters">
    <div class="filter-search">
      ${icon('search', 16)}
      <input class="input" id="tx-search" placeholder="Rechercher (nom, description, plaque)…" value="${esc(historyFilter.q)}" autocomplete="off" />
    </div>
    <select class="select" id="tx-kind" aria-label="Type de mouvement">
      <option value="all" ${historyFilter.kind === 'all' ? 'selected' : ''}>Tous les mouvements</option>
      <option value="deposit" ${historyFilter.kind === 'deposit' ? 'selected' : ''}>Dépôts</option>
      <option value="withdrawal" ${historyFilter.kind === 'withdrawal' ? 'selected' : ''}>Sorties</option>
    </select>
    <select class="select" id="tx-currency" aria-label="Devise">
      <option value="all" ${historyFilter.currency === 'all' ? 'selected' : ''}>Toutes devises</option>
      <option value="USD" ${historyFilter.currency === 'USD' ? 'selected' : ''}>USD ($)</option>
      <option value="FC" ${historyFilter.currency === 'FC' ? 'selected' : ''}>FC</option>
    </select>
    <select class="select" id="tx-period" aria-label="Période">
      <option value="all" ${historyFilter.period === 'all' ? 'selected' : ''}>Toute la période</option>
      <option value="today" ${historyFilter.period === 'today' ? 'selected' : ''}>Aujourd’hui</option>
      <option value="7d" ${historyFilter.period === '7d' ? 'selected' : ''}>7 derniers jours</option>
      <option value="30d" ${historyFilter.period === '30d' ? 'selected' : ''}>30 derniers jours</option>
    </select>
  </div>

  <div id="history-summary" class="row wrap" style="margin:0 0 12px;gap:8px"></div>

  <section class="card tx-card">
    <div id="history-list"></div>
  </section>`;
}

function inPeriod(iso, period) {
  if (period === 'all') return true;
  const d = new Date(iso);
  const now = new Date();
  if (period === 'today') return d.toDateString() === now.toDateString();
  const days = period === '7d' ? 7 : 30;
  const start = new Date(now);
  start.setDate(now.getDate() - (days - 1));
  start.setHours(0, 0, 0, 0);
  return d >= start;
}

function matchesHistoryFilters(m) {
  const q = deburr(historyFilter.q.trim());
  if (historyFilter.kind !== 'all' && historyFilter.kind !== m.kind) return false;
  if (!inPeriod(m.created_at, historyFilter.period)) return false;
  if (historyFilter.currency !== 'all' && m.currency !== historyFilter.currency) return false;
  if (!q) return true;
  const detail = m.kind === 'withdrawal' ? (m.description || '') : (m.note || '');
  const hay = deburr([
    depositorName(m.depositor_id),
    detail,
    m.vehicle_id ? vehiclePlate(m.vehicle_id) : ''
  ].join(' '));
  return hay.includes(q);
}

function filteredMovements() {
  const rows = [
    ...S.deposits.map((d) => ({ ...d, kind: 'deposit' })),
    ...S.withdrawals.map((w) => ({ ...w, kind: 'withdrawal' }))
  ].filter(matchesHistoryFilters);
  rows.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  return rows;
}

function filteredDeposits() {
  return filteredMovements().filter((m) => m.kind === 'deposit');
}

function historyListHtml() {
  const list = filteredMovements();

  if (!list.length) {
    return `<div class="empty" style="padding:40px 20px">
      <div class="empty-ico">${icon('search', 22)}</div>
      <h3>Aucun mouvement trouvé</h3>
      <p class="small">Modifiez les filtres ou enregistrez un nouveau mouvement.</p>
    </div>`;
  }

  return list.map((m) => {
    const isOut = m.kind === 'withdrawal';
    const name = depositorName(m.depositor_id);
    const plate = m.vehicle_id ? vehiclePlate(m.vehicle_id) : '';
    const isOwner = !m.depositor_id;
    const detail = isOut ? (m.description || '') : (m.note || '');
    return `
    <div class="tx ${isOut ? 'tx-out' : (isOwner ? 'tx-owner' : '')}">
      <span class="tx-ico">${icon(isOut ? 'arrowUpRight' : (isOwner ? 'wallet' : 'arrowDown'), 16)}</span>
      <div class="tx-main">
        <div class="tx-title">
          ${esc(name)}
          ${isOut ? '<span class="badge red">Sortie</span>' : ''}
          ${plate ? `<span class="badge">${esc(plate)}</span>` : ''}
        </div>
        <div class="tx-sub">
          ${esc(dayLabel(m.created_at))}
          ${detail ? ` · ${esc(detail)}` : ''}
        </div>
      </div>
      <div class="tx-right">
        <div class="tx-amount${isOut ? ' out' : ''}">${isOut ? '− ' : ''}${moneyHtml(m.amount, m.currency)}</div>
        <div class="tx-time">${esc(fmtDate(m.created_at, true))}</div>
      </div>
    </div>`;
  }).join('');
}

function paintHistory() {
  if (!rootEl) return;
  const listEl = rootEl.querySelector('#history-list');
  const summaryEl = rootEl.querySelector('#history-summary');
  if (!listEl) return;

  const list = filteredMovements();
  const sum = (kind, currency) => list
    .filter((m) => m.kind === kind && m.currency === currency)
    .reduce((s, m) => s + num(m.amount), 0);
  const depUsd = sum('deposit', 'USD');
  const depFc = sum('deposit', 'FC');
  const outUsd = sum('withdrawal', 'USD');
  const outFc = sum('withdrawal', 'FC');

  listEl.innerHTML = historyListHtml();
  if (summaryEl) {
    summaryEl.innerHTML = `
      <span class="badge">${list.length} mouvement(s)</span>
      <span class="badge green">Dépôts : ${money(depUsd, 'USD')} · ${money(depFc, 'FC')}</span>
      <span class="badge red">Sorties : ${money(outUsd, 'USD')} · ${money(outFc, 'FC')}</span>
      <span class="badge blue">Solde : ${money(depUsd - outUsd, 'USD')} · ${money(depFc - outFc, 'FC')}</span>`;
  }
}

function exportHistory() {
  const list = filteredMovements();
  if (!list.length) {
    toast('Aucun mouvement à exporter.', 'info');
    return;
  }
  const rows = [
    ['Date', 'Type', 'Dépositaire', 'Montant', 'Devise', 'Véhicule', 'Description'],
    ...list.map((m) => [
      fmtDateTime(m.created_at),
      m.kind === 'withdrawal' ? 'Sortie' : 'Dépôt',
      depositorName(m.depositor_id),
      String(num(m.amount)).replace('.', ','),
      m.currency,
      m.vehicle_id ? vehiclePlate(m.vehicle_id) : '',
      m.kind === 'withdrawal' ? (m.description || '') : (m.note || '')
    ])
  ];
  const stamp = new Date().toISOString().slice(0, 10);
  downloadCsv(`kongo-nova-trans-mouvements-${stamp}.csv`, rows);
  toast('Export CSV prêt.');
}

/* --------------------------------------------------------------------------
   Vue : réglages
   -------------------------------------------------------------------------- */

function viewSettings() {
  return `
  <div class="page-head">
    <div>
      <h1>Réglages</h1>
      <div class="ph-sub">Votre garage, votre compte et l’application</div>
    </div>
  </div>

  <div class="settings-grid">
    <div class="col" style="gap:18px">
      <form class="card settings-card" id="settings-form">
        <h3>${icon('building', 18)} Mon garage</h3>
        <div class="field">
          <label for="set-name">Nom de l’activité</label>
          <input class="input" id="set-name" name="name" value="${esc(S.tenant.name)}" required maxlength="60" />
        </div>
        <div class="field">
          <label for="set-currency">Devise par défaut</label>
          <select class="select" id="set-currency" name="default_currency">
            <option value="USD" ${S.tenant.default_currency === 'USD' ? 'selected' : ''}>USD — dollar américain ($)</option>
            <option value="FC" ${S.tenant.default_currency === 'FC' ? 'selected' : ''}>FC — franc congolais</option>
          </select>
          <span class="hint">Les deux devises restent disponibles pour les dépôts.</span>
        </div>
        <div>
          <button class="btn btn-primary" type="submit">${icon('check', 16)} Enregistrer</button>
        </div>
      </form>

      <section class="card settings-card">
        <h3>${icon('shield', 18)} Compte &amp; application</h3>

        <div>
          <div class="settings-row" style="padding-top:0">
            <div>
              <div class="sr-title">Compte propriétaire</div>
              <div class="sr-sub">${esc(S.user.email || '')}</div>
            </div>
            <span class="badge green">Connecté</span>
          </div>

          <div class="settings-row">
            <div>
              <div class="sr-title">Installer sur cet appareil</div>
              <div class="sr-sub">Accès rapide depuis l’écran d’accueil</div>
            </div>
            <button class="btn btn-soft btn-sm" data-act="install">${icon('download', 15)} Installer</button>
          </div>
        </div>

        <div>
          <button class="btn btn-danger btn-block" data-act="signout">
            ${icon('logout', 16)} Se déconnecter
          </button>
        </div>
      </section>
    </div>

    <div class="col" style="gap:18px">
    <section class="card settings-card">
      <h3>${icon('info', 18)} Comment ça marche</h3>
      <p class="small muted" style="line-height:1.65">
        Chaque dépositaire possède une adresse email et un code à 4–6 chiffres.
        Il ouvre la page de connexion dépositaire, saisit son email et son code, puis accède à son espace
        pour enregistrer ses dépôts et ses sorties. Vous voyez tout arriver ici en direct, en FC comme en USD.
      </p>
      <hr class="divider" />
      <div class="col" style="gap:12px">
        <div class="row" style="align-items:flex-start">
          <span class="action-ico blue">${icon('userPlus', 17)}</span>
          <div><div class="action-title">1. Créez un dépositaire</div><div class="action-sub">Nom, téléphone, code d’accès.</div></div>
        </div>
        <div class="row" style="align-items:flex-start">
          <span class="action-ico gold">${icon('share', 17)}</span>
          <div><div class="action-title">2. Partagez ses identifiants</div><div class="action-sub">Lien + email + code, par WhatsApp ou SMS.</div></div>
        </div>
        <div class="row" style="align-items:flex-start">
          <span class="action-ico green">${icon('trend', 17)}</span>
          <div><div class="action-title">3. Suivez la caisse</div><div class="action-sub">Totaux, historique, export CSV.</div></div>
        </div>
      </div>
      <hr class="divider" />
      <p class="tiny muted" style="line-height:1.6">
        Kongo Nova Trans · version 1.0 · Vos données restent isolées par garage.
      </p>
    </section>

    <section class="card settings-card">
      <div class="row" style="justify-content:space-between;align-items:center;gap:10px">
        <h3 style="margin:0">${icon('shield', 18)} Journal d’activité</h3>
        <button class="icon-btn" data-act="audit-refresh" title="Actualiser" aria-label="Actualiser le journal">
          ${icon('refresh', 16)}
        </button>
      </div>
      <div id="audit-list" class="audit-list">
        ${skeletonList(3)}
      </div>
      <p class="tiny muted" style="line-height:1.6">
        Dépôts, sorties, connexions et modifications de votre garage. Aucun code d’accès n’y figure.
      </p>
    </section>
    </div>
  </div>`;
}

/* --------------------------------------------------------------------------
   Journal d'audit
   -------------------------------------------------------------------------- */

const AUDIT_META = {
  'tenant:insert': ['Garage créé', 'building', 'gold'],
  'tenant:update': ['Garage modifié', 'building', 'gold'],
  'tenant:delete': ['Garage supprimé', 'building', 'red'],
  'depositor:insert': ['Dépositaire créé', 'userPlus', 'blue'],
  'depositor:update': ['Dépositaire modifié', 'user', 'blue'],
  'depositor:delete': ['Dépositaire supprimé', 'trash', 'red'],
  'vehicle:insert': ['Véhicule ajouté', 'car', 'blue'],
  'vehicle:update': ['Véhicule modifié', 'car', 'blue'],
  'vehicle:delete': ['Véhicule supprimé', 'trash', 'red'],
  'deposit:insert': ['Dépôt enregistré', 'arrowDown', 'green'],
  'withdrawal:insert': ['Sortie enregistrée', 'arrowUpRight', 'red'],
  'session:login': ['Connexion dépositaire', 'key', 'blue'],
  'session:logout': ['Déconnexion dépositaire', 'logout', 'gold']
};

const AUDIT_ACTORS = { owner: 'Patron', admin: 'Superadmin', depositor: 'Dépositaire', system: 'Système' };

function auditRowHtml(entry) {
  const [label, ico, tone] = AUDIT_META[`${entry.entity}:${entry.action}`] || ['Activité', 'info', 'gold'];
  const actor = AUDIT_ACTORS[entry.actor] || 'Système';
  const summary = entry.summary ? esc(entry.summary) : '';
  return `
    <div class="audit-row">
      <span class="audit-ico ${tone}">${icon(ico, 15)}</span>
      <div class="audit-main">
        <div class="audit-title">${label}</div>
        <div class="audit-sub">${summary ? `${summary} · ` : ''}${esc(fmtDateTime(entry.created_at))}</div>
      </div>
      <span class="audit-tag">${actor}</span>
    </div>`;
}

async function loadAudit() {
  if (!rootEl) return;
  const box = rootEl.querySelector('#audit-list');
  if (!box) return;
  const refreshBtn = rootEl.querySelector('[data-act="audit-refresh"]');
  box.innerHTML = skeletonList(3);
  if (refreshBtn) refreshBtn.disabled = true;

  try {
    const { data, error } = await db().rpc('tenant_audit_log', {
      p_tenant: S.tenant.id,
      p_limit: 30
    });
    if (error) throw error;
    const rows = Array.isArray(data) ? data : [];
    box.innerHTML = rows.length
      ? rows.map(auditRowHtml).join('')
      : '<div class="hint">Aucune activité enregistrée pour le moment.</div>';
  } catch {
    box.innerHTML = '<div class="hint">Journal indisponible pour le moment.</div>';
  } finally {
    if (refreshBtn) refreshBtn.disabled = false;
  }
}

/* --------------------------------------------------------------------------
   Actions
   -------------------------------------------------------------------------- */

async function onAppClick(event) {
  const btn = event.target.closest('[data-act]');
  if (!btn) return;

  const act = btn.dataset.act;
  const id = btn.dataset.id;

  try {
    switch (act) {
      case 'deposit-new':
        openDepositModal();
        break;
      case 'withdrawal-new':
        openWithdrawalModal();
        break;
      case 'depositor-new':
        openDepositorModal();
        break;
      case 'depositor-edit': {
        const dep = findDepositor(id);
        if (dep) openDepositorModal(dep);
        break;
      }
      case 'depositor-share': {
        const dep = findDepositor(id);
        if (dep) openShareModal(dep);
        break;
      }
      case 'depositor-copy-link': {
        const dep = findDepositor(id);
        if (dep) {
          const ok = await copyText(depositorLoginUrl());
          toast(ok ? 'Lien copié.' : 'Copie impossible.', ok ? 'ok' : 'err');
        }
        break;
      }
      case 'depositor-regen':
        await regenerateCode(findDepositor(id));
        break;
      case 'depositor-toggle':
        await toggleDepositor(findDepositor(id));
        break;
      case 'depositor-delete':
        await removeDepositor(findDepositor(id));
        break;
      case 'vehicle-new':
        openVehicleModal();
        break;
      case 'vehicle-edit':
        openVehicleModal(findVehicle(id));
        break;
      case 'vehicle-delete':
        await removeVehicle(findVehicle(id));
        break;
      case 'history-export':
        exportHistory();
        break;
      case 'signout':
        await signout();
        break;
      case 'install':
        await installApp();
        break;
      case 'audit-refresh':
        await loadAudit();
        break;
      default:
        break;
    }
  } catch (error) {
    console.error(error);
    toast(mapSupabaseError(error, 'Action impossible.'), 'err');
  }
}

async function onAppSubmit(event) {
  if (event.target.id !== 'settings-form') return;
  event.preventDefault();

  const form = event.target;
  const name = String(new FormData(form).get('name') || '').trim();
  const currency = String(new FormData(form).get('default_currency') || 'USD');
  if (!name) {
    toast('Le nom du garage est obligatoire.', 'err');
    return;
  }

  const submit = form.querySelector('button[type="submit"]');
  const restore = setBusy(submit, 'Enregistrement…');
  try {
    const { error } = await db()
      .from('tenants')
      .update({ name, default_currency: currency })
      .eq('id', S.tenant.id);
    if (error) throw error;
    S.tenant.name = name;
    S.tenant.default_currency = currency;
    toast('Réglages enregistrés.');
    paint();
  } catch (error) {
    console.error(error);
    toast(mapSupabaseError(error, 'Enregistrement impossible.'), 'err');
    restore();
  }
}

function onAppInput(event) {
  if (event.target.id === 'tx-search') {
    historyFilter.q = event.target.value;
    paintHistory();
  }
}

function onAppChange(event) {
  if (event.target.id === 'tx-currency') {
    historyFilter.currency = event.target.value;
    paintHistory();
  }
  if (event.target.id === 'tx-period') {
    historyFilter.period = event.target.value;
    paintHistory();
  }
  if (event.target.id === 'tx-kind') {
    historyFilter.kind = event.target.value;
    paintHistory();
  }
}

/* --------------------------------------------------------------------------
   Modal : nouveau dépôt (côté patron)
   -------------------------------------------------------------------------- */

function openDepositModal() {
  const defaultCurrency = CURRENCIES.includes(S.tenant.default_currency)
    ? S.tenant.default_currency
    : 'USD';
  let currency = defaultCurrency;

  const depOptions = S.depositors
    .filter((d) => d.active)
    .map((d) => `<option value="${d.id}">${esc(d.name)}</option>`)
    .join('');

  const vehOptions = S.vehicles
    .map((v) => `<option value="${v.id}">${esc(v.plate)}${v.model ? ` · ${esc(v.model)}` : ''}</option>`)
    .join('');

  const modal = openModal({
    title: 'Nouveau dépôt',
    subtitle: 'Encaissement manuel',
    body: `
      <form id="dep-form" class="form-grid" novalidate>
        <div class="field">
          <label for="dep-amount">Montant</label>
          <div class="amount-input">
            <span class="cur" id="dep-symbol">${currency === 'FC' ? 'FC' : '$'}</span>
            <input id="dep-amount" inputmode="decimal" placeholder="0" autocomplete="off" autofocus required />
          </div>
          <div class="amount-preview" id="dep-preview"></div>
        </div>

        <div class="field">
          <span class="label">Devise</span>
          <div class="segmented block" id="dep-cur">
            ${CURRENCIES.map((c) => `<button type="button" data-cur="${c}" class="${c === currency ? 'active' : ''}">${c}</button>`).join('')}
          </div>
        </div>

        <div class="field">
          <label for="dep-depositor">Dépositaire</label>
          <select class="select" id="dep-depositor">
            <option value="">Caisse directe (sans dépositaire)</option>
            ${depOptions}
          </select>
        </div>

        <div class="field">
          <label for="dep-vehicle">Véhicule (facultatif)</label>
          <select class="select" id="dep-vehicle">
            <option value="">Aucun véhicule</option>
            ${vehOptions}
          </select>
        </div>

        <div class="field">
          <label for="dep-note">Note (facultatif)</label>
          <input class="input" id="dep-note" maxlength="140" placeholder="Ex : acompte location, loyer…" />
        </div>

        <div class="error-text hidden" id="dep-error"></div>

        <button class="btn btn-primary btn-lg btn-block" type="submit">Enregistrer le dépôt</button>
      </form>`
  });

  const el = modal.el;
  const form = el.querySelector('#dep-form');
  const amountInput = el.querySelector('#dep-amount');
  const preview = el.querySelector('#dep-preview');
  const symbol = el.querySelector('#dep-symbol');
  const seg = el.querySelector('#dep-cur');
  const errorBox = el.querySelector('#dep-error');
  const submit = form.querySelector('button[type="submit"]');

  const depSelect = el.querySelector('#dep-depositor');
  const vehSelect = el.querySelector('#dep-vehicle');
  depSelect.addEventListener('change', () => {
    const dep = findDepositor(depSelect.value);
    if (dep && dep.vehicle_id) vehSelect.value = dep.vehicle_id;
  });

  function updatePreview() {
    const value = parseAmount(amountInput.value);
    preview.textContent = Number.isFinite(value) && value > 0
      ? `= ${money(value, currency)}`
      : '';
  }

  amountInput.addEventListener('input', updatePreview);

  seg.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-cur]');
    if (!btn) return;
    currency = btn.dataset.cur;
    seg.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b === btn));
    symbol.textContent = currency === 'FC' ? 'FC' : '$';
    updatePreview();
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    errorBox.classList.add('hidden');

    const amount = parseAmount(amountInput.value);
    if (!Number.isFinite(amount) || amount <= 0) {
      errorBox.textContent = 'Saisissez un montant supérieur à 0.';
      errorBox.classList.remove('hidden');
      return;
    }

    const restore = setBusy(submit, 'Enregistrement…');

    try {
      const { error } = await db().from('deposits').insert({
        tenant_id: S.tenant.id,
        depositor_id: el.querySelector('#dep-depositor').value || null,
        vehicle_id: el.querySelector('#dep-vehicle').value || null,
        amount: Math.round(amount * 100) / 100,
        currency,
        note: el.querySelector('#dep-note').value.trim() || null
      });
      if (error) throw error;

      modal.close();
      toast(`Dépôt de ${money(amount, currency)} enregistré.`);
      await refreshAll();
    } catch (error) {
      errorBox.textContent = mapSupabaseError(error, 'Enregistrement impossible.');
      errorBox.classList.remove('hidden');
      restore();
    }
  });
}

/* --------------------------------------------------------------------------
   Modal : nouvelle sortie (côté patron)
   -------------------------------------------------------------------------- */

function openWithdrawalModal() {
  const defaultCurrency = CURRENCIES.includes(S.tenant.default_currency)
    ? S.tenant.default_currency
    : 'USD';
  let currency = defaultCurrency;

  const depOptions = S.depositors
    .filter((d) => d.active)
    .map((d) => `<option value="${d.id}">${esc(d.name)}</option>`)
    .join('');

  const vehOptions = S.vehicles
    .map((v) => `<option value="${v.id}">${esc(v.plate)}${v.model ? ` · ${esc(v.model)}` : ''}</option>`)
    .join('');

  const modal = openModal({
    title: 'Nouvelle sortie',
    subtitle: 'Dépense, carburant, réparation…',
    body: `
      <form id="out-form" class="form-grid" novalidate>
        <div class="field">
          <label for="out-amount">Montant</label>
          <div class="amount-input">
            <span class="cur" id="out-symbol">${currency === 'FC' ? 'FC' : '$'}</span>
            <input id="out-amount" inputmode="decimal" placeholder="0" autocomplete="off" autofocus required />
          </div>
          <div class="amount-preview" id="out-preview"></div>
        </div>

        <div class="field">
          <span class="label">Devise</span>
          <div class="segmented block" id="out-cur">
            ${CURRENCIES.map((c) => `<button type="button" data-cur="${c}" class="${c === currency ? 'active' : ''}">${c}</button>`).join('')}
          </div>
        </div>

        <div class="field">
          <label for="out-description">Description <span class="muted">(obligatoire)</span></label>
          <input class="input" id="out-description" maxlength="140" required
                 placeholder="Ex : carburant, réparation moteur, salaire…" />
        </div>

        <div class="field">
          <label for="out-depositor">Dépositaire (facultatif)</label>
          <select class="select" id="out-depositor">
            <option value="">Caisse directe (sans dépositaire)</option>
            ${depOptions}
          </select>
        </div>

        <div class="field">
          <label for="out-vehicle">Véhicule (facultatif)</label>
          <select class="select" id="out-vehicle">
            <option value="">Aucun véhicule</option>
            ${vehOptions}
          </select>
        </div>

        <div class="error-text hidden" id="out-error"></div>

        <button class="btn btn-primary btn-lg btn-block" type="submit">Enregistrer la sortie</button>
      </form>`
  });

  const el = modal.el;
  const form = el.querySelector('#out-form');
  const amountInput = el.querySelector('#out-amount');
  const preview = el.querySelector('#out-preview');
  const symbol = el.querySelector('#out-symbol');
  const seg = el.querySelector('#out-cur');
  const errorBox = el.querySelector('#out-error');
  const submit = form.querySelector('button[type="submit"]');

  const outDepSelect = el.querySelector('#out-depositor');
  const outVehSelect = el.querySelector('#out-vehicle');
  outDepSelect.addEventListener('change', () => {
    const dep = findDepositor(outDepSelect.value);
    if (dep && dep.vehicle_id) outVehSelect.value = dep.vehicle_id;
  });

  function updatePreview() {
    const value = parseAmount(amountInput.value);
    preview.textContent = Number.isFinite(value) && value > 0
      ? `= − ${money(value, currency)}`
      : '';
  }

  amountInput.addEventListener('input', updatePreview);

  seg.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-cur]');
    if (!btn) return;
    currency = btn.dataset.cur;
    seg.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b === btn));
    symbol.textContent = currency === 'FC' ? 'FC' : '$';
    updatePreview();
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    errorBox.classList.add('hidden');

    const amount = parseAmount(amountInput.value);
    if (!Number.isFinite(amount) || amount <= 0) {
      errorBox.textContent = 'Saisissez un montant supérieur à 0.';
      errorBox.classList.remove('hidden');
      return;
    }

    const description = el.querySelector('#out-description').value.trim();
    if (!description) {
      errorBox.textContent = 'La description de la sortie est obligatoire.';
      errorBox.classList.remove('hidden');
      return;
    }

    const restore = setBusy(submit, 'Enregistrement…');

    try {
      const { error } = await db().from('withdrawals').insert({
        tenant_id: S.tenant.id,
        depositor_id: el.querySelector('#out-depositor').value || null,
        vehicle_id: el.querySelector('#out-vehicle').value || null,
        amount: Math.round(amount * 100) / 100,
        currency,
        description
      });
      if (error) throw error;

      modal.close();
      toast(`Sortie de ${money(amount, currency)} enregistrée.`);
      await refreshAll();
    } catch (error) {
      errorBox.textContent = mapSupabaseError(error, 'Enregistrement impossible.');
      errorBox.classList.remove('hidden');
      restore();
    }
  });
}

/* --------------------------------------------------------------------------
   Modal : créer / modifier un dépositaire
   -------------------------------------------------------------------------- */

function openDepositorModal(dep = null) {
  const editing = Boolean(dep);
  const suggestedCode = randomCode(5);

  // Une voiture ne peut être attribuée qu'à un seul dépositaire.
  const availableVehicles = S.vehicles.filter((v) => {
    const owner = S.depositors.find((d) => d.vehicle_id === v.id);
    return !owner || (editing && owner.id === dep.id);
  });
  const currentVehicle = editing && dep.vehicle_id ? dep.vehicle_id : '';
  const vehicleOptions = availableVehicles
    .map((v) => `<option value="${v.id}" ${v.id === currentVehicle ? 'selected' : ''}>${esc(v.plate)}${v.model ? ` · ${esc(v.model)}` : ''}</option>`)
    .join('');

  const modal = openModal({
    title: editing ? 'Modifier le dépositaire' : 'Nouveau dépositaire',
    subtitle: editing ? dep.name : 'Il recevra une adresse email et un code',
    body: `
      <form id="depositor-form" class="form-grid" novalidate>
        <div class="field">
          <label for="nd-name">Nom complet</label>
          <input class="input" id="nd-name" name="name" maxlength="60" required
                 placeholder="Ex : Jean Kabasele" value="${editing ? esc(dep.name) : ''}" autofocus />
        </div>

        <div class="field">
          <label for="nd-phone">Téléphone (facultatif)</label>
          <input class="input" id="nd-phone" name="phone" inputmode="tel" maxlength="30"
                 placeholder="+243 81 000 0000" value="${editing && dep.phone ? esc(dep.phone) : ''}" />
        </div>

        <div class="field">
          <label for="nd-email">Adresse email</label>
          <input class="input" id="nd-email" name="email" type="email" inputmode="email"
                 autocomplete="off" spellcheck="false" maxlength="120" ${editing ? '' : 'required'}
                 placeholder="depositaire@exemple.com"
                 value="${editing && dep.email ? esc(dep.email) : ''}" />
          <span class="hint">Utilisée avec le code pour se connecter à son espace.</span>
        </div>

        <div class="field">
          <label for="nd-vehicle">Véhicule attribué (facultatif)</label>
          <select class="select" id="nd-vehicle" ${availableVehicles.length ? '' : 'disabled'}>
            <option value="">${S.vehicles.length ? 'Aucun véhicule' : 'Aucun véhicule enregistré'}</option>
            ${vehicleOptions}
          </select>
          <span class="hint">Chaque véhicule ne peut être attribué qu’à un seul dépositaire.</span>
        </div>

        <div class="field">
          <label for="nd-code">Code d’accès (4 à 6 chiffres)</label>
          <div class="row">
            <input class="input" id="nd-code" name="code" inputmode="numeric" pattern="[0-9]{4,6}"
                   maxlength="6" ${editing ? '' : 'required'} value="${editing ? '' : suggestedCode}"
                   placeholder="${editing ? 'Laisser vide = conserver' : ''}"
                   style="letter-spacing:.25em;font-weight:700;font-family:ui-monospace,Consolas,monospace" />
            <button class="icon-btn" type="button" id="nd-roll" title="Proposer un autre code" aria-label="Proposer un autre code">
              ${icon('refresh', 17)}
            </button>
          </div>
          <span class="hint">${editing
            ? 'Laissez vide pour conserver le code actuel. Un nouveau code déconnecte les appareils du dépositaire.'
            : 'Le dépositaire saisit ce code avec son adresse email sur la page de connexion. Il ne sera plus réaffichable ensuite.'}</span>
        </div>

        <div class="error-text hidden" id="nd-error"></div>

        <button class="btn btn-primary btn-lg btn-block" type="submit">
          ${editing ? 'Enregistrer les modifications' : 'Créer le dépositaire'}
        </button>
      </form>`
  });

  const el = modal.el;
  const form = el.querySelector('#depositor-form');
  const nameInput = el.querySelector('#nd-name');
  const codeInput = el.querySelector('#nd-code');
  const errorBox = el.querySelector('#nd-error');
  const submit = form.querySelector('button[type="submit"]');

  el.querySelector('#nd-roll').addEventListener('click', () => {
    codeInput.value = randomCode(5);
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    errorBox.classList.add('hidden');

    const name = nameInput.value.trim();
    const phone = el.querySelector('#nd-phone').value.trim();
    const email = el.querySelector('#nd-email').value.trim();
    const code = codeInput.value.trim();
    const vehicleSelect = el.querySelector('#nd-vehicle');
    const vehicleId = vehicleSelect ? vehicleSelect.value || null : null;

    if (!name) {
      errorBox.textContent = 'Le nom est obligatoire.';
      errorBox.classList.remove('hidden');
      return;
    }
    if (!editing && !email) {
      errorBox.textContent = 'L’adresse email est obligatoire.';
      errorBox.classList.remove('hidden');
      return;
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errorBox.textContent = 'Adresse email invalide.';
      errorBox.classList.remove('hidden');
      return;
    }
    if (!editing && !code) {
      errorBox.textContent = 'Choisissez un code de 4 à 6 chiffres.';
      errorBox.classList.remove('hidden');
      return;
    }
    if (code && !/^[0-9]{4,6}$/.test(code)) {
      errorBox.textContent = 'Le code doit contenir 4 à 6 chiffres.';
      errorBox.classList.remove('hidden');
      return;
    }

    const restore = setBusy(submit, 'Enregistrement…');

    try {
      if (editing) {
        const { error } = await db().rpc('update_depositor', {
          p_depositor: dep.id,
          p_name: name,
          p_phone: phone || null,
          p_email: email || null,
          p_code: code || null,
          p_active: dep.active,
          p_vehicle: vehicleId
        });
        if (error) throw error;
        modal.close();
        toast('Dépositaire mis à jour.');
        await refreshAll();
      } else {
        const { data, error } = await db().rpc('create_depositor', {
          p_tenant: S.tenant.id,
          p_name: name,
          p_phone: phone || null,
          p_email: email,
          p_code: code,
          p_vehicle: vehicleId
        });
        if (error) throw error;

        modal.close();
        toast('Dépositaire créé.');
        await refreshAll();
        if (data) openShareModal(data);
      }
    } catch (error) {
      errorBox.textContent = mapSupabaseError(error, 'Enregistrement impossible.');
      errorBox.classList.remove('hidden');
      restore();
    }
  });
}

/* --------------------------------------------------------------------------
   Modal : partage du lien
   -------------------------------------------------------------------------- */

function openShareModal(dep) {
  const url = depositorLoginUrl();
  const email = String(dep.email || '');
  const code = /^[0-9]{4,6}$/.test(String(dep.access_code || '')) ? String(dep.access_code) : '';
  const message = `Bonjour ${dep.name}, voici vos identifiants Kongo Nova Trans.\nEmail : ${email}${code ? `\nCode d’accès : ${code}` : ''}\nOuvrez le lien pour accéder à votre espace.`;

  openModal({
    title: 'Identifiants du dépositaire',
    subtitle: dep.name,
    body: `
      <div class="share-box">
        <div>
          <div class="label" style="margin-bottom:6px">Lien de connexion</div>
          <div class="share-link" id="share-url">${esc(url)}</div>
        </div>
        <div>
          <div class="label" style="margin-bottom:6px">Adresse email</div>
          <div class="share-link" id="share-email">${esc(email)}</div>
        </div>
        ${code ? `<div class="share-code">
          <span class="label">Code d’accès</span>
          <span class="big-code">${esc(code)}</span>
        </div>` : ''}
        <div class="copy-row">
          <button class="btn btn-ghost btn-sm" data-copy="link">${icon('copy', 15)} Copier le lien</button>
          <button class="btn btn-ghost btn-sm" data-copy="email">${icon('copy', 15)} Copier l’email</button>
          ${code ? `<button class="btn btn-ghost btn-sm" data-copy="code">${icon('key', 15)} Copier le code</button>` : ''}
        </div>
      </div>
      <button class="btn btn-accent btn-block" data-share>
        ${icon('share', 16)} Envoyer sur WhatsApp
      </button>
      <p class="hint">
        ${code
          ? 'Le dépositaire ouvre le lien de connexion, saisit son email et son code, puis accède à son espace. Vous voyez ses mouvements arriver ici en direct.'
          : 'Le code a été communiqué à la création et n’est plus affichable. Utilisez « Nouveau code » sur sa carte pour en générer un autre.'}
      </p>`,
    onMount: (el) => {
      const codeBtn = el.querySelector('[data-copy="code"]');
      if (codeBtn) {
        codeBtn.addEventListener('click', async () => {
          const ok = await copyText(code);
          toast(ok ? 'Code copié.' : 'Copie impossible.', ok ? 'ok' : 'err');
        });
      }
      el.querySelector('[data-copy="email"]').addEventListener('click', async () => {
        const ok = await copyText(email);
        toast(ok ? 'Email copié.' : 'Copie impossible.', ok ? 'ok' : 'err');
      });
      el.querySelector('[data-copy="link"]').addEventListener('click', async () => {
        const ok = await copyText(url);
        toast(ok ? 'Lien copié.' : 'Copie impossible.', ok ? 'ok' : 'err');
      });
      el.querySelector('[data-share]').addEventListener('click', () => {
        shareLink(url, message);
      });
    }
  });
}

/* --------------------------------------------------------------------------
   Modal : véhicule
   -------------------------------------------------------------------------- */

function openVehicleModal(vehicle = null) {
  const editing = Boolean(vehicle);

  const modal = openModal({
    title: editing ? 'Modifier le véhicule' : 'Nouveau véhicule',
    subtitle: editing ? vehicle.plate : 'Ajoutez une voiture à votre parc',
    body: `
      <form id="vehicle-form" class="form-grid" novalidate>
        <div class="field">
          <label for="veh-plate">Plaque d’immatriculation</label>
          <input class="input" id="veh-plate" maxlength="20" required
                 placeholder="Ex : 1234 AB 01" value="${editing ? esc(vehicle.plate) : ''}"
                 style="text-transform:uppercase;font-weight:700;letter-spacing:.06em" autofocus />
        </div>
        <div class="field">
          <label for="veh-model">Modèle / description</label>
          <input class="input" id="veh-model" maxlength="60"
                 placeholder="Ex : Toyota RAV4" value="${editing && vehicle.model ? esc(vehicle.model) : ''}" />
        </div>
        <div class="form-grid two">
          <div class="field">
            <label for="veh-status">Statut</label>
            <select class="select" id="veh-status">
              <option value="available" ${editing && vehicle.status === 'available' ? 'selected' : ''}>Disponible</option>
              <option value="rented" ${editing && vehicle.status === 'rented' ? 'selected' : ''}>En location</option>
              <option value="maintenance" ${editing && vehicle.status === 'maintenance' ? 'selected' : ''}>Maintenance</option>
            </select>
          </div>
          <div class="field">
            <label for="veh-rate">Tarif / jour (${esc(S.tenant.default_currency)})</label>
            <input class="input num" id="veh-rate" inputmode="decimal" placeholder="0"
                   value="${editing && num(vehicle.daily_rate) > 0 ? num(vehicle.daily_rate) : ''}" />
          </div>
        </div>

        <div class="error-text hidden" id="veh-error"></div>
        <button class="btn btn-primary btn-lg btn-block" type="submit">
          ${editing ? 'Enregistrer' : 'Ajouter le véhicule'}
        </button>
      </form>`
  });

  const el = modal.el;
  const form = el.querySelector('#vehicle-form');
  const errorBox = el.querySelector('#veh-error');
  const submit = form.querySelector('button[type="submit"]');

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    errorBox.classList.add('hidden');

    const plate = el.querySelector('#veh-plate').value.trim().toUpperCase();
    if (!plate) {
      errorBox.textContent = 'La plaque est obligatoire.';
      errorBox.classList.remove('hidden');
      return;
    }

    const payload = {
      plate,
      model: el.querySelector('#veh-model').value.trim() || null,
      status: el.querySelector('#veh-status').value,
      daily_rate: Number(parseAmount(el.querySelector('#veh-rate').value) || 0)
    };

    const restore = setBusy(submit, 'Enregistrement…');

    try {
      if (editing) {
        const { error } = await db().from('vehicles').update(payload).eq('id', vehicle.id);
        if (error) throw error;
        toast('Véhicule mis à jour.');
      } else {
        const { error } = await db().from('vehicles').insert({ ...payload, tenant_id: S.tenant.id });
        if (error) throw error;
        toast('Véhicule ajouté.');
      }
      modal.close();
      await refreshAll();
    } catch (error) {
      errorBox.textContent = mapSupabaseError(error, 'Enregistrement impossible.');
      errorBox.classList.remove('hidden');
      restore();
    }
  });
}

/* --------------------------------------------------------------------------
   Actions dépositaires / véhicules
   -------------------------------------------------------------------------- */

async function regenerateCode(dep) {
  if (!dep) return;
  const ok = await confirmDialog({
    title: 'Générer un nouveau code ?',
    message: `L’ancien code de ${dep.name} ne fonctionnera plus et ses sessions seront déconnectées. L’adresse email reste la même.`,
    confirmLabel: 'Générer un code'
  });
  if (!ok) return;

  const code = randomCode(5);
  const { data, error } = await db().rpc('update_depositor', {
    p_depositor: dep.id,
    p_name: dep.name,
    p_phone: dep.phone || null,
    p_code: code,
    p_active: dep.active,
    p_vehicle: dep.vehicle_id || null
  });
  if (error) throw error;

  await refreshAll();
  if (data) openShareModal(data);
  toast('Nouveau code généré.');
}

async function toggleDepositor(dep) {
  if (!dep) return;

  if (dep.active) {
    const ok = await confirmDialog({
      title: 'Désactiver ce dépositaire ?',
      message: `${dep.name} ne pourra plus se connecter ni enregistrer de dépôt. Vous pourrez le réactiver à tout moment.`,
      confirmLabel: 'Désactiver',
      danger: true
    });
    if (!ok) return;
  }

  const { error } = await db().rpc('update_depositor', {
    p_depositor: dep.id,
    p_name: dep.name,
    p_phone: dep.phone || null,
    p_code: null,
    p_active: !dep.active,
    p_vehicle: dep.vehicle_id || null
  });
  if (error) throw error;

  toast(dep.active ? 'Dépositaire désactivé.' : 'Dépositaire réactivé.');
  await refreshAll();
}

async function removeDepositor(dep) {
  if (!dep) return;
  const ok = await confirmDialog({
    title: 'Supprimer ce dépositaire ?',
    message: `${dep.name} sera supprimé et son lien ne fonctionnera plus. Ses dépôts restent dans votre historique (rattachés à la caisse).`,
    confirmLabel: 'Supprimer',
    danger: true
  });
  if (!ok) return;

  const { error } = await db().rpc('delete_depositor', { p_depositor: dep.id });
  if (error) throw error;
  toast('Dépositaire supprimé.');
  await refreshAll();
}

async function removeVehicle(vehicle) {
  if (!vehicle) return;
  const ok = await confirmDialog({
    title: 'Supprimer ce véhicule ?',
    message: `${vehicle.plate} sera retiré de votre parc. Les dépôts déjà liés restent dans l’historique.`,
    confirmLabel: 'Supprimer',
    danger: true
  });
  if (!ok) return;

  const { error } = await db().from('vehicles').delete().eq('id', vehicle.id);
  if (error) throw error;
  toast('Véhicule supprimé.');
  await refreshAll();
}

/* --------------------------------------------------------------------------
   Application / session
   -------------------------------------------------------------------------- */

async function installApp() {
  const prompt = window.__acInstallPrompt;
  if (prompt) {
    prompt.prompt();
    try {
      const choice = await prompt.userChoice;
      if (choice && choice.outcome === 'accepted') toast('Application installée.');
    } catch { /* noop */ }
    window.__acInstallPrompt = null;
    return;
  }
  toast('Ouvrez le menu du navigateur puis « Installer l’application » / « Ajouter à l’écran d’accueil ».', 'info');
}

async function signout() {
  try {
    if (channel) {
      db().removeChannel(channel);
      channel = null;
      channelTenant = null;
    }
  } catch { /* noop */ }

  await safeSignOut();

  S = {
    session: null, user: null, tenant: null, route: 'dashboard',
    depositors: [], vehicles: [], deposits: [], stats: null
  };
  historyFilter = { q: '', currency: 'all', period: 'all', kind: 'all' };
  rootEl = null;
  if (location.hash === '#/depositaire') {
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else {
    location.hash = '#/depositaire';
  }
}
