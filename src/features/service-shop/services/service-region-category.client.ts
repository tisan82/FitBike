import type { ServiceRegionCategory, ServiceRegionCategoryCount } from "@/features/service-shop/types/service-shop.types";

let cachedCategories: ServiceRegionCategory[] | null = null;
let pendingCategories: Promise<ServiceRegionCategory[]> | null = null;
let cachedCounts: ReadonlyMap<number, number> | null = null;
let pendingCounts: Promise<ReadonlyMap<number, number>> | null = null;
const countListeners = new Set<() => void>();

export function loadServiceRegionCategories(): Promise<ServiceRegionCategory[]> {
  if (cachedCategories) return Promise.resolve(cachedCategories);
  if (pendingCategories) return pendingCategories;
  pendingCategories = fetch("/api/v1/service-shops/regions?scope=all")
    .then((response) => {
      if (!response.ok) throw new Error("REGIONS_UNAVAILABLE");
      return response.json() as Promise<ServiceRegionCategory[]>;
    })
    .then((categories) => {
      cachedCategories = categories;
      return categories;
    })
    .finally(() => { pendingCategories = null; });
  return pendingCategories;
}

export function preloadServiceRegionCategories() { return loadServiceRegionCategories(); }

export async function loadChildServiceRegionCategories(parentCategoryId: number) {
  const categories = await loadServiceRegionCategories();
  return categories.filter((category) => category.parentCategoryId === parentCategoryId);
}

export function getCachedServiceRegionCategoryCounts() { return cachedCounts; }

export function subscribeServiceRegionCategoryCounts(listener: () => void) {
  countListeners.add(listener);
  return () => { countListeners.delete(listener); };
}

export function loadServiceRegionCategoryCounts(): Promise<ReadonlyMap<number, number>> {
  if (cachedCounts) return Promise.resolve(cachedCounts);
  if (pendingCounts) return pendingCounts;
  pendingCounts = fetch("/api/v1/service-shops/regions/counts")
    .then((response) => {
      if (!response.ok) throw new Error("REGION_COUNTS_UNAVAILABLE");
      return response.json() as Promise<ServiceRegionCategoryCount[]>;
    })
    .then((rows) => {
      cachedCounts = new Map(rows.map((row) => [row.categoryId, row.shopCount]));
      countListeners.forEach((listener) => listener());
      return cachedCounts;
    })
    .finally(() => { pendingCounts = null; });
  return pendingCounts;
}
