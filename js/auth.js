/* Kongo Nova Trans — connexion / inscription du propriétaire */

import { db } from './db.js';
import { icon, brandMark, esc, toast, mapSupabaseError } from './ui.js';

const CAR_ART = `
<svg class="auth-art" viewBox="0 0 520 220" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs>
    <linearGradient id="carBody" x1="80" y1="60" x2="440" y2="170" gradientUnits="userSpaceOnUse">
      <stop stop-color="#26406b"/><stop offset="1" stop-color="#0f1b2e"/>
    </linearGradient>
  </defs>
  <ellipse cx="262" cy="192" rx="196" ry="15" fill="#f5b740" opacity=".08"/>
  <path d="M44 152h432" stroke="#f5b740" stroke-opacity=".18" stroke-width="1.5" stroke-linecap="round"/>
  <path d="M92 152v-20c0-8 5-14 13-15l36-6 30-28c4-4 9-6 15-6h120c7 0 13 3 18 8l34 35 35 6c8 1 13 7 13 15v11"
        fill="url(#carBody)" stroke="#f5b740" stroke-width="2.4" stroke-linejoin="round"/>
  <path d="M181 82h114l27 34H153z" fill="#0b1220" stroke="#f5b740" stroke-width="1.5" stroke-linejoin="round" opacity=".85"/>
  <path d="M213 83v33" stroke="#f5b740" stroke-width="1.3" opacity=".55"/>
  <circle cx="169" cy="152" r="21" fill="#0b1220" stroke="#f5b740" stroke-width="2.4"/>
  <circle cx="169" cy="152" r="7.5" fill="#f5b740" opacity=".9"/>
  <circle cx="367" cy="152" r="21" fill="#0b1220" stroke="#f5b740" stroke-width="2.4"/>
  <circle cx="367" cy="152" r="7.5" fill="#f5b740" opacity=".9"/>
  <path d="M108 136h20" stroke="#f5b740" stroke-width="2" stroke-linecap="round" opacity=".45"/>
  <path d="M396 136h20" stroke="#f5b740" stroke-width="2" stroke-linecap="round" opacity=".45"/>
  <circle cx="430" cy="72" r="23" fill="#f5b740" fill-opacity=".12" stroke="#f5b740" stroke-width="1.5"/>
  <text x="430" y="80" text-anchor="middle" font-size="21" font-weight="700" fill="#f5b740" font-family="system-ui, sans-serif">$</text>
  <circle cx="82" cy="62" r="17" fill="#f5b740" fill-opacity=".08" stroke="#f5b740" stroke-width="1.3"/>
  <text x="82" y="68" text-anchor="middle" font-size="12" font-weight="700" fill="#f5b740" font-family="system-ui, sans-serif">FC</text>
</svg>`;

