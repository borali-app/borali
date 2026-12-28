-- When the Event was published. Unknown (null) for those from before this column.
alter table public.event add column published_at timestamptz;
alter table public.event alter column published_at set default now();
create index event_published_at_idx on public.event (published_at);

-- When the post came out on Instagram, unlike collected_at, which is when it was registered here.
alter table public.collected_post add column posted_at timestamptz;
grant insert (posted_at) on public.collected_post to authenticated;

-- What the maintainers follow, by City. Only sums leave here: the push subscriptions stay closed to everyone.
create function public.product_metrics(at timestamptz)
returns table (
  slug text,
  name text,
  weeks jsonb,
  hours_to_publish double precision,
  events_from_posts bigint,
  active_subscriptions bigint
)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Only an Admin sees the metrics' using errcode = '42501';
  end if;

  return query
  with weeks as (
    -- The last 8 weeks, from Monday, in the City's time zone.
    select city.id as city_id, city.time_zone, city.slug, city.name,
      (date_trunc('week', at at time zone city.time_zone) - make_interval(weeks => n))::date as week_start
    from public.city cross join generate_series(0, 7) as n
  ),
  published as (
    select event.id, weeks.city_id, weeks.week_start, event.published_at,
      (
        select min(post.posted_at)
        from public.event_source as source join public.collected_post as post on post.id = source.post_id
        where source.event_id = event.id
      ) as posted_at
    from weeks
    join public.event on event.city_id = weeks.city_id
      and event.published_at >= weeks.week_start::timestamp at time zone weeks.time_zone
      and event.published_at < (weeks.week_start + 7)::timestamp at time zone weeks.time_zone
      and event.published_at <= at
  ),
  delays as (
    select city_id, avg(extract(epoch from published_at - posted_at) / 3600)::double precision as hours, count(*) as events
    from published where posted_at <= published_at
    group by city_id
  )
  select weeks.slug, weeks.name,
    jsonb_agg(
      jsonb_build_object(
        'start', weeks.week_start,
        'publishedEvents',
        (select count(*) from published where published.city_id = weeks.city_id and published.week_start = weeks.week_start)
      )
      order by weeks.week_start desc
    ),
    (select delays.hours from delays where delays.city_id = weeks.city_id),
    coalesce((select delays.events from delays where delays.city_id = weeks.city_id), 0),
    (
      select count(*) from public.push_subscription as subscription
      where subscription.city_id = weeks.city_id and subscription.last_active_at >= at - interval '90 days'
    )
  from weeks
  group by weeks.city_id, weeks.slug, weeks.name
  order by weeks.name, weeks.slug;
end
$$;
revoke execute on function public.product_metrics from public, anon;
grant execute on function public.product_metrics to authenticated;
