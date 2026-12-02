import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { ServiceRegionCategory, ServiceShop, ServiceShopRegions, ServiceShopSearchResponse, ServiceType } from "@/features/service-shop/types/service-shop.types";

export type ServiceShopSearchInput = { mode: "region" | "nearby" | "search" | "bounds"; categoryId?: number; sido?: string; sigungu?: string; subdistrict?: string; dong?: string; q?: string; lat?: number; lng?: number; radiusKm?: number; south?: number; west?: number; north?: number; east?: number; page: number; limit: number };
type ShopRow = { service_shop_id: number; shop_name: string; address: string; road_address: string | null; latitude: number | null; longitude: number | null; phone: string | null; sido_name: string | null; sigungu_name: string | null; subdistrict_name: string | null; dong_name: string | null; services?: ServiceType[] | null; distance_km?: number | null };

function mapShop(row: ShopRow): ServiceShop {
  return { serviceShopId: row.service_shop_id, shopName: row.shop_name, address: row.address, roadAddress: row.road_address, latitude: row.latitude, longitude: row.longitude, phone: row.phone, sidoName: row.sido_name, sigunguName: row.sigungu_name, subdistrictName: row.subdistrict_name, dongName: row.dong_name, services: row.services ?? [], distanceKm: row.distance_km ?? null };
}

export async function searchPublishedServiceShops(input: ServiceShopSearchInput): Promise<ServiceShopSearchResponse> {
  const supabase = createServerSupabaseClient();
  const rpcName = input.categoryId === undefined ? "service_shop_search_v1" : "service_shop_search_v2";
  const rpcArgs = { p_mode: input.mode, p_sido: input.sido ?? null, p_sigungu: input.sigungu ?? null, p_subdistrict: input.subdistrict ?? null, p_dong: input.dong ?? null, p_q: input.q ?? null, p_lat: input.lat ?? null, p_lng: input.lng ?? null, p_radius_km: input.radiusKm ?? null, p_south: input.south ?? null, p_west: input.west ?? null, p_north: input.north ?? null, p_east: input.east ?? null, p_page: input.page, p_limit: input.limit };
  const { data, error } = input.categoryId === undefined ? await supabase.rpc(rpcName, rpcArgs) : await supabase.rpc(rpcName, { ...rpcArgs, p_category_id: input.categoryId });
  if (error) {
    if (input.categoryId !== undefined) throw error;
    if (input.mode === "nearby" && input.lat !== undefined && input.lng !== undefined) return searchNearbyWithoutRpc(supabase, input);
    return searchWithoutRpc(supabase, input);
  }
  const rows = (data ?? []) as Array<ShopRow & { total_count: number }>;
  const total = rows[0]?.total_count ?? 0;
  return { items: rows.map(mapShop), total, page: input.page, limit: input.limit, hasMore: input.page * input.limit < total };
}

export async function getServiceRegionCategoryOptions(parentCategoryId: number | null): Promise<ServiceRegionCategory[]> {
  const { data, error } = await createServerSupabaseClient().rpc("get_service_region_category_options", { p_parent_category_id: parentCategoryId });
  if (error) throw error;
  return ((data ?? []) as Array<{ category_id: number; parent_category_id: number | null; depth: number; category_name: string; display_order: number; shop_count: number }>).map((row) => ({ categoryId: Number(row.category_id), parentCategoryId: row.parent_category_id === null ? null : Number(row.parent_category_id), depth: row.depth as 1 | 2 | 3, categoryName: row.category_name, displayOrder: row.display_order, shopCount: Number(row.shop_count) }));
}

