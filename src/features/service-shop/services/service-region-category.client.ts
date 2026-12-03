import type { ServiceRegionCategory } from "@/features/service-shop/types/service-shop.types";

let cachedCategories: ServiceRegionCategory[] | null = null;
let pendingCategories: Promise<ServiceRegionCategory[]> | null = null;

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
