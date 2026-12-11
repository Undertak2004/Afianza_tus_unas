/**
 * AFIANZA TUS UÑAS — Panel de Administración (Dueño / Manicurista)
 *
 * - Resumen rápido (3 KPIs en tiempo real)
 * - Escáner QR con Cámara: selecciona la clienta y baja a su Ficha para elegir el servicio ANTES de guardar
 * - Buscador manual + Ficha de Gestión + Regla Anti-Fraude 6h + Canje 20%
 * - Administrar Clientas (CRUD con nombre/teléfono únicos y restablecimiento ciego de PIN sin verlo)
 * - Configuración: editar enlace de WhatsApp del spa + cambiar PIN de administrador
 */
(function initAdminDashboard(global) {
  'use strict';

  const namespace = (global.AfianzaApp = global.AfianzaApp || {});

  const state = {
    adminId: null,
    activeTab: 'stamps', // 'stamps' | 'clients' | 'settings'
    clients: [],
    kpis: { totalClients: 0, sessionsToday: 0, pendingRewards: 0 },
    whatsappPhone: '573147334197',
    discountPercent: 20,
    selectedClientId: null,
    selectedService: 'Semipermanente',
    processingQr: false,
    quickSearch: '',
    manageSearch: '',
    manageFilter: 'all',
    pendingDeleteId: null,
    scannerInstance: null,
    scannerActive: false,
  };

  function pluralize(count, singular, plural) {
    const num = Number(count) || 0;
    return `${num} ${num === 1 ? singular : plural}`;
  }

  function renderMiniStamps(activeCount) {
    const total = namespace.getActiveSpa().stampsPerCycle;
    const isFull = activeCount >= total;
    let html = `<div class="mini-stamps" aria-label="${activeCount} de ${total} sesiones">`;

    for (let i = 1; i <= total; i += 1) {
      const filled = i <= activeCount;
      const cls = filled ? (isFull ? 'is-gold' : 'is-filled') : '';
      html += `<span class="mini-stamp-dot ${cls}">${
        filled
          ? `<svg width="11" height="11" aria-hidden="true"><use href="${isFull && i === total ? '#icon-gift' : '#icon-sparkle'}"></use></svg>`
          : i
      }</span>`;
    }

    html += '</div>';
    return html;
  }

  function matchesSearch(client, query) {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return true;

    const qDigits = q.replace(/\D/g, '');
    const nameMatch = (client.nombre || '').toLowerCase().includes(q);
    const noteMatch = (client.notas || '').toLowerCase().includes(q);
    const phoneMatch =
      (client.telefonoDisplay || '').toLowerCase().includes(q) ||
      (qDigits.length > 0 && (client.telefono || '').includes(qDigits));

    return nameMatch || noteMatch || phoneMatch;
  }

  function renderKpis() {
    document.getElementById('kpi-total-clients').textContent = String(state.kpis.totalClients);
    document.getElementById('kpi-sessions-today').textContent = String(state.kpis.sessionsToday);
    document.getElementById('kpi-pending-rewards').textContent = String(state.kpis.pendingRewards);
    document.getElementById('tab-clients-count').textContent = String(state.kpis.totalClients);
  }

  function renderDiscountSettings(previewVal) {
    const val = Number.isFinite(Number(previewVal)) ? Number(previewVal) : state.discountPercent;
    const input = document.getElementById('settings-discount-input');
    const preview = document.getElementById('settings-discount-preview');

    if (input && typeof previewVal === 'undefined') {
      input.value = String(state.discountPercent);
    }

    document.querySelectorAll('[data-discount-preset]').forEach((btn) => {
      const preset = Number(btn.getAttribute('data-discount-preset'));
      btn.classList.toggle('is-active', preset === val);
    });

    if (preview) {
      const totalSlots = namespace.getActiveSpa().stampsPerCycle;
      const label = val === 100 ? 'Sesión Gratis (100% de descuento)' : `${val}% de descuento`;
      preview.innerHTML = `Premio activo: <strong>${namespace.ui.escapeHtml(label)}</strong> al completar ${totalSlots} sesiones.`;
    }
  }

  function renderWhatsAppSettings() {
    const input = document.getElementById('settings-whatsapp-input');
    const preview = document.getElementById('settings-wa-preview');
    const testLink = document.getElementById('settings-wa-test-link');

    const digits = namespace.validation.normalizeWhatsAppPhone(state.whatsappPhone);
    const url = `https://wa.me/${digits}`;

    if (input) input.value = namespace.validation.formatPhoneDisplay(digits);
    if (preview) preview.innerHTML = `Enlace activo: <strong>${namespace.ui.escapeHtml(url)}</strong>`;
    if (testLink) testLink.href = url;
  }

  /* ========================================================================
     TAB 1 LEFT: Buscador Manual & Selección Rápida
     ======================================================================== */

  function renderQuickSelectList() {
    const list = document.getElementById('quick-select-list');
    if (!list) return;

    const totalSlots = namespace.getActiveSpa().stampsPerCycle;
    const esc = namespace.ui.escapeHtml;

    const filtered = state.clients
      .filter((c) => matchesSearch(c, state.quickSearch))
      .sort((a, b) => {
        if (Number(b.canRedeem) !== Number(a.canRedeem)) {
          return Number(b.canRedeem) - Number(a.canRedeem);
        }
        return b.activeCount - a.activeCount;
      });

    if (filtered.length === 0) {
      list.innerHTML = `
        <div class="empty-state" style="padding: 18px 10px;">
          <p><strong>No encontramos coincidencias.</strong></p>
          <p style="font-size: 0.8rem; margin-top: 4px;">Verifica el número o crea la clienta con "+ Nueva clienta".</p>
        </div>
      `;
      return;
    }

    list.innerHTML = filtered
      .map((client) => {
        const displayName = client.nombre || 'Clienta sin nombre';
        const initials = namespace.validation.getInitials(client.nombre);
        const isSelected = client.id === state.selectedClientId;

        return `
          <button
            type="button"
            class="quick-select-item ${isSelected ? 'is-selected' : ''}"
            data-select-client="${esc(client.id)}"
            role="option"
            aria-selected="${isSelected}"
          >
            <div class="quick-select-item__left">
              <div class="client-avatar client-avatar--sm" aria-hidden="true">${esc(initials)}</div>
              <div>
                <p class="quick-select-item__name">${esc(displayName)}</p>
                <p class="quick-select-item__phone">${esc(client.telefonoDisplay)}</p>
              </div>
            </div>
            <span class="stamp-status-pill ${client.canRedeem ? 'stamp-status-pill--vip' : ''}">
              ${client.canRedeem ? `🎁 ${totalSlots}/${totalSlots} Premio` : `${client.activeCount}/${totalSlots}`}
            </span>
          </button>
        `;
      })
      .join('');
  }

  /* ========================================================================
     TAB 1 RIGHT: Ficha de Gestión de Clienta
     ======================================================================== */

  function renderClientDesk() {
    const desk = document.getElementById('admin-client-desk');
    if (!desk) return;

    const client = state.clients.find((c) => c.id === state.selectedClientId) || null;
    if (!client) {
      desk.innerHTML = `
        <div class="empty-state" style="padding: 46px 18px;">
          <div class="empty-state__icon" aria-hidden="true">
            <svg width="26" height="26"><use href="#icon-qr"></use></svg>
          </div>
          <h3 class="card-section-title" style="margin-bottom: 6px;">Ficha de Gestión de Clienta</h3>
          <p>Escanea el código QR de tu clienta o selecciónala en el buscador manual para elegir el servicio realizado y registrar la sesión.</p>
        </div>
      `;
      return;
    }

    const spa = namespace.getActiveSpa();
    const totalSlots = spa.stampsPerCycle;
    const esc = namespace.ui.escapeHtml;
    const displayName = client.nombre || 'Clienta sin nombre';
    const initials = namespace.validation.getInitials(client.nombre);

    const servicesList = namespace.getServices();
    if (!servicesList.includes(state.selectedService)) {
      state.selectedService = servicesList[0] || 'Servicio';
    }
    const servicesOptions = servicesList.map(
      (srv) => `<option value="${esc(srv)}" ${srv === state.selectedService ? 'selected' : ''}>${esc(srv)}</option>`
    ).join('');

    const antiFraudBanner = client.antiFraud.blocked
      ? `
        <div class="antifraud-banner" role="status">
          <svg class="antifraud-banner__icon" width="18" height="18" aria-hidden="true"><use href="#icon-alert"></use></svg>
          <div>
            <strong>Protección anti-fraude activa (${spa.antiFraudHours} h):</strong>
            Esta clienta ya recibió un sello hace ${esc(namespace.validation.formatDurationShort(client.antiFraud.elapsedMs))}.
            Podrás sumar otra sesión en <strong>${esc(namespace.validation.formatDurationShort(client.antiFraud.remainingMs))}</strong>.
          </div>
        </div>
      `
      : '';

    const recentSessions = (client.sesiones || []).slice(0, 4);
    const recentHtml =
      recentSessions.length > 0
        ? `<ul class="history-list">
            ${recentSessions
              .map(
                (ses) => `
                <li class="history-item" style="padding: 10px 12px;">
                  <div class="history-item__left">
                    <span class="history-item__icon ${ses.canjeada ? 'history-item__icon--redeemed' : ''}" aria-hidden="true">
                      <svg width="15" height="15"><use href="${ses.canjeada ? '#icon-gift' : '#icon-sparkle'}"></use></svg>
                    </span>
                    <div>
                      <span class="history-item__label" style="font-size: 0.85rem;">${esc(ses.servicio)}</span>
                      <span class="history-item__sub">${esc(namespace.validation.formatDateES(ses.fecha_visita, true))}</span>
                    </div>
                  </div>
                  <span class="session-pill ${ses.canjeada ? 'session-pill--redeemed' : ''}">
                    ${ses.canjeada ? 'Canjeada ✓' : 'Activa'}
                  </span>
                </li>
              `
              )
              .join('')}
          </ul>`
        : `<p class="table-stamps-meta">Aún no tiene sesiones registradas.</p>`;

    desk.innerHTML = `
      <div class="desk-client-head">
        <div class="desk-client-identity">
          <div class="client-avatar" aria-hidden="true">${esc(initials)}</div>
          <div>
            <h2 class="desk-client-name">${esc(displayName)}</h2>
            <p class="desk-client-phone">${esc(client.telefonoDisplay)}</p>
            ${client.notas ? `<p class="table-stamps-meta" style="margin-top: 3px;">💅 ${esc(client.notas)}</p>` : ''}
          </div>
        </div>

        <button type="button" class="btn btn-glass" style="padding: 8px 14px; font-size: 0.8rem;" data-action="edit" data-client-id="${esc(client.id)}">
          <svg width="14" height="14" aria-hidden="true"><use href="#icon-edit"></use></svg>
          <span>Editar / PIN</span>
        </button>
      </div>

      <div class="desk-progress-box ${client.canRedeem ? 'desk-progress-box--gold' : ''}">
        <div class="desk-progress-head">
          <span>Progreso del ciclo actual</span>
          <span class="stamp-status-pill ${client.canRedeem ? 'stamp-status-pill--vip' : ''}">
            ${client.canRedeem ? `🎉 ${client.activeCount}/${totalSlots} · ¡${state.discountPercent}% Listo!` : `${client.activeCount} de ${totalSlots} sesiones`}
          </span>
        </div>
        <div style="display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;">
          ${renderMiniStamps(client.activeCount)}
          <span class="table-stamps-meta">${pluralize(client.totalSessions, 'sesión total', 'sesiones totales')} · ${pluralize(client.rewardsCompleted, 'premio canjeado', 'premios canjeados')}</span>
        </div>
      </div>

      ${antiFraudBanner}

      ${
        client.canRedeem
          ? `
            <div style="display: flex; flex-direction: column; gap: 10px;">
              <button type="button" class="btn btn-gold-redeem btn-block" id="desk-redeem-btn" data-client-id="${esc(client.id)}">
                <svg width="19" height="19" aria-hidden="true"><use href="#icon-gift"></use></svg>
                <span>Aplicar Descuento y Reiniciar Ciclo</span>
              </button>
              <p class="table-stamps-meta" style="text-align: center;">
                Marca las ${totalSlots} sesiones activas como canjeadas (sin borrarlas del historial) e inicia una nueva tarjeta en 0/${totalSlots}.
              </p>
            </div>
          `
          : `
            <form id="desk-register-session-form" style="display: flex; flex-direction: column; gap: 14px;">
              <div class="form-group">
                <label class="form-label" for="desk-service-select">
                  <span>Elige el servicio realizado</span>
                </label>
                <select id="desk-service-select" class="form-select" required>
                  ${servicesOptions}
                </select>
              </div>

              <button type="submit" class="btn btn-primary btn-block" id="desk-register-session-btn">
                <svg width="16" height="16" aria-hidden="true"><use href="#icon-plus"></use></svg>
                <span>Registrar Nueva Sesión</span>
              </button>
            </form>
          `
      }

      <div>
        <div class="card-section-header" style="margin-bottom: 10px;">
          <h3 class="card-section-title" style="font-size: 0.94rem;">Últimas sesiones</h3>
          ${
            client.totalSessions > 4
              ? `<button type="button" class="inline-name-btn" data-action="history" data-client-id="${esc(client.id)}">Ver todas (${client.totalSessions})</button>`
              : ''
          }
        </div>
        ${recentHtml}
      </div>
    `;
  }

  /* ========================================================================
     TAB 2: Administrar Clientas (CRUD Directory)
     ======================================================================== */

  function renderClientsDirectory() {
    const tbody = document.getElementById('clients-table-body');
    const mobileWrap = document.getElementById('clients-mobile-cards');
    const tableWrap = document.getElementById('clients-table-wrap');
    const emptyState = document.getElementById('clients-empty-state');
    if (!tbody || !mobileWrap) return;

    const totalSlots = namespace.getActiveSpa().stampsPerCycle;

    const filtered = state.clients.filter((client) => {
      if (!matchesSearch(client, state.manageSearch)) return false;
      if (state.manageFilter === 'vip') return client.canRedeem;
      if (state.manageFilter === 'progress') return client.activeCount > 0 && !client.canRedeem;
      if (state.manageFilter === 'new') return client.activeCount === 0;
      return true;
    });

    if (filtered.length === 0) {
      tbody.innerHTML = '';
      mobileWrap.innerHTML = '';
      if (tableWrap) tableWrap.style.display = 'none';
      if (emptyState) emptyState.hidden = false;
      return;
    }

    if (tableWrap) tableWrap.style.display = '';
    if (emptyState) emptyState.hidden = true;

    const esc = namespace.ui.escapeHtml;

    tbody.innerHTML = filtered
      .map((client) => {
        const displayName = client.nombre || 'Clienta sin nombre';
        const initials = namespace.validation.getInitials(client.nombre);
        const lastVisit = namespace.validation.formatDateES(client.lastVisitAt, false);

        return `
          <tr>
            <td>
              <div class="table-client-cell">
                <div class="client-avatar client-avatar--sm" aria-hidden="true">${esc(initials)}</div>
                <div>
                  <div class="table-client-name">${esc(displayName)}</div>
                  <div class="table-client-note" title="${esc(client.notas || 'Sin notas registradas')}">
                    ${client.notas ? esc(client.notas) : 'Sin notas registradas'}
                  </div>
                </div>
              </div>
            </td>
            <td><strong>${esc(client.telefonoDisplay)}</strong></td>
            <td>
              <div class="table-stamps-cell">
                ${renderMiniStamps(client.activeCount)}
                <span class="table-stamps-meta">
                  ${client.canRedeem ? `<strong style="color: #B45309;">¡Premio ${state.discountPercent}% Listo!</strong>` : `${client.activeCount}/${totalSlots} sesiones`} · ${pluralize(client.totalSessions, 'visita', 'visitas')}
                </span>
              </div>
            </td>
            <td><span class="table-stamps-meta">${esc(lastVisit)}</span></td>
            <td>
              <div class="table-actions">
                <button type="button" class="btn-icon btn-icon--pink" data-action="open-desk" data-client-id="${esc(client.id)}" title="Abrir ficha y registrar sesión" aria-label="Abrir ficha de ${esc(displayName)}">
                  <svg width="16" height="16" aria-hidden="true"><use href="${client.canRedeem ? '#icon-gift' : '#icon-plus'}"></use></svg>
                </button>
                <button type="button" class="btn-icon" data-action="edit" data-client-id="${esc(client.id)}" title="Editar clienta o restablecer PIN" aria-label="Editar a ${esc(displayName)}">
                  <svg width="15" height="15" aria-hidden="true"><use href="#icon-edit"></use></svg>
                </button>
                <button type="button" class="btn-icon" data-action="history" data-client-id="${esc(client.id)}" title="Ver historial" aria-label="Ver historial de ${esc(displayName)}">
                  <svg width="15" height="15" aria-hidden="true"><use href="#icon-history"></use></svg>
                </button>
                <button type="button" class="btn-icon btn-icon--danger" data-action="delete" data-client-id="${esc(client.id)}" title="Eliminar clienta" aria-label="Eliminar a ${esc(displayName)}">
                  <svg width="15" height="15" aria-hidden="true"><use href="#icon-trash"></use></svg>
                </button>
              </div>
            </td>
          </tr>
        `;
      })
      .join('');

    mobileWrap.innerHTML = filtered
      .map((client) => {
        const displayName = client.nombre || 'Clienta sin nombre';
        const initials = namespace.validation.getInitials(client.nombre);
        const lastVisit = namespace.validation.formatDateES(client.lastVisitAt, false);

        return `
          <article class="quick-client-card ${client.canRedeem ? 'quick-client-card--vip' : ''}">
            <div class="quick-client-card__head">
              <div class="quick-client-card__identity">
                <div class="client-avatar client-avatar--sm" aria-hidden="true">${esc(initials)}</div>
                <div>
                  <h3 class="quick-client-card__name">${esc(displayName)}</h3>
                  <p class="quick-client-card__phone">${esc(client.telefonoDisplay)}</p>
                </div>
              </div>
              <span class="stamp-status-pill ${client.canRedeem ? 'stamp-status-pill--vip' : ''}">
                ${client.canRedeem ? `🎁 ${totalSlots}/${totalSlots} Premio` : `${client.activeCount}/${totalSlots}`}
              </span>
            </div>

            ${client.notas ? `<p class="quick-client-card__note">💅 ${esc(client.notas)}</p>` : ''}

            <div class="quick-client-card__progress">
              ${renderMiniStamps(client.activeCount)}
              <span class="table-stamps-meta">${esc(lastVisit)}</span>
            </div>

            <div class="quick-client-card__actions">
              <button type="button" class="btn btn-primary btn-primary--sm" style="flex: 1; padding: 8px 12px; font-size: 0.82rem;" data-action="open-desk" data-client-id="${esc(client.id)}">
                <span>Abrir ficha</span>
              </button>
              <button type="button" class="btn-icon" data-action="edit" data-client-id="${esc(client.id)}" aria-label="Editar clienta o PIN">
                <svg width="15" height="15" aria-hidden="true"><use href="#icon-edit"></use></svg>
              </button>
              <button type="button" class="btn-icon" data-action="history" data-client-id="${esc(client.id)}" aria-label="Ver historial">
                <svg width="15" height="15" aria-hidden="true"><use href="#icon-history"></use></svg>
              </button>
              <button type="button" class="btn-icon btn-icon--danger" data-action="delete" data-client-id="${esc(client.id)}" aria-label="Eliminar">
                <svg width="15" height="15" aria-hidden="true"><use href="#icon-trash"></use></svg>
              </button>
            </div>
          </article>
        `;
      })
      .join('');
  }

  function renderAll() {
    renderKpis();
    renderQuickSelectList();
    renderClientDesk();
    renderClientsDirectory();
    renderDiscountSettings();
    renderWhatsAppSettings();
  }

  async function refreshData(silent) {
    const refreshBtn = document.getElementById('admin-refresh-btn');
    if (!silent) namespace.ui.setButtonLoading(refreshBtn, true, 'Actualizando...');

    const [dashRes, settings] = await Promise.all([
      namespace.db.getAdminDashboardData(),
      namespace.db.getAppSettings(),
    ]);

    if (!silent) namespace.ui.setButtonLoading(refreshBtn, false);

    if (!dashRes.ok) {
      namespace.ui.showToast(dashRes.error || 'Error cargando datos del panel.', 'danger');
      return false;
    }

    state.clients = dashRes.clients;
    state.kpis = dashRes.kpis;
    if (settings) {
      state.whatsappPhone = settings.whatsappPhone || state.whatsappPhone;
      state.discountPercent = settings.discountPercent || state.discountPercent;
    }

    if (state.selectedClientId && !state.clients.some((c) => c.id === state.selectedClientId)) {
      state.selectedClientId = null;
    }
    if (!state.selectedClientId && state.clients.length > 0) {
      const vipFirst = state.clients.find((c) => c.canRedeem) || state.clients[0];
      state.selectedClientId = vipFirst.id;
    }

    renderAll();
    return true;
  }

  /* ========================================================================
     Camera QR Scanner (`html5-qrcode`) — Opens Ficha so Admin picks Service FIRST!
     ======================================================================== */

  async function stopQrScanner() {
    const panel = document.getElementById('qr-scanner-panel');
    const errEl = document.getElementById('qr-scanner-error');
    const mount = document.getElementById('qr-reader-mount');
    const toggleBtn = document.getElementById('toggle-qr-scanner-btn');

    const instance = state.scannerInstance;
    const wasActive = state.scannerActive;
    state.scannerActive = false;
    state.scannerInstance = null;

    if (instance && wasActive) {
      try {
        await instance.stop();
        await instance.clear();
      } catch (_err) {
        // Ignore stop errors gracefully
      }
    }

    if (mount) mount.innerHTML = '';
    if (panel) panel.hidden = true;
    if (errEl) {
      errEl.hidden = true;
      errEl.textContent = '';
    }
    if (toggleBtn) {
      const span = toggleBtn.querySelector('span');
      if (span) span.textContent = 'Escanear QR de clienta';
    }
  }

  function scrollToClientDesk(focusServiceSelect) {
    const desk = document.getElementById('admin-client-desk');
    if (!desk) return;
    desk.classList.remove('is-highlighted');
    void desk.offsetWidth;
    desk.classList.add('is-highlighted');
    global.setTimeout(() => desk.classList.remove('is-highlighted'), 1600);
    desk.scrollIntoView({ behavior: 'smooth', block: 'start' });

    if (focusServiceSelect) {
      global.setTimeout(() => {
        const select = document.getElementById('desk-service-select');
        if (select) select.focus({ preventScroll: true });
      }, 360);
    }
  }

  async function handleQrDecoded(decodedText) {
    if (state.processingQr) return;
    state.processingQr = true;

    try {
      const parsed = namespace.validation.parseQrPayload(decodedText);
      if (!parsed) {
        namespace.ui.showToast('El código QR escaneado no corresponde a una tarjeta válida.', 'danger');
        return;
      }

      if (global.navigator && typeof global.navigator.vibrate === 'function') {
        try {
          global.navigator.vibrate(100);
        } catch (_err) {
          // Ignore
        }
      }

      await stopQrScanner();

      // Always resolve live from Supabase so even newly registered clients load immediately
      namespace.ui.setGlobalLoading(true, 'Cargando ficha de la clienta...');
      const lookup = await namespace.db.findClientByQrPayload(parsed);

      if (!lookup.ok || !lookup.client) {
        namespace.ui.setGlobalLoading(false);
        namespace.ui.showToast(
          lookup.error || 'No encontramos una clienta registrada con ese código QR.',
          'danger'
        );
        return;
      }

      const client = lookup.client;
      const clientLabel = client.nombre || client.telefonoDisplay;
      state.selectedClientId = client.id;
      switchTab('stamps');

      await refreshData(true);
      namespace.ui.setGlobalLoading(false);
      scrollToClientDesk(true);

      const totalSlots = namespace.getActiveSpa().stampsPerCycle;
      if (client.canRedeem) {
        namespace.ui.showToast(
          `🎁 ${clientLabel} tiene ${totalSlots}/${totalSlots} sesiones. Lista para aplicar descuento y reiniciar ciclo.`,
          'vip'
        );
      } else {
        namespace.ui.showToast(
          `📷 Clienta identificada: ${clientLabel}. Elige el servicio y pulsa "Registrar Nueva Sesión".`
        );
      }
    } finally {
      namespace.ui.setGlobalLoading(false);
      state.processingQr = false;
    }
  }

  async function startQrScanner() {
    const panel = document.getElementById('qr-scanner-panel');
    const errEl = document.getElementById('qr-scanner-error');
    const toggleBtn = document.getElementById('toggle-qr-scanner-btn');

    if (state.scannerActive) {
      await stopQrScanner();
      return;
    }

    if (errEl) {
      errEl.hidden = true;
      errEl.textContent = '';
    }

    if (typeof global.Html5Qrcode !== 'function') {
      namespace.ui.setButtonLoading(toggleBtn, true, 'Preparando cámara...');
      try {
        await namespace.ui.loadExternalScript(
          'https://cdn.jsdelivr.net/npm/html5-qrcode@2.3.8/html5-qrcode.min.js',
          'Html5Qrcode'
        );
      } catch (_err) {
        namespace.ui.setButtonLoading(toggleBtn, false);
        if (panel) panel.hidden = false;
        if (errEl) {
          errEl.textContent = 'No se pudo cargar el lector de cámara. Revisa tu conexión o usa el buscador manual.';
          errEl.hidden = false;
        }
        namespace.ui.showToast('No se pudo cargar el escáner. Usa el buscador manual.', 'danger');
        return;
      }
      namespace.ui.setButtonLoading(toggleBtn, false);
    }

    if (panel) panel.hidden = false;

    try {
      state.processingQr = false;
      const mount = document.getElementById('qr-reader-mount');
      if (mount) mount.innerHTML = '';
      state.scannerInstance = new global.Html5Qrcode('qr-reader-mount');
      const scanConfig = { fps: 10, qrbox: { width: 210, height: 210 } };

      try {
        await state.scannerInstance.start(
          { facingMode: 'environment' },
          scanConfig,
          (decodedText) => {
            handleQrDecoded(decodedText);
          },
          () => {}
        );
      } catch (_envErr) {
        const cameras = await global.Html5Qrcode.getCameras();
        if (!cameras || cameras.length === 0) throw _envErr;
        await state.scannerInstance.start(
          cameras[0].id,
          scanConfig,
          (decodedText) => {
            handleQrDecoded(decodedText);
          },
          () => {}
        );
      }

      state.scannerActive = true;
      if (toggleBtn) {
        const span = toggleBtn.querySelector('span');
        if (span) span.textContent = 'Detener cámara QR';
      }
    } catch (_err) {
      state.scannerActive = false;
      if (errEl) {
        errEl.textContent =
          'No pudimos acceder a la cámara (permiso denegado o sin cámara disponible). Usa el buscador manual debajo.';
        errEl.hidden = false;
      }
      namespace.ui.showToast('No se detectó cámara activa. Puedes buscar por celular o nombre.', 'danger');
    }
  }

  function switchTab(tabName) {
    state.activeTab = tabName;
    if (tabName !== 'stamps' && state.scannerActive) {
      stopQrScanner();
    }

    document.querySelectorAll('[data-admin-tab]').forEach((btn) => {
      const isMatch = btn.getAttribute('data-admin-tab') === tabName;
      btn.classList.toggle('is-active', isMatch);
      btn.setAttribute('aria-selected', String(isMatch));
    });

    document.getElementById('tab-panel-stamps').hidden = tabName !== 'stamps';
    document.getElementById('tab-panel-clients').hidden = tabName !== 'clients';
    document.getElementById('tab-panel-settings').hidden = tabName !== 'settings';
  }

  /* ========================================================================
     Modals: Create/Edit Client (with Blind PIN Reset), History & Delete
     ======================================================================== */

  function setEditorFieldError(groupId, errorId, message) {
    const group = document.getElementById(groupId);
    const err = document.getElementById(errorId);
    if (!group || !err) return;

    if (message) {
      group.classList.add('has-error');
      err.textContent = message;
      err.classList.add('is-visible');
    } else {
      group.classList.remove('has-error');
      err.textContent = '';
      err.classList.remove('is-visible');
    }
  }

  function openClientEditor(clientId) {
    const modal = document.getElementById('client-editor-modal');
    const title = document.getElementById('client-editor-title');
    const subtitle = document.getElementById('client-editor-subtitle');
    const submitBtn = document.getElementById('editor-submit-btn');

    const idInput = document.getElementById('editor-client-id');
    const nameInput = document.getElementById('editor-client-name');
    const phoneInput = document.getElementById('editor-client-phone');
    const notesInput = document.getElementById('editor-client-notes');
    const pinInput = document.getElementById('editor-client-pin');
    const pinLabel = document.getElementById('editor-pin-label');
    const pinHint = document.getElementById('editor-pin-hint');

    setEditorFieldError('editor-name-group', 'editor-name-error', '');
    setEditorFieldError('editor-phone-group', 'editor-phone-error', '');
    setEditorFieldError('editor-pin-group', 'editor-pin-error', '');

    // Always blank: Admin can NEVER view the client's current PIN
    if (pinInput) pinInput.value = '';

    if (clientId) {
      const client = state.clients.find((c) => c.id === clientId);
      if (!client) return;

      title.textContent = 'Editar Clienta';
      subtitle.textContent = 'Actualiza datos, preferencias o asigna un nuevo PIN si lo olvidó.';
      submitBtn.textContent = 'Guardar cambios';
      if (pinLabel) pinLabel.textContent = 'Restablecer PIN personal';
      if (pinHint) {
        pinHint.textContent =
          'Por privacidad el PIN actual está encriptado y no es visible. Escribe 4 dígitos solo si deseas cambiarlo.';
      }

      idInput.value = client.id;
      nameInput.value = client.nombre || '';
      phoneInput.value = client.telefonoDisplay || '';
      notesInput.value = client.notas || '';
    } else {
      title.textContent = 'Nueva Clienta ✨';
      subtitle.textContent = 'Registra una clienta con nombre distintivo y celular único.';
      submitBtn.textContent = 'Crear clienta';
      if (pinLabel) pinLabel.textContent = 'PIN personal inicial';
      if (pinHint) {
        pinHint.textContent =
          'Opcional: asigna 4 dígitos ahora o déjalo vacío para que ella cree su PIN al entrar.';
      }

      idInput.value = '';
      nameInput.value = '';
      phoneInput.value = '';
      notesInput.value = '';
    }

    namespace.ui.openModal(modal, '#editor-client-name');
  }

  function openClientHistory(clientId) {
    const client = state.clients.find((c) => c.id === clientId);
    if (!client) return;

    const modal = document.getElementById('client-history-modal');
    const esc = namespace.ui.escapeHtml;

    document.getElementById('history-modal-title').textContent = client.nombre || 'Clienta sin nombre';
    document.getElementById('history-modal-phone').textContent = client.telefonoDisplay;

    document.getElementById('history-modal-summary').innerHTML = `
      <div>
        ${renderMiniStamps(client.activeCount)}
        ${client.notas ? `<p class="table-stamps-meta" style="margin-top: 6px;">💅 ${esc(client.notas)}</p>` : ''}
      </div>
      <div style="text-align: right;">
        <p style="font-weight: 700; font-size: 0.92rem;">${pluralize(client.totalSessions, 'sesión total', 'sesiones totales')}</p>
        <p class="table-stamps-meta">${pluralize(client.rewardsCompleted, `premio ${state.discountPercent}% canjeado`, `premios ${state.discountPercent}% canjeados`)}</p>
      </div>
    `;

    document.getElementById('history-modal-list').innerHTML =
      namespace.clientDashboard.renderSessionsHistoryHtml(client.sesiones);

    namespace.ui.openModal(modal);
  }

  function openDeleteConfirm(clientId) {
    const client = state.clients.find((c) => c.id === clientId);
    if (!client) return;

    state.pendingDeleteId = clientId;
    const modal = document.getElementById('confirm-delete-modal');
    const nameLabel = client.nombre || client.telefonoDisplay;

    document.getElementById('delete-modal-title').textContent = `¿Eliminar a ${nameLabel}?`;
    document.getElementById('delete-modal-desc').textContent =
      `Se eliminará su perfil (${client.telefonoDisplay}) y sus ${pluralize(client.totalSessions, 'sesión registrada', 'sesiones registradas')}.`;

    namespace.ui.openModal(modal, '#confirm-delete-btn');
  }

  function handleAction(action, clientId) {
    if (!clientId) return;

    if (action === 'open-desk') {
      state.selectedClientId = clientId;
      switchTab('stamps');
      renderQuickSelectList();
      renderClientDesk();
      scrollToClientDesk(true);
      return;
    }

    if (action === 'edit') {
      openClientEditor(clientId);
      return;
    }

    if (action === 'history') {
      openClientHistory(clientId);
      return;
    }

    if (action === 'delete') {
      openDeleteConfirm(clientId);
    }
  }

  function bindEvents() {
    // Tabs
    document.querySelectorAll('[data-admin-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        switchTab(btn.getAttribute('data-admin-tab'));
      });
    });

    // Header Actions
    const newClientBtn = document.getElementById('admin-header-new-client-btn');
    if (newClientBtn) {
      newClientBtn.addEventListener('click', () => openClientEditor(null));
    }

    const refreshBtn = document.getElementById('admin-refresh-btn');
    if (refreshBtn) {
      refreshBtn.addEventListener('click', async () => {
        const ok = await refreshData(false);
        if (ok) namespace.ui.showToast('Datos actualizados ✨');
      });
    }

    // QR Camera Controls
    const toggleQrBtn = document.getElementById('toggle-qr-scanner-btn');
    if (toggleQrBtn) {
      toggleQrBtn.addEventListener('click', startQrScanner);
    }

    const stopQrBtn = document.getElementById('stop-qr-scanner-btn');
    if (stopQrBtn) {
      stopQrBtn.addEventListener('click', stopQrScanner);
    }

    // Manual Search (Tab 1)
    const quickSearch = document.getElementById('quick-stamp-search');
    if (quickSearch) {
      quickSearch.addEventListener('input', (event) => {
        state.quickSearch = event.target.value;
        renderQuickSelectList();
      });
    }

    // Quick Select List click (Tab 1)
    const quickList = document.getElementById('quick-select-list');
    if (quickList) {
      quickList.addEventListener('click', (event) => {
        const item = event.target.closest('[data-select-client]');
        if (!item) return;
        state.selectedClientId = item.getAttribute('data-select-client');
        renderQuickSelectList();
        renderClientDesk();
        if (namespace.ui.isMobileViewport()) {
          scrollToClientDesk(false);
        }
      });
    }

    // Delegated Events on Ficha de Gestión de Clienta
    const desk = document.getElementById('admin-client-desk');
    if (desk) {
      desk.addEventListener('change', (event) => {
        if (event.target && event.target.id === 'desk-service-select') {
          state.selectedService = event.target.value;
        }
      });

      desk.addEventListener('submit', async (event) => {
        if (!event.target || event.target.id !== 'desk-register-session-form') return;
        event.preventDefault();

        const clientId = state.selectedClientId;
        if (!clientId) return;

        const serviceSelect = document.getElementById('desk-service-select');
        const servicio = serviceSelect ? serviceSelect.value : state.selectedService;
        state.selectedService = servicio;

        const submitBtn = document.getElementById('desk-register-session-btn');
        namespace.ui.setButtonLoading(submitBtn, true, 'Registrando...');

        const res = await namespace.db.registerSession({ usuarioId: clientId, servicio });
        namespace.ui.setButtonLoading(submitBtn, false);

        if (!res.ok) {
          namespace.ui.showToast(res.error, 'danger');
          return;
        }

        await refreshData(true);
        const label = res.client ? res.client.nombre || res.client.telefonoDisplay : 'la clienta';
        const totalSlots = namespace.getActiveSpa().stampsPerCycle;
        if (res.unlockedReward) {
          namespace.ui.showToast(
            `🎉 ¡${label} completó ${totalSlots}/${totalSlots} sesiones (${servicio})! Ya puede reclamar su ${state.discountPercent}% de descuento.`,
            'vip'
          );
        } else {
          const count = res.client ? res.client.activeCount : '';
          namespace.ui.showToast(`✨ Sesión de ${servicio} registrada para ${label} (${count}/${totalSlots}).`);
        }
      });

      desk.addEventListener('click', async (event) => {
        const redeemBtn = event.target.closest('#desk-redeem-btn');
        if (redeemBtn) {
          const clientId = redeemBtn.getAttribute('data-client-id');
          namespace.ui.setButtonLoading(redeemBtn, true, 'Aplicando canje...');
          const res = await namespace.db.redeemDiscountAndResetCycle(clientId);
          namespace.ui.setButtonLoading(redeemBtn, false);

          if (!res.ok) {
            namespace.ui.showToast(res.error, 'danger');
            return;
          }

          await refreshData(true);
          const label = res.client ? res.client.nombre || res.client.telefonoDisplay : 'la clienta';
          const totalSlots = namespace.getActiveSpa().stampsPerCycle;
          namespace.ui.showToast(
            `🎁 ¡Descuento del ${state.discountPercent}% aplicado a ${label}! Su ciclo se reinició en 0/${totalSlots} manteniendo su historial.`,
            'vip'
          );
          return;
        }

        const actionBtn = event.target.closest('[data-action]');
        if (actionBtn) {
          handleAction(actionBtn.getAttribute('data-action'), actionBtn.getAttribute('data-client-id'));
        }
      });
    }

    // Tab 2 Search & Filter Pills
    const manageSearch = document.getElementById('manage-clients-search');
    if (manageSearch) {
      manageSearch.addEventListener('input', (event) => {
        state.manageSearch = event.target.value;
        renderClientsDirectory();
      });
    }

    document.querySelectorAll('[data-client-filter]').forEach((pill) => {
      pill.addEventListener('click', () => {
        state.manageFilter = pill.getAttribute('data-client-filter') || 'all';
        document.querySelectorAll('[data-client-filter]').forEach((b) => {
          b.classList.toggle('is-active', b === pill);
        });
        renderClientsDirectory();
      });
    });

    ['clients-table-body', 'clients-mobile-cards'].forEach((id) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('click', (event) => {
        const trigger = event.target.closest('[data-action]');
        if (!trigger) return;
        handleAction(trigger.getAttribute('data-action'), trigger.getAttribute('data-client-id'));
      });
    });

    // Restrict PIN editor input to 4 digits
    const editorPinInput = document.getElementById('editor-client-pin');
    if (editorPinInput) {
      editorPinInput.addEventListener('input', () => {
        editorPinInput.value = editorPinInput.value.replace(/\D/g, '').slice(0, 4);
        setEditorFieldError('editor-pin-group', 'editor-pin-error', '');
      });
    }

    // Create / Edit Client Form Submit (Unique Phone & Name + Blind PIN Reset)
    const editorForm = document.getElementById('client-editor-form');
    if (editorForm) {
      editorForm.addEventListener('submit', async (event) => {
        event.preventDefault();

        const clientId = document.getElementById('editor-client-id').value;
        const nameInput = document.getElementById('editor-client-name');
        const phoneInput = document.getElementById('editor-client-phone');
        const notesInput = document.getElementById('editor-client-notes');
        const pinInput = document.getElementById('editor-client-pin');
        const submitBtn = document.getElementById('editor-submit-btn');

        const nameCheck = namespace.validation.validateRequiredName(nameInput.value);
        const phoneCheck = namespace.validation.validatePhone(phoneInput.value);
        const rawNewPin = (pinInput ? pinInput.value : '').replace(/\D/g, '');

        setEditorFieldError('editor-name-group', 'editor-name-error', nameCheck.valid ? '' : nameCheck.message);
        setEditorFieldError('editor-phone-group', 'editor-phone-error', phoneCheck.valid ? '' : phoneCheck.message);
        setEditorFieldError('editor-pin-group', 'editor-pin-error', '');

        if (!nameCheck.valid) {
          nameInput.focus();
          return;
        }
        if (!phoneCheck.valid) {
          phoneInput.focus();
          return;
        }
        if (rawNewPin.length > 0 && rawNewPin.length !== 4) {
          setEditorFieldError(
            'editor-pin-group',
            'editor-pin-error',
            'El PIN debe tener exactamente 4 dígitos (o déjalo vacío).'
          );
          pinInput.focus();
          return;
        }

        namespace.ui.setButtonLoading(submitBtn, true, 'Guardando...');
        const res = await namespace.db.saveClientAdmin({
          adminId: state.adminId,
          clientId: clientId || null,
          nombre: nameCheck.value,
          telefono: phoneCheck.digits,
          notas: notesInput.value,
          newPin: rawNewPin,
        });
        namespace.ui.setButtonLoading(submitBtn, false);

        if (!res.ok) {
          if (res.code === 'DUPLICATE_NAME') {
            setEditorFieldError('editor-name-group', 'editor-name-error', res.error);
            nameInput.focus();
          } else if (res.code === 'INVALID_PIN') {
            setEditorFieldError('editor-pin-group', 'editor-pin-error', res.error);
            pinInput.focus();
          } else {
            setEditorFieldError('editor-phone-group', 'editor-phone-error', res.error);
            phoneInput.focus();
          }
          return;
        }

        namespace.ui.closeModal(document.getElementById('client-editor-modal'));
        if (res.client && res.client.id) {
          state.selectedClientId = res.client.id;
        }
        await refreshData(true);

        if (clientId && res.pinUpdated) {
          namespace.ui.showToast(`🔑 Datos y nuevo PIN asignados a ${nameCheck.value}`);
        } else if (clientId) {
          namespace.ui.showToast(`✨ Datos de ${nameCheck.value} actualizados`);
        } else {
          namespace.ui.showToast(`💅 ¡${nameCheck.value} registrada en el club!`);
        }
      });
    }

    // Confirm Delete Button
    const confirmDeleteBtn = document.getElementById('confirm-delete-btn');
    if (confirmDeleteBtn) {
      confirmDeleteBtn.addEventListener('click', async () => {
        if (!state.pendingDeleteId) return;
        const targetId = state.pendingDeleteId;
        const client = state.clients.find((c) => c.id === targetId);

        namespace.ui.setButtonLoading(confirmDeleteBtn, true, 'Eliminando...');
        const res = await namespace.db.deleteClientAdmin(targetId);
        namespace.ui.setButtonLoading(confirmDeleteBtn, false);

        state.pendingDeleteId = null;
        namespace.ui.closeModal(document.getElementById('confirm-delete-modal'));

        if (!res.ok) {
          namespace.ui.showToast(res.error || 'No se pudo eliminar la clienta.', 'danger');
          return;
        }

        await refreshData(true);
        const label = client ? client.nombre || client.telefonoDisplay : 'Clienta';
        namespace.ui.showToast(`${label} eliminada correctamente.`, 'danger');
      });
    }

    // TAB 3: Settings — Discount Percentage Editor
    const discountForm = document.getElementById('settings-discount-form');
    const discountInput = document.getElementById('settings-discount-input');
    const discountPresets = document.getElementById('settings-discount-presets');
    const discountSubmitBtn = document.getElementById('settings-discount-submit-btn');

    if (discountPresets && discountInput) {
      discountPresets.addEventListener('click', (event) => {
        const btn = event.target.closest('[data-discount-preset]');
        if (!btn) return;
        const val = Number(btn.getAttribute('data-discount-preset'));
        discountInput.value = String(val);
        setEditorFieldError('settings-discount-group', 'settings-discount-error', '');
        renderDiscountSettings(val);
      });
    }

    if (discountInput) {
      discountInput.addEventListener('input', () => {
        setEditorFieldError('settings-discount-group', 'settings-discount-error', '');
        const parsed = Number.parseInt(discountInput.value, 10);
        if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 100) {
          renderDiscountSettings(parsed);
        }
      });
    }

    if (discountForm && discountInput) {
      discountForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        const raw = discountInput.value;
        const parsed = Number.parseInt(String(raw || '').replace(/\D/g, ''), 10);

        if (!Number.isFinite(parsed) || parsed < 1 || parsed > 100) {
          setEditorFieldError(
            'settings-discount-group',
            'settings-discount-error',
            'Ingresa un porcentaje válido entre 1% y 100%.'
          );
          discountInput.focus();
          return;
        }

        setEditorFieldError('settings-discount-group', 'settings-discount-error', '');
        namespace.ui.setButtonLoading(discountSubmitBtn, true, 'Guardando...');
        const res = await namespace.db.updateDiscountPercent(parsed, state.adminId);
        namespace.ui.setButtonLoading(discountSubmitBtn, false);

        if (!res.ok) {
          setEditorFieldError('settings-discount-group', 'settings-discount-error', res.error);
          return;
        }

        state.discountPercent = res.percent;
        renderAll();
        namespace.ui.showToast(
          `🎁 ¡Descuento actualizado al ${res.percent}%! Todas las tarjetas lo mostrarán automáticamente.`,
          'vip'
        );
      });
    }

    // TAB 3: Settings — WhatsApp Number Editor
    const waForm = document.getElementById('settings-whatsapp-form');
    const waInput = document.getElementById('settings-whatsapp-input');
    const waSubmitBtn = document.getElementById('settings-wa-submit-btn');

    if (waInput) {
      waInput.addEventListener('input', () => {
        setEditorFieldError('settings-wa-group', 'settings-wa-error', '');
      });
    }

    if (waForm && waInput) {
      waForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        const check = namespace.validation.validateWhatsAppPhone(waInput.value);
        if (!check.valid) {
          setEditorFieldError('settings-wa-group', 'settings-wa-error', check.message);
          waInput.focus();
          return;
        }

        setEditorFieldError('settings-wa-group', 'settings-wa-error', '');
        namespace.ui.setButtonLoading(waSubmitBtn, true, 'Guardando...');
        const res = await namespace.db.updateWhatsAppPhone(check.digits, state.adminId);
        namespace.ui.setButtonLoading(waSubmitBtn, false);

        if (!res.ok) {
          setEditorFieldError('settings-wa-group', 'settings-wa-error', res.error);
          return;
        }

        state.whatsappPhone = res.digits;
        renderWhatsAppSettings();
        namespace.ui.showToast(`💬 WhatsApp del spa actualizado a ${res.display}`);
      });
    }

    // TAB 3: Settings — Admin Own PIN Rotation
    const adminPinForm = document.getElementById('settings-admin-pin-form');
    const curAdminPin = document.getElementById('admin-current-pin-input');
    const newAdminPin = document.getElementById('admin-new-pin-input');
    const confAdminPin = document.getElementById('admin-confirm-pin-input');
    const adminPinErr = document.getElementById('settings-admin-pin-error');
    const adminPinSubmit = document.getElementById('settings-admin-pin-submit-btn');

    function setAdminSettingsPinError(msg) {
      if (!adminPinErr) return;
      adminPinErr.textContent = msg || '';
      adminPinErr.classList.toggle('is-visible', Boolean(msg));
    }

    [curAdminPin, newAdminPin, confAdminPin].forEach((inp) => {
      if (!inp) return;
      inp.addEventListener('input', () => {
        inp.value = inp.value.replace(/\D/g, '').slice(0, 4);
        setAdminSettingsPinError('');
      });
    });

    if (adminPinForm) {
      adminPinForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (!state.adminId) return;

        const cur = (curAdminPin.value || '').replace(/\D/g, '');
        const next = (newAdminPin.value || '').replace(/\D/g, '');
        const conf = (confAdminPin.value || '').replace(/\D/g, '');

        if (cur.length !== 4) {
          setAdminSettingsPinError('Ingresa tu PIN actual de 4 dígitos.');
          curAdminPin.focus();
          return;
        }
        if (next.length !== 4) {
          setAdminSettingsPinError('El nuevo PIN debe tener exactamente 4 dígitos.');
          newAdminPin.focus();
          return;
        }
        if (next !== conf) {
          setAdminSettingsPinError('La confirmación del nuevo PIN no coincide.');
          confAdminPin.focus();
          return;
        }

        namespace.ui.setButtonLoading(adminPinSubmit, true, 'Actualizando...');
        const res = await namespace.db.changeAdminOwnPin({
          adminId: state.adminId,
          currentPin: cur,
          newPin: next,
        });
        namespace.ui.setButtonLoading(adminPinSubmit, false);

        if (!res.ok) {
          setAdminSettingsPinError(res.error || 'No se pudo actualizar el PIN.');
          return;
        }

        adminPinForm.reset();
        namespace.ui.showToast('🔒 ¡PIN de administrador actualizado con éxito!');
      });
    }
  }

  async function open(adminId, adminRol) {
    state.adminId = adminId || null;
    const saPortalLink = document.getElementById('superadmin-portal-link');
    if (saPortalLink) {
      saPortalLink.hidden = adminRol !== 'superadmin';
    }
    switchTab('stamps');
    return refreshData(true);
  }

  async function cleanup() {
    await stopQrScanner();
    state.adminId = null;
  }

  namespace.adminDashboard = {
    bindEvents,
    open,
    cleanup,
    refreshData,
    switchTab,
  };
})(window);
