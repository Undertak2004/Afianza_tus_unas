-- ============================================================================
-- AFIANZA TUS UÑAS — Esquema PostgreSQL optimizado para Supabase
-- Aplicado en el proyecto AfianzaTusUnas (PostgreSQL 17)
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. Tabla: usuarios (clientas y administrador/a)
create table if not exists public.usuarios (
  id uuid primary key default gen_random_uuid(),
  nombre text not null default '',
  telefono text not null unique,
  rol text not null default 'clienta' check (rol in ('clienta', 'admin')),
  pin_admin text null,
  notas text not null default '',
  fecha_registro timestamptz not null default now()
);

create index if not exists idx_usuarios_rol on public.usuarios (rol);

-- 2. Tabla: sesiones (historial permanente + ciclo activo de 5 sesiones)
create table if not exists public.sesiones (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references public.usuarios(id) on delete cascade,
  servicio text not null,
  canjeada boolean not null default false,
  fecha_visita timestamptz not null default now()
);

create index if not exists idx_sesiones_usuario_canjeada
  on public.sesiones (usuario_id, canjeada);

create index if not exists idx_sesiones_usuario_fecha
  on public.sesiones (usuario_id, fecha_visita desc);

create index if not exists idx_sesiones_fecha_visita
  on public.sesiones (fecha_visita desc);

-- 3. Regla Anti-Fraude de 6 horas en base de datos (con search_path seguro)
create or replace function public.validar_antifraude_6h()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  ultima_visita timestamptz;
begin
  select s.fecha_visita
    into ultima_visita
    from public.sesiones s
   where s.usuario_id = new.usuario_id
   order by s.fecha_visita desc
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

-- 4. Permisos explícitos para Data API + Row Level Security (RLS)
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.usuarios to anon, authenticated;
grant select, insert, update on public.sesiones to anon, authenticated;

alter table public.usuarios enable row level security;
alter table public.sesiones enable row level security;

drop policy if exists "usuarios_select_all" on public.usuarios;
create policy "usuarios_select_all" on public.usuarios
  for select to anon, authenticated using (true);

drop policy if exists "usuarios_insert_all" on public.usuarios;
create policy "usuarios_insert_all" on public.usuarios
  for insert to anon, authenticated with check (true);

drop policy if exists "usuarios_update_all" on public.usuarios;
create policy "usuarios_update_all" on public.usuarios
  for update to anon, authenticated using (true) with check (true);

drop policy if exists "usuarios_delete_all" on public.usuarios;
create policy "usuarios_delete_all" on public.usuarios
  for delete to anon, authenticated using (true);

drop policy if exists "sesiones_select_all" on public.sesiones;
create policy "sesiones_select_all" on public.sesiones
  for select to anon, authenticated using (true);

drop policy if exists "sesiones_insert_all" on public.sesiones;
create policy "sesiones_insert_all" on public.sesiones
  for insert to anon, authenticated with check (true);

drop policy if exists "sesiones_update_all" on public.sesiones;
create policy "sesiones_update_all" on public.sesiones
  for update to anon, authenticated using (true) with check (true);

-- 5. Usuario Administrador inicial de prueba (Tel: 3000000000 | PIN: 1234)
insert into public.usuarios (nombre, telefono, rol, pin_admin)
values ('Administradora Spa', '3000000000', 'admin', '1234')
on conflict (telefono) do nothing;

-- ============================================================================
-- CÓMO CAMBIAR EL TELÉFONO Y PIN DEL ADMINISTRADOR DESPUÉS DE PROBAR:
--   update public.usuarios
--      set nombre = 'Tu Nombre Admin',
--          telefono = '3101234567',
--          pin_admin = '4829'
--    where rol = 'admin' and telefono = '3000000000';
-- ============================================================================
