import { getServiceRegionCategoryCounts } from "@/services/service-shop.service";

export async function GET() {
  try {
    return Response.json(await getServiceRegionCategoryCounts(), {
      headers: { "Cache-Control": "public, max-age=600, s-maxage=600, stale-while-revalidate=60" },
    });
  } catch {
    return Response.json({ error: "SERVICE_SHOP_REGION_COUNTS_UNAVAILABLE" }, {
      status: 503,
      headers: { "Cache-Control": "no-store" },
    });
  }
}
