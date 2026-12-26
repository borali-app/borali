-- The code is written in English (see AGENTS.md): renames tables, columns, enums, policies and functions,
-- keeping every row. User-facing text and list data (Categories, Formats, Regions) stay in pt-BR.

alter table public.cidade rename to city;
alter table public.regiao rename to region;
alter table public.local rename to venue;
alter table public.categoria rename to category;
alter table public.formato rename to format;
alter table public.evento rename to event;
alter table public.evento_categoria rename to event_category;
alter table public.sessao rename to session;
alter table public.membro rename to member;
alter table public.membro_cidade rename to member_city;
alter table public.post_coletado rename to collected_post;
alter table public.rascunho rename to draft;
alter table public.evento_fonte rename to event_source;
alter table public.perfil_fonte rename to source_profile;
alter table public.batimento rename to heartbeat;

alter table public.city rename column nome to name;
alter table public.city rename column fuso_horario to time_zone;

alter table public.region rename column cidade_id to city_id;
alter table public.region rename column nome to name;

alter table public.venue rename column cidade_id to city_id;
alter table public.venue rename column regiao_id to region_id;
alter table public.venue rename column nome to name;
alter table public.venue rename column endereco to address;
alter table public.venue rename column municipio to municipality;

alter table public.category rename column nome to name;
alter table public.format rename column nome to name;

alter table public.event rename column cidade_id to city_id;
alter table public.event rename column formato_id to format_id;
alter table public.event rename column titulo to title;
alter table public.event rename column descricao to description;
alter table public.event rename column imagem_url to image_url;
alter table public.event rename column classificacao_indicativa to age_rating;
alter table public.event rename column espaco_kids to kids_area;
alter table public.event rename column acessibilidade to accessibility;
alter table public.event rename column redes to socials;

alter table public.event_category rename column evento_id to event_id;
alter table public.event_category rename column categoria_id to category_id;

alter table public.session rename column evento_id to event_id;
alter table public.session rename column inicio to starts_at;
alter table public.session rename column fim to ends_at;
alter table public.session rename column local_id to venue_id;
alter table public.session rename column local_texto to venue_text;

alter table public.member rename column papel to role;
alter table public.member rename column convidado_em to invited_at;
alter table public.member_city rename column cidade_id to city_id;

alter table public.collected_post rename column cidade_id to city_id;
alter table public.collected_post rename column perfil to profile;
alter table public.collected_post rename column legenda to caption;
alter table public.collected_post rename column imagem to image;
alter table public.collected_post rename column coletado_em to collected_at;

alter table public.draft rename column cidade_id to city_id;
alter table public.draft rename column titulo to title;
alter table public.draft rename column descricao to description;
alter table public.draft rename column formato to format;
alter table public.draft rename column categorias to categories;
alter table public.draft rename column local_texto to venue_text;
alter table public.draft rename column sessoes to sessions;
alter table public.draft rename column classificacao_indicativa to age_rating;
alter table public.draft rename column espaco_kids to kids_area;
alter table public.draft rename column acessibilidade to accessibility;
alter table public.draft rename column redes to socials;

alter table public.event_source rename column evento_id to event_id;

alter table public.source_profile rename column cidade_id to city_id;
alter table public.source_profile rename column usuario to username;
alter table public.source_profile rename column estado to state;
alter table public.source_profile rename column registrado_por to registered_by;
alter table public.source_profile rename column registrado_em to registered_at;
alter table public.source_profile rename column coletado_em to collected_at;
alter table public.source_profile rename column falha to failure;
alter table public.source_profile rename column falhou_em to failed_at;

alter table public.heartbeat rename column registrado_em to registered_at;

-- [{ "start": "2026-12-20T19:00", "end": null }], in the City's local time.
update public.draft
set sessions = (
  select coalesce(jsonb_agg(jsonb_build_object('start', item -> 'inicio', 'end', item -> 'fim') order by position), '[]')
  from jsonb_array_elements(sessions) with ordinality as list (item, position)
);

