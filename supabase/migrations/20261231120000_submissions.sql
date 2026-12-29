-- Events sent by Producers. Each one becomes a Draft in the same Review queue as those extracted from Posts.

create type public.submission_status as enum ('in_review', 'approved', 'rejected');

create table public.submission (
  id bigint generated always as identity primary key,
  producer_id bigint not null,
  city_id bigint not null,
  -- Who sent it and accepted the terms. Not granted to anyone: only for the record.
  email text not null,
  terms_version text not null,
  -- Also when the terms were accepted.
  submitted_at timestamptz not null default now(),
  title text not null check (btrim(title) <> ''),
  status public.submission_status not null default 'in_review',
  event_id bigint,
  rejection_reason text,
  -- In private storage, until the Review.
  images text[] not null default '{}',
  layout_image text,
  foreign key (producer_id, city_id) references public.producer (id, city_id) on delete cascade,
  foreign key (event_id, city_id) references public.event (id, city_id) on delete set null (event_id),
  check ((status = 'rejected') = (nullif(btrim(rejection_reason), '') is not null)),
  check (event_id is null or status = 'approved')
);
create index submission_producer_id_idx on public.submission (producer_id, submitted_at desc);
create index submission_event_id_idx on public.submission (event_id);
create index submission_city_id_idx on public.submission (city_id);
alter table public.submission enable row level security;
grant select (id, producer_id, city_id, submitted_at, title, status, event_id, rejection_reason, images, layout_image)
  on public.submission to authenticated;
grant update (status, event_id, rejection_reason, images, layout_image) on public.submission to authenticated;

create policy "Curator sees the submissions of their Cities" on public.submission
  for select to authenticated using (city_id = any ((select public.curated_cities())::bigint[]));
create policy "Curator reviews the submissions of their Cities" on public.submission
  for update to authenticated
  using (city_id = any ((select public.curated_cities())::bigint[]))
  with check (city_id = any ((select public.curated_cities())::bigint[]));
create policy "an account sees the submissions of its Producers" on public.submission
  for select to authenticated using (producer_id = any ((select public.own_producers())::bigint[]));

-- The origin of a Draft: a Post or a submission.
alter table public.draft alter column post_id drop not null;
alter table public.draft add column submission_id bigint unique references public.submission (id) on delete cascade;
alter table public.draft add constraint draft_origin_check check (num_nonnulls(post_id, submission_id) = 1);
grant select (submission_id) on public.draft to authenticated;

-- Trusted by a Curator: what they send is published without a Review. Accounts may update their own Producer, so there is no
-- column grant to change this one, only the function.
alter table public.producer add column verified boolean not null default false;
grant select (verified) on public.producer to authenticated;

create function public.set_producer_verified(target_producer bigint, trusted boolean) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.producer set verified = trusted
  where id = target_producer and city_id = any (public.curated_cities());
  if not found then
    raise exception 'Only a Curator of the City verifies a Producer' using errcode = '42501';
  end if;
end
$$;
revoke execute on function public.set_producer_verified from public, anon;
grant execute on function public.set_producer_verified to authenticated;

-- Only the server calls it, after limiting the use and storing the images. With `event`, the input of create_event, it is
-- published at once, which only a verified Producer may do.
create function public.submit_event(
  account text, target_producer bigint, terms text, input jsonb, event jsonb default null
) returns bigint
language plpgsql
set search_path = ''
as $$
declare
  city bigint;
  is_verified boolean;
  sent bigint;
  created_draft bigint;
begin
  -- Locked, so that an account removed meanwhile does not send.
  perform 1 from public.producer_account
  where producer_id = target_producer and email = lower(account) for share;
  if not found then
    raise exception 'No account for Producer %', target_producer using errcode = '42501';
  end if;
  select city_id, verified into strict city, is_verified from public.producer where id = target_producer for share;
  if event is not null and not is_verified then
    raise exception 'Producer % is not verified', target_producer using errcode = '42501';
  end if;

  insert into public.submission (producer_id, city_id, email, terms_version, title, images, layout_image)
  values (
    target_producer, city, lower(account), terms, input ->> 'title',
    array(select jsonb_array_elements_text(input -> 'images')), input ->> 'layout_image'
  )
  returning id into sent;

  insert into public.draft (
    submission_id, city_id, title, description, format, categories, venue_text, sessions, age_rating, kids_area,
    accessibility, socials, is_free, price_min, price_max, cover_charge, ticket_url, lineup, parking, contact
  )
  select sent, city, title, description, format, categories, venue_text, sessions, age_rating, kids_area,
    accessibility, socials, is_free, price_min, price_max, cover_charge, ticket_url, lineup, parking, contact
  from jsonb_to_record(input) as sent_event (
    title text, description text, format text, categories text[], venue_text text, sessions jsonb, age_rating text,
    kids_area boolean, accessibility text[], socials text[], is_free boolean, price_min numeric, price_max numeric,
    cover_charge numeric, ticket_url text, lineup jsonb, parking text[], contact text
  )
  returning id into created_draft;
  if event is not null then
    perform public.approve_draft(created_draft, event);
  end if;
  return sent;
