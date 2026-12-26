/* Kongo Nova Trans — espace dépositaire (accès par lien + code) */

import { db } from './db.js';
import {
  icon, brandMark, esc, money, moneyHtml, fmtNumber, fmtDateTime, timeAgo,
  toast, confirmDialog, parseAmount, mapSupabaseError, loadingScreen, setBusy
} from './ui.js';

const CURRENCIES = ['USD', 'FC'];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function sessionKey(token) {
  return `kongo-nova-trans.dep.${token}`;
}

function isSessionError(error) {
  const msg = String((error && error.message) || error || '');
  return /Session expir|désactiv|Lien invalide|Compte déconnect/i.test(msg);
}

/* --------------------------------------------------------------------------
   Entrée
   -------------------------------------------------------------------------- */

export async function renderDepositorApp(app, token) {
  if (!UUID_RE.test(String(token || ''))) {
    renderInvalidLink(app);
    return;
  }

  const key = sessionKey(token);
  let session = null;
  try { session = localStorage.getItem(key); } catch { session = null; }

  if (session) {
    app.innerHTML = loadingScreen('Chargement de votre caisse…');
    try {
      const home = await fetchHome(session);
      renderHome(app, token, session, home);
      return;
    } catch (error) {
      if (isSessionError(error)) {
        localStorage.removeItem(key);
        renderCode(app, token, 'Votre session a expiré. Saisissez à nouveau votre code.');
      } else {
        renderLoadError(app, token, session, error);
      }
      return;
    }
  }

  renderCode(app, token);
}

async function fetchHome(session) {
  const { data, error } = await db().rpc('depositor_home', { p_session: session });
  if (error) throw error;
  if (!data) throw new Error('Session expirée.');
  return data;
}

/* Ferme la session côté serveur sans jamais bloquer la déconnexion si le
   réseau ne répond pas (la session locale est supprimée de toute façon). */
async function endDepositorSession(rpcName, session) {
  try {
    await Promise.race([
      db().rpc(rpcName, { p_session: session }),
      new Promise((resolve) => setTimeout(resolve, 2000))
    ]);
  } catch { /* noop */ }
}

/* --------------------------------------------------------------------------
   Écran : lien invalide
   -------------------------------------------------------------------------- */

function renderInvalidLink(app) {
  app.innerHTML = `
  <div class="code-screen">
    <div class="code-card">
      <div class="brand" style="margin-bottom:22px">
        ${brandMark(42)}
        <div class="brand-name">Kongo Nova Trans<small>Espace dépositaire</small></div>
      </div>
      <div class="empty" style="padding:10px 0">
        <div class="empty-ico">${icon('alert', 24)}</div>
        <h3>Lien invalide</h3>
        <p class="small" style="margin-top:4px">
          Ce lien n’est pas reconnu. Demandez un nouveau lien à la personne qui gère votre caisse.
        </p>
      </div>
    </div>
  </div>`;
}

/* --------------------------------------------------------------------------
   Écran : erreur de chargement
   -------------------------------------------------------------------------- */

function renderLoadError(app, token, session, error) {
  app.innerHTML = `
  <div class="code-screen">
    <div class="code-card">
      <div class="brand" style="margin-bottom:22px">
        ${brandMark(42)}
        <div class="brand-name">Kongo Nova Trans<small>Espace dépositaire</small></div>
      </div>
      <h1 style="font-size:20px">Connexion impossible</h1>
      <p class="muted small" style="margin:6px 0 14px;line-height:1.6">
        Vérifiez votre connexion Internet, puis réessayez.
      </p>
      <div class="error-text" style="margin-bottom:14px;word-break:break-word">
        ${esc(mapSupabaseError(error, 'Erreur réseau.'))}
      </div>
      <div class="col" style="gap:9px">
        <button class="btn btn-primary btn-block" id="dep-retry">${icon('refresh', 17)} Réessayer</button>
        <button class="btn btn-soft btn-block" id="dep-reset">Saisir mon code</button>
      </div>
    </div>
  </div>`;

  app.querySelector('#dep-retry').addEventListener('click', () => {
    renderDepositorApp(app, token);
  });
  app.querySelector('#dep-reset').addEventListener('click', () => {
    if (session) localStorage.removeItem(sessionKey(token));
    renderCode(app, token);
  });
}

