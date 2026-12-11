/**
 * AFIANZA CON CONFIANZA — Controlador del Panel Maestro SaaS (/startup/)
 * Permite administrar todos los negocios, editar la Plantilla Demo en tiempo real
 * con vista previa instantánea y lanzar nuevos negocios en segundos.
 */
(function initStartupStudio(global) {
  'use strict';

  const namespace = (global.AfianzaApp = global.AfianzaApp || {});
  const SA_SESSION_KEY = 'afianza_con_confianza_master_session_v1';

  const RUBRO_TEMPLATES = {
    nails: {
      rubro: 'nails',
      ilustracion: 'nails',
      color_bg_top: '#E0F2FE',
      color_bg_bottom: '#FCE7F3',
      color_primary: '#EC4899',
      badge_text: 'Club de Fidelidad Digital · Nail Spa',
      hero_title: '¡Tus uñas perfectas, siempre premiadas!',
      hero_subtitle: 'Acumula tus visitas de forma digital y segura. ¡Al completar tu tarjeta tendrás un super descuento!',
      cta_text: 'Comenzar ✨',
      servicios: ['Semipermanente', 'Acrílicas con tip', 'Baño de acrílico', 'Press On', 'Pedi Spa'],
    },
    beauty: {
      rubro: 'beauty',
      ilustracion: 'beauty',
      color_bg_top: '#EDE9FE',
      color_bg_bottom: '#FCE7F3',
      color_primary: '#9333EA',
      badge_text: 'Club VIP · Salón de Belleza',
      hero_title: '¡Tu belleza radiante, siempre premiada!',
      hero_subtitle: 'Acumula sellos digitales en cada cita de cabello, maquillaje o estética y desbloquea tu premio VIP.',
      cta_text: 'Comenzar ✨',
      servicios: ['Corte y Cepillado', 'Manicure Spa', 'Hidratación Facial', 'Diseño de Cejas', 'Colorimetría'],
    },
    barber: {
      rubro: 'barber',
      ilustracion: 'barber',
      color_bg_top: '#E2E8F0',
      color_bg_bottom: '#F8FAFC',
      color_primary: '#1E293B',
      badge_text: 'Club VIP · Barbería Moderna',
      hero_title: '¡Tu estilo impecable, siempre premiado!',
      hero_subtitle: 'Suma tus cortes y perfilados de barba con tu celular. ¡Al completar tu tarjeta recibes descuento especial!',
      cta_text: 'Entrar al club ✨',
      servicios: ['Corte Clásico / Fade', 'Barba y Toalla Caliente', 'Combo Corte + Barba', 'Perfilado de Cejas', 'Limpieza Facial'],
    },
    cafe: {
      rubro: 'cafe',
      ilustracion: 'cafe',
      color_bg_top: '#FEF3C7',
      color_bg_bottom: '#FCE7F3',
      color_primary: '#D97706',
      badge_text: 'Club de Cafeteros · Fidelidad Digital',
      hero_title: '¡Tu café favorito, siempre premiado!',
      hero_subtitle: 'Escanea tu QR en cada visita y disfruta un descuento irresistible al completar tu tarjeta digital.',
      cta_text: 'Sumar mi café ☕',
      servicios: ['Latte Artesanal', 'Cappuccino', 'Cold Brew', 'Brunch Especial', 'Repostería de la Casa'],
    },
    wellness: {
      rubro: 'wellness',
      ilustracion: 'wellness',
      color_bg_top: '#DCFCE7',
      color_bg_bottom: '#E0F2FE',
      color_primary: '#059669',
      badge_text: 'Club de Bienestar · Spa & Relax',
      hero_title: '¡Tu momento de paz, siempre premiado!',
      hero_subtitle: 'Acumula tus sesiones de masajes y cuidado facial de forma digital y reclama tu descuento VIP.',
      cta_text: 'Comenzar ✨',
      servicios: ['Masaje Relajante', 'Limpieza Facial Profunda', 'Drenaje Linfático', 'Exfoliación Corporal', 'Ritual Spa Completo'],
    },
  };

  const state = {
    superadmin: null,
    businesses: [],
    kpis: {},
    editingSlugLocked: false,
    pendingDeleteId: null,
  };

  function getClient() {
    return namespace.supabase.getClient();
  }

  function saveSaSession(sa) {
    try {
      global.localStorage.setItem(SA_SESSION_KEY, JSON.stringify(sa));
    } catch (_err) {}
  }

  function loadSaSession() {
    try {
      const raw = global.localStorage.getItem(SA_SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_err) {
      return null;
    }
  }

  function clearSaSession() {
    try {
      global.localStorage.removeItem(SA_SESSION_KEY);
    } catch (_err) {}
  }

  function getBasePublicUrl() {
    // Resolves parent root of `/startup/` cleanly on both GitHub Pages and localhost
    const url = new URL('../', global.location.href);
    return url.href;
  }

  function getBusinessPublicUrl(slug) {
    const base = getBasePublicUrl();
    if (slug === 'afianza-tus-unas') return base;
    if (slug === 'demo') return `${base}demo/`;
    return `${base}?negocio=${encodeURIComponent(slug)}`;
  }

  function slugify(text) {
    return String(text || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40);
  }

  function showWorkspace(loggedIn) {
    document.getElementById('sa-login-screen').hidden = loggedIn;
    document.getElementById('sa-workspace-screen').hidden = !loggedIn;
  }

  function showStudioView(openStudio) {
    document.getElementById('sa-directory-view').hidden = openStudio;
    document.getElementById('sa-studio-view').hidden = !openStudio;
    global.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ========================================================================
     Load Dashboard & Render Business Cards
     ======================================================================== */

  async function refreshDashboard(silent) {
    if (!state.superadmin) return false;
    const refreshBtn = document.getElementById('sa-refresh-btn');
    if (!silent) namespace.ui.setButtonLoading(refreshBtn, true, 'Actualizando...');

    const { data, error } = await getClient().rpc('rpc_superadmin_dashboard', {
      p_superadmin_id: state.superadmin.id,
    });

    if (!silent) namespace.ui.setButtonLoading(refreshBtn, false);

    if (error || !data || !data.ok) {
      namespace.ui.showToast((error && error.message) || (data && data.error) || 'Error cargando negocios.', 'danger');
      return false;
    }

    state.kpis = data.kpis || {};
    state.businesses = Array.isArray(data.negocios) ? data.negocios : [];
    renderDirectory();
    return true;
  }

  function renderDirectory() {
    document.getElementById('sa-kpi-negocios').textContent = String(state.kpis.total_negocios || 0);
    document.getElementById('sa-kpi-clientas').textContent = String(state.kpis.total_clientas || 0);
    document.getElementById('sa-kpi-sesiones').textContent = String(state.kpis.total_sesiones || 0);
    document.getElementById('sa-kpi-hoy').textContent = String(state.kpis.sesiones_hoy || 0);

    const grid = document.getElementById('sa-businesses-grid');
    if (!grid) return;

    const esc = namespace.ui.escapeHtml;
    grid.innerHTML = state.businesses
      .map((biz) => {
        const publicUrl = getBusinessPublicUrl(biz.slug);
        const isPrimary = biz.slug === 'afianza-tus-unas';
        const isDemo = biz.slug === 'demo' || biz.es_demo;
        const tagLabel = isDemo
          ? '✨ Plantilla Demo en Vivo'
          : isPrimary
            ? '⭐ Negocio Principal'
            : '🏪 Negocio Activo';

        return `
          <article class="glass-card biz-card">
            <div class="biz-card__banner" style="background: linear-gradient(135deg, ${esc(biz.color_bg_top)} 0%, ${esc(biz.color_bg_bottom)} 100%);">
              <span class="biz-card__swatch" style="background: ${esc(biz.color_primary)};" title="Color principal"></span>
              <span class="biz-card__tag ${isDemo ? 'biz-card__tag--demo' : ''}">${tagLabel}</span>
            </div>

            <div class="biz-card__body">
              <div>
                <h2 class="biz-card__title">${esc(biz.nombre)}</h2>
                <p class="biz-card__url">${esc(publicUrl)}</p>
              </div>

              <div class="biz-card__metrics">
                <div class="biz-metric">
                  <span class="biz-metric__val">${biz.total_clientas || 0}</span>
                  <span class="biz-metric__lbl">Clientas</span>
                </div>
                <div class="biz-metric">
                  <span class="biz-metric__val">${biz.total_sesiones || 0}</span>
                  <span class="biz-metric__lbl">Sesiones</span>
                </div>
                <div class="biz-metric">
                  <span class="biz-metric__val">${biz.descuento_porcentaje || 20}%</span>
                  <span class="biz-metric__lbl">Premio (${biz.sesiones_meta || 5}ª)</span>
                </div>
              </div>

              <div class="biz-card__actions">
                <button type="button" class="btn btn-primary btn-primary--sm" style="flex: 1;" data-biz-action="edit" data-biz-id="${esc(biz.id)}">
                  <span>🎨 Personalizar en vivo</span>
                </button>
                <button type="button" class="btn btn-glass" style="padding: 9px 13px; font-size: 0.8rem;" data-biz-action="copy" data-biz-url="${esc(publicUrl)}" title="Copiar enlace">
                  <span>🔗 Link</span>
                </button>
                <a href="${esc(publicUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-glass" style="padding: 9px 13px; font-size: 0.8rem;" title="Abrir página">
                  <span>↗</span>
                </a>
                <button type="button" class="btn btn-glass" style="padding: 9px 13px; font-size: 0.8rem;" data-biz-action="clone" data-biz-id="${esc(biz.id)}" title="Clonar como nuevo negocio">
                  <span>📑 Clonar</span>
                </button>
                ${
                  !isPrimary && !isDemo
                    ? `<button type="button" class="btn-icon btn-icon--danger" data-biz-action="delete" data-biz-id="${esc(biz.id)}" title="Eliminar negocio" aria-label="Eliminar ${esc(biz.nombre)}">🗑️</button>`
                    : ''
                }
              </div>
            </div>
          </article>
        `;
      })
      .join('');
  }

  /* ========================================================================
     Live Split-Screen Studio (Real-Time Preview via postMessage)
     ======================================================================== */

  function readStudioDraft() {
    const rawServices = document.getElementById('st-servicios').value || '';
    const servicios = rawServices
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    return {
      id: document.getElementById('st-id').value || null,
      nombre: document.getElementById('st-nombre').value.trim(),
      slug: slugify(document.getElementById('st-slug').value),
      brand_eyebrow: document.getElementById('st-eyebrow').value.trim() || 'AFIANZA',
      brand_title: document.getElementById('st-brand-title').value.trim(),
      prefijo_cupon: document.getElementById('st-prefix').value.trim().toUpperCase(),
      rubro: document.getElementById('st-ilustracion').value || 'nails',
      ilustracion: document.getElementById('st-ilustracion').value || 'nails',
      color_bg_top: document.getElementById('st-bg-top').value,
      color_bg_bottom: document.getElementById('st-bg-bottom').value,
      color_primary: document.getElementById('st-primary').value,
      badge_text: document.getElementById('st-badge').value.trim(),
      hero_title: document.getElementById('st-hero-title').value.trim(),
      hero_subtitle: document.getElementById('st-hero-sub').value.trim(),
      cta_text: document.getElementById('st-cta').value.trim() || 'Comenzar ✨',
      sesiones_meta: Number(document.getElementById('st-meta').value) || 5,
      descuento_porcentaje: Number(document.getElementById('st-descuento').value) || 20,
      antifraude_horas: Number(document.getElementById('st-antifraude').value) ?? 6,
      whatsapp_telefono: namespace.validation.normalizeWhatsAppPhone(
        document.getElementById('st-whatsapp').value || '573147334197'
      ),
      servicios: servicios.length > 0 ? servicios : ['Servicio Principal'],
    };
  }

  function pushLivePreview() {
    const draft = readStudioDraft();
    const iframe = document.getElementById('studio-preview-iframe');

    document.getElementById('st-bg-top-hex').textContent = draft.color_bg_top.toUpperCase();
    document.getElementById('st-bg-bottom-hex').textContent = draft.color_bg_bottom.toUpperCase();
    document.getElementById('st-primary-hex').textContent = draft.color_primary.toUpperCase();

    const urlHint = document.getElementById('studio-live-url-hint');
    const openLiveLink = document.getElementById('studio-open-live-link');
    const targetUrl = getBusinessPublicUrl(draft.slug || 'nuevo-negocio');
    if (urlHint) urlHint.textContent = `Enlace público: ${targetUrl}`;
    if (openLiveLink && draft.id) {
      openLiveLink.href = targetUrl;
      openLiveLink.hidden = false;
    } else if (openLiveLink) {
      openLiveLink.hidden = true;
    }

    if (iframe && iframe.contentWindow) {
      try {
        iframe.contentWindow.postMessage({ type: 'AFIANZA_LIVE_PREVIEW', business: draft }, '*');
      } catch (_err) {
        // Ignore until iframe loads
      }
    }
  }

  function populateStudioForm(biz, isNewClone) {
    const idVal = isNewClone ? '' : biz.id || '';
    const isProtectedSlug = !isNewClone && (biz.slug === 'afianza-tus-unas' || biz.slug === 'demo');
    state.editingSlugLocked = isProtectedSlug;

    document.getElementById('studio-heading').textContent = idVal
      ? `Editando: ${biz.nombre}`
      : 'Crear Nuevo Negocio ✨';

    document.getElementById('st-id').value = idVal;
    document.getElementById('st-nombre').value = isNewClone ? `${biz.nombre} Nuevo` : biz.nombre || '';
    document.getElementById('st-slug').value = isNewClone ? '' : biz.slug || '';
    document.getElementById('st-slug').disabled = isProtectedSlug;
    document.getElementById('st-eyebrow').value = biz.brand_eyebrow || 'AFIANZA';
    document.getElementById('st-brand-title').value = isNewClone ? '' : biz.brand_title || '';
    document.getElementById('st-prefix').value = isNewClone ? '' : biz.prefijo_cupon || 'VIP-AFIANZA';

    document.getElementById('st-bg-top').value = biz.color_bg_top || '#E0F2FE';
    document.getElementById('st-bg-bottom').value = biz.color_bg_bottom || '#FCE7F3';
    document.getElementById('st-primary').value = biz.color_primary || '#EC4899';

    document.getElementById('st-ilustracion').value = biz.ilustracion || 'nails';
    document.getElementById('st-cta').value = biz.cta_text || 'Comenzar ✨';
    document.getElementById('st-badge').value = biz.badge_text || 'Club de Fidelidad Digital';
    document.getElementById('st-hero-title').value = biz.hero_title || '';
    document.getElementById('st-hero-sub').value = biz.hero_subtitle || '';

    document.getElementById('st-meta').value = String(biz.sesiones_meta || 5);
    document.getElementById('st-descuento').value = String(biz.descuento_porcentaje || 20);
    document.getElementById('st-antifraude').value = String(biz.antifraude_horas ?? 6);
    document.getElementById('st-whatsapp').value = namespace.validation.formatPhoneDisplay(
      biz.whatsapp_telefono || '573147334197'
    );

    const servicesArr = Array.isArray(biz.servicios) ? biz.servicios : [];
    document.getElementById('st-servicios').value = servicesArr.join('\n');

    document.getElementById('st-owner-name').value = isNewClone ? '' : biz.admin_nombre || '';
    document.getElementById('st-owner-phone').value = isNewClone
      ? ''
      : biz.admin_telefono
        ? namespace.validation.formatPhoneDisplay(biz.admin_telefono)
        : '';
    document.getElementById('st-owner-pin').value = '';

    const errEl = document.getElementById('studio-form-error');
    if (errEl) {
      errEl.textContent = '';
      errEl.classList.remove('is-visible');
    }

    const iframe = document.getElementById('studio-preview-iframe');
    const previewSlug = biz.slug || 'demo';
    iframe.onload = () => pushLivePreview();
    iframe.src = `../index.html?negocio=${encodeURIComponent(previewSlug)}&preview=1`;

    showStudioView(true);
    pushLivePreview();
  }

  function applyRubroPreset(rubroKey) {
    const tpl = RUBRO_TEMPLATES[rubroKey];
    if (!tpl) return;

    document.getElementById('st-ilustracion').value = tpl.ilustracion;
    document.getElementById('st-bg-top').value = tpl.color_bg_top;
    document.getElementById('st-bg-bottom').value = tpl.color_bg_bottom;
    document.getElementById('st-primary').value = tpl.color_primary;
    document.getElementById('st-badge').value = tpl.badge_text;
    document.getElementById('st-hero-title').value = tpl.hero_title;
    document.getElementById('st-hero-sub').value = tpl.hero_subtitle;
    document.getElementById('st-cta').value = tpl.cta_text;
    document.getElementById('st-servicios').value = tpl.servicios.join('\n');

    pushLivePreview();
    namespace.ui.showToast('✨ Plantilla aplicada en la vista previa');
  }

  async function saveCurrentStudioBusiness() {
    const errEl = document.getElementById('studio-form-error');
    const saveBtn = document.getElementById('studio-save-btn');
    const setErr = (msg) => {
      errEl.textContent = msg || '';
      errEl.classList.toggle('is-visible', Boolean(msg));
    };

    const draft = readStudioDraft();
    if (!draft.nombre || draft.nombre.length < 2) {
      setErr('Ingresa el nombre del negocio (mínimo 2 letras).');
      document.getElementById('st-nombre').focus();
      return;
    }
    if (!draft.slug || draft.slug.length < 2) {
      setErr('Ingresa un enlace (slug) válido, por ejemplo: luna-spa.');
      document.getElementById('st-slug').focus();
      return;
    }

    const ownerName = document.getElementById('st-owner-name').value.trim();
    const rawOwnerPhone = document.getElementById('st-owner-phone').value.trim();
    const ownerPhone = rawOwnerPhone ? namespace.validation.normalizePhoneDigits(rawOwnerPhone) : '';
    const ownerPin = document.getElementById('st-owner-pin').value.replace(/\D/g, '');

    if (ownerPin && ownerPin.length !== 4) {
      setErr('El PIN del dueño del negocio debe tener exactamente 4 dígitos.');
      document.getElementById('st-owner-pin').focus();
      return;
    }

    setErr('');
    namespace.ui.setButtonLoading(saveBtn, true, 'Publicando...');

    const { data, error } = await getClient().rpc('rpc_superadmin_save_business', {
      p_superadmin_id: state.superadmin.id,
      p_business: draft,
      p_owner_name: ownerName || null,
      p_owner_phone: ownerPhone || null,
      p_owner_pin: ownerPin || null,
    });

    namespace.ui.setButtonLoading(saveBtn, false);

    if (error || !data || !data.ok) {
      const msg = (error && error.message) || (data && data.error) || 'No se pudo guardar el negocio.';
      setErr(msg);
      namespace.ui.showToast(msg, 'danger');
      return;
    }

    const saved = data.negocio;
    document.getElementById('st-id').value = saved.id;
    document.getElementById('st-slug').value = saved.slug;
    document.getElementById('st-owner-pin').value = '';
    document.getElementById('studio-heading').textContent = `Editando: ${saved.nombre}`;

    await refreshDashboard(true);
    pushLivePreview();

    const liveUrl = getBusinessPublicUrl(saved.slug);
    namespace.ui.showToast(`🚀 ¡${saved.nombre} publicado en vivo! (${liveUrl})`, 'vip');
  }

  /* ========================================================================
     Bootstrap & Event Bindings
     ======================================================================== */

  function bindEvents() {
    const loginForm = document.getElementById('sa-login-form');
    const phoneInput = document.getElementById('sa-phone-input');
    const pinInputs = Array.from(document.querySelectorAll('.sa-pin-digit'));
    const loginErr = document.getElementById('sa-login-error');
    const loginBtn = document.getElementById('sa-login-submit');

    const setLoginErr = (msg) => {
      loginErr.textContent = msg || '';
      loginErr.classList.toggle('is-visible', Boolean(msg));
    };

    namespace.ui.bindPinGroup(pinInputs, () => setLoginErr(''));
    phoneInput.addEventListener('input', () => setLoginErr(''));

    // Master Login Submit
    loginForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const phoneCheck = namespace.validation.validatePhone(phoneInput.value);
      if (!phoneCheck.valid) {
        setLoginErr('Ingresa un teléfono maestro válido.');
        phoneInput.focus();
        return;
      }

      const pin = namespace.ui.readPinGroup(pinInputs);
      if (pin.length !== 4) {
        setLoginErr('Completa los 4 dígitos del PIN maestro.');
        pinInputs[0].focus();
        return;
      }

      setLoginErr('');
      namespace.ui.setButtonLoading(loginBtn, true, 'Verificando...');
      const { data, error } = await getClient().rpc('rpc_login_superadmin', {
        p_telefono: phoneCheck.digits,
        p_pin: pin,
      });
      namespace.ui.setButtonLoading(loginBtn, false);

      if (error || !data || !data.ok) {
        setLoginErr((error && error.message) || (data && data.error) || 'Credenciales incorrectas.');
        namespace.ui.clearPinGroup(pinInputs);
        pinInputs[0].focus();
        return;
      }

      state.superadmin = data.superadmin;
      saveSaSession(data.superadmin);
      loginForm.reset();
      namespace.ui.clearPinGroup(pinInputs);

      const ok = await refreshDashboard(true);
      if (ok) {
        showWorkspace(true);
        showStudioView(false);
        namespace.ui.showToast('✨ Bienvenido al Panel Maestro de Afianza con Confianza');
      }
    });

    // Logout
    document.getElementById('sa-logout-btn').addEventListener('click', () => {
      state.superadmin = null;
      clearSaSession();
      showWorkspace(false);
      namespace.ui.showToast('Sesión maestra cerrada.');
    });

    // Refresh
    document.getElementById('sa-refresh-btn').addEventListener('click', async () => {
      const ok = await refreshDashboard(false);
      if (ok) namespace.ui.showToast('Negocios actualizados ✨');
    });

    // "+ Crear Nuevo Negocio"
    document.getElementById('sa-new-biz-btn').addEventListener('click', () => {
      const baseTpl = RUBRO_TEMPLATES.beauty;
      populateStudioForm(
        {
          nombre: '',
          slug: '',
          brand_eyebrow: 'AFIANZA',
          brand_title: '',
          prefijo_cupon: 'VIP-CLUB',
          sesiones_meta: 5,
          descuento_porcentaje: 20,
          antifraude_horas: 6,
          whatsapp_telefono: '573147334197',
          ...baseTpl,
        },
        false
      );
    });

    // Business Grid Card Actions
    document.getElementById('sa-businesses-grid').addEventListener('click', async (event) => {
      const btn = event.target.closest('[data-biz-action]');
      if (!btn) return;
      const action = btn.getAttribute('data-biz-action');
      const bizId = btn.getAttribute('data-biz-id');

      if (action === 'copy') {
        const url = btn.getAttribute('data-biz-url');
        try {
          await global.navigator.clipboard.writeText(url);
          namespace.ui.showToast('🔗 Enlace copiado al portapapeles');
        } catch (_err) {
          namespace.ui.showToast(`Enlace: ${url}`);
        }
        return;
      }

      const biz = state.businesses.find((b) => b.id === bizId);
      if (!biz) return;

      if (action === 'edit') {
        populateStudioForm(biz, false);
        return;
      }

      if (action === 'clone') {
        populateStudioForm(biz, true);
        namespace.ui.showToast('📑 Plantilla clonada. Ponle el nombre y slug del nuevo cliente.');
        return;
      }

      if (action === 'delete') {
        state.pendingDeleteId = biz.id;
        document.getElementById('sa-delete-title').textContent = `¿Eliminar "${biz.nombre}"?`;
        document.getElementById('sa-delete-desc').textContent =
          'Se eliminará este negocio, su configuración y sus registros asociados de forma permanente.';
        namespace.ui.openModal(document.getElementById('sa-delete-modal'));
      }
    });

    // Confirm / Cancel Delete Business
    document.getElementById('sa-cancel-delete-btn').addEventListener('click', () => {
      state.pendingDeleteId = null;
      namespace.ui.closeModal(document.getElementById('sa-delete-modal'));
    });

    document.getElementById('sa-confirm-delete-btn').addEventListener('click', async () => {
      if (!state.pendingDeleteId) return;
      const confirmBtn = document.getElementById('sa-confirm-delete-btn');
      namespace.ui.setButtonLoading(confirmBtn, true, 'Eliminando...');

      const { data, error } = await getClient().rpc('rpc_superadmin_delete_business', {
        p_superadmin_id: state.superadmin.id,
        p_negocio_id: state.pendingDeleteId,
      });

      namespace.ui.setButtonLoading(confirmBtn, false);
      state.pendingDeleteId = null;
      namespace.ui.closeModal(document.getElementById('sa-delete-modal'));

      if (error || !data || !data.ok) {
        namespace.ui.showToast((error && error.message) || (data && data.error) || 'No se pudo eliminar.', 'danger');
        return;
      }

      await refreshDashboard(true);
      namespace.ui.showToast('Negocio eliminado correctamente.', 'danger');
    });

    // Studio Controls
    document.getElementById('studio-back-btn').addEventListener('click', () => {
      showStudioView(false);
    });

    document.getElementById('studio-save-btn').addEventListener('click', saveCurrentStudioBusiness);

    // Auto-slug & brand title convenience when creating a new business
    document.getElementById('st-nombre').addEventListener('input', (event) => {
      const val = event.target.value;
      if (!state.editingSlugLocked && !document.getElementById('st-id').value) {
        document.getElementById('st-slug').value = slugify(val);
        document.getElementById('st-brand-title').value = val;
        const shortPref = slugify(val).replace(/-/g, '').slice(0, 8).toUpperCase();
        if (shortPref) document.getElementById('st-prefix').value = `VIP-${shortPref}`;
      }
      pushLivePreview();
    });

    // Real-time preview sync on every studio input change
    document.getElementById('studio-form').addEventListener('input', pushLivePreview);
    document.getElementById('studio-form').addEventListener('change', pushLivePreview);

    document.getElementById('st-owner-pin').addEventListener('input', (e) => {
      e.target.value = e.target.value.replace(/\D/g, '').slice(0, 4);
    });

    // Rubro Quick Presets
    document.getElementById('st-rubro-presets').addEventListener('click', (event) => {
      const btn = event.target.closest('[data-rubro-preset]');
      if (!btn) return;
      applyRubroPreset(btn.getAttribute('data-rubro-preset'));
    });

    // Color Palette Swatches
    document.getElementById('st-color-presets').addEventListener('click', (event) => {
      const btn = event.target.closest('[data-palette]');
      if (!btn) return;
      const [top, bottom, primary] = btn.getAttribute('data-palette').split(',');
      document.getElementById('st-bg-top').value = top;
      document.getElementById('st-bg-bottom').value = bottom;
      document.getElementById('st-primary').value = primary;
      pushLivePreview();
    });

    // Mobile / Desktop Preview Frame Toggle
    document.querySelectorAll('[data-preview-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.getAttribute('data-preview-mode');
        document.querySelectorAll('[data-preview-mode]').forEach((b) => {
          b.classList.toggle('is-active', b === btn);
        });
        document.getElementById('studio-preview-shell').classList.toggle('is-mobile', mode === 'mobile');
      });
    });

    // Re-push live preview draft right after preview iframe finishes hydrating from Supabase
    global.addEventListener('message', (event) => {
      if (event.data && event.data.type === 'AFIANZA_PREVIEW_READY') {
        const studioView = document.getElementById('sa-studio-view');
        if (studioView && !studioView.hidden) {
          pushLivePreview();
        }
      }
    });
  }

  async function init() {
    bindEvents();
    const saved = loadSaSession();
    if (saved && saved.id) {
      state.superadmin = saved;
      const ok = await refreshDashboard(true);
      if (ok) {
        showWorkspace(true);
        showStudioView(false);
      } else {
        clearSaSession();
        state.superadmin = null;
        showWorkspace(false);
      }
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})(window);
