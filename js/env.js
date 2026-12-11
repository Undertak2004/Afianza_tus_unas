/**
 * AFIANZA TUS UÑAS — Configuración de Variables de Entorno (Cliente)
 *
 * Conectado al proyecto de Supabase: AfianzaTusUnas (cqlugezghxfkvxkizatx)
 * Usa la clave pública `sb_publishable_...` (segura para navegador).
 * Si despliegas con Vite/Vercel/Netlify, las variables `VITE_SUPABASE_URL`,
 * `VITE_SUPABASE_ANON_KEY` y `VITE_WHATSAPP_PHONE` tienen prioridad automáticamente.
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
    VITE_SUPABASE_URL: resolveEnv(
      viteInjected.VITE_SUPABASE_URL,
      'https://cqlugezghxfkvxkizatx.supabase.co'
    ),
    VITE_SUPABASE_ANON_KEY: resolveEnv(
      viteInjected.VITE_SUPABASE_ANON_KEY,
      'sb_publishable_2EUTSxbP2enMA_6ZUE65dQ_XiPHVRNg'
    ),
    // Número de WhatsApp del spa para el botón "Agendar mi próxima cita"
    VITE_WHATSAPP_PHONE: resolveEnv(viteInjected.VITE_WHATSAPP_PHONE, '573000000000'),
  });
})(window);
