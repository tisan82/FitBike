import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { ServiceRegionCategory, ServiceRegionCategoryCount, ServiceShop, ServiceShopRegions, ServiceShopSearchResponse, ServiceType } from "@/features/service-shop/types/service-shop.types";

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
  if (error) throw error;
  const rows = (data ?? []) as Array<ShopRow & { total_count: number }>;
  const total = rows[0]?.total_count ?? 0;
  return { items: rows.map(mapShop), total, page: input.page, limit: input.limit, hasMore: input.page * input.limit < total };
}

export async function getServiceRegionCategoryOptions(parentCategoryId: number | null): Promise<ServiceRegionCategory[]> {
  const { data, error } = await createServerSupabaseClient().rpc("get_service_region_category_options", { p_parent_category_id: parentCategoryId });
  if (error) throw error;
  return ((data ?? []) as Array<{ category_id: number; parent_category_id: number | null; depth: number; category_name: string; display_order: number; shop_count: number }>).map((row) => ({ categoryId: Number(row.category_id), parentCategoryId: row.parent_category_id === null ? null : Number(row.parent_category_id), depth: row.depth as 1 | 2 | 3, categoryName: row.category_name, displayOrder: row.display_order, shopCount: Number(row.shop_count) }));
}

export async function getAllActiveServiceRegionCategories(): Promise<ServiceRegionCategory[]> {
  const { data, error } = await createServerSupabaseClient()
    .from("service_region_category")
    .select("category_id,parent_category_id,depth,category_name,display_order")
    .order("depth")
    .order("display_order")
    .order("category_id");
  if (error) throw error;
  const rows = (data ?? []) as Array<{ category_id: number; parent_category_id: number | null; depth: number; category_name: string; display_order: number }>;
  const byId = new Map(rows.map((row) => [Number(row.category_id), row]));
  const hasActiveAncestry = (row: typeof rows[number]): boolean => {
    if (row.parent_category_id === null) return row.depth === 1;
    const parent = byId.get(Number(row.parent_category_id));
    return Boolean(parent && parent.depth === row.depth - 1 && hasActiveAncestry(parent));
  };
  return rows
    .filter(hasActiveAncestry)
    .map((row) => ({ categoryId: Number(row.category_id), parentCategoryId: row.parent_category_id === null ? null : Number(row.parent_category_id), depth: row.depth as 1 | 2 | 3, categoryName: row.category_name, displayOrder: row.display_order }));
}

function toSafeInteger(value: unknown, minimum: number) {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < minimum) throw new Error("INVALID_SERVICE_REGION_CATEGORY_COUNT");
  return parsed;
}

export async function getServiceRegionCategoryCounts(): Promise<ServiceRegionCategoryCount[]> {
  const { data, error } = await createServerSupabaseClient().rpc("get_service_region_category_counts_v1");
  if (error) throw error;
  return ((data ?? []) as Array<{ category_id: unknown; shop_count: unknown }>).map((row) => ({
    categoryId: toSafeInteger(row.category_id, 1),
    shopCount: toSafeInteger(row.shop_count, 0),
  }));
}

export async function getPublishedServiceShopRegions(input: Omit<ServiceShopSearchInput, "mode" | "page" | "limit">): Promise<ServiceShopRegions> {
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase.rpc("service_shop_regions_v1", { p_sido: input.sido ?? null, p_sigungu: input.sigungu ?? null, p_subdistrict: input.subdistrict ?? null });
  if (error) throw error;
  const result: ServiceShopRegions = { sido: [], sigungu: [], subdistrict: [], dong: [] };
  for (const row of (data ?? []) as Array<{ level: keyof ServiceShopRegions; name: string }>) result[row.level].push(row.name);
  return result;
}
