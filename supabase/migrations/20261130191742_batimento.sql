-- Registro diário do job de cron. Mantém o projeto do Supabase Free ativo (ele pausa após 1 semana sem uso).
create table public.batimento (
  id bigint generated always as identity primary key,
  registrado_em timestamptz not null
);

alter table public.batimento enable row level security;
grant select, insert on public.batimento to service_role;
