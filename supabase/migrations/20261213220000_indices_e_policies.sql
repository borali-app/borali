-- Índices nas chaves estrangeiras sem cobertura (advisor unindexed_foreign_keys).
create index evento_cidade_id_idx on public.evento (cidade_id);
create index evento_formato_id_idx on public.evento (formato_id);
create index evento_categoria_categoria_id_idx on public.evento_categoria (categoria_id);
create index evento_fonte_post_id_idx on public.evento_fonte (post_id);
create index local_regiao_id_idx on public.local (regiao_id);
create index membro_cidade_cidade_id_idx on public.membro_cidade (cidade_id);
create index post_coletado_cidade_id_idx on public.post_coletado (cidade_id);
create index sessao_local_id_idx on public.sessao (local_id);

-- A leitura já é coberta pela policy de select; a do Admin passa a valer só para escrita.
drop policy "Admin convida" on public.membro;
create policy "Admin convida" on public.membro for insert to authenticated with check (public.eh_admin());
create policy "Admin altera convites" on public.membro
  for update to authenticated using (public.eh_admin()) with check (public.eh_admin());
create policy "Admin remove convites" on public.membro for delete to authenticated using (public.eh_admin());

drop policy "Admin atribui Cidades" on public.membro_cidade;
create policy "Admin atribui Cidades" on public.membro_cidade for insert to authenticated with check (public.eh_admin());
create policy "Admin altera Cidades atribuídas" on public.membro_cidade
  for update to authenticated using (public.eh_admin()) with check (public.eh_admin());
create policy "Admin remove Cidades atribuídas" on public.membro_cidade
  for delete to authenticated using (public.eh_admin());

-- As policies de quem entrou precisam das funções; anon não.
revoke execute on function public.eh_admin from public, anon;
revoke execute on function public.pode_curar from public, anon;
grant execute on function public.eh_admin, public.pode_curar to authenticated, service_role;
