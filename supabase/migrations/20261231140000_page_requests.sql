-- Requests to take care of a Producer's page. Public, through the server only; a Curator of the City decides.
-- An approved one is deleted: from then on, only the account exists.

create table public.page_request (
  id bigint generated always as identity primary key,
  city_id bigint not null references public.city (id) on delete cascade,
  -- null: a page that does not exist yet.
  producer_id bigint references public.producer (id) on delete cascade,
  producer_name text not null check (char_length(btrim(producer_name)) between 1 and 120),
  person_name text not null check (char_length(btrim(person_name)) between 1 and 120),
  email text not null check (email = lower(btrim(email)) and email like '%_@_%' and char_length(email) <= 254),
  -- Where the Curator checks who is asking.
  social text not null check (char_length(btrim(social)) between 1 and 200),
  requested_at timestamptz not null default now(),
  declined_at timestamptz
);
-- Asking again changes nothing.
create unique index page_request_once_idx
  on public.page_request (city_id, email, coalesce(producer_id, 0), lower(producer_name));
create index page_request_producer_id_idx on public.page_request (producer_id);

alter table public.page_request enable row level security;
revoke all on public.page_request from anon, authenticated;
grant select, delete, update (declined_at) on public.page_request to authenticated;
grant select, insert, delete, update on public.page_request to service_role;
create policy "Curator decides on their Cities' requests" on public.page_request
  for all to authenticated
  using (city_id = any ((select public.curated_cities())::bigint[]))
  with check (city_id = any ((select public.curated_cities())::bigint[]));

-- With the Curator's own permissions. Without target_producer, creates the page asked for.
create function public.approve_page_request(request_id bigint, target_producer bigint default null)
returns table (producer_id bigint, producer_name text, person_name text, email text)
language plpgsql
set search_path = ''
as $$
declare
  request public.page_request;
  target public.producer;
begin
  -- Two Curators at once: the second one finds nothing.
  select * into request from public.page_request where id = request_id for update;
  if not found then raise exception 'Request not found' using errcode = 'P0002'; end if;

  if coalesce(target_producer, request.producer_id) is null then
    insert into public.producer (city_id, name, socials)
    values (request.city_id, btrim(request.producer_name), array[btrim(request.social)])
    returning * into target;
  else
    select * into target from public.producer
    where id = coalesce(target_producer, request.producer_id) and city_id = request.city_id;
    if not found then raise exception 'Producer not found in this City' using errcode = 'P0002'; end if;
  end if;

  insert into public.producer_account (producer_id, email) values (target.id, request.email) on conflict do nothing;
  delete from public.page_request where id = request.id;
  return query select target.id, target.name, request.person_name, request.email;
end
$$;
revoke execute on function public.approve_page_request from public, anon;
grant execute on function public.approve_page_request to authenticated;
