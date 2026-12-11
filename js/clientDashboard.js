/**
 * AFIANZA TUS UÑAS — Panel de la Clienta (Vista Usuaria · Solo Lectura)
 *
 * Seguridad: La clienta nunca puede crear, modificar ni eliminar sesiones.
 * Muestra:
 *  - Tarjeta de Sellos Digital (Ciclo de 5 sesiones -> Cupón Dorado/Rosa 20% en 5/5)
 *  - Código QR único escaneable por la manicurista
 *  - Botón de WhatsApp con mensaje prellenado
 *  - Historial completo de visitas (fecha y servicio)
 */
(function initClientDashboard(global) {
  'use strict';

  const namespace = (global.AfianzaApp = global.AfianzaApp || {});

  let activeUserId = null;

  function renderStampSlots(activeCount, totalSlots) {
    const slots = [];

    for (let i = 1; i <= totalSlots; i += 1) {
      const illuminated = i <= activeCount;
      slots.push(`
        <div
          class="loyalty-slot ${illuminated ? 'is-illuminated' : ''}"
          role="listitem"
          aria-label="Sesión ${i}: ${illuminated ? 'Completada' : 'Pendiente'}"
        >
          <svg
            width="25"
            height="25"
            class="${illuminated ? '' : 'loyalty-slot__icon-opaque'}"
            aria-hidden="true"
          >
            <use href="${i === totalSlots && illuminated ? '#icon-gift' : '#icon-logo-polish'}"></use>
          </svg>
          <span class="loyalty-slot__num">${i}ª</span>
          <span class="loyalty-slot__sub">${illuminated ? 'Lista ✨' : 'Pendiente'}</span>
        </div>
      `);
    }

    return slots.join('');
  }

  function renderRewardBanner(profile, spa) {
    const total = spa.stampsPerCycle;
    const remaining = Math.max(0, total - profile.activeCount);

    if (remaining === 0) {
      const codeTail = String(profile.telefono || '0000').slice(-4);
      return `
        <div class="vip-coupon-ticket">
          <div>
            <p class="vip-coupon-ticket__title">🎉 ¡Tienes tu ${spa.discountPercent}% de Descuento Listo!</p>
            <p class="vip-coupon-ticket__desc">
              Completaste <strong>${total}/${total} sesiones</strong>. Muestra tu código QR en el spa para reclamar tu premio y comenzar una nueva tarjeta.
            </p>
          </div>
          <span class="vip-coupon-code">${namespace.ui.escapeHtml(spa.couponPrefix)}-${namespace.ui.escapeHtml(codeTail)}</span>
        </div>
      `;
    }

    const msg =
      remaining === 1
        ? `¡Ya casi lo logras! Solo te falta <strong>1 sesión más</strong> para reclamar tu <strong>${spa.discountPercent}% de descuento</strong> ✨`
        : `Te faltan <strong>${remaining} sesiones</strong> para desbloquear tu cupón del <strong>${spa.discountPercent}% de descuento</strong> ✨`;

    return `
      <div class="loyalty-status-banner">
        <div class="loyalty-status-banner__icon" aria-hidden="true">
          <svg width="20" height="20"><use href="#icon-sparkle"></use></svg>
        </div>
        <p>${msg}</p>
      </div>
    `;
  }

  function renderSessionsHistoryHtml(sesiones) {
    const spa = namespace.getActiveSpa();
    const esc = namespace.ui.escapeHtml;

    if (!sesiones || sesiones.length === 0) {
      return `
        <div class="empty-state">
          <div class="empty-state__icon" aria-hidden="true">
            <svg width="24" height="24"><use href="#icon-logo-polish"></use></svg>
          </div>
          <p><strong>Aún no tienes visitas registradas.</strong></p>
          <p style="margin-top: 4px;">Muestra tu código QR en ${esc(spa.fullName)} y empieza a sumar tus 5 sesiones ✨</p>
        </div>
      `;
    }

    const items = sesiones
      .map((ses) => {
        const isRedeemed = Boolean(ses.canjeada);
        return `
          <li class="history-item">
            <div class="history-item__left">
              <span class="history-item__icon ${isRedeemed ? 'history-item__icon--redeemed' : ''}" aria-hidden="true">
                <svg width="16" height="16"><use href="${isRedeemed ? '#icon-gift' : '#icon-sparkle'}"></use></svg>
              </span>
              <div>
                <span class="history-item__label">${esc(ses.servicio)}</span>
                <span class="history-item__sub">${esc(namespace.validation.formatDateES(ses.fecha_visita, true))}</span>
              </div>
            </div>
            <div class="history-item__right">
              <span class="session-pill ${isRedeemed ? 'session-pill--redeemed' : ''}">
                ${isRedeemed ? 'Canjeada ✓' : 'Activa ✨'}
              </span>
            </div>
          </li>
        `;
      })
      .join('');

    return `<ul class="history-list">${items}</ul>`;
  }

  async function renderClientQr(profile) {
    const frame = document.getElementById('client-qr-frame');
    const tag = document.getElementById('client-qr-label');
    if (!frame) return;

    const qrPayload = `AFIANZA:${profile.telefono}`;

    if (tag) {
      tag.textContent = `ID: ${profile.telefonoDisplay}`;
    }

    if (typeof global.QRCode !== 'function') {
      frame.innerHTML = '<div class="app-loading-ring" style="width: 32px; height: 32px;" aria-label="Generando QR"></div>';
      try {
        await namespace.ui.loadExternalScript(
          'https://cdn.jsdelivr.net/npm/qrcodejs@1.0.0/qrcode.min.js',
          'QRCode'
        );
      } catch (_err) {
        // Handled cleanly by fallback below
      }
    }

    frame.innerHTML = '';

    if (typeof global.QRCode === 'function') {
      try {
        new global.QRCode(frame, {
          text: qrPayload,
          width: 156,
          height: 156,
          colorDark: '#2D2235',
          colorLight: '#FFFFFF',
          correctLevel: global.QRCode.CorrectLevel ? global.QRCode.CorrectLevel.M : 0,
        });
        return;
      } catch (_err) {
        // Fallback below if library fails
      }
    }

    frame.innerHTML = `<p style="font-size: 0.78rem; color: var(--text-muted); padding: 12px;">Código: <strong>${namespace.ui.escapeHtml(qrPayload)}</strong></p>`;
  }

  function updateWhatsAppLink(profile, spa) {
    const waBtn = document.getElementById('client-whatsapp-btn');
    if (!waBtn) return;

    const cleanWaPhone = String(spa.whatsappPhone || '573000000000').replace(/\D/g, '');
    const clientIntro = profile.nombre ? `Soy ${profile.nombre}` : `Mi celular es ${profile.telefonoDisplay}`;
    const rewardNote = profile.canRedeem
      ? ` ¡Ya completé mis ${spa.stampsPerCycle} sesiones y quiero reclamar mi ${spa.discountPercent}% de descuento!`
      : '';

    const message = `¡Hola! ${clientIntro} y me gustaría agendar mi próxima cita en ${spa.fullName} 💅✨${rewardNote}`;
    waBtn.href = `https://wa.me/${cleanWaPhone}?text=${encodeURIComponent(message)}`;
  }

  function renderProfile(profile) {
    const spa = namespace.getActiveSpa();
    const totalSlots = spa.stampsPerCycle;

    const avatarEl = document.getElementById('client-dash-avatar');
    const titleEl = document.getElementById('welcome-client-title');
    const phoneSpan = document.querySelector('#welcome-client-phone span');
    const addNameBtn = document.getElementById('client-add-name-trigger');
    const inlineForm = document.getElementById('client-inline-name-form');

    const visitsStat = document.getElementById('client-stat-visits');
    const rewardsStat = document.getElementById('client-stat-rewards');

    const cardEl = document.getElementById('client-loyalty-card');
    const eyebrowEl = document.getElementById('client-card-eyebrow');
    const cardTitleEl = document.getElementById('client-card-title');
    const badgeEl = document.getElementById('client-stamps-badge');
    const progressFill = document.getElementById('client-progress-fill');
    const stampsContainer = document.getElementById('client-loyalty-stamps');
    const bannerContainer = document.getElementById('client-reward-banner');

    const historyCount = document.getElementById('client-history-count');
    const historyContainer = document.getElementById('client-history-container');

    avatarEl.textContent = namespace.validation.getInitials(profile.nombre);
    titleEl.textContent = profile.nombre ? `¡Hola, ${profile.nombre}! ✨` : '¡Bienvenida de nuevo! ✨';
    if (phoneSpan) phoneSpan.textContent = profile.telefonoDisplay;

    const hasName = Boolean(profile.nombre);
    addNameBtn.hidden = hasName;
    if (hasName) inlineForm.hidden = true;

    visitsStat.textContent = String(profile.totalSessions || 0);
    rewardsStat.textContent = String(profile.rewardsCompleted || 0);

    // Transform card into golden-pink VIP coupon at 5/5!
    const isRewardReady = profile.canRedeem;
    cardEl.classList.toggle('is-reward-ready', isRewardReady);

    eyebrowEl.textContent = isRewardReady
      ? `CUPÓN DORADO · ${spa.discountPercent}% DE DESCUENTO`
      : 'Tarjeta de Fidelidad Digital';
    cardTitleEl.textContent = isRewardReady
      ? '¡Felicidades, Premio Desbloqueado!'
      : `Tus Sellos · ${spa.fullName}`;

    badgeEl.textContent = isRewardReady
      ? `🎉 ${Math.min(profile.activeCount, totalSlots)} de ${totalSlots} · ¡Cupón Listo!`
      : `Llevas ${profile.activeCount} de ${totalSlots} sesiones`;
    badgeEl.classList.toggle('loyalty-badge--gold', isRewardReady);

    const pct = Math.min(100, Math.round((profile.activeCount / totalSlots) * 100));
    progressFill.style.width = `${pct}%`;

    stampsContainer.innerHTML = renderStampSlots(profile.activeCount, totalSlots);
    bannerContainer.innerHTML = renderRewardBanner(profile, spa);

    renderClientQr(profile);
    updateWhatsAppLink(profile, spa);

    const len = (profile.sesiones || []).length;
    historyCount.textContent = `${len} ${len === 1 ? 'sesión' : 'sesiones'}`;
    historyContainer.innerHTML = renderSessionsHistoryHtml(profile.sesiones);
  }

  async function open(userId) {
    activeUserId = userId;
    const res = await namespace.db.getClientProfile(userId);
    if (!res.ok) {
      namespace.ui.showToast(res.error || 'No pudimos cargar tu cuenta.', 'danger');
      return false;
    }
    renderProfile(res.profile);
    return true;
  }

  function bindEvents() {
    const addNameBtn = document.getElementById('client-add-name-trigger');
    const inlineForm = document.getElementById('client-inline-name-form');
    const inlineInput = document.getElementById('client-inline-name-input');
    const inlineSubmit = document.getElementById('client-inline-name-submit');

    if (addNameBtn && inlineForm && inlineInput) {
      addNameBtn.addEventListener('click', () => {
        inlineForm.hidden = false;
        addNameBtn.hidden = true;
        inlineInput.focus();
      });

      inlineForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (!activeUserId) return;

        const check = namespace.validation.validateRequiredName(inlineInput.value);
        if (!check.valid) {
          namespace.ui.showToast(check.message, 'danger');
          inlineInput.focus();
          return;
        }

        namespace.ui.setButtonLoading(inlineSubmit, true, 'Guardando...');
        const res = await namespace.db.updateOwnClientName(activeUserId, check.value);
        namespace.ui.setButtonLoading(inlineSubmit, false);

        if (!res.ok) {
          namespace.ui.showToast(res.error || 'No se pudo actualizar tu nombre.', 'danger');
          return;
        }

        inlineInput.value = '';
        inlineForm.hidden = true;
        await open(activeUserId);
        namespace.ui.showToast(`¡Listo, ${check.value}! Tu perfil quedó actualizado ✨`);
      });
    }
  }

  function reset() {
    activeUserId = null;
  }

  namespace.clientDashboard = {
    bindEvents,
    open,
    reset,
    renderSessionsHistoryHtml,
  };
})(window);