export function renderAuth(app, mode = 'login', notice = '') {
  const isLogin = mode === 'login';

  app.innerHTML = `
  <div class="auth">
    <aside class="auth-visual">
      <div class="brand">
        ${brandMark(42)}
        <div class="brand-name">Kongo Nova Trans<small>Dépôts &amp; véhicules</small></div>
      </div>

      ${CAR_ART}

      <div class="auth-headline">
        <h1>Chaque dépôt,<br><em>visible en temps réel.</em></h1>
        <p>Votre garage, votre caisse, vos dépositaires — réunis dans une seule application, sur tous vos appareils.</p>
        <div class="auth-points">
          <div class="auth-point"><span class="pt-ico">${icon('trend', 16)}</span> Tableau de bord mis à jour en direct</div>
          <div class="auth-point"><span class="pt-ico">${icon('key', 16)}</span> Un lien + un code par dépositaire</div>
          <div class="auth-point"><span class="pt-ico">${icon('coin', 16)}</span> Francs congolais et dollars, côte à côte</div>
        </div>
      </div>

      <div class="auth-foot">Kongo Nova Trans · PWA multi-tenant · Données isolées par garage</div>
    </aside>

    <main class="auth-panel">
      <div class="auth-card">
        <div class="brand auth-mobile-brand">
          ${brandMark(40)}
          <div class="brand-name">Kongo Nova Trans<small>Dépôts &amp; véhicules</small></div>
        </div>

        <h1 class="auth-title">${isLogin ? 'Bon retour parmi nous' : 'Créer votre espace'}</h1>
        <p class="auth-sub">${isLogin
          ? 'Connectez-vous pour retrouver votre caisse et vos dépositaires.'
          : 'Quelques secondes suffisent. Vous ajouterez votre garage juste après.'}</p>

        ${notice ? `<div class="badge blue" style="height:auto;padding:10px 12px;font-size:12.5px;line-height:1.5;margin-bottom:18px;white-space:normal">
          ${icon('info', 15)} <span>${esc(notice)}</span></div>` : ''}

        <form id="auth-form" class="form-grid" autocomplete="on" novalidate>
          <div class="field">
            <label for="auth-email">Adresse email</label>
            <input class="input" id="auth-email" name="email" type="email" inputmode="email"
                   autocomplete="email" placeholder="vous@exemple.com" required />
          </div>

          <div class="field">
            <label for="auth-password">Mot de passe</label>
            <input class="input" id="auth-password" name="password" type="password"
                   autocomplete="${isLogin ? 'current-password' : 'new-password'}"
                   placeholder="Au moins 6 caractères" minlength="6" required />
          </div>

          <div class="error-text hidden" id="auth-error"></div>

          <button class="btn btn-primary btn-lg btn-block" type="submit">
            ${isLogin ? 'Se connecter' : 'Créer mon compte'}
            ${icon('chevronRight', 18)}
          </button>
        </form>

        <div class="auth-switch">
          ${isLogin
            ? `Pas encore de compte ? <a href="#/signup">Créer un compte</a>`
            : `Vous avez déjà un compte ? <a href="#/login">Se connecter</a>`}
        </div>

        <div class="auth-switch" style="margin-top:10px">
          <a href="#/setup" style="color:var(--muted);font-weight:550;font-size:12px">Configuration Supabase</a>
        </div>
      </div>
    </main>
  </div>`;

  const form = app.querySelector('#auth-form');
  const errorBox = app.querySelector('#auth-error');
  const emailInput = app.querySelector('#auth-email');
  const passwordInput = app.querySelector('#auth-password');
  const submit = form.querySelector('button[type="submit"]');

  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    errorBox.classList.add('hidden');

    const email = emailInput.value.trim();
    const password = passwordInput.value;

    if (!email || !password) {
      showError('Renseignez votre email et votre mot de passe.');
      return;
    }

    const initial = submit.innerHTML;
    submit.disabled = true;
    submit.textContent = isLogin ? 'Connexion…' : 'Création…';

    try {
      const client = db();

      if (isLogin) {
        const { error } = await client.auth.signInWithPassword({ email, password });
        if (error) throw error;
        if (location.hash === '#/dashboard') {
          window.dispatchEvent(new HashChangeEvent('hashchange'));
        } else {
          location.hash = '#/dashboard';
        }
        return;
      }

      const { data, error } = await client.auth.signUp({ email, password });
      if (error) throw error;

      if (!data.session) {
        renderAuth(app, 'login', 'Compte créé ! Vérifiez votre boîte mail pour confirmer votre adresse, puis connectez-vous.');
        toast('Compte créé. Vérifiez votre email.', 'ok');
        return;
      }

      toast('Compte créé. Bienvenue !', 'ok');
      location.hash = '#/dashboard';
    } catch (error) {
      showError(mapSupabaseError(error, 'Connexion impossible.'));
      submit.disabled = false;
      submit.innerHTML = initial;
    }
  });

  setTimeout(() => emailInput.focus(), 80);
}
