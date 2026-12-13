create type public.papel as enum ('admin', 'curador');

create table public.membro (
  email text primary key check (email = lower(email)),
  papel public.papel not null default 'curador',
  convidado_em timestamptz not null default now()
);

create table public.membro_cidade (
  email text not null references public.membro (email) on delete cascade,
  cidade_id bigint not null references public.cidade (id) on delete cascade,
  primary key (email, cidade_id)
);

alter table public.local add column google_place_id text;
create unique index local_cidade_google_place_id_idx on public.local (cidade_id, google_place_id);

create function public.email_atual() returns text
language sql stable
set search_path = ''
as $$ select lower(auth.jwt() ->> 'email') $$;

create function public.eh_admin() returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.membro
    where email = public.email_atual() and papel = 'admin'
  )
$$;

create function public.pode_curar(cidade bigint) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.eh_admin() or exists (
    select 1 from public.membro_cidade
    where email = public.email_atual() and cidade_id = cidade
  )
$$;

alter table public.membro enable row level security;
alter table public.membro_cidade enable row level security;

create policy "membro vê o próprio convite; Admin vê todos" on public.membro
  for select to authenticated using (email = public.email_atual() or public.eh_admin());
create policy "Admin convida" on public.membro
  for all to authenticated using (public.eh_admin()) with check (public.eh_admin());

create policy "membro vê as próprias Cidades; Admin vê todas" on public.membro_cidade
  for select to authenticated using (email = public.email_atual() or public.eh_admin());
create policy "Admin atribui Cidades" on public.membro_cidade
  for all to authenticated using (public.eh_admin()) with check (public.eh_admin());

create policy "listas abertas a quem entrou" on public.cidade for select to authenticated using (true);
create policy "listas abertas a quem entrou" on public.regiao for select to authenticated using (true);
create policy "listas abertas a quem entrou" on public.categoria for select to authenticated using (true);
create policy "listas abertas a quem entrou" on public.formato for select to authenticated using (true);

create policy "Curador cuida dos Locais das suas Cidades" on public.local
  for all to authenticated using (public.pode_curar(cidade_id)) with check (public.pode_curar(cidade_id));
create policy "Curador cuida dos Eventos das suas Cidades" on public.evento
  for all to authenticated using (public.pode_curar(cidade_id)) with check (public.pode_curar(cidade_id));
create policy "Curador cuida das Categorias dos Eventos das suas Cidades" on public.evento_categoria
  for all to authenticated
  using (exists (select 1 from public.evento where evento.id = evento_id and public.pode_curar(evento.cidade_id)))
  with check (exists (select 1 from public.evento where evento.id = evento_id and public.pode_curar(evento.cidade_id)));
create policy "Curador cuida das Sessões dos Eventos das suas Cidades" on public.sessao
  for all to authenticated
  using (exists (select 1 from public.evento where evento.id = evento_id and public.pode_curar(evento.cidade_id)))
  with check (
    exists (select 1 from public.evento where evento.id = evento_id and public.pode_curar(evento.cidade_id))
    and (
      local_id is null
      or exists (
        select 1 from public.local join public.evento on evento.id = evento_id
        where local.id = local_id and local.cidade_id = evento.cidade_id
      )
    )
  );

grant select on public.cidade, public.regiao, public.categoria, public.formato to authenticated;
grant select, insert, update, delete on
  public.local, public.evento, public.evento_categoria, public.sessao,
  public.membro, public.membro_cidade
to authenticated;
grant select, insert, update, delete on public.membro, public.membro_cidade to service_role;

create function public.criar_evento(dados jsonb) returns bigint
language plpgsql security invoker
set search_path = ''
as $$
declare
  novo bigint;
begin
  insert into public.evento (cidade_id, formato_id, titulo, descricao, imagem_url)
  values (
    (dados ->> 'cidade_id')::bigint,
    (dados ->> 'formato_id')::bigint,
    dados ->> 'titulo',
    coalesce(dados ->> 'descricao', ''),
    dados ->> 'imagem_url'
  )
  returning id into novo;

  insert into public.evento_categoria (evento_id, categoria_id)
  select novo, value::bigint from jsonb_array_elements_text(dados -> 'categorias');

  insert into public.sessao (evento_id, inicio, fim, local_id, local_texto)
  select novo, (sessao ->> 'inicio')::timestamptz, (sessao ->> 'fim')::timestamptz,
    (dados ->> 'local_id')::bigint, dados ->> 'local_texto'
  from jsonb_array_elements(dados -> 'sessoes') as sessao;

  return novo;
end
$$;

revoke execute on function public.criar_evento from public, anon;
grant execute on function public.criar_evento to authenticated;

create function public.so_convidados(event jsonb) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.membro where email = lower(event -> 'user' ->> 'email')) then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object(
    'error', jsonb_build_object('http_code', 403, 'message', 'Este e-mail não foi convidado.')
  );
end
$$;

revoke execute on function public.so_convidados from public, anon, authenticated;
grant execute on function public.so_convidados to supabase_auth_admin;

create function public.convidar_membro(email_convidado text, papel_convidado public.papel, slugs text[])
returns void
language plpgsql security invoker
set search_path = ''
as $$
declare
  convidado text := lower(trim(email_convidado));
begin
  insert into public.membro (email, papel) values (convidado, papel_convidado)
  on conflict (email) do update set papel = excluded.papel;

  delete from public.membro_cidade where membro_cidade.email = convidado;

  insert into public.membro_cidade (email, cidade_id)
  select convidado, cidade.id from public.cidade where cidade.slug = any (slugs);
end
$$;

revoke execute on function public.convidar_membro from public, anon;
grant execute on function public.convidar_membro to authenticated;