async function searchWithoutRpc(supabase: ReturnType<typeof createServerSupabaseClient>, input: ServiceShopSearchInput): Promise<ServiceShopSearchResponse> {
  let query = supabase.from("20_service_shop")
    .select("service_shop_id,shop_name,address,road_address,latitude,longitude,phone,sido_name,sigungu_name,subdistrict_name,dong_name")
    .eq("is_active", true).in("verification_status", ["VERIFIED", "DISCOVERED"]);
  if (input.sido) query = query.eq("sido_name", input.sido); if (input.sigungu) query = query.eq("sigungu_name", input.sigungu);
  if (input.mode === "bounds") query = query.gte("latitude", input.south!).lte("latitude", input.north!).gte("longitude", input.west!).lte("longitude", input.east!);
  const { data, error } = await query.order("shop_name").order("service_shop_id").limit(1000); if (error) throw error;
  const normalizedQuery = input.q?.toLocaleLowerCase("ko");
  const matches = ((data ?? []) as ShopRow[]).filter((row) => !normalizedQuery || `${row.shop_name} ${row.address} ${row.road_address ?? ""}`.toLocaleLowerCase("ko").includes(normalizedQuery));
  const start = (input.page - 1) * input.limit; return { items: matches.slice(start, start + input.limit).map(mapShop), total: matches.length, page: input.page, limit: input.limit, hasMore: start + input.limit < matches.length };
}

async function searchNearbyWithoutRpc(supabase: ReturnType<typeof createServerSupabaseClient>, input: ServiceShopSearchInput): Promise<ServiceShopSearchResponse> {
  const lat = input.lat!, lng = input.lng!, radius = input.radiusKm ?? 3;
  const latitudeDelta = radius / 111; const longitudeDelta = radius / (111 * Math.max(Math.cos(lat * Math.PI / 180), 0.01));
  const { data, error } = await supabase.from("20_service_shop")
    .select("service_shop_id,shop_name,address,road_address,latitude,longitude,phone,sido_name,sigungu_name,subdistrict_name,dong_name")
    .eq("is_active", true).in("verification_status", ["VERIFIED", "DISCOVERED"])
    .gte("latitude", lat - latitudeDelta).lte("latitude", lat + latitudeDelta).gte("longitude", lng - longitudeDelta).lte("longitude", lng + longitudeDelta).limit(1000);
  if (error) throw error;
  const distance = (row: ShopRow) => { const dLat = (row.latitude! - lat) * Math.PI / 180, dLng = (row.longitude! - lng) * Math.PI / 180; const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat * Math.PI / 180) * Math.cos(row.latitude! * Math.PI / 180) * Math.sin(dLng / 2) ** 2; return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)); };
  const matches = ((data ?? []) as ShopRow[]).filter((row) => row.latitude !== null && row.longitude !== null).map((row) => ({ ...row, distance_km: distance(row) })).filter((row) => row.distance_km <= radius).sort((a, b) => a.distance_km - b.distance_km || a.service_shop_id - b.service_shop_id);
  const start = (input.page - 1) * input.limit; return { items: matches.slice(start, start + input.limit).map(mapShop), total: matches.length, page: input.page, limit: input.limit, hasMore: start + input.limit < matches.length };
}

export async function getPublishedServiceShopRegions(input: Omit<ServiceShopSearchInput, "mode" | "page" | "limit">): Promise<ServiceShopRegions> {
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase.rpc("service_shop_regions_v1", { p_sido: input.sido ?? null, p_sigungu: input.sigungu ?? null, p_subdistrict: input.subdistrict ?? null });
  if (error) {
    let query = supabase.from("20_service_shop").select("sido_name,sigungu_name").eq("is_active", true).in("verification_status", ["VERIFIED", "DISCOVERED"]);
    if (input.sido) query = query.eq("sido_name", input.sido);
    const { data: rows, error: fallbackError } = await query.limit(1000); if (fallbackError) throw fallbackError;
    return { sido: [...new Set((rows ?? []).map((row) => row.sido_name).filter((value): value is string => Boolean(value)))].sort((a, b) => a.localeCompare(b, "ko")), sigungu: [...new Set((rows ?? []).map((row) => row.sigungu_name).filter((value): value is string => Boolean(value)))].sort((a, b) => a.localeCompare(b, "ko")), subdistrict: [], dong: [] };
  }
  const result: ServiceShopRegions = { sido: [], sigungu: [], subdistrict: [], dong: [] };
  for (const row of (data ?? []) as Array<{ level: keyof ServiceShopRegions; name: string }>) result[row.level].push(row.name);
  return result;
}