/* --------------------------------------------------------------------------
   Écran : code d'accès
   -------------------------------------------------------------------------- */

function renderCode(app, token, notice = '') {
  app.innerHTML = `
  <div class="code-screen">
    <div class="code-card">
      <div class="brand" style="margin-bottom:22px">
        ${brandMark(42)}
        <div class="brand-name">Kongo Nova Trans<small>Espace dépositaire</small></div>
      </div>

      <div class="action-ico gold" style="width:46px;height:46px;border-radius:13px;margin-bottom:14px">
        ${icon('lock', 22)}
      </div>

      <h1 style="font-size:22px">Votre code d’accès</h1>
      <p class="muted small" style="margin:6px 0 20px;line-height:1.6">
        Saisissez le code à 4–6 chiffres fourni par votre patron pour accéder à votre espace.
      </p>

      ${notice ? `<div class="badge blue" style="height:auto;padding:9px 12px;font-size:12.5px;line-height:1.5;margin-bottom:16px;white-space:normal">
        ${icon('info', 15)} <span>${esc(notice)}</span></div>` : ''}

      <form id="code-form" class="form-grid" novalidate>
        <div class="field">
          <input class="code-input" id="code" inputmode="numeric" pattern="[0-9]{4,6}"
                 maxlength="6" placeholder="••••" autocomplete="one-time-code" autofocus
                 aria-label="Code d’accès" />
        </div>
        <div class="error-text hidden" id="code-error"></div>
        <button class="btn btn-primary btn-lg btn-block" type="submit">
          Entrer ${icon('chevronRight', 18)}
        </button>
      </form>

      <p class="hint center" style="margin-top:18px;line-height:1.6">
        Pas de code ? Contactez la personne qui vous a envoyé ce lien.
      </p>
    </div>
  </div>`;

  const form = app.querySelector('#code-form');
  const input = app.querySelector('#code');
  const errorBox = app.querySelector('#code-error');
  const submit = form.querySelector('button[type="submit"]');

  input.addEventListener('input', () => {
    input.value = input.value.replace(/\D/g, '').slice(0, 6);
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    errorBox.classList.add('hidden');

    const code = input.value.trim();
    if (!/^[0-9]{4,6}$/.test(code)) {
      errorBox.textContent = 'Le code doit contenir 4 à 6 chiffres.';
      errorBox.classList.remove('hidden');
      return;
    }

    const restore = setBusy(submit, 'Vérification…');

    try {
      const { data, error } = await db().rpc('depositor_login', {
        p_token: token,
        p_code: code
      });
      if (error) throw error;
      if (!data || !data.session) throw new Error('Connexion impossible.');

      localStorage.setItem(sessionKey(token), data.session);
      const home = await fetchHome(data.session);
      renderHome(app, token, data.session, home);
      window.scrollTo(0, 0);
    } catch (error) {
      errorBox.textContent = mapSupabaseError(error, 'Connexion impossible.');
      errorBox.classList.remove('hidden');
      restore();
      input.select();
    }
  });
}

/* --------------------------------------------------------------------------
   Écran : page de connexion unique (#/depositaire)
   Le dépositaire saisit son identifiant (token) et son code ; la vérification
   est faite par depositor_login avant d'ouvrir son espace personnel.
   -------------------------------------------------------------------------- */

