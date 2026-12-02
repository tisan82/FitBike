-- FitBike read-only RPC rollout. Existing data and RLS policies are intentionally untouched.
-- Review-only migration. The category/mapping schema must already exist.
-- Do not activate shops or apply this migration as part of the feature branch.
create or replace function public.service_shop_search_v2(
  p_mode text, p_sido text default null, p_sigungu text default null, p_subdistrict text default null, p_dong text default null, p_q text default null,
  p_lat double precision default null, p_lng double precision default null, p_radius_km double precision default null,
  p_south double precision default null, p_west double precision default null, p_north double precision default null, p_east double precision default null,
  p_page integer default 1, p_limit integer default 20, p_category_id bigint default null
) returns table(service_shop_id bigint, shop_name text, address text, road_address text, latitude double precision, longitude double precision, phone text, sido_name text, sigungu_name text, subdistrict_name text, dong_name text, services text[], distance_km double precision, total_count bigint)
language plpgsql stable security invoker set search_path = '' as $$
begin
  if p_mode is null or p_mode not in ('region','search','nearby','bounds') or p_page is null or p_page not between 1 and 10000 or p_limit is null or p_limit not between 1 and 50 then
    raise exception using errcode='22023', message='SERVICE_SHOP_QUERY_INVALID';
  end if;
  if p_q is not null and (length(trim(p_q)) not between 1 and 100) then
    raise exception using errcode='22023', message='SERVICE_SHOP_QUERY_INVALID';
  end if;
  if p_mode='search' and p_q is null then
    raise exception using errcode='22023', message='SERVICE_SHOP_QUERY_INVALID';
  end if;
  if p_mode='nearby' and (p_lat is null or p_lng is null or p_lat not between 33 and 39 or p_lng not between 124 and 132 or coalesce(p_radius_km,3) not in (3,5,10)) then
    raise exception using errcode='22023', message='SERVICE_SHOP_QUERY_INVALID';
  end if;
  if (p_lat is null) <> (p_lng is null) or (p_lat is not null and (p_lat not between 33 and 39 or p_lng not between 124 and 132)) then
    raise exception using errcode='22023', message='SERVICE_SHOP_QUERY_INVALID';
  end if;
  if p_mode='bounds' and (p_south is null or p_west is null or p_north is null or p_east is null or p_south not between 33 and 39 or p_north not between 33 and 39 or p_west not between 124 and 132 or p_east not between 124 and 132 or p_south>=p_north or p_west>=p_east) then
    raise exception using errcode='22023', message='SERVICE_SHOP_QUERY_INVALID';
  end if;
  if p_category_id is not null and not exists (
    select 1 from public.service_region_category c
    left join public.service_region_category parent on parent.category_id=c.parent_category_id
    left join public.service_region_category grandparent on grandparent.category_id=parent.parent_category_id
    where c.category_id=p_category_id and c.is_active
    and (c.depth=1 or parent.is_active)
    and (c.depth<3 or grandparent.is_active)
  ) then
    raise exception using errcode = '22023', message = 'SERVICE_REGION_CATEGORY_INVALID';
  end if;

  return query
  with visible as (
    select s.*, case when p_lat is not null and p_lng is not null and s.latitude is not null and s.longitude is not null then 6371 * 2 * asin(sqrt(least(1.0,greatest(0.0,power(sin(radians(s.latitude - p_lat) / 2), 2) + cos(radians(p_lat)) * cos(radians(s.latitude)) * power(sin(radians(s.longitude - p_lng) / 2), 2))))) end as calculated_distance_km
    from public."20_service_shop" s
    where s.is_active = true and s.verification_status in ('VERIFIED', 'DISCOVERED')
      and (p_category_id is null or exists (select 1 from public.get_service_region_category_shop_ids(p_category_id) ids where ids.service_shop_id = s.service_shop_id))
      and (p_sido is null or s.sido_name = p_sido) and (p_sigungu is null or s.sigungu_name = p_sigungu) and (p_subdistrict is null or s.subdistrict_name = p_subdistrict) and (p_dong is null or s.dong_name = p_dong)
      and (p_q is null or coalesce(s.shop_name, '') ilike '%' || p_q || '%' or coalesce(s.address, '') ilike '%' || p_q || '%' or coalesce(s.road_address, '') ilike '%' || p_q || '%')
      and (p_mode <> 'nearby' or (s.latitude between p_lat - (coalesce(p_radius_km,3) / 111.0) and p_lat + (coalesce(p_radius_km,3) / 111.0) and s.longitude between p_lng - (coalesce(p_radius_km,3) / (111.0 * greatest(cos(radians(p_lat)), 0.01))) and p_lng + (coalesce(p_radius_km,3) / (111.0 * greatest(cos(radians(p_lat)), 0.01)))))
      and (p_mode <> 'bounds' or (s.latitude between p_south and p_north and s.longitude between p_west and p_east))
  ), filtered as (select * from visible where p_mode <> 'nearby' or calculated_distance_km <= coalesce(p_radius_km, 3))
  select f.service_shop_id, f.shop_name, f.address, f.road_address, f.latitude, f.longitude, f.phone, f.sido_name, f.sigungu_name, f.subdistrict_name, f.dong_name,
    coalesce((select array_agg(ss.service_type order by ss.service_type) from public."21_service_shop_service" ss where ss.service_shop_id = f.service_shop_id and ss.verification_status = 'VERIFIED'), '{}'), f.calculated_distance_km, count(*) over()
  from filtered f order by case when p_mode = 'nearby' then f.calculated_distance_km end nulls last, f.shop_name, f.service_shop_id offset (p_page - 1) * p_limit limit p_limit;
