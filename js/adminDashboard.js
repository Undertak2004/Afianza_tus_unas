/**
 * AFIANZA TUS UÑAS — Panel de Administración (Dueño / Manicurista)
 *
 * Funcionalidades:
 *  - Resumen rápido en tiempo real (Total clientas, Sesiones hoy, Premios pendientes)
 *  - Escáner QR con Cámara (`html5-qrcode`) + Buscador manual por celular o nombre
 *  - Ficha de Gestión de Clienta: progreso X/5, selector de 5 servicios, "+ Registrar Nueva Sesión"
 *  - Regla Anti-Fraude (6 horas) con feedback claro en ficha + toast
 *  - Botón "Aplicar Descuento y Reiniciar Ciclo" (marca 5 sesiones como canjeada=true sin borrarlas)
 *  - Pestaña "Administrar Clientas" (CRUD completo + historial)
 */
(function initAdminDashboard(global) {
  'use strict';

  const namespace = (global.AfianzaApp = global.AfianzaApp || {});

  const state = {
    activeTab: 'stamps',
    clients: [],
    kpis: { totalClients: 0, sessionsToday: 0, pendingRewards: 0 },
    selectedClientId: null,
    selectedService: 'Semipermanente',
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

  function updateConnectionBadge() {
    const badge = document.getElementById('admin-db-badge');
    if (!badge) return;

    const cloud = namespace.db.isCloud();
    badge.classList.toggle('db-mode-pill--cloud', cloud);
    const textSpan = badge.querySelector('span:last-child');
    if (textSpan) {
      textSpan.textContent = cloud ? 'Supabase Conectado' : 'Modo Demo Local';
    }
  }

  function renderKpis() {
    document.getElementById('kpi-total-clients').textContent = String(state.kpis.totalClients);
    document.getElementById('kpi-sessions-today').textContent = String(state.kpis.sessionsToday);
    document.getElementById('kpi-pending-rewards').textContent = String(state.kpis.pendingRewards);
    document.getElementById('tab-clients-count').textContent = String(state.kpis.totalClients);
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
              ${client.canRedeem ? '🎁 5/5 Premio' : `${client.activeCount}/${totalSlots}`}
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
          <p>Escanea el código QR de tu clienta o selecciónala en el buscador manual para registrar una nueva sesión o aplicar su descuento del 20%.</p>
        </div>
      `;
      return;
    }

    const spa = namespace.getActiveSpa();
    const totalSlots = spa.stampsPerCycle;
    const esc = namespace.ui.escapeHtml;
    const displayName = client.nombre || 'Clienta sin nombre';
    const initials = namespace.validation.getInitials(client.nombre);

    const servicesOptions = namespace.config.SERVICES.map(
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
          <span>Editar</span>
        </button>
      </div>

      <div class="desk-progress-box ${client.canRedeem ? 'desk-progress-box--gold' : ''}">
        <div class="desk-progress-head">
          <span>Progreso del ciclo actual</span>
          <span class="stamp-status-pill ${client.canRedeem ? 'stamp-status-pill--vip' : ''}">
            ${client.canRedeem ? `🎉 ${client.activeCount}/${totalSlots} · ¡20% Listo!` : `${client.activeCount} de ${totalSlots} sesiones`}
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
                  <span>Servicio realizado</span>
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
                  ${client.canRedeem ? '<strong style="color: #B45309;">¡Premio 20% Listo!</strong>' : `${client.activeCount}/${totalSlots} sesiones`} · ${pluralize(client.totalSessions, 'visita', 'visitas')}
                </span>
              </div>
            </td>
            <td><span class="table-stamps-meta">${esc(lastVisit)}</span></td>
            <td>
              <div class="table-actions">
                <button type="button" class="btn-icon btn-icon--pink" data-action="open-desk" data-client-id="${esc(client.id)}" title="Abrir ficha y registrar sesión" aria-label="Abrir ficha de ${esc(displayName)}">
                  <svg width="16" height="16" aria-hidden="true"><use href="${client.canRedeem ? '#icon-gift' : '#icon-plus'}"></use></svg>
                </button>
                <button type="button" class="btn-icon" data-action="edit" data-client-id="${esc(client.id)}" title="Editar clienta" aria-label="Editar a ${esc(displayName)}">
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
                ${client.canRedeem ? '🎁 5/5 Premio' : `${client.activeCount}/${totalSlots}`}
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
              <button type="button" class="btn-icon" data-action="edit" data-client-id="${esc(client.id)}" aria-label="Editar">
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
    updateConnectionBadge();
    renderKpis();
    renderQuickSelectList();
    renderClientDesk();
    renderClientsDirectory();
  }

  async function refreshData(silent) {
    const refreshBtn = document.getElementById('admin-refresh-btn');
    if (!silent) namespace.ui.setButtonLoading(refreshBtn, true, 'Actualizando...');

    const res = await namespace.db.getAdminDashboardData();
    if (!silent) namespace.ui.setButtonLoading(refreshBtn, false);

    if (!res.ok) {
      namespace.ui.showToast(res.error || 'Error cargando datos del panel.', 'danger');
      return false;
    }

    state.clients = res.clients;
    state.kpis = res.kpis;

    // Keep selected client if still exists, otherwise pre-select first client for fast desk view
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
     Camera QR Scanner (`html5-qrcode`)
     ======================================================================== */

  async function stopQrScanner() {
    const panel = document.getElementById('qr-scanner-panel');
    const errEl = document.getElementById('qr-scanner-error');
    const toggleBtn = document.getElementById('toggle-qr-scanner-btn');

    if (state.scannerInstance && state.scannerActive) {
      try {
        await state.scannerInstance.stop();
        await state.scannerInstance.clear();
      } catch (_err) {
        // Ignore stop errors gracefully
      }
    }

    state.scannerActive = false;
    if (panel) panel.hidden = true;
    if (errEl) {
      errEl.hidden = true;
      errEl.textContent = '';
    }
    if (toggleBtn) {
      toggleBtn.querySelector('span').textContent = 'Escanear QR de clienta';
    }
  }

  async function handleQrDecoded(decodedText) {
    const parsed = namespace.validation.parseQrPayload(decodedText);
    if (!parsed) {
      namespace.ui.showToast('El código QR escaneado no corresponde a una tarjeta válida.', 'danger');
      return;
    }

    await stopQrScanner();

    const matched = state.clients.find(
      (c) => (parsed.id && c.id === parsed.id) || (parsed.telefono && c.telefono === parsed.telefono)
    );

    if (!matched) {
      namespace.ui.showToast('No encontramos una clienta registrada con ese código QR.', 'danger');
      return;
    }

    state.selectedClientId = matched.id;
    switchTab('stamps');
    renderQuickSelectList();
    renderClientDesk();
    namespace.ui.showToast(`📷 QR leído: ${matched.nombre || matched.telefonoDisplay}`, 'vip');
  }

  async function startQrScanner() {
    const panel = document.getElementById('qr-scanner-panel');
    const errEl = document.getElementById('qr-scanner-error');
    const toggleBtn = document.getElementById('toggle-qr-scanner-btn');

    if (state.scannerActive) {
      await stopQrScanner();
      return;
    }

    if (panel) panel.hidden = false;
    if (errEl) {
      errEl.hidden = true;
      errEl.textContent = '';
    }

    if (typeof global.Html5Qrcode !== 'function') {
      if (errEl) {
        errEl.textContent = 'No se pudo cargar la librería de cámara. Usa el buscador manual debajo.';
        errEl.hidden = false;
      }
      namespace.ui.showToast('Cámara no disponible en este momento. Usa el buscador manual.', 'danger');
      return;
    }

    try {
      state.scannerInstance = new global.Html5Qrcode('qr-reader-mount');
      await state.scannerInstance.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 210, height: 210 } },
        (decodedText) => {
          handleQrDecoded(decodedText);
        },
        () => {
          // Normal per-frame no-QR scan callback: ignore silently
        }
      );

      state.scannerActive = true;
      if (toggleBtn) {
        toggleBtn.querySelector('span').textContent = 'Detener cámara QR';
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
  }

  /* ========================================================================
     Modals: Create/Edit Client, History Detail, Confirm Delete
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

    setEditorFieldError('editor-name-group', 'editor-name-error', '');
    setEditorFieldError('editor-phone-group', 'editor-phone-error', '');

    if (clientId) {
      const client = state.clients.find((c) => c.id === clientId);
      if (!client) return;

      title.textContent = 'Editar Clienta';
      subtitle.textContent = 'Actualiza el nombre, teléfono o preferencias de manicure.';
      submitBtn.textContent = 'Guardar cambios';

      idInput.value = client.id;
      nameInput.value = client.nombre || '';
      phoneInput.value = client.telefonoDisplay || '';
      notesInput.value = client.notas || '';
    } else {
      title.textContent = 'Nueva Clienta ✨';
      subtitle.textContent = 'Registra una nueva clienta para empezar a acumular sus sesiones.';
      submitBtn.textContent = 'Crear clienta';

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
        <p class="table-stamps-meta">${pluralize(client.rewardsCompleted, 'premio 20% canjeado', 'premios 20% canjeados')}</p>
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
      global.scrollTo({ top: 0, behavior: 'smooth' });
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
        if (res.unlockedReward) {
          namespace.ui.showToast(
            `🎉 ¡${label} completó 5/5 sesiones (${servicio})! Ya puede reclamar su 20% de descuento.`,
            'vip'
          );
        } else {
          const count = res.client ? res.client.activeCount : '';
          namespace.ui.showToast(`✨ Sesión de ${servicio} registrada para ${label} (${count}/5).`);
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
          namespace.ui.showToast(
            `🎁 ¡Descuento del 20% aplicado a ${label}! Su ciclo se reinició en 0/5 manteniendo su historial.`,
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

    // Create / Edit Client Form Submit
    const editorForm = document.getElementById('client-editor-form');
    if (editorForm) {
      editorForm.addEventListener('submit', async (event) => {
        event.preventDefault();

        const clientId = document.getElementById('editor-client-id').value;
        const nameInput = document.getElementById('editor-client-name');
        const phoneInput = document.getElementById('editor-client-phone');
        const notesInput = document.getElementById('editor-client-notes');
        const submitBtn = document.getElementById('editor-submit-btn');

        const nameCheck = namespace.validation.validateRequiredName(nameInput.value);
        const phoneCheck = namespace.validation.validatePhone(phoneInput.value);

        setEditorFieldError('editor-name-group', 'editor-name-error', nameCheck.valid ? '' : nameCheck.message);
        setEditorFieldError('editor-phone-group', 'editor-phone-error', phoneCheck.valid ? '' : phoneCheck.message);

        if (!nameCheck.valid) {
          nameInput.focus();
          return;
        }
        if (!phoneCheck.valid) {
          phoneInput.focus();
          return;
        }

        namespace.ui.setButtonLoading(submitBtn, true, 'Guardando...');
        const payload = {
          nombre: nameCheck.value,
          telefono: phoneCheck.digits,
          notas: notesInput.value,
        };

        const res = clientId
          ? await namespace.db.updateClientAdmin(clientId, payload)
          : await namespace.db.createClientAdmin(payload);

        namespace.ui.setButtonLoading(submitBtn, false);

        if (!res.ok) {
          setEditorFieldError('editor-phone-group', 'editor-phone-error', res.error);
          phoneInput.focus();
          return;
        }

        namespace.ui.closeModal(document.getElementById('client-editor-modal'));
        if (res.client && res.client.id) {
          state.selectedClientId = res.client.id;
        }
        await refreshData(true);
        namespace.ui.showToast(
          clientId
            ? `✨ Datos de ${nameCheck.value} actualizados`
            : `💅 ¡${nameCheck.value} registrada en el club!`
        );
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
  }

  async function open() {
    switchTab('stamps');
    return refreshData(true);
  }

  async function cleanup() {
    await stopQrScanner();
  }

  namespace.adminDashboard = {
    bindEvents,
    open,
    cleanup,
    refreshData,
    switchTab,
  };
})(window);
