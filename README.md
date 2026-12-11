# Afianza con Confianza · Plataforma Multi-Negocio de Fidelidad Digital

Plataforma web responsive (*Glassmorphism* ligero de alto rendimiento) conectada a **Supabase (PostgreSQL)** para gestionar tarjetas digitales de sellos, códigos QR, historial de visitas y descuentos de fidelización para **Afianza Tus Uñas** y todos los nuevos negocios lanzados desde el **Panel Maestro**.

---

## Portales desplegados (GitHub Pages)

- **Negocio Principal (`Afianza Tus Uñas`):** `/`
- **Plantilla Demo Interactiva (personalizable en vivo):** `/demo/`
- **Panel Maestro Startup (`Afianza con Confianza`):** `/startup/`
- **Nuevos negocios creados desde el Panel Maestro:** `/?negocio=<slug>`

---

## Características principales

- **Panel Maestro (`Afianza con Confianza` · `/startup/`):**
  - Directorio de todos los negocios desplegados con KPIs globales en tiempo real.
  - **Estudio de Personalización en Vivo (Split-Screen):** modifica colores, tipografía de marca, textos hero, ilustración SVG (5 rubros), catálogo de servicios, meta de sesiones, porcentaje de descuento, horas anti-fraude y WhatsApp con vista previa interactiva en móvil y escritorio al instante.
  - **Clonación y creación en segundos:** crea nuevos negocios o clona la Plantilla Demo con administrador propio opcional.
- **Panel de Clienta (Solo Lectura por negocio):**
  - Tarjeta digital de sellos con transformación a **Cupón Dorado/Rosa** al completar la meta.
  - **Código QR único** (`qrcodejs`, carga diferida) + **Botón de WhatsApp** prellenado + cambio de PIN personal.
- **Panel de Administración por Negocio:**
  - KPIs en tiempo real, **Escáner QR con cámara** (`html5-qrcode`, carga diferida) que abre la ficha para seleccionar el servicio antes de registrar, **protección anti-fraude**, CRUD de clientas con restablecimiento ciego de PIN y configuración de descuento y WhatsApp.

---

## Estructura del proyecto

```text
Afianza_tus_unas/
├── index.html               # App principal multi-negocio (?negocio=<slug>)
├── demo/
│   └── index.html           # Portal dedicado de la Plantilla Demo en vivo
├── startup/
│   ├── index.html           # Panel Maestro de la startup "Afianza con Confianza"
│   ├── startup.css          # Estilos del Studio split-screen y directorio
│   └── startup.js           # Controlador de negocios, clonación y vista previa en vivo
├── css/
│   ├── tokens.css           # Paleta base y tokens Glassmorphism dinámicos
│   ├── styles.css           # Navbar, hero, formularios y modales
│   ├── dashboard.css        # Panel clienta, cupón dorado, QR, escáner y admin CRUD
│   └── responsive.css       # Adaptación escritorio y móvil
├── js/
│   ├── env.js               # Puente de variables de entorno (estático y Vite)
│   ├── config.js            # Configuración adaptativa del negocio activo
│   ├── tenant.js            # Motor multi-negocio, temas dinámicos, SVGs y postMessage
│   ├── supabaseClient.js    # Cliente oficial de Supabase v2
│   ├── validation.js        # Normalización de celulares, parser QR y fechas
│   ├── database.js          # Capa de datos tenant-scoped (Supabase RPC + RLS)
│   ├── ui.js                # Control de pantallas, spinners, modales y toasts
│   ├── clientDashboard.js   # Panel solo lectura de clienta, QR y WhatsApp
│   ├── adminDashboard.js    # KPIs, escáner QR, ficha, anti-fraude y CRUD clientas
│   └── app.js               # Arranque, persistencia por negocio y eventos
└── supabase/
    └── schema.sql           # Esquema base de referencia
```

---

## Seguridad y acceso

- **Clientas:** cada negocio mantiene sus datos completamente aislados; al registrarse definen un nombre distintivo único y su PIN personal de 4 dígitos (encriptado con `bcrypt` en PostgreSQL).
- **Administración:** las credenciales administrativas y del Panel Maestro se validan exclusivamente mediante RPCs con `bcrypt` en Supabase y nunca se exponen en el código fuente.
- **WhatsApp:** el enlace de citas es editable directamente desde **Panel Admin → Configuración**.
