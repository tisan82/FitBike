import { z } from "zod";
import { getAllActiveServiceRegionCategories, getServiceRegionCategoryOptions } from "@/services/service-shop.service";

const querySchema = z.object({ parentCategoryId: z.coerce.number().int().positive().optional(), scope: z.enum(["all"]).optional() }).refine((value) => !(value.scope && value.parentCategoryId), "Conflicting region query");
export async function GET(request: Request) {
  const parsed = querySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) return Response.json({ error: "INVALID_QUERY" }, { status: 400, headers: { "Cache-Control": "no-store" } });
  try {
    if (parsed.data.scope === "all") return Response.json(await getAllActiveServiceRegionCategories(), { headers: { "Cache-Control": "public, max-age=86400, s-maxage=86400, stale-while-revalidate=3600" } });
    return Response.json(await getServiceRegionCategoryOptions(parsed.data.parentCategoryId ?? null), { headers: { "Cache-Control": "private, max-age=60" } });
  }
  catch { return Response.json({ error: "SERVICE_SHOP_REGIONS_UNAVAILABLE" }, { status: 503, headers: { "Cache-Control": "no-store" } }); }
}
