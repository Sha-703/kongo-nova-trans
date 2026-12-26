/* Kongo Nova Trans — client Supabase (librairie UMD chargée dans index.html) */

import { getConfig } from './config.js';

let client = null;

export function db() {
  if (client) return client;

  const { url, anonKey } = getConfig();
  if (!url || !anonKey) {
    throw new Error('Configuration Supabase manquante.');
  }

  if (!window.supabase || typeof window.supabase.createClient !== 'function') {
    throw new Error('La librairie Supabase n’a pas pu être chargée.');
  }

  client = window.supabase.createClient(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      flowType: 'implicit'
    },
    realtime: { params: { eventsPerSecond: 5 } }
  });

  return client;
}

export function resetClient() {
  client = null;
}

/* Déconnexion qui ne bloque jamais l'interface si le réseau / Supabase ne
   répond pas : on laisse au plus 2,5 s avant de poursuivre quand même. */
export async function safeSignOut() {
  try {
    await Promise.race([
      db().auth.signOut(),
      new Promise((resolve) => setTimeout(resolve, 2500))
    ]);
  } catch (error) {
    console.warn('Déconnexion Supabase :', error);
  }
}

export function currentConfig() {
  return getConfig();
}
