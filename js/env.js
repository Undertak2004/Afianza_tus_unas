/**
 * AFIANZA TUS UÑAS — Configuración de Variables de Entorno (Cliente)
 *
 * OPCIÓN A (Sin compilación / Hosting estático / Prueba local directa):
 *   Pega aquí tu VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY de Supabase
 *   y tu número de WhatsApp del spa (con código de país, sin '+').
 *
 * OPCIÓN B (Con Vite / Vercel / Netlify):
 *   Deja estos valores vacíos y define `VITE_SUPABASE_URL` y
 *   `VITE_SUPABASE_ANON_KEY` en tu archivo `.env` o panel de Vercel/Netlify;
 *   `index.html` los inyectará automáticamente al compilar con Vite.
 */
(function initEnv(global) {
  'use strict';

  const viteInjected = global.__VITE_INJECTED_ENV__ || {};

  function resolveEnv(injectedVal, fallbackVal) {
    if (
      typeof injectedVal === 'string' &&
      injectedVal.trim() &&
      !injectedVal.startsWith('%VITE_')
    ) {
      return injectedVal.trim();
    }
    return String(fallbackVal || '').trim();
  }

  global.__APP_ENV__ = Object.freeze({
    // 👇 Pega aquí tus credenciales de Supabase si ejecutas sin Vite:
    VITE_SUPABASE_URL: resolveEnv(viteInjected.VITE_SUPABASE_URL, ''),
    VITE_SUPABASE_ANON_KEY: resolveEnv(viteInjected.VITE_SUPABASE_ANON_KEY, ''),
    // 👇 Número de WhatsApp del spa para el botón "Agendar mi próxima cita"
    VITE_WHATSAPP_PHONE: resolveEnv(viteInjected.VITE_WHATSAPP_PHONE, '573000000000'),
  });
})(window);
