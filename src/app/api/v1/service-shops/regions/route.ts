import { z } from "zod";
import { getPublishedServiceShopRegions } from "@/services/service-shop.service";

const querySchema = z.object({ sido: z.string().trim().max(80).optional(), sigungu: z.string().trim().max(80).optional(), subdistrict: z.string().trim().max(80).optional() });
export async function GET(request: Request) {
  const parsed = querySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) return Response.json({ error: "INVALID_QUERY" }, { status: 400, headers: { "Cache-Control": "no-store" } });
  try { return Response.json(await getPublishedServiceShopRegions(parsed.data), { headers: { "Cache-Control": "no-store" } }); }
  catch { return Response.json({ error: "SERVICE_SHOP_REGIONS_UNAVAILABLE" }, { status: 503, headers: { "Cache-Control": "no-store" } }); }
}