end;
$$;

revoke all on function public.service_shop_search_v2(text,text,text,text,text,text,double precision,double precision,double precision,double precision,double precision,double precision,double precision,integer,integer,bigint) from public, anon, authenticated;
grant execute on function public.service_shop_search_v2(text,text,text,text,text,text,double precision,double precision,double precision,double precision,double precision,double precision,double precision,integer,integer,bigint) to anon, authenticated;

create or replace function public.service_shop_search_v1(
  p_mode text, p_sido text default null, p_sigungu text default null, p_subdistrict text default null, p_dong text default null, p_q text default null,
  p_lat double precision default null, p_lng double precision default null, p_radius_km double precision default null,
  p_south double precision default null, p_west double precision default null, p_north double precision default null, p_east double precision default null,
  p_page integer default 1, p_limit integer default 20
) returns table(service_shop_id bigint, shop_name text, address text, road_address text, latitude double precision, longitude double precision, phone text, sido_name text, sigungu_name text, subdistrict_name text, dong_name text, services text[], distance_km double precision, total_count bigint)
language sql stable security invoker set search_path = '' as $$
 select * from public.service_shop_search_v2(p_mode,p_sido,p_sigungu,p_subdistrict,p_dong,p_q,p_lat,p_lng,p_radius_km,p_south,p_west,p_north,p_east,p_page,p_limit,null::bigint);
$$;
create or replace function public.service_shop_regions_v1(p_sido text default null, p_sigungu text default null, p_subdistrict text default null)
returns table(level text, name text) language sql stable security invoker set search_path = '' as $$
  select 'sido', sido_name from public."20_service_shop" where is_active and verification_status in ('VERIFIED','DISCOVERED') and sido_name is not null group by sido_name
  union all select 'sigungu', sigungu_name from public."20_service_shop" where is_active and verification_status in ('VERIFIED','DISCOVERED') and (p_sido is null or sido_name = p_sido) and sigungu_name is not null group by sigungu_name
  union all select 'subdistrict', subdistrict_name from public."20_service_shop" where is_active and verification_status in ('VERIFIED','DISCOVERED') and (p_sido is null or sido_name = p_sido) and (p_sigungu is null or sigungu_name = p_sigungu) and subdistrict_name is not null group by subdistrict_name
  union all select 'dong', dong_name from public."20_service_shop" where is_active and verification_status in ('VERIFIED','DISCOVERED') and (p_sido is null or sido_name = p_sido) and (p_sigungu is null or sigungu_name = p_sigungu) and (p_subdistrict is null or subdistrict_name = p_subdistrict) and dong_name is not null group by dong_name;
$$;
revoke all on function public.service_shop_search_v1(text,text,text,text,text,text,double precision,double precision,double precision,double precision,double precision,double precision,double precision,integer,integer) from public, anon, authenticated;
revoke all on function public.service_shop_regions_v1(text,text,text) from public, anon, authenticated;
grant execute on function public.service_shop_search_v1(text,text,text,text,text,text,double precision,double precision,double precision,double precision,double precision,double precision,double precision,integer,integer) to anon, authenticated;
grant execute on function public.service_shop_regions_v1(text,text,text) to anon, authenticated;

DO $verify$ BEGIN
 IF (SELECT md5(string_agg(md5(to_jsonb(s)::text),'' ORDER BY service_shop_id)) FROM public."20_service_shop" s) IS DISTINCT FROM '1c8f5c019d51e7dac374f310d607b90f' OR (SELECT md5(string_agg(md5(to_jsonb(s)::text),'' ORDER BY service_shop_service_id)) FROM public."21_service_shop_service" s) IS DISTINCT FROM '592d3886be478dc3a3eedc0125370d65' OR (SELECT md5(jsonb_agg(to_jsonb(p) ORDER BY tablename,policyname)::text) FROM pg_policies p WHERE schemaname='public' AND tablename IN ('20_service_shop','21_service_shop_service','service_region_category','service_region_category_mapping')) IS DISTINCT FROM '151193d724897c730b226e7373a33911' THEN RAISE EXCEPTION 'Existing data or RLS policy changed'; END IF;
END $verify$;
NOTIFY pgrst,'reload schema';