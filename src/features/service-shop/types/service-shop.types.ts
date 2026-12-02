export type ServiceType = "TIRE" | "BATTERY" | "BRAKE" | "ENGINE_OIL" | "CHAIN" | "COOLANT" | "GENERAL_REPAIR";

export type ServiceShop = {
  serviceShopId: number;
  shopName: string;
  address: string;
  roadAddress: string | null;
  latitude: number | null;
  longitude: number | null;
  phone: string | null;
  sidoName: string | null;
  sigunguName: string | null;
  subdistrictName: string | null;
  dongName: string | null;
  services: ServiceType[];
  distanceKm?: number | null;
};

export type ServiceShopRegions = { sido: string[]; sigungu: string[]; subdistrict: string[]; dong: string[] };
export type ServiceShopSearchResponse = { items: ServiceShop[]; total: number; page: number; limit: number; hasMore: boolean };
