-- The Admin manages Cities, Regions, Categories and Formats.

alter table public.city
  -- The center, to suggest the City to who is near it.
  add column latitude double precision check (latitude between -90 and 90),
  add column longitude double precision check (longitude between -180 and 180),
  -- Offered in the choice of City. Until then its pages work, for whoever is preparing it.
  add column is_listed boolean not null default false,
  add constraint city_center_check check ((latitude is null) = (longitude is null)),
  add constraint city_name_check check (trim(name) <> ''),
  -- The slug is the first part of the address: it cannot take the place of the app's own pages.
  add constraint city_slug_check check (
    slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
    and slug not in ('api', 'auth', 'curadoria', 'entrar', 'icons', 'manifest', 'privacidade', 'serwist')
  ),
  -- Fails on an unknown time zone, which would break the scheduled jobs of every City.
  add constraint city_time_zone_check check ((timestamptz '2026-01-01 00:00Z' at time zone time_zone) is not null);

update public.city set latitude = -5.7945, longitude = -35.211, is_listed = true where slug = 'natal';

-- Links in circulation have the slug, and the saved times were read in the time zone.
create function public.lock_city_identity() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.is_listed or exists (select 1 from public.event where event.city_id = old.id) then
    raise exception 'The slug and the time zone of a City in use do not change' using errcode = '23514';
  end if;
  return new;
end
$$;
create trigger lock_city_identity before update on public.city
for each row when (old.slug is distinct from new.slug or old.time_zone is distinct from new.time_zone)
execute function public.lock_city_identity();

create unique index region_city_id_lower_name_idx on public.region (city_id, lower(name));
create unique index category_lower_name_idx on public.category (lower(name));
create unique index format_lower_name_idx on public.format (lower(name));
alter table public.region add constraint region_name_check check (trim(name) <> '');
alter table public.category add constraint category_name_check check (trim(name) <> '');
alter table public.format add constraint format_name_check check (trim(name) <> '');

grant
  insert (slug, name, time_zone, latitude, longitude, is_listed),
  update (slug, name, time_zone, latitude, longitude, is_listed)
on public.city to authenticated;
grant insert (city_id, name), update (name), delete on public.region to authenticated;
grant insert (name), update (name), delete on public.category, public.format to authenticated;

-- A City is never deleted here: it would take everything in it.
create policy "Admin creates Cities" on public.city for insert to authenticated with check ((select public.is_admin()));
create policy "Admin changes Cities" on public.city for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "Admin creates Regions" on public.region for insert to authenticated with check ((select public.is_admin()));
create policy "Admin changes Regions" on public.region for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "Admin deletes Regions" on public.region for delete to authenticated using ((select public.is_admin()));

create policy "Admin creates Categories" on public.category for insert to authenticated with check ((select public.is_admin()));
create policy "Admin changes Categories" on public.category for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "Admin deletes Categories" on public.category for delete to authenticated using ((select public.is_admin()));

create policy "Admin creates Formats" on public.format for insert to authenticated with check ((select public.is_admin()));
create policy "Admin changes Formats" on public.format for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "Admin deletes Formats" on public.format for delete to authenticated using ((select public.is_admin()));

-- Removing access. Nobody removes or demotes themselves, so there is always an Admin left.
grant delete on public.member to authenticated;
alter policy "Admin removes invites" on public.member using (public.is_admin() and email <> public.current_email());
alter policy "Admin changes invites" on public.member
  with check (public.is_admin() and (email <> public.current_email() or role = 'admin'));

-- The job now runs every hour of the morning, for every time zone in Brazil: each City waits for its own 8:00.
create or replace function public.claim_reminders(at timestamptz, max_count integer)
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
    where (at at time zone city.time_zone)::time >= time '08:00'
      and event.status = 'confirmed'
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
