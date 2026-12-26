-- The Curator's permission is worked out once per query. Before, can_curate ran on every row, making the lists slower
-- with each new Event. Who can see and change what stays the same.

-- The Cities the signed-in person curates: all of them for an Admin, none for someone who is not a member.
-- In a policy, always as "city_id = any ((select public.curated_cities())::bigint[])": the inner select is what makes
-- Postgres run it only once.
create function public.curated_cities() returns bigint[]
language sql stable security definer
set search_path = ''
as $$
  select case
    when public.is_admin() then array(select id from public.city)
    else array(select city_id from public.member_city where email = public.current_email())
  end
$$;
revoke execute on function public.curated_cities from public, anon;
grant execute on function public.curated_cities to authenticated, service_role;

-- Kept for checks outside the policies, now with a single definition of who curates what.
create or replace function public.can_curate(city bigint) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce(city = any (public.curated_cities()), false)
$$;

alter policy "Curator manages the Source Profiles of their Cities" on public.source_profile
  using (city_id = any ((select public.curated_cities())::bigint[]))
  with check (city_id = any ((select public.curated_cities())::bigint[]));

alter policy "Curator manages the Posts of their Cities" on public.collected_post
  using (city_id = any ((select public.curated_cities())::bigint[]))
  with check (city_id = any ((select public.curated_cities())::bigint[]));

alter policy "Curator manages the Venues of their Cities" on public.venue
  using (city_id = any ((select public.curated_cities())::bigint[]))
  with check (city_id = any ((select public.curated_cities())::bigint[]));

alter policy "Curator manages the Events of their Cities" on public.event
  using (city_id = any ((select public.curated_cities())::bigint[]))
  with check (city_id = any ((select public.curated_cities())::bigint[]));

alter policy "Curator manages the Producers of their Cities" on public.producer
  using (city_id = any ((select public.curated_cities())::bigint[]))
  with check (city_id = any ((select public.curated_cities())::bigint[]));

alter policy "Curator manages the Producers of their Cities' Events" on public.event_producer
  using (city_id = any ((select public.curated_cities())::bigint[]))
  with check (city_id = any ((select public.curated_cities())::bigint[]));

alter policy "Curator manages the Drafts of their Cities" on public.draft
  using (city_id = any ((select public.curated_cities())::bigint[]))
  with check (
    city_id = any ((select public.curated_cities())::bigint[])
    and exists (
      select 1 from public.collected_post
      where collected_post.id = post_id and collected_post.city_id = draft.city_id
    )
  );

alter policy "Curator manages the Categories of their Cities' Events" on public.event_category
  using (
    exists (
      select 1 from public.event
      where event.id = event_category.event_id and event.city_id = any ((select public.curated_cities())::bigint[])
    )
  )
  with check (
    exists (
      select 1 from public.event
      where event.id = event_category.event_id and event.city_id = any ((select public.curated_cities())::bigint[])
    )
  );

alter policy "Curator reads the changes of their Cities' Events" on public.event_change
  using (
    exists (
      select 1 from public.event
      where event.id = event_change.event_id and event.city_id = any ((select public.curated_cities())::bigint[])
    )
  );

alter policy "Curator records the changes of their Cities' Events" on public.event_change
  with check (
    exists (
      select 1 from public.event
      where event.id = event_change.event_id and event.city_id = any ((select public.curated_cities())::bigint[])
    )
  );

alter policy "Curator manages the sources of their Cities' Events" on public.event_source
  using (
    exists (
      select 1 from public.event
      where event.id = event_source.event_id and event.city_id = any ((select public.curated_cities())::bigint[])
    )
  )
  with check (
    exists (
      select 1 from public.event join public.collected_post on collected_post.city_id = event.city_id
      where event.id = event_source.event_id and collected_post.id = event_source.post_id
        and event.city_id = any ((select public.curated_cities())::bigint[])
    )
  );

alter policy "Curator manages the Sessions of their Cities' Events" on public.session
  using (
    exists (
      select 1 from public.event
      where event.id = session.event_id and event.city_id = any ((select public.curated_cities())::bigint[])
    )
  )
  with check (
    exists (
      select 1 from public.event
      where event.id = session.event_id and event.city_id = any ((select public.curated_cities())::bigint[])
    )
    and (
      venue_id is null
      or exists (
        select 1 from public.venue join public.event on event.id = session.event_id
        where venue.id = session.venue_id and venue.city_id = event.city_id
      )
    )
  );

alter policy "Curator manages the Recurrences of their Cities' Events" on public.recurrence
  using (
    exists (
      select 1 from public.event
      where event.id = recurrence.event_id and event.city_id = any ((select public.curated_cities())::bigint[])
    )
  )
  with check (
    exists (
      select 1 from public.event
      where event.id = recurrence.event_id and event.city_id = any ((select public.curated_cities())::bigint[])
    )
    and (
      venue_id is null
      or exists (
        select 1 from public.venue join public.event on event.id = recurrence.event_id
        where venue.id = recurrence.venue_id and venue.city_id = event.city_id
      )
    )
  );
