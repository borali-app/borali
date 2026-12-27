-- Whoever saved the Event after a change already saw it changed.
alter table public.push_subscription_event add column created_at timestamptz not null default now();

grant execute on function public.event_sessions to service_role;

-- Takes the next notices of changed Events for whoever had saved them, recording them as sent (see claim_reminders).
-- One per device and Event, covering every change not yet notified: old_* is how it was before the first of them, null
-- when nothing of that kind changed. Older changes than a day are left behind.
create function public.claim_change_notices(at timestamptz, max_count integer)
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
  old_status text,
  status text,
  old_sessions jsonb,
  sessions jsonb
)
language sql security invoker
set search_path = ''
as $$
  with recent as (
    select event_change.event_id, max(event_change.id) as last_change
    from public.event_change
    where event_change.created_at > at - interval '1 day'
    group by event_change.event_id
  ),
  due as (
    select
      saved.subscription_id,
      'change:' || recent.event_id || ':' || recent.last_change as key,
      event.id as event_id,
      event.title,
      event.status,
      event.city_id,
      change.old_status,
      change.old_sessions
    from recent
    join public.event on event.id = recent.event_id
    join public.push_subscription_event as saved on saved.event_id = event.id
    cross join lateral (
      select coalesce(max(split_part(sent.key, ':', 3)::bigint), 0) as last_change
      from public.sent_notification as sent
      where sent.subscription_id = saved.subscription_id and sent.key like 'change:' || event.id || ':%'
    ) as notified
    cross join lateral (
      select
        count(*) as total,
        (array_agg(pending.old_value order by pending.id) filter (where pending.kind = 'status'))[1] #>> '{}' as old_status,
        (array_agg(pending.old_value order by pending.id) filter (where pending.kind = 'sessions'))[1] as old_sessions
      from public.event_change as pending
      where pending.event_id = event.id
        and pending.id > notified.last_change
        and pending.created_at > at - interval '1 day'
        and pending.created_at >= saved.created_at
    ) as change
    where event.unpublished_at is null and change.total > 0
    order by saved.subscription_id, event.id
    limit max_count
  ),
  claimed as (
    insert into public.sent_notification (subscription_id, key, sent_at)
    select due.subscription_id, due.key, at from due
    on conflict do nothing
    returning sent_notification.subscription_id, sent_notification.key
  )
  select
    due.subscription_id, due.key, device.endpoint, device.p256dh, device.auth, due.event_id, due.title, city.slug,
    city.time_zone, due.old_status, due.status::text, due.old_sessions, public.event_sessions(due.event_id)
  from due
  join claimed on claimed.subscription_id = due.subscription_id and claimed.key = due.key
  join public.push_subscription as device on device.id = due.subscription_id
  join public.city on city.id = due.city_id
$$;
revoke execute on function public.claim_change_notices from public, anon, authenticated;
grant execute on function public.claim_change_notices to service_role;
