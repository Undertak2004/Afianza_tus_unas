/**
 * AFIANZA TUS UÑAS — UI Controller (Views, Spinners, Modals & Toasts)
 */
(function initUI(global) {
  'use strict';

  const namespace = (global.AfianzaApp = global.AfianzaApp || {});

  let highlightTimer = null;
  let lastFocusedBeforeModal = null;
  const loadedScripts = new Map();

  /**
   * Lazy-loads heavy third-party scripts (html5-qrcode, qrcodejs) only when needed
   * so initial page load stays ultra-light and fast on mobile connections.
   */
  function loadExternalScript(src, globalName) {
    if (globalName && typeof global[globalName] !== 'undefined') {
      return Promise.resolve(true);
    }
    if (loadedScripts.has(src)) {
      return loadedScripts.get(src);
    }

    const promise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = src;
      script.async = true;
      script.onload = () => resolve(true);
      script.onerror = () => {
        loadedScripts.delete(src);
        reject(new Error(`No se pudo cargar ${src}`));
      };
      document.head.appendChild(script);
    });

    loadedScripts.set(src, promise);
    return promise;
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getElements() {
    return {
      navbar: document.getElementById('desktop-navbar'),
      navLinks: Array.from(document.querySelectorAll('[data-nav-link]')),

      landingScreen: document.getElementById('landing-screen'),
      welcomeScreen: document.getElementById('welcome-screen'),
      adminScreen: document.getElementById('admin-screen'),

      heroStage: document.getElementById('hero-stage'),
      viewWelcome: document.getElementById('view-welcome'),
      viewAccess: document.getElementById('view-access'),
      authCard: document.getElementById('auth-card'),

      clientForm: document.getElementById('client-auth-form'),
      clientSubmitBtn: document.getElementById('client-auth-submit-btn'),
      nameInput: document.getElementById('client-name'),
      phoneGroup: document.getElementById('phone-group'),
      phoneInput: document.getElementById('client-phone'),
      phoneError: document.getElementById('phone-error'),

      adminModal: document.getElementById('admin-modal'),
      adminModalDialog: document.getElementById('admin-modal-dialog'),
      adminPhoneGroup: document.getElementById('admin-phone-group'),
      adminPhoneInput: document.getElementById('admin-phone-input'),
      adminLoginSubmitBtn: document.getElementById('admin-login-submit-btn'),
      pinGroup: document.getElementById('pin-inputs-group'),
      pinInputs: Array.from(document.querySelectorAll('.pin-digit')),
      pinError: document.getElementById('pin-error'),

      loadingOverlay: document.getElementById('app-loading-overlay'),
      toastContainer: document.getElementById('toast-container'),
    };
  }

  function isMobileViewport() {
    return global.innerWidth < namespace.config.MOBILE_BREAKPOINT;
  }

  function syncViewportAccessibility(els) {
    const currentView = els.heroStage.getAttribute('data-mobile-view') || 'welcome';

    if (isMobileViewport()) {
      const isWelcome = currentView === 'welcome';
      els.viewWelcome.inert = !isWelcome;
      els.viewAccess.inert = isWelcome;
      els.viewWelcome.setAttribute('aria-hidden', String(!isWelcome));
      els.viewAccess.setAttribute('aria-hidden', String(isWelcome));
    } else {
      els.viewWelcome.inert = false;
      els.viewAccess.inert = false;
      els.viewWelcome.removeAttribute('aria-hidden');
      els.viewAccess.removeAttribute('aria-hidden');
    }
  }

  function setMobileView(els, targetView) {
    els.heroStage.setAttribute('data-mobile-view', targetView);
    syncViewportAccessibility(els);

    if (isMobileViewport()) {
      global.scrollTo({ top: 0, behavior: 'smooth' });

      if (targetView === 'access') {
        global.setTimeout(() => {
          els.nameInput.focus({ preventScroll: true });
        }, 320);
      }
    }
  }

  function spotlightAuthCard(els, focusTarget) {
    els.authCard.classList.remove('is-highlighted');
    void els.authCard.offsetWidth;
    els.authCard.classList.add('is-highlighted');

    global.clearTimeout(highlightTimer);
    highlightTimer = global.setTimeout(() => {
      els.authCard.classList.remove('is-highlighted');
    }, 1500);

    const inputToFocus = focusTarget === 'phone' ? els.phoneInput : els.nameInput;
    inputToFocus.focus({ preventScroll: true });
  }

  function setPhoneError(els, message) {
    if (message) {
      els.phoneGroup.classList.add('has-error');
      els.phoneError.textContent = message;
      els.phoneError.classList.add('is-visible');
      els.phoneInput.setAttribute('aria-invalid', 'true');
    } else {
      els.phoneGroup.classList.remove('has-error');
      els.phoneError.textContent = '';
      els.phoneError.classList.remove('is-visible');
      els.phoneInput.removeAttribute('aria-invalid');
    }
  }

  function showScreen(els, screenName) {
    els.landingScreen.hidden = screenName !== 'landing';
    els.welcomeScreen.hidden = screenName !== 'welcome';
    els.adminScreen.hidden = screenName !== 'admin';
    global.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ---- Button & Global Loading Spinners ---- */

  function setButtonLoading(btn, isLoading, loadingLabel) {
    if (!btn) return;
    if (isLoading) {
      if (!btn.dataset.originalHtml) {
        btn.dataset.originalHtml = btn.innerHTML;
      }
      btn.classList.add('is-loading');
      btn.disabled = true;
      btn.innerHTML = `<span class="btn-spinner" aria-hidden="true"></span><span>${escapeHtml(loadingLabel || 'Cargando...')}</span>`;
    } else {
      btn.classList.remove('is-loading');
      btn.disabled = false;
      if (btn.dataset.originalHtml) {
        btn.innerHTML = btn.dataset.originalHtml;
        delete btn.dataset.originalHtml;
      }
    }
  }

  function setGlobalLoading(visible, text) {
    const overlay = document.getElementById('app-loading-overlay');
    if (!overlay) return;
    if (text) {
      const label = overlay.querySelector('.app-loading-text');
      if (label) label.textContent = text;
    }
    overlay.hidden = !visible;
  }

  /* ---- Generic Glass Modal Helpers ---- */

  function openModal(modalEl, focusSelector) {
    if (!modalEl) return;
    lastFocusedBeforeModal = document.activeElement;
    modalEl.classList.add('is-open');
    modalEl.setAttribute('aria-hidden', 'false');
    document.body.classList.add('modal-open');

    if (focusSelector) {
      global.setTimeout(() => {
        const target = modalEl.querySelector(focusSelector);
        if (target && typeof target.focus === 'function') {
          target.focus();
        }
      }, 120);
    }
  }

  function closeModal(modalEl) {
    if (!modalEl) return;
    modalEl.classList.remove('is-open');
    modalEl.setAttribute('aria-hidden', 'true');

    const anyStillOpen = Boolean(document.querySelector('.modal-backdrop.is-open'));
    if (!anyStillOpen) {
      document.body.classList.remove('modal-open');
    }

    if (lastFocusedBeforeModal && typeof lastFocusedBeforeModal.focus === 'function') {
      lastFocusedBeforeModal.focus();
      lastFocusedBeforeModal = null;
    }
  }

  function closeAllModals() {
    document.querySelectorAll('.modal-backdrop.is-open').forEach((modalEl) => {
      modalEl.classList.remove('is-open');
      modalEl.setAttribute('aria-hidden', 'true');
    });
    document.body.classList.remove('modal-open');
  }

  /* ---- Admin Login Modal Helpers (Phone + 4-Digit PIN) ---- */

  function clearAdminModalInputs(els) {
    if (els.adminPhoneInput) els.adminPhoneInput.value = '';
    els.pinInputs.forEach((input) => {
      input.value = '';
    });
    setPinError(els, '');
  }

  function getPinValue(els) {
    return els.pinInputs.map((input) => input.value).join('');
  }

  function setPinError(els, message) {
    if (message) {
      els.pinGroup.classList.add('has-error');
      if (els.adminPhoneGroup) els.adminPhoneGroup.classList.add('has-error');
      els.pinError.textContent = message;
      els.pinError.classList.add('is-visible');
      els.adminModalDialog.classList.remove('is-shaking');
      void els.adminModalDialog.offsetWidth;
      els.adminModalDialog.classList.add('is-shaking');
    } else {
      els.pinGroup.classList.remove('has-error');
      if (els.adminPhoneGroup) els.adminPhoneGroup.classList.remove('has-error');
      els.pinError.textContent = '';
      els.pinError.classList.remove('is-visible');
      els.adminModalDialog.classList.remove('is-shaking');
    }
  }

  function openAdminModal(els) {
    clearAdminModalInputs(els);
    openModal(els.adminModal, '#admin-phone-input');
  }

  function closeAdminModal(els) {
    clearAdminModalInputs(els);
    closeModal(els.adminModal);
  }

  /* ---- Toast Notifications ---- */

  function showToast(message, variant) {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = `toast${variant ? ` toast--${variant}` : ''}`;
    toast.setAttribute('role', 'status');
    toast.innerHTML = `<span class="toast__dot" aria-hidden="true"></span><span>${escapeHtml(message)}</span>`;

    container.appendChild(toast);

    global.setTimeout(() => {
      toast.classList.add('is-leaving');
      global.setTimeout(() => {
        if (toast.parentNode) toast.parentNode.removeChild(toast);
      }, 240);
    }, 3800);
  }

  /* ---- Desktop Navbar Scroll ---- */

  function handleScroll(els) {
    if (!els.navbar) return;

    const scrolled = global.scrollY > 18;
    els.navbar.classList.toggle('is-scrolled', scrolled);

    if (isMobileViewport() || els.landingScreen.hidden) return;

    const sections = ['inicio', 'como-funciona', 'premios'];
    let activeId = 'inicio';

    sections.forEach((id) => {
      const section = document.getElementById(id);
      if (section) {
        const rect = section.getBoundingClientRect();
        if (rect.top <= 180) {
          activeId = id;
        }
      }
    });

    els.navLinks.forEach((link) => {
      const matches = link.getAttribute('data-nav-link') === activeId;
      link.classList.toggle('is-active', matches);
    });
  }

  namespace.ui = {
    escapeHtml,
    getElements,
    isMobileViewport,
    syncViewportAccessibility,
    setMobileView,
    spotlightAuthCard,
    setPhoneError,
    showScreen,
    setButtonLoading,
    setGlobalLoading,
    openModal,
    closeModal,
    closeAllModals,
    clearAdminModalInputs,
    getPinValue,
    setPinError,
    openAdminModal,
    closeAdminModal,
    showToast,
    handleScroll,
    loadExternalScript,
  };
})(window);