end
$$;
revoke execute on function public.submit_event from public, anon, authenticated;
grant execute on function public.submit_event to service_role;

create or replace function public.approve_draft(draft_id bigint, input jsonb) returns bigint
language plpgsql
set search_path = ''
as $$
declare
  post bigint;
  sent bigint;
  created bigint;
begin
  delete from public.draft where id = draft_id returning post_id, submission_id into post, sent;
  if not found then
    raise exception 'Draft % not found', draft_id using errcode = 'P0002';
  end if;
  -- Serializes the Review of the same Post's Drafts (see reject_draft).
  perform 1 from public.collected_post where id = post for update;
  created := public.create_event(input);
  if sent is not null then
    update public.submission set status = 'approved', event_id = created, images = '{}', layout_image = null
    where id = sent;
  else
    insert into public.event_source (event_id, post_id) values (created, post);
    update public.collected_post set status = 'processed' where id = post;
  end if;
  return created;
end
$$;

create or replace function public.approve_as_duplicate(draft_id bigint, target_event bigint) returns void
language plpgsql
set search_path = ''
as $$
declare
  post bigint;
  sent bigint;
begin
  delete from public.draft where id = draft_id returning post_id, submission_id into post, sent;
  if not found then
    raise exception 'Draft % not found', draft_id using errcode = 'P0002';
  end if;
  if sent is not null then
    -- The keys deny an Event from another City.
    update public.submission set status = 'approved', event_id = target_event, images = '{}', layout_image = null
    where id = sent;
    insert into public.event_producer (event_id, producer_id, city_id, position)
    select target_event, producer_id, city_id,
      (select coalesce(max(position), 0) + 1 from public.event_producer where event_id = target_event)
    from public.submission where id = sent
    on conflict (event_id, producer_id) do nothing;
    return;
  end if;
  -- Serializes the Review of the same Post's Drafts (see reject_draft).
  perform 1 from public.collected_post where id = post for update;
  -- RLS denies an Event from another City. Two Drafts of the same Post may be about the same Event.
  insert into public.event_source (event_id, post_id) values (target_event, post) on conflict do nothing;
  update public.collected_post set status = 'processed' where id = post;
end
$$;

-- The reason is for the Producer: the table requires it for a submission.
drop function public.reject_draft(bigint);
create function public.reject_draft(draft_id bigint, reason text default null) returns void
language plpgsql
set search_path = ''
as $$
declare
  post bigint;
  sent bigint;
begin
  delete from public.draft where id = draft_id returning post_id, submission_id into post, sent;
  if not found then
    raise exception 'Draft % not found', draft_id using errcode = 'P0002';
  end if;
  if sent is not null then
    update public.submission set status = 'rejected', rejection_reason = reason, images = '{}', layout_image = null
    where id = sent;
    return;
  end if;
  -- With the Post locked, the query below already sees the concurrent Review of its other Drafts.
  perform 1 from public.collected_post where id = post for update;
  if exists (select 1 from public.draft where post_id = post)
    or exists (select 1 from public.event_source where post_id = post) then
    return;
  end if;
  update public.collected_post
  set status = 'discarded', link = null, caption = null, images = '{}'
  where id = post;
end
$$;
revoke execute on function public.reject_draft from public, anon;
grant execute on function public.reject_draft to authenticated;

create or replace function public.reject_drafts(draft_ids bigint[]) returns integer
language plpgsql
set search_path = ''
as $$
declare
  posts bigint[];
  post bigint;
begin
  -- Not the submissions: each one needs its reason.
  with rejected as (delete from public.draft where id = any (draft_ids) and post_id is not null returning post_id)
  select array_agg(post_id) into posts from rejected;
  -- Always in the same order, so that two Curators do not wait for each other.
  for post in select distinct unnest(posts) order by 1 loop
    -- With the Post locked, the query below already sees the concurrent Review of its other Drafts (see reject_draft).
    perform 1 from public.collected_post where id = post for update;
    update public.collected_post
    set status = 'discarded', link = null, caption = null, images = '{}'
    where id = post
      and not exists (select 1 from public.draft where post_id = post)
      and not exists (select 1 from public.event_source where post_id = post);
  end loop;
  return coalesce(cardinality(posts), 0);
end
$$;

-- The terms of use are at /termos.
alter table public.city drop constraint city_slug_check;
alter table public.city add constraint city_slug_check check (
  slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
  and slug not in (
    'api', 'auth', 'curadoria', 'entrar', 'icons', 'manifest', 'privacidade', 'produtor', 'serwist', 'termos'
  )
);
