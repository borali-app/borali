-- A Producer asks for changes to an Event linked to their page. It is one more submission, whose Draft the Curator
-- reviews as an Update; from a verified Producer, it takes effect at once.

alter table public.submission
  -- Not a foreign key: a second one to the same table would make "the submissions of an Event" ambiguous for the API. The
  -- function below checks it, and an approval has to be for the same Event.
  add column target_event_id bigint,
  -- The fields of the form that change. The Draft has the values.
  add column changed_fields text[],
  add column proposed_status public.event_status,
  add constraint submission_target_check check (event_id is null or target_event_id is null or event_id = target_event_id),
  add constraint submission_changes_check check ((target_event_id is null) = (changed_fields is null)),
  add constraint submission_status_change_check check (proposed_status is null or target_event_id is not null);
grant select (target_event_id, changed_fields, proposed_status) on public.submission to authenticated;

-- Only the server calls it, after limiting the use and storing the images. With `changes`, the input of update_event, they
-- take effect at once, which only a verified Producer may do.
create function public.submit_event_change(
  account text,
  target_producer bigint,
  target_event bigint,
  terms text,
  fields text[],
  new_status public.event_status,
  input jsonb,
  changes jsonb default null
) returns bigint
language plpgsql
set search_path = ''
as $$
declare
  city bigint;
  is_verified boolean;
  current_title text;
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
  if changes is not null and not is_verified then
    raise exception 'Producer % is not verified', target_producer using errcode = '42501';
  end if;
  select event.title into current_title
  from public.event_producer as link
  join public.event on event.id = link.event_id
  where link.producer_id = target_producer and link.event_id = target_event and event.unpublished_at is null
  for share of link;
  if not found then
    raise exception 'Event % is not of Producer %', target_event, target_producer using errcode = '42501';
  end if;

  insert into public.submission (
    producer_id, city_id, email, terms_version, title, images, layout_image,
    target_event_id, changed_fields, proposed_status
  )
  values (
    target_producer, city, lower(account), terms, current_title,
    array(select jsonb_array_elements_text(input -> 'images')), input ->> 'layout_image',
    target_event, fields, new_status
  )
  returning id into sent;

  insert into public.draft (
    submission_id, city_id, title, description, format, categories, venue_text, sessions, age_rating, kids_area,
    accessibility, socials, is_free, price_min, price_max, cover_charge, ticket_url, lineup, parking, contact
  )
  select sent, city, coalesce(title, current_title), coalesce(description, ''), format, coalesce(categories, '{}'),
    venue_text, coalesce(sessions, '[]'), age_rating, kids_area,
    accessibility, socials, is_free, price_min, price_max, cover_charge, ticket_url, lineup, parking, contact
  from jsonb_to_record(input) as sent_change (
    title text, description text, format text, categories text[], venue_text text, sessions jsonb, age_rating text,
    kids_area boolean, accessibility text[], socials text[], is_free boolean, price_min numeric, price_max numeric,
    cover_charge numeric, ticket_url text, lineup jsonb, parking text[], contact text
  )
  returning id into created_draft;
  if changes is not null then
    perform public.approve_as_update(created_draft, target_event, changes);
  end if;
  return sent;
end
$$;
revoke execute on function public.submit_event_change from public, anon, authenticated;
grant execute on function public.submit_event_change to service_role;
