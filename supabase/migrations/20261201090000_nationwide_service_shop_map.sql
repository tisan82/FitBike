-- Review-only migration: do not activate DISCOVERED records in this migration.
-- SECURITY INVOKER keeps table RLS in force for anon/authenticated callers.
alter table public."20_service_shop" enable row level security;
drop policy if exists "Public can read active nationwide service shops" on public."20_service_shop";
create policy "Public can read active nationwide service shops" on public."20_service_shop"
  for select to anon, authenticated
  using (is_active = true and verification_status in ('VERIFIED', 'DISCOVERED'));

create or replace function public.service_shop_search_v1(
  p_mode text, p_sido text default null, p_sigungu text default null, p_subdistrict text default null, p_dong text default null, p_q text default null,
  p_lat double precision default null, p_lng double precision default null, p_radius_km double precision default null,
  p_south double precision default null, p_west double precision default null, p_north double precision default null, p_east double precision default null,
  p_page integer default 1, p_limit integer default 20
) returns table(service_shop_id bigint, shop_name text, address text, road_address text, latitude double precision, longitude double precision, phone text, sido_name text, sigungu_name text, subdistrict_name text, dong_name text, services text[], distance_km double precision, total_count bigint)
language sql security invoker set search_path = public, pg_catalog as $$
  with visible as (
    select s.*, case when p_lat is not null and p_lng is not null and s.latitude is not null and s.longitude is not null then 6371 * 2 * asin(sqrt(power(sin(radians(s.latitude - p_lat) / 2), 2) + cos(radians(p_lat)) * cos(radians(s.latitude)) * power(sin(radians(s.longitude - p_lng) / 2), 2))) end as distance_km
    from public."20_service_shop" s
    where s.is_active = true and s.verification_status in ('VERIFIED', 'DISCOVERED')
      and (p_sido is null or s.sido_name = p_sido) and (p_sigungu is null or s.sigungu_name = p_sigungu) and (p_subdistrict is null or s.subdistrict_name = p_subdistrict) and (p_dong is null or s.dong_name = p_dong)
      and (p_q is null or coalesce(s.shop_name, '') ilike '%' || p_q || '%' or coalesce(s.address, '') ilike '%' || p_q || '%' or coalesce(s.road_address, '') ilike '%' || p_q || '%')
      and (p_mode <> 'nearby' or (s.latitude between p_lat - (p_radius_km / 111.0) and p_lat + (p_radius_km / 111.0) and s.longitude between p_lng - (p_radius_km / (111.0 * greatest(cos(radians(p_lat)), 0.01))) and p_lng + (p_radius_km / (111.0 * greatest(cos(radians(p_lat)), 0.01)))))
      and (p_mode <> 'bounds' or (s.latitude between p_south and p_north and s.longitude between p_west and p_east))
  ), filtered as (select * from visible where p_mode <> 'nearby' or distance_km <= coalesce(p_radius_km, 3))
  select f.service_shop_id, f.shop_name, f.address, f.road_address, f.latitude, f.longitude, f.phone, f.sido_name, f.sigungu_name, f.subdistrict_name, f.dong_name,
    coalesce((select array_agg(ss.service_type order by ss.service_type) from public."21_service_shop_service" ss where ss.service_shop_id = f.service_shop_id and ss.verification_status = 'VERIFIED'), '{}'), f.distance_km, count(*) over()
  from filtered f order by case when p_mode = 'nearby' then f.distance_km end nulls last, f.shop_name, f.service_shop_id offset (p_page - 1) * p_limit limit p_limit;
$$;

create or replace function public.service_shop_regions_v1(p_sido text default null, p_sigungu text default null, p_subdistrict text default null)
returns table(level text, name text) language sql security invoker set search_path = public, pg_catalog as $$
  select 'sido', sido_name from public."20_service_shop" where is_active and verification_status in ('VERIFIED','DISCOVERED') and sido_name is not null group by sido_name
  union all select 'sigungu', sigungu_name from public."20_service_shop" where is_active and verification_status in ('VERIFIED','DISCOVERED') and (p_sido is null or sido_name = p_sido) and sigungu_name is not null group by sigungu_name
  union all select 'subdistrict', subdistrict_name from public."20_service_shop" where is_active and verification_status in ('VERIFIED','DISCOVERED') and (p_sido is null or sido_name = p_sido) and (p_sigungu is null or sigungu_name = p_sigungu) and subdistrict_name is not null group by subdistrict_name
  union all select 'dong', dong_name from public."20_service_shop" where is_active and verification_status in ('VERIFIED','DISCOVERED') and (p_sido is null or sido_name = p_sido) and (p_sigungu is null or sigungu_name = p_sigungu) and (p_subdistrict is null or subdistrict_name = p_subdistrict) and dong_name is not null group by dong_name;
$$;
revoke all on function public.service_shop_search_v1(text,text,text,text,text,text,double precision,double precision,double precision,double precision,double precision,double precision,double precision,integer,integer) from public;
revoke all on function public.service_shop_regions_v1(text,text,text) from public;
grant execute on function public.service_shop_search_v1(text,text,text,text,text,text,double precision,double precision,double precision,double precision,double precision,double precision,double precision,integer,integer) to anon, authenticated;
grant execute on function public.service_shop_regions_v1(text,text,text) to anon, authenticated;
