-- The Curator edits published Events and takes them down; what changes is recorded for the push notifications.

-- Taken down: out of the agenda and of the public page, but the record stays.
alter table public.event add column unpublished_at timestamptz;

create table public.event_change (
  id bigint generated always as identity primary key,
  event_id bigint not null references public.event (id) on delete cascade,
  kind text not null check (kind in ('status', 'sessions')),
  -- Status: "confirmed". Sessions: [{"start", "end", "venue_id", "venue_text"}], in order.
  old_value jsonb not null,
  new_value jsonb not null,
  created_at timestamptz not null default now()
);
create index event_change_event_id_idx on public.event_change (event_id);

-- A log: signed-in Curators add to it and read it, but nobody rewrites it.
alter table public.event_change enable row level security;
revoke all on public.event_change from anon, authenticated;
grant select, insert (event_id, kind, old_value, new_value) on public.event_change to authenticated;
grant select on public.event_change to service_role;
create policy "Curator reads the changes of their Cities' Events" on public.event_change
  for select to authenticated
  using (exists (select 1 from public.event where event.id = event_id and public.can_curate(event.city_id)));
create policy "Curator records the changes of their Cities' Events" on public.event_change
  for insert to authenticated
  with check (exists (select 1 from public.event where event.id = event_id and public.can_curate(event.city_id)));

create function public.event_sessions(target_event bigint) returns jsonb
language sql stable security invoker
set search_path = ''
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object('start', starts_at, 'end', ends_at, 'venue_id', venue_id, 'venue_text', venue_text)
      order by starts_at, id
    ),
    '[]'
  )
  from public.session where event_id = target_event
$$;

-- Applies the given fields to a published Event and, in the same transaction, records changes of Status and Sessions.
create function public.update_event(target_event bigint, changes jsonb) returns void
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

create or replace function public.approve_as_update(draft_id bigint, target_event bigint, changes jsonb) returns void
language plpgsql security invoker
set search_path = ''
as $$
begin
  perform public.approve_as_duplicate(draft_id, target_event);
  perform public.update_event(target_event, changes);
end
$$;

revoke execute on function public.event_sessions, public.update_event from public, anon;
grant execute on function public.event_sessions, public.update_event to authenticated;