alter type public.papel rename to member_role;
alter type public.member_role rename value 'curador' to 'curator';

alter type public.status_do_evento rename to event_status;
alter type public.event_status rename value 'confirmado' to 'confirmed';
alter type public.event_status rename value 'adiado' to 'postponed';
alter type public.event_status rename value 'cancelado' to 'cancelled';

alter type public.status_do_post rename to post_status;
alter type public.post_status rename value 'pendente' to 'pending';
alter type public.post_status rename value 'processado' to 'processed';
alter type public.post_status rename value 'descartado' to 'discarded';

alter type public.estado_do_perfil rename to profile_state;
alter type public.profile_state rename value 'autorizado' to 'authorized';
alter type public.profile_state rename value 'recusou' to 'declined';
alter type public.profile_state rename value 'pausado' to 'paused';

-- Constraints, indexes and identity sequences were named after the old tables and columns.
do $$
declare
  item record;
  pair text[];
  new_name text;
  words constant text[][] := array[
    ['evento_categoria', 'event_category'], ['evento_fonte', 'event_source'], ['membro_cidade', 'member_city'],
    ['post_coletado', 'collected_post'], ['perfil_fonte', 'source_profile'], ['classificacao_indicativa', 'age_rating'],
    ['cidade', 'city'], ['regiao', 'region'], ['local', 'venue'], ['categoria', 'category'], ['formato', 'format'],
    ['evento', 'event'], ['sessao', 'session'], ['membro', 'member'], ['rascunho', 'draft'], ['batimento', 'heartbeat'],
    ['nome', 'name'], ['usuario', 'username'], ['inicio', 'starts_at'], ['fim', 'ends_at'], ['imagem', 'image']
  ];
begin
  for item in
    select 'constraint' as kind, con.conrelid::regclass::text as owner, con.conname::text as name
    from pg_constraint con where con.connamespace = 'public'::regnamespace and con.conrelid <> 0
    union all
    select 'index', '', cls.relname::text
    from pg_class cls join pg_index idx on idx.indexrelid = cls.oid
    where cls.relnamespace = 'public'::regnamespace
      and not exists (select 1 from pg_constraint con where con.conindid = cls.oid and con.contype in ('p', 'u', 'x'))
    union all
    select 'sequence', '', relname::text from pg_class where relnamespace = 'public'::regnamespace and relkind = 'S'
  loop
    new_name := item.name;
    foreach pair slice 1 in array words loop
      new_name := regexp_replace(new_name, '(^|_)' || pair[1] || '(?=_|$)', '\1' || pair[2], 'g');
    end loop;
    if new_name = item.name then
      continue;
    elsif item.kind = 'constraint' then
      execute format('alter table %s rename constraint %I to %I', item.owner, item.name, new_name);
    else
      execute format('alter %s public.%I rename to %I', item.kind, item.name, new_name);
    end if;
  end loop;
end
$$;

alter policy "listas abertas a quem entrou" on public.city rename to "lists are open to signed-in members";
alter policy "listas abertas a quem entrou" on public.region rename to "lists are open to signed-in members";
alter policy "listas abertas a quem entrou" on public.category rename to "lists are open to signed-in members";
alter policy "listas abertas a quem entrou" on public.format rename to "lists are open to signed-in members";
alter policy "membro vê o próprio convite; Admin vê todos" on public.member
  rename to "member sees their own invite; Admin sees all";
alter policy "Admin convida" on public.member rename to "Admin invites";
alter policy "Admin altera convites" on public.member rename to "Admin changes invites";
alter policy "Admin remove convites" on public.member rename to "Admin removes invites";
alter policy "membro vê as próprias Cidades; Admin vê todas" on public.member_city
  rename to "member sees their own Cities; Admin sees all";
alter policy "Admin atribui Cidades" on public.member_city rename to "Admin assigns Cities";
alter policy "Admin altera Cidades atribuídas" on public.member_city rename to "Admin changes assigned Cities";
alter policy "Admin remove Cidades atribuídas" on public.member_city rename to "Admin removes assigned Cities";

