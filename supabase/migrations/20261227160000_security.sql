-- Rate limit and least-privilege table permissions.

-- Uses of an action by a key (a hashed person or IP) in the current time window.
create table public.rate_limit (
  key text primary key,
  window_started_at timestamptz not null,
  hits integer not null
);
create index rate_limit_window_started_at_idx on public.rate_limit (window_started_at);
alter table public.rate_limit enable row level security;

-- Counts one more use. Returns 0 when it is within the limit, or how many seconds are left until the next window.
create function public.consume_rate_limit(limit_key text, max_hits integer, window_seconds integer, at timestamptz)
returns integer
language plpgsql security invoker
set search_path = ''
as $$
declare
  current public.rate_limit;
  length interval := make_interval(secs => window_seconds);
begin
  -- A single statement, so that concurrent uses do not slip through.
  insert into public.rate_limit as saved (key, window_started_at, hits) values (limit_key, at, 1)
  on conflict (key) do update set
    hits = case when saved.window_started_at + length <= at then 1 else saved.hits + 1 end,
    window_started_at = case when saved.window_started_at + length <= at then at else saved.window_started_at end
  returning * into current;
  if current.hits <= max_hits then
    return 0;
  end if;
  return greatest(1, ceil(extract(epoch from current.window_started_at + length - at)));
end
$$;

-- Supabase grants everything on every table to anon and authenticated. RLS was the only barrier; now there are two.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
-- The same for what is created from now on: each migration grants what is needed.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from anon, authenticated;
alter default privileges revoke execute on functions from public;

grant select on public.city, public.region, public.category, public.format to authenticated;

grant select, insert (email, role), update (role) on public.member to authenticated;
grant select, insert (email, city_id), delete on public.member_city to authenticated;

grant select, insert (city_id, username, state), update (state) on public.source_profile to authenticated;
grant
  select,
  insert (city_id, instagram_id, profile, link, caption, images),
  update (profile, link, caption, images, status)
on public.collected_post to authenticated;
grant
  select,
  insert (
    post_id, city_id, image_index, title, description, format, categories, venue_text, sessions, age_rating, kids_area,
    accessibility, socials, is_free, price_min, price_max, cover_charge, ticket_url, lineup, parking, contact
  ),
  delete
on public.draft to authenticated;

grant
  select,
  insert (
    city_id, format_id, title, description, image_url, status, age_rating, kids_area, accessibility, socials, is_free,
    price_min, price_max, cover_charge, ticket_url, lineup, parking, contact, layout_image_url
  ),
  update (
    format_id, title, description, image_url, status, age_rating, kids_area, accessibility, socials, is_free,
    price_min, price_max, cover_charge, ticket_url, lineup, parking, contact, layout_image_url, unpublished_at
  )
on public.event to authenticated;
grant select, insert, delete on public.event_category to authenticated;
grant select, insert on public.event_source to authenticated;
grant select, insert, delete on public.event_producer to authenticated;
grant select, insert (event_id, kind, old_value, new_value) on public.event_change to authenticated;
grant
  select,
  insert (event_id, starts_at, ends_at, venue_id, venue_text, recurring),
  update (starts_at, ends_at, venue_id, venue_text, recurring),
  delete
on public.session to authenticated;
grant
  select,
  insert (
    event_id, frequency, start_day, start_time, end_time, until, paused, venue_id, venue_text, generated_until
  ),
  update (frequency, start_day, start_time, end_time, until, paused, venue_id, venue_text, generated_until)
on public.recurrence to authenticated;
grant
  select,
  insert (
    city_id, region_id, name, address, municipality, latitude, longitude, google_place_id, accessibility
  ),
  update (region_id, name, address, municipality, latitude, longitude, google_place_id, accessibility)
on public.venue to authenticated;
grant select, insert (city_id, name, company, socials), update (name, company, socials) on public.producer
to authenticated;

revoke execute on function public.consume_rate_limit from public, anon, authenticated;
grant execute on function public.consume_rate_limit to service_role;
revoke execute on function public.current_email, public.images_belong_to_post from public, anon;
grant execute on function public.current_email, public.images_belong_to_post to authenticated, service_role;
