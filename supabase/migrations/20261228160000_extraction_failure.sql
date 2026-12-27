-- Why the last extraction of a pending Post failed, to show in the Review: also covers the daily collection.
alter table public.collected_post add column extraction_failure text check (
  extraction_failure in ('no-credit', 'rate-limited', 'unavailable', 'misconfigured', 'too-long', 'invalid')
);
grant update (extraction_failure) on public.collected_post to authenticated;
