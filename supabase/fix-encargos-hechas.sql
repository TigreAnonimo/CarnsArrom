-- Marcar cada producto de un encargo como hecho.
-- Pegar en el SQL Editor de Supabase y pulsar Run. Una sola vez.

alter table public.encargos
  add column if not exists hechas text not null default '';
