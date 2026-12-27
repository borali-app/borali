-- Record of the notifications sent, so that running a job again does not repeat them.
create table public.sent_notification (
  subscription_id bigint not null references public.push_subscription on delete cascade,
  -- What it was about, such as "reminder:<event>:<day>".
  key text not null,
  sent_at timestamptz not null,
  primary key (subscription_id, key)
);
create index sent_notification_sent_at_idx on public.sent_notification (sent_at);
alter table public.sent_notification enable row level security;

-- Takes the next Reminders of the day, in each City's time zone, recording them as sent: two runs at once never take
-- the same one. One per Event and day, about the first Session still to start.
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
      coalesce(venue.name, session.venue_text) as venue,
      venue.municipality
    from public.session
    join public.event on event.id = session.event_id
    join public.city on city.id = event.city_id
    join public.push_subscription_event as saved on saved.event_id = event.id
    left join public.venue on venue.id = session.venue_id
    where event.status = 'confirmed'
      and event.unpublished_at is null
      and session.starts_at > at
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
    due.time_zone, due.starts_at, due.venue, due.municipality
  from due
  join claimed on claimed.subscription_id = due.subscription_id and claimed.key = due.key
  join public.push_subscription as device on device.id = due.subscription_id
$$;
revoke execute on function public.claim_reminders from public, anon, authenticated;
grant execute on function public.claim_reminders to service_role;
