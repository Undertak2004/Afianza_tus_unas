-- ============================================================================
-- AFIANZA TUS UÑAS — Esquema PostgreSQL optimizado para Supabase
-- Ejecuta este script completo en: Supabase Dashboard -> SQL Editor -> New Query
-- ============================================================================

-- 1. Extensión para generación segura de UUIDs
create extension if not exists "pgcrypto";

-- 2. Tabla: usuarios (clientas y administrador/a)
create table if not exists public.usuarios (
  id uuid primary key default gen_random_uuid(),
  nombre text not null default '',
  telefono text not null unique,
  rol text not null default 'clienta' check (rol in ('clienta', 'admin')),
  pin_admin text null,
  notas text not null default '',
  fecha_registro timestamptz not null default now()
);

-- Índices optimizados para búsquedas instantáneas por teléfono y rol
create unique index if not exists idx_usuarios_telefono on public.usuarios (telefono);
create index if not exists idx_usuarios_rol on public.usuarios (rol);

-- 3. Tabla: sesiones (historial permanente + ciclo activo de 5 sesiones)
create table if not exists public.sesiones (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references public.usuarios(id) on delete cascade,
  servicio text not null,
  canjeada boolean not null default false,
  fecha_visita timestamptz not null default now()
);

-- Índices optimizados para:
--  a) Contar sesiones sin canjear por clienta (ciclo 0..5)
--  b) Consultar sesiones de hoy, regla anti-fraude (6h) e historial ordenado
create index if not exists idx_sesiones_usuario_canjeada
  on public.sesiones (usuario_id, canjeada);

create index if not exists idx_sesiones_usuario_fecha
  on public.sesiones (usuario_id, fecha_visita desc);

create index if not exists idx_sesiones_fecha_visita
  on public.sesiones (fecha_visita desc);

-- 4. Regla Anti-Fraude a nivel de base de datos (respaldo del bloqueo de 6 horas)
create or replace function public.validar_antifraude_6h()
returns trigger
language plpgsql
as $$
declare
  ultima_visita timestamptz;
begin
  select fecha_visita
    into ultima_visita
    from public.sesiones
   where usuario_id = new.usuario_id
   order by fecha_visita desc
   limit 1;

  if ultima_visita is not null and (new.fecha_visita - ultima_visita) < interval '6 hours' then
    raise exception 'ANTI_FRAUD_6H: Esta clienta ya recibió una sesión en las últimas 6 horas.';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_sesiones_antifraude_6h on public.sesiones;
create trigger trg_sesiones_antifraude_6h
  before insert on public.sesiones
  for each row
  execute function public.validar_antifraude_6h();

-- 5. Políticas RLS (Row Level Security) para pruebas rápidas con clave Anon
-- Nota: Como el acceso usa celular + PIN en tabla `usuarios` (sin Supabase Auth email),
-- habilitamos RLS con políticas abiertas para operar inmediatamente en el spa.
-- Para máxima seguridad al escalar, migra las mutaciones admin a Edge Functions o RPC con PIN.
alter table public.usuarios enable row level security;
alter table public.sesiones enable row level security;

drop policy if exists "usuarios_select_all" on public.usuarios;
create policy "usuarios_select_all" on public.usuarios for select using (true);

drop policy if exists "usuarios_insert_all" on public.usuarios;
create policy "usuarios_insert_all" on public.usuarios for insert with check (true);

drop policy if exists "usuarios_update_all" on public.usuarios;
create policy "usuarios_update_all" on public.usuarios for update using (true) with check (true);

drop policy if exists "usuarios_delete_all" on public.usuarios;
create policy "usuarios_delete_all" on public.usuarios for delete using (true);

drop policy if exists "sesiones_select_all" on public.sesiones;
create policy "sesiones_select_all" on public.sesiones for select using (true);

drop policy if exists "sesiones_insert_all" on public.sesiones;
create policy "sesiones_insert_all" on public.sesiones for insert with check (true);

drop policy if exists "sesiones_update_all" on public.sesiones;
create policy "sesiones_update_all" on public.sesiones for update using (true) with check (true);

-- 6. Usuario Administrador inicial de prueba
-- Teléfono: 3000000000 | PIN: 1234
insert into public.usuarios (nombre, telefono, rol, pin_admin)
values ('Administradora Spa', '3000000000', 'admin', '1234')
on conflict (telefono) do nothing;

-- ============================================================================
-- CÓMO CAMBIAR EL TELÉFONO Y PIN DEL ADMINISTRADOR DESPUÉS DE PROBAR:
-- Ejecuta en el SQL Editor reemplazando con tus datos reales:
--
--   update public.usuarios
--      set nombre = 'Camila Admin',
--          telefono = '3101234567',
--          pin_admin = '4829'
--    where rol = 'admin' and telefono = '3000000000';
-- ============================================================================