-- Policies depend on these two, so they are renamed in place, keeping their grants, and only the body changes.
alter function public.email_atual() rename to current_email;
alter function public.eh_admin() rename to is_admin;

create or replace function public.is_admin() returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.member
    where email = public.current_email() and role = 'admin'
  )
$$;

create function public.can_curate(city bigint) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.is_admin() or exists (
    select 1 from public.member_city
    where email = public.current_email() and city_id = city
  )
$$;

revoke execute on function public.can_curate from public, anon;
grant execute on function public.can_curate to authenticated, service_role;

alter policy "Curador cuida dos Locais das suas Cidades" on public.venue rename to "Curator manages the Venues of their Cities";
alter policy "Curator manages the Venues of their Cities" on public.venue
  using (public.can_curate(city_id))
  with check (public.can_curate(city_id));
alter policy "Curador cuida dos Eventos das suas Cidades" on public.event rename to "Curator manages the Events of their Cities";
alter policy "Curator manages the Events of their Cities" on public.event
  using (public.can_curate(city_id))
  with check (public.can_curate(city_id));
alter policy "Curador cuida das Categorias dos Eventos das suas Cidades" on public.event_category rename to "Curator manages the Categories of their Cities' Events";
alter policy "Curator manages the Categories of their Cities' Events" on public.event_category
  using (exists (select 1 from public.event where event.id = event_id and public.can_curate(event.city_id)))
  with check (exists (select 1 from public.event where event.id = event_id and public.can_curate(event.city_id)));
alter policy "Curador cuida das Sessões dos Eventos das suas Cidades" on public.session rename to "Curator manages the Sessions of their Cities' Events";
alter policy "Curator manages the Sessions of their Cities' Events" on public.session
  using (exists (select 1 from public.event where event.id = event_id and public.can_curate(event.city_id)))
  with check (
    exists (select 1 from public.event where event.id = event_id and public.can_curate(event.city_id))
    and (
      venue_id is null
      or exists (
        select 1 from public.venue join public.event on event.id = event_id
        where venue.id = venue_id and venue.city_id = event.city_id
      )
    )
  );
alter policy "Curador cuida dos Posts das suas Cidades" on public.collected_post rename to "Curator manages the Posts of their Cities";
alter policy "Curator manages the Posts of their Cities" on public.collected_post
  using (public.can_curate(city_id))
  with check (public.can_curate(city_id));
alter policy "Curador cuida dos Rascunhos das suas Cidades" on public.draft rename to "Curator manages the Drafts of their Cities";
alter policy "Curator manages the Drafts of their Cities" on public.draft
  using (public.can_curate(city_id))
  with check (
    public.can_curate(city_id)
    and exists (select 1 from public.collected_post where collected_post.id = post_id and collected_post.city_id = draft.city_id)
  );
alter policy "Curador cuida das fontes dos Eventos das suas Cidades" on public.event_source rename to "Curator manages the sources of their Cities' Events";
alter policy "Curator manages the sources of their Cities' Events" on public.event_source
  using (exists (select 1 from public.event where event.id = event_id and public.can_curate(event.city_id)))
  with check (exists (
    select 1 from public.event join public.collected_post on collected_post.city_id = event.city_id
    where event.id = event_id and collected_post.id = post_id and public.can_curate(event.city_id)
  ));
alter policy "Curador cuida dos Perfis-fonte das suas Cidades" on public.source_profile rename to "Curator manages the Source Profiles of their Cities";
alter policy "Curator manages the Source Profiles of their Cities" on public.source_profile
  using (public.can_curate(city_id))
  with check (public.can_curate(city_id));

drop function public.pode_curar(bigint);
drop function public.aprovar_como_atualizacao(bigint, bigint, jsonb);
drop function public.aprovar_como_duplicata(bigint, bigint);
drop function public.aprovar_rascunho(bigint, jsonb);
drop function public.rejeitar_rascunho(bigint);
drop function public.criar_evento(jsonb);
drop function public.convidar_membro(text, public.member_role, text[]);

