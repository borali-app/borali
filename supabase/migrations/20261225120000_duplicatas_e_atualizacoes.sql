-- Revisão de Rascunho que fala de um Evento já publicado: duplicata (só soma o crédito) ou Atualização.

create function public.aprovar_como_duplicata(rascunho_id bigint, alvo bigint) returns void
language plpgsql security invoker
set search_path = ''
as $$
declare
  post bigint;
begin
  delete from public.rascunho where id = rascunho_id returning post_id into post;
  if post is null then
    raise exception 'Rascunho % não encontrado', rascunho_id using errcode = 'P0002';
  end if;
  -- Serializa a Revisão dos Rascunhos do mesmo Post (ver rejeitar_rascunho).
  perform 1 from public.post_coletado where id = post for update;
  -- O RLS recusa Evento de outra Cidade. Dois Rascunhos do mesmo Post podem falar do mesmo Evento.
  insert into public.evento_fonte (evento_id, post_id) values (alvo, post) on conflict do nothing;
  update public.post_coletado set status = 'processado' where id = post;
end
$$;

-- Só as chaves presentes em mudancas são aplicadas; null quer dizer "não informado".
create function public.aprovar_como_atualizacao(rascunho_id bigint, alvo bigint, mudancas jsonb) returns void
language plpgsql security invoker
set search_path = ''
as $$
declare
  local_atual bigint;
  texto_atual text;
begin
  perform public.aprovar_como_duplicata(rascunho_id, alvo);

  update public.evento
  set
    titulo = case when mudancas ? 'titulo' then mudancas ->> 'titulo' else titulo end,
    descricao = case when mudancas ? 'descricao' then mudancas ->> 'descricao' else descricao end,
    imagem_url = case when mudancas ? 'imagem_url' then mudancas ->> 'imagem_url' else imagem_url end,
    formato_id = case when mudancas ? 'formato_id' then (mudancas ->> 'formato_id')::bigint else formato_id end,
    status = case when mudancas ? 'status' then (mudancas ->> 'status')::public.status_do_evento else status end,
    classificacao_indicativa = case
      when mudancas ? 'classificacao_indicativa' then mudancas ->> 'classificacao_indicativa'
      else classificacao_indicativa
    end,
    espaco_kids = case when mudancas ? 'espaco_kids' then (mudancas ->> 'espaco_kids')::boolean else espaco_kids end,
    acessibilidade = case
      when mudancas ? 'acessibilidade'
        then (select array_agg(value) from jsonb_array_elements_text(nullif(mudancas -> 'acessibilidade', 'null')))
      else acessibilidade
    end,
    redes = case
      when mudancas ? 'redes'
        then (select array_agg(value) from jsonb_array_elements_text(nullif(mudancas -> 'redes', 'null')))
      else redes
    end
  where id = alvo;

  if mudancas ? 'categorias' then
    delete from public.evento_categoria where evento_id = alvo;
    insert into public.evento_categoria (evento_id, categoria_id)
    select alvo, value::bigint from jsonb_array_elements_text(mudancas -> 'categorias');
  end if;

  -- A Sessão que continua no mesmo início mantém o registro e o Local; a nova herda o Local da última.
  if mudancas ? 'sessoes' then
    select local_id, local_texto into local_atual, texto_atual
    from public.sessao where evento_id = alvo order by inicio desc limit 1;

    delete from public.sessao
    where evento_id = alvo and inicio not in (
      select (nova ->> 'inicio')::timestamptz from jsonb_array_elements(mudancas -> 'sessoes') as nova
    );

    update public.sessao set fim = (nova ->> 'fim')::timestamptz
    from jsonb_array_elements(mudancas -> 'sessoes') as nova
    where evento_id = alvo and inicio = (nova ->> 'inicio')::timestamptz;

    insert into public.sessao (evento_id, inicio, fim, local_id, local_texto)
    select distinct on ((nova ->> 'inicio')::timestamptz)
      alvo, (nova ->> 'inicio')::timestamptz, (nova ->> 'fim')::timestamptz, local_atual, texto_atual
    from jsonb_array_elements(mudancas -> 'sessoes') as nova
    where not exists (
      select 1 from public.sessao where evento_id = alvo and inicio = (nova ->> 'inicio')::timestamptz
    );
  end if;

  if mudancas ? 'local_id' then
    update public.sessao
    set local_id = (mudancas ->> 'local_id')::bigint, local_texto = mudancas ->> 'local_texto'
    where evento_id = alvo;
  end if;
end
$$;

revoke execute on function public.aprovar_como_duplicata, public.aprovar_como_atualizacao from public, anon;
grant execute on function public.aprovar_como_duplicata, public.aprovar_como_atualizacao to authenticated;
