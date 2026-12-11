/**
 * AFIANZA TUS UÑAS — Panel de la Clienta (Solo Lectura · 5 Sesiones + QR + WhatsApp + Cambio de PIN)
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

  function formatDiscountLabel(discountPercent) {
    return discountPercent === 100
      ? 'Sesión Gratis (100% de descuento)'
      : `${discountPercent}% de descuento`;
  }

  function renderRewardBanner(profile, spa, discountPercent) {
    const total = spa.stampsPerCycle;
    const remaining = Math.max(0, total - profile.activeCount);
    const rewardLabel = formatDiscountLabel(discountPercent);

    if (remaining === 0) {
      const codeTail = String(profile.telefono || '0000').slice(-4);
      return `
        <div class="vip-coupon-ticket">
          <div>
            <p class="vip-coupon-ticket__title">🎉 ¡Tienes tu ${discountPercent === 100 ? 'Sesión Gratis (100%)' : `${discountPercent}% de Descuento`} Listo!</p>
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
        ? `¡Ya casi lo logras! Solo te falta <strong>1 sesión más</strong> para reclamar tu <strong>${rewardLabel}</strong> ✨`
        : `Te faltan <strong>${remaining} sesiones</strong> para desbloquear tu cupón de <strong>${rewardLabel}</strong> ✨`;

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
          <p style="margin-top: 4px;">Muestra tu código QR en ${esc(spa.fullName)} y empieza a sumar tus ${spa.stampsPerCycle} sesiones ✨</p>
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
        // Fallback below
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
        // Fallback below
      }
    }

    frame.innerHTML = `<p style="font-size: 0.78rem; color: var(--text-muted); padding: 12px;">Código: <strong>${namespace.ui.escapeHtml(qrPayload)}</strong></p>`;
  }

  function updateWhatsAppLink(profile, spa, settings) {
    const waBtn = document.getElementById('client-whatsapp-btn');
    if (!waBtn) return;

    const cleanWaPhone = namespace.validation.normalizeWhatsAppPhone(
      (settings && settings.whatsappPhone) || spa.defaultWhatsappPhone
    );
    const discountPercent = (settings && settings.discountPercent) || spa.discountPercent;
    const clientIntro = profile.nombre ? `Soy ${profile.nombre}` : `Mi celular es ${profile.telefonoDisplay}`;
    const rewardNote = profile.canRedeem
      ? ` ¡Ya completé mis ${spa.stampsPerCycle} sesiones y quiero reclamar mi ${formatDiscountLabel(discountPercent)}!`
      : '';

    const message = `¡Hola! ${clientIntro} y me gustaría agendar mi próxima cita en ${spa.fullName} 💅✨${rewardNote}`;
    waBtn.href = `https://wa.me/${cleanWaPhone}?text=${encodeURIComponent(message)}`;
  }

  function renderProfile(profile, settings) {
    const spa = namespace.getActiveSpa();
    const totalSlots = spa.stampsPerCycle;
    const discountPercent = (settings && settings.discountPercent) || spa.discountPercent;

    const avatarEl = document.getElementById('client-dash-avatar');
    const titleEl = document.getElementById('welcome-client-title');
    const phoneSpan = document.querySelector('#welcome-client-phone span');
    const addNameBtn = document.getElementById('client-add-name-trigger');
    const inlineForm = document.getElementById('client-inline-name-form');

    const visitsStat = document.getElementById('client-stat-visits');
    const rewardsStat = document.getElementById('client-stat-rewards');
    const rewardsStatLbl = document.getElementById('client-stat-rewards-lbl');
    const waDiscountText = document.getElementById('client-wa-discount-text');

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

    if (addNameBtn) addNameBtn.hidden = true;
    if (inlineForm) inlineForm.hidden = true;

    visitsStat.textContent = String(profile.totalSessions || 0);
    rewardsStat.textContent = String(profile.rewardsCompleted || 0);
    if (rewardsStatLbl) rewardsStatLbl.textContent = `Premios ${discountPercent}%`;
    if (waDiscountText) waDiscountText.textContent = formatDiscountLabel(discountPercent);

    const isRewardReady = profile.canRedeem;
    cardEl.classList.toggle('is-reward-ready', isRewardReady);

    eyebrowEl.textContent = isRewardReady
      ? `CUPÓN DORADO · ${discountPercent === 100 ? 'SESIÓN GRATIS (100%)' : `${discountPercent}% DE DESCUENTO`}`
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
    bannerContainer.innerHTML = renderRewardBanner(profile, spa, discountPercent);

    renderClientQr(profile);
    updateWhatsAppLink(profile, spa, settings);

    const len = (profile.sesiones || []).length;
    historyCount.textContent = `${len} ${len === 1 ? 'sesión' : 'sesiones'}`;
    historyContainer.innerHTML = renderSessionsHistoryHtml(profile.sesiones);
  }

  async function open(userId) {
    activeUserId = userId;
    const [profRes, settings] = await Promise.all([
      namespace.db.getClientProfile(userId),
      namespace.db.getAppSettings(),
    ]);

    if (!profRes.ok) {
      namespace.ui.showToast(profRes.error || 'No pudimos cargar tu cuenta.', 'danger');
      return false;
    }

    renderProfile(profRes.profile, settings);
    return true;
  }

  function bindEvents() {
    const openPinModalBtn = document.getElementById('open-client-pin-modal-btn');
    const pinModal = document.getElementById('client-pin-modal');
    const pinForm = document.getElementById('client-change-pin-form');
    const currentInput = document.getElementById('client-current-pin');
    const newInput = document.getElementById('client-new-pin');
    const confirmInput = document.getElementById('client-confirm-new-pin');
    const errorEl = document.getElementById('client-change-pin-error');
    const submitBtn = document.getElementById('client-change-pin-submit-btn');

    function setPinFormError(msg) {
      if (!errorEl) return;
      errorEl.textContent = msg || '';
      errorEl.classList.toggle('is-visible', Boolean(msg));
    }

    if (openPinModalBtn && pinModal) {
      openPinModalBtn.addEventListener('click', () => {
        if (pinForm) pinForm.reset();
        setPinFormError('');
        namespace.ui.openModal(pinModal, '#client-current-pin');
      });
    }

    // Only allow digits in the PIN fields
    [currentInput, newInput, confirmInput].forEach((inp) => {
      if (!inp) return;
      inp.addEventListener('input', () => {
        inp.value = inp.value.replace(/\D/g, '').slice(0, 4);
        setPinFormError('');
      });
    });

    if (pinForm) {
      pinForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (!activeUserId) return;

        const cur = (currentInput.value || '').replace(/\D/g, '');
        const next = (newInput.value || '').replace(/\D/g, '');
        const conf = (confirmInput.value || '').replace(/\D/g, '');

        if (cur.length !== 4) {
          setPinFormError('Ingresa tu PIN actual de 4 dígitos.');
          currentInput.focus();
          return;
        }
        if (next.length !== 4) {
          setPinFormError('Tu nuevo PIN debe tener exactamente 4 dígitos.');
          newInput.focus();
          return;
        }
        if (next !== conf) {
          setPinFormError('La confirmación del nuevo PIN no coincide.');
          confirmInput.focus();
          return;
        }
        if (cur === next) {
          setPinFormError('Elige un PIN diferente al actual.');
          newInput.focus();
          return;
        }

        namespace.ui.setButtonLoading(submitBtn, true, 'Actualizando...');
        const res = await namespace.db.changeClientOwnPin({
          userId: activeUserId,
          currentPin: cur,
          newPin: next,
        });
        namespace.ui.setButtonLoading(submitBtn, false);

        if (!res.ok) {
          setPinFormError(res.error || 'No se pudo actualizar tu PIN.');
          return;
        }

        namespace.ui.closeModal(pinModal);
        pinForm.reset();
        namespace.ui.showToast('🔒 ¡Tu PIN personal fue actualizado con éxito!');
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
