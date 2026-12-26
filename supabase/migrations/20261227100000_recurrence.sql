-- The Recurrence of an Event generates its Sessions for the next days (public.generate_sessions, daily).

create table public.recurrence (
  event_id bigint primary key references public.event (id) on delete cascade,
  frequency text not null check (frequency in ('weekly', 'biweekly', 'monthly_weekday', 'monthly_day')),
  -- The first date, which also gives the weekday or the day of the month. Times are the City's wall clock.
  start_day date not null check (start_day between '2000-01-01' and '2100-01-01'),
  start_time time not null,
  -- Up to the start time, it is on the next day.
  end_time time,
  until date check (until >= start_day),
  paused boolean not null default false,
  venue_id bigint references public.venue (id),
  venue_text text,
  -- Days up to here are done: a Session the Curator removes or moves does not come back.
  generated_until date,
  check (venue_id is not null or venue_text is not null)
);
create index recurrence_venue_id_idx on public.recurrence (venue_id);

alter table public.recurrence enable row level security;
revoke all on public.recurrence from anon, authenticated;
grant select, insert, update on public.recurrence to authenticated;
create policy "Curator manages the Recurrences of their Cities' Events" on public.recurrence
  for all to authenticated
  using (exists (select 1 from public.event where event.id = event_id and public.can_curate(event.city_id)))
  with check (
    exists (select 1 from public.event where event.id = event_id and public.can_curate(event.city_id))
    and (
      venue_id is null
      or exists (
        select 1 from public.venue join public.event on event.id = recurrence.event_id
        where venue.id = recurrence.venue_id and venue.city_id = event.city_id
      )
    )
  );

-- Came from the Recurrence: goes away when the rule changes, pauses or ends before it.
alter table public.session add column recurring boolean not null default false;

create function public.recurrence_days(frequency text, start_day date, last_day date) returns setof date
language sql immutable security invoker
set search_path = ''
as $$
  select start_day + n * case frequency when 'weekly' then 7 else 14 end
  from generate_series(0, (last_day - start_day) / 7) as n
  where frequency in ('weekly', 'biweekly')
    and start_day + n * case frequency when 'weekly' then 7 else 14 end <= last_day
  union all
  select day
  from (
    select
      month,
      case frequency
        -- Months without the day (31) are skipped.
        when 'monthly_day' then month + (extract(day from start_day)::int - 1)
        -- "2nd Thursday". A 5th one means the last of the month.
        else first_weekday + 7 * least(
          (extract(day from start_day)::int - 1) / 7,
          ((month + interval '1 month')::date - 1 - first_weekday) / 7
        )
      end as day
    from (
      select
        month::date as month,
        month::date + (extract(dow from start_day)::int - extract(dow from month)::int + 7) % 7 as first_weekday
      from generate_series(date_trunc('month', start_day::timestamp), last_day::timestamp, interval '1 month') as month
    ) as months
  ) as days
  where frequency in ('monthly_weekday', 'monthly_day')
    and day between start_day and last_day
    and day < (month + interval '1 month')::date
$$;

-- Creates the missing Sessions of the next 60 days and returns how many. Running it again creates nothing.
create function public.generate_sessions(target_event bigint, at timestamptz) returns integer
language plpgsql security invoker
set search_path = ''
as $$
declare
  rule public.recurrence;
  zone text;
  horizon date;
  created integer;
