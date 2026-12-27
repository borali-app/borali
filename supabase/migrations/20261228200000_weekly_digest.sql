-- Takes the next weekly digests, in the Cities where it is Thursday, 18:00 or later, recording them as sent (see
-- claim_reminders). Each has the Events of the coming weekend, as the agenda's filter sees it, in the Categories the
-- device follows; with none, there is no digest.
create function public.claim_weekly_digests(at timestamptz, max_count integer)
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
      and (session.starts_at >= weekend.starts_at or session.ends_at > weekend.ongoing_at)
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
revoke execute on function public.claim_weekly_digests from public, anon, authenticated;
grant execute on function public.claim_weekly_digests to service_role;
