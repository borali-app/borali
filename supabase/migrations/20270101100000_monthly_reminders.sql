-- One email a month invites whoever takes care of a Producer's page to send their Events. One per person, even with
-- several pages.

create table public.monthly_reminder (
  email text primary key,
  -- What the link in the email carries: turns the reminders off without signing in.
  token uuid not null unique default gen_random_uuid(),
  -- First day of the last month with a reminder.
  last_month date,
  opted_out_at timestamptz
);
-- Only the server reads and writes it.
alter table public.monthly_reminder enable row level security;

-- Takes one person who has not had this month's reminder, and records it. Those invited during the month wait for the next.
create function public.claim_monthly_reminder(month date)
returns table (email text, token uuid, producers text[])
language sql
set search_path = ''
as $$
  with claimed as (
    insert into public.monthly_reminder as reminder (email, last_month)
    select account.email, month
    from public.producer_account as account
    where account.invited_at < month::timestamp at time zone 'America/Fortaleza'
      and not exists (
        select 1 from public.monthly_reminder as other
        where other.email = account.email and (other.opted_out_at is not null or other.last_month >= month)
      )
    order by account.email
    limit 1
    on conflict (email) do update set last_month = excluded.last_month
      where reminder.opted_out_at is null and (reminder.last_month is null or reminder.last_month < excluded.last_month)
    returning reminder.email, reminder.token
  )
  select claimed.email, claimed.token, array(
    select producer.name
    from public.producer_account as account
    join public.producer on producer.id = account.producer_id
    where account.email = claimed.email
    order by producer.name
  )
  from claimed
$$;
revoke execute on function public.claim_monthly_reminder from public, anon, authenticated;
grant execute on function public.claim_monthly_reminder to service_role;

-- Without any page left, nothing about the person stays. Security definer: Curators remove accounts, but do not see this.
create function public.forget_monthly_reminder() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  delete from public.monthly_reminder
  where email = old.email and not exists (select 1 from public.producer_account where email = old.email);
  return null;
end
$$;
revoke execute on function public.forget_monthly_reminder from public, anon, authenticated;
create trigger forget_monthly_reminder after delete on public.producer_account
  for each row execute function public.forget_monthly_reminder();

-- The link in the email opens /lembretes/desligar.
alter table public.city drop constraint city_slug_check;
alter table public.city add constraint city_slug_check check (
  slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
  and slug not in (
    'api', 'auth', 'curadoria', 'entrar', 'icons', 'lembretes', 'manifest', 'privacidade', 'produtor', 'serwist', 'termos'
  )
);