export function renderDepositorLogin(app, notice = '') {
  app.innerHTML = `
  <div class="code-screen">
    <div class="code-card">
      <div class="brand" id="depo-brand" role="button" tabindex="0"
           style="margin-bottom:22px;cursor:pointer;user-select:none">
        ${brandMark(42)}
        <div class="brand-name">Kongo Nova Trans<small>Espace dépositaire</small></div>
      </div>

      <div class="action-ico gold" style="width:46px;height:46px;border-radius:13px;margin-bottom:14px">
        ${icon('lock', 22)}
      </div>

      <h1 style="font-size:22px">Connexion dépositaire</h1>
      <p class="muted small" style="margin:6px 0 20px;line-height:1.6">
        Saisissez l’identifiant et le code d’accès qui vous ont été transmis par votre patron.
      </p>

      ${notice ? `<div class="badge blue" style="height:auto;padding:9px 12px;font-size:12.5px;line-height:1.5;margin-bottom:16px;white-space:normal">
        ${icon('info', 15)} <span>${esc(notice)}</span></div>` : ''}

      <form id="depo-login-form" class="form-grid" novalidate>
        <div class="field">
          <label for="depo-ident">Identifiant dépositaire</label>
          <input class="input" id="depo-ident" type="text" autocomplete="username"
                 spellcheck="false" autocapitalize="off" required
                 placeholder="Collez votre identifiant"
                 style="font-family:ui-monospace,Consolas,monospace;font-size:12.5px" />
          <span class="hint">L’identifiant figure dans le message envoyé par votre patron.</span>
        </div>

        <div class="field">
          <label for="depo-login-code">Code d’accès (4 à 6 chiffres)</label>
          <input class="input" id="depo-login-code" type="password" inputmode="numeric"
                 maxlength="6" autocomplete="current-password" placeholder="••••" required />
        </div>

        <div class="error-text hidden" id="depo-login-error"></div>

        <button class="btn btn-primary btn-lg btn-block" type="submit">
          Se connecter ${icon('chevronRight', 18)}
        </button>
      </form>

    </div>
  </div>`;

  /* Accès discret à l'espace patron : 5 clics rapides sur le nom de l'app. */
  const brand = app.querySelector('#depo-brand');
  let taps = 0;
  let tapTimer = null;
  const onBrandTap = () => {
    taps += 1;
    clearTimeout(tapTimer);
    tapTimer = setTimeout(() => { taps = 0; }, 2500);
    if (taps >= 5) {
      taps = 0;
      clearTimeout(tapTimer);
      location.hash = '#/login';
    }
  };
  brand.addEventListener('click', onBrandTap);
  brand.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onBrandTap();
    }
  });

  const form = app.querySelector('#depo-login-form');
  const identInput = app.querySelector('#depo-ident');
  const codeInput = app.querySelector('#depo-login-code');
  const errorBox = app.querySelector('#depo-login-error');
  const submit = form.querySelector('button[type="submit"]');

  codeInput.addEventListener('input', () => {
    codeInput.value = codeInput.value.replace(/\D/g, '').slice(0, 6);
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    errorBox.classList.add('hidden');

    const token = identInput.value.trim();
    const code = codeInput.value.trim();

    if (!UUID_RE.test(token)) {
      errorBox.textContent = 'Identifiant invalide. Vérifiez celui indiqué dans le message de votre patron.';
      errorBox.classList.remove('hidden');
      identInput.select();
      return;
    }
    if (!/^[0-9]{4,6}$/.test(code)) {
      errorBox.textContent = 'Le code doit contenir 4 à 6 chiffres.';
      errorBox.classList.remove('hidden');
      codeInput.select();
      return;
    }

    const restore = setBusy(submit, 'Connexion…');

    try {
      const { data, error } = await db().rpc('depositor_login', {
        p_token: token,
        p_code: code
      });
      if (error) throw error;
      if (!data || !data.session) throw new Error('Connexion impossible.');

      localStorage.setItem(sessionKey(token), data.session);
      const target = `#/join/${token}`;
      if (location.hash === target) {
        window.dispatchEvent(new HashChangeEvent('hashchange'));
      } else {
        location.hash = target;
      }
    } catch (error) {
      errorBox.textContent = mapSupabaseError(error, 'Connexion impossible.');
      errorBox.classList.remove('hidden');
      restore();
      codeInput.select();
    }
  });

  setTimeout(() => identInput.focus(), 80);
}

