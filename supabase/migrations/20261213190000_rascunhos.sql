-- Colar link de post: Post coletado, Rascunhos extraídos pelo LLM e Revisão.

-- Campos que o Rascunho do Instagram pode deixar como "não informado" (null).
alter table public.evento
  add column classificacao_indicativa text check (classificacao_indicativa in ('L', '10', '12', '14', '16', '18')),
  add column espaco_kids boolean,
  add column acessibilidade text[],
  add column redes text[];

create type public.status_do_post as enum ('pendente', 'processado', 'descartado');

-- Descartado guarda só ID, perfil, data e status: link, legenda e imagem ficam nulos.
create table public.post_coletado (
  id bigint generated always as identity primary key,
  cidade_id bigint not null references public.cidade (id),
  instagram_id text not null unique,
  perfil text not null,
  link text,
  legenda text,
  imagem text,
  status public.status_do_post not null default 'pendente',
  coletado_em timestamptz not null default now(),
  -- O caminho no storage começa pelo código do post, que é único: um Post não aponta para o flyer de outro.
  check (imagem is null or starts_with(imagem, instagram_id || '-'))
);

create table public.rascunho (
  id bigint generated always as identity primary key,
  post_id bigint not null references public.post_coletado (id) on delete cascade,
  cidade_id bigint not null references public.cidade (id),
  titulo text not null default '',
  descricao text not null default '',
  formato text,
  categorias text[] not null default '{}',
  local_texto text,
  -- [{ "inicio": "2026-12-20T19:00", "fim": null }], no horário da Cidade.
  sessoes jsonb not null default '[]',
  classificacao_indicativa text,
  espaco_kids boolean,
  acessibilidade text[],
  redes text[]
);

create index rascunho_cidade_id_idx on public.rascunho (cidade_id);
create index rascunho_post_id_idx on public.rascunho (post_id);

create table public.evento_fonte (
  evento_id bigint not null references public.evento (id) on delete cascade,
  post_id bigint not null references public.post_coletado (id),
  primary key (evento_id, post_id)
);

alter table public.post_coletado enable row level security;
alter table public.rascunho enable row level security;
alter table public.evento_fonte enable row level security;

create policy "Curador cuida dos Posts das suas Cidades" on public.post_coletado
  for all to authenticated using (public.pode_curar(cidade_id)) with check (public.pode_curar(cidade_id));
create policy "Curador cuida dos Rascunhos das suas Cidades" on public.rascunho
  for all to authenticated using (public.pode_curar(cidade_id))
  with check (
    public.pode_curar(cidade_id)
    and exists (select 1 from public.post_coletado where post_coletado.id = post_id and post_coletado.cidade_id = rascunho.cidade_id)
  );
create policy "Curador cuida das fontes dos Eventos das suas Cidades" on public.evento_fonte
  for all to authenticated
  using (exists (select 1 from public.evento where evento.id = evento_id and public.pode_curar(evento.cidade_id)))
  with check (exists (
    select 1 from public.evento join public.post_coletado on post_coletado.cidade_id = evento.cidade_id
    where evento.id = evento_id and post_coletado.id = post_id and public.pode_curar(evento.cidade_id)
  ));

grant select, insert, delete on public.post_coletado to authenticated;
grant update (status, link, legenda, imagem) on public.post_coletado to authenticated;
grant select, insert, update, delete on public.rascunho, public.evento_fonte to authenticated;
grant select, insert, update, delete on public.post_coletado, public.rascunho, public.evento_fonte to service_role;

create or replace function public.criar_evento(dados jsonb) returns bigint
language plpgsql security invoker
set search_path = ''
as $$
declare
  novo bigint;
begin
  insert into public.evento (
    cidade_id, formato_id, titulo, descricao, imagem_url,
    classificacao_indicativa, espaco_kids, acessibilidade, redes
  )
  values (
    (dados ->> 'cidade_id')::bigint,
    (dados ->> 'formato_id')::bigint,
    dados ->> 'titulo',
    coalesce(dados ->> 'descricao', ''),
    dados ->> 'imagem_url',
    dados ->> 'classificacao_indicativa',
    (dados ->> 'espaco_kids')::boolean,
    (select array_agg(value) from jsonb_array_elements_text(nullif(dados -> 'acessibilidade', 'null'))),
    (select array_agg(value) from jsonb_array_elements_text(nullif(dados -> 'redes', 'null')))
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

create function public.aprovar_rascunho(rascunho_id bigint, dados jsonb) returns bigint
language plpgsql security invoker
set search_path = ''
as $$
declare
  post bigint;
  novo bigint;
begin
  delete from public.rascunho where id = rascunho_id returning post_id into post;
  if post is null then
    raise exception 'Rascunho % não encontrado', rascunho_id using errcode = 'P0002';
  end if;
  -- Serializa a Revisão dos Rascunhos do mesmo Post (ver rejeitar_rascunho).
  perform 1 from public.post_coletado where id = post for update;
  novo := public.criar_evento(dados);
  insert into public.evento_fonte (evento_id, post_id) values (novo, post);
  update public.post_coletado set status = 'processado' where id = post;
  return novo;
end
$$;

-- Devolve o caminho da imagem do Post quando ele vira descartado, para o app apagar do storage.
create function public.rejeitar_rascunho(rascunho_id bigint) returns text
language plpgsql security invoker
set search_path = ''
as $$
declare
  post bigint;
  imagem_antiga text;
begin
  delete from public.rascunho where id = rascunho_id returning post_id into post;
  if post is null then
    raise exception 'Rascunho % não encontrado', rascunho_id using errcode = 'P0002';
  end if;
  -- Com o Post travado, a consulta abaixo já enxerga a Revisão concorrente dos outros Rascunhos dele.
  perform 1 from public.post_coletado where id = post for update;
  if exists (select 1 from public.rascunho where post_id = post)
    or exists (select 1 from public.evento_fonte where post_id = post) then
    return null;
  end if;
  select imagem into imagem_antiga from public.post_coletado where id = post;
  update public.post_coletado
  set status = 'descartado', link = null, legenda = null, imagem = null
  where id = post;
  return imagem_antiga;
end
$$;

revoke execute on function public.aprovar_rascunho, public.rejeitar_rascunho from public, anon;
grant execute on function public.aprovar_rascunho, public.rejeitar_rascunho to authenticated;

-- Flyers dos Posts ficam privados até a aprovação; os dos Eventos são públicos.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('posts', 'posts', false, 4194304, array['image/jpeg', 'image/png', 'image/webp']),
  ('flyers', 'flyers', true, 4194304, array['image/jpeg', 'image/png', 'image/webp']);
