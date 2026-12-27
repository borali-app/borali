-- Push subscriptions of the public, who has no account: what is on the device, mirrored here to schedule notifications.
create table public.push_subscription (
  id bigint generated always as identity primary key,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  city_id bigint not null references public.city,
  created_at timestamptz not null,
  last_active_at timestamptz not null
);
create index push_subscription_city_id_idx on public.push_subscription (city_id);
create index push_subscription_last_active_at_idx on public.push_subscription (last_active_at);

create table public.push_subscription_event (
  subscription_id bigint not null references public.push_subscription on delete cascade,
  event_id bigint not null references public.event on delete cascade,
  primary key (subscription_id, event_id)
);
create index push_subscription_event_event_id_idx on public.push_subscription_event (event_id);

create table public.push_subscription_category (
  subscription_id bigint not null references public.push_subscription on delete cascade,
  category_id bigint not null references public.category on delete cascade,
  primary key (subscription_id, category_id)
);
create index push_subscription_category_category_id_idx on public.push_subscription_category (category_id);

-- Only the server reads and writes them: no policy and no grant.
alter table public.push_subscription enable row level security;
alter table public.push_subscription_event enable row level security;
alter table public.push_subscription_category enable row level security;

-- Replaces what the server knows about the device. Ids that do not exist are left out.
create function public.sync_push_subscription(input jsonb, at timestamptz)
returns void
language plpgsql security invoker
set search_path = ''
as $$
declare
  subscription bigint;
  events bigint[] := array(select jsonb_array_elements_text(input -> 'events')::bigint);
  categories bigint[] := array(select jsonb_array_elements_text(input -> 'categories')::bigint);
begin
  -- The upsert locks the row, so that concurrent syncs of the same device do not mix.
  insert into public.push_subscription (endpoint, p256dh, auth, city_id, created_at, last_active_at)
  values (input ->> 'endpoint', input ->> 'p256dh', input ->> 'auth', (input ->> 'city_id')::bigint, at, at)
  on conflict (endpoint) do update set
    p256dh = excluded.p256dh,
    auth = excluded.auth,
    city_id = excluded.city_id,
    last_active_at = excluded.last_active_at
  returning id into subscription;

  delete from public.push_subscription_event where subscription_id = subscription and event_id <> all (events);
  insert into public.push_subscription_event (subscription_id, event_id)
  select subscription, event.id from public.event where event.id = any (events)
  on conflict do nothing;

  delete from public.push_subscription_category
  where subscription_id = subscription and category_id <> all (categories);
  insert into public.push_subscription_category (subscription_id, category_id)
  select subscription, category.id from public.category where category.id = any (categories)
  on conflict do nothing;
end
$$;
revoke execute on function public.sync_push_subscription from public, anon, authenticated;
grant execute on function public.sync_push_subscription to service_role;
