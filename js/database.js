/**
 * AFIANZA TUS UÑAS — Capa de Datos Full-Stack (Supabase PostgreSQL + RPC Bcrypt PINs)
 *
 * - Todos los PINs (clientas y administrador) se verifican y encriptan con bcrypt en PostgreSQL.
 * - El frontend jamás recibe `pin_hash` ni puede ver el PIN de ninguna usuaria.
 * - Teléfonos y nombres son únicos (distintivo obligatorio).
 * - El número de WhatsApp se lee y modifica en vivo desde `public.configuracion`.
 */
(function initDatabase(global) {
  'use strict';

  const namespace = (global.AfianzaApp = global.AfianzaApp || {});

  let memoryDemoDb = null;

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function generateUuid() {
    if (global.crypto && typeof global.crypto.randomUUID === 'function') {
      return global.crypto.randomUUID();
    }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  function isCloud() {
    return namespace.supabase && namespace.supabase.isCloudConnected();
  }

  function getClient() {
    return namespace.supabase.getClient();
  }

  /* ========================================================================
     Persistent Browser Session Helpers (scoped per active business slug)
     ======================================================================== */

  function getActiveNegocioId() {
    const spa = namespace.getActiveSpa();
    return spa && spa.id ? spa.id : null;
  }

  function getSessionKey() {
    const slug = (namespace.tenant && namespace.tenant.getRequestedSlug()) || 'afianza-tus-unas';
    return `${namespace.config.SESSION_STORAGE_KEY}_${slug}`;
  }

  function saveSession(sessionObj) {
    try {
      global.localStorage.setItem(getSessionKey(), JSON.stringify(sessionObj));
    } catch (_err) {
      // Ignore privacy mode restrictions
    }
  }

  function loadSession() {
    try {
      const raw = global.localStorage.getItem(getSessionKey());
      return raw ? JSON.parse(raw) : null;
    } catch (_err) {
      return null;
    }
  }

  function clearSession() {
    try {
      global.localStorage.removeItem(getSessionKey());
    } catch (_err) {
      // Ignore
    }
  }

  /* ========================================================================
     Local Demo Fallback (only when Supabase is not configured)
     ======================================================================== */

  function getDemoKey() {
    const spa = namespace.getActiveSpa();
    return `${namespace.config.DEMO_DB_PREFIX}_${spa.id}`;
  }

  function loadDemoDb() {
    const key = getDemoKey();
    try {
      const raw = global.localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.usuarios) && Array.isArray(parsed.sesiones)) {
          return parsed;
        }
      }
      const seeded = clone(namespace.demoSeed);
      saveDemoDb(seeded);
      return seeded;
    } catch (_err) {
      if (!memoryDemoDb) memoryDemoDb = clone(namespace.demoSeed);
      return clone(memoryDemoDb);
    }
  }

  function saveDemoDb(db) {
    memoryDemoDb = clone(db);
    try {
      global.localStorage.setItem(getDemoKey(), JSON.stringify(db));
    } catch (_err) {
      // Ignore
    }
  }

  /* ========================================================================
     Anti-Fraud & Profile Enrichment Helpers
     ======================================================================== */

  function computeAntiFraudStatus(sessionsDesc) {
    const spa = namespace.getActiveSpa();
    const cooldownMs = spa.antiFraudHours * 3600000;
    const latest = sessionsDesc && sessionsDesc.length > 0 ? sessionsDesc[0] : null;

    if (!latest || !latest.fecha_visita) {
      return { blocked: false, remainingMs: 0, elapsedMs: Infinity, lastVisitAt: null };
    }

    const lastMs = new Date(latest.fecha_visita).getTime();
    const elapsedMs = Date.now() - lastMs;
    const blocked = elapsedMs >= 0 && elapsedMs < cooldownMs;

    return {
      blocked,
      remainingMs: blocked ? cooldownMs - elapsedMs : 0,
      elapsedMs,
      lastVisitAt: latest.fecha_visita,
    };
  }

  function enrichClientWithSessions(userRow, allUserSessions) {
    const spa = namespace.getActiveSpa();
    const sorted = (allUserSessions || [])
      .slice()
      .sort((a, b) => new Date(b.fecha_visita).getTime() - new Date(a.fecha_visita).getTime());

    const activeSessions = sorted.filter((s) => !s.canjeada);
    const redeemedSessions = sorted.filter((s) => s.canjeada);
    const activeCount = activeSessions.length;
    const rewardsCompleted = Math.floor(redeemedSessions.length / spa.stampsPerCycle);
    const antiFraud = computeAntiFraudStatus(sorted);

    return {
      ...userRow,
      telefonoDisplay: namespace.validation.formatPhoneDisplay(userRow.telefono),
      sesiones: sorted,
      activeCount,
      canRedeem: activeCount >= spa.stampsPerCycle,
      totalSessions: sorted.length,
      rewardsCompleted,
      lastVisitAt: sorted[0] ? sorted[0].fecha_visita : null,
      antiFraud,
    };
  }

  /* ========================================================================
     1. Client Phone Check, Registration & PIN Login (RPC Bcrypt)
     ======================================================================== */

  async function checkClientPhone(telefono) {
    const canonicalPhone = namespace.validation.normalizePhoneDigits(telefono);

    if (isCloud()) {
      const { data, error } = await getClient().rpc('rpc_check_phone', {
        p_telefono: canonicalPhone,
        p_negocio_id: getActiveNegocioId(),
      });

      if (error) {
        return { ok: false, error: `Error verificando celular: ${error.message}` };
      }

      return { ok: true, status: data };
    }

    const db = loadDemoDb();
    const existing = db.usuarios.find((u) => u.telefono === canonicalPhone);
    if (!existing) {
      return { ok: true, status: { exists: false, is_admin: false, has_pin: false, nombre: '' } };
    }
    return {
      ok: true,
      status: {
        exists: true,
        is_admin: existing.rol === 'admin',
        has_pin: Boolean(existing.pin_hash),
        nombre: existing.nombre || '',
      },
    };
  }

  async function registerClientWithPin({ nombre, telefono, pin }) {
    const canonicalPhone = namespace.validation.normalizePhoneDigits(telefono);
    const cleanName = namespace.validation.sanitizeName(nombre);
    const cleanPin = String(pin || '').replace(/\D/g, '');

    if (isCloud()) {
      const { data, error } = await getClient().rpc('rpc_register_client', {
        p_nombre: cleanName,
        p_telefono: canonicalPhone,
        p_pin: cleanPin,
        p_negocio_id: getActiveNegocioId(),
      });

      if (error) {
        return { ok: false, error: `No pudimos completar tu registro: ${error.message}` };
      }

      if (!data || !data.ok) {
        return { ok: false, code: data?.code, error: data?.error || 'No se pudo registrar la cuenta.' };
      }

      saveSession({ userId: data.user.id, rol: 'clienta', telefono: data.user.telefono });
      return { ok: true, user: data.user };
    }

    // Demo fallback
    const db = loadDemoDb();
    if (db.usuarios.some((u) => u.telefono === canonicalPhone)) {
      return { ok: false, code: 'DUPLICATE_PHONE', error: 'Este número de celular ya está registrado.' };
    }
    if (db.usuarios.some((u) => (u.nombre || '').trim().toLowerCase() === cleanName.toLowerCase())) {
      return {
        ok: false,
        code: 'DUPLICATE_NAME',
        error: 'Ya existe una clienta con ese nombre. Agrega un apellido o distintivo.',
      };
    }
    const created = {
      id: generateUuid(),
      nombre: cleanName,
      telefono: canonicalPhone,
      rol: 'clienta',
      pin_hash: cleanPin,
      notas: '',
      fecha_registro: new Date().toISOString(),
    };
    db.usuarios.unshift(created);
    saveDemoDb(db);
    saveSession({ userId: created.id, rol: 'clienta', telefono: created.telefono });
    return { ok: true, user: clone(created) };
  }

  async function loginClientWithPin({ telefono, pin }) {
    const canonicalPhone = namespace.validation.normalizePhoneDigits(telefono);
    const cleanPin = String(pin || '').replace(/\D/g, '');

    if (isCloud()) {
      const { data, error } = await getClient().rpc('rpc_login_client', {
        p_telefono: canonicalPhone,
        p_pin: cleanPin,
        p_negocio_id: getActiveNegocioId(),
      });

      if (error) {
        return { ok: false, error: `Error al iniciar sesión: ${error.message}` };
      }

      if (!data || !data.ok) {
        return { ok: false, error: data?.error || 'PIN personal incorrecto.' };
      }

      saveSession({ userId: data.user.id, rol: 'clienta', telefono: data.user.telefono });
      return { ok: true, user: data.user, pinInitialized: Boolean(data.pin_initialized) };
    }

    const db = loadDemoDb();
    const user = db.usuarios.find((u) => u.telefono === canonicalPhone && u.rol === 'clienta');
    if (!user) return { ok: false, error: 'Cuenta no encontrada.' };

    if (!user.pin_hash) {
      user.pin_hash = cleanPin;
      saveDemoDb(db);
      saveSession({ userId: user.id, rol: 'clienta', telefono: user.telefono });
      return { ok: true, user: clone(user), pinInitialized: true };
    }

    if (user.pin_hash !== cleanPin) {
      return { ok: false, error: 'PIN personal incorrecto.' };
    }

    saveSession({ userId: user.id, rol: 'clienta', telefono: user.telefono });
    return { ok: true, user: clone(user), pinInitialized: false };
  }

  async function changeClientOwnPin({ userId, currentPin, newPin }) {
    const cleanCurrent = String(currentPin || '').replace(/\D/g, '');
    const cleanNew = String(newPin || '').replace(/\D/g, '');

    if (isCloud()) {
      const { data, error } = await getClient().rpc('rpc_change_client_pin', {
        p_user_id: userId,
        p_current_pin: cleanCurrent,
        p_new_pin: cleanNew,
      });

      if (error) {
        return { ok: false, error: `No se pudo actualizar tu PIN: ${error.message}` };
      }
      if (!data || !data.ok) {
        return { ok: false, error: data?.error || 'No se pudo cambiar el PIN.' };
      }
      return { ok: true };
    }

    const db = loadDemoDb();
    const user = db.usuarios.find((u) => u.id === userId && u.rol === 'clienta');
    if (!user) return { ok: false, error: 'Perfil no encontrado.' };
    if (user.pin_hash && user.pin_hash !== cleanCurrent) {
      return { ok: false, error: 'Tu PIN actual no coincide.' };
    }
    user.pin_hash = cleanNew;
    saveDemoDb(db);
    return { ok: true };
  }

  /* ========================================================================
     2. Admin Authentication & Own PIN Rotation (RPC Bcrypt)
     ======================================================================== */

  async function authenticateAdmin({ telefono, pin }) {
    const canonicalPhone = namespace.validation.normalizePhoneDigits(telefono);
    const cleanPin = String(pin || '').replace(/\D/g, '');

    if (isCloud()) {
      const { data, error } = await getClient().rpc('rpc_login_admin', {
        p_telefono: canonicalPhone,
        p_pin: cleanPin,
        p_negocio_id: getActiveNegocioId(),
      });

      if (error) {
        return { ok: false, error: `Error de conexión: ${error.message}` };
      }

      if (!data || !data.ok) {
        return { ok: false, error: data?.error || 'Teléfono o PIN de administrador incorrectos.' };
      }

      saveSession({
        userId: data.admin.id,
        rol: data.admin.rol || 'admin',
        telefono: data.admin.telefono,
      });
      return { ok: true, admin: data.admin };
    }

    return { ok: false, error: 'La autenticación de administrador requiere conexión a la base de datos.' };
  }

  async function changeAdminOwnPin({ adminId, currentPin, newPin }) {
    const cleanCurrent = String(currentPin || '').replace(/\D/g, '');
    const cleanNew = String(newPin || '').replace(/\D/g, '');

    if (isCloud()) {
      const { data, error } = await getClient().rpc('rpc_admin_change_own_pin', {
        p_admin_id: adminId,
        p_current_pin: cleanCurrent,
        p_new_pin: cleanNew,
      });

      if (error) return { ok: false, error: error.message };
      if (!data || !data.ok) return { ok: false, error: data?.error || 'No se pudo cambiar el PIN.' };
      return { ok: true };
    }

    return { ok: false, error: 'Requiere conexión activa a la base de datos.' };
  }

  /* ========================================================================
     3. Dynamic App Configuration (WhatsApp Number + Discount Percentage)
     ======================================================================== */

  function parseDiscountPercent(rawVal, fallback) {
    const parsed = Number.parseInt(String(rawVal || '').replace(/\D/g, ''), 10);
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > 100) {
      return fallback;
    }
    return parsed;
  }

  async function getAppSettings() {
    const spa = namespace.getActiveSpa();
    const defaults = {
      whatsappPhone: spa.defaultWhatsappPhone,
      discountPercent: spa.discountPercent,
    };

    if (isCloud()) {
      const negId = getActiveNegocioId();
      if (negId) {
        const { data, error } = await getClient()
          .from('negocios')
          .select('whatsapp_telefono, descuento_porcentaje')
          .eq('id', negId)
          .maybeSingle();

        if (!error && data) {
          return {
            whatsappPhone: data.whatsapp_telefono
              ? namespace.validation.normalizeWhatsAppPhone(data.whatsapp_telefono)
              : defaults.whatsappPhone,
            discountPercent: parseDiscountPercent(data.descuento_porcentaje, defaults.discountPercent),
          };
        }
      }
      return defaults;
    }

    const db = loadDemoDb();
    const cfg = db.configuracion || {};
    return {
      whatsappPhone: cfg.whatsapp_telefono || defaults.whatsappPhone,
      discountPercent: parseDiscountPercent(cfg.descuento_porcentaje, defaults.discountPercent),
    };
  }

  async function getWhatsAppPhone() {
    const settings = await getAppSettings();
    return settings.whatsappPhone;
  }

  async function updateWhatsAppPhone(rawPhone, adminId) {
    const check = namespace.validation.validateWhatsAppPhone(rawPhone);
    if (!check.valid) return { ok: false, error: check.message };

    if (isCloud()) {
      const { data, error } = await getClient().rpc('rpc_business_update_settings', {
        p_admin_id: adminId,
        p_negocio_id: getActiveNegocioId(),
        p_whatsapp: check.digits,
        p_descuento: null,
      });

      if (error) return { ok: false, error: `No se pudo guardar el WhatsApp: ${error.message}` };
      if (!data || !data.ok) return { ok: false, error: data?.error || 'No se pudo actualizar.' };
      return { ok: true, digits: check.digits, display: check.display };
    }

    const db = loadDemoDb();
    db.configuracion = db.configuracion || {};
    db.configuracion.whatsapp_telefono = check.digits;
    saveDemoDb(db);
    return { ok: true, digits: check.digits, display: check.display };
  }

  async function updateDiscountPercent(rawValue, adminId) {
    const parsed = Number.parseInt(String(rawValue || '').replace(/\D/g, ''), 10);
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > 100) {
      return {
        ok: false,
        error: 'Ingresa un porcentaje de descuento válido entre 1% y 100%.',
      };
    }

    if (isCloud()) {
      const { data, error } = await getClient().rpc('rpc_business_update_settings', {
        p_admin_id: adminId,
        p_negocio_id: getActiveNegocioId(),
        p_whatsapp: null,
        p_descuento: parsed,
      });

      if (error) return { ok: false, error: `No se pudo guardar el descuento: ${error.message}` };
      if (!data || !data.ok) return { ok: false, error: data?.error || 'No se pudo actualizar.' };
      return { ok: true, percent: parsed };
    }

    const db = loadDemoDb();
    db.configuracion = db.configuracion || {};
    db.configuracion.descuento_porcentaje = String(parsed);
    saveDemoDb(db);
    return { ok: true, percent: parsed };
  }

  /* ========================================================================
     4. Read-Only Client Profile & Visit History
     ======================================================================== */

  async function getClientProfile(usuarioId) {
    if (isCloud()) {
      const sb = getClient();
      const [{ data: user, error: userErr }, { data: sessions, error: sesErr }] = await Promise.all([
        sb
          .from('usuarios')
          .select('id, nombre, telefono, rol, notas, fecha_registro')
          .eq('id', usuarioId)
          .maybeSingle(),
        sb
          .from('sesiones')
          .select('id, usuario_id, servicio, canjeada, fecha_visita')
          .eq('usuario_id', usuarioId)
          .order('fecha_visita', { ascending: false }),
      ]);

      if (userErr || sesErr || !user) {
        return { ok: false, error: (userErr || sesErr)?.message || 'No se encontró tu perfil.' };
      }

      return { ok: true, profile: enrichClientWithSessions(user, sessions || []) };
    }

    const db = loadDemoDb();
    const user = db.usuarios.find((u) => u.id === usuarioId && u.rol === 'clienta');
    if (!user) return { ok: false, error: 'No se encontró tu perfil.' };

    const sessions = db.sesiones.filter((s) => s.usuario_id === usuarioId);
    return { ok: true, profile: enrichClientWithSessions(clone(user), clone(sessions)) };
  }

  /* ========================================================================
     5. Admin Dashboard Snapshot & Live QR Lookup
     ======================================================================== */

  async function getAdminDashboardData() {
    let clientUsers = [];
    let allSessions = [];

    if (isCloud()) {
      const sb = getClient();
      const negId = getActiveNegocioId();
      let uQuery = sb
        .from('usuarios')
        .select('id, negocio_id, nombre, telefono, rol, notas, fecha_registro')
        .eq('rol', 'clienta')
        .order('fecha_registro', { ascending: false });

      let sQuery = sb
        .from('sesiones')
        .select('id, negocio_id, usuario_id, servicio, canjeada, fecha_visita')
        .order('fecha_visita', { ascending: false });

      if (negId) {
        uQuery = uQuery.eq('negocio_id', negId);
        sQuery = sQuery.eq('negocio_id', negId);
      }

      const [{ data: users, error: uErr }, { data: sessions, error: sErr }] = await Promise.all([
        uQuery,
        sQuery,
      ]);

      if (uErr || sErr) {
        return { ok: false, error: (uErr || sErr).message };
      }

      clientUsers = users || [];
      allSessions = sessions || [];
    } else {
      const db = loadDemoDb();
      clientUsers = clone(db.usuarios.filter((u) => u.rol === 'clienta'));
      allSessions = clone(db.sesiones);
    }

    const sessionsByUser = new Map();
    allSessions.forEach((ses) => {
      if (!sessionsByUser.has(ses.usuario_id)) sessionsByUser.set(ses.usuario_id, []);
      sessionsByUser.get(ses.usuario_id).push(ses);
    });

    const clients = clientUsers
      .map((u) => enrichClientWithSessions(u, sessionsByUser.get(u.id) || []))
      .sort((a, b) => {
        const dA = new Date(a.lastVisitAt || a.fecha_registro || 0).getTime();
        const dB = new Date(b.lastVisitAt || b.fecha_registro || 0).getTime();
        return dB - dA;
      });

    const today = new Date();
    const sessionsToday = allSessions.filter((s) =>
      namespace.validation.isSameLocalDay(s.fecha_visita, today)
    ).length;

    const pendingRewards = clients.filter((c) => c.canRedeem).length;

    return {
      ok: true,
      kpis: {
        totalClients: clients.length,
        sessionsToday,
        pendingRewards,
      },
      clients,
    };
  }

  async function findClientByQrPayload(parsed) {
    if (!parsed || (!parsed.id && !parsed.telefono)) {
      return { ok: false, error: 'Código QR inválido.' };
    }

    if (isCloud()) {
      const sb = getClient();
      const negId = getActiveNegocioId();
      let query = sb
        .from('usuarios')
        .select('id, negocio_id, nombre, telefono, rol, notas, fecha_registro')
        .eq('rol', 'clienta');

      if (negId) {
        query = query.eq('negocio_id', negId);
      }

      if (parsed.id) {
        query = query.eq('id', parsed.id);
      } else {
        query = query.eq('telefono', parsed.telefono);
      }

      const { data: user, error } = await query.maybeSingle();
      if (error) return { ok: false, error: `Error buscando clienta: ${error.message}` };
      if (!user) return { ok: false, error: 'No encontramos una clienta registrada con ese código QR.' };

      const profRes = await getClientProfile(user.id);
      if (!profRes.ok) return { ok: false, error: profRes.error };
      return { ok: true, client: profRes.profile };
    }

    const db = loadDemoDb();
    const user = db.usuarios.find(
      (u) =>
        u.rol === 'clienta' &&
        ((parsed.id && u.id === parsed.id) || (parsed.telefono && u.telefono === parsed.telefono))
    );
    if (!user) return { ok: false, error: 'No encontramos una clienta registrada con ese código QR.' };

    const sessions = db.sesiones.filter((s) => s.usuario_id === user.id);
    return { ok: true, client: enrichClientWithSessions(clone(user), clone(sessions)) };
  }

  /* ========================================================================
     6. Register New Session (with 6h Anti-Fraud) & Redeem 20% Discount
     ======================================================================== */

  async function registerSession({ usuarioId, servicio }) {
    const spa = namespace.getActiveSpa();
    const cleanService = String(servicio || '').trim() || namespace.getServices()[0];

    const profRes = await getClientProfile(usuarioId);
    if (!profRes.ok) return { ok: false, error: profRes.error };

    const client = profRes.profile;

    if (client.antiFraud.blocked) {
      const elapsedTxt = namespace.validation.formatDurationShort(client.antiFraud.elapsedMs);
      const remainTxt = namespace.validation.formatDurationShort(client.antiFraud.remainingMs);
      const label = client.nombre || client.telefonoDisplay;
      return {
        ok: false,
        code: 'ANTI_FRAUD',
        error: `Bloqueo anti-fraude (${spa.antiFraudHours} h): ${label} ya recibió una sesión hace ${elapsedTxt}. Podrás registrar otra en ${remainTxt}.`,
      };
    }

    if (client.activeCount >= spa.stampsPerCycle) {
      return {
        ok: false,
        code: 'CYCLE_FULL',
        error: `Esta clienta ya completó ${spa.stampsPerCycle}/${spa.stampsPerCycle} sesiones. Aplica su descuento y reinicia el ciclo primero.`,
      };
    }

    const nowIso = new Date().toISOString();

    if (isCloud()) {
      const { data: inserted, error } = await getClient()
        .from('sesiones')
        .insert({
          negocio_id: getActiveNegocioId(),
          usuario_id: usuarioId,
          servicio: cleanService,
          canjeada: false,
          fecha_visita: nowIso,
        })
        .select('id, negocio_id, usuario_id, servicio, canjeada, fecha_visita')
        .single();

      if (error) {
        if (String(error.message || '').includes('ANTI_FRAUD_6H')) {
          return {
            ok: false,
            code: 'ANTI_FRAUD',
            error: `Bloqueo anti-fraude: esta clienta ya recibió una sesión en las últimas ${spa.antiFraudHours} horas.`,
          };
        }
        return { ok: false, error: `No se pudo registrar la sesión: ${error.message}` };
      }

      const refreshed = await getClientProfile(usuarioId);
      return {
        ok: true,
        session: inserted,
        client: refreshed.ok ? refreshed.profile : null,
        unlockedReward: refreshed.ok ? refreshed.profile.canRedeem : false,
      };
    }

    const db = loadDemoDb();
    const newSession = {
      id: generateUuid(),
      usuario_id: usuarioId,
      servicio: cleanService,
      canjeada: false,
      fecha_visita: nowIso,
    };
    db.sesiones.unshift(newSession);
    saveDemoDb(db);

    const refreshed = await getClientProfile(usuarioId);
    return {
      ok: true,
      session: newSession,
      client: refreshed.ok ? refreshed.profile : null,
      unlockedReward: refreshed.ok ? refreshed.profile.canRedeem : false,
    };
  }

  async function redeemDiscountAndResetCycle(usuarioId) {
    const spa = namespace.getActiveSpa();
    const profRes = await getClientProfile(usuarioId);
    if (!profRes.ok) return { ok: false, error: profRes.error };

    const unredeemed = profRes.profile.sesiones
      .filter((s) => !s.canjeada)
      .slice(0, spa.stampsPerCycle);

    if (unredeemed.length < spa.stampsPerCycle) {
      return {
        ok: false,
        error: `Aún faltan sesiones para completar ${spa.stampsPerCycle}/${spa.stampsPerCycle}.`,
      };
    }

    const idsToMark = unredeemed.map((s) => s.id);

    if (isCloud()) {
      const { error } = await getClient()
        .from('sesiones')
        .update({ canjeada: true })
        .in('id', idsToMark);

      if (error) {
        return { ok: false, error: `No se pudo aplicar el canje: ${error.message}` };
      }
    } else {
      const db = loadDemoDb();
      const idSet = new Set(idsToMark);
      db.sesiones.forEach((s) => {
        if (idSet.has(s.id)) s.canjeada = true;
      });
      saveDemoDb(db);
    }

    const refreshed = await getClientProfile(usuarioId);
    return { ok: true, client: refreshed.ok ? refreshed.profile : null };
  }

  /* ========================================================================
     7. Admin CRUD: Save Client (Create/Edit + Blind PIN Reset) & Delete
     ======================================================================== */

  async function saveClientAdmin({ adminId, clientId, nombre, telefono, notas = '', newPin = '' }) {
    const canonicalPhone = namespace.validation.normalizePhoneDigits(telefono);
    const cleanName = namespace.validation.sanitizeName(nombre);
    const cleanNotes = namespace.validation.sanitizeNotes(notas);
    const cleanPin = String(newPin || '').replace(/\D/g, '');

    if (isCloud()) {
      const { data, error } = await getClient().rpc('rpc_admin_save_client', {
        p_admin_id: adminId,
        p_client_id: clientId || null,
        p_nombre: cleanName,
        p_telefono: canonicalPhone,
        p_notas: cleanNotes,
        p_new_pin: cleanPin || null,
        p_negocio_id: getActiveNegocioId(),
      });

      if (error) return { ok: false, error: error.message };
      if (!data || !data.ok) {
        return { ok: false, code: data?.code, error: data?.error || 'No se pudo guardar la clienta.' };
      }

      const refreshed = await getClientProfile(data.user.id);
      return {
        ok: true,
        pinUpdated: Boolean(data.pin_updated),
        client: refreshed.ok ? refreshed.profile : enrichClientWithSessions(data.user, []),
      };
    }

    const db = loadDemoDb();
    if (!clientId) {
      if (db.usuarios.some((u) => u.telefono === canonicalPhone)) {
        return { ok: false, code: 'DUPLICATE_PHONE', error: 'Ya existe una cuenta con ese celular.' };
      }
      if (db.usuarios.some((u) => (u.nombre || '').trim().toLowerCase() === cleanName.toLowerCase())) {
        return { ok: false, code: 'DUPLICATE_NAME', error: 'Ya existe una clienta con ese nombre.' };
      }
      const created = {
        id: generateUuid(),
        nombre: cleanName,
        telefono: canonicalPhone,
        rol: 'clienta',
        notas: cleanNotes,
        pin_hash: cleanPin || null,
        fecha_registro: new Date().toISOString(),
      };
      db.usuarios.unshift(created);
      saveDemoDb(db);
      return { ok: true, pinUpdated: Boolean(cleanPin), client: enrichClientWithSessions(clone(created), []) };
    }

    if (db.usuarios.some((u) => u.id !== clientId && u.telefono === canonicalPhone)) {
      return { ok: false, code: 'DUPLICATE_PHONE', error: 'Ese celular ya pertenece a otra clienta.' };
    }
    if (
      db.usuarios.some(
        (u) => u.id !== clientId && (u.nombre || '').trim().toLowerCase() === cleanName.toLowerCase()
      )
    ) {
      return { ok: false, code: 'DUPLICATE_NAME', error: 'Ya existe otra clienta con ese nombre.' };
    }

    const target = db.usuarios.find((u) => u.id === clientId && u.rol === 'clienta');
    if (!target) return { ok: false, error: 'Clienta no encontrada.' };
    target.nombre = cleanName;
    target.telefono = canonicalPhone;
    target.notas = cleanNotes;
    if (cleanPin) target.pin_hash = cleanPin;
    saveDemoDb(db);

    const refreshed = await getClientProfile(clientId);
    return {
      ok: true,
      pinUpdated: Boolean(cleanPin),
      client: refreshed.ok ? refreshed.profile : enrichClientWithSessions(clone(target), []),
    };
  }

  async function deleteClientAdmin(usuarioId) {
    if (isCloud()) {
      const { error } = await getClient()
        .from('usuarios')
        .delete()
        .eq('id', usuarioId)
        .eq('rol', 'clienta');
      if (error) return { ok: false, error: error.message };
      return { ok: true };
    }

    const db = loadDemoDb();
    const target = db.usuarios.find((u) => u.id === usuarioId && u.rol === 'clienta');
    if (!target) return { ok: false, error: 'Clienta no encontrada.' };

    db.usuarios = db.usuarios.filter((u) => u.id !== usuarioId);
    db.sesiones = db.sesiones.filter((s) => s.usuario_id !== usuarioId);
    saveDemoDb(db);
    return { ok: true, deleted: target };
  }

  namespace.db = {
    isCloud,
    saveSession,
    loadSession,
    clearSession,
    checkClientPhone,
    registerClientWithPin,
    loginClientWithPin,
    changeClientOwnPin,
    authenticateAdmin,
    changeAdminOwnPin,
    getAppSettings,
    getWhatsAppPhone,
    updateWhatsAppPhone,
    updateDiscountPercent,
    getClientProfile,
    getAdminDashboardData,
    findClientByQrPayload,
    registerSession,
    redeemDiscountAndResetCycle,
    saveClientAdmin,
    deleteClientAdmin,
  };
})(window);