begin
  -- The lock keeps the job and a Curator from generating the same days at once.
  select * into rule from public.recurrence where event_id = target_event for update;
  if not found or rule.paused then
    return 0;
  end if;
  select time_zone into zone
  from public.city join public.event on event.city_id = city.id where event.id = target_event;
  horizon := least((at at time zone zone)::date + 60, rule.until);
  if horizon <= rule.generated_until then
    return 0;
  end if;

  with occurrence as (
    select
      (day + rule.start_time) at time zone zone as starts_at,
      (day + rule.end_time + case when rule.end_time <= rule.start_time then interval '1 day' else interval '0' end)
        at time zone zone as ends_at
    from public.recurrence_days(rule.frequency, rule.start_day, horizon) as day
    where rule.generated_until is null or day > rule.generated_until
  ),
  adopted as (
    -- A Session already there on the same time, such as the Event's first one, becomes part of the Recurrence.
    update public.session set recurring = true, ends_at = occurrence.ends_at
    from occurrence
    where session.event_id = target_event and session.starts_at = occurrence.starts_at and occurrence.starts_at > at
  )
  insert into public.session (event_id, starts_at, ends_at, venue_id, venue_text, recurring)
  select target_event, starts_at, ends_at, rule.venue_id, rule.venue_text, true
  from occurrence
  where starts_at > at and not exists (
    select 1 from public.session where event_id = target_event and session.starts_at = occurrence.starts_at
  );
  get diagnostics created = row_count;

  update public.recurrence set generated_until = horizon where event_id = target_event;
  return created;
end
$$;

-- Creates the Recurrence or changes the given fields: the rule, its end ("until") or "paused". Sessions that have
-- already started always stay; the next ones follow the rule.
create function public.set_recurrence(target_event bigint, changes jsonb, at timestamptz) returns void
language plpgsql security invoker
set search_path = ''
as $$
declare
  old public.recurrence;
  new public.recurrence;
  is_new boolean;
  zone text;
  old_sessions jsonb;
  new_sessions jsonb;
begin
  -- RLS hides the Events of other Cities.
  perform 1 from public.event where id = target_event for update;
  if not found then
    raise exception 'Event % not found', target_event using errcode = 'P0002';
  end if;
  select time_zone into zone
  from public.city join public.event on event.city_id = city.id where event.id = target_event;
  old_sessions := public.event_sessions(target_event);

  select * into old from public.recurrence where event_id = target_event for update;
  is_new := not found;
  if is_new then
    insert into public.recurrence (event_id, frequency, start_day, start_time, end_time, until, venue_id, venue_text)
    select target_event, changes ->> 'frequency', (changes ->> 'start_day')::date, (changes ->> 'start_time')::time,
      (changes ->> 'end_time')::time, (changes ->> 'until')::date, venue_id, venue_text
    from public.session where event_id = target_event order by starts_at desc limit 1
    returning * into new;
  else
    update public.recurrence
    set
      frequency = case when changes ? 'frequency' then changes ->> 'frequency' else frequency end,
      start_day = case when changes ? 'start_day' then (changes ->> 'start_day')::date else start_day end,
      start_time = case when changes ? 'start_time' then (changes ->> 'start_time')::time else start_time end,
      end_time = case when changes ? 'end_time' then (changes ->> 'end_time')::time else end_time end,
      until = case when changes ? 'until' then (changes ->> 'until')::date else until end,
      paused = case when changes ? 'paused' then (changes ->> 'paused')::boolean else paused end
    where event_id = target_event
    returning * into new;
  end if;

  if is_new
    or (new.frequency, new.start_day, new.start_time, new.end_time, new.paused)
      is distinct from (old.frequency, old.start_day, old.start_time, old.end_time, old.paused)
  then
    delete from public.session where event_id = target_event and recurring and starts_at > at;
    update public.recurrence set generated_until = null where event_id = target_event;
  else
    -- Only the end changed: the dates before it stay as the Curator left them.
    delete from public.session
    where event_id = target_event and recurring and starts_at > at and (starts_at at time zone zone)::date > new.until;
    update public.recurrence set generated_until = least(generated_until, until) where event_id = target_event;
  end if;
  perform public.generate_sessions(target_event, at);

  -- More dates change nobody's plans; one that is gone does.
  new_sessions := public.event_sessions(target_event);
  if not new_sessions @> old_sessions then
    insert into public.event_change (event_id, kind, old_value, new_value)
    values (target_event, 'sessions', old_sessions, new_sessions);
  end if;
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

revoke execute on function public.recurrence_days, public.generate_sessions, public.set_recurrence from public, anon;
grant execute on function public.recurrence_days, public.generate_sessions, public.set_recurrence
to authenticated, service_role;
