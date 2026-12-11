/**
 * AFIANZA TUS UÑAS — Capa de Datos Full-Stack (Supabase PostgreSQL + Modo Demo Local)
 *
 * Opera con las tablas exactas `usuarios` y `sesiones` en Supabase cuando
 * VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY están configuradas.
 * Mientras no se peguen credenciales, utiliza un espejo relacional idéntico en localStorage
 * para que toda la app pueda probarse de inmediato sin errores.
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
     Persistent Browser Session Helpers
     ======================================================================== */

  function saveSession(sessionObj) {
    try {
      global.localStorage.setItem(namespace.config.SESSION_STORAGE_KEY, JSON.stringify(sessionObj));
    } catch (_err) {
      // Ignore privacy mode restrictions
    }
  }

  function loadSession() {
    try {
      const raw = global.localStorage.getItem(namespace.config.SESSION_STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_err) {
      return null;
    }
  }

  function clearSession() {
    try {
      global.localStorage.removeItem(namespace.config.SESSION_STORAGE_KEY);
    } catch (_err) {
      // Ignore
    }
  }

  /* ========================================================================
     Local Demo Mirror (exact `usuarios` & `sesiones` tables)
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
      // Ignore quota errors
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
     1. Client Login / Auto-Registration (`usuarios`)
     ======================================================================== */

  async function loginOrRegisterClient({ nombre, telefono }) {
    const canonicalPhone = namespace.validation.normalizePhoneDigits(telefono);
    const cleanName = namespace.validation.sanitizeName(nombre);

    if (isCloud()) {
      const sb = getClient();
      const { data: existing, error: findError } = await sb
        .from('usuarios')
        .select('id, nombre, telefono, rol, notas, fecha_registro')
        .eq('telefono', canonicalPhone)
        .maybeSingle();

      if (findError) {
        return { ok: false, error: `Error consultando Supabase: ${findError.message}` };
      }

      if (existing) {
        if (existing.rol === 'admin') {
          return {
            ok: false,
            error: 'Este número pertenece a una cuenta administradora. Usa "¿Eres Manicurista? Acceso admin".',
          };
        }

        // Fill in name once if previously empty
        if (cleanName && !existing.nombre) {
          await sb.from('usuarios').update({ nombre: cleanName }).eq('id', existing.id);
          existing.nombre = cleanName;
        }

        saveSession({ userId: existing.id, rol: 'clienta', telefono: existing.telefono });
        return { ok: true, user: existing, isNew: false };
      }

      const { data: created, error: insertError } = await sb
        .from('usuarios')
        .insert({
          nombre: cleanName,
          telefono: canonicalPhone,
          rol: 'clienta',
        })
        .select('id, nombre, telefono, rol, notas, fecha_registro')
        .single();

      if (insertError) {
        return { ok: false, error: `No pudimos crear tu cuenta: ${insertError.message}` };
      }

      saveSession({ userId: created.id, rol: 'clienta', telefono: created.telefono });
      return { ok: true, user: created, isNew: true };
    }

    // Local Demo Mode
    const db = loadDemoDb();
    const existing = db.usuarios.find((u) => u.telefono === canonicalPhone);

    if (existing) {
      if (existing.rol === 'admin') {
        return {
          ok: false,
          error: 'Este número pertenece a una cuenta administradora. Usa "¿Eres Manicurista? Acceso admin".',
        };
      }
      if (cleanName && !existing.nombre) {
        existing.nombre = cleanName;
        saveDemoDb(db);
      }
      saveSession({ userId: existing.id, rol: 'clienta', telefono: existing.telefono });
      return { ok: true, user: clone(existing), isNew: false };
    }

    const created = {
      id: generateUuid(),
      nombre: cleanName,
      telefono: canonicalPhone,
      rol: 'clienta',
      pin_admin: null,
      notas: '',
      fecha_registro: new Date().toISOString(),
    };
    db.usuarios.unshift(created);
    saveDemoDb(db);
    saveSession({ userId: created.id, rol: 'clienta', telefono: created.telefono });
    return { ok: true, user: clone(created), isNew: true };
  }

  /* ========================================================================
     2. Admin Authentication (Phone + PIN against `usuarios` where rol='admin')
     ======================================================================== */

  async function authenticateAdmin({ telefono, pin }) {
    const canonicalPhone = namespace.validation.normalizePhoneDigits(telefono);
    const cleanPin = String(pin || '').replace(/\D/g, '');

    if (isCloud()) {
      const sb = getClient();
      const { data: adminUser, error } = await sb
        .from('usuarios')
        .select('id, nombre, telefono, rol, pin_admin')
        .eq('telefono', canonicalPhone)
        .eq('rol', 'admin')
        .maybeSingle();

      if (error) {
        return { ok: false, error: `Error de conexión con Supabase: ${error.message}` };
      }

      if (!adminUser || String(adminUser.pin_admin || '') !== cleanPin) {
        return { ok: false, error: 'Teléfono o PIN de administrador incorrectos.' };
      }

      saveSession({ userId: adminUser.id, rol: 'admin', telefono: adminUser.telefono });
      return { ok: true, admin: adminUser };
    }

    // Local Demo Mode
    const db = loadDemoDb();
    const adminUser = db.usuarios.find(
      (u) => u.rol === 'admin' && u.telefono === canonicalPhone && String(u.pin_admin || '') === cleanPin
    );

    if (!adminUser) {
      return { ok: false, error: 'Teléfono o PIN de administrador incorrectos.' };
    }

    saveSession({ userId: adminUser.id, rol: 'admin', telefono: adminUser.telefono });
    return { ok: true, admin: clone(adminUser) };
  }

  /* ========================================================================
     3. Read-Only Client Profile & Visit History (for Client Panel)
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

    // Local Demo Mode
    const db = loadDemoDb();
    const user = db.usuarios.find((u) => u.id === usuarioId && u.rol === 'clienta');
    if (!user) return { ok: false, error: 'No se encontró tu perfil.' };

    const sessions = db.sesiones.filter((s) => s.usuario_id === usuarioId);
    return { ok: true, profile: enrichClientWithSessions(clone(user), clone(sessions)) };
  }

  /**
   * Optional profile name update ONLY when client logged in with empty name.
   * Never touches `sesiones` or counters!
   */
  async function updateOwnClientName(usuarioId, nombre) {
    const cleanName = namespace.validation.sanitizeName(nombre);
    if (isCloud()) {
      const { error } = await getClient()
        .from('usuarios')
        .update({ nombre: cleanName })
        .eq('id', usuarioId)
        .eq('rol', 'clienta');
      if (error) return { ok: false, error: error.message };
      return { ok: true };
    }

    const db = loadDemoDb();
    const user = db.usuarios.find((u) => u.id === usuarioId && u.rol === 'clienta');
    if (!user) return { ok: false, error: 'Perfil no encontrado.' };
    user.nombre = cleanName;
    saveDemoDb(db);
    return { ok: true };
  }

  /* ========================================================================
     4. Admin Dashboard Snapshot (KPIs + Enriched Clients List)
     ======================================================================== */

  async function getAdminDashboardData() {
    let clientUsers = [];
    let allSessions = [];

    if (isCloud()) {
      const sb = getClient();
      const [{ data: users, error: uErr }, { data: sessions, error: sErr }] = await Promise.all([
        sb
          .from('usuarios')
          .select('id, nombre, telefono, rol, notas, fecha_registro')
          .eq('rol', 'clienta')
          .order('fecha_registro', { ascending: false }),
        sb
          .from('sesiones')
          .select('id, usuario_id, servicio, canjeada, fecha_visita')
          .order('fecha_visita', { ascending: false }),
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

    // Group sessions by usuario_id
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

  /* ========================================================================
     5. Admin Action: Register New Session (with 6-Hour Anti-Fraud Rule!)
     ======================================================================== */

  async function registerSession({ usuarioId, servicio }) {
    const spa = namespace.getActiveSpa();
    const cleanService = String(servicio || '').trim() || namespace.config.SERVICES[0];

    // Re-fetch latest client sessions to enforce real-time 6h anti-fraud & 5-session cap
    const profRes = await getClientProfile(usuarioId);
    if (!profRes.ok) return { ok: false, error: profRes.error };

    const client = profRes.profile;

    // Anti-Fraud Check (6 hours)
    if (client.antiFraud.blocked) {
      const elapsedTxt = namespace.validation.formatDurationShort(client.antiFraud.elapsedMs);
      const remainTxt = namespace.validation.formatDurationShort(client.antiFraud.remainingMs);
      const label = client.nombre || client.telefonoDisplay;
      return {
        ok: false,
        code: 'ANTI_FRAUD',
        error: `Bloqueo anti-fraude (6 h): ${label} ya recibió una sesión hace ${elapsedTxt}. Podrás registrar otra en ${remainTxt}.`,
      };
    }

    // Prevent exceeding 5/5 before redeeming
    if (client.activeCount >= spa.stampsPerCycle) {
      return {
        ok: false,
        code: 'CYCLE_FULL',
        error: 'Esta clienta ya completó 5/5 sesiones. Aplica el descuento del 20% y reinicia el ciclo primero.',
      };
    }

    const nowIso = new Date().toISOString();

    if (isCloud()) {
      const { data: inserted, error } = await getClient()
        .from('sesiones')
        .insert({
          usuario_id: usuarioId,
          servicio: cleanService,
          canjeada: false,
          fecha_visita: nowIso,
        })
        .select('id, usuario_id, servicio, canjeada, fecha_visita')
        .single();

      if (error) {
        if (String(error.message || '').includes('ANTI_FRAUD_6H')) {
          return {
            ok: false,
            code: 'ANTI_FRAUD',
            error: 'Bloqueo anti-fraude: esta clienta ya recibió una sesión en las últimas 6 horas.',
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

    // Local Demo Mode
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

  /* ========================================================================
     6. Admin Action: Redeem 20% Discount & Reset Cycle (marks 5 sessions canjeada=true)
     ======================================================================== */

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
     7. Admin CRUD: Create / Update / Delete Clients ("Administrar Clientas")
     ======================================================================== */

  async function createClientAdmin({ nombre, telefono, notas = '' }) {
    const canonicalPhone = namespace.validation.normalizePhoneDigits(telefono);
    const cleanName = namespace.validation.sanitizeName(nombre);
    const cleanNotes = namespace.validation.sanitizeNotes(notas);

    if (isCloud()) {
      const sb = getClient();
      const { data: dup } = await sb
        .from('usuarios')
        .select('id')
        .eq('telefono', canonicalPhone)
        .maybeSingle();

      if (dup) {
        return { ok: false, error: 'Ya existe un usuario registrado con ese número de celular.' };
      }

      const { data: created, error } = await sb
        .from('usuarios')
        .insert({
          nombre: cleanName,
          telefono: canonicalPhone,
          rol: 'clienta',
          notas: cleanNotes,
        })
        .select('id, nombre, telefono, rol, notas, fecha_registro')
        .single();

      if (error) return { ok: false, error: error.message };
      return { ok: true, client: enrichClientWithSessions(created, []) };
    }

    const db = loadDemoDb();
    if (db.usuarios.some((u) => u.telefono === canonicalPhone)) {
      return { ok: false, error: 'Ya existe un usuario registrado con ese número de celular.' };
    }

    const created = {
      id: generateUuid(),
      nombre: cleanName,
      telefono: canonicalPhone,
      rol: 'clienta',
      pin_admin: null,
      notas: cleanNotes,
      fecha_registro: new Date().toISOString(),
    };
    db.usuarios.unshift(created);
    saveDemoDb(db);
    return { ok: true, client: enrichClientWithSessions(clone(created), []) };
  }

  async function updateClientAdmin(usuarioId, { nombre, telefono, notas }) {
    const canonicalPhone = namespace.validation.normalizePhoneDigits(telefono);
    const cleanName = namespace.validation.sanitizeName(nombre);
    const cleanNotes = namespace.validation.sanitizeNotes(notas);

    if (isCloud()) {
      const sb = getClient();
      const { data: dup } = await sb
        .from('usuarios')
        .select('id')
        .eq('telefono', canonicalPhone)
        .neq('id', usuarioId)
        .maybeSingle();

      if (dup) {
        return { ok: false, error: 'Ese número de celular ya pertenece a otra clienta.' };
      }

      const { error } = await sb
        .from('usuarios')
        .update({ nombre: cleanName, telefono: canonicalPhone, notas: cleanNotes })
        .eq('id', usuarioId)
        .eq('rol', 'clienta');

      if (error) return { ok: false, error: error.message };
      const refreshed = await getClientProfile(usuarioId);
      return { ok: true, client: refreshed.ok ? refreshed.profile : null };
    }

    const db = loadDemoDb();
    if (db.usuarios.some((u) => u.id !== usuarioId && u.telefono === canonicalPhone)) {
      return { ok: false, error: 'Ese número de celular ya pertenece a otra clienta.' };
    }

    const target = db.usuarios.find((u) => u.id === usuarioId && u.rol === 'clienta');
    if (!target) return { ok: false, error: 'Clienta no encontrada.' };

    target.nombre = cleanName;
    target.telefono = canonicalPhone;
    target.notas = cleanNotes;
    saveDemoDb(db);

    const refreshed = await getClientProfile(usuarioId);
    return { ok: true, client: refreshed.ok ? refreshed.profile : null };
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

  /* ========================================================================
     5b. Lookup Client Live by QR Payload (handles newly registered clients!)
     ======================================================================== */

  async function findClientByQrPayload(parsed) {
    if (!parsed || (!parsed.id && !parsed.telefono)) {
      return { ok: false, error: 'Código QR inválido.' };
    }

    if (isCloud()) {
      const sb = getClient();
      let query = sb
        .from('usuarios')
        .select('id, nombre, telefono, rol, notas, fecha_registro')
        .eq('rol', 'clienta');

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

  namespace.db = {
    isCloud,
    saveSession,
    loadSession,
    clearSession,
    loginOrRegisterClient,
    authenticateAdmin,
    getClientProfile,
    updateOwnClientName,
    getAdminDashboardData,
    findClientByQrPayload,
    registerSession,
    redeemDiscountAndResetCycle,
    createClientAdmin,
    updateClientAdmin,
    deleteClientAdmin,
  };
})(window);
