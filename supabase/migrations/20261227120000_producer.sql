-- Producers: who puts on the Events, each with a page in the City that lists them.

create table public.producer (
  id bigint generated always as identity primary key,
  city_id bigint not null references public.city (id),
  name text not null check (btrim(name) <> ''),
  -- The production company, when it goes by another name.
  company text,
  socials text[],
  unique (id, city_id)
);
create unique index producer_name_idx on public.producer (city_id, lower(name));

alter table public.producer enable row level security;
revoke all on public.producer from anon, authenticated;
grant select, insert (city_id, name, company, socials), update (name, company, socials) on public.producer
to authenticated;
create policy "Curator manages the Producers of their Cities" on public.producer
  for all to authenticated
  using (public.can_curate(city_id))
  with check (public.can_curate(city_id));

-- An Event may have several, in the order the Curator put them. With the City in both keys, they are always from the
-- Event's own City.
alter table public.event add constraint event_id_city_id_key unique (id, city_id);
create table public.event_producer (
  event_id bigint not null,
  producer_id bigint not null,
  city_id bigint not null,
  position integer not null,
  primary key (event_id, producer_id),
  foreign key (event_id, city_id) references public.event (id, city_id) on delete cascade,
  foreign key (producer_id, city_id) references public.producer (id, city_id)
);
create index event_producer_producer_id_idx on public.event_producer (producer_id);

alter table public.event_producer enable row level security;
revoke all on public.event_producer from anon, authenticated;
grant select, insert, delete on public.event_producer to authenticated;
create policy "Curator manages the Producers of their Cities' Events" on public.event_producer
  for all to authenticated
  using (public.can_curate(city_id))
  with check (public.can_curate(city_id));

-- Replaces the Event's Producers. {"id"} is a saved one; without it, creates one from {"name", "company", "socials"}.
create function public.set_event_producers(target_event bigint, producers jsonb) returns void
language plpgsql security invoker
set search_path = ''
as $$
declare
  city bigint;
  item jsonb;
  place integer := 0;
  producer bigint;
begin
  select city_id into strict city from public.event where id = target_event;
  delete from public.event_producer where event_id = target_event;
  for item in select value from jsonb_array_elements(producers) loop
    producer := (item ->> 'id')::bigint;
    if producer is null then
      insert into public.producer (city_id, name, company, socials)
      values (
        city, item ->> 'name', item ->> 'company',
        (select array_agg(value) from jsonb_array_elements_text(nullif(item -> 'socials', 'null')))
      )
      returning id into producer;
    end if;
    place := place + 1;
    insert into public.event_producer (event_id, producer_id, city_id, position)
    values (target_event, producer, city, place)
    on conflict (event_id, producer_id) do nothing;
  end loop;
end
$$;

create or replace function public.create_event(input jsonb) returns bigint
language plpgsql security invoker
set search_path = ''
as $$
declare
  created bigint;
begin
  insert into public.event (
    city_id, format_id, title, description, image_url, age_rating, kids_area, accessibility, socials, is_free,
    price_min, price_max, cover_charge, ticket_url, lineup, parking, contact, layout_image_url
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
    (input ->> 'is_free')::boolean,
    (input ->> 'price_min')::numeric,
    (input ->> 'price_max')::numeric,
    (input ->> 'cover_charge')::numeric,
    input ->> 'ticket_url',
    nullif(input -> 'lineup', 'null'),
    (select array_agg(value) from jsonb_array_elements_text(nullif(input -> 'parking', 'null'))),
    input ->> 'contact',
    input ->> 'layout_image_url'
  )
  returning id into created;

  insert into public.event_category (event_id, category_id)
  select created, value::bigint from jsonb_array_elements_text(input -> 'categories');

  insert into public.session (event_id, starts_at, ends_at, venue_id, venue_text)
  select created, (item ->> 'start')::timestamptz, (item ->> 'end')::timestamptz,
    (input ->> 'venue_id')::bigint, input ->> 'venue_text'
  from jsonb_array_elements(input -> 'sessions') as item;

  if input ? 'producers' then
    perform public.set_event_producers(created, input -> 'producers');
  end if;

  if input ? 'recurrence' then
    perform public.set_recurrence(created, input -> 'recurrence', now());
  end if;

  return created;
end
$$;

create or replace function public.update_event(target_event bigint, changes jsonb) returns void
language plpgsql security invoker
set search_path = ''
as $$
declare
  current_venue bigint;
  current_text text;
  old_status public.event_status;
  new_status public.event_status;
  old_sessions jsonb;
  new_sessions jsonb;
begin
  -- RLS hides the Events of other Cities. The lock keeps the recorded values right under concurrent edits.
  select status into old_status from public.event where id = target_event for update;
  if not found then
    raise exception 'Event % not found', target_event using errcode = 'P0002';
  end if;
  old_sessions := public.event_sessions(target_event);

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
    price_min = case when changes ? 'price_min' then (changes ->> 'price_min')::numeric else price_min end,
    price_max = case when changes ? 'price_max' then (changes ->> 'price_max')::numeric else price_max end,
    cover_charge = case when changes ? 'cover_charge' then (changes ->> 'cover_charge')::numeric else cover_charge end,
    ticket_url = case when changes ? 'ticket_url' then changes ->> 'ticket_url' else ticket_url end,
    lineup = case when changes ? 'lineup' then nullif(changes -> 'lineup', 'null') else lineup end,
    parking = case
      when changes ? 'parking'
        then (select array_agg(value) from jsonb_array_elements_text(nullif(changes -> 'parking', 'null')))
      else parking
    end,
    contact = case when changes ? 'contact' then changes ->> 'contact' else contact end,
    layout_image_url = case when changes ? 'layout_image_url' then changes ->> 'layout_image_url' else layout_image_url end,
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

  if changes ? 'producers' then
    perform public.set_event_producers(target_event, changes -> 'producers');
  end if;

  if changes ? 'categories' then
    delete from public.event_category where event_id = target_event;
    insert into public.event_category (event_id, category_id)
    select target_event, value::bigint from jsonb_array_elements_text(changes -> 'categories');
  end if;

  -- A Session that keeps its start keeps its record and Venue; a new one inherits the last one's Venue.
  if changes ? 'sessions' then
    select venue_id, venue_text into current_venue, current_text
    from public.session where event_id = target_event order by starts_at desc limit 1;
    if not found then
      -- A paused Recurrence may have left the Event without Sessions.
      select venue_id, venue_text into current_venue, current_text
      from public.recurrence where event_id = target_event;
    end if;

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
    update public.recurrence
    set venue_id = (changes ->> 'venue_id')::bigint, venue_text = changes ->> 'venue_text'
    where event_id = target_event;
  end if;

  select status into new_status from public.event where id = target_event;
  if new_status <> old_status then
    insert into public.event_change (event_id, kind, old_value, new_value)
    values (target_event, 'status', to_jsonb(old_status), to_jsonb(new_status));
  end if;
  new_sessions := public.event_sessions(target_event);
  if new_sessions <> old_sessions then
    insert into public.event_change (event_id, kind, old_value, new_value)
    values (target_event, 'sessions', old_sessions, new_sessions);
  end if;
end
$$;

revoke execute on function public.set_event_producers from public, anon;
grant execute on function public.set_event_producers to authenticated, service_role;