/* --------------------------------------------------------------------------
   Écran : espace personnel
   -------------------------------------------------------------------------- */

function renderHome(app, token, session, home, options = {}) {
  const { success = null } = options;

  const tenant = home.tenant || {};
  const depositor = home.depositor || {};
  const totals = home.totals || { USD: 0, FC: 0 };
  const vehicles = Array.isArray(home.vehicles) ? home.vehicles : [];
  const assignedVehicle = home.vehicle || null;
  const recent = Array.isArray(home.recent) ? home.recent : [];
  const withdrawalTotals = home.withdrawal_totals || { USD: 0, FC: 0 };
  const recentWithdrawals = Array.isArray(home.recent_withdrawals) ? home.recent_withdrawals : [];
  const defaultCurrency = CURRENCIES.includes(tenant.default_currency)
    ? tenant.default_currency
    : 'USD';
  const otherCurrency = defaultCurrency === 'USD' ? 'FC' : 'USD';

  const mainTotal = Number(totals[defaultCurrency] || 0);
  const otherTotal = Number(totals[otherCurrency] || 0);
  const mainOut = Number(withdrawalTotals[defaultCurrency] || 0);
  const otherOut = Number(withdrawalTotals[otherCurrency] || 0);
  const balanceMain = mainTotal - mainOut;
  const balanceOther = otherTotal - otherOut;
  const movements = [
    ...recent.map((d) => ({ ...d, kind: 'deposit' })),
    ...recentWithdrawals.map((w) => ({ ...w, kind: 'withdrawal' }))
  ].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  const firstMovement = movements[0] || null;
  const totalCount = Number(home.count || 0) + Number(home.withdrawal_count || 0);

  app.innerHTML = `
  <div class="depo">
    <div class="depo-wrap">
      <header class="depo-top">
        <div class="brand">
          ${brandMark(36)}
          <div class="brand-name" style="font-size:15px;color:#eef3fb">
            Kongo Nova Trans
            <small style="color:#7c8ba1">${esc(tenant.name || '')}</small>
          </div>
        </div>
        <div class="depo-user">
          <div style="text-align:right">
            <div class="du-name">${esc(depositor.name || '')}</div>
            <div class="du-sub">Dépositaire</div>
          </div>
          <button class="icon-btn" id="dep-logout-all" title="Déconnecter tous les appareils" aria-label="Déconnecter tous les appareils">
            ${icon('shield', 17)}
          </button>
          <button class="icon-btn" id="dep-logout" title="Se déconnecter" aria-label="Se déconnecter">
            ${icon('logout', 17)}
          </button>
        </div>
      </header>

      <section class="depo-hero">
        <div class="depo-hello">Bonjour, <strong>${esc((depositor.name || '').split(' ')[0] || '')}</strong></div>
        <div class="depo-total-label">Solde de caisse</div>
        <div class="depo-total ${defaultCurrency === 'FC' ? 'gold' : ''}">
          ${fmtNumber(balanceMain)}<span class="cur">${esc(defaultCurrency)}</span>
        </div>
        <div class="depo-total-sub">
          Dépôts : <strong>${money(mainTotal, defaultCurrency)}</strong>
          · Sorties : <strong>${money(mainOut, defaultCurrency)}</strong>
        </div>
        <div class="depo-total-sub">
          En ${esc(otherCurrency)} : dépôts ${money(otherTotal, otherCurrency)}
          · sorties ${money(otherOut, otherCurrency)}
          · solde ${money(balanceOther, otherCurrency)}
        </div>
        <div class="hero-sub" style="margin-top:16px">
          ${assignedVehicle ? `<span class="hero-chip">${icon('car', 14)} <strong>${esc(assignedVehicle.plate)}</strong></span>` : ''}
          <span class="hero-chip">${icon('arrowDown', 14)} <strong>${Number(home.count || 0)}</strong> dépôt(s)</span>
          <span class="hero-chip">${icon('arrowUpRight', 14)} <strong>${Number(home.withdrawal_count || 0)}</strong> sortie(s)</span>
          ${firstMovement ? `<span class="hero-chip">${icon('clock', 14)} dernier ${esc(timeAgo(firstMovement.created_at))}</span>` : ''}
        </div>
      </section>

      <section class="depo-card" id="deposit-card">
        ${success ? successPanel(success) : `
          <div class="segmented block" id="entry-mode" role="tablist">
            <button type="button" data-mode="deposit" class="active">${icon('arrowDown', 15)} Dépôt</button>
            <button type="button" data-mode="withdrawal">${icon('arrowUpRight', 15)} Sortie</button>
          </div>
          <div id="panel-deposit" style="margin-top:16px">${depositForm(vehicles, defaultCurrency, assignedVehicle)}</div>
          <div id="panel-withdrawal" class="hidden" style="margin-top:16px">${withdrawalForm(vehicles, defaultCurrency, assignedVehicle)}</div>
        `}
      </section>

      <section class="depo-card">
        <div class="section-head" style="margin-bottom:10px">
          <h2>Mes mouvements</h2>
          <span class="badge">${movements.length}${totalCount > movements.length ? ` / ${totalCount}` : ''}</span>
        </div>
        ${movements.length ? `<div>${movements.map(depositorTxRow).join('')}</div>` : `
          <div class="empty" style="padding:26px 10px">
            <div class="empty-ico">${icon('coin', 20)}</div>
            <h3 style="font-size:15px">Aucun mouvement</h3>
            <p class="small">Vos dépôts et vos sorties s’afficheront ici.</p>
          </div>`}
      </section>

      <p class="depo-foot">
        Propulsé par Kongo Nova Trans · vos mouvements sont visibles en temps réel par ${esc(tenant.name || 'votre patron')}.
      </p>
    </div>
  </div>`;

  /* --- Actions communes --- */

  app.querySelector('#dep-logout').addEventListener('click', async () => {
    await endDepositorSession('depositor_logout', session);
    localStorage.removeItem(sessionKey(token));
    toast('Vous êtes déconnecté.');
    location.hash = '#/depositaire';
  });

  app.querySelector('#dep-logout-all').addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'Déconnecter tous les appareils ?',
      message: 'Toutes les sessions ouvertes avec votre identifiant seront fermées, y compris celle-ci. Vous devrez saisir à nouveau votre identifiant et votre code.',
      confirmLabel: 'Tout déconnecter',
      danger: true
    });
    if (!ok) return;

    await endDepositorSession('depositor_logout_all', session);
    localStorage.removeItem(sessionKey(token));
    toast('Tous les appareils ont été déconnectés.');
    location.hash = '#/depositaire';
  });

  if (success) {
    const again = app.querySelector('#dep-again');
    if (again) {
      again.addEventListener('click', () => {
        renderHome(app, token, session, home);
      });
    }
    return;
  }

  /* --- Bascule Dépôt / Sortie --- */

  const modeBar = app.querySelector('#entry-mode');
  modeBar.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-mode]');
    if (!btn) return;
    const mode = btn.dataset.mode;
    modeBar.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b === btn));
    app.querySelector('#panel-deposit').classList.toggle('hidden', mode !== 'deposit');
    app.querySelector('#panel-withdrawal').classList.toggle('hidden', mode !== 'withdrawal');
    const target = app.querySelector(mode === 'deposit' ? '#depo-amount' : '#out-amount');
    if (target) target.focus();
  });

  /* --- Formulaire de dépôt --- */

  let currency = defaultCurrency;
  const form = app.querySelector('#add-form');
  const amountInput = app.querySelector('#depo-amount');
  const symbol = app.querySelector('#depo-symbol');
  const preview = app.querySelector('#depo-preview');
  const seg = app.querySelector('#depo-cur');
  const errorBox = app.querySelector('#depo-error');
  const submit = form.querySelector('button[type="submit"]');

  function updatePreview() {
    const value = parseAmount(amountInput.value);
    preview.textContent = Number.isFinite(value) && value > 0 ? `= ${money(value, currency)}` : '';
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
      amountInput.focus();
      return;
    }

    const vehicleId = assignedVehicle
      ? assignedVehicle.id
      : (app.querySelector('#depo-vehicle') ? app.querySelector('#depo-vehicle').value || null : null);
    const note = app.querySelector('#depo-note')
      ? app.querySelector('#depo-note').value.trim() || null
      : null;

    const restore = setBusy(submit, 'Enregistrement…');

    try {
      const { data, error } = await db().rpc('depositor_add_deposit', {
        p_session: session,
        p_amount: amount,
        p_currency: currency,
        p_vehicle: vehicleId,
        p_note: note
      });
      if (error) throw error;

      let fresh = null;
      try {
        fresh = await fetchHome(session);
      } catch { /* on garde l'ancien état */ }

      if (!fresh) {
        fresh = {
          ...home,
          count: Number(home.count || 0) + 1,
          totals: {
            ...totals,
            [currency]: Number(totals[currency] || 0) + amount
          },
          recent: [{
            id: data && data.id,
            amount: data ? data.amount : amount,
            currency,
            note,
            vehicle_id: vehicleId,
            vehicle_plate: vehicleId
              ? (vehicles.find((v) => v.id === vehicleId) || {}).plate
              : null,
            created_at: (data && data.created_at) || new Date().toISOString()
          }, ...recent]
        };
      }

      toast(`Dépôt de ${money(amount, currency)} enregistré.`);
      renderHome(app, token, session, fresh, {
        success: {
          kind: 'deposit',
          amount: data ? data.amount : amount,
          currency: data ? data.currency : currency,
          created_at: (data && data.created_at) || new Date().toISOString()
        }
      });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (error) {
      if (isSessionError(error)) {
        localStorage.removeItem(sessionKey(token));
        renderCode(app, token, 'Votre session a expiré. Saisissez à nouveau votre code.');
        return;
      }
      errorBox.textContent = mapSupabaseError(error, 'Enregistrement impossible.');
      errorBox.classList.remove('hidden');
      restore();
    }
  });

  /* --- Formulaire de sortie --- */

  let outCurrency = defaultCurrency;
  const outForm = app.querySelector('#out-form');
  const outAmount = app.querySelector('#out-amount');
  const outSymbol = app.querySelector('#out-symbol');
  const outPreview = app.querySelector('#out-preview');
  const outSeg = app.querySelector('#out-cur');
  const outError = app.querySelector('#out-error');
  const outSubmit = outForm.querySelector('button[type="submit"]');

  function updateOutPreview() {
    const value = parseAmount(outAmount.value);
    outPreview.textContent = Number.isFinite(value) && value > 0
      ? `= − ${money(value, outCurrency)}`
      : '';
  }

  outAmount.addEventListener('input', updateOutPreview);

  outSeg.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-cur]');
    if (!btn) return;
    outCurrency = btn.dataset.cur;
    outSeg.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b === btn));
    outSymbol.textContent = outCurrency === 'FC' ? 'FC' : '$';
    updateOutPreview();
  });

  outForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    outError.classList.add('hidden');

    const amount = parseAmount(outAmount.value);
    if (!Number.isFinite(amount) || amount <= 0) {
      outError.textContent = 'Saisissez un montant supérieur à 0.';
      outError.classList.remove('hidden');
      outAmount.focus();
      return;
    }

    const description = app.querySelector('#out-description').value.trim();
    if (!description) {
      outError.textContent = 'La description de la sortie est obligatoire.';
      outError.classList.remove('hidden');
      app.querySelector('#out-description').focus();
      return;
    }

    const vehicleId = assignedVehicle
      ? assignedVehicle.id
      : (app.querySelector('#out-vehicle') ? app.querySelector('#out-vehicle').value || null : null);

    const restore = setBusy(outSubmit, 'Enregistrement…');

    try {
      const { data, error } = await db().rpc('depositor_add_withdrawal', {
        p_session: session,
        p_amount: amount,
        p_currency: outCurrency,
        p_description: description,
        p_vehicle: vehicleId
      });
      if (error) throw error;

      let fresh = null;
      try {
        fresh = await fetchHome(session);
      } catch { /* on garde l'ancien état */ }

      if (!fresh) {
        fresh = {
          ...home,
          withdrawal_count: Number(home.withdrawal_count || 0) + 1,
          withdrawal_totals: {
            ...withdrawalTotals,
            [outCurrency]: Number(withdrawalTotals[outCurrency] || 0) + amount
          },
          recent_withdrawals: [{
            id: data && data.id,
            amount: data ? data.amount : amount,
            currency: outCurrency,
            description,
            vehicle_id: vehicleId,
            vehicle_plate: vehicleId
              ? (vehicles.find((v) => v.id === vehicleId) || {}).plate
              : null,
            created_at: (data && data.created_at) || new Date().toISOString()
          }, ...recentWithdrawals]
        };
      }

      toast(`Sortie de ${money(amount, outCurrency)} enregistrée.`);
      renderHome(app, token, session, fresh, {
        success: {
          kind: 'withdrawal',
          amount: data ? data.amount : amount,
          currency: data ? data.currency : outCurrency,
          created_at: (data && data.created_at) || new Date().toISOString()
        }
      });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (error) {
      if (isSessionError(error)) {
        localStorage.removeItem(sessionKey(token));
        renderCode(app, token, 'Votre session a expiré. Saisissez à nouveau votre code.');
        return;
      }
      outError.textContent = mapSupabaseError(error, 'Enregistrement impossible.');
      outError.classList.remove('hidden');
      restore();
    }
  });
}

