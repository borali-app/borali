-- Data behind the agenda filters. null = "not informed".

-- About the ticket only: cover charge does not make an Event paid.
alter table public.event add column is_free boolean;
alter table public.draft add column is_free boolean;

alter table public.venue add column accessibility text[] check (
  accessibility <@ array[
    'Acesso sem degraus', 'Elevador', 'Banheiro acessível', 'Vagas PCD', 'Piso tátil', 'Assentos reservados'
  ]
);

create or replace function public.create_event(input jsonb) returns bigint
language plpgsql security invoker
set search_path = ''
as $$
declare
  created bigint;
begin
  insert into public.event (
    city_id, format_id, title, description, image_url, age_rating, kids_area, accessibility, socials, is_free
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
    (select array_agg(value) from jsonb_array_elements_text(nullif(input -> 'socials', 'null'))),
    (input ->> 'is_free')::boolean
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


create or replace function public.approve_as_update(draft_id bigint, target_event bigint, changes jsonb) returns void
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
    is_free = case when changes ? 'is_free' then (changes ->> 'is_free')::boolean else is_free end,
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


-- The before_user_created hook already points to only_invited.
drop function public.so_convidados(jsonb);
