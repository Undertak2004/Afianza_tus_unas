/**
 * AFIANZA TUS UÑAS — Configuration, Services Catalog & Active Spa Registry
 *
 * Arquitectura preparada para multi-spa (actualmente opera con 1 solo spa activo).
 * Nota: Ninguna credencial administrativa se almacena en el código cliente.
 */
(function initConfig(global) {
  'use strict';

  const namespace = (global.AfianzaApp = global.AfianzaApp || {});
  const env = global.__APP_ENV__ || {};

  const DEFAULT_SPA_ID = 'spa-principal';

  namespace.spas = {
    'spa-principal': Object.freeze({
      id: null,
      slug: 'afianza-tus-unas',
      brandEyebrow: 'AFIANZA',
      brandTitle: 'Tus Uñas',
      fullName: 'Afianza Tus Uñas',
      couponPrefix: 'VIP-AFIANZA',
      discountPercent: 20,
      stampsPerCycle: 5,
      antiFraudHours: 6,
      defaultWhatsappPhone: env.VITE_WHATSAPP_PHONE || '573147334197',
      services: Object.freeze([
        'Semipermanente',
        'Acrílicas con tip',
        'Baño de acrílico',
        'Press On',
        'Pedi Spa',
      ]),
    }),
  };

  namespace.config = Object.freeze({
    APP_NAME: 'Afianza Tus Uñas',
    ACTIVE_SPA_ID: DEFAULT_SPA_ID,
    MOBILE_BREAKPOINT: 900,
    MIN_PHONE_DIGITS: 7,
    SERVICES: Object.freeze([
      'Semipermanente',
      'Acrílicas con tip',
      'Baño de acrílico',
      'Press On',
      'Pedi Spa',
    ]),
    SESSION_STORAGE_KEY: 'afianza_tus_unas_session_v5',
    DEMO_DB_PREFIX: 'afianza_tus_unas_demo_pg_v5',
  });

  namespace.getActiveSpa = function getActiveSpa() {
    return namespace.spas[namespace.config.ACTIVE_SPA_ID] || namespace.spas[DEFAULT_SPA_ID];
  };

  namespace.getServices = function getServices() {
    const spa = namespace.getActiveSpa();
    return (spa && Array.isArray(spa.services) && spa.services.length > 0)
      ? spa.services
      : namespace.config.SERVICES;
  };

  /**
   * Minimal local demo fallback (only active if Supabase credentials are removed).
   */
  namespace.demoSeed = {
    usuarios: [],
    sesiones: [],
    configuracion: {
      whatsapp_telefono: env.VITE_WHATSAPP_PHONE || '573147334197',
    },
  };
})(window);
