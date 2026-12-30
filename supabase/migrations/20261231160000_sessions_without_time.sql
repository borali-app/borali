-- A Session whose post tells only the day is saved as starting at 0:00, and used to be over as soon as that day began.
-- Now the database works out, in the City's time zone, whether it is one of those and when each Session is really over.

alter table public.session
  add column all_day boolean not null default false,
  add column over_at timestamptz;

create function public.set_session_over() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  zone text;
  local_start timestamp;
  local_end timestamp;
begin
  select city.time_zone into strict zone
  from public.event join public.city on city.id = event.city_id
  where event.id = new.event_id;
  local_start := new.starts_at at time zone zone;
  local_end := new.ends_at at time zone zone;
  -- With a real end time, as in 0:00 to 4:00, midnight is when it starts.
  new.all_day := local_start::time = time '00:00' and (local_end is null or local_end::time = time '00:00');
  new.over_at := case
    -- Through the last day.
    when new.all_day then (coalesce(local_end, local_start)::date + 1)::timestamp at time zone zone
    -- Without an end time, it is over once it starts.
    else coalesce(new.ends_at, new.starts_at)
  end;
  return new;
end
$$;
revoke execute on function public.set_session_over from public, anon, authenticated;

-- A City with Events does not change its time zone, so nothing else has to update these.
create trigger set_session_over before insert or update of starts_at, ends_at on public.session
  for each row execute function public.set_session_over();
update public.session set starts_at = starts_at;
alter table public.session alter column over_at set not null;

create or replace function public.event_sessions(target_event bigint) returns jsonb
language sql stable security invoker
set search_path = ''
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'start', starts_at, 'end', ends_at, 'all_day', all_day, 'venue_id', venue_id, 'venue_text', venue_text
      )
      order by starts_at, id
    ),
    '[]'
  )
  from public.session where event_id = target_event
$$;

-- The same as before, plus the Sessions of today without a time.
drop function public.claim_reminders;
create function public.claim_reminders(at timestamptz, max_count integer)
returns table (
  subscription_id bigint,
  key text,
  endpoint text,
  p256dh text,
  auth text,
  event_id bigint,
  title text,
  city_slug text,
  time_zone text,
  starts_at timestamptz,
  all_day boolean,
  venue text,
  municipality text
)
language sql security invoker
set search_path = ''
as $$
  with due as (
    select distinct on (saved.subscription_id, event.id)
      saved.subscription_id,
      'reminder:' || event.id || ':' || (at at time zone city.time_zone)::date as key,
      event.id as event_id,
      event.title,
      city.slug,
      city.time_zone,
      session.starts_at,
      session.all_day,
      coalesce(venue.name, session.venue_text) as venue,
      venue.municipality
    from public.session
    join public.event on event.id = session.event_id
    join public.city on city.id = event.city_id
    join public.push_subscription_event as saved on saved.event_id = event.id
    left join public.venue on venue.id = session.venue_id
    where (at at time zone city.time_zone)::time >= time '08:00'
      and event.status = 'confirmed'
      and event.unpublished_at is null
      and (session.starts_at > at or (session.all_day and session.starts_at > at - interval '1 day'))
      and session.starts_at < at + interval '1 day'
      and (session.starts_at at time zone city.time_zone)::date = (at at time zone city.time_zone)::date
      and not exists (
        select 1 from public.sent_notification as sent
        where sent.subscription_id = saved.subscription_id
          and sent.key = 'reminder:' || event.id || ':' || (at at time zone city.time_zone)::date
      )
    order by saved.subscription_id, event.id, session.starts_at
    limit max_count
  ),
  claimed as (
    insert into public.sent_notification (subscription_id, key, sent_at)
    select due.subscription_id, due.key, at from due
    on conflict do nothing
    returning sent_notification.subscription_id, sent_notification.key
  )
  select
    due.subscription_id, due.key, device.endpoint, device.p256dh, device.auth, due.event_id, due.title, due.slug,
    due.time_zone, due.starts_at, due.all_day, due.venue, due.municipality
  from due
  join claimed on claimed.subscription_id = due.subscription_id and claimed.key = due.key
  join public.push_subscription as device on device.id = due.subscription_id
$$;
revoke execute on function public.claim_reminders from public, anon, authenticated;
grant execute on function public.claim_reminders to service_role;

-- The same as before, with the last day of what has only dates.
create or replace function public.claim_weekly_digests(at timestamptz, max_count integer)
returns table (
  subscription_id bigint,
  key text,
  endpoint text,
  p256dh text,
  auth text,
  city_name text,
  city_slug text,
  categories text[],
  event_count integer,
  titles text[]
)
language sql security invoker
set search_path = ''
as $$
  with weekend as (
    select
      city.id as city_id,
      city.name,
      city.slug,
      'digest:' || friday as key,
      friday::timestamp at time zone city.time_zone as starts_at,
      (friday + 3)::timestamp at time zone city.time_zone as ends_at,
      (friday + time '06:00') at time zone city.time_zone as ongoing_at
    from public.city
    cross join lateral (select at at time zone city.time_zone as local_time) as clock
    cross join lateral (select local_time::date + 1 as friday) as day
    where extract(isodow from local_time) = 4 and local_time::time >= time '18:00'
  ),
  weekend_event as (
    select weekend.city_id, event.id, event.title, min(session.starts_at) as starts_at
    from weekend
    join public.event on event.city_id = weekend.city_id
    join public.session on session.event_id = event.id
    where event.status = 'confirmed'
      and event.unpublished_at is null
      and session.starts_at < weekend.ends_at
      and (session.starts_at >= weekend.starts_at or session.over_at > weekend.ongoing_at)
    group by weekend.city_id, event.id
  ),
  due as (
    select
      device.id as subscription_id,
      weekend.key,
      weekend.name,
      weekend.slug,
      count(*)::integer as event_count,
      (array_agg(weekend_event.title order by weekend_event.starts_at, weekend_event.id))[1:3] as titles
    from weekend
    join public.push_subscription as device on device.city_id = weekend.city_id
    join weekend_event on weekend_event.city_id = weekend.city_id
    where exists (
        select 1
        from public.push_subscription_category as followed
        join public.event_category on event_category.category_id = followed.category_id
        where followed.subscription_id = device.id and event_category.event_id = weekend_event.id
      )
      and not exists (
        select 1 from public.sent_notification as sent
        where sent.subscription_id = device.id and sent.key = weekend.key
      )
    group by device.id, weekend.key, weekend.name, weekend.slug
    order by device.id
    limit max_count
  ),
  claimed as (
    insert into public.sent_notification (subscription_id, key, sent_at)
    select due.subscription_id, due.key, at from due
    on conflict do nothing
    returning sent_notification.subscription_id, sent_notification.key
  )
  select
    due.subscription_id, due.key, device.endpoint, device.p256dh, device.auth, due.name, due.slug,
    array(
      select category.name
      from public.push_subscription_category as followed
      join public.category on category.id = followed.category_id
      where followed.subscription_id = due.subscription_id
      order by category.name
    ),
    due.event_count, due.titles
  from due
  join claimed on claimed.subscription_id = due.subscription_id and claimed.key = due.key
  join public.push_subscription as device on device.id = due.subscription_id
$$;
