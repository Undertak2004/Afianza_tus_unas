/**
 * AFIANZA TUS UÑAS — Cliente de Supabase (PostgreSQL en la nube)
 * Lee automáticamente `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` desde `window.__APP_ENV__`.
 */
(function initSupabaseClient(global) {
  'use strict';

  const namespace = (global.AfianzaApp = global.AfianzaApp || {});
  const env = global.__APP_ENV__ || {};

  let clientInstance = null;
  let connected = false;

  function isValidUrl(value) {
    if (!value || typeof value !== 'string') return false;
    try {
      const parsed = new URL(value);
      return (parsed.protocol === 'https:' || parsed.protocol === 'http:') && !value.includes('TU-PROYECTO');
    } catch (_err) {
      return false;
    }
  }

  function isValidAnonKey(value) {
    return typeof value === 'string' && value.trim().length > 20 && !value.includes('TU_CLAVE');
  }

  function init() {
    const url = env.VITE_SUPABASE_URL;
    const anonKey = env.VITE_SUPABASE_ANON_KEY;

    if (
      isValidUrl(url) &&
      isValidAnonKey(anonKey) &&
      global.supabase &&
      typeof global.supabase.createClient === 'function'
    ) {
      try {
        clientInstance = global.supabase.createClient(url, anonKey, {
          auth: {
            persistSession: false,
            autoRefreshToken: false,
          },
        });
        connected = true;
      } catch (_err) {
        clientInstance = null;
        connected = false;
      }
    }
  }

  init();

  namespace.supabase = {
    getClient() {
      return clientInstance;
    },
    isCloudConnected() {
      return connected && Boolean(clientInstance);
    },
  };
})(window);
