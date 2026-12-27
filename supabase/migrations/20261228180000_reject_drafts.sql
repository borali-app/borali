-- Rejects several Drafts at once, all or none. Those already reviewed by someone else are skipped. Returns how many
-- were rejected.
create function public.reject_drafts(draft_ids bigint[])
returns integer
language plpgsql security invoker
set search_path = ''
as $$
declare
  posts bigint[];
  post bigint;
begin
  with rejected as (delete from public.draft where id = any (draft_ids) returning post_id)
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
revoke execute on function public.reject_drafts from public, anon;
grant execute on function public.reject_drafts to authenticated, service_role;
