create type public.estado_do_perfil as enum ('autorizado', 'recusou', 'pausado');

create table public.perfil_fonte (
  id bigint generated always as identity primary key,
  cidade_id bigint not null references public.cidade (id),
  usuario text not null check (usuario ~ '^[a-z0-9._]+$'),
  estado public.estado_do_perfil not null,
  registrado_por text default public.email_atual(),
  registrado_em timestamptz not null default now(),
  coletado_em timestamptz,
  falha text,
  falhou_em timestamptz,
  unique (cidade_id, usuario)
);

alter table public.perfil_fonte enable row level security;
create policy "Curador cuida dos Perfis-fonte das suas Cidades" on public.perfil_fonte
  for all to authenticated using (public.pode_curar(cidade_id)) with check (public.pode_curar(cidade_id));

-- Sem delete: pausar ou marcar que recusou preserva o histórico. Os dados da coleta só o servidor grava.
-- O Supabase concede tudo a anon e authenticated por padrão em tabelas novas.
revoke all on public.perfil_fonte from anon, authenticated;
grant select on public.perfil_fonte to authenticated;
grant insert (cidade_id, usuario, estado) on public.perfil_fonte to authenticated;
grant update (estado) on public.perfil_fonte to authenticated;
grant select, insert, update, delete on public.perfil_fonte to service_role;