create function public.create_event(input jsonb) returns bigint
language plpgsql security invoker
set search_path = ''
as $$
declare
  created bigint;
begin
  insert into public.event (
    city_id, format_id, title, description, image_url, age_rating, kids_area, accessibility, socials
  )
  values (
    (input ->> 'city_id')::bigint,
    (input ->> 'format_id')::bigint,
    input ->> 'title',
    coalesce(input ->> 'description', ''),
    input ->> 'image_url',
    input ->> 'age_rating',
    (input ->> 'kids_area')::boolean,
    (select array_agg(value) from jsonb_array_elements_text(nullif(input -> 'accessibility', 'null'))),
    (select array_agg(value) from jsonb_array_elements_text(nullif(input -> 'socials', 'null')))
  )
  returning id into created;

  insert into public.event_category (event_id, category_id)
  select created, value::bigint from jsonb_array_elements_text(input -> 'categories');

  insert into public.session (event_id, starts_at, ends_at, venue_id, venue_text)
  select created, (item ->> 'start')::timestamptz, (item ->> 'end')::timestamptz,
    (input ->> 'venue_id')::bigint, input ->> 'venue_text'
  from jsonb_array_elements(input -> 'sessions') as item;

  return created;
end
$$;

create function public.approve_draft(draft_id bigint, input jsonb) returns bigint
language plpgsql security invoker
set search_path = ''
as $$
declare
  post bigint;
  created bigint;
begin
  delete from public.draft where id = draft_id returning post_id into post;
  if post is null then
    raise exception 'Draft % not found', draft_id using errcode = 'P0002';
  end if;
  -- Serializes the Review of the same Post's Drafts (see reject_draft).
  perform 1 from public.collected_post where id = post for update;
  created := public.create_event(input);
  insert into public.event_source (event_id, post_id) values (created, post);
  update public.collected_post set status = 'processed' where id = post;
  return created;
end
$$;

-- Returns the path of the Post's image when it becomes discarded, so that the app deletes it from storage.
create function public.reject_draft(draft_id bigint) returns text
language plpgsql security invoker
set search_path = ''
as $$
declare
  post bigint;
  old_image text;
begin
  delete from public.draft where id = draft_id returning post_id into post;
  if post is null then
    raise exception 'Draft % not found', draft_id using errcode = 'P0002';
  end if;
  -- With the Post locked, the query below already sees the concurrent Review of its other Drafts.
  perform 1 from public.collected_post where id = post for update;
  if exists (select 1 from public.draft where post_id = post)
    or exists (select 1 from public.event_source where post_id = post) then
    return null;
  end if;
  select image into old_image from public.collected_post where id = post;
  update public.collected_post
  set status = 'discarded', link = null, caption = null, image = null
  where id = post;
  return old_image;
end
$$;

create function public.approve_as_duplicate(draft_id bigint, target_event bigint) returns void
language plpgsql security invoker
set search_path = ''
as $$
declare
  post bigint;
begin
  delete from public.draft where id = draft_id returning post_id into post;
  if post is null then
    raise exception 'Draft % not found', draft_id using errcode = 'P0002';
  end if;
  -- Serializes the Review of the same Post's Drafts (see reject_draft).
  perform 1 from public.collected_post where id = post for update;
  -- RLS denies an Event from another City. Two Drafts of the same Post may be about the same Event.
  insert into public.event_source (event_id, post_id) values (target_event, post) on conflict do nothing;
  update public.collected_post set status = 'processed' where id = post;
end
$$;

-- Only the keys present in changes are applied; null means "not informed".
create function public.approve_as_update(draft_id bigint, target_event bigint, changes jsonb) returns void
language plpgsql security invoker
set search_path = ''
as $$
declare
  current_venue bigint;
  current_text text;