/* --------------------------------------------------------------------------
   Fragments
   -------------------------------------------------------------------------- */

function vehicleFieldHtml(assignedVehicle, vehicles, prefix) {
  if (assignedVehicle) {
    return `
    <div class="field">
      <span class="label">Véhicule attribué</span>
      <div class="assigned-vehicle">${icon('car', 16)} <span>${esc(assignedVehicle.plate)}${assignedVehicle.model ? ` · ${esc(assignedVehicle.model)}` : ''}</span></div>
      <span class="hint">Vos mouvements sont automatiquement liés à ce véhicule.</span>
    </div>`;
  }

  if (!vehicles.length) return '';

  return `
    <div class="field">
      <label for="${prefix}-vehicle">Véhicule concerné (facultatif)</label>
      <select class="select" id="${prefix}-vehicle">
        <option value="">Aucun véhicule</option>
        ${vehicles.map((v) => `<option value="${v.id}">${esc(v.plate)}${v.model ? ` · ${esc(v.model)}` : ''}</option>`).join('')}
      </select>
    </div>`;
}

function depositForm(vehicles, defaultCurrency, assignedVehicle = null) {
  const vehicleField = vehicleFieldHtml(assignedVehicle, vehicles, 'depo');

  const hasVehicles = !assignedVehicle && !vehicles.length
    ? '<p class="hint" style="margin-top:-4px">Aucun véhicule enregistré pour le moment.</p>'
    : '';

  return `
  <form id="add-form" class="form-grid" novalidate>
    <div class="field">
      <label for="depo-amount">Montant encaissé</label>
      <div class="amount-input">
        <span class="cur" id="depo-symbol">${defaultCurrency === 'FC' ? 'FC' : '$'}</span>
        <input id="depo-amount" inputmode="decimal" placeholder="0" autocomplete="off" required />
      </div>
      <div class="amount-preview" id="depo-preview"></div>
    </div>

    <div class="field">
      <span class="label">Devise</span>
      <div class="segmented block" id="depo-cur">
        ${CURRENCIES.map((c) => `<button type="button" data-cur="${c}" class="${c === defaultCurrency ? 'active' : ''}">${c}</button>`).join('')}
      </div>
    </div>

    ${vehicleField}
    ${hasVehicles}

    <div class="field">
      <label for="depo-note">Note (facultatif)</label>
      <input class="input" id="depo-note" maxlength="140" placeholder="Ex : acompte, loyer, réparation…" />
    </div>

    <div class="error-text hidden" id="depo-error"></div>

    <button class="btn btn-accent btn-lg btn-block" type="submit">
      ${icon('arrowDown', 16)} Enregistrer le dépôt
    </button>
  </form>`;
}

