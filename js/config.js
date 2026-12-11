/**
 * AFIANZA TUS UÑAS — Configuration, Services Catalog, Active Spa & Demo Seed Data
 *
 * Arquitectura preparada para multi-spa (actualmente 1 spa activo sin complejidad extra).
 */
(function initConfig(global) {
  'use strict';

  const namespace = (global.AfianzaApp = global.AfianzaApp || {});
  const env = global.__APP_ENV__ || {};

  const DEFAULT_SPA_ID = 'spa-principal';

  namespace.spas = {
    'spa-principal': Object.freeze({
      id: 'spa-principal',
      brandEyebrow: 'AFIANZA',
      brandTitle: 'Tus Uñas',
      fullName: 'Afianza Tus Uñas',
      couponPrefix: 'VIP-AFIANZA',
      discountPercent: 20,
      stampsPerCycle: 5,
      antiFraudHours: 6,
      whatsappPhone: env.VITE_WHATSAPP_PHONE || '573000000000',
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
    SESSION_STORAGE_KEY: 'afianza_tus_unas_session_v3',
    DEMO_DB_PREFIX: 'afianza_tus_unas_demo_pg_v3',
  });

  namespace.getActiveSpa = function getActiveSpa() {
    return namespace.spas[namespace.config.ACTIVE_SPA_ID] || namespace.spas[DEFAULT_SPA_ID];
  };

  /**
   * Relational Demo Seed (mirrors exact Supabase `usuarios` & `sesiones` tables)
   * Used only when VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY are not yet configured.
   */
  const now = Date.now();
  const hour = 3600000;
  const day = 86400000;

  namespace.demoSeed = {
    usuarios: [
      {
        id: '00000000-0000-4000-a000-000000000001',
        nombre: 'Administradora Spa',
        telefono: '3000000000',
        rol: 'admin',
        pin_admin: '1234',
        notas: 'Cuenta administradora inicial',
        fecha_registro: new Date(now - 90 * day).toISOString(),
      },
      {
        id: '11111111-1111-4000-a000-000000000001',
        nombre: 'Valentina Rojas',
        telefono: '3004128890',
        rol: 'clienta',
        pin_admin: null,
        notas: 'Acrílicas almendra · Tonos nude y perla',
        fecha_registro: new Date(now - 55 * day).toISOString(),
      },
      {
        id: '11111111-1111-4000-a000-000000000002',
        nombre: 'Sofía Martínez',
        telefono: '3117852341',
        rol: 'clienta',
        pin_admin: null,
        notas: 'Semipermanente rosa pastel + destellos',
        fecha_registro: new Date(now - 40 * day).toISOString(),
      },
      {
        id: '11111111-1111-4000-a000-000000000003',
        nombre: 'Isabella Herrera',
        telefono: '3159084422',
        rol: 'clienta',
        pin_admin: null,
        notas: 'Press On cortas · Diseño floral',
        fecha_registro: new Date(now - 88 * day).toISOString(),
      },
      {
        id: '11111111-1111-4000-a000-000000000004',
        nombre: 'Mariana Gómez',
        telefono: '3206541109',
        rol: 'clienta',
        pin_admin: null,
        notas: 'Baño de acrílico · Francés clásico',
        fecha_registro: new Date(now - 14 * day).toISOString(),
      },
    ],
    sesiones: [
      // Valentina Rojas: 5/5 sesiones sin canjear -> Premio 20% listo para reclamar!
      { id: 's105', usuario_id: '11111111-1111-4000-a000-000000000001', servicio: 'Acrílicas con tip', canjeada: false, fecha_visita: new Date(now - 2 * day).toISOString() },
      { id: 's104', usuario_id: '11111111-1111-4000-a000-000000000001', servicio: 'Pedi Spa', canjeada: false, fecha_visita: new Date(now - 14 * day).toISOString() },
      { id: 's103', usuario_id: '11111111-1111-4000-a000-000000000001', servicio: 'Semipermanente', canjeada: false, fecha_visita: new Date(now - 27 * day).toISOString() },
      { id: 's102', usuario_id: '11111111-1111-4000-a000-000000000001', servicio: 'Acrílicas con tip', canjeada: false, fecha_visita: new Date(now - 40 * day).toISOString() },
      { id: 's101', usuario_id: '11111111-1111-4000-a000-000000000001', servicio: 'Semipermanente', canjeada: false, fecha_visita: new Date(now - 54 * day).toISOString() },

      // Sofía Martínez: 3/5 sesiones sin canjear (lista para registrar nueva sesión hoy)
      { id: 's203', usuario_id: '11111111-1111-4000-a000-000000000002', servicio: 'Semipermanente', canjeada: false, fecha_visita: new Date(now - 4 * day).toISOString() },
      { id: 's202', usuario_id: '11111111-1111-4000-a000-000000000002', servicio: 'Pedi Spa', canjeada: false, fecha_visita: new Date(now - 19 * day).toISOString() },
      { id: 's201', usuario_id: '11111111-1111-4000-a000-000000000002', servicio: 'Semipermanente', canjeada: false, fecha_visita: new Date(now - 36 * day).toISOString() },

      // Isabella Herrera: 2/5 activas (la última hace 1 hora -> ideal para probar regla Anti-Fraude 6h y "Sesiones hoy")
      // + 5 sesiones canjeadas en su ciclo anterior (permanecen en su historial)
      { id: 's307', usuario_id: '11111111-1111-4000-a000-000000000003', servicio: 'Press On', canjeada: false, fecha_visita: new Date(now - 1 * hour).toISOString() },
      { id: 's306', usuario_id: '11111111-1111-4000-a000-000000000003', servicio: 'Semipermanente', canjeada: false, fecha_visita: new Date(now - 15 * day).toISOString() },
      { id: 's305', usuario_id: '11111111-1111-4000-a000-000000000003', servicio: 'Press On', canjeada: true, fecha_visita: new Date(now - 32 * day).toISOString() },
      { id: 's304', usuario_id: '11111111-1111-4000-a000-000000000003', servicio: 'Pedi Spa', canjeada: true, fecha_visita: new Date(now - 46 * day).toISOString() },
      { id: 's303', usuario_id: '11111111-1111-4000-a000-000000000003', servicio: 'Semipermanente', canjeada: true, fecha_visita: new Date(now - 60 * day).toISOString() },
      { id: 's302', usuario_id: '11111111-1111-4000-a000-000000000003', servicio: 'Press On', canjeada: true, fecha_visita: new Date(now - 74 * day).toISOString() },
      { id: 's301', usuario_id: '11111111-1111-4000-a000-000000000003', servicio: 'Semipermanente', canjeada: true, fecha_visita: new Date(now - 86 * day).toISOString() },

      // Mariana Gómez: 1/5 sesión activa
      { id: 's401', usuario_id: '11111111-1111-4000-a000-000000000004', servicio: 'Baño de acrílico', canjeada: false, fecha_visita: new Date(now - 7 * day).toISOString() },
    ],
  };
})(window);
