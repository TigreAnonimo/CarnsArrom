-- Alta de Jan. PIN inicial: 2026
-- Pegar en el SQL Editor de Supabase y pulsar Run. Una sola vez.

insert into public.trabajadores (nombre, pin_hash, es_admin)
values ('Jan', crypt('2026', gen_salt('bf')), false)
on conflict (nombre) do nothing;
