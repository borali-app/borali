-- Accounts of whoever takes care of a Producer's page. A Curator invites by email; there is no open sign-up.

create table public.producer_account (
  producer_id bigint not null references public.producer (id) on delete cascade,
  email text not null check (email = lower(btrim(email)) and email like '%_@_%'),
  invited_at timestamptz not null default now(),
  primary key (producer_id, email)
);
create index producer_account_email_idx on public.producer_account (email);
alter table public.producer_account enable row level security;
grant select, insert (producer_id, email), delete on public.producer_account to authenticated;

-- The Producers the signed-in person takes care of. Security definer: the policies on producer and producer_account
-- would otherwise depend on each other.
create function public.own_producers() returns bigint[]
language sql stable security definer
set search_path = ''
as $$ select array(select producer_id from public.producer_account where email = public.current_email()) $$;
revoke execute on function public.own_producers from public, anon;
grant execute on function public.own_producers to authenticated;

create policy "Curator manages the accounts of their Cities' Producers" on public.producer_account
  for all to authenticated
  using (exists (
    select 1 from public.producer
    where producer.id = producer_id and producer.city_id = any ((select public.curated_cities())::bigint[])
  ))
  with check (exists (
    select 1 from public.producer
    where producer.id = producer_id and producer.city_id = any ((select public.curated_cities())::bigint[])
  ));
create policy "an account sees itself" on public.producer_account
  for select to authenticated using (email = (select public.current_email()));

-- Only the columns the page shows can change: see the grants on the table.
create policy "an account sees its Producers" on public.producer
  for select to authenticated using (id = any ((select public.own_producers())::bigint[]));
create policy "an account edits its Producers" on public.producer
  for update to authenticated
  using (id = any ((select public.own_producers())::bigint[]))
  with check (id = any ((select public.own_producers())::bigint[]));

create or replace function public.only_invited(event jsonb) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  signing_up text := lower(event -> 'user' ->> 'email');
begin
  if exists (select 1 from public.member where email = signing_up)
    or exists (select 1 from public.producer_account where email = signing_up)
  then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object(
    'error', jsonb_build_object('http_code', 403, 'message', 'Este e-mail não foi convidado.')
  );
end
$$;

-- The accounts' screens are at /produtor.
alter table public.city drop constraint city_slug_check;
alter table public.city add constraint city_slug_check check (
  slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
  and slug not in ('api', 'auth', 'curadoria', 'entrar', 'icons', 'manifest', 'privacidade', 'produtor', 'serwist')
);