function withdrawalForm(vehicles, defaultCurrency, assignedVehicle = null) {
  const vehicleField = vehicleFieldHtml(assignedVehicle, vehicles, 'out');

  return `
  <form id="out-form" class="form-grid" novalidate>
    <div class="field">
      <label for="out-amount">Montant de la sortie</label>
      <div class="amount-input">
        <span class="cur" id="out-symbol">${defaultCurrency === 'FC' ? 'FC' : '$'}</span>
        <input id="out-amount" inputmode="decimal" placeholder="0" autocomplete="off" required />
      </div>
      <div class="amount-preview" id="out-preview"></div>
    </div>

    <div class="field">
      <span class="label">Devise</span>
      <div class="segmented block" id="out-cur">
        ${CURRENCIES.map((c) => `<button type="button" data-cur="${c}" class="${c === defaultCurrency ? 'active' : ''}">${c}</button>`).join('')}
      </div>
    </div>

    <div class="field">
      <label for="out-description">Description <span class="muted">(obligatoire)</span></label>
      <input class="input" id="out-description" maxlength="140" required
             placeholder="Ex : carburant, réparation, salaire…" />
    </div>

    ${vehicleField}

    <div class="error-text hidden" id="out-error"></div>

    <button class="btn btn-primary btn-lg btn-block" type="submit">
      ${icon('arrowUpRight', 16)} Enregistrer la sortie
    </button>
  </form>`;
}

