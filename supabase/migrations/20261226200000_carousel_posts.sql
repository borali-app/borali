-- A Post keeps every image of its carousel, and each Draft knows which one it came from.

create function public.images_belong_to_post(images text[], instagram_id text) returns boolean
language sql immutable
set search_path = ''
as $$
  select coalesce(bool_and(coalesce(starts_with(path, instagram_id || '-'), false)), true) from unnest(images) as path
$$;

do $$
declare
  old_check text;
begin
  select conname into strict old_check from pg_constraint
  where conrelid = 'public.collected_post'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%starts_with(image%';
  execute format('alter table public.collected_post drop constraint %I', old_check);
end
$$;

alter table public.collected_post rename column image to images;
alter table public.collected_post
  alter column images type text[] using case when images is null then '{}' else array[images] end,
  alter column images set default '{}',
  alter column images set not null,
  -- The storage path starts with the post code, which is unique: a Post does not point to another one's images.
  add constraint collected_post_images_check check (public.images_belong_to_post(images, instagram_id));

-- A discarded Post can be pasted again, maybe with the profile corrected.
grant update (profile) on public.collected_post to authenticated;

-- A position in the Post's images, not a path: a path could point to a private image from another City.
alter table public.draft add column image_index smallint not null default 0 check (image_index >= 0);

-- The app deletes the images from storage, so the old return value is gone.
drop function public.reject_draft(bigint);
create function public.reject_draft(draft_id bigint) returns void
language plpgsql security invoker
set search_path = ''
as $$
declare
  post bigint;
begin
  delete from public.draft where id = draft_id returning post_id into post;
  if post is null then
    raise exception 'Draft % not found', draft_id using errcode = 'P0002';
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
