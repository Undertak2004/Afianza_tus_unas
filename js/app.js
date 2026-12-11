/**
 * AFIANZA TUS UÑAS — Application Entry, Session Persistence & Event Bindings
 */
(function initApp(global) {
  'use strict';

  const namespace = (global.AfianzaApp = global.AfianzaApp || {});

  function bindPinInputBehavior(els) {
    const inputs = els.pinInputs;

    inputs.forEach((input, index) => {
      input.addEventListener('input', (event) => {
        const digitOnly = event.target.value.replace(/\D/g, '');
        event.target.value = digitOnly.slice(-1);
        namespace.ui.setPinError(els, '');

        if (event.target.value && index < inputs.length - 1) {
          inputs[index + 1].focus();
        }
      });

      input.addEventListener('keydown', (event) => {
        if (event.key === 'Backspace' && !input.value && index > 0) {
          inputs[index - 1].focus();
          inputs[index - 1].value = '';
        }
        if (event.key === 'ArrowLeft' && index > 0) {
          inputs[index - 1].focus();
        }
        if (event.key === 'ArrowRight' && index < inputs.length - 1) {
          inputs[index + 1].focus();
        }
      });

      input.addEventListener('paste', (event) => {
        event.preventDefault();
        const pasted = (event.clipboardData || global.clipboardData)
          .getData('text')
          .replace(/\D/g, '')
          .slice(0, inputs.length);

        if (!pasted) return;

        pasted.split('').forEach((char, offset) => {
          if (inputs[offset]) {
            inputs[offset].value = char;
          }
        });

        const nextIndex = Math.min(pasted.length, inputs.length - 1);
        inputs[nextIndex].focus();
        namespace.ui.setPinError(els, '');
      });
    });
  }

  function bindGlobalModals() {
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const modalId = btn.getAttribute('data-close-modal');
        namespace.ui.closeModal(document.getElementById(modalId));
      });
    });

    document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (event) => {
        if (event.target === backdrop) {
          namespace.ui.closeModal(backdrop);
        }
      });
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        const openModal = document.querySelector('.modal-backdrop.is-open');
        if (openModal) {
          namespace.ui.closeModal(openModal);
        }
      }
    });
  }

  async function restorePersistedSession(els) {
    const session = namespace.db.loadSession();
    if (!session || !session.userId || !session.rol) return;

    namespace.ui.setGlobalLoading(
      true,
      session.rol === 'admin' ? 'Abriendo panel de administración...' : 'Cargando tu tarjeta de sellos...'
    );

    try {
      if (session.rol === 'admin') {
        const ok = await namespace.adminDashboard.open();
        if (ok) {
          namespace.ui.showScreen(els, 'admin');
        } else {
          namespace.db.clearSession();
        }
      } else if (session.rol === 'clienta') {
        const ok = await namespace.clientDashboard.open(session.userId);
        if (ok) {
          namespace.ui.showScreen(els, 'welcome');
        } else {
          namespace.db.clearSession();
        }
      }
    } finally {
      namespace.ui.setGlobalLoading(false);
    }
  }

  function bootstrap() {
    const els = namespace.ui.getElements();

    namespace.clientDashboard.bindEvents();
    namespace.adminDashboard.bindEvents();
    bindGlobalModals();

    namespace.ui.syncViewportAccessibility(els);
    namespace.ui.handleScroll(els);

    global.addEventListener('resize', () => {
      namespace.ui.syncViewportAccessibility(els);
    });

    global.addEventListener(
      'scroll',
      () => {
        namespace.ui.handleScroll(els);
      },
      { passive: true }
    );

    // "Comenzar ✨" CTA
    const startBtn = document.getElementById('start-btn');
    if (startBtn) {
      startBtn.addEventListener('click', () => {
        if (namespace.ui.isMobileViewport()) {
          namespace.ui.setMobileView(els, 'access');
        } else {
          namespace.ui.spotlightAuthCard(els, 'name');
        }
      });
    }

    // Mobile Back Button (Vista 2 -> Vista 1)
    const mobileBackBtn = document.getElementById('mobile-back-btn');
    if (mobileBackBtn) {
      mobileBackBtn.addEventListener('click', () => {
        namespace.ui.setPhoneError(els, '');
        namespace.ui.setMobileView(els, 'welcome');
      });
    }

    // Desktop Navbar "Ingresar" & Rewards CTA
    const navLoginBtn = document.getElementById('nav-login-btn');
    const rewardsCtaBtn = document.getElementById('rewards-cta-btn');
    [navLoginBtn, rewardsCtaBtn].forEach((btn) => {
      if (!btn) return;
      btn.addEventListener('click', () => {
        global.scrollTo({ top: 0, behavior: 'smooth' });
        global.setTimeout(() => {
          namespace.ui.spotlightAuthCard(els, 'phone');
        }, 260);
      });
    });

    // Clear inline errors while typing
    els.phoneInput.addEventListener('input', () => {
      if (els.phoneGroup.classList.contains('has-error')) {
        namespace.ui.setPhoneError(els, '');
      }
    });

    if (els.adminPhoneInput) {
      els.adminPhoneInput.addEventListener('input', () => {
        namespace.ui.setPinError(els, '');
      });
    }

    // Client Login / Auto-Registration (Supabase or Demo Mirror)
    els.clientForm.addEventListener('submit', async (event) => {
      event.preventDefault();

      const phoneCheck = namespace.validation.validatePhone(els.phoneInput.value);
      if (!phoneCheck.valid) {
        namespace.ui.setPhoneError(els, phoneCheck.message);
        els.phoneInput.focus();
        return;
      }

      namespace.ui.setPhoneError(els, '');
      namespace.ui.setButtonLoading(els.clientSubmitBtn, true, 'Verificando...');

      const res = await namespace.db.loginOrRegisterClient({
        nombre: els.nameInput.value,
        telefono: phoneCheck.digits,
      });

      if (!res.ok) {
        namespace.ui.setButtonLoading(els.clientSubmitBtn, false);
        namespace.ui.setPhoneError(els, res.error);
        namespace.ui.showToast(res.error, 'danger');
        return;
      }

      const loaded = await namespace.clientDashboard.open(res.user.id);
      namespace.ui.setButtonLoading(els.clientSubmitBtn, false);

      if (loaded) {
        namespace.ui.showScreen(els, 'welcome');
        if (res.isNew) {
          namespace.ui.showToast(
            `✨ ¡Bienvenida${res.user.nombre ? `, ${res.user.nombre}` : ''}! Tu tarjeta digital ya está activa.`
          );
        }
      }
    });

    // Logout (Client & Admin)
    ['client-logout-btn', 'admin-logout-btn'].forEach((id) => {
      const btn = document.getElementById(id);
      if (!btn) return;
      btn.addEventListener('click', async () => {
        await namespace.adminDashboard.cleanup();
        namespace.db.clearSession();
        els.clientForm.reset();
        namespace.ui.setPhoneError(els, '');
        namespace.clientDashboard.reset();
        namespace.ui.closeAllModals();
        namespace.ui.setMobileView(els, 'welcome');
        namespace.ui.showScreen(els, 'landing');
        namespace.ui.showToast('Sesión cerrada correctamente.');
      });
    });

    // Admin Access Modal Controls
    const openAdminBtn = document.getElementById('open-admin-modal-btn');
    const closeAdminBtn = document.getElementById('close-admin-modal-btn');
    const adminPinForm = document.getElementById('admin-pin-form');

    if (openAdminBtn) {
      openAdminBtn.addEventListener('click', () => {
        namespace.ui.openAdminModal(els);
      });
    }

    if (closeAdminBtn) {
      closeAdminBtn.addEventListener('click', () => {
        namespace.ui.closeAdminModal(els);
      });
    }

    bindPinInputBehavior(els);

    // Admin Login Submit (Phone + 4-Digit PIN against `usuarios` where rol='admin')
    if (adminPinForm) {
      adminPinForm.addEventListener('submit', async (event) => {
        event.preventDefault();

        const phoneCheck = namespace.validation.validatePhone(els.adminPhoneInput.value);
        if (!phoneCheck.valid) {
          namespace.ui.setPinError(els, 'Ingresa un número de teléfono de administrador válido.');
          els.adminPhoneInput.focus();
          return;
        }

        const enteredPin = namespace.ui.getPinValue(els);
        const pinFormat = namespace.validation.validatePinFormat(enteredPin);
        if (!pinFormat.valid) {
          namespace.ui.setPinError(els, pinFormat.message);
          const firstEmpty = els.pinInputs.find((inp) => !inp.value) || els.pinInputs[0];
          firstEmpty.focus();
          return;
        }

        namespace.ui.setButtonLoading(els.adminLoginSubmitBtn, true, 'Verificando...');
        const authRes = await namespace.db.authenticateAdmin({
          telefono: phoneCheck.digits,
          pin: pinFormat.value,
        });

        if (!authRes.ok) {
          namespace.ui.setButtonLoading(els.adminLoginSubmitBtn, false);
          namespace.ui.setPinError(els, authRes.error);
          return;
        }

        const loaded = await namespace.adminDashboard.open();
        namespace.ui.setButtonLoading(els.adminLoginSubmitBtn, false);

        if (loaded) {
          namespace.ui.closeAdminModal(els);
          namespace.ui.showScreen(els, 'admin');
          namespace.ui.showToast(`✨ Bienvenida al panel, ${authRes.admin.nombre || 'Administradora'}`);
        }
      });
    }

    // Automatically restore active session if user already logged in
    restorePersistedSession(els);
  }

  document.addEventListener('DOMContentLoaded', bootstrap);
})(window);
