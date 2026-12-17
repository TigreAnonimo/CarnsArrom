-- Papelera de encargos. El pedido se queda guardado hasta que se borre de la papelera.
-- Pegar en el SQL Editor de Supabase y pulsar Run. Una sola vez.

alter table public.encargos
  add column if not exists eliminado_at timestamptz;
