/**
 * AFIANZA CON CONFIANZA — Motor Multi-Negocio, Temas Dinámicos e Ilustraciones en Vivo
 *
 * Resuelve el negocio activo por `?negocio=<slug>` (o 'afianza-tus-unas' por defecto),
 * aplica colores, textos, marca, ilustración SVG y reglas de fidelización en vivo,
 * y escucha `postMessage('AFIANZA_LIVE_PREVIEW')` para vista previa instantánea desde /startup/.
 */
(function initTenantEngine(global) {
  'use strict';

  const namespace = (global.AfianzaApp = global.AfianzaApp || {});

  const DEFAULT_BUSINESS = {
    id: null,
    slug: 'afianza-tus-unas',
    nombre: 'Afianza Tus Uñas',
    brand_eyebrow: 'AFIANZA',
    brand_title: 'Tus Uñas',
    es_demo: false,
    rubro: 'nails',
    color_bg_top: '#E0F2FE',
    color_bg_bottom: '#FCE7F3',
    color_primary: '#EC4899',
    badge_text: 'Club de Fidelidad Digital · Nail Spa',
    hero_title: '¡Tus uñas perfectas, siempre premiadas!',
    hero_subtitle: 'Acumula tus visitas de forma digital y segura. ¡En tu 5ª sesión tendrás un super descuento!',
    cta_text: 'Comenzar ✨',
    ilustracion: 'nails',
    servicios: ['Semipermanente', 'Acrílicas con tip', 'Baño de acrílico', 'Press On', 'Pedi Spa'],
    sesiones_meta: 5,
    descuento_porcentaje: 20,
    antifraude_horas: 6,
    whatsapp_telefono: '573147334197',
    prefijo_cupon: 'VIP-AFIANZA',
  };

  let activeBusiness = { ...DEFAULT_BUSINESS };
  let nailsOriginalSvgMarkup = null;
  let livePreviewOverride = false;

  /* ---- Color Utilities (Hex -> RGB, Lighter/Darker Shades) ---- */

  function hexToRgb(hex) {
    const clean = String(hex || '').replace('#', '').trim();
    if (!/^[0-9a-fA-F]{6}$/.test(clean)) return { r: 236, g: 72, b: 153 };
    return {
      r: parseInt(clean.slice(0, 2), 16),
      g: parseInt(clean.slice(2, 4), 16),
      b: parseInt(clean.slice(4, 6), 16),
    };
  }

  function shiftColor(hex, amount) {
    const { r, g, b } = hexToRgb(hex);
    const clamp = (n) => Math.max(0, Math.min(255, Math.round(n)));
    const nr = clamp(r + amount);
    const ng = clamp(g + amount);
    const nb = clamp(b + amount);
    return `#${[nr, ng, nb].map((x) => x.toString(16).padStart(2, '0')).join('')}`;
  }

  /* ---- Boutique SVG Illustrations per Rubro (lightweight, zero-filter 60fps) ---- */

  function getIllustrationSvg(type, primaryHex, metaCount) {
    const c = primaryHex || '#EC4899';
    const cLight = shiftColor(c, 55);
    const cDark = shiftColor(c, -26);
    const badgeLabel = `${metaCount || 5}ª VIP`;

    if (type === 'nails' && nailsOriginalSvgMarkup) {
      return nailsOriginalSvgMarkup.replace(/\d+ª VIP/g, badgeLabel);
    }

    if (type === 'beauty') {
      return `
        <svg class="hero-illustration-svg" viewBox="0 0 400 250" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Ilustración de salón de belleza y estética">
          <defs>
            <radialGradient id="bHalo1" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="${cLight}" stop-opacity="0.55"/><stop offset="100%" stop-color="${cLight}" stop-opacity="0"/></radialGradient>
            <linearGradient id="bMirror" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#FFFFFF"/><stop offset="100%" stop-color="#F8FAFC"/></linearGradient>
            <linearGradient id="bGold" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#FEF3C7"/><stop offset="55%" stop-color="#F59E0B"/><stop offset="100%" stop-color="${c}"/></linearGradient>
            <linearGradient id="bAccent" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${cLight}"/><stop offset="100%" stop-color="${c}"/></linearGradient>
          </defs>
          <circle cx="200" cy="126" r="102" fill="url(#bHalo1)"/>
          <ellipse class="svg-shadow-breathe" cx="200" cy="230" rx="95" ry="9" fill="${c}" opacity="0.14"/>
          <!-- Vanity Mirror -->
          <g class="svg-float-slow">
            <rect x="148" y="34" width="104" height="142" rx="52" fill="url(#bGold)"/>
            <rect x="155" y="41" width="90" height="128" rx="45" fill="url(#bMirror)" stroke="#FFFFFF" stroke-width="2"/>
            <path d="M174 72L218 118M172 98L198 124" stroke="${cLight}" stroke-width="5" stroke-linecap="round" opacity="0.55"/>
            <rect x="193" y="176" width="14" height="32" rx="4" fill="url(#bGold)"/>
            <rect x="166" y="204" width="68" height="14" rx="7" fill="#FFFFFF" stroke="url(#bGold)" stroke-width="2"/>
          </g>
          <!-- Lipstick Left -->
          <g class="svg-float-alt" transform="rotate(-10 88 156)">
            <rect x="72" y="138" width="32" height="62" rx="9" fill="#FFFFFF" stroke="${cDark}" stroke-width="1.4" stroke-opacity="0.45"/>
            <rect x="76" y="122" width="24" height="18" rx="4" fill="url(#bGold)"/>
            <path d="M80 122V94C80 86 96 82 96 92V122H80Z" fill="url(#bAccent)"/>
            <path d="M84 96V114" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round" opacity="0.75"/>
          </g>
          <!-- Makeup Brush Right -->
          <g class="svg-float-alt" transform="rotate(14 314 148)">
            <rect x="307" y="114" width="14" height="86" rx="7" fill="url(#bAccent)"/>
            <rect x="305" y="96" width="18" height="22" rx="4" fill="url(#bGold)"/>
            <path d="M294 96C294 72 302 58 314 58C326 58 334 72 334 96H294Z" fill="#FFF1F7" stroke="${c}" stroke-width="1.4" stroke-opacity="0.45"/>
          </g>
          <!-- Badge -->
          <g class="svg-float-slow">
            <rect x="28" y="34" width="84" height="36" rx="18" fill="rgba(255,255,255,0.94)" stroke="#FFFFFF" stroke-width="1.5"/>
            <circle cx="47" cy="52" r="10.5" fill="${c}" opacity="0.16"/>
            <path d="M47 46.2L48.2 50.2L52.2 51.4L48.2 52.6L47 56.6L45.8 52.6L41.8 51.4L45.8 50.2L47 46.2Z" fill="${c}"/>
            <text x="64" y="56" fill="#2D2235" font-family="Poppins, sans-serif" font-size="11.5" font-weight="700">${badgeLabel}</text>
          </g>
          <path class="svg-sparkle-pulse" d="M286 38L289 47L298 50L289 53L286 62L283 53L274 50L283 47L286 38Z" fill="${c}"/>
          <path class="svg-sparkle-pulse svg-sparkle-pulse--delay" d="M122 66L124 72L130 74L124 76L122 82L120 76L114 74L120 72L122 66Z" fill="#F59E0B"/>
        </svg>
      `;
    }

    if (type === 'barber') {
      return `
        <svg class="hero-illustration-svg" viewBox="0 0 400 250" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Ilustración de barbería moderna">
          <defs>
            <linearGradient id="brMain" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${cLight}"/><stop offset="100%" stop-color="${c}"/></linearGradient>
            <linearGradient id="brMetal" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#FFFFFF"/><stop offset="100%" stop-color="#CBD5E1"/></linearGradient>
          </defs>
          <circle cx="200" cy="126" r="96" fill="${c}" opacity="0.1"/>
          <ellipse class="svg-shadow-breathe" cx="200" cy="230" rx="92" ry="9" fill="${c}" opacity="0.16"/>
          <!-- Barber Shield Emblem -->
          <g class="svg-float-slow">
            <rect x="138" y="42" width="124" height="156" rx="34" fill="#FFFFFF" stroke="${c}" stroke-width="2" stroke-opacity="0.3"/>
            <!-- Sleek Crossed Scissors -->
            <path d="M174 84L228 144M226 84L172 144" stroke="${c}" stroke-width="7" stroke-linecap="round"/>
            <circle cx="174" cy="154" r="14" fill="none" stroke="${cDark}" stroke-width="5"/>
            <circle cx="226" cy="154" r="14" fill="none" stroke="${cDark}" stroke-width="5"/>
            <circle cx="200" cy="114" r="4.5" fill="#F59E0B"/>
          </g>
          <!-- Mini Barber Pole Left -->
          <g class="svg-float-alt" transform="rotate(-8 78 148)">
            <rect x="64" y="96" width="28" height="96" rx="14" fill="#FFFFFF" stroke="${c}" stroke-width="1.6"/>
            <path d="M66 116L90 104M66 142L90 130M66 168L90 156" stroke="${c}" stroke-width="6" stroke-linecap="round"/>
            <rect x="60" y="88" width="36" height="10" rx="5" fill="${cDark}"/>
            <rect x="60" y="188" width="36" height="10" rx="5" fill="${cDark}"/>
          </g>
          <!-- Comb Right -->
          <g class="svg-float-alt" transform="rotate(10 318 148)">
            <rect x="304" y="92" width="26" height="104" rx="8" fill="url(#brMain)"/>
            <path d="M304 108H318M304 120H318M304 132H318M304 144H318M304 156H318M304 168H318M304 180H318" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round"/>
          </g>
          <g class="svg-float-slow">
            <rect x="28" y="34" width="84" height="36" rx="18" fill="rgba(255,255,255,0.95)"/>
            <circle cx="47" cy="52" r="10.5" fill="${c}" opacity="0.16"/>
            <path d="M47 46.2L48.2 50.2L52.2 51.4L48.2 52.6L47 56.6L45.8 52.6L41.8 51.4L45.8 50.2L47 46.2Z" fill="${c}"/>
            <text x="64" y="56" fill="#2D2235" font-family="Poppins, sans-serif" font-size="11.5" font-weight="700">${badgeLabel}</text>
          </g>
          <path class="svg-sparkle-pulse" d="M294 36L297 45L306 48L297 51L294 60L291 51L282 48L291 45L294 36Z" fill="#F59E0B"/>
        </svg>
      `;
    }

    if (type === 'cafe') {
      return `
        <svg class="hero-illustration-svg" viewBox="0 0 400 250" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Ilustración de cafetería y fidelidad">
          <defs>
            <linearGradient id="cfCup" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#FFFFFF"/><stop offset="100%" stop-color="#FFF7ED"/></linearGradient>
            <linearGradient id="cfSleeve" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${cLight}"/><stop offset="100%" stop-color="${c}"/></linearGradient>
          </defs>
          <circle cx="200" cy="130" r="96" fill="${c}" opacity="0.12"/>
          <ellipse class="svg-shadow-breathe" cx="200" cy="230" rx="92" ry="9" fill="${c}" opacity="0.14"/>
          <!-- Steam -->
          <path class="svg-float-alt" d="M174 68C170 54 184 48 180 34M200 62C196 48 210 42 206 28M226 68C222 54 236 48 232 34" stroke="${c}" stroke-width="3.2" stroke-linecap="round" opacity="0.55"/>
          <!-- Latte Cup -->
          <g class="svg-float-slow">
            <path d="M142 96H258L244 196C242 208 232 216 220 216H180C168 216 158 208 156 196L142 96Z" fill="url(#cfCup)" stroke="${cDark}" stroke-width="1.8" stroke-opacity="0.4"/>
            <path d="M254 114H272C284 114 292 124 290 138C288 152 278 162 264 162H248" stroke="${c}" stroke-width="8" stroke-linecap="round"/>
            <rect x="134" y="84" width="132" height="18" rx="9" fill="#FFFFFF" stroke="${c}" stroke-width="1.6" stroke-opacity="0.45"/>
            <!-- Sleeve with Heart -->
            <path d="M149 130H251L245 178H155L149 130Z" fill="url(#cfSleeve)"/>
            <path d="M200 164C200 164 187 156 187 147C187 143 190 140 194 140C196.6 140 198.8 141.6 200 143.6C201.2 141.6 203.4 140 206 140C210 140 213 143 213 147C213 156 200 164 200 164Z" fill="#FFFFFF"/>
          </g>
          <g class="svg-float-slow">
            <rect x="28" y="34" width="84" height="36" rx="18" fill="rgba(255,255,255,0.95)"/>
            <circle cx="47" cy="52" r="10.5" fill="${c}" opacity="0.16"/>
            <path d="M47 46.2L48.2 50.2L52.2 51.4L48.2 52.6L47 56.6L45.8 52.6L41.8 51.4L45.8 50.2L47 46.2Z" fill="${c}"/>
            <text x="64" y="56" fill="#2D2235" font-family="Poppins, sans-serif" font-size="11.5" font-weight="700">${badgeLabel}</text>
          </g>
          <path class="svg-sparkle-pulse" d="M306 54L309 63L318 66L309 69L306 78L303 69L294 66L303 63L306 54Z" fill="${c}"/>
          <path class="svg-sparkle-pulse svg-sparkle-pulse--delay" d="M98 112L100 118L106 120L100 122L98 128L96 122L90 120L96 118L98 112Z" fill="#F59E0B"/>
        </svg>
      `;
    }

    // wellness / spa facial
    return `
      <svg class="hero-illustration-svg" viewBox="0 0 400 250" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Ilustración de spa y bienestar">
        <defs>
          <linearGradient id="wLotus" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${cLight}"/><stop offset="100%" stop-color="${c}"/></linearGradient>
        </defs>
        <circle cx="200" cy="128" r="98" fill="${c}" opacity="0.12"/>
        <ellipse class="svg-shadow-breathe" cx="200" cy="228" rx="96" ry="9" fill="${c}" opacity="0.15"/>
        <!-- Serene Lotus Flower -->
        <g class="svg-float-slow">
          <path d="M200 54C224 88 232 128 200 176C168 128 176 88 200 54Z" fill="url(#wLotus)"/>
          <path d="M196 176C150 156 122 126 118 88C152 96 178 126 196 176Z" fill="${cLight}" opacity="0.88"/>
          <path d="M204 176C250 156 278 126 282 88C248 96 222 126 204 176Z" fill="${cLight}" opacity="0.88"/>
          <path d="M192 180C140 184 106 168 94 140C132 138 164 152 192 180Z" fill="#FFFFFF" stroke="${c}" stroke-width="1.5" stroke-opacity="0.45"/>
          <path d="M208 180C260 184 294 168 306 140C268 138 236 152 208 180Z" fill="#FFFFFF" stroke="${c}" stroke-width="1.5" stroke-opacity="0.45"/>
          <ellipse cx="200" cy="192" rx="76" ry="12" fill="rgba(255,255,255,0.86)" stroke="${c}" stroke-width="1.2" stroke-opacity="0.35"/>
        </g>
        <g class="svg-float-slow">
          <rect x="28" y="34" width="84" height="36" rx="18" fill="rgba(255,255,255,0.95)"/>
          <circle cx="47" cy="52" r="10.5" fill="${c}" opacity="0.16"/>
          <path d="M47 46.2L48.2 50.2L52.2 51.4L48.2 52.6L47 56.6L45.8 52.6L41.8 51.4L45.8 50.2L47 46.2Z" fill="${c}"/>
          <text x="64" y="56" fill="#2D2235" font-family="Poppins, sans-serif" font-size="11.5" font-weight="700">${badgeLabel}</text>
        </g>
        <path class="svg-sparkle-pulse" d="M298 42L301 51L310 54L301 57L298 66L295 57L286 54L295 51L298 42Z" fill="${c}"/>
        <path class="svg-sparkle-pulse svg-sparkle-pulse--delay" d="M108 72L110 78L116 80L110 82L108 88L106 82L100 80L106 78L108 72Z" fill="#F59E0B"/>
      </svg>
    `;
  }

  /* ---- Resolve Active Slug from URL (?negocio=...) ---- */

  function getRequestedSlug() {
    if (global.__FORCED_BUSINESS_SLUG__) {
      return String(global.__FORCED_BUSINESS_SLUG__).trim().toLowerCase();
    }
    try {
      const params = new URLSearchParams(global.location.search);
      const slug = params.get('negocio');
      if (slug && slug.trim()) {
        return slug.trim().toLowerCase().replace(/[^a-z0-9-]/g, '');
      }
    } catch (_err) {
      // Fallback
    }
    return 'afianza-tus-unas';
  }

  function normalizeBusinessData(row) {
    if (!row) return { ...DEFAULT_BUSINESS };
    const servicios = Array.isArray(row.servicios) && row.servicios.length > 0
      ? row.servicios.map((s) => String(s).trim()).filter(Boolean)
      : DEFAULT_BUSINESS.servicios;

    return {
      ...DEFAULT_BUSINESS,
      ...row,
      servicios,
      sesiones_meta: Math.max(2, Math.min(15, Number(row.sesiones_meta) || 5)),
      descuento_porcentaje: Math.max(1, Math.min(100, Number(row.descuento_porcentaje) || 20)),
      antifraude_horas: Math.max(0, Math.min(72, Number(row.antifraude_horas) ?? 6)),
    };
  }

  function applyThemeVariables(biz) {
    const root = document.documentElement;
    const primary = biz.color_primary || '#EC4899';
    const primaryHover = shiftColor(primary, -22);
    const primaryLight = shiftColor(primary, 36);
    const bgTop = biz.color_bg_top || '#E0F2FE';
    const bgBottom = biz.color_bg_bottom || '#FCE7F3';
    const rgb = hexToRgb(primary);

    root.style.setProperty('--bg-sky', bgTop);
    root.style.setProperty('--bg-blush', bgBottom);
    root.style.setProperty('--bg-gradient', `linear-gradient(180deg, ${bgTop} 0%, ${bgBottom} 100%)`);
    root.style.setProperty('--pink-primary', primary);
    root.style.setProperty('--pink-hover', primaryHover);
    root.style.setProperty('--pink-light', primaryLight);
    root.style.setProperty('--pink-tint', `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.12)`);
    root.style.setProperty(
      '--btn-shadow',
      `0 10px 26px rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.32), 0 3px 8px rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.18)`
    );
    root.style.setProperty(
      '--btn-shadow-hover',
      `0 14px 32px rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.42), 0 4px 12px rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.24)`
    );

    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) themeMeta.setAttribute('content', bgTop);
  }

  function applyBusinessToDOM(bizData) {
    const biz = normalizeBusinessData(bizData);
    activeBusiness = biz;

    // Cache original nails SVG once before any swap
    const illCard = document.querySelector('.hero-illustration-card');
    if (illCard && !nailsOriginalSvgMarkup) {
      nailsOriginalSvgMarkup = illCard.innerHTML;
    }

    // 1. Dynamic Colors
    applyThemeVariables(biz);

    // 2. Document Title
    document.title = `${biz.nombre} · Club Digital de Fidelidad`;

    // 3. Brand Wordmarks
    document.querySelectorAll('.brand-logo__eyebrow').forEach((el) => {
      const isAdminBrand = el.textContent.trim().startsWith('ADMIN');
      el.textContent = isAdminBrand ? `ADMIN · ${biz.brand_eyebrow}` : biz.brand_eyebrow;
    });
    document.querySelectorAll('.brand-logo__name').forEach((el) => {
      el.textContent = biz.brand_title;
    });

    // 4. Hero Copy
    const badgeSpan = document.querySelector('.hero-badge span');
    if (badgeSpan) badgeSpan.textContent = biz.badge_text;

    const heroTitle = document.querySelector('.hero-title');
    if (heroTitle) {
      const parts = biz.hero_title.split(',');
      if (parts.length >= 2) {
        const first = parts[0];
        const rest = parts.slice(1).join(',');
        heroTitle.innerHTML = `${namespace.ui.escapeHtml(first)}, <span class="hero-title__accent">${namespace.ui.escapeHtml(rest.trim())}</span>`;
      } else {
        heroTitle.textContent = biz.hero_title;
      }
    }

    const heroSubtitle = document.querySelector('.hero-subtitle');
    if (heroSubtitle) heroSubtitle.textContent = biz.hero_subtitle;

    const startBtnSpan = document.querySelector('#start-btn span');
    if (startBtnSpan) startBtnSpan.textContent = biz.cta_text;

    // 5. Illustration Swap
    if (illCard) {
      illCard.innerHTML = getIllustrationSvg(biz.ilustracion, biz.color_primary, biz.sesiones_meta);
    }

    // 6. Rewards Preview Card, Steps, Admin Trigger & Footer
    const adminTriggerSpan = document.querySelector('#open-admin-modal-btn span');
    if (adminTriggerSpan) {
      adminTriggerSpan.textContent =
        biz.ilustracion === 'nails'
          ? '¿Eres Manicurista? Acceso admin'
          : '¿Eres Administrador/a? Acceso admin';
    }

    const step2Desc = document.getElementById('landing-step2-desc');
    if (step2Desc) {
      step2Desc.textContent =
        biz.ilustracion === 'nails'
          ? 'Cada vez que consientas tus uñas en el spa, sumamos un sello digital directo a tu cuenta.'
          : `Cada vez que nos visites en ${biz.nombre}, sumamos un sello digital directo a tu cuenta.`;
    }

    const step3Title = document.getElementById('landing-step3-title');
    if (step3Title) {
      step3Title.textContent =
        biz.descuento_porcentaje === 100
          ? `¡Sesión gratis en la ${biz.sesiones_meta}ª!`
          : `¡${biz.descuento_porcentaje}% OFF en la ${biz.sesiones_meta}ª!`;
    }

    const step3Desc = document.getElementById('landing-step3-desc');
    if (step3Desc) {
      step3Desc.textContent = `Al completar ${biz.sesiones_meta} visitas, desbloqueas tu cupón de ${biz.descuento_porcentaje}% de descuento.`;
    }

    const rewardsTitle = document.querySelector('.rewards-showcase__title');
    if (rewardsTitle) {
      rewardsTitle.textContent = `Tu ${biz.sesiones_meta}ª visita viene con ${biz.descuento_porcentaje}% de descuento`;
    }

    const rewardsDesc = document.querySelector('.rewards-showcase__desc');
    if (rewardsDesc) {
      rewardsDesc.textContent =
        biz.ilustracion === 'nails'
          ? 'Cada manicure cuenta. Lleva el control visual de tus sellos y celebra tu fidelidad con un super descuento diseñado para consentirte todavía más.'
          : `Cada visita en ${biz.nombre} cuenta. Lleva el control visual de tus sellos y celebra tu fidelidad con un super premio digital.`;
    }

    const previewBrand = document.querySelector('.stamp-preview-card__brand');
    if (previewBrand) previewBrand.textContent = biz.nombre;

    const previewTag = document.querySelector('.stamp-preview-card__tag');
    if (previewTag) previewTag.textContent = `${biz.sesiones_meta} Visitas = ${biz.descuento_porcentaje}% OFF`;

    const stampDots = document.querySelector('.stamp-dots');
    if (stampDots) {
      const count = biz.sesiones_meta;
      const sampleFilled = Math.max(1, Math.min(count - 1, Math.ceil(count * 0.6)));
      let dotsHtml = '';
      for (let i = 1; i <= count; i += 1) {
        if (i === count) {
          dotsHtml += `<div class="stamp-dot stamp-dot--reward"><svg width="18" height="18" aria-hidden="true"><use href="#icon-gift"></use></svg><span>${i}ª VIP</span></div>`;
        } else if (i <= sampleFilled) {
          dotsHtml += `<div class="stamp-dot stamp-dot--filled"><svg width="18" height="18" aria-hidden="true"><use href="#icon-sparkle"></use></svg><span>${i}ª</span></div>`;
        } else {
          dotsHtml += `<div class="stamp-dot"><span>${i}ª</span></div>`;
        }
      }
      stampDots.innerHTML = dotsHtml;
    }

    const footerP = document.querySelector('.landing-footer p');
    if (footerP) {
      footerP.textContent = `© 2026 ${biz.nombre} · Impulsado por Afianza con Confianza ✨`;
    }

    // 7. Update Config Adapter so every existing controller reads live tenant values seamlessly
    namespace.spas['spa-principal'] = Object.freeze({
      id: biz.id,
      slug: biz.slug,
      brandEyebrow: biz.brand_eyebrow,
      brandTitle: biz.brand_title,
      fullName: biz.nombre,
      couponPrefix: biz.prefijo_cupon,
      discountPercent: biz.descuento_porcentaje,
      stampsPerCycle: biz.sesiones_meta,
      antiFraudHours: biz.antifraude_horas,
      defaultWhatsappPhone: biz.whatsapp_telefono,
      services: Object.freeze(biz.servicios),
    });

    // Notify parent frame (if running inside /demo/ wrapper) to sync tab title
    if (global.parent && global.parent !== global) {
      try {
        global.parent.postMessage({ type: 'AFIANZA_SYNC_TITLE', title: document.title }, '*');
      } catch (_err) {
        // Ignore cross-origin
      }
    }
  }

  async function loadActiveBusiness() {
    const slug = getRequestedSlug();

    if (namespace.supabase && namespace.supabase.isCloudConnected()) {
      const sb = namespace.supabase.getClient();
      const { data, error } = await sb
        .from('negocios')
        .select('*')
        .eq('slug', slug)
        .maybeSingle();

      if (!error && data) {
        if (!livePreviewOverride) applyBusinessToDOM(data);
        notifyPreviewReady();
        return activeBusiness;
      }

      // Fallback to primary business if requested slug doesn't exist
      if (slug !== 'afianza-tus-unas') {
        const { data: primary } = await sb
          .from('negocios')
          .select('*')
          .eq('slug', 'afianza-tus-unas')
          .maybeSingle();

        if (primary) {
          if (!livePreviewOverride) applyBusinessToDOM(primary);
          notifyPreviewReady();
          return activeBusiness;
        }
      }
    }

    if (!livePreviewOverride) applyBusinessToDOM({ ...DEFAULT_BUSINESS, slug });
    notifyPreviewReady();
    return activeBusiness;
  }

  function notifyPreviewReady() {
    if (global.parent && global.parent !== global) {
      try {
        global.parent.postMessage({ type: 'AFIANZA_PREVIEW_READY' }, '*');
      } catch (_err) {
        // Ignore cross-origin
      }
    }
  }

  // Listen for Instant Real-Time Preview messages from the Afianza con Confianza Startup Studio!
  global.addEventListener('message', (event) => {
    if (!event.data || event.data.type !== 'AFIANZA_LIVE_PREVIEW') return;
    if (event.data.business) {
      livePreviewOverride = true;
      applyBusinessToDOM(event.data.business);
    }
  });

  namespace.tenant = {
    getRequestedSlug,
    getActiveBusiness() {
      return activeBusiness;
    },
    loadActiveBusiness,
    applyBusinessToDOM,
    shiftColor,
  };
})(window);
