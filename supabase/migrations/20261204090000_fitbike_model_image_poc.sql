-- PoC draft only. Do not apply automatically or to Production without review.
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('bike-model-staging', 'bike-model-staging', false, 8388608, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = 8388608, allowed_mime_types = excluded.allowed_mime_types;
