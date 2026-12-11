/**
 * AFIANZA TUS UÑAS — Application Entry, 2-Step Client PIN Auth & Session Persistence
 */
(function initApp(global) {
  'use strict';

  const namespace = (global.AfianzaApp = global.AfianzaApp || {});

  const authFlow = {
    step: 'phone', // 'phone' | 'login' | 'setup-pin' | 'register'
    phoneDigits: '',
    phoneDisplay: '',
    existingName: '',
  };

  function setClientAuthStep(els, nextStep, meta) {
    authFlow.step = nextStep;
    els.clientForm.setAttribute('data-auth-step', nextStep);

    namespace.ui.setPhoneError(els, '');
    namespace.ui.setNameError(els, '');
    namespace.ui.setClientPinError(els, '');
    namespace.ui.clearPinGroup(els.clientPinInputs);

    const submitSpan = els.clientSubmitBtn.querySelector('span');

    if (nextStep === 'phone') {
      authFlow.phoneDigits = '';
      authFlow.phoneDisplay = '';
      authFlow.existingName = '';

      els.authCardTitle.textContent = 'Ingresar o Registrarse';
      els.authCardSubtitle.textContent = 'Ingresa tu número de celular para acceder o crear tu tarjeta digital.';
      els.phoneGroup.hidden = false;
      els.authPhoneChip.hidden = true;
      els.nameGroup.hidden = true;
      els.clientPinGroup.hidden = true;
      if (submitSpan) submitSpan.textContent = 'Continuar';
      els.phoneInput.focus({ preventScroll: true });
      return;
    }

    authFlow.phoneDigits = meta.phoneDigits;
    authFlow.phoneDisplay = meta.phoneDisplay;
    authFlow.existingName = meta.nombre || '';

    els.phoneGroup.hidden = true;
    els.authPhoneChip.hidden = false;
    els.authPhoneChipText.textContent = meta.phoneDisplay;
    els.clientPinGroup.hidden = false;

    if (nextStep === 'login') {
      els.authCardTitle.textContent = authFlow.existingName
        ? `¡Hola, ${authFlow.existingName}!`
        : '¡Bienvenida de nuevo!';
      els.authCardSubtitle.textContent = 'Ingresa tu PIN personal de 4 dígitos para entrar.';
      els.nameGroup.hidden = true;
      els.clientPinLabel.innerHTML = '<span>Tu PIN personal (4 dígitos)</span>';
      if (submitSpan) submitSpan.textContent = 'Entrar a mi cuenta';
      global.setTimeout(() => els.clientPinInputs[0]?.focus(), 80);
      return;
    }

    if (nextStep === 'setup-pin') {
      els.authCardTitle.textContent = authFlow.existingName
        ? `¡Hola, ${authFlow.existingName}!`
        : 'Protege tu cuenta';
      els.authCardSubtitle.textContent = 'Crea un PIN personal de 4 dígitos para tus próximos ingresos.';
      els.nameGroup.hidden = true;
      els.clientPinLabel.innerHTML = '<span>Crea tu PIN personal (4 dígitos)</span>';
      if (submitSpan) submitSpan.textContent = 'Guardar PIN y entrar';
      global.setTimeout(() => els.clientPinInputs[0]?.focus(), 80);
      return;
    }

    // nextStep === 'register'
    els.authCardTitle.textContent = 'Crear mi cuenta ✨';
    els.authCardSubtitle.textContent = 'Registra un nombre distintivo y tu PIN personal de 4 dígitos.';
    els.nameGroup.hidden = false;
    els.nameInput.value = '';
    els.clientPinLabel.innerHTML = '<span>Crea tu PIN personal (4 dígitos)</span>';
    if (submitSpan) submitSpan.textContent = 'Crear cuenta y entrar';
    global.setTimeout(() => els.nameInput.focus(), 80);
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
    try {
      if (new URLSearchParams(global.location.search).get('preview') === '1') {
        return;
      }
    } catch (_err) {
      // Ignore
    }

    const session = namespace.db.loadSession();
    if (!session || !session.userId || !session.rol) return;

    namespace.ui.setGlobalLoading(
      true,
      session.rol === 'admin' || session.rol === 'superadmin'
        ? 'Abriendo panel de administración...'
        : 'Cargando tu tarjeta de sellos...'
    );

    try {
      if (session.rol === 'admin' || session.rol === 'superadmin') {
        const ok = await namespace.adminDashboard.open(session.userId, session.rol);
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

    namespace.ui.bindPinGroup(els.clientPinInputs, () => namespace.ui.setClientPinError(els, ''));
    namespace.ui.bindPinGroup(els.pinInputs, () => namespace.ui.setPinError(els, ''));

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
          namespace.ui.spotlightAuthCard(els);
        }
      });
    }

    // Mobile Back Button (Vista 2 -> Vista 1)
    const mobileBackBtn = document.getElementById('mobile-back-btn');
    if (mobileBackBtn) {
      mobileBackBtn.addEventListener('click', () => {
        setClientAuthStep(els, 'phone');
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
          namespace.ui.spotlightAuthCard(els);
        }, 260);
      });
    });

    // Change phone button inside Step 2
    if (els.authChangePhoneBtn) {
      els.authChangePhoneBtn.addEventListener('click', () => {
        setClientAuthStep(els, 'phone');
      });
    }

    // Clear inline errors while typing
    els.phoneInput.addEventListener('input', () => {
      if (els.phoneGroup.classList.contains('has-error')) {
        namespace.ui.setPhoneError(els, '');
      }
    });

    els.nameInput.addEventListener('input', () => {
      if (els.nameGroup.classList.contains('has-error')) {
        namespace.ui.setNameError(els, '');
      }
    });

    if (els.adminPhoneInput) {
      els.adminPhoneInput.addEventListener('input', () => {
        namespace.ui.setPinError(els, '');
      });
    }

    // 2-Step Client Login / Registration Form Submit
    els.clientForm.addEventListener('submit', async (event) => {
      event.preventDefault();

      // STEP 1: Check Phone Number
      if (authFlow.step === 'phone') {
        const phoneCheck = namespace.validation.validatePhone(els.phoneInput.value);
        if (!phoneCheck.valid) {
          namespace.ui.setPhoneError(els, phoneCheck.message);
          els.phoneInput.focus();
          return;
        }

        namespace.ui.setPhoneError(els, '');
        namespace.ui.setButtonLoading(els.clientSubmitBtn, true, 'Verificando...');

        const checkRes = await namespace.db.checkClientPhone(phoneCheck.digits);
        namespace.ui.setButtonLoading(els.clientSubmitBtn, false);

        if (!checkRes.ok) {
          namespace.ui.setPhoneError(els, checkRes.error);
          return;
        }

        const st = checkRes.status;
        if (st.exists && st.is_admin) {
          namespace.ui.setPhoneError(
            els,
            'Este número pertenece a administración. Usa "¿Eres Manicurista? Acceso admin".'
          );
          return;
        }

        const meta = {
          phoneDigits: phoneCheck.digits,
          phoneDisplay: phoneCheck.display,
          nombre: st.nombre || '',
        };

        if (!st.exists) {
          setClientAuthStep(els, 'register', meta);
        } else if (st.has_pin) {
          setClientAuthStep(els, 'login', meta);
        } else {
          setClientAuthStep(els, 'setup-pin', meta);
        }
        return;
      }

      // STEP 2A: Login existing client (or initialize PIN for legacy account)
      if (authFlow.step === 'login' || authFlow.step === 'setup-pin') {
        const pin = namespace.ui.readPinGroup(els.clientPinInputs);
        const pinCheck = namespace.validation.validatePinFormat(pin);
        if (!pinCheck.valid) {
          namespace.ui.setClientPinError(els, 'Ingresa los 4 dígitos de tu PIN personal.');
          const firstEmpty = els.clientPinInputs.find((i) => !i.value) || els.clientPinInputs[0];
          firstEmpty.focus();
          return;
        }

        namespace.ui.setClientPinError(els, '');
        namespace.ui.setButtonLoading(els.clientSubmitBtn, true, 'Entrando...');

        const loginRes = await namespace.db.loginClientWithPin({
          telefono: authFlow.phoneDigits,
          pin: pinCheck.value,
        });

        if (!loginRes.ok) {
          namespace.ui.setButtonLoading(els.clientSubmitBtn, false);
          namespace.ui.setClientPinError(els, loginRes.error);
          namespace.ui.clearPinGroup(els.clientPinInputs);
          els.clientPinInputs[0]?.focus();
          return;
        }

        const loaded = await namespace.clientDashboard.open(loginRes.user.id);
        namespace.ui.setButtonLoading(els.clientSubmitBtn, false);

        if (loaded) {
          els.clientForm.reset();
          setClientAuthStep(els, 'phone');
          namespace.ui.showScreen(els, 'welcome');
          if (loginRes.pinInitialized) {
            namespace.ui.showToast('🔒 ¡PIN personal configurado! Ya puedes entrar con él en tus próximas visitas.');
          }
        }
        return;
      }

      // STEP 2B: Register new client with Unique Name + 4-Digit Personal PIN
      if (authFlow.step === 'register') {
        const nameCheck = namespace.validation.validateRequiredName(els.nameInput.value);
        if (!nameCheck.valid) {
          namespace.ui.setNameError(els, nameCheck.message);
          els.nameInput.focus();
          return;
        }

        const pin = namespace.ui.readPinGroup(els.clientPinInputs);
        const pinCheck = namespace.validation.validatePinFormat(pin);
        if (!pinCheck.valid) {
          namespace.ui.setClientPinError(els, 'Crea tu PIN personal de 4 dígitos.');
          const firstEmpty = els.clientPinInputs.find((i) => !i.value) || els.clientPinInputs[0];
          firstEmpty.focus();
          return;
        }

        namespace.ui.setNameError(els, '');
        namespace.ui.setClientPinError(els, '');
        namespace.ui.setButtonLoading(els.clientSubmitBtn, true, 'Creando cuenta...');

        const regRes = await namespace.db.registerClientWithPin({
          nombre: nameCheck.value,
          telefono: authFlow.phoneDigits,
          pin: pinCheck.value,
        });

        if (!regRes.ok) {
          namespace.ui.setButtonLoading(els.clientSubmitBtn, false);
          if (regRes.code === 'DUPLICATE_NAME') {
            namespace.ui.setNameError(els, regRes.error);
            els.nameInput.focus();
          } else if (regRes.code === 'DUPLICATE_PHONE') {
            namespace.ui.showToast(regRes.error, 'danger');
            setClientAuthStep(els, 'phone');
          } else {
            namespace.ui.setClientPinError(els, regRes.error);
          }
          return;
        }

        const loaded = await namespace.clientDashboard.open(regRes.user.id);
        namespace.ui.setButtonLoading(els.clientSubmitBtn, false);

        if (loaded) {
          els.clientForm.reset();
          setClientAuthStep(els, 'phone');
          namespace.ui.showScreen(els, 'welcome');
          namespace.ui.showToast(`✨ ¡Bienvenida, ${regRes.user.nombre}! Tu tarjeta y PIN personal ya están activos.`);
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
        setClientAuthStep(els, 'phone');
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

    // Admin Login Submit (Phone + 4-Digit PIN via bcrypt RPC)
    if (adminPinForm) {
      adminPinForm.addEventListener('submit', async (event) => {
        event.preventDefault();

        const phoneCheck = namespace.validation.validatePhone(els.adminPhoneInput.value);
        if (!phoneCheck.valid) {
          namespace.ui.setPinError(els, 'Ingresa un número de teléfono válido.');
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
          namespace.ui.clearPinGroup(els.pinInputs);
          els.pinInputs[0]?.focus();
          return;
        }

        const loaded = await namespace.adminDashboard.open(authRes.admin.id, authRes.admin.rol);
        namespace.ui.setButtonLoading(els.adminLoginSubmitBtn, false);

        if (loaded) {
          namespace.ui.closeAdminModal(els);
          namespace.ui.showScreen(els, 'admin');
          namespace.ui.showToast('✨ Sesión de administración iniciada.');
        }
      });
    }

    (async () => {
      await namespace.tenant.loadActiveBusiness();
      await restorePersistedSession(els);
    })();
  }

  document.addEventListener('DOMContentLoaded', bootstrap);
})(window);
