/**
 * AFIANZA TUS UÑAS — Validación, Formato de Teléfono, Fechas y Parser QR
 */
(function initValidation(global) {
  'use strict';

  const namespace = (global.AfianzaApp = global.AfianzaApp || {});

  /**
   * Normaliza teléfonos colombianos a 10 dígitos canónicos ("3000000000")
   * para que "300 000 0000", "3000000000" y "+57 300 000 0000" coincidan siempre
   * con el campo `usuarios.telefono` en Supabase.
   */
  function normalizePhoneDigits(rawValue) {
    const digits = String(rawValue || '').replace(/\D/g, '');
    if (digits.length === 12 && digits.startsWith('57') && digits[2] === '3') {
      return digits.slice(2);
    }
    return digits;
  }

  function sanitizeName(rawValue) {
    return String(rawValue || '')
      .trim()
      .replace(/\s+/g, ' ');
  }

  function sanitizeNotes(rawValue) {
    return String(rawValue || '')
      .trim()
      .replace(/\s+/g, ' ')
      .slice(0, 140);
  }

  function formatPhoneDisplay(rawValue) {
    const digits = normalizePhoneDigits(rawValue);

    if (digits.length === 10 && digits.startsWith('3')) {
      return `+57 ${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
    }

    const trimmed = String(rawValue || '').trim();
    return trimmed || digits;
  }

  /**
   * Normalizes a WhatsApp number for https://wa.me/<digits> (ensures country code 57 for 10-digit CO mobiles).
   */
  function normalizeWhatsAppPhone(rawValue) {
    const digits = String(rawValue || '').replace(/\D/g, '');
    if (digits.length === 10 && digits.startsWith('3')) {
      return `57${digits}`;
    }
    return digits;
  }

  function validateWhatsAppPhone(rawValue) {
    const digits = normalizeWhatsAppPhone(rawValue);
    if (digits.length < 10 || digits.length > 15) {
      return {
        valid: false,
        message: 'Ingresa un número de WhatsApp válido (ej. 314 733 4197 o con indicativo de país).',
      };
    }
    return {
      valid: true,
      digits,
      display: formatPhoneDisplay(digits),
    };
  }

  function validatePhone(rawValue) {
    const trimmed = String(rawValue || '').trim();
    const digits = normalizePhoneDigits(trimmed);

    if (!trimmed) {
      return {
        valid: false,
        message: 'Por favor ingresa tu número de celular para continuar.',
      };
    }

    if (digits.length < namespace.config.MIN_PHONE_DIGITS) {
      return {
        valid: false,
        message: 'Ingresa un número de celular válido (mínimo 7 dígitos).',
      };
    }

    return {
      valid: true,
      digits,
      display: formatPhoneDisplay(digits),
    };
  }

  function validateRequiredName(rawValue) {
    const clean = sanitizeName(rawValue);
    if (clean.length < 2) {
      return {
        valid: false,
        message: 'Ingresa el nombre completo (mínimo 2 letras).',
      };
    }
    return { valid: true, value: clean };
  }

  function validatePinFormat(pinValue) {
    const cleanPin = String(pinValue || '').replace(/\D/g, '');
    if (cleanPin.length < 4) {
      return {
        valid: false,
        message: 'Completa los 4 dígitos del PIN de administrador.',
      };
    }
    return { valid: true, value: cleanPin };
  }

  /**
   * Extrae un identificador de clienta (UUID o teléfono canónico) desde el contenido de un QR.
   * Soporta: "AFIANZA:<telefono>", "AFIANZA:<uuid>", JSON { id, telefono }, UUID o teléfono directo.
   */
  function parseQrPayload(rawText) {
    const text = String(rawText || '').trim();
    if (!text) return null;

    // 1. Prefijo estándar AFIANZA:...
    if (text.toUpperCase().startsWith('AFIANZA:')) {
      const token = text.slice(8).trim();
      if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(token)) {
        return { id: token };
      }
      const digits = normalizePhoneDigits(token);
      if (digits.length >= 7) return { telefono: digits };
    }

    // 2. JSON opcional
    if (text.startsWith('{') && text.endsWith('}')) {
      try {
        const obj = JSON.parse(text);
        if (obj.id) return { id: String(obj.id) };
        if (obj.telefono) return { telefono: normalizePhoneDigits(obj.telefono) };
      } catch (_err) {
        // Fallback below
      }
    }

    // 3. UUID directo
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(text)) {
      return { id: text };
    }

    // 4. Número de teléfono directo
    const digits = normalizePhoneDigits(text);
    if (digits.length >= 7) {
      return { telefono: digits };
    }

    return null;
  }

  function formatDateES(isoString, includeTime) {
    if (!isoString) return 'Sin visitas aún';
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) return 'Fecha reciente';

    try {
      const opts = includeTime
        ? { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }
        : { day: 'numeric', month: 'short', year: 'numeric' };
      return new Intl.DateTimeFormat('es-CO', opts).format(date);
    } catch (_err) {
      return date.toLocaleDateString();
    }
  }

  function formatDurationShort(ms) {
    const totalMinutes = Math.max(1, Math.ceil(ms / 60000));
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    if (hours > 0 && minutes > 0) return `${hours} h ${minutes} min`;
    if (hours > 0) return `${hours} ${hours === 1 ? 'hora' : 'horas'}`;
    return `${minutes} min`;
  }

  function isSameLocalDay(isoString, referenceDate) {
    if (!isoString) return false;
    const d = new Date(isoString);
    const ref = referenceDate || new Date();
    return (
      d.getFullYear() === ref.getFullYear() &&
      d.getMonth() === ref.getMonth() &&
      d.getDate() === ref.getDate()
    );
  }

  function getInitials(name) {
    const clean = sanitizeName(name);
    if (!clean) return 'AU';
    const parts = clean.split(' ');
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  namespace.validation = {
    normalizePhoneDigits,
    normalizeWhatsAppPhone,
    validateWhatsAppPhone,
    sanitizeName,
    sanitizeNotes,
    formatPhoneDisplay,
    validatePhone,
    validateRequiredName,
    validatePinFormat,
    parseQrPayload,
    formatDateES,
    formatDurationShort,
    isSameLocalDay,
    getInitials,
  };
})(window);
