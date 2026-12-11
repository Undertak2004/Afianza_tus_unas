# Afianza Tus Uñas · Club Digital de Fidelidad para Spas de Uñas

Aplicación web responsive (*Cute & Clean Spa* con Glassmorphism) para gestionar tarjetas digitales de sellos, códigos QR, historial de visitas y premios de fidelización (20% de descuento cada 5 sesiones) conectada a **Supabase (PostgreSQL)**.

---

## Características principales

- **Diseño Responsive & Glassmorphism**: degradado pastel `#E0F2FE` → `#FCE7F3`, tarjetas de cristal esmerilado, botones tipo píldora `#EC4899`, ilustración SVG editorial de manicure y flujo móvil de 2 vistas (*Bienvenida → Acceso*).
- **Panel de Clienta (Solo Lectura)**:
  - Tarjeta digital de **5 sesiones** con íconos iluminados/opacos y transformación a **Cupón Dorado/Rosa del 20%** al completar `5/5`.
  - **Código QR único** generado dinámicamente (`qrcodejs`) para escanear en caja.
  - **Botón de WhatsApp** prellenado (*"Agendar mi próxima cita"*).
  - Historial permanente de visitas con fecha, servicio y estado (`Activa` / `Canjeada ✓`).
- **Panel de Administración (Dueño / Manicurista)**:
  - **Resumen rápido (3 KPIs)**: Clientas registradas, Sesiones realizadas hoy y Premios pendientes por canjear.
  - **Escáner QR con cámara** (`html5-qrcode`) + **Buscador manual** por celular o nombre.
  - **Ficha de Gestión**: selector de servicios (*Semipermanente, Acrílicas con tip, Baño de acrílico, Press On, Pedi Spa*), **regla anti-fraude de 6 horas** (en frontend y trigger SQL) y botón **"Aplicar Descuento y Reiniciar Ciclo"** sin borrar el historial.
  - **Administrar Clientas**: directorio con buscador, filtros por estado, creación, edición, historial y eliminación segura.
- **Arquitectura preparada para Multi-Spa**: opera hoy con 1 solo centro activo sin complejidad extra, pero centralizada en `js/config.js` para escalar a múltiples spas cuando se requiera.

---

## Estructura del proyecto

```text
Afianza_tus_unas/
├── index.html               # Estructura semántica, SVG hero, paneles y modales
├── .env.example             # Plantilla de variables VITE_SUPABASE_URL / ANON_KEY
├── .gitignore
├── README.md
├── css/
│   ├── tokens.css           # Paleta "Cute & Clean Spa", tipografías y tokens glass
│   ├── styles.css           # Estilos base, navbar, hero, formularios y modales
│   ├── dashboard.css        # Panel clienta, cupón dorado, QR, escáner y admin CRUD
│   └── responsive.css       # Adaptación escritorio (2 columnas) y móvil (2 vistas)
├── js/
│   ├── env.js               # Puente de variables de entorno (estático y Vite)
│   ├── config.js            # Configuración del spa activo, servicios y datos demo
│   ├── supabaseClient.js    # Cliente oficial de Supabase v2
│   ├── validation.js        # Normalización de celulares, parser QR y fechas
│   ├── database.js          # Capa de datos async (Supabase + Modo Demo Local)
│   ├── ui.js                # Control de pantallas, spinners, modales y toasts
│   ├── clientDashboard.js   # Panel solo lectura de clienta, QR y WhatsApp
│   ├── adminDashboard.js    # KPIs, escáner QR, ficha, anti-fraude y CRUD clientas
│   └── app.js               # Arranque, persistencia de sesión y eventos
└── supabase/
    └── schema.sql           # Tablas usuarios/sesiones, índices, trigger 6h y RLS
```

---

## Configuración rápida con Supabase (3 pasos)

1. **Crea las tablas:** en [Supabase](https://supabase.com/) abre **SQL Editor → New Query**, pega el contenido de `supabase/schema.sql` y ejecútalo.
2. **Obtén tus credenciales:** ve a **Project Settings → API** y copia `Project URL` y `anon public key`.
3. **Configúralas en tu app:**
   - **Con Vite / Vercel / Netlify:** crea un archivo `.env` basado en `.env.example` (o agrega las variables en el panel de despliegue):
     ```env
     VITE_SUPABASE_URL=https://tu-proyecto.supabase.co
     VITE_SUPABASE_ANON_KEY=tu_clave_publica_anon
     VITE_WHATSAPP_PHONE=573147334197
     ```
   - **Sin compilación (estático / GitHub Pages):** pega esos mismos valores directamente en `js/env.js`.

---

## Seguridad y acceso

- **Clientas:** al registrarse definen un nombre distintivo único y su PIN personal de 4 dígitos (encriptado con `bcrypt` en PostgreSQL). Pueden cambiarlo desde su perfil, y la administradora puede asignarles un nuevo PIN en caso de olvido sin visualizar el anterior.
- **Administración:** las credenciales administrativas se almacenan únicamente encriptadas en Supabase y nunca se exponen en el código fuente.
- **WhatsApp:** el enlace de citas es editable directamente desde **Panel Admin → Configuración**.