begin
  perform public.approve_as_duplicate(draft_id, target_event);

  update public.event
  set
    title = case when changes ? 'title' then changes ->> 'title' else title end,
    description = case when changes ? 'description' then changes ->> 'description' else description end,
    image_url = case when changes ? 'image_url' then changes ->> 'image_url' else image_url end,
    format_id = case when changes ? 'format_id' then (changes ->> 'format_id')::bigint else format_id end,
    status = case when changes ? 'status' then (changes ->> 'status')::public.event_status else status end,
    age_rating = case when changes ? 'age_rating' then changes ->> 'age_rating' else age_rating end,
    kids_area = case when changes ? 'kids_area' then (changes ->> 'kids_area')::boolean else kids_area end,
    accessibility = case
      when changes ? 'accessibility'
        then (select array_agg(value) from jsonb_array_elements_text(nullif(changes -> 'accessibility', 'null')))
      else accessibility
    end,
    socials = case
      when changes ? 'socials'
        then (select array_agg(value) from jsonb_array_elements_text(nullif(changes -> 'socials', 'null')))
      else socials
    end
  where id = target_event;

  if changes ? 'categories' then
    delete from public.event_category where event_id = target_event;
    insert into public.event_category (event_id, category_id)
    select target_event, value::bigint from jsonb_array_elements_text(changes -> 'categories');
  end if;

  -- A Session that keeps its start keeps its record and Venue; a new one inherits the last one's Venue.
  if changes ? 'sessions' then
    select venue_id, venue_text into current_venue, current_text
    from public.session where event_id = target_event order by starts_at desc limit 1;

    delete from public.session
    where event_id = target_event and starts_at not in (
      select (item ->> 'start')::timestamptz from jsonb_array_elements(changes -> 'sessions') as item
    );

    update public.session set ends_at = (item ->> 'end')::timestamptz
    from jsonb_array_elements(changes -> 'sessions') as item
    where event_id = target_event and starts_at = (item ->> 'start')::timestamptz;

    insert into public.session (event_id, starts_at, ends_at, venue_id, venue_text)
    select distinct on ((item ->> 'start')::timestamptz)
      target_event, (item ->> 'start')::timestamptz, (item ->> 'end')::timestamptz, current_venue, current_text
    from jsonb_array_elements(changes -> 'sessions') as item
    where not exists (
      select 1 from public.session where event_id = target_event and starts_at = (item ->> 'start')::timestamptz
    );
  end if;

  if changes ? 'venue_id' then
    update public.session
    set venue_id = (changes ->> 'venue_id')::bigint, venue_text = changes ->> 'venue_text'
    where event_id = target_event;
  end if;
end
$$;

create function public.invite_member(invited_email text, invited_role public.member_role, slugs text[])
returns void
language plpgsql security invoker
set search_path = ''
as $$
declare
  invited text := lower(trim(invited_email));
begin
  insert into public.member (email, role) values (invited, invited_role)
  on conflict (email) do update set role = excluded.role;

  delete from public.member_city where member_city.email = invited;

  insert into public.member_city (email, city_id)
  select invited, city.id from public.city where city.slug = any (slugs);
end
$$;

create function public.only_invited(event jsonb) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.member where email = lower(event -> 'user' ->> 'email')) then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object(
    'error', jsonb_build_object('http_code', 403, 'message', 'Este e-mail não foi convidado.')
  );
end
$$;

-- Supabase Auth calls the before_user_created hook by name, set outside the migrations. The old name keeps
-- working until the hook of every environment points to only_invited.
create or replace function public.so_convidados(event jsonb) returns jsonb
language sql stable security definer
set search_path = ''
as $$ select public.only_invited(event) $$;

revoke execute on function
  public.create_event, public.approve_draft, public.reject_draft,
  public.approve_as_duplicate, public.approve_as_update, public.invite_member
from public, anon;
grant execute on function
  public.create_event, public.approve_draft, public.reject_draft,
  public.approve_as_duplicate, public.approve_as_update, public.invite_member
to authenticated;
revoke execute on function public.only_invited from public, anon, authenticated;
grant execute on function public.only_invited to supabase_auth_admin;
