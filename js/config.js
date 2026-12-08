/* Kongo Nova Trans — configuration Supabase
   Deux façons de configurer :
   1. Remplir DEFAULT_CONFIG ci-dessous avant de déployer (recommandé en prod).
   2. Laisser vide : l'app affiche un écran de configuration au premier lancement
      et enregistre les clés dans le navigateur.
*/

export const DEFAULT_CONFIG = {
  url: 'https://hitmuvxsflteygeyacjnc.supabase.co',
  anonKey: 'sb_publishable_b2txEtca2uZWhcDEyeAJ_A_HCNWuM3u'
};

const KEY = 'kongo-nova-trans.supabase.config';

export function getConfig() {
  let stored = null;
  try {
    stored = JSON.parse(localStorage.getItem(KEY) || 'null');
  } catch {
    stored = null;
  }
  const config = {
    url: (stored && stored.url) || DEFAULT_CONFIG.url || '',
    anonKey: (stored && stored.anonKey) || DEFAULT_CONFIG.anonKey || ''
  };
  return {
    url: String(config.url).trim().replace(/\/+$/, ''),
    anonKey: String(config.anonKey).trim()
  };
}

export function saveConfig({ url, anonKey }) {
  localStorage.setItem(KEY, JSON.stringify({
    url: String(url || '').trim().replace(/\/+$/, ''),
    anonKey: String(anonKey || '').trim()
  }));
}

export function clearConfig() {
  localStorage.removeItem(KEY);
}

export function isConfigured() {
  const { url, anonKey } = getConfig();
  return /^https?:\/\/.+/i.test(url) && anonKey.length > 20;
}
