-- PoC draft only. Do not apply automatically or to Production without review.
do $$
declare
  existing storage.buckets%rowtype;
begin
  select * into existing from storage.buckets where id = 'bike-model-staging';
  if found and (existing.public is distinct from false or existing.file_size_limit is distinct from 8388608 or existing.allowed_mime_types is distinct from array['image/png', 'image/jpeg', 'image/webp', 'application/json']) then
    raise exception 'bike-model-staging exists with unexpected settings; migration aborted';
  end if;
end;
$$;

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('bike-model-staging', 'bike-model-staging', false, 8388608, array['image/png', 'image/jpeg', 'image/webp', 'application/json'])
on conflict (id) do nothing;