function successPanel(entry) {
  const isOut = entry.kind === 'withdrawal';
  return `
  <div class="depo-success">
    <span class="success-ico${isOut ? ' out' : ''}">${icon(isOut ? 'arrowUpRight' : 'check', 28)}</span>
    <div class="small muted">${isOut ? 'Sortie enregistrée' : 'Dépôt enregistré'}</div>
    <div class="ds-amount">${isOut ? '− ' : ''}${moneyHtml(entry.amount, entry.currency)}</div>
    <div class="ds-sub">${esc(fmtDateTime(entry.created_at))}</div>
    <button class="btn btn-ghost btn-sm" id="dep-again" style="margin-top:10px">
      ${icon('plus', 15)} Enregistrer un autre mouvement
    </button>
  </div>`;
}

function depositorTxRow(m) {
  const isOut = m.kind === 'withdrawal';
  const plate = m.vehicle_plate || '';
  const detail = isOut ? (m.description || '') : (m.note || '');
  return `
  <div class="tx ${isOut ? 'tx-out' : ''}">
    <span class="tx-ico">${icon(isOut ? 'arrowUpRight' : 'arrowDown', 16)}</span>
    <div class="tx-main">
      <div class="tx-title">
        ${isOut ? '− ' : ''}${esc(money(m.amount, m.currency))}
        ${isOut ? '<span class="badge red">Sortie</span>' : '<span class="badge green">Dépôt</span>'}
      </div>
      <div class="tx-sub">
        ${esc(fmtDateTime(m.created_at))}
        ${plate ? ` · ${esc(plate)}` : ''}
        ${detail ? ` · ${esc(detail)}` : ''}
      </div>
    </div>
    <div class="tx-right">
      <span class="badge ${m.currency === 'FC' ? 'gold' : 'blue'}">${esc(m.currency)}</span>
    </div>
  </div>`;
}
